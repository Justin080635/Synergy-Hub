import {
  CANONICAL_UNIT_SLUGS,
  canReadAnnouncement,
  getUnitName,
  isMemberUnitConfirmed,
} from './permissions.ts';
import {
  computeDutyTimeLeftMs,
  formatTime12Hour,
  getNextUpcomingService,
  parseNumericProgress,
} from './schedule.ts';
import type {
  AnnouncementRecord,
  AppNotification,
  FourUnitOversightCard,
  KpiHistoryEntry,
  KpiRecord,
  MemberChecklistStatus,
  MemberReadinessItem,
  MinistryUnit,
  NotificationCategory,
  RosterEntry,
  ServiceSchedule,
  TaskItem,
  UnitReadinessSummary,
  UnitSlug,
  UserProfile,
  WeeklyUnitKpiMovement,
  WeeklyUnitReport,
} from '../types/synergy';

export interface KpiTrendSummary {
  percent: number;
  direction: 'up' | 'down' | 'flat';
  deltaLabel: string;
  points: number[];
}

export function extractNumericValue(raw: string): number | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/,/g, '');
  const match = cleaned.match(/-?\d+(\.\d+)?/);
  if (!match) return null;
  const parsed = Number.parseFloat(match[0]);
  return Number.isFinite(parsed) ? parsed : null;
}

export function formatKpiPeriodLabel(period: string): string {
  const normalized = period.trim().toLowerCase();
  if (normalized === 'weekly') return 'Weekly';
  if (normalized === 'monthly') return 'Monthly';
  if (normalized === 'quarterly') return 'Quarterly';
  return period.trim() || 'Quarterly';
}

export function appendKpiHistory(
  existing: readonly KpiHistoryEntry[] | undefined,
  nextValue: string,
  dateIso: string,
): KpiHistoryEntry[] {
  const cleanValue = nextValue.trim().slice(0, 80);
  const cleanDate = dateIso.trim().slice(0, 10);
  const base = Array.isArray(existing)
    ? existing
        .filter((item) => item && typeof item.value === 'string' && typeof item.date === 'string')
        .map((item) => ({
          value: item.value.trim().slice(0, 80),
          date: item.date.trim().slice(0, 10),
        }))
    : [];

  if (base.length > 0 && base[base.length - 1].date === cleanDate) {
    const updated = [...base.slice(0, -1), { value: cleanValue, date: cleanDate }];
    return updated.slice(-24);
  }
  return [...base, { value: cleanValue, date: cleanDate }].slice(-24);
}

export function computeKpiTrend(kpi: KpiRecord): KpiTrendSummary {
  const percent = parseNumericProgress(kpi.currentValue, kpi.target);
  const currentNum = extractNumericValue(kpi.currentValue);
  const historyPoints: number[] = [];

  if (Array.isArray(kpi.history)) {
    for (const entry of kpi.history) {
      const n = extractNumericValue(entry.value);
      if (n !== null) historyPoints.push(n);
    }
  }

  if (currentNum !== null) {
    if (
      historyPoints.length === 0 ||
      historyPoints[historyPoints.length - 1] !== currentNum
    ) {
      historyPoints.push(currentNum);
    }
  }

  if (historyPoints.length < 2) {
    const single = currentNum ?? 0;
    return {
      percent,
      direction: 'flat',
      deltaLabel: 'Steady',
      points: [single, single],
    };
  }

  const prev = historyPoints[historyPoints.length - 2];
  const latest = historyPoints[historyPoints.length - 1];
  const diff = Number((latest - prev).toFixed(1));
  const unitSuffix = kpi.unitOfMeasure?.trim() === '%' ? '%' : '';

  if (Math.abs(diff) < 0.05) {
    return {
      percent,
      direction: 'flat',
      deltaLabel: 'No change',
      points: historyPoints.slice(-8),
    };
  }

  if (diff > 0) {
    return {
      percent,
      direction: 'up',
      deltaLabel: `+${diff}${unitSuffix}`,
      points: historyPoints.slice(-8),
    };
  }

  return {
    percent,
    direction: 'down',
    deltaLabel: `${diff}${unitSuffix}`,
    points: historyPoints.slice(-8),
  };
}

export function isDutyUnassigned(entry: RosterEntry): boolean {
  const id = (entry.assignedUserId ?? '').trim();
  const name = (entry.assignedUserName ?? '').trim().toLowerCase();
  return !id || name === '' || name === 'unassigned' || name === 'open slot';
}

