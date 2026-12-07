import React, { useEffect, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Check,
  Edit3,
  Minus,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  Button,
  Card,
  Chip,
  ProgressBar,
  ProgressRing,
  UnitKpiAccent,
} from './ui';
import { computeKpiTrend, formatKpiPeriodLabel } from '../domain/oversight';
import { parseNumericProgress } from '../domain/schedule';
import { getUnitTheme } from '../domain/unitThemes';
import type { KpiRecord } from '../types/synergy';

interface KpiOversightCardProps {
  kpi: KpiRecord;
  canEdit?: boolean;
  readOnlyBadge?: string;
  onQuickUpdate?: (kpiId: string, nextValue: string) => Promise<boolean>;
  onEdit?: (kpi: KpiRecord) => void;
  onToggleArchive?: (kpi: KpiRecord) => void;
}

function Sparkline({
  points,
  stroke = '#0A0A0A',
}: {
  points: number[];
  stroke?: string;
}) {
  if (points.length < 2) return null;
  const width = 96;
  const height = 28;
  const pad = 3;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;

  const coords = points.map((val, idx) => {
    const x = pad + (idx / (points.length - 1)) * (width - pad * 2);
    const y = height - pad - ((val - min) / span) * (height - pad * 2);
    return { x, y };
  });

  const polylinePoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const last = coords[coords.length - 1];

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="overflow-visible shrink-0"
      aria-hidden="true"
    >
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={polylinePoints}
      />
      <circle cx={last.x} cy={last.y} r="3" fill="#FFC20E" stroke="#0A0A0A" strokeWidth="1.5" />
    </svg>
  );
}

