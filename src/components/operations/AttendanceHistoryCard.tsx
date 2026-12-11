import React, { useMemo, useState } from 'react';
import { CheckCircle2, Clock, QrCode } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { computeOverallUnitAttendanceRate } from '../../domain/operationsBatchA';
import {
  CANONICAL_UNIT_SLUGS,
  getUnitName,
  isMemberUnitConfirmed,
} from '../../domain/permissions';
import type { AttendancePunctuality, UnitSlug } from '../../types/synergy';
import { Avatar, Card, UnitBadge } from '../ui';

export interface AttendanceHistoryCardProps {
  /** 'self' forces own records only (member view). 'unit' scopes to a unit. 'all' shows HOD/Admin department view. */
  scope: 'self' | 'unit' | 'all';
  unitId?: UnitSlug;
  title?: string;
  onOpenCheckIn?: () => void;
  compact?: boolean;
}

const PUNCTUALITY_CHIP: Record<
  AttendancePunctuality,
  { label: string; className: string }
> = {
  early: {
    label: 'Early',
    className: 'bg-[#DCFCE7] text-[#14532D]',
  },
  on_time: {
    label: 'On time',
    className: 'bg-[#FEF9C3] text-[#713F12]',
  },
  late: {
    label: 'Late',
    className: 'bg-[#FEE2E2] text-[#991B1B]',
  },
};

const METHOD_LABEL: Record<'leader_scan' | 'event_qr' | 'manual', string> = {
  leader_scan: 'ID QR',
  event_qr: 'Event QR',
  manual: 'Manual',
};

function formatCheckInTime(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  try {
    return new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Africa/Lagos',
    }).format(new Date(ms));
  } catch {
    return '';
  }
}

