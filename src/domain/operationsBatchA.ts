import {
  addDaysToIsoDate,
} from './rosterRoles.ts';
import {
  DEFAULT_SERVICES,
  computeNextOccurrence,
  formatIsoDateFromUtcMs,
  getLagosWallClock,
  isRehearsalSchedule,
  lagosWallClockToUtcMs,
  parseTimeHHMM,
} from './schedule.ts';
import {
  CANONICAL_UNIT_SLUGS,
  getUnitName,
  isMemberUnitConfirmed,
} from './permissions.ts';
import type {
  AppNotification,
  AttendancePunctuality,
  AttendanceRecord,
  AvailabilityStatus,
  CheckInSession,
  KpiRecord,
  MemberAvailabilityRecord,
  MinistryUnit,
  PostServiceIssue,
  PostServiceReport,
  ReportIssueType,
  RosterEntry,
  RosterEventType,
  ServiceSchedule,
  UnitSlug,
  UpcomingCalendarEvent,
  UserProfile,
} from '../types/synergy';

export const QR_ROTATION_WINDOW_SECONDS = 30;

export const REPORT_ISSUE_TYPE_LABELS: Record<ReportIssueType, string> = {
  audio: 'Audio / Console',
  power_electrical: 'Power / Electrical',
  broadcast_stream: 'Livestream / Broadcast',
  equipment_fault: 'Equipment Fault',
  stage_cabling: 'Stage / Cabling',
  staffing_readiness: 'Staffing / Readiness',
  other: 'Other',
};

export const AVAILABILITY_STATUS_LABELS: Record<AvailabilityStatus, string> = {
  available: 'Available',
  tentative: 'Tentative',
  unavailable: 'Unavailable',
};

// ---------------------------------------------------------------------------
// 1. QR CHECK-IN LOGIC
// ---------------------------------------------------------------------------

/**
 * Extracts a member code (DCN-...) from either a full /verify/:code URL,
 * a relative /verify/:code path, or a raw DCN-... member code string.
 */
export function parseMemberQrPayload(raw: string): string | null {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return null;

  const verifyMatch = /\/verify\/(DCN-[A-Z0-9\-]+)/i.exec(trimmed);
  if (verifyMatch) {
    return verifyMatch[1].toUpperCase();
  }

  const directMatch = /\b(DCN-[A-Z0-9\-]{3,20})\b/i.exec(trimmed);
  if (directMatch) {
    return directMatch[1].toUpperCase();
  }

  return null;
}

/**
 * Deterministic lightweight hash (FNV-1a 32-bit) for rotating QR tokens.
 */
export function hashTokenString(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36).toUpperCase().padStart(7, '0');
}

export function computeRotatingQrSlot(
  nowMs: number = Date.now(),
  windowSeconds: number = QR_ROTATION_WINDOW_SECONDS,
): { slot: number; secondsRemaining: number } {
  const windowMs = windowSeconds * 1000;
  const slot = Math.floor(nowMs / windowMs);
  const elapsedInWindow = nowMs - slot * windowMs;
  const secondsRemaining = Math.max(
    1,
    Math.ceil((windowMs - elapsedInWindow) / 1000),
  );
  return { slot, secondsRemaining };
}

export function computeSessionTokenForSlot(
  session: Pick<CheckInSession, 'id' | 'secretSalt' | 'eventDate'>,
  slot: number,
): string {
  return hashTokenString(`${session.id}:${session.secretSalt}:${session.eventDate}:${slot}`);
}

/**
 * Generates the rotating event QR payload displayed by a Unit Head / Admin
 * and scanned by members from inside the app.
 */
export function generateRotatingEventQrPayload(
  session: CheckInSession,
  nowMs: number = Date.now(),
  windowSeconds: number = QR_ROTATION_WINDOW_SECONDS,
): {
  payload: string;
  shortCode: string;
  slot: number;
  secondsRemaining: number;
} {
  const { slot, secondsRemaining } = computeRotatingQrSlot(nowMs, windowSeconds);
  const token = computeSessionTokenForSlot(session, slot);
  const payload = `SYNERGY-CHECKIN|${session.id}|${slot}|${token}`;
  return {
    payload,
    shortCode: `${session.id.slice(-4).toUpperCase()}-${token.slice(0, 6)}`,
    slot,
    secondsRemaining,
  };
}

/**
 * Validates a scanned rotating event QR payload against active check-in sessions.
 * Allows current slot or immediately preceding slot (grace window for scanning right at rotation).
 */