export function formatServiceShortLabel(serviceName: string): string {
  const trimmed = serviceName.trim();
  if (!trimmed) return 'the next service';
  if (/the experience/i.test(trimmed)) return 'Sunday';
  if (/worship experience/i.test(trimmed)) return 'Tuesday';
  return trimmed;
}

export function buildCoverageSummaryCopy(
  assignedCount: number,
  unassignedCount: number,
  serviceName: string,
): string {
  const serviceLabel = formatServiceShortLabel(serviceName);
  const total = assignedCount + unassignedCount;
  if (total === 0) {
    return `No duties scheduled yet for ${serviceLabel}.`;
  }
  if (unassignedCount === 0) {
    return `All ${total} ${total === 1 ? 'duty' : 'duties'} covered for ${serviceLabel}. Great work, team.`;
  }
  return `${unassignedCount} ${unassignedCount === 1 ? 'duty' : 'duties'} unassigned for ${serviceLabel}`;
}

export function computeUnitReadiness(params: {
  unitId: UnitSlug;
  members: readonly UserProfile[];
  rosterEntries: readonly RosterEntry[];
  tasks: readonly TaskItem[];
  services: readonly ServiceSchedule[];
  now?: Date;
}): UnitReadinessSummary {
  const { unitId, members, rosterEntries, tasks, services, now = new Date() } = params;
  const nextUpcoming = getNextUpcomingService(services, now);
  const serviceName = nextUpcoming?.service.name ?? 'The Experience';
  const serviceDateIso = nextUpcoming?.serviceDateIso ?? '';

  const unitRosterAll = rosterEntries.filter((entry) => entry.unitId === unitId);
  const nextServiceEntries = serviceDateIso
    ? unitRosterAll.filter((entry) => entry.date === serviceDateIso)
    : unitRosterAll;
  const activeEntries = nextServiceEntries.length > 0 ? nextServiceEntries : unitRosterAll;

  const unassignedEntries = activeEntries.filter(isDutyUnassigned);
  const assignedDuties = activeEntries.length - unassignedEntries.length;
  const unassignedDuties = unassignedEntries.length;

  const unitMembers = members
    .filter(
      (m) =>
        m.unitId === unitId &&
        m.isActive !== false &&
        isMemberUnitConfirmed(m.role, m.unitConfirmed),
    )
    .sort((a, b) => a.displayName.localeCompare(b.displayName));

  const unitTasks = tasks.filter((t) => t.unitId === unitId);

  const memberItems: MemberReadinessItem[] = unitMembers.map((member) => {
    const memberTasks = unitTasks.filter((t) => t.assignedUserId === member.uid);
    const completedTasks = memberTasks.filter((t) => t.done).length;
    const totalTasks = memberTasks.length;
    const assignedDutiesCount = activeEntries.filter(
      (entry) => entry.assignedUserId === member.uid,
    ).length;

    let status: MemberChecklistStatus = 'not_started';
    if (totalTasks > 0 && completedTasks === totalTasks) {
      status = 'done';
    } else if (completedTasks > 0) {
      status = 'in_progress';
    } else {
      status = 'not_started';
    }

    const recentCompletionPercent =
      totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

    return {
      member,
      status,
      completedTasks,
      totalTasks,
      assignedDutiesCount,
      recentCompletionPercent,
    };
  });

  const completedMembersCount = memberItems.filter((m) => m.status === 'done').length;
  const inProgressMembersCount = memberItems.filter((m) => m.status === 'in_progress').length;
  const notStartedMembersCount = memberItems.filter((m) => m.status === 'not_started').length;

  // Readiness blends duty assignment coverage (50%) + checklist completion across tasks (50%)
  const dutyCoverageRatio =
    activeEntries.length > 0 ? assignedDuties / activeEntries.length : 1;
  const totalUnitTaskCount = unitTasks.length;
  const doneUnitTaskCount = unitTasks.filter((t) => t.done).length;
  const taskRatio =
    totalUnitTaskCount > 0
      ? doneUnitTaskCount / totalUnitTaskCount
      : memberItems.length > 0
        ? completedMembersCount / memberItems.length
        : 0;

  const readinessPercent =
    activeEntries.length === 0 && totalUnitTaskCount === 0
      ? 0
      : Math.round((dutyCoverageRatio * 0.5 + taskRatio * 0.5) * 100);

  return {
    unitId,
    serviceName,
    serviceDateIso,
    totalDuties: activeEntries.length,
    assignedDuties,
    unassignedDuties,
    unassignedEntries,
    coverageMessage: buildCoverageSummaryCopy(assignedDuties, unassignedDuties, serviceName),
    completedMembersCount,
    inProgressMembersCount,
    notStartedMembersCount,
    totalMembersCount: memberItems.length,
    readinessPercent: Math.max(0, Math.min(100, readinessPercent)),
    members: memberItems,
  };
}

