import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  CalendarClock,
  ExternalLink,
  RefreshCw,
  RotateCcw,
  Send,
  ThumbsDown,
  ThumbsUp,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getUnitName } from '../domain/permissions';
import {
  type ClassifiedSyncError,
  classifySyncError,
  formatSyncTimingLine,
} from '../domain/syncDiagnostics';
import {
  MAX_SYNC_HISTORY_TURNS,
  MAX_SYNC_QUESTION_CHARS,
  SyncSessionContextCache,
  getSyncQuickActions,
} from '../domain/syncRetrieval';
import {
  SyncApiError,
  askSyncAssistant,
  fetchSyncQuota,
  recordClientSyncLog,
} from '../lib/syncApi';
import type {
  NavTabId,
  SyncChatMessage,
  SyncHistoryTurn,
  SyncQuotaStatus,
  SyncReplyBlock,
  SyncSourceRef,
  SyncStepsBlock,
} from '../types/synergy';
import {
  SyncBlockCards,
  SyncClarificationBar,
  SyncFollowUpChips,
} from './SyncBlockCards';
import { SyncIcon } from './SyncIcon';
import { SyncThinkingBubble } from './SyncThinkingBubble';
import { Button, Chip } from './ui';

interface SyncDrawerProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (tab: NavTabId) => void;
  onAnsweringChange?: (answering: boolean) => void;
  queuedQuestion?: string | null;
  onConsumedQueuedQuestion?: () => void;
}

const TAB_LABELS: Record<NavTabId, string> = {
  dashboard: 'Home',
  admin: 'Admin Panel',
  rosters: 'Service Roster',
  actions: 'Action Points',
  library: 'SOPs & Rules',
  units: 'Ministry Units',
  kpis: 'Performance KPIs',
  settings: 'Service Schedule',
  team: 'Team & Roles',
  account: 'Profile',
};

function renderFormattedLines(text: string) {
  const lines = text.split(/\r?\n/);
  return (
    <div className="space-y-1.5">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={idx} className="h-1" />;
        const isBullet = /^[-•*]\s+/.test(trimmed);
        if (isBullet) {
          return (
            <div key={idx} className="flex items-start gap-2">
              <span
                aria-hidden="true"
                className="w-1.5 h-1.5 rounded-full bg-[#FFC20E] mt-2 shrink-0"
              />
              <span className="flex-1">{trimmed.replace(/^[-•*]\s+/, '')}</span>
            </div>
          );
        }
        return <p key={idx}>{trimmed}</p>;
      })}
    </div>
  );
}

function mapClarificationOptionToQuestion(option: string): string {
  const lower = option.trim().toLowerCase();
  if (lower.includes('sunday')) return 'How do I set up for Sunday?';
  if (lower.includes('tuesday')) return 'Setup for Tuesday?';
  if (lower.includes('rehearsal')) return 'What do I need for rehearsal?';
  return `How do I set up for ${option}?`;
}