export function parseAndValidateEventQrPayload(
  raw: string,
  sessions: readonly CheckInSession[],
  nowMs: number = Date.now(),
  windowSeconds: number = QR_ROTATION_WINDOW_SECONDS,
): {
  valid: boolean;
  session?: CheckInSession;
  error?: string;
} {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) {
    return { valid: false, error: 'Empty QR code. Try scanning again.' };
  }

  // Also allow matching by short code (e.g., if typed manually from screen)
  const { slot: currentSlot } = computeRotatingQrSlot(nowMs, windowSeconds);
  const allowedSlots = [currentSlot, currentSlot - 1, currentSlot + 1];

  if (!trimmed.startsWith('SYNERGY-CHECKIN|')) {
    const normalized = trimmed.toUpperCase();
    for (const session of sessions) {
      if (!session.isActive) continue;
      for (const candidateSlot of allowedSlots) {
        const token = computeSessionTokenForSlot(session, candidateSlot);
        const expectedShort = `${session.id.slice(-4).toUpperCase()}-${token.slice(0, 6)}`;
        if (normalized === expectedShort || normalized === token) {
          return { valid: true, session };
        }
      }
    }
    return {
      valid: false,
      error: 'Unrecognized event QR code. Scan the live QR shown by your Unit Head.',
    };
  }

  const parts = trimmed.split('|');
  if (parts.length !== 4) {
    return { valid: false, error: 'Invalid event QR format.' };
  }

  const [, sessionId, slotStr, token] = parts;
  const scannedSlot = Number.parseInt(slotStr, 10);
  if (!Number.isFinite(scannedSlot)) {
    return { valid: false, error: 'Invalid QR timestamp.' };
  }

  const session = sessions.find((s) => s.id === sessionId);
  if (!session) {
    return { valid: false, error: 'Check-in session not found or already closed.' };
  }
  if (!session.isActive) {
    return { valid: false, error: 'This check-in session has been closed.' };
  }

  if (Math.abs(currentSlot - scannedSlot) > 1) {
    return {
      valid: false,
      error: 'This QR code just rotated and expired. Please scan the refreshed code on screen.',
    };
  }

  const expectedToken = computeSessionTokenForSlot(session, scannedSlot);
  if (token.toUpperCase() !== expectedToken.toUpperCase()) {
    return { valid: false, error: 'QR verification code did not match.' };
  }

  return { valid: true, session };
}

/**
 * Marks a member Early (>10 min before setup), On time (-10 min to +5 min),
 * or Late (>5 min after setup) against the setup time in Africa/Lagos.
 */
export function classifyAttendancePunctuality(
  checkedInAtMs: number,
  eventDateIso: string,
  setupTimeHHMM: string,
): AttendancePunctuality {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(eventDateIso.trim());
  if (!dateMatch) return 'on_time';

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const { hour, minute } = parseTimeHHMM(setupTimeHHMM || '15:00');
  const setupUtcMs = lagosWallClockToUtcMs(year, month, day, hour, minute, 0);

  const deltaMinutes = (checkedInAtMs - setupUtcMs) / (60 * 1000);
  if (deltaMinutes < -10) return 'early';
  if (deltaMinutes <= 5) return 'on_time';
  return 'late';
}

export interface UnitAttendanceSnapshot {
  unitId: UnitSlug;
  eventDate: string;
  serviceName: string;
  eventType: RosterEventType;
  arrived: AttendanceRecord[];
  missing: UserProfile[];
  expectedCount: number;
  arrivedCount: number;
  attendanceRatePercent: number;
  earlyCount: number;
  onTimeCount: number;
  lateCount: number;
}

/**
 * Computes live arrivals and who is still missing for a unit & event.
 */
