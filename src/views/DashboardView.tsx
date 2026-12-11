import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Cake,
  Calendar,
  CalendarClock,
  Check,
  ChevronRight,
  ClipboardList,
  Clock,
  Database,
  FileText,
  Package,
  QrCode,
  Settings,
  UserCheck,
} from 'lucide-react';
import { SyncIcon } from '../components/SyncIcon';
import {
  Avatar,
  Button,
  Card,
  Carousel,
  Chip,
  ConfettiBurst,
  EmptyState,
  HeroDarkCard,
  ProgressBar,
  ProgressRing,
  RosterTimeline,
  UnitBadge,
  UnitEmptyIllustration,
  UnitTaskSpark,
} from '../components/ui';
import { AnnouncementsCarousel } from '../components/AnnouncementsCarousel';
import { KpiOversightCard } from '../components/KpiOversightCard';
import { MemberDutyPanel } from '../components/roster/MemberDutyActionsModal';
import { AttendanceHistoryCard } from '../components/operations/AttendanceHistoryCard';
import { AvailabilityCalendarModal } from '../components/operations/AvailabilityCalendarModal';
import { PostServiceReportModal } from '../components/operations/PostServiceReportModal';
import { QrCheckInModal } from '../components/operations/QrCheckInModal';
import { ShoutOutsCarousel } from '../components/shoutouts/ShoutOutsCarousel';
import { PendingVerificationBanner } from '../components/actions/PendingVerificationBanner';
import {
  ConsoleLiveFeedbackFeed,
  MemberDutyChecklistCard,
  RecordingPipelineBoard,
} from '../components/duties';
import { UnitHeadDashboardView } from './UnitHeadDashboardView';
import { HodDashboardView } from './HodDashboardView';
import { useAuth } from '../context/AuthContext';
import {
  canViewLiveFeedbackFeed,
  canViewPipeline,
  resolveDutyTypeForRosterEntry,
} from '../domain/dutyPipeline';
import {
  buildUpcomingCalendarEvents,
  evaluateTenDayAvailabilityPrompt,
} from '../domain/operationsBatchA';
import { UNCONFIRMED_MEMBER_BANNER_TEXT } from '../domain/onboarding';
import { isBirthdayTodayInLagos } from '../domain/memberDetails';
import {
  ROLE_LABELS,
  canAccessUnitRostersAndKpis,
  getUnitName,
} from '../domain/permissions';
import { getUnitTheme } from '../domain/unitThemes';
import {
  DAY_NAMES,
  SHORT_DAY_NAMES,
  computeDutyTimeLeftMs,
  formatCountdown,
  formatTime12Hour,
  getLagosGreeting,
  getLagosGreetingEmoji,
  getUpcomingServicesSorted,
  isUnderTwoHours,
} from '../domain/schedule';
import type { NavTabId, UnitSlug } from '../types/synergy';

interface DashboardViewProps {
  onNavigate: (tab: NavTabId) => void;
  onOpenSync: () => void;
}

const FADE_UP = {
  hidden: { opacity: 0, y: 12 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.26,
      delay: Math.min(i * 0.055, 0.25),
      ease: [0.16, 1, 0.3, 1] as const,
    },
  }),
};

