import React, { useState } from 'react';
import {
  BarChart3,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  FileText,
  Upload,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  Avatar,
  Button,
  Card,
  Chip,
  EmptyState,
  HeroDarkCard,
  UnitBadge,
} from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import {
  CANONICAL_UNIT_SLUGS,
  canConfirmNewMember,
  getUnitName,
} from '../../domain/permissions';
import { computeRosterCoverage } from '../../domain/rosterParser';
import {
  DAY_NAMES,
  formatCountdown,
  formatTime12Hour,
  getNextUpcomingService,
} from '../../domain/schedule';
import type { AdminSubTabId, UnitSlug } from '../../types/synergy';

interface AdminHomeTabProps {
  onQuickAction: (tab: AdminSubTabId, openComposer?: boolean) => void;
}

function formatShortDate(raw: unknown): string {
  if (!raw) return 'Recently';
  if (typeof raw === 'string') {
    const dt = new Date(raw);
    if (Number.isFinite(dt.getTime())) {
      return dt.toLocaleDateString('en-NG', { month: 'short', day: 'numeric' });
    }
    return raw.slice(0, 10);
  }
  if (typeof raw === 'object' && raw !== null && 'toDate' in raw) {
    const dt = (raw as { toDate: () => Date }).toDate();
    return dt.toLocaleDateString('en-NG', { month: 'short', day: 'numeric' });
  }
  return 'Recently';
}