export function computeUnitAttendanceSnapshot(params: {
  unitId: UnitSlug;
  eventDate: string;
  serviceName: string;
  eventType: RosterEventType;
  members: readonly UserProfile[];
  rosterEntries: readonly RosterEntry[];
  attendanceRecords: readonly AttendanceRecord[];
}): UnitAttendanceSnapshot {
  const {
    unitId,
    eventDate,
    serviceName,
    eventType,
    members,
    rosterEntries,
    attendanceRecords,
  } = params;

  const normalizedService = serviceName.trim().toLowerCase();

  const arrived = attendanceRecords
    .filter(
      (r) =>
        r.unitId === unitId &&
        r.eventDate === eventDate &&
        r.eventType === eventType &&
        (!normalizedService || r.serviceName.trim().toLowerCase() === normalizedService),
    )
    .sort((a, b) => b.checkedInAtIso.localeCompare(a.checkedInAtIso));

  const arrivedIds = new Set(arrived.map((r) => r.userId));

  // Expected members = confirmed members in this unit (prioritizing rostered members first)
  const confirmedUnitMembers = members.filter(
    (m) =>
      m.unitId === unitId &&
      m.isActive !== false &&
      isMemberUnitConfirmed(m.role, m.unitConfirmed),
  );

  const rosteredIds = new Set(
    rosterEntries
      .filter(
        (e) =>
          e.unitId === unitId &&
          e.date === eventDate &&
          e.confirmationStatus !== 'declined' &&
          Boolean(e.assignedUserId),
      )
      .map((e) => e.assignedUserId),
  );

  const missing = confirmedUnitMembers
    .filter((m) => !arrivedIds.has(m.uid))
    .sort((a, b) => {
      const aRostered = rosteredIds.has(a.uid) ? 0 : 1;
      const bRostered = rosteredIds.has(b.uid) ? 0 : 1;
      if (aRostered !== bRostered) return aRostered - bRostered;
      return a.displayName.localeCompare(b.displayName);
    });

  const expectedCount = Math.max(confirmedUnitMembers.length, arrived.length);
  const attendanceRatePercent =
    expectedCount > 0 ? Math.min(100, Math.round((arrived.length / expectedCount) * 100)) : 0;

  const earlyCount = arrived.filter((r) => r.punctuality === 'early').length;
  const onTimeCount = arrived.filter((r) => r.punctuality === 'on_time').length;
  const lateCount = arrived.filter((r) => r.punctuality === 'late').length;

  return {
    unitId,
    eventDate,
    serviceName,
    eventType,
    arrived,
    missing,
    expectedCount,
    arrivedCount: arrived.length,
    attendanceRatePercent,
    earlyCount,
    onTimeCount,
    lateCount,
  };
}

/**
 * Overall attendance rate across a unit's recorded check-ins for KPI linking.
 */
export function computeOverallUnitAttendanceRate(params: {
  unitId: UnitSlug;
  attendanceRecords: readonly AttendanceRecord[];
  confirmedMemberCount: number;
}): {
  attendanceRatePercent: number;
  punctualityRatePercent: number;
  totalCheckIns: number;
  distinctEvents: number;
} {
  const unitRecords = params.attendanceRecords.filter((r) => r.unitId === params.unitId);
  if (unitRecords.length === 0) {
    return {
      attendanceRatePercent: 0,
      punctualityRatePercent: 0,
      totalCheckIns: 0,
      distinctEvents: 0,
    };
  }

  const eventKeys = new Set(
    unitRecords.map((r) => `${r.eventDate}::${r.serviceName.toLowerCase()}::${r.eventType}`),
  );
  const distinctEvents = Math.max(1, eventKeys.size);
  const denom = Math.max(1, params.confirmedMemberCount * distinctEvents);
  const attendanceRatePercent = Math.min(100, Math.round((unitRecords.length / denom) * 100));

  const onTimeOrEarly = unitRecords.filter(
    (r) => r.punctuality === 'early' || r.punctuality === 'on_time',
  ).length;
  const punctualityRatePercent = Math.round((onTimeOrEarly / unitRecords.length) * 100);

  return {
    attendanceRatePercent,
    punctualityRatePercent,
    totalCheckIns: unitRecords.length,
    distinctEvents,
  };
}

// ---------------------------------------------------------------------------
// 2. AVAILABILITY CALENDAR LOGIC
// ---------------------------------------------------------------------------

/**
 * Generates upcoming service, setup, and rehearsal slots for the next N weeks
 * from the active ServiceSchedule configuration in Africa/Lagos time.
 */
