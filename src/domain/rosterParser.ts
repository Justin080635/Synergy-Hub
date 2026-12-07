import { CANONICAL_UNIT_SLUGS, DEFAULT_UNITS, isValidUnitSlug } from './permissions';
import type {
  AssignableUnitId,
  ParsedRosterDraftRow,
  RosterEntry,
  UnitSlug,
  UserProfile,
} from '../types/synergy';

export interface RawParsedRosterRow {
  date?: string;
  service?: string;
  serviceName?: string;
  unit?: string;
  unitId?: string;
  duty?: string;
  dutyRole?: string;
  memberName?: string;
  assignedUserName?: string;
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
}

const ISO_DATE_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

/**
 * Normalizes messy unit names from Excel/PDF rosters into one of the 4 canonical unit slugs.
 */
export function resolveUnitSlug(rawUnit: string | undefined | null): AssignableUnitId {
  if (!rawUnit) return '';
  const cleaned = rawUnit.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!cleaned) return '';
  if (isValidUnitSlug(cleaned)) return cleaned;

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
    cleaned.includes('edit') ||
    cleaned.includes('record') ||
    cleaned.includes('master') ||
    cleaned.includes('post') ||
    cleaned.includes('audio')
  ) {
    return 'audio-editing';
  }
  if (
    cleaned.includes('quality') ||
    cleaned.includes('qc') ||
    cleaned.includes('audit') ||
    cleaned.includes('control')
  ) {
    return 'quality-control';
  }
  return '';
}

/**
 * Normalizes date strings (YYYY-MM-DD, DD/MM/YYYY, or natural dates) into YYYY-MM-DD.
 */
