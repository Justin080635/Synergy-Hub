import type { ServiceSchedule } from '../types/synergy';

export const LAGOS_TIMEZONE = 'Africa/Lagos' as const;
const LAGOS_OFFSET_MS = 60 * 60 * 1000; // Africa/Lagos is permanently UTC+1 (WAT), no DST

export const DAY_NAMES: readonly string[] = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

export const SHORT_DAY_NAMES: readonly string[] = [
  'Sun',
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
] as const;

export const DEFAULT_SERVICES: readonly ServiceSchedule[] = [
  {
    id: 'the-experience',
    name: 'The Experience',
    dayOfWeek: 0, // Sunday
    startTime: '09:00',
    setupDayOfWeek: 6, // Saturday before
    setupTime: '15:00',
    timezone: 'Africa/Lagos',
    isActive: true,
  },
  {
    id: 'believers-equip',
    name: "Believer's Equip",
    dayOfWeek: 2, // Tuesday
    startTime: '16:00',
    setupDayOfWeek: 2, // Same Tuesday
    setupTime: '14:00',
    timezone: 'Africa/Lagos',
    isActive: true,
  },
  {
    id: 'rehearsal',
    name: 'Saturday Rehearsal',
    dayOfWeek: 6, // Saturday
    startTime: '16:30',
    setupDayOfWeek: 6, // Same Saturday
    setupTime: '15:00',
    timezone: 'Africa/Lagos',
    isActive: true,
  },
] as const;

export function isRehearsalSchedule(service: Pick<ServiceSchedule, 'id' | 'name'>): boolean {
  return service.id === 'rehearsal' || /\brehearsal\b/i.test(service.name);
}

export interface LagosWallClock {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  dayOfWeek: number; // 0..6
  hour: number; // 0..23
  minute: number; // 0..59
  second: number; // 0..59
}

export interface UpcomingServiceInfo {
  service: ServiceSchedule;
  serviceStartMs: number;
  setupStartMs: number;
  serviceDateIso: string; // YYYY-MM-DD in Africa/Lagos
  msUntilService: number;
  msUntilSetup: number;
  setupInProgress: boolean;
  setupIsMoreUrgent: boolean;
}

export function getLagosWallClock(date: Date): LagosWallClock {
  // Shift to Africa/Lagos (UTC+1) and read UTC components deterministically
  const lagosDate = new Date(date.getTime() + LAGOS_OFFSET_MS);
  return {
    year: lagosDate.getUTCFullYear(),
    month: lagosDate.getUTCMonth() + 1,
    day: lagosDate.getUTCDate(),
    dayOfWeek: lagosDate.getUTCDay(),
    hour: lagosDate.getUTCHours(),
    minute: lagosDate.getUTCMinutes(),
    second: lagosDate.getUTCSeconds(),
  };
}

export function lagosWallClockToUtcMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second = 0,
): number {
  return Date.UTC(year, month - 1, day, hour, minute, second) - LAGOS_OFFSET_MS;
}

export function parseTimeHHMM(hhmm: string): { hour: number; minute: number } {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm.trim());
  if (!match) {
    return { hour: 9, minute: 0 };
  }
  return {
    hour: Number(match[1]),
    minute: Number(match[2]),
  };
}

export function formatTime12Hour(hhmm: string): string {
  const { hour, minute } = parseTimeHHMM(hhmm);
  const period = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  const minStr = String(minute).padStart(2, '0');
  return `${h12}:${minStr} ${period}`;
}