export function buildUpcomingCalendarEvents(
  services: readonly ServiceSchedule[],
  now: Date = new Date(),
  weeksAhead = 4,
): UpcomingCalendarEvent[] {
  const active = (services.length > 0 ? services : DEFAULT_SERVICES).filter(
    (s) => s.isActive,
  );
  const events: UpcomingCalendarEvent[] = [];
  const seen = new Set<string>();

  for (const service of active) {
    const first = computeNextOccurrence(service, now);
    const isRehearsal = isRehearsalSchedule(service);
    const primaryEventType: RosterEventType = isRehearsal ? 'rehearsal' : 'service';

    for (let week = 0; week < weeksAhead; week += 1) {
      const offsetMs = week * 7 * 24 * 60 * 60 * 1000;
      const serviceMs = first.serviceStartMs + offsetMs;
      const serviceDate = formatIsoDateFromUtcMs(serviceMs);
      const serviceKey = `${serviceDate}::${service.id}::${primaryEventType}`;

      if (!seen.has(serviceKey)) {
        seen.add(serviceKey);
        events.push({
          id: `${service.id}-${primaryEventType}-${serviceDate}`,
          date: serviceDate,
          serviceId: service.id,
          serviceName: service.name,
          eventType: primaryEventType,
          dayOfWeek: service.dayOfWeek,
          startTime: service.startTime,
          setupTime: service.setupTime,
          eventStartMs: serviceMs,
        });
      }

      // Include explicit setup call slot when setup happens on a different day or for main services
      if (!isRehearsal) {
        const setupMs = first.setupStartMs + offsetMs;
        if (setupMs >= now.getTime() - 2 * 60 * 60 * 1000) {
          const setupDate = formatIsoDateFromUtcMs(setupMs);
          const setupKey = `${setupDate}::${service.id}::setup`;
          if (!seen.has(setupKey)) {
            seen.add(setupKey);
            events.push({
              id: `${service.id}-setup-${setupDate}`,
              date: setupDate,
              serviceId: service.id,
              serviceName: `${service.name} Setup`,
              eventType: 'setup',
              dayOfWeek: service.setupDayOfWeek,
              startTime: service.setupTime,
              setupTime: service.setupTime,
              eventStartMs: setupMs,
            });
          }
        }
      }
    }
  }

  return events.sort((a, b) => a.eventStartMs - b.eventStartMs);
}

/**
 * Builds deterministic availability doc ID for a member + date + service + eventType.
 */
export function buildAvailabilityDocId(
  userId: string,
  date: string,
  serviceName: string,
  eventType: RosterEventType,
): string {
  const slug = serviceName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  const safeUid = userId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 36);
  return `avail_${safeUid}_${date}_${eventType}_${slug || 'event'}`.slice(0, 120);
}

/**
 * Expands a single availability marking into 4 weekly occurrences when repeatWeekly is enabled.
 */
export function expandWeeklyAvailabilityDrafts(params: {
  userId: string;
  memberName: string;
  unitId: UnitSlug;
  date: string;
  serviceName: string;
  eventType: RosterEventType;
  status: AvailabilityStatus;
  reason: string;
  repeatWeekly: boolean;
  dayOfWeek: number;
  weeksCount?: number;
}): Array<Omit<MemberAvailabilityRecord, 'createdAt' | 'updatedAt'>> {
  const count = params.repeatWeekly ? Math.max(1, Math.min(8, params.weeksCount ?? 4)) : 1;
  const results: Array<Omit<MemberAvailabilityRecord, 'createdAt' | 'updatedAt'>> = [];

  for (let w = 0; w < count; w += 1) {
    const targetDate = w === 0 ? params.date : addDaysToIsoDate(params.date, w * 7);
    results.push({
      id: buildAvailabilityDocId(
        params.userId,
        targetDate,
        params.serviceName,
        params.eventType,
      ),
      userId: params.userId,
      memberName: params.memberName,
      unitId: params.unitId,
      date: targetDate,
      serviceName: params.serviceName,
      eventType: params.eventType,
      status: params.status,
      reason: params.reason.trim().slice(0, 300),
      repeatWeekly: params.repeatWeekly,
      dayOfWeek: params.dayOfWeek,
    });
  }

  return results;
}

/**
 * Resolves a member's declared availability for a given date/service/eventType,
 * matching either an exact date+service+eventType record, a same-date+eventType record,
 * or an active repeatWeekly record on the same dayOfWeek & serviceName.
 */
export function resolveMemberAvailabilityForEvent(params: {
  userId: string;
  date: string;
  serviceName: string;
  eventType?: RosterEventType;
  availabilityRecords: readonly MemberAvailabilityRecord[];
}): MemberAvailabilityRecord | null {
  const { userId, date, serviceName, eventType, availabilityRecords } = params;
  if (!userId || !date) return null;

  const normalizedService = serviceName.trim().toLowerCase();
  const mine = availabilityRecords.filter((r) => r.userId === userId);
  if (mine.length === 0) return null;

  // 1. Exact date + service + eventType
  const exact = mine.find(
    (r) =>
      r.date === date &&
      (!eventType || r.eventType === eventType) &&
      (!normalizedService ||
        r.serviceName.trim().toLowerCase() === normalizedService ||
        r.serviceName.trim().toLowerCase().includes(normalizedService) ||
        normalizedService.includes(r.serviceName.trim().toLowerCase())),
  );
  if (exact) return exact;

  // 2. Same date & same service regardless of eventType (e.g. member marked unavailable for Sunday)
  const sameDate = mine.find(
    (r) =>
      r.date === date &&
      (!normalizedService ||
        r.serviceName.trim().toLowerCase() === normalizedService ||
        r.serviceName.trim().toLowerCase().includes(normalizedService)),
  );
  if (sameDate) return sameDate;

  // 3. Any same-date record (if member marked unavailable for that day's event)
  const anySameDate = mine.find((r) => r.date === date);
  if (anySameDate) return anySameDate;

  // 4. Weekly repeating fallback on same dayOfWeek & service
  const parsedMs = Date.parse(`${date}T12:00:00Z`);
  if (Number.isFinite(parsedMs)) {
    const targetDow = new Date(parsedMs).getUTCDay();
    const repeating = mine.find(
      (r) =>
        r.repeatWeekly &&
        r.dayOfWeek === targetDow &&
        r.date <= date &&
        (!eventType || r.eventType === eventType) &&
        (!normalizedService ||
          r.serviceName.trim().toLowerCase() === normalizedService ||
          r.serviceName.trim().toLowerCase().includes(normalizedService)),
    );
    if (repeating) return repeating;
  }

  return null;
}