export function DashboardView({ onNavigate, onOpenSync }: DashboardViewProps) {
  const {
    profile,
    myMemberDetails,
    units,
    services,
    rosterEntries,
    dutyTypes,
    recordingPipelines,
    packingTemplates,
    openPackingSection,
    setRosterSection,
    tasks,
    unitKpis,
    announcements,
    memberAvailability,
    postServiceReports,
    previewNowOverrideMs,
    selectInitialUnit,
    toggleTaskDone,
    seedPhase2SampleData,
  } = useAuth();

  const [mountTimeMs] = useState(() => Date.now());
  const [nowMs, setNowMs] = useState(() => previewNowOverrideMs ?? Date.now());
  const [selectedUnitDraft, setSelectedUnitDraft] = useState<UnitSlug>('console');
  const [savingUnit, setSavingUnit] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [confettiKey, setConfettiKey] = useState(0);
  const [sparkTaskId, setSparkTaskId] = useState<string | null>(null);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [availabilityModalOpen, setAvailabilityModalOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);

  // Live 1-second clock tick for countdown cards and urgency indicators
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (previewNowOverrideMs !== null) {
        const elapsed = Date.now() - mountTimeMs;
        setNowMs(previewNowOverrideMs + elapsed);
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

  const completedTasksCount = tasks.filter((t) => t.done).length;
  const allTasksComplete = tasks.length > 0 && completedTasksCount === tasks.length;
  const taskProgressPercent =
    tasks.length > 0 ? Math.round((completedTasksCount / tasks.length) * 100) : 0;

  // Trigger celebratory confetti when the user ticks the final task to 100%
  const prevCompleteRef = useRef<boolean>(allTasksComplete);
  useEffect(() => {
    if (!prevCompleteRef.current && allTasksComplete) {
      setConfettiKey((k) => k + 1);
    }
    prevCompleteRef.current = allTasksComplete;
  }, [allTasksComplete]);

  if (!profile) return null;

  if (profile.role === 'unit_head') {
    return <UnitHeadDashboardView onNavigate={onNavigate} onOpenSync={onOpenSync} />;
  }

  if (profile.role === 'hod' || profile.role === 'admin') {
    return <HodDashboardView onNavigate={onNavigate} onOpenSync={onOpenSync} />;
  }

  const firstName = profile.displayName.split(/\s+/)[0] || 'Member';
  const greeting = getLagosGreeting(nowDate);
  const greetingEmoji = getLagosGreetingEmoji(nowDate);
  const unitLabel = getUnitName(profile.unitId, units);
  const unitTheme = getUnitTheme(profile.unitId);
  const roleLabel = ROLE_LABELS[profile.role];
  const isAdminOrHod = false;
  const canSeeUnitRosterAndKpis = canAccessUnitRostersAndKpis(
    profile.role,
    profile.unitConfirmed,
  );
  const isBirthdayToday = isBirthdayTodayInLagos(myMemberDetails, nowDate);
  const upcomingCalendarEvents = buildUpcomingCalendarEvents(services, nowDate, 3);
  const tenDayAvailabilityPrompt = evaluateTenDayAvailabilityPrompt({
    userId: profile.uid,
    upcomingEvents: upcomingCalendarEvents,
    availabilityRecords: memberAvailability,
    now: nowDate,
  });
  const isAssignedReporter = postServiceReports.some(
    (r) => r.assignedReporterUserId === profile.uid,
  );

  const handleToggleTask = (taskId: string, currentlyDone: boolean) => {
    if (!currentlyDone && profile.unitId === 'maintenance-electrical') {
      setSparkTaskId(taskId);
      window.setTimeout(() => {
        setSparkTaskId((prev) => (prev === taskId ? null : prev));
      }, 540);
    }
    void toggleTaskDone(taskId);
  };

  // Strictly personal responsibilities & packing items (hidden until unit head confirms spot)
  const myResponsibilities = canSeeUnitRosterAndKpis
    ? rosterEntries.filter((entry) => entry.assignedUserId === profile.uid)
    : [];

  // Strictly active unit-level KPIs for the user's own unit (NEVER HOD-level, archived, or unconfirmed)
  const myUnitKpis = canSeeUnitRosterAndKpis
    ? unitKpis.filter(
        (kpi) =>
          kpi.ownerLevel === 'unit' &&
          kpi.visibility === 'unit' &&
          !kpi.isArchived &&
          Boolean(profile.unitId) &&
          kpi.unitId === profile.unitId,
      )
    : [];

  const handleClaimUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingUnit(true);
    try {
      await selectInitialUnit(selectedUnitDraft);
    } finally {
      setSavingUnit(false);
    }
  };

  const handleSeedPreview = async () => {
    setSeeding(true);
    try {
      await seedPhase2SampleData();
    } finally {
      setSeeding(false);
    }
  };

  // Build Hero Countdown Carousel slides (When to set up + Upcoming services)
  const heroSlides: React.ReactNode[] = [];
  if (nextService) {
    // Card 1: Setup Countdown (most urgent milestone for the next service)
    heroSlides.push(
      <HeroDarkCard
        key="setup-hero"
        urgent={nextService.setupIsMoreUrgent}
        unitId={profile.unitId}
        showUnitTagline
        className="h-full"
      >
        <div className="flex items-center justify-between gap-3">
          <Chip
            tone={nextService.setupInProgress ? 'yellow' : 'dark'}
            icon={<Clock className="w-3.5 h-3.5" aria-hidden="true" />}
            className={
              nextService.setupInProgress
                ? ''
                : 'bg-white/10 text-[#FFC20E] border border-[#FFC20E]/25'
            }
          >
            {nextService.setupInProgress ? 'Setup in progress' : 'When to set up'}
          </Chip>
          <span className="text-xs font-mono tabular-nums text-white/75 whitespace-nowrap shrink-0">
            {SHORT_DAY_NAMES[nextService.service.setupDayOfWeek]} ·{' '}
            {formatTime12Hour(nextService.service.setupTime)}
          </span>
        </div>

        <div className="mt-5">
          <p className="text-xs font-medium text-white/70">
            {nextService.setupInProgress
              ? `For ${nextService.service.name}`
              : `Setup starts in`}
          </p>
          <p className="text-[32px] sm:text-[40px] font-extrabold tracking-tight tabular-nums text-[#FFC20E] leading-[1.08] mt-1">
            {nextService.setupInProgress
              ? 'Setup in progress'
              : formatCountdown(nextService.msUntilSetup)}
          </p>
        </div>

        <p className="text-xs text-white/70 mt-4 leading-relaxed">
          {nextService.setupInProgress
            ? `Setup deadline for ${nextService.service.name} has passed. Wrap up station checks before service begins.`
            : `For ${nextService.service.name} · Africa/Lagos (WAT)`}
        </p>
      </HeroDarkCard>,
    );

    // Cards 2..N: Every upcoming active service in chronological order
    upcomingServices.forEach((info, index) => {
      heroSlides.push(
        <HeroDarkCard
          key={`service-${info.service.id}`}
          unitId={profile.unitId}
          className="h-full"
        >
          <div className="flex items-center justify-between gap-3">
            <Chip
              tone="dark"
              icon={<CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />}
              className="bg-white/10 text-white border border-white/15"
            >
              {index === 0 ? 'Next service' : 'Later this week'}
            </Chip>
            <span className="text-xs font-mono tabular-nums text-white/75 whitespace-nowrap shrink-0">
              {SHORT_DAY_NAMES[info.service.dayOfWeek]} · {formatTime12Hour(info.service.startTime)}
            </span>
          </div>

          <div className="mt-5">
            <p className="text-xs font-medium text-white/70">
              {info.service.name} starts in
            </p>
            <p className="text-[32px] sm:text-[40px] font-extrabold tracking-tight tabular-nums text-[#FFC20E] leading-[1.08] mt-1">
              {formatCountdown(info.msUntilService)}
            </p>
          </div>

          <p className="text-xs text-white/70 mt-4 leading-relaxed">
            Setup: {DAY_NAMES[info.service.setupDayOfWeek]} by{' '}
            {formatTime12Hour(info.service.setupTime)} ·{' '}
            <span className="font-mono tabular-nums">{info.serviceDateIso}</span>
          </p>
        </HeroDarkCard>,
      );
    });
  }

  // Build Duties & What to Pack Carousel slides
  const dutyAndPackingSlides: React.ReactNode[] = [];
  myResponsibilities.forEach((entry) => {
    const timeLeftMs =
      nextService && entry.date === nextService.serviceDateIso
        ? nextService.setupInProgress
          ? nextService.msUntilService
          : nextService.msUntilSetup
        : computeDutyTimeLeftMs(entry.date, entry.setupTime, nowDate);

    const urgent =
      timeLeftMs !== null &&
      (isUnderTwoHours(timeLeftMs) ||
        (nextService?.setupInProgress && entry.date === nextService.serviceDateIso));

    const timeLabel =
      timeLeftMs === null
        ? `Set up ${formatTime12Hour(entry.setupTime)}`
        : timeLeftMs <= 0
          ? 'Due now'
          : nextService?.setupInProgress && entry.date === nextService.serviceDateIso
            ? `Service in ${formatCountdown(timeLeftMs)}`
            : `${formatCountdown(timeLeftMs)} left`;

    // Slide A: Duty & Setup Timeline
    dutyAndPackingSlides.push(
      <Card key={`${entry.id}-duty`} interactive padding="md" className="h-full flex flex-col justify-between gap-4">
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2.5">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#5C5C5C]">
                {entry.serviceName} · <span className="font-mono tabular-nums">{entry.date}</span>
              </p>
              <h4 className="text-lg font-extrabold text-[#0A0A0A] mt-0.5 leading-snug">
                {entry.dutyRole}
              </h4>
            </div>

            <Chip
              tone={urgent ? 'urgent' : 'accent'}
              icon={
                urgent ? (
                  <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                )
              }
              className="font-mono tabular-nums"
            >
              {timeLabel}
            </Chip>
          </div>

          <div className="flex items-center gap-2 text-xs text-[#5C5C5C]">
            <UserCheck className="w-3.5 h-3.5 text-[#0A0A0A] shrink-0" aria-hidden="true" />
            <span>
              Who&apos;s packing:{' '}
              <strong className="text-[#0A0A0A] font-semibold">
                {entry.assignedUserName}
              </strong>
            </span>
          </div>

          <RosterTimeline
            packingTime={entry.packingTime}
            packingVenue={entry.packingVenue}
            setupTime={entry.setupTime}
            setupLocation={entry.setupLocation}
            serviceName={entry.serviceName}
            serviceTime={nextService?.service.startTime}
            setupActive={Boolean(nextService?.setupInProgress)}
          />

          {entry.notes && (
            <p className="text-xs text-[#5C5C5C] bg-[#FAFAF7] rounded-xl px-3.5 py-2.5 leading-relaxed">
              {entry.notes}
            </p>
          )}

          <MemberDutyPanel entry={entry} defaultExpandSop variant="card" />
        </div>

        <div className="pt-1">
          <Button
            variant="tertiary"
            size="sm"
            onClick={() => onNavigate('rosters')}
            rightIcon={<ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />}
            className="-ml-3"
          >
            View my duties
          </Button>
        </div>
      </Card>,
    );

    // Slide B: What to Pack Gear Card (links directly to Packing Lists under Roster -> Pack)
    const unitPackTemplate =
      packingTemplates.find((tpl) => tpl.unitId === entry.unitId) ||
      packingTemplates[0] ||
      null;

    if (entry.packingItems.length > 0 || unitPackTemplate) {
      const displayItems = unitPackTemplate
        ? unitPackTemplate.items.slice(0, 5).map((it) => `${it.quantity > 1 ? `${it.quantity}× ` : ''}${it.name}`)
        : entry.packingItems;
      const totalCount = unitPackTemplate ? unitPackTemplate.items.length : entry.packingItems.length;

      dutyAndPackingSlides.push(
        <Card key={`${entry.id}-packing`} interactive padding="md" className="h-full flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#5C5C5C]">What to pack</p>
                <h4 className="text-lg font-extrabold text-[#0A0A0A] mt-0.5">
                  {unitPackTemplate ? unitPackTemplate.title : `${totalCount} gear items ready`}
                </h4>
              </div>
              <span className="w-10 h-10 rounded-full bg-[#FFF4CC] text-[#0A0A0A] flex items-center justify-center shrink-0">
                <Package className="w-5 h-5" aria-hidden="true" />
              </span>
            </div>

            <dl className="grid grid-cols-2 gap-3 rounded-xl bg-[#FAFAF7] p-3.5">
              <div>
                <dt className="text-[11px] font-semibold text-[#5C5C5C]">When to pack</dt>
                <dd className="text-sm font-extrabold font-mono tabular-nums text-[#0A0A0A] mt-0.5">
                  {formatTime12Hour(entry.packingTime)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-semibold text-[#5C5C5C]">Where to set up</dt>
                <dd className="text-xs font-semibold text-[#0A0A0A] mt-0.5 leading-snug">
                  {entry.setupLocation}
                </dd>
              </div>
              <div className="col-span-2 pt-1 border-t border-[#0A0A0A]/[0.05]">
                <dt className="text-[11px] font-semibold text-[#5C5C5C]">Pickup venue</dt>
                <dd className="text-xs font-semibold text-[#0A0A0A] mt-0.5">
                  {entry.packingVenue}
                </dd>
              </div>
            </dl>

            <ul className="space-y-2">
              {displayItems.map((item, idx) => (
                <li
                  key={`${entry.id}-pack-${idx}`}
                  className="flex items-center gap-3 text-sm text-[#0A0A0A]"
                >
                  <span
                    aria-hidden="true"
                    className="w-6 h-6 rounded-full bg-[#FFF4CC] text-[#0A0A0A] font-mono text-xs font-bold tabular-nums flex items-center justify-center shrink-0"
                  >
                    {idx + 1}
                  </span>
                  <span className="leading-snug">{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="pt-2 border-t border-[#0A0A0A]/[0.06]">
            <Button
              variant="secondary"
              size="sm"
              fullWidth
              onClick={() => {
                openPackingSection({ templateId: unitPackTemplate?.id ?? null });
                onNavigate('rosters');
              }}
              rightIcon={<ChevronRight className="w-4 h-4" aria-hidden="true" />}
            >
              {unitPackTemplate ? `Open packing list (${totalCount})` : 'Open packing lists'}
            </Button>
          </div>
        </Card>,
      );
    }
  });

  // Build Unit KPI Carousel slides (one card per KPI, with sparkline & trend arrow, read-only for members)
  const kpiSlides = myUnitKpis.map((kpi) => (
    <KpiOversightCard key={kpi.id} kpi={kpi} canEdit={false} />
  ));

  return (
    <div className="space-y-7 lg:space-y-8">
      {/* 1. Warm Greeting Header with Time-of-Day Emoji, Unit Badge & Avatar */}
      <motion.section
        custom={0}
        initial="hidden"
        animate="visible"
        variants={FADE_UP}
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div className="flex items-center gap-4 min-w-0">
          <Avatar name={profile.displayName} src={profile.photoURL} size="lg" />

          <div className="min-w-0">
            <h2 className="text-xl sm:text-[28px] font-extrabold tracking-tight text-[#0A0A0A] leading-tight">
              <span aria-hidden="true" className="mr-1.5">
                {greetingEmoji}
              </span>
              {greeting}, {firstName}. Here&apos;s your day.
            </h2>
            <div className="mt-2 flex flex-wrap items-center gap-2.5">
              <UnitBadge unitId={profile.unitId} label={unitLabel} />
              <span className="text-xs font-medium text-[#5C5C5C]">
                {roleLabel} ·{' '}
                <span className="font-mono tabular-nums">{profile.memberCode}</span>
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canSeeUnitRosterAndKpis && (
            <>
              <Button
                variant="primary"
                size="sm"
                data-testid="member-scan-checkin-btn"
                onClick={() => setQrModalOpen(true)}
                leftIcon={<QrCode className="w-4 h-4" aria-hidden="true" />}
              >
                Scan to check in
              </Button>
              <Button
                variant="outlined"
                size="sm"
                data-testid="member-availability-btn"
                onClick={() => setAvailabilityModalOpen(true)}
                leftIcon={<Calendar className="w-4 h-4" aria-hidden="true" />}
              >
                Availability
              </Button>
              {isAssignedReporter && (
                <Button
                  variant="outlined"
                  size="sm"
                  data-testid="member-assigned-report-btn"
                  onClick={() => setReportModalOpen(true)}
                  leftIcon={<ClipboardList className="w-4 h-4" aria-hidden="true" />}
                >
                  Submit report
                </Button>
              )}
            </>
          )}

          {isAdminOrHod && (
            <>
              {rosterEntries.length === 0 && (
                <Button
                  variant="primary"
                  size="sm"
                  loading={seeding}
                  loadingLabel="Loading data..."
                  onClick={handleSeedPreview}
                  leftIcon={<Database className="w-4 h-4" aria-hidden="true" />}
                >
                  Load sample data
                </Button>
              )}
              <Button
                variant="outlined"
                size="sm"
                onClick={() => onNavigate('settings')}
                leftIcon={<Settings className="w-4 h-4" aria-hidden="true" />}
              >
                Edit schedule
              </Button>
            </>
          )}
        </div>
      </motion.section>

      {/* Reporter Verification Check-in for Done Action Items */}
      <PendingVerificationBanner compact />

      {/* Availability Prompt & Birthday Greeting — side-by-side on wide PC when both appear */}
      {((canSeeUnitRosterAndKpis && tenDayAvailabilityPrompt.showPrompt) || isBirthdayToday) && (
        <div
          className={
            canSeeUnitRosterAndKpis && tenDayAvailabilityPrompt.showPrompt && isBirthdayToday
              ? 'grid grid-cols-1 xl:grid-cols-2 gap-5 items-stretch'
              : 'space-y-5'
          }
        >
          {/* 10-Day Availability Prompt Banner before upcoming rosters are made */}
          {canSeeUnitRosterAndKpis && tenDayAvailabilityPrompt.showPrompt && (
            <motion.section
              custom={0.4}
              initial="hidden"
              animate="visible"
              variants={FADE_UP}
              data-testid="ten-day-availability-prompt"
              className="h-full"
            >
              <div className="h-full rounded-[18px] bg-[#FFF4CC] border border-[#FFC20E] px-5 py-4 sm:px-6 sm:py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3.5 min-w-0">
                  <span className="w-9 h-9 rounded-full bg-[#0A0A0A] text-[#FFC20E] flex items-center justify-center shrink-0 mt-0.5">
                    <Calendar className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-[#0A0A0A]">
                      Let your unit know your availability
                    </p>
                    <p className="text-xs text-[#5C5C5C] mt-0.5 leading-relaxed">
                      {tenDayAvailabilityPrompt.unrespondedCount} upcoming{' '}
                      {tenDayAvailabilityPrompt.unrespondedCount === 1 ? 'event needs' : 'events need'}{' '}
                      your status within the next 10 days (starting with{' '}
                      <strong className="text-[#0A0A0A]">{tenDayAvailabilityPrompt.nextEventLabel}</strong>).
                    </p>
                  </div>
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  data-testid="ten-day-prompt-cta"
                  onClick={() => setAvailabilityModalOpen(true)}
                  className="shrink-0"
                >
                  Mark availability
                </Button>
              </div>
            </motion.section>
          )}

          {/* Warm Birthday Greeting Card (on the member's birthday in Africa/Lagos) */}
          {isBirthdayToday && (
            <motion.section
              custom={0.5}
              initial="hidden"
              animate="visible"
              variants={FADE_UP}
              data-testid="member-birthday-banner"
              className="h-full"
            >
              <div className="h-full relative overflow-hidden rounded-[20px] bg-[#0A0A0A] text-white p-5 sm:p-6 border border-[#FFC20E]/40 shadow-[0_12px_32px_rgba(10,10,10,0.14)] flex items-center">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-12 -right-12 w-44 h-44 rounded-full bg-[#FFC20E]/20 blur-2xl"
                />
                <div className="relative flex items-start gap-4">
                  <span className="w-12 h-12 rounded-2xl bg-[#FFC20E] text-[#0A0A0A] flex items-center justify-center shrink-0 shadow-[0_6px_18px_rgba(255,194,14,0.35)]">
                    <Cake className="w-6 h-6" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 space-y-1">
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#FFC20E]">
                      Happy birthday from the Technical Team
                    </p>
                    <h3 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white leading-snug">
                      Happy Birthday, {firstName}!
                    </h3>
                    <p className="text-sm text-white/80 leading-relaxed max-w-2xl">
                      We celebrate you today and thank God for your life, heart, and faithful service in
                      Disciples Christian Network. Wishing you a joyful year ahead.
                    </p>
                  </div>
                </div>
              </div>
            </motion.section>
          )}
        </div>
      )}

      {/* Friendly banner while awaiting Unit Head / Admin confirmation */}
      {!canSeeUnitRosterAndKpis && (
        <motion.section
          custom={1}
          initial="hidden"
          animate="visible"
          variants={FADE_UP}
          data-testid="unconfirmed-member-banner"
        >
          <div className="rounded-[16px] bg-[#FFF4CC] border border-[#FFC20E] px-4 py-3.5 sm:px-5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="w-9 h-9 rounded-full bg-[#FFC20E] text-[#0A0A0A] flex items-center justify-center shrink-0 mt-0.5">
                <Clock className="w-4 h-4" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-extrabold text-[#0A0A0A]">
                  {UNCONFIRMED_MEMBER_BANNER_TEXT}
                </p>
                <p className="text-xs text-[#5C5C5C] mt-0.5 leading-relaxed">
                  While you wait, you can check upcoming service times, browse SOPs &amp;
                  team rules, and ask Sync general questions.
                </p>
              </div>
            </div>
            <Button
              variant="outlined"
              size="sm"
              onClick={() => onNavigate('library')}
              className="shrink-0 bg-white"
            >
              Browse SOPs
            </Button>
          </div>
        </motion.section>
      )}

      {/* One-time unit claim prompt if unassigned (with live unit theme onboarding illustration) */}
      {!profile.unitId && (
        <motion.section custom={1} initial="hidden" animate="visible" variants={FADE_UP}>
          <Card padding="md" className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="flex items-center gap-4 max-w-xl">
              <UnitEmptyIllustration
                unitId={selectedUnitDraft}
                className="w-16 h-16 shrink-0"
              />
              <div>
                <h3 className="text-lg font-extrabold text-[#0A0A0A]">
                  Pick your ministry unit
                </h3>
                <p className="text-sm text-[#5C5C5C] mt-1 leading-relaxed">
                  Choose your unit once so Synergy Hub can show what to pack, your team
                  schedule, and your unit&apos;s KPIs.
                </p>
                {getUnitTheme(selectedUnitDraft) && (
                  <p className="text-xs font-bold text-[#0A0A0A] mt-1.5">
                    {getUnitTheme(selectedUnitDraft)?.heroLine}
                  </p>
                )}
              </div>
            </div>
            <form
              onSubmit={handleClaimUnit}
              className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0"
            >
              <label htmlFor="initial-unit-select" className="sr-only">
                Select ministry unit
              </label>
              <select
                id="initial-unit-select"
                value={selectedUnitDraft}
                onChange={(e) => setSelectedUnitDraft(e.target.value as UnitSlug)}
                className="min-h-[44px] pl-4 pr-9 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm font-medium text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
              >
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
              <Button
                type="submit"
                variant="primary"
                loading={savingUnit}
                loadingLabel="Saving..."
              >
                Join unit
              </Button>
            </form>
          </Card>
        </motion.section>
      )}

      {/* 2. Black Hero Countdown Carousel (Upcoming Services & Setup Times) */}
      <motion.section
        custom={1}
        initial="hidden"
        animate="visible"
        variants={FADE_UP}
        data-tour="dashboard-countdowns"
      >
        {heroSlides.length > 0 ? (
          <Carousel
            ariaLabel="Upcoming services and setup times"
            items={heroSlides}
            slideClassName="w-[88%] sm:w-[76%] md:w-[calc(50%-8px)] lg:w-[calc(50%-10px)]"
            headerLeft={
              <div>
                <h3 className="text-base font-extrabold text-[#0A0A0A]">
                  Upcoming services &amp; setup
                </h3>
                <p className="text-xs text-[#5C5C5C]">
                  Live countdowns in Africa/Lagos time
                </p>
              </div>
            }
          />
        ) : (
          <Card padding="none">
            <EmptyState
              illustration="calm"
              title="No upcoming services scheduled"
              description="An Admin or Head of Department can add weekly services in Service Schedule."
              action={
                isAdminOrHod ? (
                  <Button variant="primary" onClick={() => onNavigate('settings')}>
                    Add a service
                  </Button>
                ) : undefined
              }
            />
          </Card>
        )}
      </motion.section>

      {/* Announcements Carousel (Unit & Department updates for members) */}
      {announcements.length > 0 && (
        <motion.section
          custom={1.5}
          initial="hidden"
          animate="visible"
          variants={FADE_UP}
          data-testid="member-announcements-section"
        >
          <AnnouncementsCarousel
            announcements={announcements}
            units={units}
            heading="Team announcements"
            subheading="Updates from your Unit Head and HOD"
          />
        </motion.section>
      )}

      {/* Main Two-Column Desktop / Single-Column Mobile Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 xl:gap-8 items-start">
        {/* LEFT COLUMN (7 cols): My Duty Checklists, Today's Duties & Packing Carousel, Checklist */}
        <div className="lg:col-span-7 space-y-6 lg:space-y-7" data-tour="dashboard-duties">
          {/* Interactive Duty Type Checklists (Timestamps, QC Listening, Audio Editor, Packing) */}
          {canSeeUnitRosterAndKpis &&
            myResponsibilities
              .filter((entry) => Boolean(resolveDutyTypeForRosterEntry(entry, dutyTypes)))
              .map((entry) => {
                const timeLeftMs =
                  nextService && entry.date === nextService.serviceDateIso
                    ? nextService.setupInProgress
                      ? nextService.msUntilService
                      : nextService.msUntilSetup
                    : computeDutyTimeLeftMs(entry.date, entry.setupTime, nowDate);
                const tLabel =
                  timeLeftMs === null
                    ? `Setup ${formatTime12Hour(entry.setupTime)}`
                    : timeLeftMs <= 0
                      ? 'Due now'
                      : `${formatCountdown(timeLeftMs)} left`;
                return (
                  <motion.section
                    key={`duty-checklist-${entry.id}`}
                    custom={1.75}
                    initial="hidden"
                    animate="visible"
                    variants={FADE_UP}
                  >
                    <MemberDutyChecklistCard
                      entry={entry}
                      timeLeftLabel={tLabel}
                      onOpenPacking={() => {
                        openPackingSection({ unitId: entry.unitId, templateId: null });
                        onNavigate('rosters');
                      }}
                      onOpenPipeline={() => {
                        setRosterSection('pipeline');
                        onNavigate('rosters');
                      }}
                    />
                  </motion.section>
                );
              })}

          {/* Live QC Feedback Feed on Console & QC member dashboards */}
          {canSeeUnitRosterAndKpis && canViewLiveFeedbackFeed(profile) && (
            <motion.section custom={1.85} initial="hidden" animate="visible" variants={FADE_UP}>
              <ConsoleLiveFeedbackFeed
                compact
                onOpenFullFeed={() => {
                  setRosterSection('live_feed');
                  onNavigate('rosters');
                }}
              />
            </motion.section>
          )}

          {/* Recording Pipeline summary for Timestamp Takers, Editors & Reviewers */}
          {canSeeUnitRosterAndKpis &&
            recordingPipelines.some((p) => canViewPipeline(profile, p)) && (
              <motion.section custom={1.9} initial="hidden" animate="visible" variants={FADE_UP}>
                <RecordingPipelineBoard
                  compact
                  onOpenFullBoard={() => {
                    setRosterSection('pipeline');
                    onNavigate('rosters');
                  }}
                />
              </motion.section>
            )}

          {/* 3 & 4. Today's Duties & Packing Carousel */}
          <motion.section custom={2} initial="hidden" animate="visible" variants={FADE_UP}>
            {!canSeeUnitRosterAndKpis ? (
              <Card padding="none">
                <EmptyState
                  illustration="calm"
                  unitId={profile.unitId}
                  title="Unit duties unlock after confirmation"
                  description={`${UNCONFIRMED_MEMBER_BANNER_TEXT} Once confirmed in ${unitLabel}, your packing lists and setup duties will appear here.`}
                  action={
                    <Button variant="outlined" onClick={() => onNavigate('library')}>
                      Read unit SOPs
                    </Button>
                  }
                />
              </Card>
            ) : dutyAndPackingSlides.length === 0 ? (
              <Card padding="none">
                <EmptyState
                  illustration="calm"
                  unitId={profile.unitId}
                  title="Nothing assigned yet. Enjoy the calm."
                  description="You don't have a duty or packing list for the next service yet. Check the full roster anytime."
                  action={
                    <Button variant="outlined" onClick={() => onNavigate('rosters')}>
                      View full roster
                    </Button>
                  }
                />
              </Card>
            ) : (
              <Carousel
                ariaLabel="Today's duties and packing items"
                items={dutyAndPackingSlides}
                slideClassName="w-[90%] sm:w-[84%] lg:w-full"
                headerLeft={
                  <div>
                    <h3 className="text-base font-extrabold text-[#0A0A0A]">
                      Your duties &amp; what to pack
                    </h3>
                    <p className="text-xs text-[#5C5C5C]">
                      Swipe for your gear list and setup details
                    </p>
                  </div>
                }
              />
            )}
          </motion.section>

          {/* 5. My Checklist (Normal Vertical List + Animated Progress Ring + Confetti) */}
          <motion.section custom={3} initial="hidden" animate="visible" variants={FADE_UP}>
            <Card padding="md" className="relative overflow-hidden space-y-5">
              <ConfettiBurst triggerKey={confettiKey} />

              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <h3 className="text-base font-extrabold text-[#0A0A0A]">My checklist</h3>
                  <p className="text-xs text-[#5C5C5C] mt-0.5">
                    Tap each step to mark as done
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right hidden sm:block">
                    <p className="text-sm font-extrabold tabular-nums text-[#0A0A0A]">
                      {completedTasksCount} of {tasks.length}
                    </p>
                    <p className="text-[11px] font-medium text-[#5C5C5C]">completed</p>
                  </div>
                  <ProgressRing
                    value={taskProgressPercent}
                    size={54}
                    strokeWidth={5}
                    label="Checklist progress"
                  />
                </div>
              </div>

              <ProgressBar
                value={taskProgressPercent}
                ariaLabel="Checklist completion progress"
                completeGreen
                unitId={profile.unitId}
              />

              {allTasksComplete && (
                <div
                  role="status"
                  className="rounded-2xl bg-[#DCFCE7] px-4 py-3 flex items-center gap-3 text-sm font-bold text-[#14532D]"
                >
                  <span className="w-7 h-7 rounded-full bg-[#16A34A] text-white flex items-center justify-center shrink-0">
                    <Check className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
                  </span>
                  <span>
                    All done. Thank you for serving well.
                    {unitTheme ? ` ${unitTheme.heroLine}` : ''}
                  </span>
                </div>
              )}

              {tasks.length === 0 ? (
                <EmptyState
                  illustration="checklist"
                  unitId={profile.unitId}
                  title="No tasks on your list"
                  description="When preparation tasks are assigned to you, you'll be able to tick them off right here."
                />
              ) : (
                <div className="space-y-2">
                  {tasks.map((task) => (
                    <button
                      key={task.id}
                      type="button"
                      role="checkbox"
                      aria-checked={task.done}
                      onClick={() => handleToggleTask(task.id, task.done)}
                      className={`w-full min-h-[60px] px-4 py-3.5 rounded-2xl text-left transition-all duration-200 active:scale-[0.985] flex items-start gap-3.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] ${
                        task.done
                          ? 'bg-[#FAFAF7]'
                          : 'bg-[#FAFAF7]/60 hover:bg-[#FFF4CC]/55'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`relative mt-0.5 w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-all duration-200 ${
                          task.done
                            ? 'bg-[#16A34A] text-white'
                            : 'bg-white border-2 border-[#0A0A0A]/25'
                        }`}
                      >
                        <UnitTaskSpark active={sparkTaskId === task.id} />
                        {task.done &&
                          (profile.unitId === 'quality-control' ? (
                            <svg
                              viewBox="0 0 16 16"
                              fill="none"
                              className="w-3.5 h-3.5"
                            >
                              <path
                                d="M3.2 8.4L6.4 11.6L13 5"
                                stroke="currentColor"
                                strokeWidth="2.6"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                className="unit-qc-check-once"
                              />
                            </svg>
                          ) : (
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          ))}
                      </span>
                      <span className="min-w-0 flex-1 block">
                        <span
                          className={`block text-sm font-bold leading-snug ${
                            task.done
                              ? 'line-through text-[#5C5C5C]/70'
                              : 'text-[#0A0A0A]'
                          }`}
                        >
                          {task.title}
                        </span>
                        {task.description && (
                          <span className="block text-xs text-[#5C5C5C] mt-0.5 leading-relaxed">
                            {task.description}
                          </span>
                        )}
                      </span>
                      <span className="flex flex-col items-end gap-1 shrink-0 pt-0.5">
                        <span className="text-xs font-mono font-semibold tabular-nums text-[#5C5C5C] whitespace-nowrap">
                          {task.dueTime}
                        </span>
                        <span
                          className={`text-[11px] font-bold ${
                            task.done ? 'text-[#16A34A]' : 'text-[#0A0A0A]/60'
                          }`}
                        >
                          {task.done ? 'Done' : 'Mark as done'}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </Card>
          </motion.section>
        </div>

        {/* RIGHT COLUMN (5 cols): Unit KPIs Carousel + Quick Links */}
        <div className="lg:col-span-5 space-y-6 lg:space-y-7">
          {/* 6. My Unit KPIs Carousel (STRICT: Unit-level ONLY, never HOD-level or unconfirmed) */}
          <motion.section custom={4} initial="hidden" animate="visible" variants={FADE_UP}>
            {!canSeeUnitRosterAndKpis ? (
              <Card padding="none">
                <EmptyState
                  illustration="calm"
                  unitId={profile.unitId}
                  title="Unit KPIs unlock after confirmation"
                  description={`${UNCONFIRMED_MEMBER_BANNER_TEXT} Your ${unitLabel} goals will appear here once your unit spot is confirmed.`}
                />
              </Card>
            ) : kpiSlides.length === 0 ? (
              <Card padding="none">
                <EmptyState
                  illustration="calm"
                  unitId={profile.unitId}
                  title="No unit KPIs yet"
                  description={`Targets for ${unitLabel} will appear here once shared by your Unit Head or HOD.`}
                />
              </Card>
            ) : (
              <Carousel
                ariaLabel="My unit KPIs"
                items={kpiSlides}
                slideClassName="w-[88%] sm:w-[82%] lg:w-full"
                headerLeft={
                  <div>
                    <h3 className="text-base font-extrabold text-[#0A0A0A]">
                      My unit KPIs
                    </h3>
                    <p className="text-xs text-[#5C5C5C]">
                      Unit-level goals for {unitLabel}
                    </p>
                  </div>
                }
              />
            )}
          </motion.section>

          {/* 7. Quick Links */}
          <motion.section custom={5} initial="hidden" animate="visible" variants={FADE_UP}>
            <Card padding="md" className="space-y-4">
              <div>
                <h3 className="text-base font-extrabold text-[#0A0A0A]">Quick links</h3>
                <p className="text-xs text-[#5C5C5C] mt-0.5">
                  Jump straight to guides, schedules, and Sync
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('library')}
                  className="min-h-[96px] p-4 rounded-2xl bg-[#FAFAF7] hover:bg-[#FFF4CC]/70 transition-all duration-200 md:hover:-translate-y-0.5 active:scale-[0.97] text-left flex flex-col justify-between focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A]"
                >
                  <span className="w-9 h-9 rounded-full bg-white text-[#0A0A0A] flex items-center justify-center shadow-xs">
                    <BookOpen className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <span className="block">
                    <span className="block text-sm font-extrabold text-[#0A0A0A]">SOPs</span>
                    <span className="block text-xs text-[#5C5C5C]">Unit guides</span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('rosters')}
                  className="min-h-[96px] p-4 rounded-2xl bg-[#FAFAF7] hover:bg-[#FFF4CC]/70 transition-all duration-200 md:hover:-translate-y-0.5 active:scale-[0.97] text-left flex flex-col justify-between focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A]"
                >
                  <span className="w-9 h-9 rounded-full bg-white text-[#0A0A0A] flex items-center justify-center shadow-xs">
                    <CalendarClock className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <span className="block">
                    <span className="block text-sm font-extrabold text-[#0A0A0A]">Roster</span>
                    <span className="block text-xs text-[#5C5C5C]">Who&apos;s serving</span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('library')}
                  className="min-h-[96px] p-4 rounded-2xl bg-[#FAFAF7] hover:bg-[#FFF4CC]/70 transition-all duration-200 md:hover:-translate-y-0.5 active:scale-[0.97] text-left flex flex-col justify-between focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A]"
                >
                  <span className="w-9 h-9 rounded-full bg-white text-[#0A0A0A] flex items-center justify-center shadow-xs">
                    <FileText className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <span className="block">
                    <span className="block text-sm font-extrabold text-[#0A0A0A]">Rules</span>
                    <span className="block text-xs text-[#5C5C5C]">Code of conduct</span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onOpenSync}
                  className="min-h-[96px] p-4 rounded-2xl bg-[#FFC20E] text-[#0A0A0A] hover:bg-[#E8AE00] transition-all duration-200 md:hover:-translate-y-0.5 active:scale-[0.97] text-left flex flex-col justify-between shadow-[0_4px_14px_rgba(255,194,14,0.28)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A]"
                >
                  <SyncIcon
                    unitId={profile.unitId}
                    role={profile.role}
                    size="sm"
                    className="ring-2 ring-[#0A0A0A]/15"
                  />
                  <span className="block">
                    <span className="block text-sm font-extrabold text-[#0A0A0A]">Ask Sync</span>
                    <span className="block text-xs font-medium text-[#0A0A0A]/80">
                      Quick answers
                    </span>
                  </span>
                </button>
              </div>
            </Card>
          </motion.section>
          {/* 8. Personal Attendance History (Own records ONLY) */}
          {canSeeUnitRosterAndKpis && (
            <motion.section custom={6} initial="hidden" animate="visible" variants={FADE_UP}>
              <AttendanceHistoryCard
                scope="self"
                onOpenCheckIn={() => setQrModalOpen(true)}
              />
            </motion.section>
          )}
        </div>
      </div>

      {/* Team Shout-Outs Carousel */}
      {canSeeUnitRosterAndKpis && (
        <motion.section custom={6.5} initial="hidden" animate="visible" variants={FADE_UP}>
          <ShoutOutsCarousel mode="carousel" />
        </motion.section>
      )}

      {/* Feature Batch A Modals (Mounted at view root) */}
      <QrCheckInModal
        open={qrModalOpen}
        onClose={() => setQrModalOpen(false)}
        mode="member"
      />
      <AvailabilityCalendarModal
        open={availabilityModalOpen}
        onClose={() => setAvailabilityModalOpen(false)}
      />
      {isAssignedReporter && profile.unitId && (
        <PostServiceReportModal
          open={reportModalOpen}
          onClose={() => setReportModalOpen(false)}
          defaultUnitId={profile.unitId as UnitSlug}
        />
      )}
    </div>
  );
}