export function formatIsoDateFromUtcMs(utcMs: number): string {
  const w = getLagosWallClock(new Date(utcMs));
  const y = String(w.year);
  const m = String(w.month).padStart(2, '0');
  const d = String(w.day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getLagosGreeting(now: Date): 'Good morning' | 'Good afternoon' | 'Good evening' {
  const { hour } = getLagosWallClock(now);
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function getLagosGreetingEmoji(now: Date): string {
  const { hour } = getLagosWallClock(now);
  if (hour < 12) return '☀️';
  if (hour < 17) return '🌤️';
  return '🌙';
}

/**
 * Computes the next upcoming occurrence of a single service and its corresponding setup deadline.
 */
export function computeNextOccurrence(
  service: ServiceSchedule,
  now: Date,
): UpcomingServiceInfo {
  const nowMs = now.getTime();
  const clock = getLagosWallClock(now);
  const start = parseTimeHHMM(service.startTime);
  const setup = parseTimeHHMM(service.setupTime);

  // Start from today's Lagos calendar date and find the earliest service occurrence strictly > nowMs
  let daysUntilServiceDay = (service.dayOfWeek - clock.dayOfWeek + 7) % 7;

  let candidateServiceMs = lagosWallClockToUtcMs(
    clock.year,
    clock.month,
    clock.day + daysUntilServiceDay,
    start.hour,
    start.minute,
    0,
  );

  if (candidateServiceMs <= nowMs) {
    daysUntilServiceDay += 7;
    candidateServiceMs = lagosWallClockToUtcMs(
      clock.year,
      clock.month,
      clock.day + daysUntilServiceDay,
      start.hour,
      start.minute,
      0,
    );
  }

  // Compute setup day relative to the upcoming service occurrence
  let setupDaysBefore = (service.dayOfWeek - service.setupDayOfWeek + 7) % 7;
  if (
    setupDaysBefore === 0 &&
    setup.hour * 60 + setup.minute > start.hour * 60 + start.minute
  ) {
    setupDaysBefore = 7;
  }

  const serviceClock = getLagosWallClock(new Date(candidateServiceMs));
  const setupStartMs = lagosWallClockToUtcMs(
    serviceClock.year,
    serviceClock.month,
    serviceClock.day - setupDaysBefore,
    setup.hour,
    setup.minute,
    0,
  );

  const msUntilService = Math.max(0, candidateServiceMs - nowMs);
  const msUntilSetup = setupStartMs - nowMs;
  const setupInProgress = msUntilSetup <= 0 && msUntilService > 0;
  const setupIsMoreUrgent = setupInProgress || msUntilSetup < msUntilService;

  return {
    service,
    serviceStartMs: candidateServiceMs,
    setupStartMs,
    serviceDateIso: formatIsoDateFromUtcMs(candidateServiceMs),
    msUntilService,
    msUntilSetup: Math.max(0, msUntilSetup),
    setupInProgress,
    setupIsMoreUrgent,
  };
}

/**
 * Returns all active services sorted by soonest upcoming occurrence.
 * By default excludes rehearsal entries so main church service countdowns focus on Sunday/Tuesday services.
 */
export function getUpcomingServicesSorted(
  services: readonly ServiceSchedule[],
  now: Date,
  options?: { includeRehearsals?: boolean },
): UpcomingServiceInfo[] {
  const includeRehearsals = Boolean(options?.includeRehearsals);
  const activeServices = services.filter(
    (s) => s.isActive && (includeRehearsals || !isRehearsalSchedule(s)),
  );
  if (activeServices.length === 0) return [];
  const occurrences = activeServices.map((s) => computeNextOccurrence(s, now));
  occurrences.sort((a, b) => a.serviceStartMs - b.serviceStartMs);
  return occurrences;
}

/**
 * Returns all active scheduled events (services + rehearsals) sorted by soonest occurrence.
 */
export function getUpcomingEventsSorted(
  services: readonly ServiceSchedule[],
  now: Date,
): UpcomingServiceInfo[] {
  return getUpcomingServicesSorted(services, now, { includeRehearsals: true });
}

/**
 * Selects the soonest upcoming active service from the schedule list.
 */
export function getNextUpcomingService(
  services: readonly ServiceSchedule[],
  now: Date,
): UpcomingServiceInfo | null {
  const sorted = getUpcomingServicesSorted(services, now);
  return sorted[0] ?? null;
}

export function formatCountdown(ms: number): string {
  if (ms <= 0) return '0m';
  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (days > 0) {
    return `${days}d ${hours}h ${minutes}m`;
  }
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  if (minutes > 0) {
    return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
  }
  return `${seconds}s`;
}

export function isUnderTwoHours(ms: number): boolean {
  return ms > 0 && ms < 2 * 60 * 60 * 1000;
}

export function computeDutyTimeLeftMs(
  dateIso: string,
  timeHHMM: string,
  now: Date,
): number | null {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso.trim());
  if (!dateMatch) return null;
  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const { hour, minute } = parseTimeHHMM(timeHHMM);
  const targetMs = lagosWallClockToUtcMs(year, month, day, hour, minute, 0);
  return targetMs - now.getTime();
}

export function parseNumericProgress(currentValue: string, target: string): number {
  const currentNum = parseFloat(currentValue.replace(/[^0-9.\-]/g, ''));
  const targetNum = parseFloat(target.replace(/[^0-9.\-]/g, ''));
  if (!Number.isFinite(currentNum) || !Number.isFinite(targetNum) || targetNum <= 0) {
    return 0;
  }
  return Math.max(0, Math.min(100, Math.round((currentNum / targetNum) * 100)));
}

export function slugifyServiceName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return slug || `service-${Date.now()}`;
}
