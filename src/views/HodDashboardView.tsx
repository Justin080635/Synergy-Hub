import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  Edit3,
  Filter,
  Megaphone,
  Minus,
  Plus,
  QrCode,
  TrendingDown,
  TrendingUp,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { AnnouncementsCarousel } from '../components/AnnouncementsCarousel';
import { BirthdaysThisMonthCard } from '../components/BirthdaysThisMonthCard';
import { KpiOversightCard } from '../components/KpiOversightCard';
import { MemberLeaderSheet } from '../components/MemberLeaderSheet';
import { AttendanceHistoryCard } from '../components/operations/AttendanceHistoryCard';
import { HodReportsDashboard } from '../components/operations/HodReportsDashboard';
import { PostServiceReportModal } from '../components/operations/PostServiceReportModal';
import { QrCheckInModal } from '../components/operations/QrCheckInModal';
import { ShoutOutsCarousel } from '../components/shoutouts/ShoutOutsCarousel';
import { TeamTrainingMatrix } from '../components/training/TeamTrainingMatrix';
import {
  ConsoleLiveFeedbackFeed,
  LeaderDutyStatusBoard,
  RecordingPipelineBoard,
} from '../components/duties';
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
  buildWeeklyUnitReports,
  computeFourUnitSummaries,
  isDutyUnassigned,
} from '../domain/oversight';
import {
  CANONICAL_UNIT_SLUGS,
  ROLE_LABELS,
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
import { getUnitTheme } from '../domain/unitThemes';
import { downloadWeeklyReportPdf } from '../domain/weeklyReportPdf';
import type {
  AnnouncementTargetUnit,
  KpiRecord,
  NavTabId,
  RosterEntry,
  UnitSlug,
  UserProfile,
} from '../types/synergy';

interface HodDashboardViewProps {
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

export function HodDashboardView({ onNavigate }: HodDashboardViewProps) {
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
    createAnnouncement,
    deleteAnnouncement,
    addLeaderMemberNote,
    deleteLeaderMemberNote,
    setRosterSection,
    notify,
  } = useAuth();

  const [mountTimeMs] = useState(() => Date.now());
  const [nowMs, setNowMs] = useState(() => previewNowOverrideMs ?? Date.now());

  // Cross-unit filter state
  const [filterUnit, setFilterUnit] = useState<'all' | UnitSlug>('all');
  const [filterService, setFilterService] = useState<string>('all');
  const [filterDate, setFilterDate] = useState<string>('');

  // Member profile & leader notes sheet
  const [selectedMember, setSelectedMember] = useState<UserProfile | null>(null);

  // Feature Batch A Modals (QR Check-In + Post-Service Report)
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);

  // Assign / Edit Duty sheet
  const [dutySheetOpen, setDutySheetOpen] = useState(false);
  const [editingDuty, setEditingDuty] = useState<RosterEntry | null>(null);
  const [dutyUnitDraft, setDutyUnitDraft] = useState<UnitSlug>('console');
  const [dutyRoleDraft, setDutyRoleDraft] = useState('');
  const [dutyServiceDraft, setDutyServiceDraft] = useState('');
  const [dutyDateDraft, setDutyDateDraft] = useState('');
  const [dutyMemberIdDraft, setDutyMemberIdDraft] = useState('');
  const [dutySetupTimeDraft, setDutySetupTimeDraft] = useState('07:30');
  const [dutySetupLocationDraft, setDutySetupLocationDraft] = useState('Main Auditorium');
  const [dutyNotesDraft, setDutyNotesDraft] = useState('');
  const [savingDuty, setSavingDuty] = useState(false);

  // HOD KPI Create / Edit sheet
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

  // Department-wide Announcement composer
  const [annSheetOpen, setAnnSheetOpen] = useState(false);
  const [annTitleDraft, setAnnTitleDraft] = useState('');
  const [annMessageDraft, setAnnMessageDraft] = useState('');
  const [annDateDraft, setAnnDateDraft] = useState('');
  const [annAllUnits, setAnnAllUnits] = useState(true);
  const [annSelectedUnits, setAnnSelectedUnits] = useState<UnitSlug[]>([]);
  const [savingAnn, setSavingAnn] = useState(false);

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

  const fourUnitCards = useMemo(
    () =>
      computeFourUnitSummaries({
        units,
        members: directory,
        rosterEntries,
        tasks,
        unitKpis,
        services,
        now: nowDate,
      }),
    [directory, nowDate, rosterEntries, services, tasks, unitKpis, units],
  );

  const weeklyReports = useMemo(
    () =>
      buildWeeklyUnitReports({
        units,
        members: directory,
        rosterEntries,
        tasks,
        unitKpis,
        services,
        now: nowDate,
      }),
    [directory, nowDate, rosterEntries, services, tasks, unitKpis, units],
  );

  const visibleHodKpis = useMemo(
    () =>
      hodKpis.filter(
        (k) => k.ownerLevel === 'hod' && (showArchivedKpis ? true : !k.isArchived),
      ),
    [hodKpis, showArchivedKpis],
  );

  const uniqueServiceNames = useMemo(() => {
    const names = new Set<string>();
    services.forEach((s) => names.add(s.name));
    rosterEntries.forEach((r) => names.add(r.serviceName));
    return Array.from(names);
  }, [rosterEntries, services]);

  const filteredRoster = useMemo(() => {
    return rosterEntries
      .filter((entry) => {
        if (filterUnit !== 'all' && entry.unitId !== filterUnit) return false;
        if (filterService !== 'all' && entry.serviceName !== filterService) return false;
        if (filterDate && entry.date !== filterDate) return false;
        return true;
      })
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [filterDate, filterService, filterUnit, rosterEntries]);

  const filteredMembers = useMemo(() => {
    return directory
      .filter(
        (m) =>
          m.isActive !== false &&
          Boolean(m.unitId) &&
          isMemberUnitConfirmed(m.role, m.unitConfirmed) &&
          (filterUnit === 'all' || m.unitId === filterUnit),
      )
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  }, [directory, filterUnit]);

  const dutyEligibleMembers = useMemo(
    () =>
      directory
        .filter(
          (m) =>
            m.unitId === dutyUnitDraft &&
            m.isActive !== false &&
            isMemberUnitConfirmed(m.role, m.unitConfirmed),
        )
        .sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [directory, dutyUnitDraft],
  );

  if (!profile) return null;

  const totalUnassignedCount = fourUnitCards.reduce(
    (sum, c) => sum + c.unassignedDutiesCount,
    0,
  );
  const avgDepartmentReadiness = Math.round(
    fourUnitCards.reduce((sum, c) => sum + c.readinessPercent, 0) /
      Math.max(fourUnitCards.length, 1),
  );

  const openDutySheet = (entry?: RosterEntry) => {
    if (entry) {
      setEditingDuty(entry);
      setDutyUnitDraft(entry.unitId);
      setDutyRoleDraft(entry.dutyRole);
      setDutyServiceDraft(entry.serviceName);
      setDutyDateDraft(entry.date);
      setDutyMemberIdDraft(entry.assignedUserId);
      setDutySetupTimeDraft(entry.setupTime || '07:30');
      setDutySetupLocationDraft(entry.setupLocation || 'Main Auditorium');
      setDutyNotesDraft(entry.notes || '');
    } else {
      setEditingDuty(null);
      setDutyUnitDraft(filterUnit === 'all' ? 'console' : filterUnit);
      setDutyRoleDraft('');
      setDutyServiceDraft(nextService?.service.name ?? 'Sunday Service');
      setDutyDateDraft(nextService?.serviceDateIso ?? new Date().toISOString().slice(0, 10));
      setDutyMemberIdDraft('');
      setDutySetupTimeDraft(nextService?.service.setupTime ?? '07:30');
      setDutySetupLocationDraft('Main Auditorium');
      setDutyNotesDraft('');
    }
    setDutySheetOpen(true);
  };

  const handleSaveDuty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dutyRoleDraft.trim() || !dutyDateDraft.trim()) return;
    setSavingDuty(true);
    try {
      const assigned = dutyEligibleMembers.find((m) => m.uid === dutyMemberIdDraft);
      const unitMeta = units.find((u) => u.id === dutyUnitDraft);
      const ok = await saveRosterEntry({
        id: editingDuty?.id,
        date: dutyDateDraft,
        serviceName: dutyServiceDraft || nextService?.service.name || 'Sunday Service',
        unitId: dutyUnitDraft,
        dutyRole: dutyRoleDraft.trim(),
        assignedUserId: assigned?.uid ?? '',
        assignedUserName: assigned?.displayName ?? '',
        packingItems: editingDuty?.packingItems ?? [],
        packingTime: editingDuty?.packingTime ?? '16:00',
        packingVenue: editingDuty?.packingVenue ?? unitMeta?.packingVenueDefault ?? 'Equipment Store',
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

  const handleSaveHodKpi = async (e: React.FormEvent) => {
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
        ownerLevel: 'hod',
        ownerName: profile.displayName,
        unitId: '',
        period: kpiPeriodDraft,
        isArchived: editingKpi?.isArchived ?? false,
      });
      if (ok) setKpiSheetOpen(false);
    } finally {
      setSavingKpi(false);
    }
  };

  const handleToggleTargetUnit = (slug: UnitSlug) => {
    setAnnAllUnits(false);
    setAnnSelectedUnits((prev) =>
      prev.includes(slug) ? prev.filter((u) => u !== slug) : [...prev, slug],
    );
  };

  const handlePostAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitleDraft.trim() || !annMessageDraft.trim()) return;
    const targets: AnnouncementTargetUnit[] =
      annAllUnits || annSelectedUnits.length === 0 ? ['all'] : annSelectedUnits;
    setSavingAnn(true);
    try {
      const ok = await createAnnouncement({
        title: annTitleDraft.trim(),
        message: annMessageDraft.trim(),
        targetUnits: targets,
        eventDate: annDateDraft.trim() || undefined,
      });
      if (ok) {
        setAnnTitleDraft('');
        setAnnMessageDraft('');
        setAnnDateDraft('');
        setAnnAllUnits(true);
        setAnnSelectedUnits([]);
        setAnnSheetOpen(false);
      }
    } finally {
      setSavingAnn(false);
    }
  };

  const handleDownloadWeeklyPdf = () => {
    downloadWeeklyReportPdf({
      unitReports: weeklyReports,
      hodKpis: visibleHodKpis,
      serviceLabel: nextService?.service.name ?? 'Weekly Services',
      generatedByName: profile.displayName,
      generatedAtIso: nowDate.toISOString(),
    });
    notify('success', 'Weekly Technical Team PDF report downloaded.');
  };

  const renderUnitSummaryCard = (card: (typeof fourUnitCards)[number]) => {
    const unitId = card.unit.id;
    const unitName = card.unit.name;
    const theme = getUnitTheme(unitId);
    const isSelected = filterUnit === unitId;
    return (
      <button
        key={unitId}
        type="button"
        data-testid={`hod-unit-card-${unitId}`}
        onClick={() =>
          setFilterUnit((prev) => (prev === unitId ? 'all' : unitId))
        }
        className={`w-full text-left rounded-[16px] p-5 border transition-all duration-200 flex flex-col justify-between gap-4 min-h-[196px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] ${
          theme?.kpiCardAccentClass ?? 'bg-white'
        } ${
          isSelected
            ? 'border-[#0A0A0A] ring-2 ring-[#FFC20E] shadow-[0_8px_24px_rgba(10,10,10,0.08)]'
            : 'border-[#0A0A0A]/[0.08] hover:border-[#0A0A0A]/25 shadow-[0_2px_10px_rgba(10,10,10,0.04)]'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1.5 min-w-0 flex-1">
            <UnitBadge
              unitId={unitId}
              label={theme?.shortName ?? unitName}
              size="sm"
            />
            <p className="text-sm font-extrabold text-[#0A0A0A] leading-snug">
              {unitName}
            </p>
            <p className="text-xs text-[#5C5C5C]">
              {card.confirmedMembersCount}{' '}
              {card.confirmedMembersCount === 1 ? 'member' : 'members'}
            </p>
          </div>
          <div className="shrink-0">
            <ProgressRing
              value={card.readinessPercent}
              size={52}
              strokeWidth={5}
              label={`${unitName} readiness`}
            />
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#5C5C5C] font-medium">KPI progress</span>
            <span className="font-extrabold font-mono tabular-nums text-[#0A0A0A]">
              {card.avgKpiProgressPercent}%
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#0A0A0A]/[0.06]">
            {card.unassignedDutiesCount > 0 ? (
              <Chip
                tone="urgent"
                icon={<AlertTriangle className="w-3 h-3" aria-hidden="true" />}
                className="text-[11px] py-0.5 px-2.5"
              >
                {card.unassignedDutiesCount} unassigned
              </Chip>
            ) : (
              <Chip
                tone="success"
                icon={<CheckCircle2 className="w-3 h-3" aria-hidden="true" />}
                className="text-[11px] py-0.5 px-2.5"
              >
                All covered
              </Chip>
            )}
            <span className="text-[11px] font-bold text-[#0A0A0A]/70">
              {isSelected ? 'Filtered' : 'Filter'}
            </span>
          </div>
        </div>
      </button>
    );
  };

  return (
    <div className="space-y-7 lg:space-y-8" data-testid="hod-dashboard">
      {/* 1. Department Oversight Hero */}
      <motion.section custom={0} initial="hidden" animate="visible" variants={FADE_UP}>
        <HeroDarkCard>
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-6">
            <div className="space-y-2.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Chip tone="yellow">{ROLE_LABELS[profile.role]}</Chip>
                <Chip
                  tone="dark"
                  className="bg-white/10 text-white border border-white/15"
                >
                  4 units · {avgDepartmentReadiness}% avg readiness
                </Chip>
                {totalUnassignedCount > 0 && (
                  <Chip
                    tone="warning"
                    icon={<AlertTriangle className="w-3 h-3" aria-hidden="true" />}
                  >
                    {totalUnassignedCount} open{' '}
                    {totalUnassignedCount === 1 ? 'duty' : 'duties'}
                  </Chip>
                )}
              </div>

              <h2 className="text-2xl sm:text-[32px] font-extrabold tracking-tight text-white leading-tight">
                Technical Team Oversight
              </h2>
              <p className="text-xs sm:text-sm text-white/75">
                {nextService
                  ? `Next service: ${nextService.service.name} (${SHORT_DAY_NAMES[nextService.service.dayOfWeek]} ${formatTime12Hour(nextService.service.startTime)}) · Setup in ${formatCountdown(nextService.setupInProgress ? nextService.msUntilService : nextService.msUntilSetup)}`
                  : 'All four ministry units at a glance.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <Button
                variant="primary"
                size="sm"
                data-testid="hod-qr-checkin-btn"
                onClick={() => setQrModalOpen(true)}
                leftIcon={<QrCode className="w-4 h-4" aria-hidden="true" />}
              >
                QR Check-In
              </Button>
              <Button
                variant="outlined"
                size="sm"
                data-testid="hod-post-service-report-btn"
                onClick={() => setReportModalOpen(true)}
                className="bg-white/10 border-white/25 text-white hover:bg-white/20"
                leftIcon={<ClipboardList className="w-4 h-4" aria-hidden="true" />}
              >
                Post-Service Report
              </Button>
              <Button
                variant="outlined"
                size="sm"
                data-testid="hod-post-announcement-btn"
                onClick={() => setAnnSheetOpen(true)}
                className="bg-white/10 border-white/25 text-white hover:bg-white/20"
                leftIcon={<Megaphone className="w-4 h-4" aria-hidden="true" />}
              >
                Announce
              </Button>
              <Button
                variant="outlined"
                size="sm"
                data-testid="hod-download-pdf-hero-btn"
                onClick={handleDownloadWeeklyPdf}
                className="bg-white/10 border-white/25 text-white hover:bg-white/20"
                leftIcon={<Download className="w-4 h-4" aria-hidden="true" />}
              >
                Download PDF
              </Button>
            </div>
          </div>
        </HeroDarkCard>
      </motion.section>

      {/* 2. Four Unit Cards (Side-by-side on desktop, Carousel on mobile) */}
      <motion.section custom={1} initial="hidden" animate="visible" variants={FADE_UP} data-testid="hod-four-units-section">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-extrabold text-[#0A0A0A]">
                All four units at a glance
              </h3>
              <p className="text-xs text-[#5C5C5C]">
                Tap any unit card to filter duties and checklists below
              </p>
            </div>
            {filterUnit !== 'all' && (
              <Button
                variant="outlined"
                size="sm"
                onClick={() => setFilterUnit('all')}
              >
                Show all units
              </Button>
            )}
          </div>

          {/* Desktop 2-col on laptop, 4-col on wide PC */}
          <div className="hidden lg:grid lg:grid-cols-2 xl:grid-cols-4 gap-5">
            {fourUnitCards.map(renderUnitSummaryCard)}
          </div>

          {/* Mobile smooth carousel */}
          <div className="lg:hidden">
            <Carousel
              ariaLabel="Ministry units overview"
              slideClassName="w-[82%] sm:w-[48%]"
              items={fourUnitCards.map(renderUnitSummaryCard)}
            />
          </div>
        </div>
      </motion.section>

      {/* 3. HOD Department KPIs */}
      <motion.section custom={2} initial="hidden" animate="visible" variants={FADE_UP} data-testid="hod-kpis-section">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-extrabold text-[#0A0A0A]">
                Department KPIs (HOD)
              </h3>
              <p className="text-xs text-[#5C5C5C]">
                Visible to HOD, Admin, and Unit Heads only — never to regular members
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
                data-testid="hod-new-kpi-btn"
                onClick={() => openKpiSheet()}
                leftIcon={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
              >
                New HOD KPI
              </Button>
            </div>
          </div>

          {visibleHodKpis.length === 0 ? (
            <Card padding="none">
              <EmptyState
                illustration="calm"
                title="No department KPIs yet"
                description="Create a department-wide KPI to share clear targets with your Unit Heads."
                action={
                  <Button variant="primary" size="sm" onClick={() => openKpiSheet()}>
                    Create HOD KPI
                  </Button>
                }
              />
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 lg:gap-6">
              {visibleHodKpis.map((kpi) => (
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
            </div>
          )}
        </div>
      </motion.section>

      {/* 4. Cross-Unit Roster & Checklist Oversight */}
      <motion.section custom={3} initial="hidden" animate="visible" variants={FADE_UP} data-testid="hod-cross-unit-section">
        <Card padding="md" className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-extrabold text-[#0A0A0A]">
                Cross-unit roster &amp; checklist view
              </h3>
              <p className="text-xs text-[#5C5C5C]">
                Filter by unit, service, or date across all four departments
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outlined"
                size="sm"
                onClick={() => onNavigate('rosters')}
              >
                Full roster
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

          {/* Filter Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-2xl bg-[#FAFAF7] border border-[#0A0A0A]/[0.06]">
            <div>
              <label
                htmlFor="hod-filter-unit"
                className="flex items-center gap-1 text-[11px] font-bold text-[#5C5C5C] mb-1"
              >
                <Filter className="w-3 h-3" aria-hidden="true" />
                Unit
              </label>
              <select
                id="hod-filter-unit"
                value={filterUnit}
                onChange={(e) => setFilterUnit(e.target.value as 'all' | UnitSlug)}
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#0A0A0A]/15 bg-white text-xs font-semibold text-[#0A0A0A]"
              >
                <option value="all">All units</option>
                {CANONICAL_UNIT_SLUGS.map((slug) => (
                  <option key={slug} value={slug}>
                    {getUnitName(slug, units)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="hod-filter-service"
                className="block text-[11px] font-bold text-[#5C5C5C] mb-1"
              >
                Service
              </label>
              <select
                id="hod-filter-service"
                value={filterService}
                onChange={(e) => setFilterService(e.target.value)}
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#0A0A0A]/15 bg-white text-xs font-semibold text-[#0A0A0A]"
              >
                <option value="all">All services</option>
                {uniqueServiceNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="hod-filter-date"
                className="block text-[11px] font-bold text-[#5C5C5C] mb-1"
              >
                Date
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="hod-filter-date"
                  type="date"
                  value={filterDate}
                  onChange={(e) => setFilterDate(e.target.value)}
                  className="flex-1 min-w-0 min-h-[40px] px-3 py-1.5 rounded-xl border border-[#0A0A0A]/15 bg-white text-xs font-semibold text-[#0A0A0A]"
                />
                {filterDate && (
                  <button
                    type="button"
                    onClick={() => setFilterDate('')}
                    className="text-xs font-bold text-[#5C5C5C] hover:text-[#0A0A0A] px-2"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Filtered Duties (7 cols) */}
            <div className="lg:col-span-7 space-y-2.5">
              <p className="text-xs font-extrabold uppercase tracking-wider text-[#5C5C5C]">
                Duties ({filteredRoster.length})
              </p>

              {filteredRoster.length === 0 ? (
                <p className="text-xs text-[#5C5C5C] rounded-xl bg-[#FAFAF7] p-4">
                  No roster entries match the current filters.
                </p>
              ) : (
                <div className="space-y-2">
                  {filteredRoster.slice(0, 10).map((entry) => {
                    const unassigned = isDutyUnassigned(entry);
                    return (
                      <div
                        key={entry.id}
                        className={`rounded-2xl p-3 border flex flex-wrap items-center justify-between gap-2.5 ${
                          unassigned
                            ? 'bg-[#FFF4CC]/45 border-[#FFC20E]'
                            : 'bg-[#FAFAF7] border-[#0A0A0A]/[0.06]'
                        }`}
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <UnitBadge
                              unitId={entry.unitId}
                              label={getUnitName(entry.unitId, units)}
                              size="sm"
                            />
                            <span className="text-sm font-extrabold text-[#0A0A0A]">
                              {entry.dutyRole}
                            </span>
                          </div>
                          <p className="text-xs text-[#5C5C5C]">
                            {entry.serviceName} ·{' '}
                            <span className="font-mono tabular-nums">{entry.date}</span> ·{' '}
                            {unassigned ? (
                              <strong className="text-[#0A0A0A]">Unassigned</strong>
                            ) : (
                              <span>{entry.assignedUserName}</span>
                            )}
                          </p>
                        </div>

                        <Button
                          variant={unassigned ? 'primary' : 'outlined'}
                          size="sm"
                          onClick={() => openDutySheet(entry)}
                          leftIcon={
                            unassigned ? (
                              <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : (
                              <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                            )
                          }
                        >
                          {unassigned ? 'Assign' : 'Edit'}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Filtered Team Checklists (5 cols) */}
            <div className="lg:col-span-5 space-y-2.5">
              <p className="text-xs font-extrabold uppercase tracking-wider text-[#5C5C5C]">
                Checklist completion ({filteredMembers.length})
              </p>

              <div className="space-y-2 max-h-[420px] overflow-y-auto pr-0.5">
                {filteredMembers.map((member) => {
                  const memberTasks = tasks.filter(
                    (t) => t.assignedUserId === member.uid,
                  );
                  const done = memberTasks.filter((t) => t.done).length;
                  const total = memberTasks.length;
                  const chipTone =
                    total > 0 && done === total
                      ? 'success'
                      : done > 0
                        ? 'accent'
                        : 'neutral';
                  const chipLabel =
                    total > 0 && done === total
                      ? 'Done'
                      : done > 0
                        ? 'In progress'
                        : 'Not started';

                  return (
                    <button
                      key={member.uid}
                      type="button"
                      onClick={() => setSelectedMember(member)}
                      className="w-full px-3 py-2.5 rounded-2xl bg-[#FAFAF7] hover:bg-[#FFF4CC]/60 transition-colors flex items-center justify-between gap-2.5 text-left"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Avatar
                          name={member.displayName}
                          src={member.photoURL}
                          size="sm"
                        />
                        <span className="min-w-0 block">
                          <span className="block text-xs font-bold text-[#0A0A0A] truncate">
                            {member.displayName}
                          </span>
                          <span className="block text-[11px] text-[#5C5C5C] truncate">
                            {getUnitName(member.unitId, units)} ·{' '}
                            {total > 0 ? `${done}/${total} steps` : 'No tasks'}
                          </span>
                        </span>
                      </span>
                      <Chip tone={chipTone} className="text-[10px] py-0.5 px-2">
                        {chipLabel}
                      </Chip>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </Card>
      </motion.section>

      {/* 4a. Live Duty Status, Recording Pipelines & Live QC Feedback Feed */}
      <motion.section custom={3.25} initial="hidden" animate="visible" variants={FADE_UP} className="space-y-6">
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
          <LeaderDutyStatusBoard unitFilter={filterUnit} compact />
          <ConsoleLiveFeedbackFeed
            compact
            onOpenFullFeed={() => {
              setRosterSection('live_feed');
              onNavigate('rosters');
            }}
          />
        </div>
        <RecordingPipelineBoard
          compact
          onOpenFullBoard={() => {
            setRosterSection('pipeline');
            onNavigate('rosters');
          }}
        />
      </motion.section>

      {/* 4b. Aggregated Post-Service Reports, Recurring Issues & Department Attendance */}
      <motion.section custom={3.5} initial="hidden" animate="visible" variants={FADE_UP} className="space-y-6">
        <HodReportsDashboard onNewReport={() => setReportModalOpen(true)} />
        <AttendanceHistoryCard
          scope="all"
          onOpenCheckIn={() => setQrModalOpen(true)}
        />
      </motion.section>

      {/* 4c. Cross-Unit Team Training Matrix & Department Shout-Outs */}
      <motion.section custom={3.75} initial="hidden" animate="visible" variants={FADE_UP} className="space-y-6">
        <TeamTrainingMatrix allowUnitSwitch />
        <ShoutOutsCarousel mode="carousel" />
      </motion.section>

      {/* 5. Department Announcements */}
      <motion.section custom={4} initial="hidden" animate="visible" variants={FADE_UP} data-testid="hod-announcements-section">
        {announcements.length > 0 ? (
          <AnnouncementsCarousel
            announcements={announcements}
            units={units}
            heading="Department announcements"
            subheading="Broadcast to all units or specific teams"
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
              title="No announcements yet"
              description="Share an update across all units or selected teams."
              action={
                <Button variant="primary" size="sm" onClick={() => setAnnSheetOpen(true)}>
                  Post announcement
                </Button>
              }
            />
          </Card>
        )}
      </motion.section>

      {/* 6. Weekly Unit Reports + Download PDF */}
      <motion.section custom={5} initial="hidden" animate="visible" variants={FADE_UP} data-testid="hod-weekly-reports-section">
        <Card padding="md" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-extrabold text-[#0A0A0A]">
                Weekly unit summary
              </h3>
              <p className="text-xs text-[#5C5C5C]">
                Readiness, covered duties, and KPI movement across all four units
              </p>
            </div>
            <Button
              variant="primary"
              size="sm"
              data-testid="hod-download-pdf-btn"
              onClick={handleDownloadWeeklyPdf}
              leftIcon={<Download className="w-4 h-4" aria-hidden="true" />}
            >
              Download PDF
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {weeklyReports.map((report) => (
              <div
                key={report.unitId}
                className="rounded-2xl bg-[#FAFAF7] border border-[#0A0A0A]/[0.07] p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <UnitBadge unitId={report.unitId} label={report.unitName} size="sm" />
                  <span className="text-sm font-extrabold font-mono tabular-nums text-[#0A0A0A]">
                    {report.readinessPercent}% ready
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-white px-3 py-2 border border-[#0A0A0A]/[0.05]">
                    <p className="text-[#5C5C5C]">Duties covered</p>
                    <p className="font-extrabold font-mono text-[#0A0A0A] mt-0.5">
                      {report.assignedDuties} /{' '}
                      {report.assignedDuties + report.unassignedDuties}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white px-3 py-2 border border-[#0A0A0A]/[0.05]">
                    <p className="text-[#5C5C5C]">Checklists done</p>
                    <p className="font-extrabold font-mono text-[#0A0A0A] mt-0.5">
                      {report.completedChecklistTasks} / {report.totalChecklistTasks}
                    </p>
                  </div>
                </div>

                {report.kpiMovements.length > 0 && (
                  <div className="space-y-1.5 pt-1 border-t border-[#0A0A0A]/[0.06]">
                    {report.kpiMovements.map((m) => {
                      const Icon =
                        m.direction === 'up'
                          ? TrendingUp
                          : m.direction === 'down'
                            ? TrendingDown
                            : Minus;
                      return (
                        <div
                          key={m.id}
                          className="flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="text-[#0A0A0A] font-medium truncate">
                            {m.title}
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono font-bold text-[#0A0A0A] shrink-0">
                            {m.currentValue}
                            <Icon className="w-3 h-3 text-[#5C5C5C]" aria-hidden="true" />
                            <span className="text-[11px] text-[#5C5C5C]">
                              ({m.deltaLabel})
                            </span>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        </Card>
      </motion.section>

      {/* Birthdays This Month (Department-wide for HOD & Admin) */}
      <motion.section custom={5.5} initial="hidden" animate="visible" variants={FADE_UP}>
        <BirthdaysThisMonthCard
          members={directory}
          memberDetailsByUid={memberDetailsByUid}
          units={units}
          now={nowDate}
          subheading="Technical Team members celebrating across all four units"
          showUnit
          onSelectMember={setSelectedMember}
          testId="hod-birthdays-card"
        />
      </motion.section>

      {/* Member Leader Sheet */}
      <MemberLeaderSheet
        open={Boolean(selectedMember)}
        onClose={() => setSelectedMember(null)}
        member={selectedMember}
        memberDetails={selectedMember ? (memberDetailsByUid[selectedMember.uid] ?? null) : null}
        units={units}
        rosterEntries={rosterEntries}
        tasks={tasks}
        notes={leaderNotes}
        onAddNote={addLeaderMemberNote}
        onDeleteNote={deleteLeaderMemberNote}
      />

      {/* Assign / Edit Duty Bottom Sheet */}
      <BottomSheet
        open={dutySheetOpen}
        onClose={() => setDutySheetOpen(false)}
        title={editingDuty ? 'Edit or assign duty' : 'Add roster duty'}
        subtitle="Changes notify the assigned member immediately"
        icon={<CalendarClock className="w-5 h-5" aria-hidden="true" />}
      >
        <form onSubmit={handleSaveDuty} className="space-y-4">
          <div>
            <label htmlFor="hod-duty-unit" className="block text-xs font-bold text-[#0A0A0A] mb-1">
              Unit
            </label>
            <select
              id="hod-duty-unit"
              value={dutyUnitDraft}
              onChange={(e) => {
                setDutyUnitDraft(e.target.value as UnitSlug);
                setDutyMemberIdDraft('');
              }}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm font-medium text-[#0A0A0A]"
            >
              {CANONICAL_UNIT_SLUGS.map((slug) => (
                <option key={slug} value={slug}>
                  {getUnitName(slug, units)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="hod-duty-role" className="block text-xs font-bold text-[#0A0A0A] mb-1">
              Duty role
            </label>
            <input
              id="hod-duty-role"
              type="text"
              required
              value={dutyRoleDraft}
              onChange={(e) => setDutyRoleDraft(e.target.value)}
              placeholder="e.g. Generator & Power Lead"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A]"
            />
          </div>

          <div>
            <label htmlFor="hod-duty-member" className="block text-xs font-bold text-[#0A0A0A] mb-1">
              Assigned member
            </label>
            <select
              id="hod-duty-member"
              value={dutyMemberIdDraft}
              onChange={(e) => setDutyMemberIdDraft(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm font-medium text-[#0A0A0A]"
            >
              <option value="">Unassigned (open slot)</option>
              {dutyEligibleMembers.map((m) => (
                <option key={m.uid} value={m.uid}>
                  {m.displayName}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="hod-duty-service" className="block text-xs font-bold text-[#0A0A0A] mb-1">
                Service
              </label>
              <input
                id="hod-duty-service"
                type="text"
                required
                value={dutyServiceDraft}
                onChange={(e) => setDutyServiceDraft(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A]"
              />
            </div>
            <div>
              <label htmlFor="hod-duty-date" className="block text-xs font-bold text-[#0A0A0A] mb-1">
                Date
              </label>
              <input
                id="hod-duty-date"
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
              <label htmlFor="hod-duty-setup" className="block text-xs font-bold text-[#0A0A0A] mb-1">
                Setup time
              </label>
              <input
                id="hod-duty-setup"
                type="time"
                value={dutySetupTimeDraft}
                onChange={(e) => setDutySetupTimeDraft(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A]"
              />
            </div>
            <div>
              <label htmlFor="hod-duty-loc" className="block text-xs font-bold text-[#0A0A0A] mb-1">
                Location
              </label>
              <input
                id="hod-duty-loc"
                type="text"
                value={dutySetupLocationDraft}
                onChange={(e) => setDutySetupLocationDraft(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A]"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button type="button" variant="outlined" onClick={() => setDutySheetOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={savingDuty} loadingLabel="Saving...">
              Save duty
            </Button>
          </div>
        </form>
      </BottomSheet>

      {/* HOD KPI Create / Edit Sheet */}
      <BottomSheet
        open={kpiSheetOpen}
        onClose={() => setKpiSheetOpen(false)}
        title={editingKpi ? 'Edit HOD KPI' : 'Create HOD KPI'}
        subtitle="Department-level target · Visible to leadership only"
        icon={<BarChart3 className="w-5 h-5" aria-hidden="true" />}
      >
        <form onSubmit={handleSaveHodKpi} className="space-y-4">
          <div>
            <label htmlFor="hod-kpi-title" className="block text-xs font-bold text-[#0A0A0A] mb-1">
              KPI title
            </label>
            <input
              id="hod-kpi-title"
              type="text"
              required
              maxLength={160}
              value={kpiTitleDraft}
              onChange={(e) => setKpiTitleDraft(e.target.value)}
              placeholder="e.g. Cross-Unit Service Readiness"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="hod-kpi-current" className="block text-xs font-bold text-[#0A0A0A] mb-1">
                Current value
              </label>
              <input
                id="hod-kpi-current"
                type="text"
                required
                value={kpiCurrentDraft}
                onChange={(e) => setKpiCurrentDraft(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A]"
              />
            </div>
            <div>
              <label htmlFor="hod-kpi-target" className="block text-xs font-bold text-[#0A0A0A] mb-1">
                Target
              </label>
              <input
                id="hod-kpi-target"
                type="text"
                required
                value={kpiTargetDraft}
                onChange={(e) => setKpiTargetDraft(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="hod-kpi-period" className="block text-xs font-bold text-[#0A0A0A] mb-1">
                Period
              </label>
              <select
                id="hod-kpi-period"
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
              <label htmlFor="hod-kpi-unit" className="block text-xs font-bold text-[#0A0A0A] mb-1">
                Unit
              </label>
              <input
                id="hod-kpi-unit"
                type="text"
                value={kpiUnitMeasureDraft}
                onChange={(e) => setKpiUnitMeasureDraft(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="hod-kpi-desc" className="block text-xs font-bold text-[#0A0A0A] mb-1">
              Short note (optional)
            </label>
            <textarea
              id="hod-kpi-desc"
              rows={2}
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
              data-testid="hod-save-kpi-btn"
            >
              Save HOD KPI
            </Button>
          </div>
        </form>
      </BottomSheet>

      {/* Department-Wide Announcement Composer */}
      <BottomSheet
        open={annSheetOpen}
        onClose={() => setAnnSheetOpen(false)}
        title="Post department announcement"
        subtitle="Reach all four units or select specific units"
        icon={<Megaphone className="w-5 h-5" aria-hidden="true" />}
      >
        <form onSubmit={handlePostAnnouncement} className="space-y-4">
          <div>
            <p className="text-xs font-bold text-[#0A0A0A] mb-2">Audience</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setAnnAllUnits(true);
                  setAnnSelectedUnits([]);
                }}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-colors ${
                  annAllUnits
                    ? 'bg-[#FFC20E] text-[#0A0A0A]'
                    : 'bg-[#FAFAF7] text-[#5C5C5C] border border-[#0A0A0A]/15'
                }`}
              >
                All units
              </button>
              {CANONICAL_UNIT_SLUGS.map((slug) => {
                const active = !annAllUnits && annSelectedUnits.includes(slug);
                return (
                  <button
                    key={slug}
                    type="button"
                    onClick={() => handleToggleTargetUnit(slug)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-colors ${
                      active
                        ? 'bg-[#0A0A0A] text-[#FFC20E]'
                        : 'bg-[#FAFAF7] text-[#5C5C5C] border border-[#0A0A0A]/15'
                    }`}
                  >
                    {getUnitName(slug, units)}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="hod-ann-title" className="block text-xs font-bold text-[#0A0A0A] mb-1">
              Headline
            </label>
            <input
              id="hod-ann-title"
              type="text"
              required
              maxLength={140}
              value={annTitleDraft}
              onChange={(e) => setAnnTitleDraft(e.target.value)}
              placeholder="e.g. Monthly Technical Team Prayer & Alignment"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A]"
            />
          </div>

          <div>
            <label htmlFor="hod-ann-msg" className="block text-xs font-bold text-[#0A0A0A] mb-1">
              Message
            </label>
            <textarea
              id="hod-ann-msg"
              rows={3}
              required
              maxLength={1200}
              value={annMessageDraft}
              onChange={(e) => setAnnMessageDraft(e.target.value)}
              placeholder="Keep it warm, clear, and actionable..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] resize-none"
            />
          </div>

          <div>
            <label htmlFor="hod-ann-date" className="block text-xs font-bold text-[#0A0A0A] mb-1">
              Event date (optional)
            </label>
            <input
              id="hod-ann-date"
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
              data-testid="hod-submit-announcement-btn"
            >
              Post announcement
            </Button>
          </div>
        </form>
      </BottomSheet>

      {/* Feature Batch A Modals (Mounted at view root) */}
      <QrCheckInModal
        open={qrModalOpen}
        onClose={() => setQrModalOpen(false)}
        mode="leader"
      />
      <PostServiceReportModal
        open={reportModalOpen}
        onClose={() => setReportModalOpen(false)}
      />
    </div>
  );
}