export function AdminHomeTab({ onQuickAction }: AdminHomeTabProps) {
  const {
    profile,
    units,
    services,
    directory,
    rosterEntries,
    sops,
    rules,
    confirmOrReassignMemberUnit,
  } = useAuth();
  const [unitDrafts, setUnitDrafts] = useState<Record<string, UnitSlug>>({});
  const [confirmingUid, setConfirmingUid] = useState<string | null>(null);

  if (!profile) return null;

  const isUnitHead = profile.role === 'unit_head';
  const lockedUnit: UnitSlug | null = isUnitHead && profile.unitId ? profile.unitId : null;

  const pendingNewMembers = directory.filter(
    (m) =>
      m.role === 'member' &&
      m.unitConfirmed === false &&
      canConfirmNewMember(profile.role, profile.unitId, m.unitId, m.role),
  );

  const handleConfirmPending = async (uid: string, targetUnit: UnitSlug) => {
    setConfirmingUid(uid);
    try {
      await confirmOrReassignMemberUnit(uid, targetUnit);
    } finally {
      setConfirmingUid(null);
    }
  };

  const nextService = getNextUpcomingService(services, new Date());
  const coverage = computeRosterCoverage(
    rosterEntries,
    nextService?.serviceDateIso ?? null,
    lockedUnit,
  );

  const visibleUnits = lockedUnit
    ? units.filter((u) => u.id === lockedUnit)
    : units;

  const activeDirectory = directory.filter((m) => m.isActive !== false);
  const memberCountByUnit = new Map<UnitSlug, number>();
  for (const slug of CANONICAL_UNIT_SLUGS) {
    memberCountByUnit.set(
      slug,
      activeDirectory.filter((m) => m.unitId === slug).length,
    );
  }

  const recentUploads = [
    ...sops.map((s) => ({
      id: `sop-${s.id}`,
      title: s.title,
      kind: 'SOP' as const,
      unitId: s.unitId,
      meta: `${s.version}${s.fileName ? ` · ${s.fileName}` : ''}`,
      dateLabel: formatShortDate(s.updatedAt),
    })),
    ...(!isUnitHead
      ? rules.map((r) => ({
          id: `rule-${r.id}`,
          title: r.title,
          kind: r.category === 'code_of_conduct' ? ('Code' as const) : ('Rule' as const),
          unitId: r.unitId || ('all' as const),
          meta: `${r.version}${r.fileName ? ` · ${r.fileName}` : ''}`,
          dateLabel: formatShortDate(r.updatedAt),
        }))
      : []),
  ].slice(0, 5);

  return (
    <div className="space-y-6">
      {/* Quick Actions Strip — One Primary Yellow Pill CTA */}
      <Card padding="md" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-extrabold text-[#0A0A0A]">
            {isUnitHead
              ? `${getUnitName(profile.unitId, units)} quick actions`
              : 'Department quick actions'}
          </h3>
          <p className="text-xs text-[#5C5C5C] mt-0.5">
            Upload a schedule, publish a unit guide, or update performance targets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="primary"
            size="sm"
            onClick={() => onQuickAction('rosters', true)}
            leftIcon={<Upload className="w-4 h-4" aria-hidden="true" />}
          >
            Upload roster
          </Button>
          <Button
            variant="outlined"
            size="sm"
            onClick={() => onQuickAction('library', true)}
            leftIcon={<BookOpen className="w-4 h-4" aria-hidden="true" />}
          >
            Add SOP
          </Button>
          <Button
            variant="outlined"
            size="sm"
            onClick={() => onQuickAction('kpis', true)}
            leftIcon={<BarChart3 className="w-4 h-4" aria-hidden="true" />}
          >
            Add KPI
          </Button>
          {profile.role === 'admin' && (
            <Button
              variant="outlined"
              size="sm"
              onClick={() => onQuickAction('members', true)}
              leftIcon={<UserPlus className="w-4 h-4" aria-hidden="true" />}
            >
              Invite member
            </Button>
          )}
        </div>
      </Card>

      {/* New Members Awaiting Unit Confirmation (One-Tap Confirm or Reassign) */}
      {pendingNewMembers.length > 0 && (
        <Card
          padding="md"
          data-testid="admin-new-members-card"
          className="border border-[#FFC20E]/60 bg-[#FFFDF5] space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-full bg-[#FFC20E] text-[#0A0A0A] flex items-center justify-center shrink-0">
                <UserCheck className="w-4 h-4" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-base font-extrabold text-[#0A0A0A]">
                  New members
                </h3>
                <p className="text-xs text-[#5C5C5C]">
                  Confirm their spot in one tap or reassign them to the right unit to unlock rosters and KPIs.
                </p>
              </div>
            </div>
            <Chip tone="yellow">{pendingNewMembers.length} waiting</Chip>
          </div>

          <ul className="divide-y divide-[#0A0A0A]/[0.06]">
            {pendingNewMembers.map((member) => {
              const selectedUnit =
                unitDrafts[member.uid] ?? (member.unitId || 'console');
              const isReassigning =
                Boolean(member.unitId) && selectedUnit !== member.unitId;
              return (
                <li
                  key={member.uid}
                  className="py-3 first:pt-1 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar
                      name={member.displayName}
                      src={member.photoURL}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-[#0A0A0A] truncate">
                        {member.displayName}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 mt-0.5">
                        <UnitBadge
                          unitId={member.unitId}
                          label={getUnitName(member.unitId, units)}
                          size="sm"
                        />
                        <span className="text-xs font-mono tabular-nums text-[#5C5C5C]">
                          {member.memberCode}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <select
                      aria-label={`Assign unit for ${member.displayName}`}
                      value={selectedUnit}
                      onChange={(e) =>
                        setUnitDrafts((prev) => ({
                          ...prev,
                          [member.uid]: e.target.value as UnitSlug,
                        }))
                      }
                      className="min-h-[38px] px-3 py-1 rounded-xl border border-[#0A0A0A]/15 bg-white text-xs font-semibold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                    >
                      {units.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                    </select>
                    <Button
                      variant="primary"
                      size="sm"
                      loading={confirmingUid === member.uid}
                      loadingLabel="Confirming..."
                      onClick={() =>
                        void handleConfirmPending(member.uid, selectedUnit)
                      }
                    >
                      {isReassigning ? 'Reassign & confirm' : 'Confirm'}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {/* Top Overview Tiles */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Tile 1: Next Service (Black Hero Card with Yellow Numerals & Leader Unit Motif) */}
        <HeroDarkCard
          urgent={Boolean(nextService?.setupIsMoreUrgent)}
          unitId={profile.unitId || 'console'}
          showUnitTagline={Boolean(profile.unitId)}
        >
          <div className="flex items-center justify-between gap-3">
            <Chip
              tone="dark"
              icon={<CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />}
              className="bg-white/10 text-[#FFC20E] border border-[#FFC20E]/25"
            >
              Next service
            </Chip>
            {nextService && (
              <span className="text-xs font-mono tabular-nums text-white/75">
                {nextService.serviceDateIso}
              </span>
            )}
          </div>

          {nextService ? (
            <div className="mt-4 space-y-1.5">
              <p className="text-lg font-extrabold text-white leading-tight">
                {nextService.service.name}
              </p>
              <p className="text-[32px] font-extrabold tracking-tight tabular-nums text-[#FFC20E] leading-none">
                {nextService.setupInProgress
                  ? 'Setup in progress'
                  : formatCountdown(nextService.msUntilService)}
              </p>
              <p className="text-xs text-white/70 pt-1">
                Setup deadline: {DAY_NAMES[nextService.service.setupDayOfWeek]} by{' '}
                {formatTime12Hour(nextService.service.setupTime)} (Africa/Lagos)
              </p>
            </div>
          ) : (
            <p className="text-sm text-white/75 mt-4">
              No active recurring service scheduled yet.
            </p>
          )}
        </HeroDarkCard>

        {/* Tile 2: Rosters Filled vs Missing */}
        <Card padding="md" className="flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-[#5C5C5C]">
                Rosters filled vs missing
              </p>
              <p className="text-[32px] font-extrabold tracking-tight tabular-nums text-[#0A0A0A] leading-tight mt-1">
                {coverage.filledUnits.length} / {coverage.totalUnits}
                <span className="text-sm font-semibold text-[#5C5C5C] ml-2">
                  {coverage.totalUnits === 1 ? 'unit ready' : 'units ready'}
                </span>
              </p>
            </div>
            <Chip tone={coverage.missingUnits.length === 0 ? 'success' : 'accent'}>
              {coverage.missingUnits.length === 0
                ? 'All covered'
                : `${coverage.missingUnits.length} missing`}
            </Chip>
          </div>

          <div className="space-y-2">
            {coverage.missingUnits.length === 0 ? (
              <p className="text-xs text-[#16A34A] font-semibold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                Every unit has duties assigned for the next service.
              </p>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-semibold text-[#5C5C5C] mr-1">
                  Needs roster:
                </span>
                {coverage.missingUnits.map((slug) => (
                  <Chip key={slug} tone="danger">
                    {getUnitName(slug, units)}
                  </Chip>
                ))}
              </div>
            )}
          </div>
        </Card>
      </div>

      {/* Bottom Two Columns: Members per Unit + Recent Uploads */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Tile 3: Members Count per Unit */}
        <Card padding="md" className="lg:col-span-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h4 className="text-base font-extrabold text-[#0A0A0A]">
                Members per unit
              </h4>
              <p className="text-xs text-[#5C5C5C] mt-0.5">
                Active volunteers across {isUnitHead ? 'your unit' : 'all 4 units'}
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0A0A0A] bg-[#FAFAF7] px-3 py-1.5 rounded-full">
              <Users className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="tabular-nums">
                {lockedUnit
                  ? (memberCountByUnit.get(lockedUnit) ?? 0)
                  : activeDirectory.length}{' '}
                active
              </span>
            </span>
          </div>

          <div className="divide-y divide-[#0A0A0A]/[0.06]">
            {visibleUnits.map((u) => {
              const count = memberCountByUnit.get(u.id) ?? 0;
              return (
                <div
                  key={u.id}
                  className="py-3 first:pt-1 last:pb-0 flex items-center justify-between gap-3"
                >
                  <UnitBadge unitId={u.id} label={u.name} size="sm" />
                  <span className="text-base font-extrabold font-mono tabular-nums text-[#0A0A0A]">
                    {count}
                  </span>
                </div>
              );
            })}
          </div>
        </Card>

        {/* Tile 4: Recent Uploads */}
        <Card padding="md" className="lg:col-span-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h4 className="text-base font-extrabold text-[#0A0A0A]">
                Recent library uploads
              </h4>
              <p className="text-xs text-[#5C5C5C] mt-0.5">
                Latest SOPs and department documents
              </p>
            </div>
            <Button
              variant="tertiary"
              size="sm"
              onClick={() => onQuickAction('library')}
            >
              View all
            </Button>
          </div>

          {recentUploads.length === 0 ? (
            <EmptyState
              illustration="library"
              title="No uploads yet"
              description="Upload an SOP or department rule to make it searchable for the team."
            />
          ) : (
            <ul className="divide-y divide-[#0A0A0A]/[0.06]">
              {recentUploads.map((item) => (
                <li
                  key={item.id}
                  className="py-3 first:pt-1 last:pb-0 flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="w-8 h-8 rounded-full bg-[#FFF4CC] text-[#0A0A0A] flex items-center justify-center shrink-0 mt-0.5">
                      <FileText className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#0A0A0A] truncate">
                        {item.title}
                      </p>
                      <p className="text-xs text-[#5C5C5C] truncate mt-0.5">
                        {getUnitName(item.unitId, units)} · {item.meta}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <Chip tone="neutral">{item.kind}</Chip>
                    <span className="text-[11px] text-[#5C5C5C] font-mono tabular-nums">
                      {item.dateLabel}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