export function SyncDrawer({
  open,
  onClose,
  onNavigate,
  onAnsweringChange,
  queuedQuestion,
  onConsumedQueuedQuestion,
}: SyncDrawerProps) {
  const {
    profile,
    firebaseUser,
    units,
    services,
    rosterEntries,
    sops,
    rules,
    tasks,
    unitKpis,
    hodKpis,
    actionItems,
    myAuthoredActionItemIds,
    packingTemplates,
    openPackingSection,
    syncDailyLimit,
    isPreviewMode,
    isOnline,
    previewNowOverrideMs,
    submitSyncFeedback,
    logSyncUnanswered,
    saveSyncStepsToChecklist,
  } = useAuth();

  const [messages, setMessages] = useState<SyncChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [streamingMsgId, setStreamingMsgId] = useState<string | null>(null);
  const [activeQuestion, setActiveQuestion] = useState('');
  const [cycleSeed, setCycleSeed] = useState(0);
  const [chatError, setChatError] = useState<ClassifiedSyncError | null>(null);
  const [lastFailedQuestion, setLastFailedQuestion] = useState<string | null>(null);
  const [activeSource, setActiveSource] = useState<SyncSourceRef | null>(null);
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({});
  const [sourceLookupMap, setSourceLookupMap] = useState<Record<string, SyncSourceRef>>({});
  const [quota, setQuota] = useState<SyncQuotaStatus>({
    used: 0,
    limit: syncDailyLimit,
    remaining: syncDailyLimit,
    dateKey: '',
  });

  const containerRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const contextCacheRef = useRef<SyncSessionContextCache>(new SyncSessionContextCache());

  const firstName = useMemo(() => {
    const raw = profile?.displayName?.trim() || 'there';
    return raw.split(/\s+/)[0] || 'there';
  }, [profile?.displayName]);

  const quickActions = useMemo(() => {
    if (!profile) return [];
    const base = getSyncQuickActions(profile.role);
    const featured = ['How do I set up for Sunday?', ...base];
    return Array.from(new Set(featured)).slice(0, 7);
  }, [profile]);

  // Sync answering state up to the Sync trigger buttons
  useEffect(() => {
    onAnsweringChange?.(sending);
  }, [onAnsweringChange, sending]);

  // Keep drawer mounted permanently for instant open, while marking it inert when hidden
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    if (open) {
      el.removeAttribute('inert');
    } else {
      el.setAttribute('inert', '');
    }
  }, [open]);

  // Keep daily limit synced when Admin adjusts it
  useEffect(() => {
    setQuota((prev) => ({
      ...prev,
      limit: syncDailyLimit,
      remaining: Math.max(0, syncDailyLimit - prev.used),
    }));
  }, [syncDailyLimit]);

  // Prefetch & cache the user's permission-scoped context in memory as soon as Sync opens
  useEffect(() => {
    if (!open || !profile) return;
    const nowDate = previewNowOverrideMs ? new Date(previewNowOverrideMs) : new Date();
    const warmed = contextCacheRef.current.prefetch({
      profile,
      units,
      services,
      rosterEntries,
      sops,
      rules,
      tasks,
      unitKpis,
      hodKpis: profile.role === 'member' ? [] : hodKpis,
      actionItems,
      myAuthoredActionItemIds,
      packingTemplates,
      now: nowDate,
    });
    setSourceLookupMap((prev) => ({ ...prev, ...warmed.baseResult.sourceLookup }));
  }, [
    actionItems,
    hodKpis,
    myAuthoredActionItemIds,
    open,
    packingTemplates,
    previewNowOverrideMs,
    profile,
    rosterEntries,
    rules,
    services,
    sops,
    tasks,
    unitKpis,
    units,
  ]);

  // Fetch current user quota when opening Sync
  useEffect(() => {
    if (!open || !profile) return;
    let active = true;
    void fetchSyncQuota({
      firebaseUser,
      profile,
      isPreviewMode,
      dailyLimitFallback: syncDailyLimit,
    }).then((status) => {
      if (active) setQuota(status);
    });
    return () => {
      active = false;
    };
  }, [firebaseUser, isPreviewMode, open, profile, syncDailyLimit]);

  // Focus composer smoothly on desktop open (Ctrl/Cmd+K instant typing)
  useEffect(() => {
    if (!open || activeSource) return;
    if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
      const id = window.requestAnimationFrame(() => inputRef.current?.focus());
      return () => window.cancelAnimationFrame(id);
    }
  }, [activeSource, open]);

  // Escape key dismisses source viewer first, then Sync drawer
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (activeSource) {
          setActiveSource(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeSource, onClose, open]);

  // Auto-scroll smoothly when messages or streamed blocks arrive
  useEffect(() => {
    if (!open || !scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, open, sending, streamingMsgId]);

  // Auto-send a queued question (e.g., from the guided spotlight tour Sync chip)
  const handleSendRef = useRef<((q: string) => Promise<void>) | null>(null);
  useEffect(() => {
    if (!open || !queuedQuestion || sending) return;
    const nextQ = queuedQuestion;
    onConsumedQueuedQuestion?.();
    queueMicrotask(() => {
      void handleSendRef.current?.(nextQ);
    });
  }, [onConsumedQueuedQuestion, open, queuedQuestion, sending]);

  if (!profile) return null;

  const unitLabel = getUnitName(profile.unitId, units);
  const nowMs = previewNowOverrideMs ?? Date.now();

  const handleToggleStep = (stepId: string) => {
    setCheckedSteps((prev) => ({
      ...prev,
      [stepId]: !prev[stepId],
    }));
  };

  const handleSaveStepsBlock = async (
    block: SyncStepsBlock,
    checkedMap: Record<string, boolean>,
  ) => {
    await saveSyncStepsToChecklist({
      eventKey: block.eventKey || 'setup',
      eventLabel: block.eventLabel || block.title,
      steps: block.steps.map((s) => ({
        id: s.id,
        text: s.text,
        time: s.time,
        done: Boolean(checkedMap[s.id]),
      })),
    });
  };

  const handleSend = async (rawText: string) => {
    if (!isOnline) return;
    const question = rawText.trim().slice(0, MAX_SYNC_QUESTION_CHARS);
    if (!question || sending) return;

    setChatError(null);
    setLastFailedQuestion(null);
    setActiveSource(null);
    setDraft('');
    setActiveQuestion(question);
    setStreamingMsgId(null);
    setCycleSeed((prev) => prev + 1);

    const reqId = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const reqStartedPerf = performance.now();
    const userMessage: SyncChatMessage = {
      id: `user-${reqId}`,
      role: 'user',
      text: question,
      createdAt: new Date().toISOString(),
    };

    const assistantMsgId = `sync-${reqId}`;

    // Compact session history (last 6 turns before this question)
    const recentHistory: SyncHistoryTurn[] = messages
      .slice(-MAX_SYNC_HISTORY_TURNS)
      .map((m) => ({
        role: m.role,
        text: m.text.slice(0, 360),
      }));

    setMessages((prev) => [...prev, userMessage]);
    setSending(true);

    // Track whether the in-place streaming assistant message has been mounted yet
    const streamTracker = { mounted: false };

    const upsertStreamingAssistant = (
      updater: (prev: SyncChatMessage | null) => SyncChatMessage,
    ) => {
      if (!streamTracker.mounted) {
        streamTracker.mounted = true;
        setStreamingMsgId(assistantMsgId);
        setMessages((prev) => [...prev, updater(null)]);
      } else {
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantMsgId ? updater(m) : m)),
        );
      }
    };

    let contextFetchMs = 0;

    try {
      // Stage 1: STRICT permission-scoped selective retrieval backed by session prefetch cache
      const ctxStartPerf = performance.now();
      const nowDate = previewNowOverrideMs ? new Date(previewNowOverrideMs) : new Date();
      const retrieved = contextCacheRef.current.getOrBuildQueryContext({
        profile,
        units,
        services,
        rosterEntries,
        sops,
        rules,
        tasks,
        unitKpis,
        hodKpis: profile.role === 'member' ? [] : hodKpis,
        actionItems,
        myAuthoredActionItemIds,
        packingTemplates,
        question,
        now: nowDate,
      });
      contextFetchMs = Math.max(0, Math.round(performance.now() - ctxStartPerf));

      setSourceLookupMap((prev) => ({ ...prev, ...retrieved.sourceLookup }));

      // Stage 2 & 3: Model call & parse
      const reply = await askSyncAssistant({
        question,
        profile,
        firebaseUser,
        isPreviewMode,
        dailyLimitFallback: syncDailyLimit,
        currentQuota: quota,
        units,
        services,
        rosterEntries,
        sops,
        rules,
        tasks,
        unitKpis,
        hodKpis: profile.role === 'member' ? [] : hodKpis,
        actionItems,
        myAuthoredActionItemIds,
        packingTemplates,
        contextItems: retrieved.contextItems,
        sourceLookup: retrieved.sourceLookup,
        contextHash: retrieved.contextHash,
        contextFetchMs,
        history: recentHistory,
        now: nowDate,
        onIntro: (intro) => {
          upsertStreamingAssistant((existing) => ({
            id: assistantMsgId,
            role: 'assistant',
            text: intro,
            intro,
            blocks: existing?.blocks ?? [],
            sources: existing?.sources ?? [],
            rating: null,
            createdAt: existing?.createdAt ?? new Date().toISOString(),
          }));
        },
        onBlock: (block: SyncReplyBlock, index: number) => {
          upsertStreamingAssistant((existing) => {
            const nextBlocks = [...(existing?.blocks ?? [])];
            nextBlocks[index] = block;
            return {
              id: assistantMsgId,
              role: 'assistant',
              text: existing?.text ?? '',
              intro: existing?.intro ?? '',
              blocks: nextBlocks.filter(Boolean),
              sources: existing?.sources ?? [],
              rating: null,
              createdAt: existing?.createdAt ?? new Date().toISOString(),
            };
          });
        },
      });

      const resolvedSources: SyncSourceRef[] = reply.citedSourceIds
        .map((id) => retrieved.sourceLookup[id])
        .filter((s): s is SyncSourceRef => Boolean(s));

      // Stage 4: Render commit timing
      const renderStartPerf = performance.now();

      // Finalize the SAME message ID in-place — zero unmount/remount, zero flicker!
      upsertStreamingAssistant((existing) => ({
        id: assistantMsgId,
        role: 'assistant',
        text: reply.answer,
        intro: reply.structured.intro,
        blocks: reply.structured.blocks,
        followUps: reply.structured.followUps,
        clarification: reply.structured.clarification,
        sources: resolvedSources,
        unanswered: reply.unanswered,
        rating: existing?.rating ?? null,
        cached: reply.cached,
        createdAt: existing?.createdAt ?? new Date().toISOString(),
      }));

      setStreamingMsgId(null);
      setQuota(reply.quota);

      const finalReqId = reply.requestId || reqId;
      const logFinalTimings = () => {
        const renderMs = Math.max(1, Math.round(performance.now() - renderStartPerf));
        const totalMs = Math.max(1, Math.round(performance.now() - reqStartedPerf));
        const stageTimings = {
          contextFetchMs: reply.timings?.contextFetchMs ?? contextFetchMs,
          modelCallMs: reply.timings?.modelCallMs ?? 0,
          firstTokenMs: reply.timings?.firstTokenMs ?? null,
          parseMs: reply.timings?.parseMs ?? 0,
          renderMs,
          totalMs,
        };
        recordClientSyncLog({
          id: finalReqId,
          timestamp: new Date().toISOString(),
          source: 'client',
          userRole: profile.role,
          mode: reply.mode,
          ok: true,
          timings: stageTimings,
        });
        console.info(
          formatSyncTimingLine(finalReqId, stageTimings, {
            mode: reply.mode,
            ok: true,
          }),
        );
      };

      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(() => logFinalTimings());
      } else {
        logFinalTimings();
      }

      // Log unanswered questions (including missing SOPs) so Admins & HODs know what to add
      if (reply.unanswered) {
        void logSyncUnanswered(question);
      }
    } catch (err) {
      const classified: ClassifiedSyncError =
        err instanceof SyncApiError
          ? err.toClassified()
          : classifySyncError(err instanceof Error ? err.message : String(err));
      const rawDetail =
        err instanceof SyncApiError
          ? err.rawDetail || err.friendlyMessage
          : err instanceof Error
            ? err.message
            : String(err);

      if (streamTracker.mounted) {
        setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId));
      }
      setStreamingMsgId(null);
      setChatError(classified);
      setLastFailedQuestion(question);

      const totalMs = Math.max(1, Math.round(performance.now() - reqStartedPerf));
      const errTimings = {
        contextFetchMs,
        modelCallMs: Math.max(0, totalMs - contextFetchMs),
        parseMs: 0,
        renderMs: 0,
        totalMs,
      };
      recordClientSyncLog({
        id: reqId,
        timestamp: new Date().toISOString(),
        source: 'client',
        userRole: profile.role,
        mode: 'error',
        ok: false,
        httpStatus: err instanceof SyncApiError ? err.httpStatus : undefined,
        errorType: classified.type,
        errorMessage: rawDetail.slice(0, 240),
        timings: errTimings,
      });
      console.error(
        formatSyncTimingLine(reqId, errTimings, {
          mode: 'error',
          ok: false,
          errorType: classified.type,
        }),
        rawDetail.slice(0, 200),
      );
    } finally {
      setSending(false);
    }
  };
  handleSendRef.current = handleSend;

  const handleFollowUpTap = (chip: string, msg: SyncChatMessage) => {
    if (/^remind me$/i.test(chip.trim())) {
      const stepsBlock = msg.blocks?.find(
        (b): b is SyncStepsBlock => b.type === 'steps',
      );
      if (stepsBlock) {
        void handleSaveStepsBlock(stepsBlock, checkedSteps);
        return;
      }
      void handleSend('When and where is setup?');
      return;
    }
    void handleSend(chip);
  };

  const handleRateMessage = async (
    assistantMsg: SyncChatMessage,
    msgIndex: number,
    rating: 'up' | 'down',
  ) => {
    if (assistantMsg.rating) return;
    const prevUserMsg = messages
      .slice(0, msgIndex)
      .reverse()
      .find((m) => m.role === 'user');
    const questionText = prevUserMsg?.text || 'Sync question';

    setMessages((prev) =>
      prev.map((m) => (m.id === assistantMsg.id ? { ...m, rating } : m)),
    );

    await submitSyncFeedback({
      question: questionText,
      answer: assistantMsg.text,
      rating,
      sourceLabels: (assistantMsg.sources ?? []).map((s) => s.label),
    });
  };

  const handleOpenSourceTab = (source: SyncSourceRef) => {
    setActiveSource(null);
    onClose();
    onNavigate(source.targetTab);
  };

  const handleResetChat = () => {
    setMessages([]);
    setChatError(null);
    setLastFailedQuestion(null);
    setActiveSource(null);
    setStreamingMsgId(null);
    setActiveQuestion('');
    setDraft('');
    inputRef.current?.focus();
  };

  const isLimitReached = quota.remaining <= 0;

  return (
    <div
      ref={containerRef}
      aria-hidden={!open}
      data-sync-open={open ? 'true' : 'false'}
      className={`fixed inset-0 z-50 flex items-end lg:items-stretch lg:justify-end transition-opacity duration-200 ${
        open ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
      }`}
      role="dialog"
      aria-modal={open ? 'true' : undefined}
      aria-label="Sync AI Assistant"
    >
      {/* Backdrop */}
      <div
        onClick={onClose}
        className={`fixed inset-0 bg-[#0A0A0A]/32 transition-opacity duration-200 ${
          open ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Permanently Mounted Glass Bottom Sheet (mobile) / Side Panel (desktop) */}
      <section
        data-testid="sync-drawer"
        className={`relative z-10 w-full max-h-[88vh] lg:max-h-none lg:h-[calc(100vh-32px)] lg:w-[448px] xl:w-[476px] lg:m-4 bg-[#FAFAF7] rounded-t-[24px] lg:rounded-[24px] border border-white/80 shadow-[0_24px_64px_rgba(10,10,10,0.22)] flex flex-col overflow-hidden transition-[transform,opacity] duration-200 ease-out ${
          open
            ? 'translate-y-0 lg:translate-x-0 opacity-100'
            : 'translate-y-7 lg:translate-y-0 lg:translate-x-7 opacity-0'
        }`}
      >
        {/* Mobile Drag Handle */}
        <div className="lg:hidden pt-2.5 pb-1 flex justify-center shrink-0 bg-white">
          <div className="w-10 h-1 rounded-full bg-[#0A0A0A]/18" />
        </div>

        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#0A0A0A]/8 flex items-center justify-between gap-3 shrink-0 bg-white/95 backdrop-blur-md">
          <div className="flex items-center gap-3 min-w-0">
            <SyncIcon
              unitId={profile.unitId}
              role={profile.role}
              size="md"
              answering={sending}
              className="shadow-sm"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-base font-extrabold text-[#0A0A0A] truncate">
                  Sync
                </h2>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#FFF4CC] text-[#0A0A0A] text-[11px] font-bold whitespace-nowrap">
                  {unitLabel}
                </span>
              </div>
              <p className="text-xs text-[#5C5C5C] tabular-nums">
                {quota.remaining}/{quota.limit} questions left today
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleResetChat}
                aria-label="Start new Sync conversation"
                title="New conversation"
                className="min-h-[40px] min-w-[40px] rounded-full flex items-center justify-center text-[#5C5C5C] hover:text-[#0A0A0A] hover:bg-[#0A0A0A]/6 transition-colors"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Sync"
              className="min-h-[40px] min-w-[40px] rounded-full flex items-center justify-center text-[#0A0A0A] hover:bg-[#0A0A0A]/8 transition-colors"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Source Detail Overlay (opens when user taps any Source chip or SOP footer chip) */}
        {activeSource ? (
          <div
            data-testid="sync-source-viewer"
            className="flex-1 overflow-y-auto p-5 bg-[#FAFAF7] space-y-4"
          >
            <button
              type="button"
              onClick={() => setActiveSource(null)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0A0A0A] hover:text-[#5C5C5C] min-h-[36px]"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              Back to chat
            </button>

            <div className="bg-white rounded-2xl p-5 shadow-[0_2px_10px_rgba(10,10,10,0.05)] border border-[#0A0A0A]/6 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Chip tone="yellow">{activeSource.label}</Chip>
                {activeSource.subtitle && (
                  <span className="text-xs font-medium text-[#5C5C5C]">
                    {activeSource.subtitle}
                  </span>
                )}
              </div>

              <h3 className="font-display text-lg font-extrabold text-[#0A0A0A] leading-snug">
                {activeSource.detailTitle}
              </h3>
              <p className="text-xs font-semibold text-[#5C5C5C]">
                {activeSource.detailMeta}
              </p>

              <div className="pt-2 border-t border-[#0A0A0A]/8 text-sm text-[#0A0A0A] leading-relaxed whitespace-pre-line">
                {activeSource.detailBody}
              </div>

              {activeSource.detailBullets && activeSource.detailBullets.length > 0 && (
                <div className="pt-2 space-y-1.5">
                  <p className="text-xs font-bold text-[#5C5C5C] uppercase tracking-wider">
                    Items &amp; Details
                  </p>
                  <ul className="space-y-1.5">
                    {activeSource.detailBullets.map((b, i) => (
                      <li
                        key={i}
                        className="text-sm text-[#0A0A0A] flex items-start gap-2"
                      >
                        <span
                          aria-hidden="true"
                          className="w-1.5 h-1.5 rounded-full bg-[#FFC20E] mt-2 shrink-0"
                        />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="pt-3 flex flex-wrap items-center gap-2.5">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => handleOpenSourceTab(activeSource)}
                  rightIcon={<ArrowUpRight className="w-4 h-4" aria-hidden="true" />}
                >
                  Open in {TAB_LABELS[activeSource.targetTab]}
                </Button>
                {activeSource.fileUrl && (
                  <a
                    href={activeSource.fileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-4 rounded-full text-xs font-bold bg-[#0A0A0A]/5 text-[#0A0A0A] hover:bg-[#0A0A0A]/10 transition-colors"
                  >
                    Open attached file
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* Main Chat Transcript */
          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto px-4 py-4 space-y-4 bg-[#FAFAF7]"
          >
            {/* Welcome Bubble (always visible at top of session) */}
            <div className="flex items-start gap-2.5">
              <SyncIcon
                unitId={profile.unitId}
                role={profile.role}
                size="sm"
                className="mt-0.5"
              />
              <div className="max-w-[88%] bg-white rounded-2xl rounded-tl-md px-4 py-3.5 shadow-[0_2px_10px_rgba(10,10,10,0.05)] border border-[#0A0A0A]/6 space-y-1.5">
                <p className="text-sm font-semibold text-[#0A0A0A] leading-relaxed">
                  Hi {firstName}, I&apos;m Sync. Ask me for setup steps, packing lists,
                  rehearsal checks, or your SOPs.
                </p>
                <p className="text-xs text-[#5C5C5C]">
                  Every step comes straight from your unit&apos;s stored SOPs, rosters,
                  and schedule.
                </p>
              </div>
            </div>

            {/* Offline Notice (Sync is the only feature disabled while offline) */}
            {!isOnline && (
              <div
                role="status"
                data-testid="sync-offline-notice"
                className="rounded-2xl bg-[#0A0A0A] text-white border border-[#FFC20E]/50 px-4 py-3 flex items-start gap-2.5"
              >
                <span className="w-7 h-7 rounded-full bg-[#FFC20E] text-[#0A0A0A] flex items-center justify-center shrink-0 mt-0.5">
                  <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-white">
                    Sync is paused while you&apos;re offline
                  </p>
                  <p className="text-[11px] text-white/75 mt-0.5 leading-relaxed">
                    Sync needs an internet connection. Your saved SOPs, checklist, roster, ID card, and availability stay ready offline.
                  </p>
                </div>
              </div>
            )}

            {/* Quick-Action Chips */}
            <div
              aria-label="Quick questions for Sync"
              data-testid="sync-quick-actions"
              className="flex flex-wrap gap-2 pl-10"
            >
              {quickActions.map((chipText) => (
                <button
                  key={chipText}
                  type="button"
                  disabled={!isOnline || sending || isLimitReached}
                  onClick={() => void handleSend(chipText)}
                  className="min-h-[38px] px-3.5 py-2 rounded-full text-xs font-bold bg-white text-[#0A0A0A] border border-[#0A0A0A]/10 shadow-[0_1px_4px_rgba(10,10,10,0.04)] hover:bg-[#FFF4CC] hover:border-[#FFC20E] active:scale-[0.97] transition-all disabled:opacity-50 text-left"
                >
                  {chipText}
                </button>
              ))}
            </div>

            {/* Messages */}
            {messages.map((msg, idx) => {
              if (msg.role === 'user') {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[84%] bg-[#0A0A0A] text-white rounded-2xl rounded-tr-md px-4 py-3 text-sm leading-relaxed shadow-[0_4px_12px_rgba(10,10,10,0.12)]">
                      {msg.text}
                    </div>
                  </div>
                );
              }

              const isCurrentlyStreaming = sending && streamingMsgId === msg.id;
              const hasBlocks = Boolean(msg.blocks && msg.blocks.length > 0);
              const introText = msg.intro ?? msg.text;

              return (
                <div
                  key={msg.id}
                  className="flex items-start gap-2.5"
                  data-testid={
                    isCurrentlyStreaming ? 'sync-streaming-msg' : 'sync-assistant-msg'
                  }
                >
                  <SyncIcon
                    unitId={profile.unitId}
                    role={profile.role}
                    size="sm"
                    answering={isCurrentlyStreaming}
                    className="mt-0.5 shrink-0"
                  />
                  <div className="min-w-0 flex-1 max-w-[90%] space-y-3">
                    {/* Friendly Intro Line */}
                    {introText && (
                      <div className="bg-white rounded-2xl rounded-tl-md px-4 py-3 text-sm font-medium text-[#0A0A0A] leading-relaxed shadow-[0_2px_10px_rgba(10,10,10,0.05)] border border-[#0A0A0A]/6">
                        {hasBlocks ? <p>{introText}</p> : renderFormattedLines(introText)}
                        {isCurrentlyStreaming && (
                          <span
                            aria-hidden="true"
                            className="inline-block w-1.5 h-3.5 ml-1 align-middle rounded-full bg-[#FFC20E] animate-pulse"
                          />
                        )}
                      </div>
                    )}

                    {/* Rich Structured Block Cards (render one by one as they arrive!) */}
                    {hasBlocks && msg.blocks && (
                      <SyncBlockCards
                        blocks={msg.blocks}
                        unitId={profile.unitId}
                        unitName={unitLabel}
                        sourceLookup={sourceLookupMap}
                        checkedStepIds={checkedSteps}
                        onToggleStep={handleToggleStep}
                        onSaveChecklist={handleSaveStepsBlock}
                        onOpenSource={setActiveSource}
                        onNavigate={(tab) => {
                          onClose();
                          onNavigate(tab);
                        }}
                        onOpenPackingList={(templateId) => {
                          openPackingSection({ templateId: templateId ?? null });
                          onClose();
                          onNavigate('rosters');
                        }}
                        nowMs={nowMs}
                      />
                    )}

                    {/* Clarification Option Chips (only when event is ambiguous) */}
                    {!isCurrentlyStreaming && msg.clarification && (
                      <SyncClarificationBar
                        clarification={msg.clarification}
                        disabled={sending || isLimitReached}
                        onSelectOption={(opt) =>
                          void handleSend(mapClarificationOptionToQuestion(opt))
                        }
                      />
                    )}

                    {/* Clickable Source Chips */}
                    {!isCurrentlyStreaming && msg.sources && msg.sources.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-bold text-[#5C5C5C] mr-0.5">
                          Source:
                        </span>
                        {msg.sources.map((src) => (
                          <button
                            key={src.id}
                            type="button"
                            onClick={() => setActiveSource(src)}
                            className="inline-flex items-center gap-1.5 min-h-[30px] px-3 py-1 rounded-full bg-[#FFF4CC] text-[#0A0A0A] text-xs font-bold hover:bg-[#FFC20E] active:scale-[0.97] transition-all"
                          >
                            {src.kind === 'roster' || src.kind === 'service' ? (
                              <CalendarClock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            ) : (
                              <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            )}
                            <span className="truncate max-w-[200px]">{src.label}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Quick Follow-Up Chips */}
                    {!isCurrentlyStreaming && msg.followUps && msg.followUps.length > 0 && (
                      <SyncFollowUpChips
                        followUps={msg.followUps}
                        disabled={sending || isLimitReached}
                        onSelect={(chip) => handleFollowUpTap(chip, msg)}
                      />
                    )}

                    {/* Thumbs Up / Thumbs Down Feedback Row */}
                    {!isCurrentlyStreaming && (
                      <div className="flex items-center gap-1.5 pt-0.5">
                        <button
                          type="button"
                          disabled={Boolean(msg.rating)}
                          onClick={() => void handleRateMessage(msg, idx, 'up')}
                          aria-label="Mark answer helpful"
                          aria-pressed={msg.rating === 'up'}
                          className={`min-h-[32px] min-w-[32px] px-2 rounded-full inline-flex items-center justify-center transition-colors ${
                            msg.rating === 'up'
                              ? 'bg-[#FFC20E] text-[#0A0A0A]'
                              : 'text-[#5C5C5C] hover:bg-[#0A0A0A]/6 hover:text-[#0A0A0A] disabled:opacity-40'
                          }`}
                        >
                          <ThumbsUp className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(msg.rating)}
                          onClick={() => void handleRateMessage(msg, idx, 'down')}
                          aria-label="Mark answer not helpful"
                          aria-pressed={msg.rating === 'down'}
                          className={`min-h-[32px] min-w-[32px] px-2 rounded-full inline-flex items-center justify-center transition-colors ${
                            msg.rating === 'down'
                              ? 'bg-[#0A0A0A] text-white'
                              : 'text-[#5C5C5C] hover:bg-[#0A0A0A]/6 hover:text-[#0A0A0A] disabled:opacity-40'
                          }`}
                        >
                          <ThumbsDown className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        {msg.rating && (
                          <span className="text-[11px] font-medium text-[#5C5C5C] ml-1">
                            Thanks for the feedback
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {/* Unit-Themed Glass Thinking Bubble (shown strictly before first streamed intro/block arrives) */}
            {sending && !streamingMsgId && (
              <SyncThinkingBubble
                unitId={profile.unitId}
                role={profile.role}
                question={activeQuestion}
                cycleSeed={cycleSeed}
              />
            )}

            {/* Friendly Failure-Specific Error Card with Retry */}
            {chatError && (
              <div
                role="alert"
                data-testid="sync-error-card"
                data-error-type={chatError.type}
                className="bg-[#FFF4CC] border border-[#FFC20E] rounded-2xl px-4 py-3.5 text-sm text-[#0A0A0A] space-y-2.5 shadow-[0_2px_10px_rgba(10,10,10,0.05)]"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle
                    className="w-4 h-4 text-[#0A0A0A] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="font-display text-sm font-extrabold text-[#0A0A0A]">
                      {chatError.title}
                    </p>
                    <p className="text-xs font-medium text-[#0A0A0A]/85 leading-relaxed">
                      {chatError.friendlyMessage}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pl-6">
                  {chatError.retryable && lastFailedQuestion && (
                    <button
                      type="button"
                      data-testid="sync-retry-btn"
                      disabled={sending}
                      onClick={() => void handleSend(lastFailedQuestion)}
                      className="inline-flex items-center gap-1.5 min-h-[34px] px-3.5 rounded-full bg-[#0A0A0A] text-white text-xs font-bold hover:bg-[#0A0A0A]/85 active:scale-[0.97] transition-all disabled:opacity-50"
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      Retry
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setChatError(null);
                      setLastFailedQuestion(null);
                    }}
                    aria-label="Dismiss error"
                    className="min-h-[34px] px-3 rounded-full text-xs font-bold text-[#0A0A0A] hover:bg-[#0A0A0A]/8 transition-colors"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Composer Input Bar */}
        {!activeSource && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend(draft);
            }}
            className="p-3.5 border-t border-[#0A0A0A]/8 bg-white shrink-0 pb-safe"
          >
            <div className="flex items-center gap-2">
              <label htmlFor="sync-chat-input" className="sr-only">
                Ask Sync a question
              </label>
              <input
                id="sync-chat-input"
                ref={inputRef}
                type="text"
                value={draft}
                maxLength={MAX_SYNC_QUESTION_CHARS}
                disabled={!isOnline || sending || isLimitReached}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={
                  !isOnline
                    ? 'Reconnect to ask Sync a question…'
                    : isLimitReached
                      ? "You've reached today's message limit"
                      : 'Ask about setup steps, packing, rehearsal, or SOPs…'
                }
                className="flex-1 min-h-[46px] px-4 rounded-xl bg-[#FAFAF7] border border-[#0A0A0A]/12 text-sm text-[#0A0A0A] placeholder:text-[#5C5C5C]/70 focus:outline-none focus:border-[#0A0A0A] focus:ring-2 focus:ring-[#FFC20E]/50 disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={!isOnline || sending || isLimitReached || !draft.trim()}
                aria-label="Send message to Sync"
                className="min-h-[46px] min-w-[46px] px-4 rounded-full bg-[#FFC20E] text-[#0A0A0A] font-bold hover:bg-[#E8AE00] active:scale-[0.96] transition-all inline-flex items-center justify-center disabled:opacity-45 disabled:pointer-events-none"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
