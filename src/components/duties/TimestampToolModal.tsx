import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  Flag,
  Link2,
  Pause,
  Play,
  RotateCcw,
  Send,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from '../ui';
import { useAuth } from '../../context/AuthContext';
import {
  TIMESTAMP_MARK_CATEGORIES,
  buildTimestampsExportText,
  buildWhatsAppShareUrl,
  findAssignedEditorForService,
  formatElapsedTimecode,
  formatFriendlyDateShort,
  getTimestampCategoryLabel,
  isValidExternalLink,
} from '../../domain/dutyPipeline';
import type {
  RosterEntry,
  TimestampMark,
  TimestampMarkCategory,
  TimestampSession,
} from '../../types/synergy';

interface TimestampToolModalProps {
  open: boolean;
  entry: RosterEntry;
  onClose: () => void;
  onSent?: () => void;
}

const TIMER_LOCAL_PREFIX = 'synergy_ts_live_v1_';

interface LiveTimerSnapshot {
  timerStartedAtMs: number | null;
  accumulatedMs: number;
  timerRestartedAtIso: string;
  marks: TimestampMark[];
  rawRecordingUrl: string;
  updatedAtMs: number;
}

function readLocalTimerSnapshot(entryId: string): LiveTimerSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${TIMER_LOCAL_PREFIX}${entryId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LiveTimerSnapshot>;
    return {
      timerStartedAtMs:
        typeof parsed.timerStartedAtMs === 'number' ? parsed.timerStartedAtMs : null,
      accumulatedMs: typeof parsed.accumulatedMs === 'number' ? parsed.accumulatedMs : 0,
      timerRestartedAtIso:
        typeof parsed.timerRestartedAtIso === 'string' ? parsed.timerRestartedAtIso : '',
      marks: Array.isArray(parsed.marks) ? parsed.marks : [],
      rawRecordingUrl: typeof parsed.rawRecordingUrl === 'string' ? parsed.rawRecordingUrl : '',
      updatedAtMs: typeof parsed.updatedAtMs === 'number' ? parsed.updatedAtMs : 0,
    };
  } catch {
    return null;
  }
}

