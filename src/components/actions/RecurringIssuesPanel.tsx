import React from 'react';
import { AlertTriangle, RefreshCw, TrendingUp, Wrench } from 'lucide-react';
import { Card, UnitBadge } from '../ui';
import { ACTION_STATUS_META } from '../../domain/actionPoints';
import { getUnitName } from '../../domain/permissions';
import type { ActionPointsKpiSummary, MinistryUnit } from '../../types/synergy';

interface RecurringIssuesPanelProps {
  metrics: ActionPointsKpiSummary;
  units: readonly MinistryUnit[];
  isCrossUnit: boolean;
  onSelectThread?: (threadId: string) => void;
}

export function RecurringIssuesPanel({
  metrics,
  units,
  isCrossUnit,
  onSelectThread,
}: RecurringIssuesPanelProps) {
  return (
    <div className="space-y-5" data-testid="recurring-issues-dashboard">
      {/* Top KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <Card padding="md" className="space-y-1">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#666666]">
            Open items
          </p>
          <p className="text-2xl font-extrabold tabular-nums text-[#0A0A0A]">
            {metrics.openCount}
          </p>
          <p className="text-xs text-[#5C5C5C]">
            {metrics.waitingVerificationCount} awaiting verify
          </p>
        </Card>

        <Card padding="md" className="space-y-1">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#666666]">
            Avg days to close
          </p>
          <p className="text-2xl font-extrabold tabular-nums text-[#0A0A0A]">
            {metrics.avgDaysToClose > 0 ? `${metrics.avgDaysToClose}d` : '—'}
          </p>
          <p className="text-xs text-[#5C5C5C]">{metrics.closedCount} resolved items</p>
        </Card>

        <Card padding="md" className="space-y-1">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#666666]">
            Repeat rate
          </p>
          <p className="text-2xl font-extrabold tabular-nums text-[#0A0A0A]">
            {metrics.repeatRatePercent}%
          </p>
          <p className="text-xs text-[#5C5C5C]">
            {metrics.topRepeatThreads.length} repeat thread{metrics.topRepeatThreads.length === 1 ? '' : 's'}
          </p>
        </Card>

        <Card padding="md" className="space-y-1">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#666666]">
            Returned after Done
          </p>
          <p className="text-2xl font-extrabold tabular-nums text-[#B91C1C]">
            {metrics.returnedAfterDoneCount}
          </p>
          <p className="text-xs text-[#5C5C5C]">
            {isCrossUnit ? 'Across all units' : 'In your unit'}
          </p>
        </Card>
      </div>

      {/* Top Repeat Issue Threads */}
      <Card padding="md" className="space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-[#0A0A0A]" />
            <h3 className="text-base font-extrabold text-[#0A0A0A]">
              Top repeat issues {isCrossUnit ? '(Cross-unit)' : ''}
            </h3>
          </div>
          <span className="text-xs text-[#666666]">Last 8+ weeks</span>
        </div>

        {metrics.topRepeatThreads.length === 0 ? (
          <p className="text-xs text-[#5C5C5C] py-3">
            No recurring threads right now — fixes are sticking!
          </p>
        ) : (
          <div className="space-y-2.5">
            {metrics.topRepeatThreads.map((thread) => (
              <div
                key={thread.threadId}
                onClick={() => onSelectThread?.(thread.threadId)}
                data-testid={`recurring-thread-${thread.threadId}`}
                className="rounded-[14px] border border-[#E6E6DF] bg-[#FAFAF7] p-3.5 hover:border-[#0A0A0A]/30 transition-colors cursor-pointer space-y-2"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {thread.unitIds.map((uid) => (
                        <UnitBadge
                          key={uid}
                          unitId={uid}
                          label={getUnitName(uid, units)}
                          size="sm"
                        />
                      ))}
                      {thread.returnedAfterDone && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]">
                          <AlertTriangle className="w-3 h-3" />
                          Returned after Done
                        </span>
                      )}
                    </div>
                    <p className="text-sm font-extrabold text-[#0A0A0A] leading-snug">
                      {thread.title}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                      ACTION_STATUS_META[thread.latestStatus].tone
                    }`}
                  >
                    {ACTION_STATUS_META[thread.latestStatus].label}
                  </span>
                </div>

                <p className="text-xs font-semibold text-[#6B4E00]">
                  {thread.timelineSummary}
                </p>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Trending Categories + Equipment with Most Faults */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card padding="md" className="space-y-3">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-[#0A0A0A]" />
            <h3 className="text-sm font-extrabold text-[#0A0A0A]">
              Categories trending up (last 4 weeks)
            </h3>
          </div>
          {metrics.trendingCategories.length === 0 ? (
            <p className="text-xs text-[#5C5C5C]">No category spikes in the last 4 weeks.</p>
          ) : (
            <div className="space-y-2">
              {metrics.trendingCategories.map((cat) => (
                <div
                  key={cat.category}
                  className="flex items-center justify-between gap-2 text-xs py-1.5 border-b last:border-b-0 border-[#F0F0EA]"
                >
                  <span className="font-semibold text-[#0A0A0A]">{cat.label}</span>
                  <div className="flex items-center gap-2 tabular-nums">
                    <span className="font-bold text-[#0A0A0A]">{cat.recentCount} recent</span>
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                        cat.delta > 0
                          ? 'bg-[#FEF2F2] text-[#B91C1C]'
                          : 'bg-[#F5F5F0] text-[#525252]'
                      }`}
                    >
                      {cat.delta > 0 ? `+${cat.delta}` : cat.delta}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card padding="md" className="space-y-3">
          <div className="flex items-center gap-2">
            <Wrench className="w-4 h-4 text-[#0A0A0A]" />
            <h3 className="text-sm font-extrabold text-[#0A0A0A]">
              Equipment with most faults
            </h3>
          </div>
          {metrics.topFaultyEquipment.length === 0 ? (
            <p className="text-xs text-[#5C5C5C]">
              Tag equipment on action points to track repeat hardware faults.
            </p>
          ) : (
            <div className="space-y-2">
              {metrics.topFaultyEquipment.map((eq) => (
                <div
                  key={eq.equipmentTag}
                  className="flex items-center justify-between gap-2 text-xs py-1.5 border-b last:border-b-0 border-[#F0F0EA]"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[#0A0A0A] truncate">{eq.equipmentTag}</p>
                    <p className="text-[11px] text-[#666666]">
                      {eq.unitIds.map((u) => getUnitName(u, units)).join(', ')}
                    </p>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <span className="font-extrabold text-[#0A0A0A]">{eq.count}×</span>
                    {eq.openCount > 0 && (
                      <span className="ml-1.5 text-[11px] font-bold text-[#B91C1C]">
                        ({eq.openCount} open)
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