export function normalizeIsoDate(rawDate: string | undefined | null): string {
  if (!rawDate) return '';
  const trimmed = rawDate.trim();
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
 * Matches a raw member name from an uploaded roster against existing accounts.
 */
export function matchMemberAccount(
  rawName: string,
  directory: readonly UserProfile[],
  preferredUnitId?: AssignableUnitId,
): {
  uid: string;
  displayName: string;
  confidence: 'exact' | 'partial' | 'unmatched';
} {
  const cleaned = rawName.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!cleaned) {
    return { uid: '', displayName: '', confidence: 'unmatched' };
  }

  const activeDirectory = directory.filter((m) => m.isActive !== false);

  // 1. Exact case-insensitive match on full name or member code
  const exactMatches = activeDirectory.filter(
    (m) =>
      m.displayName.trim().toLowerCase() === cleaned ||
      m.memberCode.trim().toLowerCase() === cleaned,
  );
  if (exactMatches.length > 0) {
    const unitMatch = preferredUnitId
      ? exactMatches.find((m) => m.unitId === preferredUnitId)
      : undefined;
    const chosen = unitMatch ?? exactMatches[0];
    return { uid: chosen.uid, displayName: chosen.displayName, confidence: 'exact' };
  }

  // 2. Partial token match (first name / surname overlap)
  const queryTokens = cleaned.split(' ').filter((t) => t.length >= 2);
  let bestScore = 0;
  let bestCandidate: UserProfile | null = null;

  for (const member of activeDirectory) {
    const memberLower = member.displayName.trim().toLowerCase();
    const memberTokens = memberLower.split(' ').filter((t) => t.length >= 2);
    let score = 0;
    if (memberLower.includes(cleaned) || cleaned.includes(memberLower)) {
      score += 3;
    }
    for (const qt of queryTokens) {
      if (memberTokens.some((mt) => mt === qt || mt.startsWith(qt) || qt.startsWith(mt))) {
        score += 2;
      }
    }
    if (score > 0 && preferredUnitId && member.unitId === preferredUnitId) {
      score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestCandidate = member;
    }
  }

  if (bestCandidate && bestScore >= 2) {
    return {
      uid: bestCandidate.uid,
      displayName: bestCandidate.displayName,
      confidence: 'partial',
    };
  }

  return { uid: '', displayName: rawName.trim().slice(0, 100), confidence: 'unmatched' };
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
 * Converts raw Gemini/parser rows into review-table draft rows with member matching.
 */
export function buildDraftRosterRows(
  rawRows: readonly RawParsedRosterRow[],
  directory: readonly UserProfile[],
  lockedUnitId?: UnitSlug | null,
): ParsedRosterDraftRow[] {
  return rawRows.map((row, idx) => {
    const rawUnitLabel = (row.unit ?? row.unitId ?? '').trim();
    const resolvedUnit = lockedUnitId || resolveUnitSlug(rawUnitLabel);
    const defaultUnitMeta = DEFAULT_UNITS.find((u) => u.id === resolvedUnit);

    const rawMemberName = (row.memberName ?? row.assignedUserName ?? '').trim();
    const matched = matchMemberAccount(rawMemberName, directory, resolvedUnit);

    return {
      tempId: `draft-row-${Date.now()}-${idx}`,
      date: normalizeIsoDate(row.date),
      serviceName: (row.serviceName ?? row.service ?? '').trim().slice(0, 120),
      unitId: resolvedUnit,
      rawUnitLabel,
      dutyRole: (row.dutyRole ?? row.duty ?? '').trim().slice(0, 120),
      rawMemberName,
      assignedUserId: matched.uid,
      assignedUserName: matched.uid ? matched.displayName : rawMemberName.slice(0, 100),
      matchConfidence: matched.confidence,
      packingItems: parsePackingItemsInput(row.packingItems),
      packingTime: normalizeTimeString(row.packingTime),
      packingVenue: (row.packingVenue ?? defaultUnitMeta?.packingVenueDefault ?? '')
        .trim()
        .slice(0, 140),
      setupLocation: (row.setupLocation ?? '').trim().slice(0, 140),
      setupTime: normalizeTimeString(row.setupTime),
      notes: (row.notes ?? '').trim().slice(0, 500),
    };
  });
}

/**
 * Validates a review table row so UI can highlight missing/unmatched cells before saving.
 */
export function validateRosterDraftRow(
  row: ParsedRosterDraftRow,
  lockedUnitId?: UnitSlug | null,
): RosterRowValidation {
  const missingFields: string[] = [];

  if (!ISO_DATE_RE.test(row.date)) missingFields.push('date');
  if (row.serviceName.trim().length < 2) missingFields.push('serviceName');
  if (!row.unitId || !isValidUnitSlug(row.unitId)) missingFields.push('unitId');
  if (row.dutyRole.trim().length < 2) missingFields.push('dutyRole');
  if (!row.assignedUserId) missingFields.push('assignedUserId');
  if (row.packingTime.trim().length < 3) missingFields.push('packingTime');
  if (row.packingVenue.trim().length < 2) missingFields.push('packingVenue');
  if (row.setupLocation.trim().length < 2) missingFields.push('setupLocation');
  if (row.setupTime.trim().length < 3) missingFields.push('setupTime');

  const unmatchedMember = !row.assignedUserId;
  const unitMismatch = Boolean(lockedUnitId && row.unitId !== lockedUnitId);

  return {
    isValid: missingFields.length === 0 && !unitMismatch,
    missingFields,
    unmatchedMember,
    unitMismatch,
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

  // Collect all entries within the latest 7-day window (covers both Sunday & Tuesday services)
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
    return {
      tempId: `dup-row-${Date.now()}-${idx}`,
      date: shiftIsoDateByDays(entry.date, 7),
      serviceName: entry.serviceName,
      unitId: entry.unitId,
      rawUnitLabel: entry.unitId,
      dutyRole: entry.dutyRole,
      rawMemberName: entry.assignedUserName,
      assignedUserId: memberExists ? memberExists.uid : '',
      assignedUserName: memberExists ? memberExists.displayName : entry.assignedUserName,
      matchConfidence: memberExists ? 'exact' : 'unmatched',
      packingItems: [...entry.packingItems],
      packingTime: entry.packingTime,
      packingVenue: entry.packingVenue,
      setupLocation: entry.setupLocation,
      setupTime: entry.setupTime,
      notes: entry.notes,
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
