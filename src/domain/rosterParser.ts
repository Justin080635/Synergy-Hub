import {
  DUTY_TYPE_ID_AUDIO_EDITOR,
  DUTY_TYPE_ID_PACKING,
  DUTY_TYPE_ID_QC_LISTENING,
  DUTY_TYPE_ID_TIMESTAMPS,
  findAssignedEditorForService,
} from './dutyPipeline.ts';
import { CANONICAL_UNIT_SLUGS, DEFAULT_UNITS, getUnitName, isValidUnitSlug } from './permissions.ts';
import { DAY_NAMES, DEFAULT_SERVICES, formatTime12Hour } from './schedule.ts';
import type {
  AssignableUnitId,
  DutyActiveMode,
  DutyRole,
  DutyType,
  MemberDetails,
  MinistryUnit,
  ParsedRosterDraftRow,
  RosterEntry,
  RosterEventType,
  ServiceSchedule,
  UnitSlug,
  UserProfile,
} from '../types/synergy.ts';

export interface RawParsedRosterRow {
  date?: string;
  service?: string;
  serviceName?: string;
  eventType?: RosterEventType;
  unit?: string;
  unitId?: string;
  duty?: string;
  dutyRole?: string;
  memberName?: string;
  assignedUserName?: string;
  personTitle?: string;
  groupLabel?: string;
  packingItems?: string[] | string;
  packingTime?: string;
  packingVenue?: string;
  setupLocation?: string;
  setupTime?: string;
  notes?: string;
}

export interface RosterRowValidation {
  isValid: boolean;
  missingFields: string[];
  unmatchedMember: boolean;
  unitMismatch: boolean;
  hasWarnings: boolean;
}

export interface UnreadableRosterLine {
  lineNumber: number;
  text: string;
  reason: string;
}

export interface RosterParseWarning {
  id: string;
  kind: 'weekday_mismatch' | 'outside_month' | 'duplicate_same_date' | 'unreadable' | 'needs_unit';
  message: string;
  rowTempId?: string;
  date?: string;
  lineNumber?: number;
}

export interface CrossRosterConflict {
  id: string;
  rowTempId: string;
  date: string;
  personLabel: string;
  existingUnitId: UnitSlug;
  existingUnitName: string;
  existingDutyRole: string;
  existingServiceName: string;
  message: string;
}

export interface UnassignedMonthService {
  date: string; // YYYY-MM-DD
  weekday: string; // Sunday / Tuesday
  dayOfWeek: number;
  serviceName: string;
  serviceTime: string;
  setupTime: string;
  setupDayLabel: string;
  eventType: RosterEventType;
}

export interface PastedRosterParseResult {
  titleLine: string;
  titleKind: 'unit' | 'duty_role' | 'unknown';
  detectedUnitId: AssignableUnitId;
  detectedDutyRoleName: string;
  detectedDutyTypeId: string;
  detectedDutyTypeName: string;
  needsUnitSelection: boolean;
  month: number | null; // 1..12
  year: number | null;
  groupLabels: string[];
  rows: ParsedRosterDraftRow[];
  warnings: RosterParseWarning[];
  unreadableLines: UnreadableRosterLine[];
  unassignedServices: UnassignedMonthService[];
  usedAiFallback: boolean;
}

const ISO_DATE_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

const MONTH_MAP: Record<string, number> = {
  january: 1,
  jan: 1,
  february: 2,
  feb: 2,
  march: 3,
  mar: 3,
  april: 4,
  apr: 4,
  may: 5,
  june: 6,
  jun: 6,
  july: 7,
  jul: 7,
  august: 8,
  aug: 8,
  september: 9,
  sept: 9,
  sep: 9,
  october: 10,
  oct: 10,
  november: 11,
  nov: 11,
  december: 12,
  dec: 12,
};

export const MONTH_NAMES: readonly string[] = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const WEEKDAY_MAP: Record<string, number> = {
  sunday: 0,
  sundays: 0,
  sun: 0,
  monday: 1,
  mondays: 1,
  mon: 1,
  tuesday: 2,
  tuesdays: 2,
  tues: 2,
  tue: 2,
  wednesday: 3,
  wednesdays: 3,
  weds: 3,
  wed: 3,
  thursday: 4,
  thursdays: 4,
  thurs: 4,
  thur: 4,
  thu: 4,
  friday: 5,
  fridays: 5,
  fri: 5,
  saturday: 6,
  saturdays: 6,
  sat: 6,
};

const TITLE_MAP: Record<string, string> = {
  bro: 'Brother',
  brother: 'Brother',
  sis: 'Sister',
  sister: 'Sister',
  pst: 'Pastor',
  pastor: 'Pastor',
  dcn: 'Deacon',
  deacon: 'Deacon',
  dcns: 'Deaconess',
  deaconess: 'Deaconess',
  min: 'Minister',
  minister: 'Minister',
  mr: 'Mr',
  mrs: 'Mrs',
  miss: 'Miss',
  ms: 'Miss',
};

const TITLE_PREFIX_REGEX =
  /^(brother|bro|sister|sis|pastor|pst|deaconess|dcns|deacon|dcn|minister|min|mrs|mr|miss|ms)\.?\s+(.+)$/i;

const OPEN_SLOT_TOKENS = new Set([
  'tba',
  'tbd',
  'open',
  'unassigned',
  'vacant',
  'needed',
  'none',
  'n/a',
  'pending',
]);

/**
 * Strips WhatsApp markdown symbols (*, _, ~, `), emojis, and normalizes dashes and whitespace.
 */
