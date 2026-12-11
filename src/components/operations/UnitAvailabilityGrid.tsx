import React, { useMemo, useState } from 'react';
import { Calendar, CheckCircle2, HelpCircle, Lock, XCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  buildUpcomingCalendarEvents,
  resolveMemberAvailabilityForEvent,
} from '../../domain/operationsBatchA';
import {
  CANONICAL_UNIT_SLUGS,
  getUnitName,
  isMemberUnitConfirmed,
} from '../../domain/permissions';
import type { AvailabilityStatus, UnitSlug } from '../../types/synergy';
import { Avatar, Card } from '../ui';

export interface UnitAvailabilityGridProps {
  /** Fixed unit for unit_head; optional default for HOD/Admin who can switch units. */
  defaultUnitId?: UnitSlug;
  allowUnitSwitch?: boolean;
}

const STATUS_BADGE: Record<
  AvailabilityStatus | 'unset',
  { label: string; short: string; className: string }
> = {
  available: {
    label: 'Available',
    short: 'Avail',
    className: 'bg-[#DCFCE7] text-[#14532D] border border-[#86EFAC]',
  },
  tentative: {
    label: 'Tentative',
    short: 'Tent',
    className: 'bg-[#FEF3C7] text-[#78350F] border border-[#FCD34D]',
  },
  unavailable: {
    label: 'Unavailable',
    short: 'Out',
    className: 'bg-[#FEE2E2] text-[#991B1B] border border-[#FCA5A5]',
  },
  unset: {
    label: 'No response',
    short: '—',
    className: 'bg-[#F2F2EC] text-[#5C5C5C] border border-black/8',
  },
};