/**
 * Determines whether the member dashboard should show the 10-day availability prompt
 * ("Let your unit know your availability") before upcoming rosters are finalized.
 */
export function evaluateTenDayAvailabilityPrompt(params: {
  userId: string;
  upcomingEvents: readonly UpcomingCalendarEvent[];
  availabilityRecords: readonly MemberAvailabilityRecord[];
  now?: Date;
}): {
  showPrompt: boolean;
  unrespondedCount: number;
  daysUntilNextUnresponded: number;
  nextEventLabel: string;
} {
  const { userId, upcomingEvents, availabilityRecords, now = new Date() } = params;
  const nowMs = now.getTime();
  const tenDaysMs = 10 * 24 * 60 * 60 * 1000;

  const withinWindow = upcomingEvents.filter(
    (ev) => ev.eventStartMs >= nowMs && ev.eventStartMs <= nowMs + tenDaysMs,
  );

  const unresponded = withinWindow.filter(
    (ev) =>
      !resolveMemberAvailabilityForEvent({
        userId,
        date: ev.date,
        serviceName: ev.serviceName,
        eventType: ev.eventType,
        availabilityRecords,
      }),
  );

  if (unresponded.length === 0) {
    return {
      showPrompt: false,
      unrespondedCount: 0,
      daysUntilNextUnresponded: 0,
      nextEventLabel: '',
    };
  }

  const soonest = unresponded[0];
  const daysUntil = Math.max(
    1,
    Math.ceil((soonest.eventStartMs - nowMs) / (24 * 60 * 60 * 1000)),
  );

  return {
    showPrompt: true,
    unrespondedCount: unresponded.length,
    daysUntilNextUnresponded: daysUntil,
    nextEventLabel: `${soonest.serviceName} (${soonest.date})`,
  };
}

// ---------------------------------------------------------------------------
// 3. POST-SERVICE REPORT LOGIC
// ---------------------------------------------------------------------------

/**
 * Collects unresolved open issues from earlier reports for a unit so they carry over
 * into the next service report until closed.
 */
export function carryOverOpenIssues(
  unitId: UnitSlug,
  existingReports: readonly PostServiceReport[],
  excludeReportId?: string,
): PostServiceIssue[] {
  const unitReports = existingReports
    .filter((r) => r.unitId === unitId && r.id !== excludeReportId)
    .sort((a, b) => b.eventDate.localeCompare(a.eventDate));

  const seenNotes = new Set<string>();
  const carried: PostServiceIssue[] = [];

  for (const report of unitReports) {
    for (const issue of report.issues) {
      if (issue.resolved) continue;
      const dedupeKey = `${issue.type}::${issue.notes.trim().toLowerCase()}`;
      if (seenNotes.has(dedupeKey)) continue;
      seenNotes.add(dedupeKey);
      carried.push({
        ...issue,
        id: `carry-${issue.id}`,
        carriedOverFromReportId: issue.carriedOverFromReportId || report.id,
        carriedOverFromDate: issue.carriedOverFromDate || report.eventDate,
      });
    }
  }

  return carried.slice(0, 12);
}

/**
 * Prefills a Post-Service Report from roster entries, check-in records, and carried-over open issues.
 */
