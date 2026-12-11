import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Backpack,
  BookOpen,
  CalendarClock,
  Check,
  ClipboardList,
  Clock,
  Copy,
  ListChecks,
  MapPin,
  Repeat2,
  Save,
  Send,
  Share2,
  ShieldAlert,
  Target,
  UserCheck,
  Wrench,
} from 'lucide-react';
import { ACTION_SEVERITY_META, ACTION_STATUS_META } from '../domain/actionPoints';
import { formatCountdown } from '../domain/schedule';
import { formatStepsForTeamShare } from '../domain/syncStructured';
import { getUnitTheme } from '../domain/unitThemes';
import type {
  NavTabId,
  SyncActionItemsBlock,
  SyncClarification,
  SyncContactBlock,
  SyncKpiBlock,
  SyncPackingBlock,
  SyncPersonDutyBlock,
  SyncReplyBlock,
  SyncScheduleBlock,
  SyncSourceRef,
  SyncStepsBlock,
  SyncTextBlock,
  SyncWarningBlock,
} from '../types/synergy';

interface SyncBlockCardsProps {
  blocks: SyncReplyBlock[];
  unitId: string;
  unitName: string;
  sourceLookup: Record<string, SyncSourceRef>;
  checkedStepIds: Record<string, boolean>;
  onToggleStep: (stepKey: string) => void;
  onSaveChecklist: (block: SyncStepsBlock, checkedMap: Record<string, boolean>) => Promise<void>;
  onOpenSource: (source: SyncSourceRef) => void;
  onNavigate?: (tab: NavTabId) => void;
  onOpenPackingList?: (templateId?: string) => void;
  nowMs: number;
}