export function AttendanceHistoryCard({
  scope,
  unitId,
  title,
  onOpenCheckIn,
  compact = false,
}: AttendanceHistoryCardProps) {
  const { profile, units, directory, attendanceRecords } = useAuth();
  const [filterUnit, setFilterUnit] = useState<'all' | UnitSlug>('all');

  const scopedRecords = useMemo(() => {
    const sorted = [...attendanceRecords].sort((a, b) =>
      b.checkedInAtIso.localeCompare(a.checkedInAtIso),
    );

    if (scope === 'self' || profile?.role === 'member') {
      return sorted.filter((r) => r.userId === profile?.uid);
    }
    if (scope === 'unit') {
      const target = unitId || (profile?.unitId as UnitSlug);
      return target ? sorted.filter((r) => r.unitId === target) : [];
    }
    if (filterUnit !== 'all') {
      return sorted.filter((r) => r.unitId === filterUnit);
    }
    return sorted;
  }, [attendanceRecords, scope, profile?.role, profile?.uid, profile?.unitId, unitId, filterUnit]);

  const metrics = useMemo(() => {
    const total = scopedRecords.length;
    const early = scopedRecords.filter((r) => r.punctuality === 'early').length;
    const onTime = scopedRecords.filter((r) => r.punctuality === 'on_time').length;
    const late = scopedRecords.filter((r) => r.punctuality === 'late').length;
    const punctualityPct =
      total > 0 ? Math.round(((early + onTime) / total) * 100) : 0;

    let unitAttendancePct: number | null = null;
    if (scope === 'unit' && (unitId || profile?.unitId)) {
      const targetUnit = (unitId || profile?.unitId) as UnitSlug;
      const confirmedCount = directory.filter(
        (m) =>
          m.unitId === targetUnit &&
          m.isActive !== false &&
          isMemberUnitConfirmed(m.role, m.unitConfirmed),
      ).length;
      unitAttendancePct = computeOverallUnitAttendanceRate({
        unitId: targetUnit,
        attendanceRecords,
        confirmedMemberCount: Math.max(1, confirmedCount),
      }).attendanceRatePercent;
    }

    return { total, early, onTime, late, punctualityPct, unitAttendancePct };
  }, [scopedRecords, scope, unitId, profile?.unitId, directory, attendanceRecords]);

  const heading =
    title ||
    (scope === 'self'
      ? 'My Attendance History'
      : scope === 'unit'
        ? 'Unit Attendance History'
        : 'Department Attendance History');

  return (
    <Card className="p-4 sm:p-5 space-y-3.5" data-testid={`attendance-history-${scope}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-9 h-9 rounded-xl bg-[#0A0A0A] text-[#FFC20E] inline-flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-extrabold text-[#0A0A0A] truncate">
              {heading}
            </h3>
            <p className="text-xs font-medium text-[#5C5C5C] tabular-nums">
              {metrics.total} {metrics.total === 1 ? 'check-in' : 'check-ins'}
              {metrics.total > 0 ? ` · ${metrics.punctualityPct}% on-time/early` : ''}
              {metrics.unitAttendancePct !== null && metrics.total > 0
                ? ` · ${metrics.unitAttendancePct}% unit rate`
                : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {scope === 'all' && (
            <select
              aria-label="Filter attendance by unit"
              value={filterUnit}
              onChange={(e) => setFilterUnit(e.target.value as 'all' | UnitSlug)}
              className="min-h-[36px] px-2.5 rounded-lg bg-[#FAF9F5] border border-black/10 text-xs font-bold text-[#0A0A0A]"
            >
              <option value="all">All units</option>
              {CANONICAL_UNIT_SLUGS.map((slug) => (
                <option key={slug} value={slug}>
                  {getUnitName(slug, units)}
                </option>
              ))}
            </select>
          )}

          {onOpenCheckIn && (
            <button
              type="button"
              onClick={onOpenCheckIn}
              className="min-h-[36px] px-3 rounded-full bg-[#0A0A0A] text-[#FFC20E] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-black/85 transition-colors"
            >
              <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
              {scope === 'self' ? 'Scan QR' : 'QR Check-In'}
            </button>
          )}
        </div>
      </div>

      {/* Quick punctuality counts */}
      {metrics.total > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="px-2.5 py-1 rounded-full bg-[#DCFCE7] text-[#14532D] text-[11px] font-bold tabular-nums">
            {metrics.early} Early
          </span>
          <span className="px-2.5 py-1 rounded-full bg-[#FEF9C3] text-[#713F12] text-[11px] font-bold tabular-nums">
            {metrics.onTime} On time
          </span>
          <span className="px-2.5 py-1 rounded-full bg-[#FEE2E2] text-[#991B1B] text-[11px] font-bold tabular-nums">
            {metrics.late} Late
          </span>
        </div>
      )}

      {/* Records list */}
      {scopedRecords.length === 0 ? (
        <div className="rounded-xl bg-[#FAF9F5] border border-black/8 p-4 text-center">
          <p className="text-xs font-semibold text-[#5C5C5C]">
            {scope === 'self'
              ? 'No check-ins recorded yet. Scan your leader’s Event QR at your next service.'
              : 'No attendance records logged in this scope yet.'}
          </p>
        </div>
      ) : (
        <div className="space-y-1.5">
          {scopedRecords.slice(0, compact ? 4 : 8).map((rec) => {
            const pStyle = PUNCTUALITY_CHIP[rec.punctuality];
            return (
              <div
                key={rec.id}
                className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-[#FAF9F5] border border-black/6"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {scope !== 'self' && (
                    <Avatar
                      name={rec.memberName}
                      src={rec.memberPhotoURL}
                      size="sm"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <p className="text-xs font-extrabold text-[#0A0A0A] truncate">
                        {scope === 'self' ? rec.serviceName : rec.memberName}
                      </p>
                      {scope === 'all' && (
                        <UnitBadge
                          unitId={rec.unitId}
                          label={getUnitName(rec.unitId, units)}
                        />
                      )}
                    </div>
                    <p className="text-[11px] font-medium text-[#5C5C5C] tabular-nums inline-flex items-center gap-1">
                      <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                      {scope !== 'self' ? `${rec.serviceName} · ` : ''}
                      {rec.eventDate} · {formatCheckInTime(rec.checkedInAtIso)} ·{' '}
                      {METHOD_LABEL[rec.method]}
                    </p>
                  </div>
                </div>

                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${pStyle.className}`}
                >
                  {pStyle.label}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
