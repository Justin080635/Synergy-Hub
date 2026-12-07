import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  Clock,
  Edit3,
  Megaphone,
  Plus,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { AnnouncementsCarousel } from '../components/AnnouncementsCarousel';
import { BirthdaysThisMonthCard } from '../components/BirthdaysThisMonthCard';
import { KpiOversightCard } from '../components/KpiOversightCard';
import { MemberLeaderSheet } from '../components/MemberLeaderSheet';
import {
  Avatar,
  BottomSheet,
  Button,
  Card,
  Carousel,
  Chip,
  EmptyState,
  HeroDarkCard,
  ProgressRing,
  UnitBadge,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import {
  computeUnitReadiness,
  isDutyUnassigned,
} from '../domain/oversight';
import {
  CANONICAL_UNIT_SLUGS,
  canConfirmNewMember,
  canWriteAnnouncement,
  getUnitName,
  isMemberUnitConfirmed,
} from '../domain/permissions';
import {
  SHORT_DAY_NAMES,
  formatCountdown,
  formatTime12Hour,
  getUpcomingServicesSorted,
} from '../domain/schedule';
import type {
  KpiRecord,
  NavTabId,
  RosterEntry,
  UnitSlug,
  UserProfile,
} from '../types/synergy';

interface UnitHeadDashboardViewProps {
  onNavigate: (tab: NavTabId) => void;
  onOpenSync: () => void;
}

const FADE_UP = {
  hidden: { opacity: 0, y: 12 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.24,
      delay: Math.min(i * 0.045, 0.22),
      ease: [0.16, 1, 0.3, 1] as const,
    },
  }),
};