export function computeFourUnitSummaries(params: {
  units: readonly MinistryUnit[];
  members: readonly UserProfile[];
  rosterEntries: readonly RosterEntry[];
  tasks: readonly TaskItem[];
  unitKpis: readonly KpiRecord[];
  services: readonly ServiceSchedule[];
  now?: Date;
}): FourUnitOversightCard[] {
  const { units, members, rosterEntries, tasks, unitKpis, services, now = new Date() } = params;

  return CANONICAL_UNIT_SLUGS.map((slug) => {
    const unit =
      units.find((u) => u.id === slug) ??
      ({
        id: slug,
        slug,
        name: getUnitName(slug),
        description: '',
        leadUserId: '',
        leadName: 'Unassigned',
        standardSetupMinutesBefore: 90,
        packingVenueDefault: '',
      } as MinistryUnit);

    const readiness = computeUnitReadiness({
      unitId: slug,
      members,
      rosterEntries,
      tasks,
      services,
      now,
    });

    const activeKpis = unitKpis.filter(
      (k) => k.ownerLevel === 'unit' && k.unitId === slug && !k.isArchived,
    );
    const avgKpiProgressPercent =
      activeKpis.length > 0
        ? Math.round(
            activeKpis.reduce(
              (acc, k) => acc + parseNumericProgress(k.currentValue, k.target),
              0,
            ) / activeKpis.length,
          )
        : 0;

    const pendingMembersCount = members.filter(
      (m) =>
        m.unitId === slug &&
        m.role === 'member' &&
        m.isActive !== false &&
        !isMemberUnitConfirmed(m.role, m.unitConfirmed),
    ).length;

    return {
      unit,
      confirmedMembersCount: readiness.totalMembersCount,
      pendingMembersCount,
      readinessPercent: readiness.readinessPercent,
      avgKpiProgressPercent,
      activeKpiCount: activeKpis.length,
      assignedDutiesCount: readiness.assignedDuties,
      unassignedDutiesCount: readiness.unassignedDuties,
      completedChecklistMembers: readiness.completedMembersCount,
      totalChecklistMembers: readiness.totalMembersCount,
    };
  });
}

export function buildWeeklyUnitReports(params: {
  units: readonly MinistryUnit[];
  members: readonly UserProfile[];
  rosterEntries: readonly RosterEntry[];
  tasks: readonly TaskItem[];
  unitKpis: readonly KpiRecord[];
  services: readonly ServiceSchedule[];
  now?: Date;
}): WeeklyUnitReport[] {
  const { units, members, rosterEntries, tasks, unitKpis, services, now = new Date() } = params;

  return CANONICAL_UNIT_SLUGS.map((slug) => {
    const unit = units.find((u) => u.id === slug);
    const readiness = computeUnitReadiness({
      unitId: slug,
      members,
      rosterEntries,
      tasks,
      services,
      now,
    });

    const unitTasks = tasks.filter((t) => t.unitId === slug);
    const completedChecklistTasks = unitTasks.filter((t) => t.done).length;

    const activeKpis = unitKpis.filter(
      (k) => k.ownerLevel === 'unit' && k.unitId === slug && !k.isArchived,
    );
    const kpiMovements: WeeklyUnitKpiMovement[] = activeKpis.map((kpi) => {
      const trend = computeKpiTrend(kpi);
      return {
        id: kpi.id,
        title: kpi.title,
        currentValue: kpi.currentValue,
        target: kpi.target,
        percent: trend.percent,
        direction: trend.direction,
        deltaLabel: trend.deltaLabel,
      };
    });

    const avgKpiProgressPercent =
      kpiMovements.length > 0
        ? Math.round(
            kpiMovements.reduce((sum, item) => sum + item.percent, 0) / kpiMovements.length,
          )
        : 0;

    return {
      unitId: slug,
      unitName: unit?.name ?? getUnitName(slug),
      leadName: unit?.leadName || 'Unassigned',
      readinessPercent: readiness.readinessPercent,
      assignedDuties: readiness.assignedDuties,
      unassignedDuties: readiness.unassignedDuties,
      completedChecklistTasks,
      totalChecklistTasks: unitTasks.length,
      avgKpiProgressPercent,
      kpiMovements,
    };
  });
}

