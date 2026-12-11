import React, { useMemo, useState } from 'react';
import { AlertTriangle, BellRing, CheckCircle2, ClipboardCheck } from 'lucide-react';
import { Card, EmptyState } from '../ui';
import { useAuth } from '../../context/AuthContext';
import {
  DUTY_TYPE_ID_TIMESTAMPS,
  computeDutyChecklistSummary,
  findAssignedEditorForService,
  formatFriendlyDateShort,
  resolveDutyTypeForRosterEntry,
} from '../../domain/dutyPipeline';
import { getUnitName, isAdminOrHodRole } from '../../domain/permissions';
import type { DutyChecklistStatus, RosterEntry, UnitSlug } from '../../types/synergy';

interface LeaderDutyStatusBoardProps {
  unitFilter?: UnitSlug | 'all';
  compact?: boolean;
}

export const LeaderDutyStatusBoard: React.FC<LeaderDutyStatusBoardProps> = ({
  unitFilter = 'all',
  compact = false,
}) => {
  const {
    profile,
    rosterEntries,
    dutyTypes,
    dutyChecklistRuns,
    nudgeUnacknowledgedDuty,
  } = useAuth();

  const [statusFilter, setStatusFilter] = useState<'all' | DutyChecklistStatus>('all');
  const [nudgedId, setNudgedId] = useState<string | null>(null);

  const isGlobalLeader = Boolean(profile && isAdminOrHodRole(profile.role));
  const effectiveUnit =
    unitFilter !== 'all'
      ? unitFilter
      : !isGlobalLeader && profile?.role === 'unit_head' && profile.unitId
        ? profile.unitId
        : 'all';

  const rows = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return rosterEntries
      .filter((entry) => {
        if (effectiveUnit !== 'all' && entry.unitId !== effectiveUnit) return false;
        if (!entry.assignedUserName && !entry.assignedUserId) return false;
        return entry.date >= today || dutyChecklistRuns.some((r) => r.rosterEntryId === entry.id);
      })
      .map((entry) => {
        const dutyType = resolveDutyTypeForRosterEntry(entry, dutyTypes);
        const run = dutyChecklistRuns.find((r) => r.rosterEntryId === entry.id) ?? null;
        const summary = computeDutyChecklistSummary(run, dutyType);
        const missingEditor =
          dutyType?.id === DUTY_TYPE_ID_TIMESTAMPS
            ? findAssignedEditorForService({
                date: entry.date,
                serviceName: entry.serviceName,
                rosterEntries,
                dutyTypes,
              }).missingWarning
            : null;
        return { entry, dutyType, run, summary, missingEditor };
      })
      .filter((r) => r.dutyType !== null)
      .sort((a, b) => a.entry.date.localeCompare(b.entry.date));
  }, [rosterEntries, effectiveUnit, dutyTypes, dutyChecklistRuns]);

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return rows;
    return rows.filter((r) => r.summary.status === statusFilter);
  }, [rows, statusFilter]);

  const displayed = compact ? filtered.slice(0, 6) : filtered;

  const counts = useMemo(() => {
    let notAck = 0;
    let inProg = 0;
    let done = 0;
    for (const r of rows) {
      if (r.summary.status === 'not_acknowledged') notAck += 1;
      else if (r.summary.status === 'in_progress') inProg += 1;
      else done += 1;
    }
    return { total: rows.length, notAck, inProg, done };
  }, [rows]);

  const handleNudge = async (entry: RosterEntry) => {
    await nudgeUnacknowledgedDuty(entry);
    setNudgedId(entry.id);
    window.setTimeout(() => setNudgedId(null), 2500);
  };

  return (
    <Card className="p-5 space-y-4" data-testid="leader-duty-status-board">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-[#0A0A0A] flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-[#0A0A0A]" />
            Live Duty Status
          </h3>
          <p className="text-xs text-[#5C5C5C] mt-0.5">
            {counts.notAck} not acknowledged · {counts.inProg} in progress · {counts.done} done
          </p>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'not_acknowledged', label: 'Not ack' },
              { id: 'in_progress', label: 'In progress' },
              { id: 'done', label: 'Done' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap ${
                statusFilter === tab.id
                  ? 'bg-[#0A0A0A] text-white'
                  : 'bg-[#F3F3EE] text-[#5C5C5C] hover:text-[#0A0A0A]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {displayed.length === 0 ? (
        <EmptyState
          illustration="checklist"
          title="No active duty checklists"
          description="Upcoming roster assignments linked to duty types appear here with live acknowledgement status."
        />
      ) : (
        <div className="divide-y divide-black/10">
          {displayed.map(({ entry, dutyType, summary, missingEditor }) => (
            <div
              key={entry.id}
              className="py-3 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
            >
              <div className="min-w-0 space-y-0.5">
                <p className="text-sm font-semibold text-[#0A0A0A] truncate">
                  {entry.assignedUserName || 'Unassigned'}{' '}
                  <span className="font-normal text-[#5C5C5C]">
                    · {dutyType?.name}
                    {entry.dutyMode ? ` (${entry.dutyMode})` : ''}
                  </span>
                </p>
                <p className="text-xs text-[#5C5C5C]">
                  {entry.serviceName} · {formatFriendlyDateShort(entry.date)} ·{' '}
                  {getUnitName(entry.unitId)} ·{' '}
                  <span className="font-mono tabular-nums">
                    {summary.completedCount}/{summary.totalCount} steps
                  </span>
                </p>
                {missingEditor && (
                  <p className="text-xs text-red-700 flex items-center gap-1 pt-0.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    No Audio Editor assigned for this date yet
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`text-xs font-semibold ${
                    summary.status === 'done'
                      ? 'text-emerald-700'
                      : summary.status === 'in_progress'
                        ? 'text-[#8A6100]'
                        : 'text-red-700'
                  }`}
                >
                  {summary.status === 'done'
                    ? 'Done'
                    : summary.status === 'in_progress'
                      ? 'In progress'
                      : 'Not acknowledged'}
                </span>

                {summary.status === 'not_acknowledged' && (
                  <button
                    type="button"
                    onClick={() => void handleNudge(entry)}
                    className="min-h-[36px] px-3 rounded-lg border border-black/15 bg-white text-xs font-semibold text-[#0A0A0A] hover:bg-black/5 flex items-center gap-1 whitespace-nowrap"
                  >
                    {nudgedId === entry.id ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        Nudged
                      </>
                    ) : (
                      <>
                        <BellRing className="w-3.5 h-3.5" />
                        Nudge
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
};