export function KpiOversightCard({
  kpi,
  canEdit = false,
  readOnlyBadge,
  onQuickUpdate,
  onEdit,
  onToggleArchive,
}: KpiOversightCardProps) {
  const [updatingInline, setUpdatingInline] = useState(false);
  const [draftValue, setDraftValue] = useState(kpi.currentValue);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraftValue(kpi.currentValue);
  }, [kpi.currentValue]);

  const pct = parseNumericProgress(kpi.currentValue, kpi.target);
  const trend = computeKpiTrend(kpi);
  const theme = getUnitTheme(kpi.unitId);

  const handleSaveQuickValue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onQuickUpdate || !draftValue.trim()) return;
    setSaving(true);
    try {
      const ok = await onQuickUpdate(kpi.id, draftValue.trim());
      if (ok) {
        setUpdatingInline(false);
      }
    } finally {
      setSaving(false);
    }
  };

  const TrendIcon =
    trend.direction === 'up'
      ? TrendingUp
      : trend.direction === 'down'
        ? TrendingDown
        : Minus;

  const trendChipTone =
    trend.direction === 'up'
      ? 'success'
      : trend.direction === 'down'
        ? 'warning'
        : 'neutral';

  return (
    <Card
      padding="md"
      interactive
      data-testid={`kpi-card-${kpi.id}`}
      className={`relative overflow-hidden h-full flex flex-col justify-between gap-4 ${
        theme?.kpiCardAccentClass ?? ''
      } ${kpi.isArchived ? 'opacity-75' : ''}`}
    >
      {kpi.unitId && <UnitKpiAccent unitId={kpi.unitId} />}

      {/* Top row: period + title + progress ring */}
      <div className="relative z-10 flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#FAFAF7] border border-[#0A0A0A]/10 text-[11px] font-bold text-[#5C5C5C]">
              {formatKpiPeriodLabel(kpi.period)}
            </span>
            {readOnlyBadge && (
              <Chip tone="dark" className="text-[10px] py-0.5 px-2.5">
                {readOnlyBadge}
              </Chip>
            )}
            {kpi.isArchived && (
              <Chip tone="neutral" className="text-[10px] py-0.5 px-2.5">
                Archived
              </Chip>
            )}
          </div>
          <h4 className="text-base font-extrabold text-[#0A0A0A] leading-snug">
            {kpi.title}
          </h4>
        </div>

        <ProgressRing value={pct} size={56} strokeWidth={5} label={kpi.title} />
      </div>

      {/* Middle: Current vs Target + Sparkline + Trend chip */}
      <div className="relative z-10 space-y-3">
        <div className="flex items-end justify-between gap-3">
          <div className="flex items-baseline gap-1.5 min-w-0">
            <span
              data-testid={`kpi-value-${kpi.id}`}
              className="text-[28px] font-extrabold tracking-tight tabular-nums text-[#0A0A0A] leading-none"
            >
              {kpi.currentValue}
            </span>
            <span className="text-xs font-semibold text-[#5C5C5C] tabular-nums truncate">
              / {kpi.target}
            </span>
          </div>

          <div className="flex flex-col items-end gap-1 shrink-0">
            <Sparkline points={trend.points} />
            <Chip
              tone={trendChipTone}
              icon={<TrendIcon className="w-3 h-3" aria-hidden="true" />}
              className="text-[11px] py-0.5 px-2"
            >
              {trend.deltaLabel}
            </Chip>
          </div>
        </div>

        <ProgressBar
          value={pct}
          ariaLabel={`${kpi.title} progress`}
          height="sm"
          unitId={kpi.unitId}
        />

        {kpi.description && (
          <p className="text-xs text-[#5C5C5C] leading-relaxed line-clamp-2">
            {kpi.description}
          </p>
        )}
      </div>

      {/* Bottom: 2-tap inline quick update & leader actions */}
      {canEdit && (
        <div className="relative z-10 pt-2 border-t border-[#0A0A0A]/[0.06]">
          {updatingInline ? (
            <form
              onSubmit={handleSaveQuickValue}
              className="flex items-center gap-2"
              data-testid={`kpi-quick-form-${kpi.id}`}
            >
              <label htmlFor={`kpi-quick-input-${kpi.id}`} className="sr-only">
                New value for {kpi.title}
              </label>
              <input
                id={`kpi-quick-input-${kpi.id}`}
                type="text"
                autoFocus
                maxLength={80}
                value={draftValue}
                onChange={(e) => setDraftValue(e.target.value)}
                placeholder={`e.g. ${kpi.target}`}
                className="flex-1 min-w-0 min-h-[40px] px-3 py-1.5 rounded-xl border border-[#0A0A0A]/20 bg-white text-sm font-bold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
              />
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={saving}
                loadingLabel="..."
                data-testid={`kpi-quick-save-${kpi.id}`}
                leftIcon={<Check className="w-3.5 h-3.5" aria-hidden="true" />}
              >
                Save
              </Button>
              <button
                type="button"
                onClick={() => {
                  setDraftValue(kpi.currentValue);
                  setUpdatingInline(false);
                }}
                aria-label="Cancel update"
                className="min-h-[38px] min-w-[38px] rounded-full flex items-center justify-center text-[#5C5C5C] hover:bg-[#0A0A0A]/8"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </form>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              {onQuickUpdate && !kpi.isArchived && (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  data-testid={`kpi-quick-trigger-${kpi.id}`}
                  onClick={() => setUpdatingInline(true)}
                >
                  Update value
                </Button>
              )}

              <div className="flex items-center gap-1 ml-auto">
                {onEdit && (
                  <button
                    type="button"
                    onClick={() => onEdit(kpi)}
                    aria-label={`Edit ${kpi.title}`}
                    className="min-h-[36px] px-2.5 rounded-full text-xs font-semibold text-[#5C5C5C] hover:text-[#0A0A0A] hover:bg-[#0A0A0A]/6 inline-flex items-center gap-1 transition-colors"
                  >
                    <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Edit</span>
                  </button>
                )}
                {onToggleArchive && (
                  <button
                    type="button"
                    onClick={() => onToggleArchive(kpi)}
                    aria-label={
                      kpi.isArchived ? `Restore ${kpi.title}` : `Archive ${kpi.title}`
                    }
                    className="min-h-[36px] px-2.5 rounded-full text-xs font-semibold text-[#5C5C5C] hover:text-[#0A0A0A] hover:bg-[#0A0A0A]/6 inline-flex items-center gap-1 transition-colors"
                  >
                    {kpi.isArchived ? (
                      <>
                        <ArchiveRestore className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Restore</span>
                      </>
                    ) : (
                      <>
                        <Archive className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Archive</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