export function UnitAvailabilityGrid({
  defaultUnitId,
  allowUnitSwitch = false,
}: UnitAvailabilityGridProps) {
  const {
    profile,
    units,
    services,
    directory,
    memberAvailability,
    previewNowOverrideMs,
  } = useAuth();

  // Strictly leaders only — never render for standard members
  if (!profile || profile.role === 'member') {
    return null;
  }

  const canSwitch = allowUnitSwitch && (profile.role === 'hod' || profile.role === 'admin');
  const [selectedUnit, setSelectedUnit] = useState<UnitSlug>(
    defaultUnitId || (profile.unitId as UnitSlug) || 'console',
  );

  const effectiveUnit: UnitSlug = canSwitch
    ? selectedUnit
    : ((defaultUnitId || profile.unitId || 'console') as UnitSlug);

  const effectiveNow = useMemo(
    () => new Date(previewNowOverrideMs ?? Date.now()),
    [previewNowOverrideMs],
  );

  // Next 5 upcoming events (services, rehearsals, setups)
  const upcomingEvents = useMemo(
    () => buildUpcomingCalendarEvents(services, effectiveNow, 2).slice(0, 5),
    [services, effectiveNow],
  );

  const unitMembers = useMemo(
    () =>
      directory
        .filter(
          (m) =>
            m.unitId === effectiveUnit &&
            m.isActive !== false &&
            isMemberUnitConfirmed(m.role, m.unitConfirmed),
        )
        .sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [directory, effectiveUnit],
  );

  const rows = useMemo(() => {
    return unitMembers.map((member) => {
      const cells = upcomingEvents.map((ev) => {
        const rec = resolveMemberAvailabilityForEvent({
          userId: member.uid,
          date: ev.date,
          serviceName: ev.serviceName,
          eventType: ev.eventType,
          availabilityRecords: memberAvailability,
        });
        return {
          event: ev,
          status: (rec?.status ?? 'unset') as AvailabilityStatus | 'unset',
          reason: rec?.reason ?? '',
        };
      });
      return { member, cells };
    });
  }, [unitMembers, upcomingEvents, memberAvailability]);

  // Summary counts for the soonest upcoming event
  const nextSummary = useMemo(() => {
    let available = 0;
    let tentative = 0;
    let unavailable = 0;
    let unset = 0;
    for (const row of rows) {
      const first = row.cells[0]?.status ?? 'unset';
      if (first === 'available') available += 1;
      else if (first === 'tentative') tentative += 1;
      else if (first === 'unavailable') unavailable += 1;
      else unset += 1;
    }
    return { available, tentative, unavailable, unset };
  }, [rows]);

  // Collect leader-only reasons across upcoming events for quick scanning
  const leaderNotesList = useMemo(() => {
    const items: Array<{
      key: string;
      memberName: string;
      eventLabel: string;
      status: AvailabilityStatus;
      reason: string;
    }> = [];
    for (const row of rows) {
      for (const cell of row.cells) {
        if (cell.reason && cell.status !== 'unset') {
          items.push({
            key: `${row.member.uid}-${cell.event.id}`,
            memberName: row.member.displayName,
            eventLabel: `${cell.event.serviceName} (${cell.event.date})`,
            status: cell.status,
            reason: cell.reason,
          });
        }
      }
    }
    return items;
  }, [rows]);

  return (
    <Card className="p-4 sm:p-5 space-y-4" data-testid="unit-availability-grid">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-9 h-9 rounded-xl bg-[#0A0A0A] text-[#FFC20E] inline-flex items-center justify-center shrink-0">
            <Calendar className="w-4 h-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-extrabold text-[#0A0A0A] truncate">
              Unit Availability Grid
            </h3>
            <p className="text-xs font-medium text-[#5C5C5C]">
              {getUnitName(effectiveUnit, units)} · Next {upcomingEvents.length} upcoming events
            </p>
          </div>
        </div>

        {canSwitch && (
          <select
            aria-label="Select unit for availability grid"
            value={effectiveUnit}
            onChange={(e) => setSelectedUnit(e.target.value as UnitSlug)}
            className="min-h-[36px] px-3 rounded-lg bg-[#FAF9F5] border border-black/10 text-xs font-bold text-[#0A0A0A]"
          >
            {CANONICAL_UNIT_SLUGS.map((slug) => (
              <option key={slug} value={slug}>
                {getUnitName(slug, units)}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Next-event summary chips */}
      {upcomingEvents[0] && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
          <span className="text-[#5C5C5C] mr-1">
            Next ({upcomingEvents[0].serviceName}):
          </span>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#DCFCE7] text-[#14532D] tabular-nums">
            <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
            {nextSummary.available} available
          </span>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#78350F] tabular-nums">
            <HelpCircle className="w-3 h-3" aria-hidden="true" />
            {nextSummary.tentative} tentative
          </span>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FEE2E2] text-[#991B1B] tabular-nums">
            <XCircle className="w-3 h-3" aria-hidden="true" />
            {nextSummary.unavailable} unavailable
          </span>
          {nextSummary.unset > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-[#F2F2EC] text-[#5C5C5C] tabular-nums">
              {nextSummary.unset} pending
            </span>
          )}
        </div>
      )}

      {rows.length === 0 ? (
        <p className="text-xs font-medium text-[#5C5C5C] rounded-xl bg-[#FAF9F5] border border-black/8 p-4 text-center">
          No confirmed members in this unit yet.
        </p>
      ) : (
        <>
          {/* Desktop Matrix Table */}
          <div className="hidden md:block overflow-x-auto rounded-xl border border-black/10">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#FAF9F5] border-b border-black/10">
                  <th className="py-2.5 px-3 text-[11px] font-extrabold uppercase tracking-wider text-[#5C5C5C]">
                    Member
                  </th>
                  {upcomingEvents.map((ev) => (
                    <th
                      key={ev.id}
                      className="py-2.5 px-2.5 text-[11px] font-extrabold text-[#0A0A0A] whitespace-nowrap"
                    >
                      <span className="block truncate max-w-[130px]">{ev.serviceName}</span>
                      <span className="block text-[10px] font-semibold text-[#5C5C5C] tabular-nums">
                        {ev.date}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-black/8 bg-white">
                {rows.map(({ member, cells }) => (
                  <tr key={member.uid}>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2 min-w-[150px]">
                        <Avatar
                          name={member.displayName}
                          src={member.photoURL}
                          size="sm"
                        />
                        <span className="text-xs font-extrabold text-[#0A0A0A] truncate">
                          {member.displayName}
                        </span>
                      </div>
                    </td>
                    {cells.map((cell) => {
                      const badge = STATUS_BADGE[cell.status];
                      return (
                        <td key={cell.event.id} className="py-2.5 px-2.5 align-top">
                          <span
                            title={cell.reason || badge.label}
                            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                          {cell.reason && (
                            <p className="text-[10px] font-medium text-[#5C5C5C] mt-1 max-w-[140px] leading-snug">
                              {cell.reason}
                            </p>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Card Layout (prevents horizontal clipping on 390px screens) */}
          <div className="md:hidden space-y-2.5">
            {rows.map(({ member, cells }) => (
              <div
                key={member.uid}
                className="rounded-xl bg-[#FAF9F5] border border-black/8 p-3 space-y-2"
              >
                <div className="flex items-center gap-2">
                  <Avatar name={member.displayName} src={member.photoURL} size="sm" />
                  <p className="text-xs font-extrabold text-[#0A0A0A] truncate">
                    {member.displayName}
                  </p>
                </div>
                <div className="space-y-1.5">
                  {cells.slice(0, 3).map((cell) => {
                    const badge = STATUS_BADGE[cell.status];
                    return (
                      <div
                        key={cell.event.id}
                        className="flex flex-col gap-0.5 rounded-lg bg-white border border-black/6 px-2.5 py-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-[#0A0A0A] truncate">
                            {cell.event.serviceName} · {cell.event.date}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                        {cell.reason && (
                          <p className="text-[11px] font-medium text-[#5C5C5C]">
                            Reason: {cell.reason}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Leader-Only Availability Reasons Summary */}
          {leaderNotesList.length > 0 && (
            <div
              className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] p-3 space-y-2"
              data-testid="leader-availability-reasons"
            >
              <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#92400E]">
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                Leader-Only Reasons ({leaderNotesList.length})
              </div>
              <ul className="space-y-1.5">
                {leaderNotesList.slice(0, 6).map((item) => (
                  <li
                    key={item.key}
                    className="text-xs text-[#0A0A0A] flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-0.5"
                  >
                    <span>
                      <strong className="font-extrabold">{item.memberName}</strong>{' '}
                      <span className="text-[#5C5C5C]">({item.eventLabel}):</span>{' '}
                      <span className="font-medium">“{item.reason}”</span>
                    </span>
                    <span
                      className={`self-start sm:self-auto px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                        STATUS_BADGE[item.status].className
                      }`}
                    >
                      {STATUS_BADGE[item.status].label}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </Card>
  );
}