export function prefillPostServiceReport(params: {
  unitId: UnitSlug;
  serviceName: string;
  eventType: 'service' | 'rehearsal';
  eventDate: string;
  rosterEntries: readonly RosterEntry[];
  attendanceRecords: readonly AttendanceRecord[];
  existingReports: readonly PostServiceReport[];
  unitMembers: readonly UserProfile[];
}): {
  attendanceCount: number;
  expectedCount: number;
  rosterSummary: string;
  carriedOverIssues: PostServiceIssue[];
} {
  const {
    unitId,
    serviceName,
    eventType,
    eventDate,
    rosterEntries,
    attendanceRecords,
    existingReports,
    unitMembers,
  } = params;

  const scopedRoster = rosterEntries.filter(
    (e) =>
      e.unitId === unitId &&
      e.date === eventDate &&
      Boolean(e.assignedUserId) &&
      e.confirmationStatus !== 'declined',
  );

  const fallbackRoster =
    scopedRoster.length > 0
      ? scopedRoster
      : rosterEntries.filter(
          (e) =>
            e.unitId === unitId &&
            Boolean(e.assignedUserId) &&
            e.confirmationStatus !== 'declined',
        );

  const rosterSummary =
    fallbackRoster.length > 0
      ? fallbackRoster
          .slice(0, 8)
          .map((r) => `${r.dutyRole}: ${r.assignedUserName}`)
          .join(' · ')
      : 'No rostered duties logged for this date';

  const normalizedService = serviceName.trim().toLowerCase();
  const matchingCheckIns = attendanceRecords.filter(
    (r) =>
      r.unitId === unitId &&
      r.eventDate === eventDate &&
      (!normalizedService || r.serviceName.trim().toLowerCase() === normalizedService),
  );

  const confirmedCount = unitMembers.filter(
    (m) =>
      m.unitId === unitId &&
      m.isActive !== false &&
      isMemberUnitConfirmed(m.role, m.unitConfirmed),
  ).length;

  const expectedCount = Math.max(fallbackRoster.length, confirmedCount, matchingCheckIns.length);
  const attendanceCount = matchingCheckIns.length;

  const carriedOverIssues = carryOverOpenIssues(unitId, existingReports);

  return {
    attendanceCount,
    expectedCount,
    rosterSummary: rosterSummary.slice(0, 400),
    carriedOverIssues,
  };
}

export interface RecurringIssueHighlight {
  type: ReportIssueType;
  label: string;
  count: number;
  openCount: number;
  affectedUnits: UnitSlug[];
  sampleNotes: string;
}

export interface UnitReportRollup {
  unitId: UnitSlug;
  unitName: string;
  reportCount: number;
  avgRating: number;
  openIssuesCount: number;
  resolvedIssuesCount: number;
  latestReportDate: string;
  latestAttendanceCount: number;
}

export interface HodReportAggregation {
  totalReports: number;
  departmentAvgRating: number;
  totalOpenIssues: number;
  totalResolvedIssues: number;
  unitRollups: UnitReportRollup[];
  recurringIssues: RecurringIssueHighlight[];
  weeklySummaryText: string;
}

/**
 * Aggregates Post-Service Reports across all 4 units for the HOD dashboard,
 * highlighting recurring issues and generating a plain-language weekly summary.
 */
