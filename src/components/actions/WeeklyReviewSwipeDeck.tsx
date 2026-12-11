import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  RefreshCw,
} from 'lucide-react';
import { Button, Card, UnitBadge } from '../ui';
import { useAuth } from '../../context/AuthContext';
import {
  ACTION_CATEGORY_LABELS,
  ACTION_ITEM_STATUSES,
  ACTION_SEVERITY_META,
  ACTION_STATUS_META,
  buildRecurringIssueThreads,
  formatRelativeAge,
  formatShortDate,
  type WeeklyReviewAgenda,
} from '../../domain/actionPoints';
import {
  exportWeeklyReviewAsPdf,
  exportWeeklyReviewAsPng,
  formatWeeklyReviewSummaryText,
} from '../../domain/actionExport';
import { getUnitName } from '../../domain/permissions';
import type {
  ActionItem,
  ActionItemSeverity,
  ActionItemStatus,
  WeeklyReviewDecision,
} from '../../types/synergy';

interface WeeklyReviewSwipeDeckProps {
  agenda: WeeklyReviewAgenda;
  unitLabel: string;
  onExit: () => void;
}

export function WeeklyReviewSwipeDeck({
  agenda,
  unitLabel,
  onExit,
}: WeeklyReviewSwipeDeckProps) {
  const { profile, units, directory, actionItems, updateActionItem, notify } = useAuth();
  const [deck] = useState<ActionItem[]>(() => agenda.swipeDeck);
  const [index, setIndex] = useState(0);
  const [decisions, setDecisions] = useState<WeeklyReviewDecision[]>([]);
  const [finished, setFinished] = useState(false);
  const [copied, setCopied] = useState(false);

  const currentItem = deck[index] ?? null;

  const [status, setStatus] = useState<ActionItemStatus>('in_review');
  const [severity, setSeverity] = useState<ActionItemSeverity>('medium');
  const [ownerUid, setOwnerUid] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [note, setNote] = useState('');
  const [wontDoReason, setWontDoReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [validationError, setValidationError] = useState('');

  const threadsById = useMemo(() => {
    const threads = buildRecurringIssueThreads(actionItems);
    return new Map(threads.map((t) => [t.threadId, t]));
  }, [actionItems]);

  useEffect(() => {
    if (!currentItem) return;
    setStatus(currentItem.status === 'new' ? 'in_review' : currentItem.status);
    setSeverity(currentItem.severity);
    setOwnerUid(currentItem.ownerUid || '');
    setDueDate(currentItem.dueDate || '');
    setNote(currentItem.resolutionNote || '');
    setWontDoReason(currentItem.wontDoReason || '');
    setValidationError('');
  }, [currentItem]);

  const ownerOptions = useMemo(() => {
    if (!currentItem) return [];
    return directory
      .filter(
        (m) =>
          m.isActive !== false &&
          (m.unitId === currentItem.unitId || m.role === 'hod' || m.role === 'admin'),
      )
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  }, [currentItem, directory]);

  if (!profile) return null;

  const progressPct =
    deck.length > 0 ? Math.round(((finished ? deck.length : index + 1) / deck.length) * 100) : 100;

  const saveCurrentAndAdvance = async (finishNow = false) => {
    if (!currentItem) {
      setFinished(true);
      return;
    }
    if (status === 'wont_do' && wontDoReason.trim().length < 3) {
      setValidationError("Please enter a short reason before marking Won't do.");
      return;
    }
    setSaving(true);
    setValidationError('');
    const chosenOwner = ownerOptions.find((m) => m.uid === ownerUid);
    const ownerName = chosenOwner?.displayName ?? (ownerUid ? currentItem.ownerName : '');

    const res = await updateActionItem(currentItem.id, {
      status,
      severity,
      ownerUid,
      ownerName,
      dueDate,
      resolutionNote: note,
      wontDoReason: status === 'wont_do' ? wontDoReason : '',
      note: status === 'wont_do' ? wontDoReason : note,
    });
    setSaving(false);

    if (!res.ok) {
      setValidationError(res.error || 'Could not save decision.');
      return;
    }

    const decision: WeeklyReviewDecision = {
      itemId: currentItem.id,
      text: currentItem.text,
      unitId: currentItem.unitId,
      category: currentItem.category,
      status,
      ownerName,
      dueDate,
      note: status === 'wont_do' ? wontDoReason.trim() : note.trim(),
    };
    setDecisions((prev) => [
      ...prev.filter((d) => d.itemId !== decision.itemId),
      decision,
    ]);

    if (finishNow || index >= deck.length - 1) {
      setFinished(true);
    } else {
      setIndex((i) => i + 1);
    }
  };

  const summaryText = useMemo(
    () =>
      formatWeeklyReviewSummaryText({
        reviewWeekLabel: agenda.reviewWeekLabel,
        unitLabel,
        reviewerName: profile.displayName,
        decisions,
        units,
      }),
    [agenda.reviewWeekLabel, decisions, profile.displayName, unitLabel, units],
  );

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(summaryText);
      setCopied(true);
      notify('success', 'Weekly review summary copied to clipboard.');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      notify('error', 'Could not copy automatically. Select and copy the text below.');
    }
  };

  if (deck.length === 0) {
    return (
      <Card padding="lg" className="text-center space-y-3">
        <p className="text-base font-extrabold text-[#0A0A0A]">
          Nothing waiting. Great setup, team.
        </p>
        <p className="text-xs text-[#5C5C5C]">
          All action points for {agenda.reviewWeekLabel} are already closed or verified.
        </p>
        <Button variant="outlined" size="sm" onClick={onExit}>
          Back to list
        </Button>
      </Card>
    );
  }

  if (finished) {
    return (
      <Card
        padding="lg"
        className="space-y-5 max-w-2xl mx-auto"
        data-testid="weekly-review-summary"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#ECECE6]">
          <div className="flex items-center gap-3">
            <span className="w-11 h-11 rounded-full bg-[#0A0A0A] text-[#FFC20E] flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </span>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#666666]">
                Review complete · {agenda.reviewWeekLabel}
              </p>
              <h3 className="text-xl font-extrabold text-[#0A0A0A]">
                {decisions.length} {decisions.length === 1 ? 'item' : 'items'} reviewed
              </h3>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              onClick={handleCopySummary}
              data-testid="review-export-copy"
              leftIcon={copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            >
              {copied ? 'Copied' : 'Copy text'}
            </Button>
            <Button
              variant="outlined"
              size="sm"
              onClick={() => {
                exportWeeklyReviewAsPng({
                  reviewWeekLabel: agenda.reviewWeekLabel,
                  unitLabel,
                  reviewerName: profile.displayName,
                  decisions,
                  units,
                });
                notify('success', 'Downloaded weekly review summary PNG.');
              }}
              data-testid="review-export-png"
              leftIcon={<Download className="w-3.5 h-3.5" />}
            >
              Image (PNG)
            </Button>
            <Button
              variant="outlined"
              size="sm"
              onClick={() => {
                exportWeeklyReviewAsPdf({
                  reviewWeekLabel: agenda.reviewWeekLabel,
                  unitLabel,
                  reviewerName: profile.displayName,
                  decisions,
                  units,
                });
                notify('success', 'Downloaded weekly review summary PDF.');
              }}
              data-testid="review-export-pdf"
              leftIcon={<FileText className="w-3.5 h-3.5" />}
            >
              PDF
            </Button>
          </div>
        </div>

        <div className="space-y-2.5">
          {decisions.map((d) => (
            <div
              key={d.itemId}
              className="rounded-[12px] bg-[#FAFAF7] border border-[#E8E8E0] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <div className="min-w-0 space-y-1">
                <p className="text-sm font-bold text-[#0A0A0A]">{d.text}</p>
                <p className="text-xs text-[#5C5C5C]">
                  {getUnitName(d.unitId, units)} · {ACTION_CATEGORY_LABELS[d.category]}
                  {d.ownerName ? ` · Owner: ${d.ownerName}` : ''}
                  {d.dueDate ? ` · Due ${formatShortDate(d.dueDate)}` : ''}
                </p>
                {d.note && <p className="text-xs text-[#3F3F3F]">Note: {d.note}</p>}
              </div>
              <span
                className={`shrink-0 text-[11px] font-bold px-2.5 py-1 rounded-full border ${
                  ACTION_STATUS_META[d.status].tone
                }`}
              >
                {ACTION_STATUS_META[d.status].label}
              </span>
            </div>
          ))}
        </div>

        <div className="pt-2 flex justify-end">
          <Button variant="outlined" size="sm" onClick={onExit}>
            Done &amp; return to list
          </Button>
        </div>
      </Card>
    );
  }

  const thread = currentItem
    ? threadsById.get(currentItem.linkedThreadId || currentItem.id)
    : undefined;

  return (
    <div className="space-y-4 max-w-2xl mx-auto" data-testid="weekly-review-swipe-deck">
      {/* Top Progress Bar */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs font-bold text-[#525252]">
          <span>
            Card {index + 1} of {deck.length} · {agenda.reviewWeekLabel}
          </span>
          <button
            type="button"
            onClick={() => setFinished(true)}
            data-testid="review-finish-early-btn"
            className="text-[#0A0A0A] underline underline-offset-2 hover:text-[#6B4E00]"
          >
            Finish review ({decisions.length} updated)
          </button>
        </div>
        <div className="h-2 rounded-full bg-[#EBEBE5] overflow-hidden">
          <div
            className="h-full bg-[#0A0A0A] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Swipeable Single-Card Review Surface */}
      <AnimatePresence mode="wait">
        {currentItem && (
          <motion.div
            key={currentItem.id}
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -24 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.18}
            onDragEnd={(_e, info) => {
              if (info.offset.x < -90 && index < deck.length - 1) {
                setIndex((i) => i + 1);
              } else if (info.offset.x > 90 && index > 0) {
                setIndex((i) => i - 1);
              }
            }}
          >
            <Card padding="lg" className="space-y-5 border-[#DFDFD7]">
              {/* Card Metadata */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <UnitBadge
                    unitId={currentItem.unitId}
                    label={getUnitName(currentItem.unitId, units)}
                    size="sm"
                  />
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#F5F5F0] text-[#404040] border border-[#E4E4DC]">
                    {ACTION_CATEGORY_LABELS[currentItem.category]}
                  </span>
                  <span
                    className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                      ACTION_SEVERITY_META[severity].tone
                    }`}
                  >
                    {ACTION_SEVERITY_META[severity].label}
                  </span>
                </div>
                <span className="text-xs text-[#666666]">
                  {formatRelativeAge(currentItem.createdAt)} ·{' '}
                  {currentItem.isAnonymous ? 'Anonymous' : currentItem.reporterDisplayName}
                </span>
              </div>

              {/* Recurring Thread Callout */}
              {thread && (
                <div className="rounded-[12px] bg-[#FFF5D1] border border-[#F3D37A] px-3.5 py-2.5 text-xs font-bold text-[#6B4E00] flex items-center gap-2">
                  <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                  <span>{thread.timelineSummary}</span>
                </div>
              )}

              {/* Issue Statement */}
              <div className="space-y-2">
                <h3 className="text-lg font-extrabold text-[#0A0A0A] leading-snug">
                  {currentItem.text}
                </h3>
                <p className="text-xs text-[#5C5C5C]">
                  {currentItem.eventLabel}
                  {currentItem.equipmentTag ? ` · Gear: ${currentItem.equipmentTag}` : ''}
                  {currentItem.meTooUserIds.length > 0
                    ? ` · +${currentItem.meTooUserIds.length} "Me too"`
                    : ''}
                </p>
                {currentItem.suggestedFix && (
                  <p className="text-xs text-[#3F3F3F] bg-[#FAFAF7] border border-[#ECECE6] rounded-[10px] px-3 py-2">
                    <strong className="text-[#0A0A0A]">Suggested fix:</strong> {currentItem.suggestedFix}
                  </p>
                )}
              </div>

              {/* Status Picker */}
              <div className="space-y-1.5">
                <span className="block text-xs font-bold text-[#0A0A0A]">Set status</span>
                <div className="flex flex-wrap gap-1.5">
                  {ACTION_ITEM_STATUSES.filter((s) => s !== 'verified').map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatus(st)}
                      data-testid={`review-status-${st}`}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${
                        status === st
                          ? 'bg-[#0A0A0A] text-[#FFC20E] border-[#0A0A0A]'
                          : 'bg-white text-[#3F3F3F] border-[#E4E4DC] hover:border-[#0A0A0A]/40'
                      }`}
                    >
                      {ACTION_STATUS_META[st].label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Owner, Due Date, Severity */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-[#0A0A0A]">Owner</label>
                  <select
                    value={ownerUid}
                    onChange={(e) => setOwnerUid(e.target.value)}
                    data-testid="review-owner-select"
                    className="w-full rounded-[10px] border border-[#DFDFD8] bg-white px-2.5 py-2 text-xs text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                  >
                    <option value="">Unassigned</option>
                    {ownerOptions.map((m) => (
                      <option key={m.uid} value={m.uid}>
                        {m.displayName}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-[#0A0A0A]">Due date</label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    data-testid="review-due-input"
                    className="w-full rounded-[10px] border border-[#DFDFD8] bg-white px-2.5 py-2 text-xs text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-[#0A0A0A]">Severity</label>
                  <select
                    value={severity}
                    onChange={(e) => setSeverity(e.target.value as ActionItemSeverity)}
                    className="w-full rounded-[10px] border border-[#DFDFD8] bg-white px-2.5 py-2 text-xs text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </div>
              </div>

              {/* Note or Required Won't Do Reason */}
              {status === 'wont_do' ? (
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-[#B91C1C]">
                    Reason for Won&apos;t do (required)
                  </label>
                  <input
                    type="text"
                    value={wontDoReason}
                    onChange={(e) => setWontDoReason(e.target.value)}
                    placeholder="e.g. Duplicate of another ticket or out of budget this quarter"
                    data-testid="review-wontdo-reason"
                    className="w-full rounded-[10px] border border-[#FCA5A5] bg-white px-3 py-2 text-xs text-[#0A0A0A] focus:outline-none focus:border-[#B91C1C]"
                  />
                </div>
              ) : (
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-[#0A0A0A]">
                    Resolution or review note
                  </label>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Short next step or what was fixed..."
                    data-testid="review-note-input"
                    className="w-full rounded-[10px] border border-[#DFDFD8] bg-white px-3 py-2 text-xs text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                  />
                </div>
              )}

              {validationError && (
                <p className="text-xs font-semibold text-[#B91C1C]" role="alert">
                  {validationError}
                </p>
              )}

              {/* Deck Navigation */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#ECECE6]">
                <Button
                  variant="outlined"
                  size="sm"
                  disabled={index === 0 || saving}
                  onClick={() => setIndex((i) => Math.max(0, i - 1))}
                  leftIcon={<ArrowLeft className="w-3.5 h-3.5" />}
                >
                  Previous
                </Button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      index < deck.length - 1 ? setIndex((i) => i + 1) : setFinished(true)
                    }
                    className="px-3 py-1.5 text-xs font-semibold text-[#5C5C5C] hover:text-[#0A0A0A]"
                  >
                    Skip
                  </button>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={saving}
                    onClick={() => void saveCurrentAndAdvance(index >= deck.length - 1)}
                    data-testid="review-next-btn"
                    rightIcon={<ArrowRight className="w-3.5 h-3.5" />}
                  >
                    {saving
                      ? 'Saving...'
                      : index >= deck.length - 1
                        ? 'Save & Finish review'
                        : 'Save & Next'}
                  </Button>
                </div>
              </div>
            </Card>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