export function cleanRosterLine(raw: string): string {
  return raw
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200B}-\u{200D}\u{FEFF}]/gu, ' ')
    .replace(/[*_~`]+/g, '')
    .replace(/^[\s•▪▸►◦‣>]+/, '')
    .replace(/^[-–—]\s+/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Formats a parsed roster person with full expanded title (e.g. "Brother King Praise")
 * without duplicating the title if it is already present in the name.
 */
export function formatRosterPersonDisplay(row: {
  personTitle?: string;
  assignedUserName: string;
  rawMemberName?: string;
  isOpenSlot?: boolean;
}): string {
  if (row.isOpenSlot) return 'Open / TBA';
  const baseName = (row.assignedUserName || row.rawMemberName || '').trim();
  if (!baseName) return 'Unassigned';
  const title = (row.personTitle || '').trim();
  if (!title) return baseName;
  if (baseName.toLowerCase().startsWith(`${title.toLowerCase()} `)) {
    return baseName;
  }
  return `${title} ${baseName}`;
}

/**
 * Returns true if a line is purely decorative (e.g. "-----", "=====", "***", "•••").
 */
export function isDecorativeLine(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  const cleaned = cleanRosterLine(trimmed);
  if (!cleaned) return true;
  return /^[-–—=•·.+/#|\\:()[\]{}\s]+$/.test(cleaned);
}

/**
 * Extracts and expands honorific title ("Bro Justin" -> { title: "Brother", name: "Justin", display: "Brother Justin" }).
 */
export function extractPersonTitle(raw: string): {
  title: string;
  name: string;
  display: string;
} {
  const cleaned = cleanRosterLine(raw).replace(/^[,\s]+|[,\s]+$/g, '');
  const match = TITLE_PREFIX_REGEX.exec(cleaned);
  if (match) {
    const rawTitle = match[1].toLowerCase().replace(/\.$/, '');
    const title = TITLE_MAP[rawTitle] ?? match[1];
    const name = match[2].trim();
    return {
      title,
      name,
      display: name ? `${title} ${name}` : title,
    };
  }
  return { title: '', name: cleaned, display: cleaned };
}

/**
 * Strips any honorific title and punctuation for case-insensitive name matching.
 */
export function stripTitleForMatching(raw: string): string {
  const { name } = extractPersonTitle(raw);
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Classic Levenshtein edit distance for fuzzy spelling tolerance ("Shemilore" vs "Semilore").
 */
export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);

  for (let j = 0; j <= b.length; j += 1) prev[j] = j;

  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j += 1) prev[j] = curr[j];
  }

  return prev[b.length];
}

function tokenFuzzySimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length >= 3 && b.length >= 3 && (a.startsWith(b) || b.startsWith(a))) {
    return 0.9;
  }
  const maxLen = Math.max(a.length, b.length);
  if (maxLen < 3) return 0;
  const dist = levenshteinDistance(a, b);
  const ratio = 1 - dist / maxLen;
  if (dist === 1 && maxLen >= 4) return Math.max(ratio, 0.85);
  if (dist === 2 && maxLen >= 7) return Math.max(ratio, 0.78);
  return ratio >= 0.75 ? ratio : 0;
}

/**
 * Normalizes messy unit names from Excel/PDF/pasted rosters into one of the 4 canonical unit slugs.
 */
export function resolveUnitSlug(rawUnit: string | undefined | null): AssignableUnitId {
  if (!rawUnit) return '';
  const cleaned = cleanRosterLine(rawUnit).toLowerCase();
  if (!cleaned) return '';
  if (isValidUnitSlug(cleaned)) return cleaned;

  if (
    cleaned.includes('audio edit') ||
    cleaned.includes('editing') ||
    cleaned.includes('record') ||
    cleaned.includes('master') ||
    cleaned.includes('post')
  ) {
    return 'audio-editing';
  }
  if (
    cleaned.includes('console') ||
    cleaned.includes('foh') ||
    cleaned.includes('sound') ||
    cleaned.includes('mix')
  ) {
    return 'console';
  }
  if (
    cleaned.includes('maint') ||
    cleaned.includes('elect') ||
    cleaned.includes('power') ||
    cleaned.includes('cable') ||
    cleaned.includes('rig')
  ) {
    return 'maintenance-electrical';
  }
  if (
    cleaned.includes('quality') ||
    /\bqc\b/.test(cleaned) ||
    cleaned.includes('audit') ||
    cleaned.includes('control')
  ) {
    return 'quality-control';
  }
  if (cleaned.includes('audio')) {
    return 'audio-editing';
  }
  return '';
}

/**
 * Normalizes date strings (YYYY-MM-DD, DD/MM/YYYY, or natural dates) into YYYY-MM-DD.
 */
export function normalizeIsoDate(rawDate: string | undefined | null): string {
  if (!rawDate) return '';
  const trimmed = cleanRosterLine(rawDate);
  if (!trimmed) return '';
  if (ISO_DATE_RE.test(trimmed)) return trimmed;

  // Match DD/MM/YYYY or DD-MM-YYYY
  const dmy = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const [, dd, mm, yyyy] = dmy;
    const month = Number(mm);
    const day = Number(dd);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${yyyy}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  const parsed = new Date(trimmed);
  if (Number.isFinite(parsed.getTime())) {
    const y = parsed.getUTCFullYear();
    const m = String(parsed.getUTCMonth() + 1).padStart(2, '0');
    const d = String(parsed.getUTCDate()).padStart(2, '0');
    if (y >= 2020 && y <= 2099) {
      return `${y}-${m}-${d}`;
    }
  }
  return '';
}

/**
 * Normalizes time strings like "2:00 PM", "14:00", "3pm" into clean HH:mm or readable short string.
 */
export function normalizeTimeString(rawTime: string | undefined | null): string {
  if (!rawTime) return '';
  const trimmed = rawTime.trim();
  if (!trimmed) return '';

  const hhmm24 = trimmed.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (hhmm24) {
    return `${hhmm24[1].padStart(2, '0')}:${hhmm24[2]}`;
  }

  const ampm = trimmed.match(/^(\d{1,2})(?::([0-5]\d))?\s*(am|pm)$/i);
  if (ampm) {
    let hour = Number(ampm[1]);
    const mins = ampm[2] ?? '00';
    const period = ampm[3].toLowerCase();
    if (hour >= 1 && hour <= 12) {
      if (period === 'pm' && hour !== 12) hour += 12;
      if (period === 'am' && hour === 12) hour = 0;
      return `${String(hour).padStart(2, '0')}:${mins}`;
    }
  }

  return trimmed.slice(0, 40);
}

/**
 * Returns 0 (Sunday) .. 6 (Saturday) for a valid ISO date YYYY-MM-DD in UTC.
 */
export function getIsoWeekday(isoDate: string): number | null {
  if (!ISO_DATE_RE.test(isoDate)) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() + 1 !== m ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return dt.getUTCDay();
}

export function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() + 1 === month &&
    dt.getUTCDate() === day
  );
}

export function toIsoDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function formatRosterDateFriendly(isoDate: string): string {
  if (!ISO_DATE_RE.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  const wd = getIsoWeekday(isoDate);
  const dayName = wd !== null ? DAY_NAMES[wd] : '';
  const monthName = MONTH_NAMES[m - 1] ?? '';
  return `${dayName} ${d} ${monthName}${y ? ` ${y}` : ''}`.trim();
}

/**
 * Links an ISO date (and optional group/text hint) to the church service & setup deadline.
 * Sunday -> The Experience (09:00, setup Sat 15:00)
 * Tuesday -> Believer's Equip (16:00, setup Tue 14:00)
 * Saturday / Rehearsal -> Saturday Rehearsal (16:30, setup Sat 15:00)
 */
export function resolveServiceForDate(
  isoDate: string,
  services: readonly ServiceSchedule[] = DEFAULT_SERVICES,
  hintText = '',
): {
  serviceName: string;
  serviceTime: string;
  setupTime: string;
  setupDayLabel: string;
  packingTime: string;
  eventType: RosterEventType;
} {
  const activeServices = services.length > 0 ? services : DEFAULT_SERVICES;
  const hintLower = hintText.toLowerCase();

  if (/\brehearsal\b/.test(hintLower)) {
    const rehearsal =
      activeServices.find((s) => s.id === 'rehearsal' || /rehearsal/i.test(s.name)) ??
      DEFAULT_SERVICES[2];
    return {
      serviceName: rehearsal.name,
      serviceTime: rehearsal.startTime,
      setupTime: rehearsal.setupTime,
      setupDayLabel: `${DAY_NAMES[rehearsal.setupDayOfWeek]} ${formatTime12Hour(rehearsal.setupTime)}`,
      packingTime: shiftTimeMinutes(rehearsal.setupTime, -90),
      eventType: 'rehearsal',
    };
  }

  const weekday = getIsoWeekday(isoDate);
  if (weekday !== null) {
    const matched = activeServices.find((s) => s.isActive && s.dayOfWeek === weekday);
    if (matched) {
      const isRehearsal = matched.id === 'rehearsal' || /rehearsal/i.test(matched.name);
      return {
        serviceName: matched.name,
        serviceTime: matched.startTime,
        setupTime: matched.setupTime,
        setupDayLabel: `${DAY_NAMES[matched.setupDayOfWeek]} ${formatTime12Hour(matched.setupTime)}`,
        packingTime: shiftTimeMinutes(matched.setupTime, -90),
        eventType: isRehearsal ? 'rehearsal' : 'service',
      };
    }
  }

  if (weekday === 0) {
    return {
      serviceName: 'The Experience',
      serviceTime: '09:00',
      setupTime: '15:00',
      setupDayLabel: 'Saturday 3:00 PM',
      packingTime: '13:30',
      eventType: 'service',
    };
  }
  if (weekday === 2) {
    return {
      serviceName: "Believer's Equip",
      serviceTime: '16:00',
      setupTime: '14:00',
      setupDayLabel: 'Tuesday 2:00 PM',
      packingTime: '12:30',
      eventType: 'service',
    };
  }
  return {
    serviceName: weekday !== null ? `${DAY_NAMES[weekday]} Service` : 'Special Service',
    serviceTime: '16:00',
    setupTime: '14:00',
    setupDayLabel: weekday !== null ? `${DAY_NAMES[weekday]} 2:00 PM` : '2:00 PM',
    packingTime: '12:30',
    eventType: 'service',
  };
}

function shiftTimeMinutes(hhmm: string, deltaMinutes: number): string {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm);
  if (!match) return '13:30';
  const total = Math.max(0, Math.min(23 * 60 + 59, Number(match[1]) * 60 + Number(match[2]) + deltaMinutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Matches a raw member name from a pasted or uploaded roster against existing accounts.
 * Ignores titles (Brother/Sister/Bro/Sis/Pastor/etc.) and case, checks preferred/display name
 * and full name, prefers the chosen unit, and supports fuzzy spelling tolerance.
 */
export function matchMemberAccount(
  rawName: string,
  directory: readonly UserProfile[],
  preferredUnitId?: AssignableUnitId,
  memberDetailsByUid?: Record<string, MemberDetails>,
): {
  uid: string;
  displayName: string;
  photoURL: string;
  confidence: 'exact' | 'partial' | 'unmatched';
  scorePercent: number;
} {
  const cleaned = stripTitleForMatching(rawName);
  if (!cleaned || OPEN_SLOT_TOKENS.has(cleaned)) {
    return { uid: '', displayName: '', photoURL: '', confidence: 'unmatched', scorePercent: 0 };
  }

  const activeDirectory = directory.filter((m) => m.isActive !== false);

  const getNamesForMember = (m: UserProfile): string[] => {
    const names = [m.displayName];
    if (m.memberCode) names.push(m.memberCode);
    const details = memberDetailsByUid?.[m.uid];
    if (details?.preferredName) {
      names.push(details.preferredName);
    }
    return names.map((n) => stripTitleForMatching(n)).filter(Boolean);
  };

  // 1. Exact case-insensitive match (title-stripped)
  const exactMatches = activeDirectory.filter((m) => {
    const names = getNamesForMember(m);
    return (
      names.includes(cleaned) ||
      m.memberCode.trim().toLowerCase() === cleaned
    );
  });
  if (exactMatches.length > 0) {
    const unitMatch = preferredUnitId
      ? exactMatches.find((m) => m.unitId === preferredUnitId)
      : undefined;
    const chosen = unitMatch ?? exactMatches[0];
    return {
      uid: chosen.uid,
      displayName: chosen.displayName,
      photoURL: chosen.photoURL || '',
      confidence: 'exact',
      scorePercent: 100,
    };
  }

  // 2. Token + Fuzzy Levenshtein matching (handles first-name-only like "Justin" -> "Justin Okoro"
  //    and minor typos like "Shemilore" -> "Semilore" or "Olamilekon" -> "Olamilekan")
  const queryTokens = cleaned.split(' ').filter((t) => t.length >= 2);
  let bestScore = 0;
  let bestRatio = 0;
  let bestCandidate: UserProfile | null = null;

  for (const member of activeDirectory) {
    const candidateNames = getNamesForMember(member);
    for (const memberCleaned of candidateNames) {
      const memberTokens = memberCleaned.split(' ').filter((t) => t.length >= 2);
      if (memberTokens.length === 0) continue;

      let score = 0;
      let matchedQueryTokens = 0;
      let sumTokenSim = 0;

      // Whole string fuzzy similarity
      const wholeSim = tokenFuzzySimilarity(cleaned, memberCleaned);
      if (wholeSim >= 0.85) {
        score += 4.5 * wholeSim;
      } else if (memberCleaned.includes(cleaned) || cleaned.includes(memberCleaned)) {
        score += 3.2;
      }

      for (const qt of queryTokens) {
        let tokenBest = 0;
        for (const mt of memberTokens) {
          const sim = tokenFuzzySimilarity(qt, mt);
          if (sim > tokenBest) tokenBest = sim;
        }
        if (tokenBest >= 0.78) {
          matchedQueryTokens += 1;
          sumTokenSim += tokenBest;
          score += 2.2 * tokenBest;
        }
      }

      // Require every query token (or at least majority for multi-word names) to match well
      const coverage = queryTokens.length > 0 ? matchedQueryTokens / queryTokens.length : 0;
      if (matchedQueryTokens === 0 && wholeSim < 0.8) continue;
      if (queryTokens.length >= 2 && coverage < 0.5 && wholeSim < 0.8) continue;

      const unitBonus = preferredUnitId && member.unitId === preferredUnitId ? 1.4 : 0;
      const totalScore = score + unitBonus;
      const avgSim =
        matchedQueryTokens > 0 ? sumTokenSim / matchedQueryTokens : wholeSim;

      if (totalScore > bestScore) {
        bestScore = totalScore;
        bestRatio = Math.min(0.96, Math.max(avgSim, wholeSim));
        bestCandidate = member;
      }
    }
  }

  if (bestCandidate && bestScore >= 1.7) {
    const pct = Math.max(72, Math.min(96, Math.round(bestRatio * 100)));
    return {
      uid: bestCandidate.uid,
      displayName: bestCandidate.displayName,
      photoURL: bestCandidate.photoURL || '',
      confidence: pct >= 94 ? 'exact' : 'partial',
      scorePercent: pct,
    };
  }

  const extracted = extractPersonTitle(rawName);
  return {
    uid: '',
    displayName: extracted.display.slice(0, 100),
    photoURL: '',
    confidence: 'unmatched',
    scorePercent: 0,
  };
}

/**
 * Finds placeholder roster entries (assignedUserId === '') that match a newly signed-in member's name or email.
 */
export function findAutoLinkableRosterEntries(
  user: Pick<UserProfile, 'uid' | 'displayName' | 'unitId'>,
  email: string | undefined,
  rosterEntries: readonly RosterEntry[],
): RosterEntry[] {
  const userNorm = stripTitleForMatching(user.displayName);
  const emailLocal = (email ?? '').split('@')[0]?.toLowerCase().replace(/[^a-z0-9]/g, '') ?? '';
  if (!userNorm) return [];

  return rosterEntries.filter((entry) => {
    if (entry.assignedUserId.trim()) return false;
    const entryNorm = stripTitleForMatching(entry.assignedUserName);
    if (!entryNorm || OPEN_SLOT_TOKENS.has(entryNorm)) return false;

    if (entryNorm === userNorm) return true;
    const sim = tokenFuzzySimilarity(entryNorm, userNorm);
    if (sim >= 0.88) return true;

    const entryTokens = entryNorm.split(' ').filter((t) => t.length >= 3);
    const userTokens = userNorm.split(' ').filter((t) => t.length >= 3);
    if (
      entryTokens.length > 0 &&
      entryTokens.every((et) => userTokens.some((ut) => tokenFuzzySimilarity(et, ut) >= 0.86))
    ) {
      return true;
    }

    if (emailLocal.length >= 4 && entryNorm.replace(/\s+/g, '') === emailLocal) {
      return true;
    }
    return false;
  });
}

// ---------------------------------------------------------------------------
// Heading, Group Heading, Date Line & Person Line Parsers (Rule-Based Engine)
// ---------------------------------------------------------------------------

interface ParsedHeadingInfo {
  titleLine: string;
  titleKind: 'unit' | 'duty_role' | 'unknown';
  detectedUnitId: AssignableUnitId;
  detectedDutyRoleName: string;
  detectedDutyTypeId: string;
  detectedDutyTypeName: string;
  month: number | null;
  year: number | null;
}

function toTitleCase(input: string): string {
  return input
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

function parseMonthYearFromText(text: string): { month: number | null; year: number | null } {
  const lower = text.toLowerCase();
  let month: number | null = null;
  for (const [key, num] of Object.entries(MONTH_MAP)) {
    const re = new RegExp(`\\b${key}\\b`, 'i');
    if (re.test(lower)) {
      month = num;
      break;
    }
  }
  const yearMatch = /\b(20[2-9]\d)\b/.exec(text);
  const year = yearMatch ? Number(yearMatch[1]) : null;
  return { month, year };
}

function detectKnownDutyTypeFromTitle(
  cleaned: string,
  unitSlug: AssignableUnitId,
  dutyTypes: readonly DutyType[] = [],
): { dutyTypeId: string; dutyTypeName: string; unitId: AssignableUnitId } | null {
  const lower = cleaned.toLowerCase();
  if (/time\s*stamp/i.test(lower)) {
    return {
      dutyTypeId: DUTY_TYPE_ID_TIMESTAMPS,
      dutyTypeName: 'Timestamps',
      unitId: 'audio-editing',
    };
  }
  if (/quality\s*control|\bqc\b.*(listening|roster|schedule|rota)/i.test(lower) || unitSlug === 'quality-control') {
    return {
      dutyTypeId: DUTY_TYPE_ID_QC_LISTENING,
      dutyTypeName: 'QC Listening',
      unitId: 'quality-control',
    };
  }
  if (/audio\s*edit/i.test(lower) || unitSlug === 'audio-editing') {
    return {
      dutyTypeId: DUTY_TYPE_ID_AUDIO_EDITOR,
      dutyTypeName: 'Audio Editor',
      unitId: 'audio-editing',
    };
  }
  if (/\bpacking\b/i.test(lower)) {
    return {
      dutyTypeId: DUTY_TYPE_ID_PACKING,
      dutyTypeName: 'Packing',
      unitId: unitSlug || '',
    };
  }
  for (const dt of dutyTypes) {
    if (dt.name && lower.includes(dt.name.toLowerCase())) {
      return {
        dutyTypeId: dt.id,
        dutyTypeName: dt.name,
        unitId: dt.unitId === 'all' ? unitSlug : dt.unitId,
      };
    }
  }
  return null;
}

export function parseRosterHeading(
  line: string,
  dutyRoles: readonly DutyRole[] = [],
  dutyTypes: readonly DutyType[] = [],
): ParsedHeadingInfo | null {
  const cleaned = cleanRosterLine(line);
  if (!cleaned) return null;

  const { month, year } = parseMonthYearFromText(cleaned);
  const hasRosterWord = /\b(roster|schedule|rota|duty\s+list)\b/i.test(cleaned);
  const unitSlug = resolveUnitSlug(cleaned);

  // Must look like a heading (has "roster"/"schedule", or has month+year, or matches a unit name with month)
  if (!hasRosterWord && !(month && (year || unitSlug))) {
    return null;
  }

  // Extract subject before "roster" or before dash/month
  const beforeDash = cleaned
    .split(/\s*[-–—:|]\s*/)[0]
    ?.replace(/\b(roster|schedule|rota|duty\s+list)\b/gi, '')
    .replace(
      /\b(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec)\b/gi,
      '',
    )
    .replace(/\b20[2-9]\d\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const knownDuty = detectKnownDutyTypeFromTitle(cleaned, unitSlug, dutyTypes);

  if (unitSlug) {
    return {
      titleLine: cleaned,
      titleKind: 'unit',
      detectedUnitId: unitSlug,
      detectedDutyRoleName: knownDuty?.dutyTypeName ?? '',
      detectedDutyTypeId: knownDuty?.dutyTypeId ?? '',
      detectedDutyTypeName: knownDuty?.dutyTypeName ?? '',
      month,
      year,
    };
  }

  if (knownDuty) {
    return {
      titleLine: cleaned,
      titleKind: 'duty_role',
      detectedUnitId: knownDuty.unitId,
      detectedDutyRoleName: knownDuty.dutyTypeName,
      detectedDutyTypeId: knownDuty.dutyTypeId,
      detectedDutyTypeName: knownDuty.dutyTypeName,
      month,
      year,
    };
  }

  // Check if subject matches an existing DutyRole or names a custom duty
  if (beforeDash && beforeDash.length >= 2) {
    const matchedRole = dutyRoles.find(
      (r) => r.name.trim().toLowerCase() === beforeDash.toLowerCase(),
    );
    return {
      titleLine: cleaned,
      titleKind: 'duty_role',
      detectedUnitId: matchedRole?.unitId ?? '',
      detectedDutyRoleName: matchedRole?.name ?? toTitleCase(beforeDash),
      detectedDutyTypeId: '',
      detectedDutyTypeName: '',
      month,
      year,
    };
  }

  return {
    titleLine: cleaned,
    titleKind: 'unknown',
    detectedUnitId: '',
    detectedDutyRoleName: '',
    detectedDutyTypeId: '',
    detectedDutyTypeName: '',
    month,
    year,
  };
}

interface ParsedGroupHeading {
  label: string;
  weekday: number | null; // 0..6
  isRehearsal: boolean;
}

/**
 * Recognises weekday/event group headings like "*Sundays*", "Tuesdays", "SUNDAY SERVICES:", "Rehearsals".
 */
export function parseGroupHeading(rawLine: string): ParsedGroupHeading | null {
  const cleaned = cleanRosterLine(rawLine).replace(/:$/, '').trim();
  if (!cleaned || cleaned.length > 48) return null;
  // Must NOT contain a digit (date lines have day numbers)
  if (/\d/.test(cleaned)) return null;

  const lower = cleaned.toLowerCase();

  if (/^(saturday\s+)?rehearsals?(\s+schedule)?$/i.test(lower)) {
    return { label: 'Rehearsals', weekday: 6, isRehearsal: true };
  }

  const groupRe =
    /^(sundays?|sun|mondays?|mon|tuesdays?|tues|tue|wednesdays?|weds|wed|thursdays?|thurs|thur|thu|fridays?|fri|saturdays?|sat)(?:\s+(?:services?|meetings?|equip|experience|rosters?|sessions?|fellowships?|rehearsals?))?$/i;
  const m = groupRe.exec(lower);
  if (!m) return null;

  const wd = WEEKDAY_MAP[m[1].toLowerCase()];
  if (wd === undefined) return null;

  const isRehearsal = /rehearsal/i.test(lower);
  const label = isRehearsal
    ? 'Rehearsals'
    : `${DAY_NAMES[wd]}s`;

  return { label, weekday: wd, isRehearsal };
}

interface ParsedDateLine {
  isoDate: string;
  day: number;
  month: number;
  year: number;
  explicitWeekday: number | null;
  inlineRemainder: string;
  isRehearsalHint: boolean;
}

const WEEKDAY_PATTERN =
  '(?:sunday|sundays|sun|monday|mondays|mon|tuesday|tuesdays|tues|tue|wednesday|wednesdays|weds|wed|thursday|thursdays|thurs|thur|thu|friday|fridays|fri|saturday|saturdays|sat)';
const MONTH_PATTERN =
  '(?:january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec)';

/**
 * Parses weekday-first, date-first, date-only, numeric DD/MM, and inline date+names lines.
 */
export function parseDateLine(
  rawLine: string,
  defaultMonth: number,
  defaultYear: number,
): ParsedDateLine | null {
  const cleaned = cleanRosterLine(rawLine);
  if (!cleaned) return null;

  const isRehearsalHint = /\brehearsal\b/i.test(cleaned);

  // Split inline remainder if line has ":" or " - " AFTER a date segment (e.g. "Sunday 20th: Brother X and Sister Y")
  // Try multiple date patterns anchored at the start of the line.

  // Pattern A: Optional weekday + Day(ordinal) + Month + optional Year [+ optional remainder]
  // Examples: "Tuesday 1st December", "Sunday, 6th December", "6th December", "6 Dec", "6th Dec 2026: Bro X"
  const patDayMonth = new RegExp(
    `^(?:(${WEEKDAY_PATTERN})\\.?[\\s,]+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTH_PATTERN})\\.?(?:[\\s,]+(20[2-9]\\d))?(?:\\s*\\((${WEEKDAY_PATTERN})\\.?\\))?(?:\\s*[:\\-–—]\\s*(.+)|\\s+(.+))?$`,
    'i',
  );
  const mA = patDayMonth.exec(cleaned);
  if (mA) {
    const wdRaw = (mA[1] || mA[5] || '').toLowerCase();
    const day = Number(mA[2]);
    const month = MONTH_MAP[mA[3].toLowerCase()];
    const year = mA[4] ? Number(mA[4]) : defaultYear;
    const remainder = (mA[6] || mA[7] || '').trim();
    if (month && isValidCalendarDate(year, month, day)) {
      return {
        isoDate: toIsoDate(year, month, day),
        day,
        month,
        year,
        explicitWeekday: wdRaw ? (WEEKDAY_MAP[wdRaw] ?? null) : null,
        inlineRemainder: remainder,
        isRehearsalHint,
      };
    }
  }

  // Pattern B: Optional weekday + Month + Day(ordinal) + optional Year [+ remainder]
  // Examples: "Dec 6", "December 6th", "Sunday Dec 13: Sister Ada"
  const patMonthDay = new RegExp(
    `^(?:(${WEEKDAY_PATTERN})\\.?[\\s,]+)?(${MONTH_PATTERN})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:[\\s,]+(20[2-9]\\d))?(?:\\s*[:\\-–—]\\s*(.+)|\\s+(.+))?$`,
    'i',
  );
  const mB = patMonthDay.exec(cleaned);
  if (mB) {
    const wdRaw = (mB[1] || '').toLowerCase();
    const month = MONTH_MAP[mB[2].toLowerCase()];
    const day = Number(mB[3]);
    const year = mB[4] ? Number(mB[4]) : defaultYear;
    const remainder = (mB[5] || mB[6] || '').trim();
    if (month && isValidCalendarDate(year, month, day)) {
      return {
        isoDate: toIsoDate(year, month, day),
        day,
        month,
        year,
        explicitWeekday: wdRaw ? (WEEKDAY_MAP[wdRaw] ?? null) : null,
        inlineRemainder: remainder,
        isRehearsalHint,
      };
    }
  }

  // Pattern C: Optional weekday + Numeric DD/MM or DD/MM/YYYY or YYYY-MM-DD [+ remainder]
  // Examples: "6/12", "06/12/2026", "Sun 6/12: Bro Justin", "2026-12-06 - Sis Ada"
  const patIso = new RegExp(
    `^(?:(${WEEKDAY_PATTERN})\\.?[\\s,]+)?(20[2-9]\\d)-(\\d{1,2})-(\\d{1,2})(?:\\s*[:\\-–—]\\s*(.+)|\\s+(.+))?$`,
    'i',
  );
  const mIso = patIso.exec(cleaned);
  if (mIso) {
    const wdRaw = (mIso[1] || '').toLowerCase();
    const year = Number(mIso[2]);
    const month = Number(mIso[3]);
    const day = Number(mIso[4]);
    const remainder = (mIso[5] || mIso[6] || '').trim();
    if (isValidCalendarDate(year, month, day)) {
      return {
        isoDate: toIsoDate(year, month, day),
        day,
        month,
        year,
        explicitWeekday: wdRaw ? (WEEKDAY_MAP[wdRaw] ?? null) : null,
        inlineRemainder: remainder,
        isRehearsalHint,
      };
    }
  }

  const patSlash = new RegExp(
    `^(?:(${WEEKDAY_PATTERN})\\.?[\\s,]+)?(\\d{1,2})[/-](\\d{1,2})(?:[/-](20[2-9]\\d|\\d{2}))?(?:\\s*[:\\-–—]\\s*(.+)|\\s+(.+))?$`,
    'i',
  );
  const mSlash = patSlash.exec(cleaned);
  if (mSlash) {
    const wdRaw = (mSlash[1] || '').toLowerCase();
    const first = Number(mSlash[2]);
    const second = Number(mSlash[3]);
    const year = mSlash[4]
      ? mSlash[4].length === 2
        ? 2000 + Number(mSlash[4])
        : Number(mSlash[4])
      : defaultYear;
    const remainder = (mSlash[5] || mSlash[6] || '').trim();
    // DD/MM preferred (Nigeria/UK church convention), fall back to MM/DD only if second > 12
    const day = second <= 12 ? first : second;
    const month = second <= 12 ? second : first;
    if (isValidCalendarDate(year, month, day)) {
      return {
        isoDate: toIsoDate(year, month, day),
        day,
        month,
        year,
        explicitWeekday: wdRaw ? (WEEKDAY_MAP[wdRaw] ?? null) : null,
        inlineRemainder: remainder,
        isRehearsalHint,
      };
    }
  }

  // Pattern D: Weekday + ordinal day without repeating month (infers month & year from title)
  // Examples: "Sunday 20th: Brother X and Sister Y", "Tuesday 15th", "Sun, 20th"
  const patWdDay = new RegExp(
    `^(${WEEKDAY_PATTERN})\\.?[\\s,]+(\\d{1,2})(?:st|nd|rd|th)?(?:\\s*[:\\-–—]\\s*(.+)|\\s+(.+))?$`,
    'i',
  );
  const mWd = patWdDay.exec(cleaned);
  if (mWd) {
    const wdRaw = mWd[1].toLowerCase();
    const day = Number(mWd[2]);
    const remainder = (mWd[3] || mWd[4] || '').trim();
    if (isValidCalendarDate(defaultYear, defaultMonth, day)) {
      return {
        isoDate: toIsoDate(defaultYear, defaultMonth, day),
        day,
        month: defaultMonth,
        year: defaultYear,
        explicitWeekday: WEEKDAY_MAP[wdRaw] ?? null,
        inlineRemainder: remainder,
        isRehearsalHint,
      };
    }
  }

  // Pattern E: Bare ordinal day under a heading (e.g. "13th: Bro Justin" or "6th")
  const patBareOrdinal = /^(\d{1,2})(?:st|nd|rd|th)(?:\s*[:\-–—]\s*(.+))?$/i;
  const mBare = patBareOrdinal.exec(cleaned);
  if (mBare) {
    const day = Number(mBare[1]);
    const remainder = (mBare[2] || '').trim();
    if (isValidCalendarDate(defaultYear, defaultMonth, day)) {
      return {
        isoDate: toIsoDate(defaultYear, defaultMonth, day),
        day,
        month: defaultMonth,
        year: defaultYear,
        explicitWeekday: null,
        inlineRemainder: remainder,
        isRehearsalHint,
      };
    }
  }

  return null;
}

/**
 * Detects a standalone Online / Onsite mode subheading (used in Quality Control rosters).
 */
export function parseModeHeading(rawLine: string): DutyActiveMode | null {
  const cleaned = cleanRosterLine(rawLine).replace(/:$/, '').trim().toLowerCase();
  if (!cleaned || cleaned.length > 36 || /\d/.test(cleaned)) return null;
  if (/^online(\s+(qc|listening|listeners?|team|shift|mode))?$/i.test(cleaned)) {
    return 'online';
  }
  if (/^on[-\s]?site(\s+(qc|listening|listeners?|team|shift|mode))?$/i.test(cleaned)) {
    return 'onsite';
  }
  return null;
}

interface ParsedPersonAssignment {
  personTitle: string;
  personName: string;
  displayName: string;
  roleOverride: string;
  modeOverride?: DutyActiveMode;
  isOpenSlot: boolean;
}

/**
 * Splits a person line on commas, "and", "&", "/", ";" and extracts titles and optional roles:
 * - "Brother Justin (Editor)" -> role "Editor", person "Brother Justin"
 * - "Console: Sister Ada" -> role "Console", person "Sister Ada"
 * - "Bro X and Sis Y" -> 2 separate assignments
 * - "TBA" / "Open" -> open slot
 */
export function parsePersonLine(rawLine: string): ParsedPersonAssignment[] {
  const cleaned = cleanRosterLine(rawLine);
  if (!cleaned) return [];

  // Check for "Role: Person(s)" prefix (making sure prefix isn't a title like "Bro:")
  let sharedRolePrefix = '';
  let body = cleaned;
  const colonIdx = cleaned.indexOf(':');
  if (colonIdx > 1 && colonIdx < 36) {
    const left = cleaned.slice(0, colonIdx).trim();
    const right = cleaned.slice(colonIdx + 1).trim();
    const leftLower = left.toLowerCase();
    if (right && !TITLE_MAP[leftLower] && !/\d/.test(left)) {
      sharedRolePrefix = left;
      body = right;
    }
  }

  // Split multiple names on ",", " and ", "&", "/", ";" (not inside parentheses)
  const rawSegments: string[] = [];
  let depth = 0;
  let buffer = '';
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];
    if (ch === '(') depth += 1;
    if (ch === ')') depth = Math.max(0, depth - 1);
    if (depth === 0 && (ch === ',' || ch === '&' || ch === '/' || ch === ';')) {
      if (buffer.trim()) rawSegments.push(buffer.trim());
      buffer = '';
      continue;
    }
    buffer += ch;
  }
  if (buffer.trim()) rawSegments.push(buffer.trim());

  // Further split each segment on standalone " and " (case-insensitive) outside parens
  const segments: string[] = [];
  for (const seg of rawSegments) {
    const parts = seg.split(/\s+and\s+/i).map((p) => p.trim()).filter(Boolean);
    segments.push(...parts);
  }

  const results: ParsedPersonAssignment[] = [];

  for (const seg of segments) {
    let segmentText = seg.trim();
    if (!segmentText) continue;

    let roleOverride = sharedRolePrefix;
    let modeOverride: DutyActiveMode | undefined;

    if (/^online$/i.test(roleOverride)) {
      modeOverride = 'online';
      roleOverride = '';
    } else if (/^on[-\s]?site$/i.test(roleOverride)) {
      modeOverride = 'onsite';
      roleOverride = '';
    }

    // Extract parenthetical role or mode: "Brother Justin (Editor)" or "Sister Ada (Online)"
    const parenMatch = /^(.+?)\s*\(([^()]{2,48})\)\s*$/.exec(segmentText);
    if (parenMatch) {
      segmentText = parenMatch[1].trim();
      const inside = parenMatch[2].trim();
      if (/^online$/i.test(inside)) {
        modeOverride = 'online';
      } else if (/^on[-\s]?site$/i.test(inside)) {
        modeOverride = 'onsite';
      } else {
        roleOverride = inside;
      }
    } else {
      // Extract trailing dash role or mode: "Brother Justin - Editor" / "Sister Ada - Onsite"
      const dashMatch = /^(.+?)\s+[-–—]\s+([A-Za-z][A-Za-z0-9\s/&\-]{1,40})$/.exec(segmentText);
      if (dashMatch) {
        segmentText = dashMatch[1].trim();
        const trailing = dashMatch[2].trim();
        if (/^online$/i.test(trailing)) {
          modeOverride = 'online';
        } else if (/^on[-\s]?site$/i.test(trailing)) {
          modeOverride = 'onsite';
        } else {
          roleOverride = trailing;
        }
      }
    }

    const strippedLower = segmentText.toLowerCase().replace(/[^a-z/]/g, '');
    if (OPEN_SLOT_TOKENS.has(strippedLower)) {
      results.push({
        personTitle: '',
        personName: 'Unassigned',
        displayName: 'Unassigned',
        roleOverride,
        modeOverride,
        isOpenSlot: true,
      });
      continue;
    }

    const extracted = extractPersonTitle(segmentText);
    if (!extracted.name || extracted.name.length < 2) continue;
    // Skip clearly non-name junk lines containing only numbers/symbols
    if (!/[a-zA-Z]{2,}/.test(extracted.name)) continue;

    results.push({
      personTitle: extracted.title,
      personName: extracted.name,
      displayName: extracted.display,
      roleOverride,
      modeOverride,
      isOpenSlot: false,
    });
  }

  return results;
}

/**
 * Computes all Sunday (The Experience) and Tuesday (Believer's Equip) service dates
 * in a given month/year that do not yet have any assigned entry in `rows`.
 */
export function computeUnassignedMonthServices(
  year: number,
  month: number,
  rows: readonly Pick<ParsedRosterDraftRow, 'date' | 'assignedUserName' | 'isOpenSlot'>[],
  services: readonly ServiceSchedule[] = DEFAULT_SERVICES,
): UnassignedMonthService[] {
  if (!year || !month || month < 1 || month > 12) return [];
  const coveredDates = new Set(
    rows
      .filter(
        (r) =>
          ISO_DATE_RE.test(r.date) &&
          !r.isOpenSlot &&
          r.assignedUserName.trim().toLowerCase() !== 'unassigned',
      )
      .map((r) => r.date),
  );

  // Use active non-rehearsal church services (default Sunday=0 and Tuesday=2)
  const mainServices = (services.length > 0 ? services : DEFAULT_SERVICES).filter(
    (s) => s.isActive && s.id !== 'rehearsal' && !/rehearsal/i.test(s.name),
  );
  const serviceDays = new Set(
    mainServices.length > 0 ? mainServices.map((s) => s.dayOfWeek) : [0, 2],
  );

  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const missing: UnassignedMonthService[] = [];

  for (let day = 1; day <= daysInMonth; day += 1) {
    const iso = toIsoDate(year, month, day);
    const wd = getIsoWeekday(iso);
    if (wd === null || !serviceDays.has(wd)) continue;
    if (coveredDates.has(iso)) continue;

    const svc = resolveServiceForDate(iso, services);
    missing.push({
      date: iso,
      weekday: DAY_NAMES[wd],
      dayOfWeek: wd,
      serviceName: svc.serviceName,
      serviceTime: svc.serviceTime,
      setupTime: svc.setupTime,
      setupDayLabel: svc.setupDayLabel,
      eventType: svc.eventType,
    });
  }

  return missing;
}

/**
 * Detects soft cross-roster conflicts where a person in the draft is already assigned
 * elsewhere on the same date (another unit or another duty role). Never blocks publishing.
 */
export function detectCrossRosterConflicts(
  draftRows: readonly ParsedRosterDraftRow[],
  existingEntries: readonly RosterEntry[],
  units: readonly MinistryUnit[] = DEFAULT_UNITS,
): CrossRosterConflict[] {
  const conflicts: CrossRosterConflict[] = [];

  for (const row of draftRows) {
    if (!ISO_DATE_RE.test(row.date) || row.isOpenSlot) continue;
    const rowUid = row.assignedUserId.trim();
    const rowNormName = stripTitleForMatching(row.assignedUserName || row.rawMemberName);
    if (!rowUid && !rowNormName) continue;

    const matches = existingEntries.filter((entry) => {
      if (entry.date !== row.date) return false;
      if (entry.confirmationStatus === 'declined') return false;

      const samePerson = rowUid
        ? entry.assignedUserId === rowUid
        : Boolean(rowNormName && stripTitleForMatching(entry.assignedUserName) === rowNormName);
      if (!samePerson) return false;

      const differentUnit = Boolean(row.unitId && entry.unitId !== row.unitId);
      const differentRole =
        entry.dutyRole.trim().toLowerCase() !== row.dutyRole.trim().toLowerCase();
      return differentUnit || differentRole;
    });

    for (const existing of matches) {
      const existingUnitName = getUnitName(existing.unitId, units);
      const shortPerson =
        (row.assignedUserName || row.rawMemberName).split(' ').slice(-1)[0] ||
        row.assignedUserName;
      const firstName = stripTitleForMatching(row.assignedUserName || row.rawMemberName)
        .split(' ')[0];
      const friendlyName = firstName
        ? firstName.charAt(0).toUpperCase() + firstName.slice(1)
        : shortPerson;

      const isDifferentUnit = Boolean(row.unitId && existing.unitId !== row.unitId);
      const placeLabel = isDifferentUnit
        ? existingUnitName
        : `${existing.dutyRole} (${existingUnitName})`;

      conflicts.push({
        id: `cross-${row.tempId}-${existing.id}`,
        rowTempId: row.tempId,
        date: row.date,
        personLabel: row.assignedUserName || row.rawMemberName,
        existingUnitId: existing.unitId,
        existingUnitName,
        existingDutyRole: existing.dutyRole,
        existingServiceName: existing.serviceName,
        message: `${friendlyName} is also on ${placeLabel} that day`,
      });
    }
  }

  return conflicts;
}

/**
 * Recomputes duplicate-same-date, outside-month, weekday mismatch, and unassigned services
 * after any inline edit in the Review Workbench.
 */
export function revalidateParsedRoster(params: {
  rows: readonly ParsedRosterDraftRow[];
  month: number | null;
  year: number | null;
  services?: readonly ServiceSchedule[];
}): {
  rows: ParsedRosterDraftRow[];
  warnings: RosterParseWarning[];
  unassignedServices: UnassignedMonthService[];
} {
  const { month, year, services = DEFAULT_SERVICES } = params;
  const warnings: RosterParseWarning[] = [];

  // Track person appearances per date for duplicate-same-date detection
  const seenPerDate = new Map<string, string[]>();
  for (const r of params.rows) {
    if (!ISO_DATE_RE.test(r.date) || r.isOpenSlot) continue;
    const personKey = r.assignedUserId
      ? `uid:${r.assignedUserId}`
      : `name:${stripTitleForMatching(r.assignedUserName || r.rawMemberName)}`;
    if (!personKey || personKey === 'name:') continue;
    const key = `${r.date}::${personKey}`;
    const list = seenPerDate.get(key) ?? [];
    list.push(r.tempId);
    seenPerDate.set(key, list);
  }

  const duplicateRowIds = new Set<string>();
  for (const [key, ids] of seenPerDate.entries()) {
    if (ids.length > 1) {
      ids.forEach((id) => duplicateRowIds.add(id));
      const sampleRow = params.rows.find((r) => r.tempId === ids[0]);
      warnings.push({
        id: `dup-${key}`,
        kind: 'duplicate_same_date',
        date: sampleRow?.date,
        rowTempId: ids[0],
        message: `${sampleRow?.assignedUserName || sampleRow?.rawMemberName || 'A member'} appears ${ids.length} times on ${formatRosterDateFriendly(sampleRow?.date || '')}.`,
      });
    }
  }

  const updatedRows: ParsedRosterDraftRow[] = params.rows.map((r) => {
    const rowWarnings: string[] = [];

    // Preserve weekday mismatch warning if explicitly flagged on parse and weekday still mismatches
    if (r.expectedWeekday !== undefined && r.expectedWeekday !== null && ISO_DATE_RE.test(r.date)) {
      const actualWd = getIsoWeekday(r.date);
      if (actualWd !== null && actualWd !== r.expectedWeekday) {
        const msg = `${formatRosterDateFriendly(r.date)} is a ${DAY_NAMES[actualWd]}, not ${DAY_NAMES[r.expectedWeekday]}.`;
        rowWarnings.push(msg);
        warnings.push({
          id: `wd-${r.tempId}`,
          kind: 'weekday_mismatch',
          date: r.date,
          rowTempId: r.tempId,
          message: msg,
        });
      }
    }

    if (month && year && ISO_DATE_RE.test(r.date)) {
      const [ry, rm] = r.date.split('-').map(Number);
      if (ry !== year || rm !== month) {
        const msg = `${formatRosterDateFriendly(r.date)} falls outside ${MONTH_NAMES[month - 1]} ${year}.`;
        rowWarnings.push(msg);
        warnings.push({
          id: `oom-${r.tempId}`,
          kind: 'outside_month',
          date: r.date,
          rowTempId: r.tempId,
          message: msg,
        });
      }
    }

    if (duplicateRowIds.has(r.tempId)) {
      rowWarnings.push('Appears twice on this date');
    }

    return {
      ...r,
      validationWarnings: rowWarnings,
    };
  });

  // Derive target month/year if not explicitly provided
  let effMonth = month;
  let effYear = year;
  if ((!effMonth || !effYear) && updatedRows.length > 0) {
    const firstValid = updatedRows.find((r) => ISO_DATE_RE.test(r.date));
    if (firstValid) {
      const [y, m] = firstValid.date.split('-').map(Number);
      effYear = effYear ?? y;
      effMonth = effMonth ?? m;
    }
  }

  const unassignedServices =
    effYear && effMonth
      ? computeUnassignedMonthServices(effYear, effMonth, updatedRows, services)
      : [];

  return { rows: updatedRows, warnings, unassignedServices };
}

/**
 * Deterministic, rule-based roster parser supporting:
 * - Unit headings ("AUDIO EDITING ROSTER – DECEMBER 2026") & Duty headings ("TIME STAMP ROSTER – DEC 2026")
 * - Weekday group headings ("*Sundays*", "Tuesdays", "SUNDAY SERVICES", "Rehearsals")
 * - Date-only lines ("6th December", "6 Dec", "6/12", "Dec 6"), weekday-first, date-first, ordinals
 * - Multiple names per date (commas, "and", "&", "/", newlines) + inline "Sunday 20th: Bro X and Sis Y"
 * - Title normalization (Bro -> Brother, Sis -> Sister, Pst -> Pastor, Dcn -> Deacon, Min -> Minister, etc.)
 * - Optional inline roles ("Brother Justin (Editor)" or "Console: Sister Ada") + "TBA" / "Open"
 * - WhatsApp formatting cleanup (*, _, ~, emojis, decorative lines)
 * - Validation (weekday mismatch, outside month, duplicate same date) & unassigned monthly services
 */
export function parsePastedRosterText(params: {
  text: string;
  directory: readonly UserProfile[];
  memberDetailsByUid?: Record<string, MemberDetails>;
  services?: readonly ServiceSchedule[];
  units?: readonly MinistryUnit[];
  dutyRoles?: readonly DutyRole[];
  dutyTypes?: readonly DutyType[];
  selectedUnitId?: AssignableUnitId;
  lockedUnitId?: UnitSlug | null;
  referenceDate?: Date;
}): PastedRosterParseResult {
  const {
    text,
    directory,
    memberDetailsByUid,
    services = DEFAULT_SERVICES,
    units = DEFAULT_UNITS,
    dutyRoles = [],
    dutyTypes = [],
    selectedUnitId = '',
    lockedUnitId = null,
    referenceDate = new Date(),
  } = params;

  const rawLines = text.split(/\r?\n/);

  let titleLine = '';
  let titleKind: 'unit' | 'duty_role' | 'unknown' = 'unknown';
  let detectedUnitId: AssignableUnitId = lockedUnitId || selectedUnitId || '';
  let detectedDutyRoleName = '';
  let detectedDutyTypeId = '';
  let detectedDutyTypeName = '';
  let month: number | null = null;
  let year: number | null = null;

  // Pass 1: Scan first few non-empty lines for heading
  let headingLineIndex = -1;
  for (let i = 0; i < Math.min(rawLines.length, 6); i += 1) {
    if (isDecorativeLine(rawLines[i])) continue;
    const heading = parseRosterHeading(rawLines[i], dutyRoles, dutyTypes);
    if (heading) {
      headingLineIndex = i;
      titleLine = heading.titleLine;
      titleKind = heading.titleKind;
      if (!lockedUnitId && heading.detectedUnitId) {
        detectedUnitId = heading.detectedUnitId;
      }
      if (heading.detectedDutyRoleName) {
        detectedDutyRoleName = heading.detectedDutyRoleName;
      }
      if (heading.detectedDutyTypeId) {
        detectedDutyTypeId = heading.detectedDutyTypeId;
        detectedDutyTypeName = heading.detectedDutyTypeName;
      }
      month = heading.month;
      year = heading.year;
      break;
    }
    // Stop scanning heading if we already hit a group heading, mode heading, or date line
    if (parseGroupHeading(rawLines[i]) || parseModeHeading(rawLines[i])) break;
    if (parseDateLine(rawLines[i], referenceDate.getUTCMonth() + 1, referenceDate.getUTCFullYear())) {
      break;
    }
  }

  const effectiveUnitId: AssignableUnitId = lockedUnitId || detectedUnitId || selectedUnitId || '';
  const defaultMonth = month ?? referenceDate.getUTCMonth() + 1;
  const defaultYear = year ?? referenceDate.getUTCFullYear();
  const unitMeta = units.find((u) => u.id === effectiveUnitId) ?? DEFAULT_UNITS.find((u) => u.id === effectiveUnitId);

  const defaultDutyName =
    detectedDutyTypeName ||
    detectedDutyRoleName ||
    (effectiveUnitId ? `${getUnitName(effectiveUnitId, units)} Duty` : 'Unit Duty');

  let currentGroup: ParsedGroupHeading | null = null;
  let currentMode: DutyActiveMode | undefined =
    detectedDutyTypeId === DUTY_TYPE_ID_AUDIO_EDITOR
      ? 'online'
      : detectedDutyTypeId === DUTY_TYPE_ID_TIMESTAMPS
        ? 'onsite'
        : undefined;
  let currentDateCtx: {
    isoDate: string;
    expectedWeekday: number | null;
    groupLabel: string;
    isRehearsal: boolean;
  } | null = null;

  const groupLabelsOrder: string[] = [];
  const rawBuiltRows: ParsedRosterDraftRow[] = [];
  const unreadableLines: UnreadableRosterLine[] = [];

  const pushAssignmentsForDate = (
    dateCtx: NonNullable<typeof currentDateCtx>,
    assignments: ParsedPersonAssignment[],
    sourceLine: string,
  ) => {
    const svc = resolveServiceForDate(
      dateCtx.isoDate,
      services,
      dateCtx.isRehearsal ? 'rehearsal' : dateCtx.groupLabel,
    );

    for (const person of assignments) {
      const rowUnit: AssignableUnitId =
        lockedUnitId ||
        resolveUnitSlug(person.roleOverride) ||
        effectiveUnitId;

      const resolvedRole = person.roleOverride
        ? person.roleOverride
        : detectedDutyTypeName ||
          detectedDutyRoleName ||
          (rowUnit
            ? dutyRoles.find((r) => r.unitId === rowUnit)?.name ??
              `${getUnitName(rowUnit, units)} Duty`
            : defaultDutyName);

      let rowDutyTypeId = detectedDutyTypeId;
      if (!rowDutyTypeId) {
        if (/time\s*stamp/i.test(resolvedRole)) rowDutyTypeId = DUTY_TYPE_ID_TIMESTAMPS;
        else if (/\b(qc|quality\s*control|listening)\b/i.test(resolvedRole))
          rowDutyTypeId = DUTY_TYPE_ID_QC_LISTENING;
        else if (/\b(audio\s*edit|editor)\b/i.test(resolvedRole))
          rowDutyTypeId = DUTY_TYPE_ID_AUDIO_EDITOR;
        else if (/\bpack(ing)?\b/i.test(resolvedRole)) rowDutyTypeId = DUTY_TYPE_ID_PACKING;
      }

      const rowMode: DutyActiveMode | undefined =
        person.modeOverride ??
        currentMode ??
        (rowDutyTypeId === DUTY_TYPE_ID_AUDIO_EDITOR
          ? 'online'
          : rowDutyTypeId === DUTY_TYPE_ID_TIMESTAMPS
            ? 'onsite'
            : undefined);

      const matched = person.isOpenSlot
        ? { uid: '', displayName: 'Unassigned', photoURL: '', confidence: 'unmatched' as const, scorePercent: 0 }
        : matchMemberAccount(
            person.displayName,
            directory,
            rowUnit,
            memberDetailsByUid,
          );

      const displayPerson = person.isOpenSlot
        ? 'Unassigned'
        : matched.uid
          ? person.personTitle
            ? `${person.personTitle} ${matched.displayName}`
            : matched.displayName
          : person.displayName;

      const rowUnitMeta =
        units.find((u) => u.id === rowUnit) ?? unitMeta;

      rawBuiltRows.push({
        tempId: `paste-${dateCtx.isoDate}-${rawBuiltRows.length}-${Math.random().toString(36).slice(2, 6)}`,
        date: dateCtx.isoDate,
        serviceName: svc.serviceName,
        serviceTime: svc.serviceTime,
        eventType: svc.eventType,
        unitId: rowUnit,
        rawUnitLabel: titleLine || rowUnit,
        dutyRole: resolvedRole.slice(0, 120),
        dutyTypeId: rowDutyTypeId || undefined,
        dutyMode: rowMode,
        rawMemberName: person.displayName,
        personTitle: person.personTitle,
        assignedUserId: matched.uid,
        assignedUserName: matched.uid ? matched.displayName : displayPerson.slice(0, 100),
        assignedUserPhotoURL: matched.photoURL,
        matchConfidence: matched.confidence,
        matchScorePercent: matched.scorePercent,
        isOpenSlot: person.isOpenSlot,
        groupLabel: dateCtx.groupLabel,
        expectedWeekday: dateCtx.expectedWeekday,
        sourceLine: sourceLine.trim(),
        packingItems: [],
        packingTime: svc.packingTime,
        packingVenue: rowUnitMeta?.packingVenueDefault || 'Main Auditorium Tech Store',
        setupLocation: rowMode === 'online' ? 'Online (Remote)' : 'Main Sanctuary',
        setupTime: svc.setupTime,
        setupDayLabel: svc.setupDayLabel,
        notes: rowMode && rowDutyTypeId === DUTY_TYPE_ID_QC_LISTENING ? `Mode: ${rowMode === 'online' ? 'Online' : 'Onsite'}` : '',
        validationWarnings: [],
      });
    }
  };

  for (let i = 0; i < rawLines.length; i += 1) {
    if (i === headingLineIndex) continue;
    const rawLine = rawLines[i];
    if (isDecorativeLine(rawLine)) continue;

    // 1a. Check Online / Onsite mode subheading (e.g. "Online", "Onsite" in QC rosters)
    const modeHeading = parseModeHeading(rawLine);
    if (modeHeading) {
      currentMode = modeHeading;
      continue;
    }

    // 1b. Check weekday group heading ("*Sundays*", "Tuesdays", "SUNDAY SERVICES")
    const group = parseGroupHeading(rawLine);
    if (group) {
      currentGroup = group;
      currentDateCtx = null;
      if (!groupLabelsOrder.includes(group.label)) {
        groupLabelsOrder.push(group.label);
      }
      continue;
    }

    // 2. Check date line
    const parsedDate = parseDateLine(rawLine, defaultMonth, defaultYear);
    if (parsedDate) {
      if (!month) month = parsedDate.month;
      if (!year) year = parsedDate.year;

      const actualWd = getIsoWeekday(parsedDate.isoDate);
      const effectiveGroupLabel =
        currentGroup?.label ||
        (parsedDate.isRehearsalHint
          ? 'Rehearsals'
          : actualWd !== null
            ? `${DAY_NAMES[actualWd]}s`
            : 'Schedule');
      if (!groupLabelsOrder.includes(effectiveGroupLabel)) {
        groupLabelsOrder.push(effectiveGroupLabel);
      }

      const expectedWeekday =
        parsedDate.explicitWeekday !== null
          ? parsedDate.explicitWeekday
          : currentGroup?.weekday ?? null;

      currentDateCtx = {
        isoDate: parsedDate.isoDate,
        expectedWeekday,
        groupLabel: effectiveGroupLabel,
        isRehearsal: parsedDate.isRehearsalHint || Boolean(currentGroup?.isRehearsal),
      };

      // Handle inline names on the same line: "Sunday 20th: Brother X and Sister Y"
      if (parsedDate.inlineRemainder) {
        const inlinePeople = parsePersonLine(parsedDate.inlineRemainder);
        if (inlinePeople.length > 0) {
          pushAssignmentsForDate(currentDateCtx, inlinePeople, rawLine);
        } else {
          unreadableLines.push({
            lineNumber: i + 1,
            text: rawLine.trim(),
            reason: 'Could not read the name(s) after this date.',
          });
        }
      }
      continue;
    }

    // 3. Otherwise treat as name/assignment line under the active date
    if (currentDateCtx) {
      const people = parsePersonLine(rawLine);
      if (people.length > 0) {
        pushAssignmentsForDate(currentDateCtx, people, rawLine);
        continue;
      }
    }

    // 4. Unreadable line -> collect for optional Gemini fallback or manual fixing
    unreadableLines.push({
      lineNumber: i + 1,
      text: rawLine.trim(),
      reason: currentDateCtx
        ? 'Line did not match a known date or member name format.'
        : 'Found text before any recognised date line.',
    });
  }

  const needsUnitSelection = !effectiveUnitId && (titleKind === 'duty_role' || rawBuiltRows.some((r) => !r.unitId));

  const validated = revalidateParsedRoster({
    rows: rawBuiltRows,
    month,
    year,
    services,
  });

  const warnings: RosterParseWarning[] = [...validated.warnings];
  if (needsUnitSelection) {
    warnings.unshift({
      id: 'needs-unit-selection',
      kind: 'needs_unit',
      message: detectedDutyRoleName
        ? `"${detectedDutyRoleName}" looks like a duty role. Choose which unit it belongs to before saving.`
        : 'Choose a ministry unit for this roster before saving.',
    });
  }
  for (const u of unreadableLines) {
    warnings.push({
      id: `unreadable-${u.lineNumber}`,
      kind: 'unreadable',
      lineNumber: u.lineNumber,
      message: `Line ${u.lineNumber} could not be parsed: "${u.text}"`,
    });
  }

  return {
    titleLine,
    titleKind,
    detectedUnitId: effectiveUnitId,
    detectedDutyRoleName,
    detectedDutyTypeId,
    detectedDutyTypeName,
    needsUnitSelection,
    month,
    year,
    groupLabels: groupLabelsOrder,
    rows: validated.rows,
    warnings,
    unreadableLines,
    unassignedServices: validated.unassignedServices,
    usedAiFallback: false,
  };
}

/**
 * Checks parsed/existing Timestamps rows against existing roster entries to warn
 * whenever a date has a Timestamp taker assigned but no Audio Editor assigned yet.
 */
export function detectMissingEditorsForTimestampRows(
  rows: readonly Pick<ParsedRosterDraftRow, 'date' | 'serviceName' | 'dutyTypeId' | 'dutyRole' | 'isOpenSlot'>[],
  existingEntries: readonly RosterEntry[],
): { date: string; serviceName: string; message: string }[] {
  const seenDates = new Set<string>();
  const warnings: { date: string; serviceName: string; message: string }[] = [];

  for (const row of rows) {
    if (!ISO_DATE_RE.test(row.date) || row.isOpenSlot) continue;
    const isTimestamp =
      row.dutyTypeId === DUTY_TYPE_ID_TIMESTAMPS || /time\s*stamp/i.test(row.dutyRole);
    if (!isTimestamp) continue;
    const key = `${row.date}::${row.serviceName}`;
    if (seenDates.has(key)) continue;
    seenDates.add(key);

    const lookup = findAssignedEditorForService({
      date: row.date,
      serviceName: row.serviceName,
      rosterEntries: existingEntries,
    });
    if (lookup.missingWarning) {
      warnings.push({
        date: row.date,
        serviceName: row.serviceName,
        message: lookup.missingWarning,
      });
    }
  }

  return warnings;
}

export function parsePackingItemsInput(raw: string[] | string | undefined): string[] {
  if (Array.isArray(raw)) {
    return raw
      .map((item) => String(item).trim().slice(0, 120))
      .filter(Boolean)
      .slice(0, 30);
  }
  if (typeof raw === 'string') {
    return raw
      .split(/[,;\n•]+/)
      .map((item) => item.trim().slice(0, 120))
      .filter(Boolean)
      .slice(0, 30);
  }
  return [];
}

/**
 * Converts raw Gemini/Excel/PDF parser rows into unified visual-review draft rows with member matching.
 */
export function buildDraftRosterRows(
  rawRows: readonly RawParsedRosterRow[],
  directory: readonly UserProfile[],
  lockedUnitId?: UnitSlug | null,
  services: readonly ServiceSchedule[] = DEFAULT_SERVICES,
  memberDetailsByUid?: Record<string, MemberDetails>,
): ParsedRosterDraftRow[] {
  return rawRows.map((row, idx) => {
    const rawUnitLabel = (row.unit ?? row.unitId ?? '').trim();
    const resolvedUnit = lockedUnitId || resolveUnitSlug(rawUnitLabel);
    const defaultUnitMeta = DEFAULT_UNITS.find((u) => u.id === resolvedUnit);

    const isoDate = normalizeIsoDate(row.date);
    const svc = isoDate ? resolveServiceForDate(isoDate, services, row.serviceName ?? row.service ?? '') : null;
    const rawMemberName = (row.memberName ?? row.assignedUserName ?? '').trim();
    const extracted = extractPersonTitle(rawMemberName);
    const isOpenSlot = OPEN_SLOT_TOKENS.has(stripTitleForMatching(rawMemberName)) || !rawMemberName;
    const matched = isOpenSlot
      ? { uid: '', displayName: 'Unassigned', photoURL: '', confidence: 'unmatched' as const, scorePercent: 0 }
      : matchMemberAccount(rawMemberName, directory, resolvedUnit, memberDetailsByUid);

    const wd = isoDate ? getIsoWeekday(isoDate) : null;

    return {
      tempId: `draft-row-${Date.now()}-${idx}`,
      date: isoDate,
      serviceName: (row.serviceName ?? row.service ?? svc?.serviceName ?? '').trim().slice(0, 120),
      serviceTime: svc?.serviceTime ?? '09:00',
      eventType: row.eventType ?? svc?.eventType ?? 'service',
      unitId: resolvedUnit,
      rawUnitLabel,
      dutyRole: (row.dutyRole ?? row.duty ?? '').trim().slice(0, 120),
      rawMemberName,
      personTitle: row.personTitle ?? extracted.title,
      assignedUserId: matched.uid,
      assignedUserName: matched.uid
        ? matched.displayName
        : isOpenSlot
          ? 'Unassigned'
          : extracted.display.slice(0, 100),
      assignedUserPhotoURL: matched.photoURL,
      matchConfidence: matched.confidence,
      matchScorePercent: matched.scorePercent,
      isOpenSlot,
      groupLabel: row.groupLabel || (wd !== null ? `${DAY_NAMES[wd]}s` : 'Schedule'),
      packingItems: parsePackingItemsInput(row.packingItems),
      packingTime: normalizeTimeString(row.packingTime) || svc?.packingTime || '13:30',
      packingVenue: (row.packingVenue ?? defaultUnitMeta?.packingVenueDefault ?? 'Main Auditorium Tech Store')
        .trim()
        .slice(0, 140),
      setupLocation: (row.setupLocation ?? 'Main Sanctuary').trim().slice(0, 140),
      setupTime: normalizeTimeString(row.setupTime) || svc?.setupTime || '15:00',
      setupDayLabel: svc?.setupDayLabel,
      notes: (row.notes ?? '').trim().slice(0, 500),
      validationWarnings: [],
    };
  });
}

/**
 * Validates a review row before saving/publishing.
 * Note: Unmatched placeholder names ("Not yet on the app") are ALLOWED to publish as placeholders
 * (assignedUserId === '') when allowPlaceholders is true; the legacy strict mode keeps backwards compatibility.
 */
export function validateRosterDraftRow(
  row: ParsedRosterDraftRow,
  lockedUnitId?: UnitSlug | null,
  options?: { allowPlaceholders?: boolean },
): RosterRowValidation {
  const allowPlaceholders = Boolean(options?.allowPlaceholders);
  const missingFields: string[] = [];

  if (!ISO_DATE_RE.test(row.date)) missingFields.push('date');
  if (row.serviceName.trim().length < 2) missingFields.push('serviceName');
  if (!row.unitId || !isValidUnitSlug(row.unitId)) missingFields.push('unitId');
  if (row.dutyRole.trim().length < 2) missingFields.push('dutyRole');
  if (!allowPlaceholders && !row.assignedUserId) missingFields.push('assignedUserId');
  if (allowPlaceholders && !row.assignedUserId && row.assignedUserName.trim().length < 2) {
    missingFields.push('assignedUserName');
  }
  if (row.packingTime.trim().length < 3) missingFields.push('packingTime');
  if (row.packingVenue.trim().length < 2) missingFields.push('packingVenue');
  if (row.setupLocation.trim().length < 2) missingFields.push('setupLocation');
  if (row.setupTime.trim().length < 3) missingFields.push('setupTime');

  const unmatchedMember = !row.assignedUserId;
  const unitMismatch = Boolean(lockedUnitId && row.unitId !== lockedUnitId);
  const hasWarnings = Boolean(row.validationWarnings && row.validationWarnings.length > 0);

  return {
    isValid: missingFields.length === 0 && !unitMismatch,
    missingFields,
    unmatchedMember,
    unitMismatch,
    hasWarnings,
  };
}

/**
 * Shifts an ISO date YYYY-MM-DD by a number of days safely in UTC.
 */
export function shiftIsoDateByDays(isoDate: string, days: number): string {
  if (!ISO_DATE_RE.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const nextY = dt.getUTCFullYear();
  const nextM = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const nextD = String(dt.getUTCDate()).padStart(2, '0');
  return `${nextY}-${nextM}-${nextD}`;
}

/**
 * "Copy last month" shortcut: maps the most recent calendar month's entries for a unit
 * forward onto the matching weekdays of the target month (e.g. 1st Sunday -> 1st Sunday).
 */
export function buildCopyLastMonthDrafts(params: {
  entries: readonly RosterEntry[];
  directory: readonly UserProfile[];
  targetYear: number;
  targetMonth: number; // 1..12
  unitScope: UnitSlug | 'all';
  services?: readonly ServiceSchedule[];
}): ParsedRosterDraftRow[] {
  const { entries, directory, targetYear, targetMonth, unitScope, services = DEFAULT_SERVICES } = params;
  const scoped = entries.filter((e) => unitScope === 'all' || e.unitId === unitScope);
  if (scoped.length === 0) return [];

  // Pick the latest month strictly before targetYear-targetMonth, or fall back to latest available month
  const targetYm = `${String(targetYear).padStart(4, '0')}-${String(targetMonth).padStart(2, '0')}`;
  const months = Array.from(new Set(scoped.map((e) => e.date.slice(0, 7)))).sort((a, b) =>
    b.localeCompare(a),
  );
  const sourceYm = months.find((m) => m < targetYm) ?? months[0];
  if (!sourceYm) return [];

  const sourceEntries = scoped
    .filter((e) => e.date.startsWith(sourceYm))
    .sort((a, b) => a.date.localeCompare(b.date));

  // Build ordered list of dates per weekday in the target month
  const targetDatesByWeekday = new Map<number, string[]>();
  const daysInTarget = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  for (let d = 1; d <= daysInTarget; d += 1) {
    const iso = toIsoDate(targetYear, targetMonth, d);
    const wd = getIsoWeekday(iso);
    if (wd === null) continue;
    const arr = targetDatesByWeekday.get(wd) ?? [];
    arr.push(iso);
    targetDatesByWeekday.set(wd, arr);
  }

  // Track which occurrence index (0-based) each source date was within its weekday
  const sourceDatesByWeekday = new Map<number, string[]>();
  for (const e of sourceEntries) {
    const wd = getIsoWeekday(e.date);
    if (wd === null) continue;
    const arr = sourceDatesByWeekday.get(wd) ?? [];
    if (!arr.includes(e.date)) arr.push(e.date);
    sourceDatesByWeekday.set(wd, arr);
  }

  const drafts: ParsedRosterDraftRow[] = [];
  for (const entry of sourceEntries) {
    const wd = getIsoWeekday(entry.date);
    if (wd === null) continue;
    const srcList = sourceDatesByWeekday.get(wd) ?? [];
    const occIdx = srcList.indexOf(entry.date);
    const targetList = targetDatesByWeekday.get(wd) ?? [];
    const mappedIso = targetList[occIdx] ?? targetList[targetList.length - 1];
    if (!mappedIso) continue;

    const svc = resolveServiceForDate(mappedIso, services, entry.serviceName);
    const memberExists = directory.find(
      (m) => m.uid === entry.assignedUserId && m.isActive !== false,
    );

    drafts.push({
      tempId: `copymonth-${mappedIso}-${drafts.length}`,
      date: mappedIso,
      serviceName: entry.serviceName || svc.serviceName,
      serviceTime: svc.serviceTime,
      eventType: entry.eventType ?? svc.eventType,
      unitId: entry.unitId,
      rawUnitLabel: entry.unitId,
      dutyRole: entry.dutyRole,
      rawMemberName: entry.assignedUserName,
      personTitle: '',
      assignedUserId: memberExists ? memberExists.uid : '',
      assignedUserName: memberExists ? memberExists.displayName : entry.assignedUserName,
      assignedUserPhotoURL: memberExists?.photoURL || '',
      matchConfidence: memberExists ? 'exact' : 'unmatched',
      matchScorePercent: memberExists ? 100 : 0,
      isOpenSlot: !entry.assignedUserName || entry.assignedUserName === 'Unassigned',
      groupLabel: `${DAY_NAMES[wd]}s`,
      packingItems: [...entry.packingItems],
      packingTime: entry.packingTime || svc.packingTime,
      packingVenue: entry.packingVenue || 'Main Auditorium Tech Store',
      setupLocation: entry.setupLocation || 'Main Sanctuary',
      setupTime: entry.setupTime || svc.setupTime,
      setupDayLabel: svc.setupDayLabel,
      notes: entry.notes,
      validationWarnings: [],
    });
  }

  return drafts;
}

/**
 * "Duplicate last week" shortcut: takes entries from the most recent date in the roster
 * (scoped to lockedUnitId if unit_head), shifts dates forward +7 days, and returns draft rows for review.
 */
export function duplicateMostRecentRosterWeek(
  entries: readonly RosterEntry[],
  directory: readonly UserProfile[],
  lockedUnitId?: UnitSlug | null,
): ParsedRosterDraftRow[] {
  const scoped = lockedUnitId
    ? entries.filter((e) => e.unitId === lockedUnitId)
    : [...entries];
  if (scoped.length === 0) return [];

  const latestDate = scoped
    .map((e) => e.date)
    .sort((a, b) => b.localeCompare(a))[0];

  const latestMs = Date.parse(`${latestDate}T00:00:00Z`);
  const weekEntries = scoped.filter((e) => {
    const ms = Date.parse(`${e.date}T00:00:00Z`);
    const diffDays = (latestMs - ms) / (24 * 60 * 60 * 1000);
    return diffDays >= 0 && diffDays < 7;
  });

  return weekEntries.map((entry, idx) => {
    const memberExists = directory.find(
      (m) => m.uid === entry.assignedUserId && m.isActive !== false,
    );
    const nextDate = shiftIsoDateByDays(entry.date, 7);
    const wd = getIsoWeekday(nextDate);
    return {
      tempId: `dup-row-${Date.now()}-${idx}`,
      date: nextDate,
      serviceName: entry.serviceName,
      eventType: entry.eventType ?? 'service',
      unitId: entry.unitId,
      rawUnitLabel: entry.unitId,
      dutyRole: entry.dutyRole,
      rawMemberName: entry.assignedUserName,
      assignedUserId: memberExists ? memberExists.uid : '',
      assignedUserName: memberExists ? memberExists.displayName : entry.assignedUserName,
      assignedUserPhotoURL: memberExists?.photoURL || '',
      matchConfidence: memberExists ? 'exact' : 'unmatched',
      matchScorePercent: memberExists ? 100 : 0,
      groupLabel: wd !== null ? `${DAY_NAMES[wd]}s` : 'Schedule',
      packingItems: [...entry.packingItems],
      packingTime: entry.packingTime,
      packingVenue: entry.packingVenue,
      setupLocation: entry.setupLocation,
      setupTime: entry.setupTime,
      notes: entry.notes,
      validationWarnings: [],
    };
  });
}

/**
 * Computes how many of the 4 canonical units have roster coverage for a target service date.
 */
export function computeRosterCoverage(
  entries: readonly RosterEntry[],
  targetDateIso: string | null,
  scopedUnitId?: UnitSlug | null,
): {
  filledUnits: UnitSlug[];
  missingUnits: UnitSlug[];
  totalUnits: number;
} {
  const targetUnits: UnitSlug[] = scopedUnitId ? [scopedUnitId] : [...CANONICAL_UNIT_SLUGS];
  const relevantEntries = targetDateIso
    ? entries.filter((e) => e.date === targetDateIso)
    : entries;

  const filledSet = new Set<UnitSlug>();
  for (const entry of relevantEntries) {
    if (targetUnits.includes(entry.unitId)) {
      filledSet.add(entry.unitId);
    }
  }

  const filledUnits = targetUnits.filter((u) => filledSet.has(u));
  const missingUnits = targetUnits.filter((u) => !filledSet.has(u));

  return {
    filledUnits,
    missingUnits,
    totalUnits: targetUnits.length,
  };
}