export function computeHodReportAggregation(
  reports: readonly PostServiceReport[],
  units: readonly MinistryUnit[] = [],
): HodReportAggregation {
  const sorted = [...reports].sort((a, b) => b.eventDate.localeCompare(a.eventDate));

  const unitRollups: UnitReportRollup[] = CANONICAL_UNIT_SLUGS.map((slug) => {
    const unitReports = sorted.filter((r) => r.unitId === slug);
    const ratingSum = unitReports.reduce((acc, r) => acc + r.overallRating, 0);
    const avgRating =
      unitReports.length > 0 ? Number((ratingSum / unitReports.length).toFixed(1)) : 0;

    let openIssuesCount = 0;
    let resolvedIssuesCount = 0;
    for (const rep of unitReports) {
      for (const issue of rep.issues) {
        if (issue.resolved) resolvedIssuesCount += 1;
        else openIssuesCount += 1;
      }
    }

    return {
      unitId: slug,
      unitName: getUnitName(slug, units),
      reportCount: unitReports.length,
      avgRating,
      openIssuesCount,
      resolvedIssuesCount,
      latestReportDate: unitReports[0]?.eventDate ?? '',
      latestAttendanceCount: unitReports[0]?.attendanceCount ?? 0,
    };
  });

  const totalReports = sorted.length;
  const departmentAvgRating =
    totalReports > 0
      ? Number(
          (
            sorted.reduce((sum, r) => sum + r.overallRating, 0) / totalReports
          ).toFixed(1),
        )
      : 0;

  let totalOpenIssues = 0;
  let totalResolvedIssues = 0;

  // Group issues by type to highlight recurring patterns across services/units
  const byType = new Map<
    ReportIssueType,
    {
      count: number;
      openCount: number;
      units: Set<UnitSlug>;
      sampleNotes: string;
    }
  >();

  for (const report of sorted) {
    for (const issue of report.issues) {
      if (issue.resolved) totalResolvedIssues += 1;
      else totalOpenIssues += 1;

      const existing = byType.get(issue.type) ?? {
        count: 0,
        openCount: 0,
        units: new Set<UnitSlug>(),
        sampleNotes: issue.notes,
      };
      existing.count += 1;
      if (!issue.resolved) existing.openCount += 1;
      existing.units.add(report.unitId);
      if (!existing.sampleNotes && issue.notes) {
        existing.sampleNotes = issue.notes;
      }
      byType.set(issue.type, existing);
    }
  }

  const recurringIssues: RecurringIssueHighlight[] = Array.from(byType.entries())
    .filter(([, meta]) => meta.count >= 2)
    .map(([type, meta]) => ({
      type,
      label: REPORT_ISSUE_TYPE_LABELS[type],
      count: meta.count,
      openCount: meta.openCount,
      affectedUnits: Array.from(meta.units),
      sampleNotes: meta.sampleNotes,
    }))
    .sort((a, b) => b.count - a.count);

  const topRecurring = recurringIssues[0];
  const weeklySummaryText =
    totalReports === 0
      ? 'No post-service reports submitted yet this week.'
      : `${totalReports} ${totalReports === 1 ? 'report' : 'reports'} submitted · Avg service rating ${departmentAvgRating}/5 · ${totalOpenIssues} open ${totalOpenIssues === 1 ? 'issue' : 'issues'} (${totalResolvedIssues} resolved)${
          topRecurring
            ? ` · Top recurring area: ${topRecurring.label} (${topRecurring.count}x)`
            : ''
        }.`;

  return {
    totalReports,
    departmentAvgRating,
    totalOpenIssues,
    totalResolvedIssues,
    unitRollups,
    recurringIssues,
    weeklySummaryText,
  };
}

/**
 * Computes auto-linked KPI metrics for a unit from QR attendance + Post-Service Reports.
 */
export function computeAutoLinkedUnitKpis(params: {
  unitId: UnitSlug;
  attendanceRecords: readonly AttendanceRecord[];
  reports: readonly PostServiceReport[];
  confirmedMemberCount: number;
}): {
  attendanceRatePercent: number;
  avgServiceRating: number;
  openIssuesCount: number;
  resolvedIssuesRatePercent: number;
} {
  const att = computeOverallUnitAttendanceRate({
    unitId: params.unitId,
    attendanceRecords: params.attendanceRecords,
    confirmedMemberCount: params.confirmedMemberCount,
  });

  const unitReports = params.reports.filter((r) => r.unitId === params.unitId);
  const avgServiceRating =
    unitReports.length > 0
      ? Number(
          (
            unitReports.reduce((sum, r) => sum + r.overallRating, 0) /
            unitReports.length
          ).toFixed(1),
        )
      : 0;

  let openIssuesCount = 0;
  let totalIssuesCount = 0;
  for (const r of unitReports) {
    for (const issue of r.issues) {
      totalIssuesCount += 1;
      if (!issue.resolved) openIssuesCount += 1;
    }
  }

  const resolvedIssuesRatePercent =
    totalIssuesCount > 0
      ? Math.round(((totalIssuesCount - openIssuesCount) / totalIssuesCount) * 100)
      : 100;

  return {
    attendanceRatePercent: att.attendanceRatePercent,
    avgServiceRating,
    openIssuesCount,
    resolvedIssuesRatePercent,
  };
}

/**
 * Syncs live attendance rate, post-service rating, and issue resolution into matching unit KPIs
 * (returning updated KPI list for optimistic & persisted sync).
 */