export function UnitHeadDashboardView({
  onNavigate,
}: UnitHeadDashboardViewProps) {
  const {
    profile,
    units,
    services,
    directory,
    memberDetailsByUid,
    rosterEntries,
    tasks,
    unitKpis,
    hodKpis,
    announcements,
    leaderNotes,
    previewNowOverrideMs,
    saveRosterEntry,
    saveKpi,
    quickUpdateKpiValue,
    toggleArchiveKpi,
    confirmOrReassignMemberUnit,
    createAnnouncement,
    deleteAnnouncement,
    addLeaderMemberNote,
    deleteLeaderMemberNote,
  } = useAuth();

  const [mountTimeMs] = useState(() => Date.now());
  const [nowMs, setNowMs] = useState(() => previewNowOverrideMs ?? Date.now());

  // Member profile & leader notes sheet
  const [selectedMember, setSelectedMember] = useState<UserProfile | null>(null);

  // Assign / Edit Duty sheet
  const [dutySheetOpen, setDutySheetOpen] = useState(false);
  const [editingDuty, setEditingDuty] = useState<RosterEntry | null>(null);
  const [dutyRoleDraft, setDutyRoleDraft] = useState('');
  const [dutyServiceDraft, setDutyServiceDraft] = useState('');
  const [dutyDateDraft, setDutyDateDraft] = useState('');
  const [dutyMemberIdDraft, setDutyMemberIdDraft] = useState('');
  const [dutySetupTimeDraft, setDutySetupTimeDraft] = useState('07:30');
  const [dutySetupLocationDraft, setDutySetupLocationDraft] = useState('');
  const [dutyPackingTimeDraft, setDutyPackingTimeDraft] = useState('16:00');
  const [dutyPackingVenueDraft, setDutyPackingVenueDraft] = useState('');
  const [dutyNotesDraft, setDutyNotesDraft] = useState('');
  const [savingDuty, setSavingDuty] = useState(false);

  // KPI Create / Edit sheet
  const [showArchivedKpis, setShowArchivedKpis] = useState(false);
  const [kpiSheetOpen, setKpiSheetOpen] = useState(false);
  const [editingKpi, setEditingKpi] = useState<KpiRecord | null>(null);
  const [kpiTitleDraft, setKpiTitleDraft] = useState('');
  const [kpiDescriptionDraft, setKpiDescriptionDraft] = useState('');
  const [kpiTargetDraft, setKpiTargetDraft] = useState('');
  const [kpiCurrentDraft, setKpiCurrentDraft] = useState('');
  const [kpiUnitMeasureDraft, setKpiUnitMeasureDraft] = useState('%');
  const [kpiPeriodDraft, setKpiPeriodDraft] = useState('weekly');
  const [savingKpi, setSavingKpi] = useState(false);

  // Announcement composer sheet
  const [annSheetOpen, setAnnSheetOpen] = useState(false);
  const [annTitleDraft, setAnnTitleDraft] = useState('');
  const [annMessageDraft, setAnnMessageDraft] = useState('');
  const [annDateDraft, setAnnDateDraft] = useState('');
  const [savingAnn, setSavingAnn] = useState(false);

  // Reassign dropdown per pending member
  const [reassignDraftByUid, setReassignDraftByUid] = useState<Record<string, UnitSlug>>({});

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (previewNowOverrideMs !== null) {
        setNowMs(previewNowOverrideMs + (Date.now() - mountTimeMs));
      } else {
        setNowMs(Date.now());
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [mountTimeMs, previewNowOverrideMs]);

  const nowDate = useMemo(() => new Date(nowMs), [nowMs]);
  const upcomingServices = useMemo(
    () => getUpcomingServicesSorted(services, nowDate),
    [services, nowDate],
  );
  const nextService = upcomingServices[0] ?? null;

  const myUnitId = (profile?.unitId || 'console') as UnitSlug;
  const unitName = getUnitName(myUnitId, units);
  const unitMeta = units.find((u) => u.id === myUnitId);

  // Strictly scoped to this Unit Head's own unit ONLY
  const unitMembers = useMemo(
    () =>
      directory
        .filter((m) => m.unitId === myUnitId && m.isActive !== false)
        .sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [directory, myUnitId],
  );

  const confirmedUnitMembers = useMemo(
    () => unitMembers.filter((m) => isMemberUnitConfirmed(m.role, m.unitConfirmed)),
    [unitMembers],
  );

  const pendingNewMembers = useMemo(
    () =>
      unitMembers.filter(
        (m) =>
          m.role === 'member' &&
          !isMemberUnitConfirmed(m.role, m.unitConfirmed) &&
          profile &&
          canConfirmNewMember(profile.role, profile.unitId, m.unitId, m.role),
      ),
    [profile, unitMembers],
  );

  const unitRoster = useMemo(
    () =>
      rosterEntries
        .filter((r) => r.unitId === myUnitId)
        .sort((a, b) => a.date.localeCompare(b.date)),
    [myUnitId, rosterEntries],
  );

  const readiness = useMemo(
    () =>
      computeUnitReadiness({
        unitId: myUnitId,
        members: unitMembers,
        rosterEntries: unitRoster,
        tasks: tasks.filter((t) => t.unitId === myUnitId),
        services,
        now: nowDate,
      }),
    [myUnitId, nowDate, services, tasks, unitMembers, unitRoster],
  );

  const coverageCopy = readiness.coverageMessage;

  const scopedUnitKpis = useMemo(
    () =>
      unitKpis.filter(
        (k) =>
          k.ownerLevel === 'unit' &&
          k.unitId === myUnitId &&
          (showArchivedKpis ? true : !k.isArchived),
      ),
    [myUnitId, showArchivedKpis, unitKpis],
  );

  const visibleHodKpis = useMemo(
    () => hodKpis.filter((k) => k.ownerLevel === 'hod' && !k.isArchived),
    [hodKpis],
  );

  if (!profile || !profile.unitId) return null;

  const openDutySheet = (entry?: RosterEntry) => {
    if (entry) {
      setEditingDuty(entry);
      setDutyRoleDraft(entry.dutyRole);
      setDutyServiceDraft(entry.serviceName);
      setDutyDateDraft(entry.date);
      setDutyMemberIdDraft(entry.assignedUserId);
      setDutySetupTimeDraft(entry.setupTime || '07:30');
      setDutySetupLocationDraft(entry.setupLocation || '');
      setDutyPackingTimeDraft(entry.packingTime || '16:00');
      setDutyPackingVenueDraft(entry.packingVenue || unitMeta?.packingVenueDefault || '');
      setDutyNotesDraft(entry.notes || '');
    } else {
      setEditingDuty(null);
      setDutyRoleDraft('');
      setDutyServiceDraft(nextService?.service.name ?? 'Sunday Service');
      setDutyDateDraft(nextService?.serviceDateIso ?? new Date().toISOString().slice(0, 10));
      setDutyMemberIdDraft('');
      setDutySetupTimeDraft(nextService?.service.setupTime ?? '07:30');
      setDutySetupLocationDraft('Main Auditorium');
      setDutyPackingTimeDraft('16:00');
      setDutyPackingVenueDraft(unitMeta?.packingVenueDefault ?? 'Equipment Store');
      setDutyNotesDraft('');
    }
    setDutySheetOpen(true);
  };

  const handleSaveDuty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dutyRoleDraft.trim() || !dutyDateDraft.trim()) return;
    setSavingDuty(true);
    try {
      const assignedMember = confirmedUnitMembers.find((m) => m.uid === dutyMemberIdDraft);
      const ok = await saveRosterEntry({
        id: editingDuty?.id,
        date: dutyDateDraft,
        serviceName: dutyServiceDraft || nextService?.service.name || 'Sunday Service',
        unitId: myUnitId,
        dutyRole: dutyRoleDraft.trim(),
        assignedUserId: assignedMember?.uid ?? '',
        assignedUserName: assignedMember?.displayName ?? '',
        packingItems: editingDuty?.packingItems ?? [],
        packingTime: dutyPackingTimeDraft,
        packingVenue: dutyPackingVenueDraft,
        setupLocation: dutySetupLocationDraft,
        setupTime: dutySetupTimeDraft,
        notes: dutyNotesDraft,
      });
      if (ok) setDutySheetOpen(false);
    } finally {
      setSavingDuty(false);
    }
  };

  const openKpiSheet = (kpi?: KpiRecord) => {
    if (kpi) {
      setEditingKpi(kpi);
      setKpiTitleDraft(kpi.title);
      setKpiDescriptionDraft(kpi.description);
      setKpiTargetDraft(kpi.target);
      setKpiCurrentDraft(kpi.currentValue);
      setKpiUnitMeasureDraft(kpi.unitOfMeasure || '%');
      setKpiPeriodDraft(kpi.period || 'weekly');
    } else {
      setEditingKpi(null);
      setKpiTitleDraft('');
      setKpiDescriptionDraft('');
      setKpiTargetDraft('100%');
      setKpiCurrentDraft('0%');
      setKpiUnitMeasureDraft('%');
      setKpiPeriodDraft('weekly');
    }
    setKpiSheetOpen(true);
  };

  const handleSaveKpi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kpiTitleDraft.trim() || !kpiTargetDraft.trim()) return;
    setSavingKpi(true);
    try {
      const ok = await saveKpi({
        id: editingKpi?.id,
        title: kpiTitleDraft.trim(),
        description: kpiDescriptionDraft.trim(),
        target: kpiTargetDraft.trim(),
        currentValue: kpiCurrentDraft.trim() || '0',
        unitOfMeasure: kpiUnitMeasureDraft.trim(),
        ownerLevel: 'unit',
        ownerName: profile.displayName,
        unitId: myUnitId,
        period: kpiPeriodDraft,
        isArchived: editingKpi?.isArchived ?? false,
      });
      if (ok) setKpiSheetOpen(false);
    } finally {
      setSavingKpi(false);
    }
  };

  const handlePostAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitleDraft.trim() || !annMessageDraft.trim()) return;
    setSavingAnn(true);
    try {
      const ok = await createAnnouncement({
        title: annTitleDraft.trim(),
        message: annMessageDraft.trim(),
        targetUnits: [myUnitId],
        eventDate: annDateDraft.trim() || undefined,
      });
      if (ok) {
        setAnnTitleDraft('');
        setAnnMessageDraft('');
        setAnnDateDraft('');
        setAnnSheetOpen(false);
      }
    } finally {
      setSavingAnn(false);
    }
  };

  const unassignedEntries = unitRoster.filter(isDutyUnassigned);

  return (
    <div className="space-y-7" data-testid="unit-head-dashboard">
      {/* 1. Unit-Themed Hero Header */}
      <motion.section custom={0} initial="hidden" animate="visible" variants={FADE_UP}>
        <HeroDarkCard unitId={myUnitId} showUnitTagline>
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="space-y-3 min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <UnitBadge unitId={myUnitId} label={unitName} onDark />
                <Chip
                  tone="dark"
                  icon={<Users className="w-3.5 h-3.5" aria-hidden="true" />}
                  className="bg-white/10 text-white border border-white/15"
                >
                  {confirmedUnitMembers.length}{' '}
                  {confirmedUnitMembers.length === 1 ? 'member' : 'members'}
                </Chip>
              </div>

              <div>
                <h2 className="text-2xl sm:text-[32px] font-extrabold tracking-tight text-white leading-tight">
                  {unitName} Unit Oversight
                </h2>
                <p className="text-xs sm:text-sm text-white/75 mt-1">
                  {nextService
                    ? `Next: ${nextService.service.name} (${SHORT_DAY_NAMES[nextService.service.dayOfWeek]} ${formatTime12Hour(nextService.service.startTime)})`
                    : 'Lead your team with clarity and calm.'}
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end gap-3 shrink-0">
              {nextService && (
                <div className="rounded-2xl bg-white/10 border border-[#FFC20E]/30 px-4 py-2.5 backdrop-blur-sm">
                  <p className="text-[11px] font-semibold text-white/75 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#FFC20E]" aria-hidden="true" />
                    {nextService.setupInProgress
                      ? 'Setup in progress'
                      : `Setup for ${nextService.service.name}`}
                  </p>
                  <p className="text-xl sm:text-2xl font-extrabold font-mono tabular-nums text-[#FFC20E] mt-0.5">
                    {nextService.setupInProgress
                      ? formatCountdown(nextService.msUntilService)
                      : formatCountdown(nextService.msUntilSetup)}
                  </p>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  data-testid="uh-post-announcement-btn"
                  onClick={() => setAnnSheetOpen(true)}
                  leftIcon={<Megaphone className="w-4 h-4" aria-hidden="true" />}
                >
                  Post announcement
                </Button>
                <Button
                  variant="outlined"
                  size="sm"
                  onClick={() => openDutySheet()}
                  className="bg-white/10 border-white/25 text-white hover:bg-white/20"
                  leftIcon={<Plus className="w-4 h-4" aria-hidden="true" />}
                >
                  Add duty
                </Button>
              </div>
            </div>
          </div>
        </HeroDarkCard>
      </motion.section>

      {/* Main Grid: Readiness + Roster on left, Unit KPIs + New Members on right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-6">
          {/* 2. Team Readiness Card */}
          <motion.section custom={1} initial="hidden" animate="visible" variants={FADE_UP}>
            <Card padding="md" className="space-y-5" data-testid="team-readiness-card">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#5C5C5C]">
                    Team readiness · {nextService?.service.name ?? 'Next service'}
                  </p>
                  <h3 className="text-lg font-extrabold text-[#0A0A0A]">
                    {readiness.assignedDuties} of {readiness.totalDuties} duties covered
                  </h3>
                  <p className="text-xs text-[#5C5C5C]">
                    {readiness.completedMembersCount} of {readiness.totalMembersCount}{' '}
                    members finished their checklist · Tap a member for profile &amp; leader notes
                  </p>
                </div>

                <ProgressRing
                  value={readiness.readinessPercent}
                  size={64}
                  strokeWidth={6}
                  label={`${unitName} team readiness`}
                />
              </div>

              {/* Coverage Status Banner */}
              {readiness.unassignedDuties > 0 ? (
                <div
                  data-testid="unit-gap-banner"
                  className="rounded-2xl bg-[#FFF4CC] border border-[#FFC20E] px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <AlertTriangle className="w-4 h-4 text-[#0A0A0A] shrink-0" aria-hidden="true" />
                    <p className="text-sm font-bold text-[#0A0A0A]">{coverageCopy}</p>
                  </div>
                  {unassignedEntries[0] && (
                    <Button
                      variant="primary"
                      size="sm"
                      data-testid="one-tap-assign-gap-btn"
                      onClick={() => openDutySheet(unassignedEntries[0])}
                    >
                      Assign now
                    </Button>
                  )}
                </div>
              ) : (
                <div className="rounded-2xl bg-[#DCFCE7] px-4 py-3 flex items-center gap-2.5 text-sm font-bold text-[#14532D]">
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{coverageCopy}</span>
                </div>
              )}

              {/* Tappable Member Readiness List (Factual status chips, zero ranking) */}
              <div className="space-y-2">
                {readiness.members.length === 0 ? (
                  <EmptyState
                    illustration="calm"
                    unitId={myUnitId}
                    title="No confirmed members yet"
                    description="Confirmed unit members and their checklist status will appear here."
                  />
                ) : (
                  readiness.members.map((item) => {
                    const chipTone =
                      item.status === 'done'
                        ? 'success'
                        : item.status === 'in_progress'
                          ? 'accent'
                          : 'neutral';
                    const statusLabel =
                      item.status === 'done'
                        ? 'Done'
                        : item.status === 'in_progress'
                          ? 'In progress'
                          : 'Not started';

                    return (
                      <button
                        key={item.member.uid}
                        type="button"
                        data-testid={`readiness-member-${item.member.uid}`}
                        onClick={() => setSelectedMember(item.member)}
                        className="w-full min-h-[58px] px-3.5 py-2.5 rounded-2xl bg-[#FAFAF7] hover:bg-[#FFF4CC]/60 transition-colors flex items-center justify-between gap-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A]"
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <Avatar
                            name={item.member.displayName}
                            src={item.member.photoURL}
                            size="sm"
                          />
                          <span className="min-w-0 block">
                            <span className="block text-sm font-bold text-[#0A0A0A] truncate">
                              {item.member.displayName}
                            </span>
                            <span className="block text-xs text-[#5C5C5C] truncate">
                              {item.totalTasks > 0
                                ? `${item.completedTasks}/${item.totalTasks} checklist steps`
                                : 'No checklist items yet'}
                              {item.assignedDutiesCount > 0 ? ' · On duty' : ''}
                            </span>
                          </span>
                        </span>

                        <Chip tone={chipTone}>{statusLabel}</Chip>
                      </button>
                    );
                  })
                )}
              </div>
            </Card>
          </motion.section>

          {/* 3. Unit Duties & Roster */}
          <motion.section custom={2} initial="hidden" animate="visible" variants={FADE_UP}>
            <Card padding="md" className="space-y-4" data-testid="unit-roster-section">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-extrabold text-[#0A0A0A]">
                    {unitName} duties &amp; roster
                  </h3>
                  <p className="text-xs text-[#5C5C5C]">
                    Assign, reassign, or fill open slots in two taps
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outlined"
                    size="sm"
                    onClick={() => onNavigate('rosters')}
                  >
                    Full view
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => openDutySheet()}
                    leftIcon={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
                  >
                    Add duty
                  </Button>
                </div>
              </div>

              {unitRoster.length === 0 ? (
                <EmptyState
                  illustration="calm"
                  unitId={myUnitId}
                  title="No duties scheduled yet"
                  description={`Add your first ${unitName} roster slot for ${nextService?.service.name ?? 'Sunday'}.`}
                  action={
                    <Button variant="primary" size="sm" onClick={() => openDutySheet()}>
                      Add first duty
                    </Button>
                  }
                />
              ) : (
                <div className="space-y-2.5">
                  {unitRoster.map((entry) => {
                    const unassigned = isDutyUnassigned(entry);
                    return (
                      <div
                        key={entry.id}
                        data-testid={`uh-duty-row-${entry.id}`}
                        className={`rounded-2xl p-3.5 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                          unassigned
                            ? 'bg-[#FFF4CC]/45 border-[#FFC20E]'
                            : 'bg-[#FAFAF7] border-[#0A0A0A]/[0.06]'
                        }`}
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-extrabold text-[#0A0A0A]">
                              {entry.dutyRole}
                            </span>
                            {unassigned ? (
                              <Chip tone="urgent" className="text-[11px] py-0.5 px-2.5">
                                Unassigned
                              </Chip>
                            ) : (
                              <Chip
                                tone="neutral"
                                icon={<UserCheck className="w-3 h-3" aria-hidden="true" />}
                                className="text-[11px] py-0.5 px-2.5"
                              >
                                {entry.assignedUserName}
                              </Chip>
                            )}
                          </div>
                          <p className="text-xs text-[#5C5C5C]">
                            {entry.serviceName} ·{' '}
                            <span className="font-mono tabular-nums">{entry.date}</span> · Setup{' '}
                            <span className="font-mono font-semibold text-[#0A0A0A]">
                              {formatTime12Hour(entry.setupTime)}
                            </span>
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <Button
                            variant={unassigned ? 'primary' : 'outlined'}
                            size="sm"
                            data-testid={`assign-duty-btn-${entry.id}`}
                            onClick={() => openDutySheet(entry)}
                            leftIcon={
                              unassigned ? (
                                <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                              ) : (
                                <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                              )
                            }
                          >
                            {unassigned ? 'Assign' : 'Reassign'}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          </motion.section>
        </div>

        {/* RIGHT COLUMN (5 cols): New Members, Unit KPIs, From the HOD */}
        <div className="lg:col-span-5 space-y-6">
          {/* 6. New Members Awaiting Unit Confirmation */}
          {pendingNewMembers.length > 0 && (
            <motion.section custom={1} initial="hidden" animate="visible" variants={FADE_UP}>
              <Card
                padding="md"
                data-testid="uh-new-members-card"
                className="space-y-4 border-[#FFC20E] bg-[#FFF4CC]/30"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-extrabold text-[#0A0A0A]">
                      New members ({pendingNewMembers.length})
                    </h3>
                    <p className="text-xs text-[#5C5C5C]">
                      Confirm their spot in {unitName} or reassign to another unit
                    </p>
                  </div>
                  <Chip tone="yellow">{pendingNewMembers.length} pending</Chip>
                </div>

                <div className="space-y-3">
                  {pendingNewMembers.map((member) => {
                    const targetSlug =
                      reassignDraftByUid[member.uid] ?? myUnitId;
                    return (
                      <div
                        key={member.uid}
                        data-testid={`uh-pending-member-${member.uid}`}
                        className="rounded-2xl bg-white border border-[#0A0A0A]/[0.08] p-3.5 space-y-3"
                      >
                        <div className="flex items-center gap-3">
                          <Avatar name={member.displayName} src={member.photoURL} size="sm" />
                          <div className="min-w-0">
                            <p className="text-sm font-extrabold text-[#0A0A0A] truncate">
                              {member.displayName}
                            </p>
                            <p className="text-xs text-[#5C5C5C] font-mono tabular-nums">
                              {member.memberCode}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            variant="primary"
                            size="sm"
                            data-testid={`uh-confirm-member-${member.uid}`}
                            onClick={() =>
                              void confirmOrReassignMemberUnit(member.uid, myUnitId)
                            }
                            leftIcon={<UserCheck className="w-3.5 h-3.5" aria-hidden="true" />}
                          >
                            Confirm
                          </Button>

                          <div className="flex items-center gap-1.5 flex-1 min-w-[160px]">
                            <label
                              htmlFor={`reassign-unit-${member.uid}`}
                              className="sr-only"
                            >
                              Reassign {member.displayName} to unit
                            </label>
                            <select
                              id={`reassign-unit-${member.uid}`}
                              value={targetSlug}
                              onChange={(e) =>
                                setReassignDraftByUid((prev) => ({
                                  ...prev,
                                  [member.uid]: e.target.value as UnitSlug,
                                }))
                              }
                              className="flex-1 min-h-[36px] px-2.5 py-1 rounded-xl border border-[#0A0A0A]/15 bg-white text-xs font-semibold text-[#0A0A0A]"
                            >
                              {CANONICAL_UNIT_SLUGS.map((slug) => (
                                <option key={slug} value={slug}>
                                  {getUnitName(slug, units)}
                                </option>
                              ))}
                            </select>
                            <Button
                              variant="outlined"
                              size="sm"
                              disabled={targetSlug === myUnitId}
                              onClick={() =>
                                void confirmOrReassignMemberUnit(member.uid, targetSlug)
                              }
                            >
                              Reassign
                            </Button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Card>
            </motion.section>
          )}

          {/* 4. Unit KPIs (Create, Edit, 2-Tap Update, Archive) */}
          <motion.section custom={2} initial="hidden" animate="visible" variants={FADE_UP} data-testid="uh-unit-kpis-section">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-extrabold text-[#0A0A0A]">
                    {unitName} KPIs
                  </h3>
                  <p className="text-xs text-[#5C5C5C]">
                    Visible to {unitName} members · Two-tap progress updates
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowArchivedKpis((prev) => !prev)}
                    className="text-xs font-semibold text-[#5C5C5C] hover:text-[#0A0A0A] px-2.5 py-1 rounded-full bg-white border border-[#0A0A0A]/10"
                  >
                    {showArchivedKpis ? 'Hide archived' : 'Show archived'}
                  </button>
                  <Button
                    variant="primary"
                    size="sm"
                    data-testid="uh-new-kpi-btn"
                    onClick={() => openKpiSheet()}
                    leftIcon={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
                  >
                    New KPI
                  </Button>
                </div>
              </div>

              {scopedUnitKpis.length === 0 ? (
                <Card padding="none">
                  <EmptyState
                    illustration="calm"
                    unitId={myUnitId}
                    title="No unit KPIs yet"
                    description={`Create your first goal for ${unitName} to track weekly or monthly progress.`}
                    action={
                      <Button variant="primary" size="sm" onClick={() => openKpiSheet()}>
                        Create KPI
                      </Button>
                    }
                  />
                </Card>
              ) : (
                <Carousel
                  ariaLabel={`${unitName} KPIs`}
                  slideClassName="w-[90%] sm:w-[84%] lg:w-full"
                  items={scopedUnitKpis.map((kpi) => (
                    <KpiOversightCard
                      key={kpi.id}
                      kpi={kpi}
                      canEdit
                      onQuickUpdate={quickUpdateKpiValue}
                      onEdit={openKpiSheet}
                      onToggleArchive={(item) =>
                        void toggleArchiveKpi(item.id, !item.isArchived)
                      }
                    />
                  ))}
                />
              )}
            </div>
          </motion.section>

          {/* 5. From the HOD (Read-only HOD KPIs — NEVER visible to members) */}
          <motion.section custom={3} initial="hidden" animate="visible" variants={FADE_UP} data-testid="uh-hod-kpis-section">
            <Card padding="md" className="space-y-4 bg-[#FAFAF7] border-[#0A0A0A]/10">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-extrabold text-[#0A0A0A]">From the HOD</h3>
                  <p className="text-xs text-[#5C5C5C]">
                    Department-level targets shared with leadership only
                  </p>
                </div>
                <Chip
                  tone="dark"
                  icon={<ShieldCheck className="w-3 h-3" aria-hidden="true" />}
                >
                  Read-only
                </Chip>
              </div>

              {visibleHodKpis.length === 0 ? (
                <p className="text-xs text-[#5C5C5C]">
                  No department-level HOD KPIs published yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {visibleHodKpis.map((kpi) => (
                    <KpiOversightCard
                      key={kpi.id}
                      kpi={kpi}
                      canEdit={false}
                      readOnlyBadge="From HOD"
                    />
                  ))}
                </div>
              )}
            </Card>
          </motion.section>
        </div>
      </div>

      {/* 7. Unit Announcements */}
      <motion.section custom={4} initial="hidden" animate="visible" variants={FADE_UP} data-testid="uh-announcements-section">
        {announcements.length > 0 ? (
          <AnnouncementsCarousel
            announcements={announcements}
            units={units}
            heading={`${unitName} announcements`}
            subheading="Shown on your unit members' dashboards"
            canDelete={(item) =>
              canWriteAnnouncement(profile.role, profile.unitId, item.targetUnits)
            }
            onDelete={(id) => void deleteAnnouncement(id)}
            headerRight={
              <Button
                variant="outlined"
                size="sm"
                onClick={() => setAnnSheetOpen(true)}
                leftIcon={<Megaphone className="w-3.5 h-3.5" aria-hidden="true" />}
              >
                New
              </Button>
            }
          />
        ) : (
          <Card padding="none">
            <EmptyState
              illustration="calm"
              unitId={myUnitId}
              title="No unit announcements yet"
              description={`Post a short update for ${unitName} — it appears right on members' home screen.`}
              action={
                <Button variant="primary" size="sm" onClick={() => setAnnSheetOpen(true)}>
                  Post announcement
                </Button>
              }
            />
          </Card>
        )}
      </motion.section>

      {/* Birthdays This Month (Strictly scoped to this Unit Head's own unit) */}
      <motion.section custom={4.5} initial="hidden" animate="visible" variants={FADE_UP}>
        <BirthdaysThisMonthCard
          members={unitMembers}
          memberDetailsByUid={memberDetailsByUid}
          units={units}
          now={nowDate}
          subheading={`Celebrating ${unitName} members this month`}
          onSelectMember={setSelectedMember}
          testId="uh-birthdays-card"
        />
      </motion.section>

      {/* Member Detail & Private Leader Notes Bottom Sheet */}
      <MemberLeaderSheet
        open={Boolean(selectedMember)}
        onClose={() => setSelectedMember(null)}
        member={selectedMember}
        memberDetails={selectedMember ? (memberDetailsByUid[selectedMember.uid] ?? null) : null}
        units={units}
        rosterEntries={unitRoster}
        tasks={tasks.filter((t) => t.unitId === myUnitId)}
        notes={leaderNotes.filter((n) => n.unitId === myUnitId)}
        onAddNote={addLeaderMemberNote}
        onDeleteNote={deleteLeaderMemberNote}
      />

      {/* Assign / Edit Roster Duty Bottom Sheet */}
      <BottomSheet
        open={dutySheetOpen}
        onClose={() => setDutySheetOpen(false)}
        title={editingDuty ? 'Assign or edit duty' : 'Add unit duty'}
        subtitle={`${unitName} · Visible immediately to your team`}
        icon={<CalendarClock className="w-5 h-5" aria-hidden="true" />}
      >
        <form onSubmit={handleSaveDuty} className="space-y-4">
          <div>
            <label htmlFor="uh-duty-role" className="block text-xs font-bold text-[#0A0A0A] mb-1">
              Duty role
            </label>
            <input
              id="uh-duty-role"
              type="text"
              required
              maxLength={120}
              value={dutyRoleDraft}
              onChange={(e) => setDutyRoleDraft(e.target.value)}
              placeholder="e.g. FOH Mixer Lead"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A]"
            />
          </div>

          <div>
            <label htmlFor="uh-duty-member" className="block text-xs font-bold text-[#0A0A0A] mb-1">
              Assigned member ({unitName})
            </label>
            <select
              id="uh-duty-member"
              value={dutyMemberIdDraft}
              onChange={(e) => setDutyMemberIdDraft(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm font-medium text-[#0A0A0A]"
            >
              <option value="">Unassigned (open slot)</option>
              {confirmedUnitMembers.map((m) => (
                <option key={m.uid} value={m.uid}>
                  {m.displayName}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="uh-duty-service" className="block text-xs font-bold text-[#0A0A0A] mb-1">
                Service
              </label>
              <input
                id="uh-duty-service"
                type="text"
                required
                value={dutyServiceDraft}
                onChange={(e) => setDutyServiceDraft(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A]"
              />
            </div>
            <div>
              <label htmlFor="uh-duty-date" className="block text-xs font-bold text-[#0A0A0A] mb-1">
                Date
              </label>
              <input
                id="uh-duty-date"
                type="date"
                required
                value={dutyDateDraft}
                onChange={(e) => setDutyDateDraft(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="uh-duty-setup-time" className="block text-xs font-bold text-[#0A0A0A] mb-1">
                Setup time
              </label>
              <input
                id="uh-duty-setup-time"
                type="time"
                value={dutySetupTimeDraft}
                onChange={(e) => setDutySetupTimeDraft(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A]"
              />
            </div>
            <div>
              <label htmlFor="uh-duty-location" className="block text-xs font-bold text-[#0A0A0A] mb-1">
                Setup location
              </label>
              <input
                id="uh-duty-location"
                type="text"
                value={dutySetupLocationDraft}
                onChange={(e) => setDutySetupLocationDraft(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="uh-duty-notes" className="block text-xs font-bold text-[#0A0A0A] mb-1">
              Notes (optional)
            </label>
            <textarea
              id="uh-duty-notes"
              rows={2}
              maxLength={500}
              value={dutyNotesDraft}
              onChange={(e) => setDutyNotesDraft(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button type="button" variant="outlined" onClick={() => setDutySheetOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={savingDuty}
              loadingLabel="Saving..."
              data-testid="uh-save-duty-btn"
            >
              Save duty
            </Button>
          </div>
        </form>
      </BottomSheet>

      {/* Create / Edit Unit KPI Bottom Sheet */}
      <BottomSheet
        open={kpiSheetOpen}
        onClose={() => setKpiSheetOpen(false)}
        title={editingKpi ? 'Edit unit KPI' : 'Create unit KPI'}
        subtitle={`${unitName} · Visible to unit members`}
        icon={<BarChart3 className="w-5 h-5" aria-hidden="true" />}
      >
        <form onSubmit={handleSaveKpi} className="space-y-4">
          <div>
            <label htmlFor="uh-kpi-title" className="block text-xs font-bold text-[#0A0A0A] mb-1">
              KPI title
            </label>
            <input
              id="uh-kpi-title"
              type="text"
              required
              maxLength={160}
              value={kpiTitleDraft}
              onChange={(e) => setKpiTitleDraft(e.target.value)}
              placeholder="e.g. Pre-service line check on time"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="uh-kpi-current" className="block text-xs font-bold text-[#0A0A0A] mb-1">
                Current value
              </label>
              <input
                id="uh-kpi-current"
                type="text"
                required
                value={kpiCurrentDraft}
                onChange={(e) => setKpiCurrentDraft(e.target.value)}
                placeholder="92%"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A]"
              />
            </div>
            <div>
              <label htmlFor="uh-kpi-target" className="block text-xs font-bold text-[#0A0A0A] mb-1">
                Target
              </label>
              <input
                id="uh-kpi-target"
                type="text"
                required
                value={kpiTargetDraft}
                onChange={(e) => setKpiTargetDraft(e.target.value)}
                placeholder="100%"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="uh-kpi-period" className="block text-xs font-bold text-[#0A0A0A] mb-1">
                Period
              </label>
              <select
                id="uh-kpi-period"
                value={kpiPeriodDraft}
                onChange={(e) => setKpiPeriodDraft(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm font-medium text-[#0A0A0A]"
              >
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
              </select>
            </div>
            <div>
              <label htmlFor="uh-kpi-unit" className="block text-xs font-bold text-[#0A0A0A] mb-1">
                Unit (optional)
              </label>
              <input
                id="uh-kpi-unit"
                type="text"
                maxLength={40}
                value={kpiUnitMeasureDraft}
                onChange={(e) => setKpiUnitMeasureDraft(e.target.value)}
                placeholder="%, hours, checks"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="uh-kpi-desc" className="block text-xs font-bold text-[#0A0A0A] mb-1">
              Short note (optional)
            </label>
            <textarea
              id="uh-kpi-desc"
              rows={2}
              maxLength={500}
              value={kpiDescriptionDraft}
              onChange={(e) => setKpiDescriptionDraft(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button type="button" variant="outlined" onClick={() => setKpiSheetOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={savingKpi}
              loadingLabel="Saving..."
              data-testid="uh-save-kpi-btn"
            >
              Save KPI
            </Button>
          </div>
        </form>
      </BottomSheet>

      {/* Post Unit Announcement Bottom Sheet */}
      <BottomSheet
        open={annSheetOpen}
        onClose={() => setAnnSheetOpen(false)}
        title={`Announce to ${unitName}`}
        subtitle="Shows as a dashboard card and sends a unit notification"
        icon={<Megaphone className="w-5 h-5" aria-hidden="true" />}
      >
        <form onSubmit={handlePostAnnouncement} className="space-y-4">
          <div>
            <label htmlFor="uh-ann-title" className="block text-xs font-bold text-[#0A0A0A] mb-1">
              Headline
            </label>
            <input
              id="uh-ann-title"
              type="text"
              required
              maxLength={140}
              value={annTitleDraft}
              onChange={(e) => setAnnTitleDraft(e.target.value)}
              placeholder="e.g. Saturday soundcheck moved to 5:00 PM"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A]"
            />
          </div>

          <div>
            <label htmlFor="uh-ann-msg" className="block text-xs font-bold text-[#0A0A0A] mb-1">
              Message
            </label>
            <textarea
              id="uh-ann-msg"
              rows={3}
              required
              maxLength={1200}
              value={annMessageDraft}
              onChange={(e) => setAnnMessageDraft(e.target.value)}
              placeholder="Keep it short and clear for your unit..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] resize-none"
            />
          </div>

          <div>
            <label htmlFor="uh-ann-date" className="block text-xs font-bold text-[#0A0A0A] mb-1">
              Event date (optional)
            </label>
            <input
              id="uh-ann-date"
              type="date"
              value={annDateDraft}
              onChange={(e) => setAnnDateDraft(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A]"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button type="button" variant="outlined" onClick={() => setAnnSheetOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={savingAnn}
              loadingLabel="Posting..."
              data-testid="uh-submit-announcement-btn"
            >
              Post to {unitName}
            </Button>
          </div>
        </form>
      </BottomSheet>
    </div>
  );
}