export function computeSetupReminderNotifications(params: {
  profile: UserProfile;
  rosterEntries: readonly RosterEntry[];
  now?: Date;
}): AppNotification[] {
  const { profile, rosterEntries, now = new Date() } = params;
  if (!isMemberUnitConfirmed(profile.role, profile.unitConfirmed)) {
    return [];
  }

  const reminders: AppNotification[] = [];
  const myEntries = rosterEntries.filter((entry) => entry.assignedUserId === profile.uid);

  for (const entry of myEntries) {
    const msLeft = computeDutyTimeLeftMs(entry.date, entry.setupTime, now);
    if (msLeft === null || msLeft <= 0) continue;

    const hoursLeft = msLeft / (60 * 60 * 1000);
    if (hoursLeft <= 2) {
      reminders.push({
        id: `reminder-2h-${entry.id}`,
        category: 'duty_reminder',
        title: `Setup starts in under 2 hours · ${entry.serviceName}`,
        body: `${entry.dutyRole} at ${entry.setupLocation} (setup by ${formatTime12Hour(entry.setupTime)}).`,
        audience: 'user',
        recipientUserId: profile.uid,
        targetUnitId: entry.unitId,
        linkTab: 'rosters',
        isComputed: true,
        createdBy: 'system',
        createdAt: now.toISOString(),
      });
    } else if (hoursLeft <= 24) {
      reminders.push({
        id: `reminder-24h-${entry.id}`,
        category: 'duty_reminder',
        title: `Setup reminder (24h) · ${entry.serviceName}`,
        body: `You are scheduled as ${entry.dutyRole}. Pack at ${formatTime12Hour(entry.packingTime)} and set up by ${formatTime12Hour(entry.setupTime)}.`,
        audience: 'user',
        recipientUserId: profile.uid,
        targetUnitId: entry.unitId,
        linkTab: 'rosters',
        isComputed: true,
        createdBy: 'system',
        createdAt: now.toISOString(),
      });
    }
  }

  return reminders;
}

export function isNotificationVisibleToProfile(
  notification: AppNotification,
  profile: UserProfile,
): boolean {
  if (notification.audience === 'user') {
    return notification.recipientUserId === profile.uid;
  }
  if (notification.audience === 'leadership') {
    return profile.role === 'admin' || profile.role === 'hod' || profile.role === 'unit_head';
  }
  if (notification.audience === 'all') {
    return true;
  }
  if (notification.audience === 'unit') {
    if (profile.role === 'admin' || profile.role === 'hod') return true;
    return Boolean(profile.unitId) && notification.targetUnitId === profile.unitId;
  }
  return false;
}

export function filterVisibleNotifications(params: {
  notifications: readonly AppNotification[];
  computedReminders: readonly AppNotification[];
  profile: UserProfile;
  mutedCategories?: readonly NotificationCategory[];
}): AppNotification[] {
  const { notifications, computedReminders, profile, mutedCategories = [] } = params;
  const mutedSet = new Set<NotificationCategory>(mutedCategories);

  const combined = [...computedReminders, ...notifications];
  const seen = new Set<string>();
  const filtered: AppNotification[] = [];

  for (const item of combined) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    if (mutedSet.has(item.category)) continue;
    if (!isNotificationVisibleToProfile(item, profile)) continue;
    filtered.push(item);
  }

  filtered.sort((a, b) => {
    const aMs = typeof a.createdAt === 'string' ? Date.parse(a.createdAt) : 0;
    const bMs = typeof b.createdAt === 'string' ? Date.parse(b.createdAt) : 0;
    return (Number.isFinite(bMs) ? bMs : 0) - (Number.isFinite(aMs) ? aMs : 0);
  });

  return filtered;
}

export function filterVisibleAnnouncements(
  announcements: readonly AnnouncementRecord[],
  profile: UserProfile,
): AnnouncementRecord[] {
  return announcements.filter((ann) =>
    canReadAnnouncement(
      profile.role,
      profile.unitId,
      ann.targetUnits,
      profile.unitConfirmed !== false,
    ),
  );
}