function useLiveNowMs(baseNowMs: number): number {
  const [tickOffsetMs, setTickOffsetMs] = useState(0);

  useEffect(() => {
    const started = Date.now();
    const timer = window.setInterval(() => {
      setTickOffsetMs(Date.now() - started);
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [baseNowMs]);

  return baseNowMs + tickOffsetMs;
}

function computeLiveTimeLeftLabel(
  targetIsoMs: number | undefined,
  fallbackLabel: string | undefined,
  liveNowMs: number,
  isSetupItem = false,
): string | null {
  if (typeof targetIsoMs === 'number' && Number.isFinite(targetIsoMs)) {
    const diff = targetIsoMs - liveNowMs;
    if (diff <= 0) {
      return isSetupItem ? 'Setup in progress' : 'In progress';
    }
    return `${formatCountdown(diff)} left`;
  }
  return fallbackLabel || null;
}

function formatSopVersionChip(title?: string, version?: string): string {
  if (!title) return '';
  if (!version) return `From: ${title}`;
  const cleanVer = version.startsWith('v') || version.startsWith('V') ? version : `v${version}`;
  return `From: ${title}, ${cleanVer}`;
}

/* -------------------------------------------------------------------------- */
/* 1. Steps Checklist Card                                                    */
/* -------------------------------------------------------------------------- */
function StepsBlockCard({
  block,
  unitId,
  unitName,
  sourceLookup,
  checkedStepIds,
  onToggleStep,
  onSaveChecklist,
  onOpenSource,
}: {
  block: SyncStepsBlock;
  unitId: string;
  unitName: string;
  sourceLookup: Record<string, SyncSourceRef>;
  checkedStepIds: Record<string, boolean>;
  onToggleStep: (stepKey: string) => void;
  onSaveChecklist: (block: SyncStepsBlock, checkedMap: Record<string, boolean>) => Promise<void>;
  onOpenSource: (source: SyncSourceRef) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [savedOnce, setSavedOnce] = useState(false);
  const [copied, setCopied] = useState(false);

  const unitTheme = getUnitTheme(unitId);
  const total = block.steps.length;
  const completedCount = block.steps.filter((s) => Boolean(checkedStepIds[s.id])).length;
  const pct = total > 0 ? Math.round((completedCount / total) * 100) : 0;
  const sourceRef = block.sourceId ? sourceLookup[block.sourceId] : undefined;
  const sopChipLabel = formatSopVersionChip(block.sourceSopTitle, block.sourceSopVersion);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveChecklist(block, checkedStepIds);
      setSavedOnce(true);
    } finally {
      setSaving(false);
    }
  };

  const handleShare = async () => {
    const text = formatStepsForTeamShare(block, unitName);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback copy for non-HTTPS / restricted iframe contexts
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
      } finally {
        document.body.removeChild(textarea);
      }
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2200);
  };

  return (
    <article
      data-testid="sync-block-steps"
      className="sync-card-enter bg-white/92 backdrop-blur-md rounded-2xl border border-[#0A0A0A]/8 shadow-[0_6px_22px_rgba(10,10,10,0.06)] overflow-hidden"
    >
      {/* Header + Progress */}
      <div className="px-4 pt-4 pb-3 border-b border-[#0A0A0A]/6 space-y-2.5">
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                unitTheme?.badgeIconBgClass ?? 'bg-[#FFC20E] text-[#0A0A0A]'
              }`}
            >
              <ListChecks className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h4 className="font-display text-sm font-extrabold text-[#0A0A0A] leading-tight">
                {block.title}
              </h4>
              {block.eventLabel && (
                <p className="text-[11px] font-semibold text-[#5C5C5C] truncate mt-0.5">
                  {block.eventLabel}
                </p>
              )}
            </div>
          </div>

          <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-[#FFF4CC] text-[#0A0A0A] text-[11px] font-extrabold tabular-nums shrink-0">
            {completedCount}/{total}
          </span>
        </div>

        {/* Progress Bar */}
        <div
          className="h-1.5 w-full rounded-full bg-[#0A0A0A]/8 overflow-hidden"
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Checklist progress"
        >
          <div
            className="h-full rounded-full bg-[#FFC20E] transition-[width] duration-300 ease-out"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {/* Tickable Steps List */}
      <ol className="divide-y divide-[#0A0A0A]/6">
        {block.steps.map((step) => {
          const isChecked = Boolean(checkedStepIds[step.id]);
          return (
            <li key={step.id} className="px-3.5 py-2.5">
              <button
                type="button"
                role="checkbox"
                aria-checked={isChecked}
                data-testid={`sync-step-item-${step.number}`}
                onClick={() => onToggleStep(step.id)}
                className="w-full text-left flex items-start gap-3 py-1 rounded-xl hover:bg-[#FAFAF7] active:scale-[0.99] transition-all"
              >
                <span
                  aria-hidden="true"
                  className={`mt-0.5 w-6 h-6 rounded-full flex items-center justify-center shrink-0 text-[11px] font-extrabold transition-colors ${
                    isChecked
                      ? 'bg-[#16A34A] text-white'
                      : 'bg-[#0A0A0A] text-[#FFC20E]'
                  }`}
                >
                  {isChecked ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : step.number}
                </span>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {step.time && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FFF4CC] text-[#0A0A0A] text-[11px] font-extrabold tabular-nums">
                        <Clock className="w-3 h-3" aria-hidden="true" />
                        {step.time}
                      </span>
                    )}
                    {step.safety && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E] text-[10px] font-extrabold uppercase tracking-wide">
                        <ShieldAlert className="w-3 h-3" aria-hidden="true" />
                        Safety
                      </span>
                    )}
                  </div>

                  <p
                    className={`text-[13px] font-semibold leading-snug ${
                      isChecked ? 'line-through text-[#5C5C5C]' : 'text-[#0A0A0A]'
                    }`}
                  >
                    {step.text}
                  </p>

                  {step.whyItMatters && (
                    <p className="text-[11px] text-[#5C5C5C] leading-snug">
                      <span className="font-bold text-[#0A0A0A]/80">Why it matters:</span>{' '}
                      {step.whyItMatters}
                    </p>
                  )}
                </div>
              </button>
            </li>
          );
        })}
      </ol>

      {/* Footer: Source SOP Chip + Save to Checklist + Share with Team */}
      <div className="px-4 py-3 bg-[#FAFAF7]/90 border-t border-[#0A0A0A]/6 space-y-2.5">
        {sopChipLabel && (
          <div className="flex items-center">
            {sourceRef ? (
              <button
                type="button"
                onClick={() => onOpenSource(sourceRef)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-[#0A0A0A]/10 text-[11px] font-bold text-[#0A0A0A] hover:bg-[#FFF4CC] hover:border-[#FFC20E] transition-colors max-w-full"
              >
                <BookOpen className="w-3 h-3 shrink-0 text-[#0A0A0A]" aria-hidden="true" />
                <span className="truncate">{sopChipLabel}</span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-[#0A0A0A]/10 text-[11px] font-bold text-[#5C5C5C] max-w-full">
                <BookOpen className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span className="truncate">{sopChipLabel}</span>
              </span>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={saving}
            data-testid="sync-save-checklist-btn"
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 rounded-full bg-[#FFC20E] text-[#0A0A0A] text-xs font-extrabold hover:bg-[#E8AE00] active:scale-[0.97] transition-all disabled:opacity-60"
          >
            {savedOnce ? (
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{savedOnce ? 'Saved to checklist' : 'Save to my checklist'}</span>
          </button>

          <button
            type="button"
            data-testid="sync-share-steps-btn"
            onClick={() => void handleShare()}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 rounded-full bg-white border border-[#0A0A0A]/12 text-[#0A0A0A] text-xs font-bold hover:bg-[#0A0A0A]/5 active:scale-[0.97] transition-all"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-[#16A34A]" aria-hidden="true" />
            ) : (
              <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{copied ? 'Copied for team' : 'Share with team'}</span>
          </button>
        </div>
      </div>
    </article>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Packing Card                                                            */
/* -------------------------------------------------------------------------- */
function PackingBlockCard({
  block,
  unitId,
  onOpenPackingList,
}: {
  block: SyncPackingBlock;
  unitId: string;
  onOpenPackingList?: (templateId?: string) => void;
}) {
  const unitTheme = getUnitTheme(unitId);

  return (
    <article
      data-testid="sync-block-packing"
      className="sync-card-enter bg-white/92 backdrop-blur-md rounded-2xl border border-[#0A0A0A]/8 shadow-[0_6px_22px_rgba(10,10,10,0.06)] p-4 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
              unitTheme?.badgeIconBgClass ?? 'bg-[#FFC20E] text-[#0A0A0A]'
            }`}
          >
            <Backpack className="w-4 h-4" aria-hidden="true" />
          </span>
          <h4 className="font-display text-sm font-extrabold text-[#0A0A0A] truncate">
            {block.title}
          </h4>
        </div>
        <span className="px-2.5 py-0.5 rounded-full bg-[#FFF4CC] text-[#0A0A0A] text-[11px] font-extrabold tabular-nums shrink-0">
          {block.items.length} item{block.items.length === 1 ? '' : 's'}
        </span>
      </div>

      {/* Pinned Do Not Bring warning if present */}
      {block.doNotBring && block.doNotBring.length > 0 && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs">
          <span className="font-extrabold text-red-700 uppercase tracking-wide text-[10px] block mb-0.5">
            Do not bring
          </span>
          <span className="font-semibold text-red-900">{block.doNotBring.join(' · ')}</span>
        </div>
      )}

      {/* Item Chips */}
      <div className="flex flex-wrap gap-1.5">
        {block.items.slice(0, 14).map((item, idx) => (
          <span
            key={`${item}-${idx}`}
            className="inline-flex items-center px-3 py-1 rounded-full bg-[#FAFAF7] border border-[#0A0A0A]/10 text-xs font-semibold text-[#0A0A0A]"
          >
            {item}
          </span>
        ))}
        {block.items.length > 14 && (
          <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-[#0A0A0A]/5 text-xs font-bold text-[#5C5C5C]">
            +{block.items.length - 14} more
          </span>
        )}
      </div>

      {/* Team-wide Remember Notes */}
      {block.rememberNotes && block.rememberNotes.length > 0 && (
        <div className="rounded-xl bg-[#FFF8DB] border border-[#FFC20E]/60 px-3 py-2 space-y-1">
          <span className="font-extrabold text-[#0A0A0A] uppercase tracking-wide text-[10px] block">
            Remember
          </span>
          {block.rememberNotes.map((note, idx) => (
            <p key={idx} className="text-xs font-semibold text-[#0A0A0A]/85 leading-snug">
              • {note}
            </p>
          ))}
        </div>
      )}

      {/* Key Logistics Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-[#0A0A0A]/6 text-xs">
        <div className="flex items-center gap-1.5 text-[#5C5C5C]">
          <UserCheck className="w-3.5 h-3.5 text-[#0A0A0A] shrink-0" aria-hidden="true" />
          <span>
            Packed by <strong className="text-[#0A0A0A]">{block.assignedTo}</strong>
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-[#5C5C5C]">
          <Clock className="w-3.5 h-3.5 text-[#0A0A0A] shrink-0" aria-hidden="true" />
          <span>
            At <strong className="text-[#0A0A0A] tabular-nums">{block.packingTime}</strong>
          </span>
        </div>
        <div className="flex items-start gap-1.5 text-[#5C5C5C] sm:col-span-2">
          <MapPin className="w-3.5 h-3.5 text-[#0A0A0A] shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Pickup: <strong className="text-[#0A0A0A]">{block.packingVenue}</strong>
            {block.setupLocation ? (
              <>
                {' · '}Setup: <strong className="text-[#0A0A0A]">{block.setupLocation}</strong>
              </>
            ) : null}
          </span>
        </div>
      </div>

      {onOpenPackingList && (
        <div className="pt-1">
          <button
            type="button"
            onClick={() => onOpenPackingList(block.templateId)}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#0A0A0A] text-[#FFC20E] text-xs font-extrabold hover:bg-[#1E1E1E] active:scale-[0.98] transition-all"
          >
            <span>Open Packing List</span>
            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </article>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. Schedule Timeline Card (with Live Time-Left Chips)                      */
/* -------------------------------------------------------------------------- */
function ScheduleBlockCard({
  block,
  liveNowMs,
}: {
  block: SyncScheduleBlock;
  liveNowMs: number;
}) {
  return (
    <article
      data-testid="sync-block-schedule"
      className="sync-card-enter bg-white/92 backdrop-blur-md rounded-2xl border border-[#0A0A0A]/8 shadow-[0_6px_22px_rgba(10,10,10,0.06)] p-4 space-y-3"
    >
      <div className="flex items-center gap-2.5">
        <span className="w-8 h-8 rounded-xl bg-[#0A0A0A] text-[#FFC20E] flex items-center justify-center shrink-0">
          <CalendarClock className="w-4 h-4" aria-hidden="true" />
        </span>
        <h4 className="font-display text-sm font-extrabold text-[#0A0A0A] leading-tight">
          {block.title}
        </h4>
      </div>

      <ol className="space-y-2.5">
        {block.items.map((item, idx) => {
          const isSetup = /setup/i.test(item.label);
          const timeLeft = computeLiveTimeLeftLabel(
            item.targetIsoMs,
            item.fallbackTimeLeft,
            liveNowMs,
            isSetup,
          );
          const isUrgent = item.highlight || timeLeft === 'Setup in progress';

          return (
            <li
              key={`${item.label}-${idx}`}
              className="relative flex items-start gap-3 pl-1"
            >
              {/* Timeline dot + connector */}
              <div className="flex flex-col items-center pt-1 shrink-0">
                <span
                  aria-hidden="true"
                  className={`w-2.5 h-2.5 rounded-full ${
                    isUrgent
                      ? 'bg-[#FFC20E] ring-4 ring-[#FFF4CC]'
                      : 'bg-[#0A0A0A]/30'
                  }`}
                />
                {idx < block.items.length - 1 && (
                  <span
                    aria-hidden="true"
                    className="w-px h-7 bg-[#0A0A0A]/12 mt-1"
                  />
                )}
              </div>

              <div className="min-w-0 flex-1 flex flex-wrap items-center justify-between gap-2 pb-1">
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-[#0A0A0A] leading-snug">
                    {item.label}
                  </p>
                  <p className="text-xs font-medium text-[#5C5C5C] tabular-nums">
                    <strong className="text-[#0A0A0A]">{item.dayLabel}</strong>
                    {item.location ? ` · ${item.location}` : ''}
                  </p>
                </div>

                {timeLeft && (
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums whitespace-nowrap ${
                      isUrgent
                        ? 'bg-[#FFC20E] text-[#0A0A0A]'
                        : 'bg-[#0A0A0A]/6 text-[#0A0A0A]'
                    }`}
                  >
                    {timeLeft}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </article>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. Person Duty Card                                                        */
/* -------------------------------------------------------------------------- */
function PersonDutyBlockCard({
  block,
  liveNowMs,
}: {
  block: SyncPersonDutyBlock;
  liveNowMs: number;
}) {
  const unitTheme = getUnitTheme(block.unitId);
  const timeLeft = computeLiveTimeLeftLabel(
    block.targetIsoMs,
    block.fallbackTimeLeft,
    liveNowMs,
    true,
  );

  return (
    <article
      data-testid="sync-block-person-duty"
      className="sync-card-enter bg-white/92 backdrop-blur-md rounded-2xl border border-[#0A0A0A]/8 shadow-[0_6px_22px_rgba(10,10,10,0.06)] p-4 space-y-2.5"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-display text-sm font-extrabold text-[#0A0A0A]">
              {block.name}
            </span>
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                unitTheme?.badgeContainerClass ?? 'bg-[#FFF4CC] text-[#0A0A0A]'
              }`}
            >
              {block.unitName}
            </span>
          </div>
          <p className="text-xs font-bold text-[#0A0A0A]">{block.dutyRole}</p>
        </div>

        {timeLeft && (
          <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-[#FFC20E] text-[#0A0A0A] text-[11px] font-extrabold tabular-nums shrink-0">
            {timeLeft}
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5C5C5C] pt-1.5 border-t border-[#0A0A0A]/6">
        <span className="inline-flex items-center gap-1">
          <Clock className="w-3.5 h-3.5 text-[#0A0A0A]" aria-hidden="true" />
          Setup <strong className="text-[#0A0A0A] tabular-nums">{block.setupTime}</strong>
        </span>
        <span className="inline-flex items-center gap-1">
          <MapPin className="w-3.5 h-3.5 text-[#0A0A0A]" aria-hidden="true" />
          <strong className="text-[#0A0A0A]">{block.location}</strong>
        </span>
      </div>

      {block.notes && (
        <p className="text-[11px] text-[#5C5C5C] leading-snug">{block.notes}</p>
      )}
    </article>
  );
}

/* -------------------------------------------------------------------------- */
/* 5. KPI Stat Tile with Progress Ring                                        */
/* -------------------------------------------------------------------------- */
function KpiBlockCard({ block }: { block: SyncKpiBlock }) {
  const radius = 22;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, block.percent));
  const strokeDashoffset = circumference - (clamped / 100) * circumference;

  return (
    <article
      data-testid="sync-block-kpi"
      className="sync-card-enter bg-white/92 backdrop-blur-md rounded-2xl border border-[#0A0A0A]/8 shadow-[0_6px_22px_rgba(10,10,10,0.06)] p-4 flex items-center gap-3.5"
    >
      {/* Circular Progress Ring */}
      <div className="relative w-14 h-14 shrink-0 flex items-center justify-center">
        <svg className="w-14 h-14 -rotate-90" viewBox="0 0 56 56" aria-hidden="true">
          <circle
            cx="28"
            cy="28"
            r={radius}
            fill="none"
            stroke="rgba(10,10,10,0.08)"
            strokeWidth="5"
          />
          <circle
            cx="28"
            cy="28"
            r={radius}
            fill="none"
            stroke={clamped >= 90 ? '#16A34A' : '#FFC20E'}
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
          />
        </svg>
        <span className="absolute text-xs font-extrabold text-[#0A0A0A] tabular-nums">
          {clamped}%
        </span>
      </div>

      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <Target className="w-3.5 h-3.5 text-[#0A0A0A] shrink-0" aria-hidden="true" />
          <h4 className="font-display text-xs font-extrabold text-[#0A0A0A] leading-snug">
            {block.title}
          </h4>
        </div>
        <p className="text-sm font-extrabold text-[#0A0A0A] tabular-nums">
          {block.currentValue}{' '}
          <span className="text-xs font-medium text-[#5C5C5C]">/ {block.target}</span>
        </p>
        {(block.unitName || block.period) && (
          <p className="text-[11px] font-semibold text-[#5C5C5C]">
            {[block.unitName, block.period].filter(Boolean).join(' · ')}
          </p>
        )}
      </div>
    </article>
  );
}

/* -------------------------------------------------------------------------- */
/* 6. Contact Card with Message Button                                        */
/* -------------------------------------------------------------------------- */
function ContactBlockCard({ block }: { block: SyncContactBlock }) {
  const [copiedMsg, setCopiedMsg] = useState(false);
  const unitTheme = getUnitTheme(block.unitId);

  const handleMessage = async () => {
    if (block.contactEmail) {
      const subject = encodeURIComponent(`Synergy Hub — ${block.unitName}`);
      const body = encodeURIComponent(block.messageText || '');
      window.location.href = `mailto:${block.contactEmail}?subject=${subject}&body=${body}`;
      return;
    }
    const text =
      block.messageText ||
      `Hi ${block.name}, quick question about ${block.unitName} for the upcoming service.`;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // ignore clipboard fallback failure
    }
    setCopiedMsg(true);
    window.setTimeout(() => setCopiedMsg(false), 2200);
  };

  return (
    <article
      data-testid="sync-block-contact"
      className="sync-card-enter bg-white/92 backdrop-blur-md rounded-2xl border border-[#0A0A0A]/8 shadow-[0_6px_22px_rgba(10,10,10,0.06)] p-4 flex items-center justify-between gap-3"
    >
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <h4 className="font-display text-sm font-extrabold text-[#0A0A0A]">
            {block.name}
          </h4>
          <span
            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
              unitTheme?.badgeContainerClass ?? 'bg-[#FFF4CC] text-[#0A0A0A]'
            }`}
          >
            {block.unitName}
          </span>
        </div>
        <p className="text-xs font-semibold text-[#5C5C5C]">{block.roleLabel}</p>
        {block.note && <p className="text-[11px] text-[#5C5C5C]">{block.note}</p>}
      </div>

      <button
        type="button"
        onClick={() => void handleMessage()}
        className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-full bg-[#FFC20E] text-[#0A0A0A] text-xs font-extrabold hover:bg-[#E8AE00] active:scale-[0.97] transition-all shrink-0"
      >
        {copiedMsg ? (
          <>
            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Draft copied</span>
          </>
        ) : (
          <>
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Message</span>
          </>
        )}
      </button>
    </article>
  );
}

/* -------------------------------------------------------------------------- */
/* 7. Warning Callout (Yellow for Must-Not-Miss Safety / Deadlines)           */
/* -------------------------------------------------------------------------- */
function WarningBlockCard({ block }: { block: SyncWarningBlock }) {
  return (
    <article
      data-testid="sync-block-warning"
      className="sync-card-enter bg-[#FFF4CC] rounded-2xl border border-[#FFC20E] px-4 py-3 flex items-start gap-2.5 shadow-[0_2px_10px_rgba(255,194,14,0.18)]"
    >
      <span className="w-7 h-7 rounded-full bg-[#FFC20E] text-[#0A0A0A] flex items-center justify-center shrink-0 mt-0.5">
        <AlertTriangle className="w-4 h-4" aria-hidden="true" />
      </span>
      <div className="min-w-0 space-y-0.5">
        <h4 className="font-display text-xs font-extrabold text-[#0A0A0A] uppercase tracking-wide">
          {block.title}
        </h4>
        <p className="text-xs font-semibold text-[#0A0A0A] leading-relaxed">
          {block.body}
        </p>
      </div>
    </article>
  );
}

/* -------------------------------------------------------------------------- */
/* 8. Action Points & Recurring Issues Card                                   */
/* -------------------------------------------------------------------------- */
function ActionItemsBlockCard({
  block,
  sourceLookup,
  onOpenSource,
  onNavigate,
}: {
  block: SyncActionItemsBlock;
  sourceLookup: Record<string, SyncSourceRef>;
  onOpenSource: (source: SyncSourceRef) => void;
  onNavigate?: (tab: NavTabId) => void;
}) {
  return (
    <article
      data-testid="sync-block-action-items"
      className="sync-card-enter bg-white/95 backdrop-blur-md rounded-2xl border border-[#0A0A0A]/10 shadow-[0_6px_22px_rgba(10,10,10,0.06)] overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-[#0A0A0A]/8 flex items-start justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-xl bg-[#0A0A0A] text-[#FFC20E] flex items-center justify-center shrink-0">
            <ClipboardList className="w-4 h-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h4 className="font-display text-sm font-extrabold text-[#0A0A0A] leading-tight truncate">
              {block.title}
            </h4>
            {block.subtitle && (
              <p className="text-[11px] font-medium text-[#5C5C5C] truncate mt-0.5">
                {block.subtitle}
              </p>
            )}
          </div>
        </div>
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#FFF4CC] text-[#0A0A0A] text-[11px] font-extrabold tabular-nums shrink-0">
          {block.items.length}
        </span>
      </div>

      <ul className="divide-y divide-[#0A0A0A]/6">
        {block.items.map((item) => {
          const statusMeta = ACTION_STATUS_META[item.status] ?? ACTION_STATUS_META.new;
          const sevMeta = ACTION_SEVERITY_META[item.severity] ?? ACTION_SEVERITY_META.medium;
          const ref = item.sourceId ? sourceLookup[item.sourceId] : undefined;

          return (
            <li key={item.id} className="px-4 py-3 space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-bold ${statusMeta.tone}`}
                >
                  {statusMeta.label}
                </span>
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-bold ${sevMeta.tone}`}
                >
                  {sevMeta.label}
                </span>
                <span className="text-[11px] font-semibold text-[#5C5C5C]">
                  {item.unitName} · {item.ageLabel}
                </span>
              </div>

              <p className="text-xs font-bold text-[#0A0A0A] leading-snug">
                {item.text}
              </p>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#5C5C5C]">
                {item.equipmentTag && (
                  <span className="inline-flex items-center gap-1 font-semibold text-[#0A0A0A]">
                    <Wrench className="w-3 h-3 text-[#5C5C5C]" aria-hidden="true" />
                    {item.equipmentTag}
                  </span>
                )}
                <span>
                  Owner:{' '}
                  <strong className="text-[#0A0A0A]">
                    {item.ownerName || 'Unassigned'}
                  </strong>
                </span>
                {item.dueDate && (
                  <span className="tabular-nums">Due {item.dueDate}</span>
                )}
              </div>

              {item.repeatSummary && (
                <div className="mt-1 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FFF4CC] border border-[#FFC20E]/60 text-[11px] font-bold text-[#0A0A0A]">
                  <Repeat2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{item.repeatSummary}</span>
                </div>
              )}

              {ref && (
                <div className="pt-0.5">
                  <button
                    type="button"
                    onClick={() => onOpenSource(ref)}
                    className="text-[11px] font-bold text-[#0A0A0A] underline decoration-[#FFC20E] decoration-2 underline-offset-2 hover:text-[#5C5C5C]"
                  >
                    Inspect details
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {onNavigate && (
        <div className="px-4 py-2.5 bg-[#FAFAF7] border-t border-[#0A0A0A]/6 flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-[#5C5C5C]">
            Scoped strictly to items you can view
          </span>
          <button
            type="button"
            onClick={() => onNavigate('actions')}
            className="inline-flex items-center gap-1 min-h-[32px] px-3 rounded-full bg-[#0A0A0A] text-white text-[11px] font-bold hover:bg-[#0A0A0A]/85 transition-colors"
          >
            <span>Open Action Points</span>
            <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
          </button>
        </div>
      )}
    </article>
  );
}

/* -------------------------------------------------------------------------- */
/* 9. Text Block (Short Plain Answer When Nothing Else Fits)                  */
/* -------------------------------------------------------------------------- */
function TextBlockCard({ block }: { block: SyncTextBlock }) {
  return (
    <article
      data-testid="sync-block-text"
      className="sync-card-enter bg-white/92 backdrop-blur-md rounded-2xl border border-[#0A0A0A]/8 shadow-[0_2px_10px_rgba(10,10,10,0.05)] px-4 py-3 text-sm text-[#0A0A0A] leading-relaxed"
    >
      {block.body}
    </article>
  );
}

/* -------------------------------------------------------------------------- */
/* Clarification & Follow-Up Chip Strips                                      */
/* -------------------------------------------------------------------------- */
export function SyncClarificationBar({
  clarification,
  disabled,
  onSelectOption,
}: {
  clarification: SyncClarification;
  disabled?: boolean;
  onSelectOption: (option: string) => void;
}) {
  return (
    <div
      data-testid="sync-clarification-bar"
      className="sync-card-enter bg-white/92 backdrop-blur-md rounded-2xl border border-[#FFC20E]/70 p-3.5 space-y-2.5 shadow-[0_4px_16px_rgba(10,10,10,0.05)]"
    >
      <p className="text-xs font-bold text-[#0A0A0A]">{clarification.prompt}</p>
      <div className="flex flex-wrap gap-2">
        {clarification.options.map((opt) => (
          <button
            key={opt}
            type="button"
            disabled={disabled}
            onClick={() => onSelectOption(opt)}
            className="min-h-[38px] px-4 py-1.5 rounded-full bg-[#FFC20E] text-[#0A0A0A] text-xs font-extrabold hover:bg-[#E8AE00] active:scale-[0.97] transition-all disabled:opacity-50"
          >
            {opt}
          </button>
        ))}
      </div>
    </div>
  );
}

export function SyncFollowUpChips({
  followUps,
  disabled,
  onSelect,
}: {
  followUps: string[];
  disabled?: boolean;
  onSelect: (chip: string) => void;
}) {
  if (followUps.length === 0) return null;
  return (
    <div
      data-testid="sync-followup-chips"
      className="flex flex-wrap gap-1.5 pt-1"
      aria-label="Quick follow-up questions"
    >
      {followUps.map((chip) => (
        <button
          key={chip}
          type="button"
          disabled={disabled}
          onClick={() => onSelect(chip)}
          className="inline-flex items-center gap-1 min-h-[34px] px-3 py-1 rounded-full bg-white border border-[#0A0A0A]/12 text-xs font-bold text-[#0A0A0A] hover:bg-[#FFF4CC] hover:border-[#FFC20E] active:scale-[0.97] transition-all disabled:opacity-50"
        >
          <ArrowUpRight className="w-3 h-3 text-[#0A0A0A]/70 shrink-0" aria-hidden="true" />
          <span>{chip}</span>
        </button>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Block Stack Renderer (16px spacing, unit-themed glass cards)               */
/* -------------------------------------------------------------------------- */
export function SyncBlockCards({
  blocks,
  unitId,
  unitName,
  sourceLookup,
  checkedStepIds,
  onToggleStep,
  onSaveChecklist,
  onOpenSource,
  onNavigate,
  onOpenPackingList,
  nowMs,
}: SyncBlockCardsProps) {
  const liveNowMs = useLiveNowMs(nowMs);

  if (blocks.length === 0) return null;

  return (
    <div className="space-y-4">
      {blocks.map((block, idx) => {
        const key = `${block.type}-${idx}`;
        switch (block.type) {
          case 'steps':
            return (
              <StepsBlockCard
                key={key}
                block={block}
                unitId={unitId}
                unitName={unitName}
                sourceLookup={sourceLookup}
                checkedStepIds={checkedStepIds}
                onToggleStep={onToggleStep}
                onSaveChecklist={onSaveChecklist}
                onOpenSource={onOpenSource}
              />
            );
          case 'packing':
            return (
              <PackingBlockCard
                key={key}
                block={block}
                unitId={unitId}
                onOpenPackingList={onOpenPackingList}
              />
            );
          case 'schedule':
            return <ScheduleBlockCard key={key} block={block} liveNowMs={liveNowMs} />;
          case 'person_duty':
            return <PersonDutyBlockCard key={key} block={block} liveNowMs={liveNowMs} />;
          case 'kpi':
            return <KpiBlockCard key={key} block={block} />;
          case 'contact':
            return <ContactBlockCard key={key} block={block} />;
          case 'warning':
            return <WarningBlockCard key={key} block={block} />;
          case 'action_items':
            return (
              <ActionItemsBlockCard
                key={key}
                block={block}
                sourceLookup={sourceLookup}
                onOpenSource={onOpenSource}
                onNavigate={onNavigate}
              />
            );
          case 'text':
            return <TextBlockCard key={key} block={block} />;
          default:
            return null;
        }
      })}
    </div>
  );
}
