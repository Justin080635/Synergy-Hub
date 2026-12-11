import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Plus,
  Star,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  REPORT_ISSUE_TYPE_LABELS,
  computeHodReportAggregation,
} from '../../domain/operationsBatchA';
import { CANONICAL_UNIT_SLUGS, getUnitName } from '../../domain/permissions';
import type { UnitSlug } from '../../types/synergy';
import { Button, Card, UnitBadge } from '../ui';

export interface HodReportsDashboardProps {
  onNewReport?: () => void;
}

export function HodReportsDashboard({ onNewReport }: HodReportsDashboardProps) {
  const { units, postServiceReports } = useAuth();
  const [unitFilter, setUnitFilter] = useState<'all' | UnitSlug>('all');
  const [expandedReportId, setExpandedReportId] = useState<string | null>(null);

  const aggregation = useMemo(
    () => computeHodReportAggregation(postServiceReports, units),
    [postServiceReports, units],
  );

  const visibleReports = useMemo(() => {
    const sorted = [...postServiceReports].sort((a, b) =>
      b.eventDate.localeCompare(a.eventDate),
    );
    if (unitFilter === 'all') return sorted;
    return sorted.filter((r) => r.unitId === unitFilter);
  }, [postServiceReports, unitFilter]);

  return (
    <section className="space-y-4" data-testid="hod-reports-dashboard">
      {/* Header & Weekly Summary */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-[#0A0A0A] text-[#FFC20E] inline-flex items-center justify-center shrink-0">
              <ClipboardList className="w-5 h-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-extrabold text-[#0A0A0A]">
                Post-Service Reports & Recurring Issues
              </h2>
              <p className="text-xs font-medium text-[#5C5C5C]">
                Aggregated across all 4 ministry units and linked directly to Unit KPIs.
              </p>
            </div>
          </div>

          {onNewReport && (
            <Button
              type="button"
              variant="primary"
              size="sm"
              leftIcon={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
              onClick={onNewReport}
            >
              Submit report
            </Button>
          )}
        </div>

        {/* Weekly Summary Callout */}
        <div
          className="rounded-2xl bg-[#0A0A0A] text-white p-4 space-y-1.5"
          data-testid="hod-weekly-summary"
        >
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#FFC20E]">
            Weekly Department Summary
          </p>
          <p className="text-sm font-semibold text-white/95 leading-relaxed">
            {aggregation.weeklySummaryText}
          </p>
        </div>

        {/* Department KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-xl bg-[#FAF9F5] border border-black/8 p-3">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#5C5C5C]">
              Reports
            </p>
            <p
              className="text-2xl font-extrabold text-[#0A0A0A] tabular-nums mt-0.5"
              data-testid="hod-total-reports"
            >
              {aggregation.totalReports}
            </p>
          </div>
          <div className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] p-3">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#92400E]">
              Avg Rating
            </p>
            <p
              className="text-2xl font-extrabold text-[#0A0A0A] tabular-nums mt-0.5 inline-flex items-center gap-1"
              data-testid="hod-avg-rating"
            >
              {aggregation.departmentAvgRating > 0
                ? `${aggregation.departmentAvgRating}/5`
                : '—'}
              <Star className="w-4 h-4 text-[#FFC20E] fill-[#FFC20E]" aria-hidden="true" />
            </p>
          </div>
          <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-3">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#991B1B]">
              Open Issues
            </p>
            <p className="text-2xl font-extrabold text-[#991B1B] tabular-nums mt-0.5">
              {aggregation.totalOpenIssues}
            </p>
          </div>
          <div className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] p-3">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#065F46]">
              Resolved
            </p>
            <p className="text-2xl font-extrabold text-[#065F46] tabular-nums mt-0.5">
              {aggregation.totalResolvedIssues}
            </p>
          </div>
        </div>

        {/* Recurring Issues Highlighted */}
        {aggregation.recurringIssues.length > 0 && (
          <div
            className="rounded-2xl bg-[#FEF2F2] border border-[#FCA5A5] p-4 space-y-2.5"
            data-testid="hod-recurring-issues"
          >
            <div className="flex items-center gap-2 text-[#991B1B]">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <h3 className="text-xs font-extrabold uppercase tracking-wider">
                Recurring Issues Flagged ({aggregation.recurringIssues.length})
              </h3>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {aggregation.recurringIssues.map((item) => (
                <div
                  key={item.type}
                  className="rounded-xl bg-white border border-[#FECACA] p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[#0A0A0A]">
                      {item.label}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-[#FEE2E2] text-[#991B1B] text-[10px] font-extrabold tabular-nums">
                      {item.count}x · {item.openCount} open
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {item.affectedUnits.map((u) => (
                      <UnitBadge
                        key={u}
                        unitId={u}
                        label={getUnitName(u, units)}
                      />
                    ))}
                  </div>
                  {item.sampleNotes && (
                    <p className="text-[11px] font-medium text-[#5C5C5C] leading-snug">
                      Latest: “{item.sampleNotes}”
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Per-Unit Breakdown */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {aggregation.unitRollups.map((rollup) => (
            <div
              key={rollup.unitId}
              className="rounded-xl bg-[#FAF9F5] border border-black/8 p-3 space-y-2"
            >
              <UnitBadge unitId={rollup.unitId} label={rollup.unitName} />
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-lg font-extrabold text-[#0A0A0A] tabular-nums">
                  {rollup.avgRating > 0 ? `${rollup.avgRating}/5` : 'No data'}
                </span>
                <span className="text-[11px] font-semibold text-[#5C5C5C] tabular-nums">
                  {rollup.reportCount}{' '}
                  {rollup.reportCount === 1 ? 'report' : 'reports'}
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span
                  className={
                    rollup.openIssuesCount > 0 ? 'text-[#B91C1C]' : 'text-[#059669]'
                  }
                >
                  {rollup.openIssuesCount} open{' '}
                  {rollup.openIssuesCount === 1 ? 'issue' : 'issues'}
                </span>
                {rollup.latestReportDate && (
                  <span className="text-[#5C5C5C] tabular-nums">
                    {rollup.latestReportDate}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Unit Filter + Recent Reports Feed */}
        <div className="space-y-2.5 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#0A0A0A]">
              Recent Unit Reports ({visibleReports.length})
            </h3>
            <select
              aria-label="Filter reports by unit"
              value={unitFilter}
              onChange={(e) => setUnitFilter(e.target.value as 'all' | UnitSlug)}
              className="min-h-[34px] px-2.5 rounded-lg bg-[#FAF9F5] border border-black/10 text-xs font-bold text-[#0A0A0A]"
            >
              <option value="all">All units</option>
              {CANONICAL_UNIT_SLUGS.map((slug) => (
                <option key={slug} value={slug}>
                  {getUnitName(slug, units)}
                </option>
              ))}
            </select>
          </div>

          {visibleReports.length === 0 ? (
            <p className="text-xs font-medium text-[#5C5C5C] rounded-xl bg-[#FAF9F5] border border-black/8 p-4 text-center">
              No post-service reports match this filter yet.
            </p>
          ) : (
            <div className="space-y-2" data-testid="hod-reports-feed">
              {visibleReports.slice(0, 10).map((rep) => {
                const isExpanded = expandedReportId === rep.id;
                const openCount = rep.issues.filter((i) => !i.resolved).length;
                return (
                  <div
                    key={rep.id}
                    className="rounded-xl bg-white border border-black/10 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedReportId(isExpanded ? null : rep.id)
                      }
                      className="w-full p-3.5 text-left flex items-center justify-between gap-3 hover:bg-[#FAF9F5] transition-colors"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <UnitBadge
                            unitId={rep.unitId}
                            label={getUnitName(rep.unitId, units)}
                          />
                          <span className="text-xs font-extrabold text-[#0A0A0A] truncate">
                            {rep.serviceName}
                          </span>
                          <span className="text-[11px] font-semibold text-[#5C5C5C] tabular-nums">
                            {rep.eventDate}
                          </span>
                        </div>
                        <p className="text-xs font-medium text-[#5C5C5C] truncate">
                          {rep.whatWentWell}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="px-2 py-0.5 rounded-full bg-[#FFF4CC] text-[#0A0A0A] text-xs font-extrabold tabular-nums">
                          {rep.overallRating}/5
                        </span>
                        {openCount > 0 ? (
                          <span className="px-2 py-0.5 rounded-full bg-[#FEE2E2] text-[#991B1B] text-[10px] font-bold tabular-nums">
                            {openCount} open
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-[#DCFCE7] text-[#14532D] text-[10px] font-bold">
                            Clear
                          </span>
                        )}
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4 text-[#5C5C5C]" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-[#5C5C5C]" aria-hidden="true" />
                        )}
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="px-3.5 pb-4 pt-2 border-t border-black/8 bg-[#FAF9F5]/60 space-y-2.5 text-xs">
                        <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-[#5C5C5C]">
                          <span>Reporter: {rep.reporterName}</span>
                          <span className="tabular-nums">
                            Attendance: {rep.attendanceCount}/{rep.expectedCount}
                          </span>
                        </div>

                        {rep.rosterSummary && (
                          <p className="text-[11px] font-medium text-[#5C5C5C]">
                            <strong className="text-[#0A0A0A]">Roster:</strong>{' '}
                            {rep.rosterSummary}
                          </p>
                        )}

                        {rep.equipmentFaults && (
                          <p className="text-xs font-medium text-[#0A0A0A] flex items-start gap-1.5">
                            <Wrench className="w-3.5 h-3.5 text-[#5C5C5C] shrink-0 mt-0.5" aria-hidden="true" />
                            <span>
                              <strong>Equipment faults:</strong> {rep.equipmentFaults}
                            </span>
                          </p>
                        )}

                        {rep.issues.length > 0 && (
                          <div className="space-y-1.5">
                            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#5C5C5C]">
                              Logged Issues ({rep.issues.length})
                            </p>
                            {rep.issues.map((iss) => (
                              <div
                                key={iss.id}
                                className="rounded-lg bg-white border border-black/8 p-2.5 space-y-1"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-bold text-[#0A0A0A]">
                                    {REPORT_ISSUE_TYPE_LABELS[iss.type]} ({iss.severity})
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1 ${
                                      iss.resolved
                                        ? 'bg-[#DCFCE7] text-[#14532D]'
                                        : 'bg-[#FEE2E2] text-[#991B1B]'
                                    }`}
                                  >
                                    {iss.resolved && (
                                      <CheckCircle2 className="w-2.5 h-2.5" aria-hidden="true" />
                                    )}
                                    {iss.resolved ? 'Resolved' : 'Open'}
                                  </span>
                                </div>
                                <p className="text-[#5C5C5C]">{iss.notes}</p>
                                {iss.photoDataUrl && (
                                  <img
                                    src={iss.photoDataUrl}
                                    alt="Issue photo"
                                    className="w-24 h-20 object-cover rounded-md border border-black/10 mt-1"
                                  />
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        {rep.followUpActions && (
                          <p className="text-xs font-medium text-[#0A0A0A]">
                            <strong>Follow-up:</strong> {rep.followUpActions}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Card>
    </section>
  );
}