export function applyOperationalMetricsToUnitKpis(params: {
  unitId: UnitSlug;
  unitKpis: readonly KpiRecord[];
  attendanceRecords: readonly AttendanceRecord[];
  reports: readonly PostServiceReport[];
  confirmedMemberCount: number;
  dateIso: string;
}): KpiRecord[] {
  const { unitId, unitKpis, attendanceRecords, reports, confirmedMemberCount, dateIso } = params;
  const metrics = computeAutoLinkedUnitKpis({
    unitId,
    attendanceRecords,
    reports,
    confirmedMemberCount,
  });

  return unitKpis.map((kpi) => {
    if (kpi.unitId !== unitId || kpi.ownerLevel !== 'unit' || kpi.isArchived) {
      return kpi;
    }
    const lowerTitle = kpi.title.toLowerCase();
    if (
      (lowerTitle.includes('attendance') || lowerTitle.includes('check-in')) &&
      attendanceRecords.some((a) => a.unitId === unitId)
    ) {
      const nextVal = `${metrics.attendanceRatePercent}%`;
      if (kpi.currentValue === nextVal) return kpi;
      return {
        ...kpi,
        currentValue: nextVal,
        history: [...(kpi.history ?? []), { value: nextVal, date: dateIso }].slice(-24),
      };
    }
    if (
      (lowerTitle.includes('service quality') || lowerTitle.includes('report rating')) &&
      metrics.avgServiceRating > 0
    ) {
      const nextVal = `${metrics.avgServiceRating}`;
      if (kpi.currentValue === nextVal) return kpi;
      return {
        ...kpi,
        currentValue: nextVal,
        history: [...(kpi.history ?? []), { value: nextVal, date: dateIso }].slice(-24),
      };
    }
    if (
      (lowerTitle.includes('issue resolution') || lowerTitle.includes('open issues')) &&
      reports.some((r) => r.unitId === unitId)
    ) {
      const nextVal =
        kpi.unitOfMeasure === '%'
          ? `${metrics.resolvedIssuesRatePercent}%`
          : `${metrics.openIssuesCount}`;
      if (kpi.currentValue === nextVal) return kpi;
      return {
        ...kpi,
        currentValue: nextVal,
        history: [...(kpi.history ?? []), { value: nextVal, date: dateIso }].slice(-24),
      };
    }
    return kpi;
  });
}

/**
 * Generates a reminder notification 1 hour after a service or rehearsal ends
 * for the Unit Head or assigned reporter if the post-service report hasn't been submitted yet.
 */
export function computePostServiceReportReminders(params: {
  profile: UserProfile;
  services: readonly ServiceSchedule[];
  reports: readonly PostServiceReport[];
  now?: Date;
  assumedServiceDurationMinutes?: number;
}): AppNotification[] {
  const {
    profile,
    services,
    reports,
    now = new Date(),
    assumedServiceDurationMinutes = 120,
  } = params;

  if (!profile.unitId && profile.role === 'member') return [];
  const isLeader =
    profile.role === 'unit_head' || profile.role === 'hod' || profile.role === 'admin';
  const assignedPendingReports = reports.filter(
    (r) => r.assignedReporterUserId === profile.uid,
  );
  if (!isLeader && assignedPendingReports.length === 0) return [];

  const nowMs = now.getTime();
  const clock = getLagosWallClock(now);
  const reminders: AppNotification[] = [];

  for (const service of services.filter((s) => s.isActive)) {
    // Check today's occurrence (or yesterday's if late evening)
    const { hour, minute } = parseTimeHHMM(service.startTime);
    for (const dayOffset of [0, -1]) {
      const candidateStartMs = lagosWallClockToUtcMs(
        clock.year,
        clock.month,
        clock.day + dayOffset,
        hour,
        minute,
        0,
      );
      const candidateClock = getLagosWallClock(new Date(candidateStartMs));
      if (candidateClock.dayOfWeek !== service.dayOfWeek) continue;

      const serviceEndMs = candidateStartMs + assumedServiceDurationMinutes * 60 * 1000;
      const reminderTriggerMs = serviceEndMs + 60 * 60 * 1000; // 1 hour after service ends
      const expiryMs = serviceEndMs + 24 * 60 * 60 * 1000;

      if (nowMs >= reminderTriggerMs && nowMs <= expiryMs) {
        const eventDate = formatIsoDateFromUtcMs(candidateStartMs);
        const targetUnit = (profile.unitId || 'console') as UnitSlug;
        const alreadySubmitted = reports.some(
          (r) =>
            r.unitId === targetUnit &&
            r.eventDate === eventDate &&
            r.serviceName.trim().toLowerCase() === service.name.trim().toLowerCase(),
        );
        if (!alreadySubmitted) {
          reminders.push({
            id: `post-service-reminder-${targetUnit}-${service.id}-${eventDate}`,
            category: 'duty_reminder',
            title: `Post-service report due · ${service.name}`,
            body: `1 hour has passed since ${service.name} ended. Please submit your unit's post-service report and log any open issues.`,
            audience: 'user',
            recipientUserId: profile.uid,
            targetUnitId: targetUnit,
            linkTab: 'dashboard',
            isComputed: true,
            createdBy: 'system',
            createdAt: new Date(reminderTriggerMs).toISOString(),
          });
        }
      }
    }
  }

  return reminders;
}