function writeLocalTimerSnapshot(entryId: string, snap: LiveTimerSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${TIMER_LOCAL_PREFIX}${entryId}`, JSON.stringify(snap));
  } catch {
    // Non-fatal
  }
}

export const TimestampToolModal: React.FC<TimestampToolModalProps> = ({
  open,
  entry,
  onClose,
  onSent,
}) => {
  const {
    profile,
    rosterEntries,
    dutyTypes,
    timestampSessions,
    saveTimestampSession,
    sendTimestampsToEditor,
    toggleDutyChecklistStep,
    isOnline,
  } = useAuth();

  const existingSession = useMemo(
    () => timestampSessions.find((s) => s.rosterEntryId === entry.id) ?? null,
    [timestampSessions, entry.id],
  );

  const editorLookup = useMemo(
    () =>
      findAssignedEditorForService({
        date: entry.date,
        serviceName: entry.serviceName,
        rosterEntries,
        dutyTypes,
      }),
    [entry.date, entry.serviceName, rosterEntries, dutyTypes],
  );

  // Hydrate timer state from the freshest of localStorage snapshot or stored session
  const [timerStartedAtMs, setTimerStartedAtMs] = useState<number | null>(null);
  const [accumulatedMs, setAccumulatedMs] = useState<number>(0);
  const [timerRestartedAtIso, setTimerRestartedAtIso] = useState<string>('');
  const [marks, setMarks] = useState<TimestampMark[]>([]);
  const [rawRecordingUrl, setRawRecordingUrl] = useState<string>('');
  const [nowTickMs, setNowTickMs] = useState<number>(() => Date.now());

  const [selectedCategory, setSelectedCategory] = useState<TimestampMarkCategory>('mistake');
  const [noteInput, setNoteInput] = useState('');
  const [editingMarkId, setEditingMarkId] = useState<string | null>(null);
  const [editingNote, setEditingNote] = useState('');
  const [editingCategory, setEditingCategory] = useState<TimestampMarkCategory>('mistake');

  const [sending, setSending] = useState(false);
  const [sentNotice, setSentNotice] = useState<string | null>(null);
  const [copiedNotice, setCopiedNotice] = useState(false);
  const [lastMarkedFlash, setLastMarkedFlash] = useState<string | null>(null);

  const hydratedKeyRef = React.useRef<string>('');
  useEffect(() => {
    if (!open) {
      hydratedKeyRef.current = '';
      return;
    }
    const key = `${entry.id}`;
    if (hydratedKeyRef.current === key) return;
    hydratedKeyRef.current = key;
    const localSnap = readLocalTimerSnapshot(entry.id);
    if (localSnap && localSnap.marks.length >= (existingSession?.marks.length ?? 0)) {
      setTimerStartedAtMs(localSnap.timerStartedAtMs);
      setAccumulatedMs(localSnap.accumulatedMs);
      setTimerRestartedAtIso(localSnap.timerRestartedAtIso || existingSession?.timerRestartedAtIso || '');
      setMarks(localSnap.marks);
      setRawRecordingUrl(localSnap.rawRecordingUrl || existingSession?.rawRecordingUrl || '');
    } else if (existingSession) {
      setTimerStartedAtMs(existingSession.timerStartedAtMs);
      setAccumulatedMs(existingSession.accumulatedMs);
      setTimerRestartedAtIso(existingSession.timerRestartedAtIso);
      setMarks(existingSession.marks);
      setRawRecordingUrl(existingSession.rawRecordingUrl);
    } else {
      setTimerStartedAtMs(null);
      setAccumulatedMs(0);
      setTimerRestartedAtIso('');
      setMarks([]);
      setRawRecordingUrl('');
    }
    setSentNotice(null);
  }, [open, entry.id, existingSession]);

  // Smooth 250ms UI tick while running; elapsed calculation uses wall-clock timestamps so screen lock never drifts
  useEffect(() => {
    if (!open || timerStartedAtMs === null) return;
    const id = window.setInterval(() => setNowTickMs(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [open, timerStartedAtMs]);

  const currentElapsedMs =
    accumulatedMs + (timerStartedAtMs !== null ? Math.max(0, nowTickMs - timerStartedAtMs) : 0);
  const currentTimecode = formatElapsedTimecode(currentElapsedMs);
  const isRunning = timerStartedAtMs !== null;

  const persistSession = useCallback(
    (next: {
      timerStartedAtMs: number | null;
      accumulatedMs: number;
      timerRestartedAtIso: string;
      marks: TimestampMark[];
      rawRecordingUrl: string;
    }) => {
      writeLocalTimerSnapshot(entry.id, {
        ...next,
        updatedAtMs: Date.now(),
      });
      const sessionDoc: TimestampSession = {
        id: existingSession?.id || `ts_${entry.id}`,
        rosterEntryId: entry.id,
        serviceName: entry.serviceName,
        date: entry.date,
        unitId: entry.unitId,
        authorUid: profile?.uid ?? entry.assignedUserId ?? 'local',
        authorName: profile?.displayName ?? entry.assignedUserName ?? 'Timestamp Taker',
        editorUid: editorLookup.editorEntry?.assignedUserId ?? existingSession?.editorUid ?? '',
        editorName: editorLookup.editorEntry?.assignedUserName ?? existingSession?.editorName ?? '',
        timerStartedAtMs: next.timerStartedAtMs,
        accumulatedMs: next.accumulatedMs,
        timerRestartedAtIso: next.timerRestartedAtIso,
        marks: next.marks,
        rawRecordingUrl: next.rawRecordingUrl,
        formattedText: buildTimestampsExportText({
          serviceName: entry.serviceName,
          date: entry.date,
          marks: next.marks,
          rawRecordingUrl: next.rawRecordingUrl,
          authorName: profile?.fullName ?? entry.assignedUserName,
        }),
        sentAtIso: existingSession?.sentAtIso ?? '',
        receivedAtIso: existingSession?.receivedAtIso ?? '',
        receivedByUid: existingSession?.receivedByUid ?? '',
        receivedByName: existingSession?.receivedByName ?? '',
      };
      void saveTimestampSession(sessionDoc);
    },
    [entry, existingSession, profile, editorLookup.editorEntry, saveTimestampSession],
  );

  const handleStart = () => {
    if (isRunning) return;
    const now = Date.now();
    setNowTickMs(now);
    setTimerStartedAtMs(now);
    persistSession({
      timerStartedAtMs: now,
      accumulatedMs,
      timerRestartedAtIso,
      marks,
      rawRecordingUrl,
    });
  };

  const handlePause = () => {
    if (!isRunning || timerStartedAtMs === null) return;
    const now = Date.now();
    const total = accumulatedMs + Math.max(0, now - timerStartedAtMs);
    setAccumulatedMs(total);
    setTimerStartedAtMs(null);
    setNowTickMs(now);
    persistSession({
      timerStartedAtMs: null,
      accumulatedMs: total,
      timerRestartedAtIso,
      marks,
      rawRecordingUrl,
    });
  };

  const handleRestartForMessage = async () => {
    const now = Date.now();
    const iso = new Date(now).toISOString();
    setAccumulatedMs(0);
    setTimerStartedAtMs(now);
    setTimerRestartedAtIso(iso);
    setNowTickMs(now);
    persistSession({
      timerStartedAtMs: now,
      accumulatedMs: 0,
      timerRestartedAtIso: iso,
      marks,
      rawRecordingUrl,
    });
    // Automatically tick Step 5 ("Restart the message timer when the message starts")
    await toggleDutyChecklistStep(entry, 'ts-step-5', true, {
      note: `Timer restarted at ${new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
    });
  };

  const handleAddMark = async () => {
    const now = Date.now();
    const elapsed =
      accumulatedMs + (timerStartedAtMs !== null ? Math.max(0, now - timerStartedAtMs) : 0);
    const tc = formatElapsedTimecode(elapsed);
    const newMark: TimestampMark = {
      id: `mk_${now}_${Math.random().toString(36).slice(2, 6)}`,
      elapsedMs: elapsed,
      timecode: tc,
      category: selectedCategory,
      note: noteInput.trim(),
      createdAtIso: new Date(now).toISOString(),
    };
    const nextMarks = [...marks, newMark];
    setMarks(nextMarks);
    setNoteInput('');
    setLastMarkedFlash(`${tc} · ${getTimestampCategoryLabel(selectedCategory)}`);
    window.setTimeout(() => setLastMarkedFlash(null), 1600);
    persistSession({
      timerStartedAtMs,
      accumulatedMs,
      timerRestartedAtIso,
      marks: nextMarks,
      rawRecordingUrl,
    });
    if (marks.length === 0) {
      await toggleDutyChecklistStep(entry, 'ts-step-6', true, {
        note: 'Marked timestamps during teaching',
      });
    }
  };

  const handleDeleteMark = (markId: string) => {
    const nextMarks = marks.filter((m) => m.id !== markId);
    setMarks(nextMarks);
    persistSession({
      timerStartedAtMs,
      accumulatedMs,
      timerRestartedAtIso,
      marks: nextMarks,
      rawRecordingUrl,
    });
  };

  const handleSaveEditMark = (markId: string) => {
    const nextMarks = marks.map((m) =>
      m.id === markId
        ? { ...m, category: editingCategory, note: editingNote.trim() }
        : m,
    );
    setMarks(nextMarks);
    setEditingMarkId(null);
    persistSession({
      timerStartedAtMs,
      accumulatedMs,
      timerRestartedAtIso,
      marks: nextMarks,
      rawRecordingUrl,
    });
  };

  const exportText = useMemo(
    () =>
      buildTimestampsExportText({
        serviceName: entry.serviceName,
        date: entry.date,
        marks,
        rawRecordingUrl,
        authorName: profile?.fullName ?? entry.assignedUserName,
      }),
    [entry.serviceName, entry.date, marks, rawRecordingUrl, profile?.fullName, entry.assignedUserName],
  );

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(exportText);
      setCopiedNotice(true);
      window.setTimeout(() => setCopiedNotice(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleSaveAndSend = async () => {
    setSending(true);
    try {
      // Pause timer cleanly on send so final elapsed is stored
      const now = Date.now();
      const finalAccumulated =
        accumulatedMs + (timerStartedAtMs !== null ? Math.max(0, now - timerStartedAtMs) : 0);
      setAccumulatedMs(finalAccumulated);
      setTimerStartedAtMs(null);

      writeLocalTimerSnapshot(entry.id, {
        timerStartedAtMs: null,
        accumulatedMs: finalAccumulated,
        timerRestartedAtIso,
        marks,
        rawRecordingUrl: rawRecordingUrl.trim(),
        updatedAtMs: now,
      });

      const res = await sendTimestampsToEditor({
        entry,
        marks,
        rawRecordingUrl: rawRecordingUrl.trim(),
        accumulatedMs: finalAccumulated,
        timerRestartedAtIso,
      });

      if (res.missingEditorWarning) {
        setSentNotice(
          `Saved to pipeline. ${res.missingEditorWarning}`,
        );
      } else {
        setSentNotice(
          `Timestamps sent to ${editorLookup.editorEntry?.assignedUserName ?? 'Audio Editor'} and pipeline moved to Timestamps sent.`,
        );
      }
      onSent?.();
    } finally {
      setSending(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Timestamp Tool"
    >
      <div className="w-full max-w-2xl max-h-[94vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#FAFAF7] border border-black/10 shadow-2xl flex flex-col">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 bg-[#FAFAF7]/95 backdrop-blur px-5 py-4 border-b border-black/10">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-[#0A0A0A] truncate">
              Timestamp Tool
            </h2>
            <p className="text-xs text-[#5C5C5C] truncate">
              {entry.serviceName} · {formatFriendlyDateShort(entry.date)} ·{' '}
              {isOnline ? 'Synced & auto-saved offline' : 'Offline — saving locally'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Timestamp Tool"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#5C5C5C] hover:bg-black/5"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Reminder that Hub does not replace actual recordings */}
          <div className="rounded-2xl bg-[#FFF4CC] border border-[#FFC20E]/40 px-4 py-3 flex items-start gap-3">
            <AlertTriangle className="w-4 h-4 text-[#8A6100] shrink-0 mt-0.5" />
            <p className="text-xs text-[#594100] leading-relaxed">
              <strong>Reminder:</strong> Synergy Hub does not record audio. Make sure your primary
              and backup recorders (Steps 3 and 4) are actively recording. Your timer and marks stay
              saved locally even if your phone locks or reloads.
            </p>
          </div>

          {/* Missing Editor pre-service warning */}
          {editorLookup.missingWarning ? (
            <div
              data-testid="timestamp-missing-editor-warning"
              className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 flex items-start gap-3"
            >
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <p className="text-xs text-red-800 leading-relaxed">
                {editorLookup.missingWarning}
              </p>
            </div>
          ) : (
            <div className="text-xs text-[#5C5C5C] flex items-center justify-between gap-2 px-1">
              <span>
                Assigned Audio Editor:{' '}
                <strong className="text-[#0A0A0A]">
                  {editorLookup.editorEntry?.assignedUserName}
                </strong>
              </span>
              {timerRestartedAtIso && (
                <span className="text-emerald-700 font-medium">
                  Message timer restarted
                </span>
              )}
            </div>
          )}

          {/* Big Timer Card */}
          <div className="rounded-3xl bg-[#0A0A0A] text-white p-5 sm:p-6">
            <div className="flex items-center justify-between text-xs text-white/60 mb-2">
              <span className="flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#FFC20E]" />
                Message Timer
              </span>
              <span>
                {isRunning ? 'Running' : currentElapsedMs > 0 ? 'Paused' : 'Ready'} ·{' '}
                {marks.length} {marks.length === 1 ? 'mark' : 'marks'}
              </span>
            </div>
            <div
              data-testid="timestamp-timer-display"
              className="text-4xl sm:text-5xl font-mono tabular-nums font-bold tracking-tight text-center py-3 text-white"
            >
              {currentTimecode}
            </div>
            <div className="grid grid-cols-3 gap-2.5 mt-3">
              {!isRunning ? (
                <button
                  type="button"
                  data-testid="timestamp-start-btn"
                  onClick={handleStart}
                  className="min-h-[44px] rounded-xl bg-[#FFC20E] text-[#0A0A0A] font-semibold text-sm flex items-center justify-center gap-1.5 hover:bg-[#f0b400] whitespace-nowrap"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Start
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="timestamp-pause-btn"
                  onClick={handlePause}
                  className="min-h-[44px] rounded-xl bg-white/15 text-white font-semibold text-sm flex items-center justify-center gap-1.5 hover:bg-white/25 whitespace-nowrap"
                >
                  <Pause className="w-4 h-4" />
                  Pause
                </button>
              )}
              <button
                type="button"
                data-testid="timestamp-restart-btn"
                onClick={() => void handleRestartForMessage()}
                className="min-h-[44px] col-span-2 rounded-xl bg-white text-[#0A0A0A] font-semibold text-sm flex items-center justify-center gap-1.5 hover:bg-white/90 whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4" />
                Restart at Message Start
              </button>
            </div>
          </div>

          {/* Category Chips + Optional Note + Large One-Tap Mark Button */}
          <div className="rounded-2xl bg-white border border-black/10 p-4 space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-[#5C5C5C]">
                Error category
              </span>
              {lastMarkedFlash && (
                <span className="text-xs font-medium text-emerald-700 flex items-center gap-1">
                  <Check className="w-3.5 h-3.5" />
                  Marked {lastMarkedFlash}
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {TIMESTAMP_MARK_CATEGORIES.map((cat) => {
                const active = selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    data-testid={`timestamp-cat-${cat.id}`}
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-medium transition whitespace-nowrap ${
                      active
                        ? 'bg-[#0A0A0A] text-white'
                        : 'bg-[#F3F3EE] text-[#222222] hover:bg-[#E8E8E0]'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                data-testid="timestamp-note-input"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleAddMark();
                  }
                }}
                placeholder="Optional short note (e.g. skipped scripture verse, mic pop)"
                className="flex-1 min-h-[48px] rounded-xl border border-black/15 bg-[#FAFAF7] px-3.5 text-sm text-[#0A0A0A] placeholder:text-[#767676] focus:outline-none focus:ring-2 focus:ring-[#FFC20E]"
              />
              <button
                type="button"
                data-testid="timestamp-mark-btn"
                onClick={() => void handleAddMark()}
                className="min-h-[52px] sm:min-w-[148px] px-5 rounded-xl bg-[#FFC20E] text-[#0A0A0A] font-bold text-base flex items-center justify-center gap-2 hover:bg-[#f0b400] active:scale-[0.99] transition whitespace-nowrap shrink-0"
              >
                <Flag className="w-4 h-4" />
                Mark {currentTimecode}
              </button>
            </div>
          </div>

          {/* Recorded Marks List */}
          <div className="rounded-2xl bg-white border border-black/10 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#0A0A0A]">
                Recorded Marks ({marks.length})
              </h3>
              <button
                type="button"
                onClick={() => void handleCopyText()}
                className="text-xs font-medium text-[#0A0A0A] hover:underline flex items-center gap-1"
              >
                {copiedNotice ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy clean text
                  </>
                )}
              </button>
            </div>

            {marks.length === 0 ? (
              <p className="text-xs text-[#5C5C5C] py-3 text-center">
                No marks yet. Tap <strong>Mark</strong> whenever an error, noise, or pause happens
                during the teaching.
              </p>
            ) : (
              <ul className="divide-y divide-black/10" data-testid="timestamp-marks-list">
                {marks.map((mark) => {
                  const isEditing = editingMarkId === mark.id;
                  return (
                    <li key={mark.id} className="py-2.5 flex items-start justify-between gap-3">
                      {isEditing ? (
                        <div className="flex-1 space-y-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono tabular-nums text-xs font-semibold text-[#0A0A0A]">
                              {mark.timecode}
                            </span>
                            <select
                              value={editingCategory}
                              onChange={(e) =>
                                setEditingCategory(e.target.value as TimestampMarkCategory)
                              }
                              className="rounded-lg border border-black/15 bg-[#FAFAF7] px-2 py-1 text-xs"
                            >
                              {TIMESTAMP_MARK_CATEGORIES.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={editingNote}
                              onChange={(e) => setEditingNote(e.target.value)}
                              className="flex-1 rounded-lg border border-black/15 px-2.5 py-1.5 text-xs"
                              placeholder="Edit note"
                            />
                            <Button
                              size="sm"
                              onClick={() => handleSaveEditMark(mark.id)}
                            >
                              Save
                            </Button>
                            <Button
                              size="sm"
                              variant="outlined"
                              onClick={() => setEditingMarkId(null)}
                            >
                              Cancel
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="min-w-0">
                            <div className="text-sm text-[#0A0A0A]">
                              <span className="font-mono tabular-nums font-semibold mr-2">
                                {mark.timecode}
                              </span>
                              <span className="font-medium">
                                {getTimestampCategoryLabel(mark.category)}
                              </span>
                            </div>
                            {mark.note && (
                              <p className="text-xs text-[#5C5C5C] mt-0.5 break-words">
                                {mark.note}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              aria-label="Edit mark"
                              onClick={() => {
                                setEditingMarkId(mark.id);
                                setEditingCategory(mark.category);
                                setEditingNote(mark.note);
                              }}
                              className="p-2 rounded-lg text-[#5C5C5C] hover:bg-black/5"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label="Delete mark"
                              onClick={() => handleDeleteMark(mark.id)}
                              className="p-2 rounded-lg text-[#5C5C5C] hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Optional Raw Recording Link + Send & WhatsApp Fallback */}
          <div className="rounded-2xl bg-white border border-black/10 p-4 space-y-3">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-[#0A0A0A] flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5 text-[#5C5C5C]" />
                Raw recording link (optional now — Drive / cloud storage URL)
              </span>
              <input
                type="url"
                data-testid="timestamp-raw-link-input"
                value={rawRecordingUrl}
                onChange={(e) => {
                  const val = e.target.value;
                  setRawRecordingUrl(val);
                  writeLocalTimerSnapshot(entry.id, {
                    timerStartedAtMs,
                    accumulatedMs,
                    timerRestartedAtIso,
                    marks,
                    rawRecordingUrl: val,
                    updatedAtMs: Date.now(),
                  });
                }}
                placeholder="https://drive.google.com/file/d/..."
                className="w-full min-h-[44px] rounded-xl border border-black/15 bg-[#FAFAF7] px-3.5 text-sm text-[#0A0A0A] placeholder:text-[#767676] focus:outline-none focus:ring-2 focus:ring-[#FFC20E]"
              />
            </label>
            {rawRecordingUrl.trim() && !isValidExternalLink(rawRecordingUrl) && (
              <p className="text-xs text-amber-700">
                Include https:// so the Audio Editor can open the raw recording directly.
              </p>
            )}

            {sentNotice && (
              <div
                data-testid="timestamp-sent-confirmation"
                className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 flex items-start gap-2.5"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <p className="text-xs text-emerald-900">{sentNotice}</p>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <Button
                type="button"
                data-testid="timestamp-send-btn"
                onClick={() => void handleSaveAndSend()}
                disabled={sending}
                className="flex-1 min-h-[48px] justify-center"
              >
                <Send className="w-4 h-4" />
                {sending
                  ? 'Sending…'
                  : editorLookup.editorEntry
                    ? `Save & Send to ${editorLookup.editorEntry.assignedUserName}`
                    : 'Save & Send to Pipeline'}
              </Button>
              <a
                href={buildWhatsAppShareUrl(exportText)}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[48px] px-4 rounded-xl border border-black/15 bg-white text-[#0A0A0A] text-sm font-medium flex items-center justify-center gap-2 hover:bg-black/5 whitespace-nowrap shrink-0"
              >
                <Share2 className="w-4 h-4" />
                Share to WhatsApp
                <ExternalLink className="w-3.5 h-3.5 text-[#5C5C5C]" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
