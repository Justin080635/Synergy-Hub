import {
  canManageRosterForUnit,
  isMemberUnitConfirmed,
} from './permissions.ts';
import { resolveMemberAvailabilityForEvent } from './operationsBatchA.ts';
import type {
  AssignableUnitId,
  AvailabilityStatus,
  DutyRole,
  MemberAvailabilityRecord,
  MemberDetails,
  RosterEntry,
  RosterEventType,
  SopRecord,
  UnitSlug,
  UserProfile,
  UserRole,
} from '../types/synergy';

export const ROSTER_EVENT_TYPE_LABELS: Record<RosterEventType, string> = {
  service: 'Service',
  rehearsal: 'Rehearsal',
  setup: 'Setup',
};

export const DEFAULT_DUTY_ROLES: readonly DutyRole[] = [
  // Console
  {
    id: 'role-console-foh',
    unitId: 'console',
    name: 'FOH Engineer',
    description: 'Mixes main auditorium front-of-house sound, recalls scenes, and balances vocals and band.',
    linkedSopId: 'sop-console-powerup',
    linkedSopSection: 'Power-Up & Scene Recall',
    requiredSkills: ['Sound engineering'],
    peopleNeeded: 1,
    createdBy: 'system',
  },
  {
    id: 'role-console-monitor',
    unitId: 'console',
    name: 'Monitor Engineer',
    description: 'Manages stage floor wedges and in-ear monitor mixes for worship leaders and band.',
    linkedSopId: 'sop-console-powerup',
    linkedSopSection: 'Stage Boxes & Wireless',
    requiredSkills: ['Sound engineering', 'Networking and IT'],
    peopleNeeded: 1,
    createdBy: 'system',
  },
  {
    id: 'role-console-stream',
    unitId: 'console',
    name: 'Stream Operator',
    description: 'Controls the dedicated broadcast audio bus for clean livestream clarity and levels.',
    linkedSopId: 'sop-console-powerup',
    linkedSopSection: 'Broadcast Bus Check',
    requiredSkills: ['Live streaming', 'Sound engineering'],
    peopleNeeded: 1,
    createdBy: 'system',
  },
  // Maintenance & Electrical
  {
    id: 'role-electrical-power',
    unitId: 'maintenance-electrical',
    name: 'Power Lead',
    description: 'Verifies clean 220V-240V AC stage power, earth ground safety, and generator transfer.',
    linkedSopId: 'sop-electrical-cabling',
    linkedSopSection: 'Voltage & Earth Ground',
    requiredSkills: ['Electrical work'],
    peopleNeeded: 1,
    createdBy: 'system',
  },
  {
    id: 'role-electrical-cable',
    unitId: 'maintenance-electrical',
    name: 'Cable Runner',
    description: 'Runs and dresses stage XLR snakes, tapes walkways, and manages wireless mic batteries.',
    linkedSopId: 'sop-electrical-cabling',
    linkedSopSection: 'Cable Dressing & Batteries',
    requiredSkills: ['Electrical work', 'First aid'],
    peopleNeeded: 2,
    createdBy: 'system',
  },
  // Audio Editing
  {
    id: 'role-editing-recorder',
    unitId: 'audio-editing',
    name: 'Recorder',
    description: 'Captures 48kHz/24-bit multitrack audio and verifies simultaneous SD backup recording.',
    linkedSopId: 'sop-editing-mastering',
    linkedSopSection: 'Multitrack Capture',
    requiredSkills: ['Music production', 'Sound engineering'],
    peopleNeeded: 1,
    createdBy: 'system',
  },
  {
    id: 'role-editing-editor',
    unitId: 'audio-editing',
    name: 'Editor',
    description: 'Masters sermon audio to -16 LUFS and archives labelled exports within 24 hours.',
    linkedSopId: 'sop-editing-mastering',
    linkedSopSection: 'Mastering & Archival',
    requiredSkills: ['Video editing', 'Music production'],
    peopleNeeded: 1,
    createdBy: 'system',
  },
  // Quality Control
  {
    id: 'role-qc-sound-tester',
    unitId: 'quality-control',
    name: 'Sound Tester',
    description: 'Walks sanctuary zones with SPL meter and verifies vocal clarity and target loudness.',
    linkedSopId: 'sop-qc-soundcheck',
    linkedSopSection: 'Sanctuary SPL Walk',
    requiredSkills: ['Event planning', 'Sound engineering'],
    peopleNeeded: 1,
    createdBy: 'system',
  },
  {
    id: 'role-qc-line-checker',
    unitId: 'quality-control',
    name: 'Line Checker',
    description: 'Audits livestream stereo loudness (-14 LUFS) and signs off final 15-minute clearance.',
    linkedSopId: 'sop-qc-soundcheck',
    linkedSopSection: 'Broadcast & Clearance',
    requiredSkills: ['Live streaming', 'Camera operation'],
    peopleNeeded: 1,
    createdBy: 'system',
  },
];

export interface MemberCandidateEvaluation {
  member: UserProfile;
  skills: string[];
  matchingSkills: string[];
  hasSkillMatch: boolean;
  recentDutyCount: number;
  isDoubleBooked: boolean;
  doubleBookedRoles: string[];
  isSameUnit: boolean;
  isConfirmed: boolean;
  availability: 'available' | 'double_booked' | 'unconfirmed';
  calendarAvailability: AvailabilityStatus | 'unset';
  availabilityReason: string;
}

export interface DoubleBookingWarning {
  userId: string;
  userName: string;
  date: string;
  serviceName: string;
  roles: string[];
  entryIds: string[];
}

export interface UnassignedRoleGap {
  id: string;
  kind: 'open_entry' | 'declined_entry' | 'missing_catalog_slot';
  unitId: UnitSlug;
  date: string;
  serviceName: string;
  dutyRoleName: string;
  dutyRoleId?: string;
  entryId?: string;
  shortfall: number;
  declineReason?: string;
}

export interface BackupSuggestion {
  member: UserProfile;
  isDesignatedBackup: boolean;
  matchingSkills: string[];
  hasSkillMatch: boolean;
  recentDutyCount: number;
  isDoubleBooked: boolean;
}

export function canManageDutyRolesForUnit(
  role: UserRole,
  actorUnitId: AssignableUnitId,
  targetUnitId: UnitSlug,
): boolean {
  return canManageRosterForUnit(role, actorUnitId, targetUnitId);
}

export function canRespondToRosterEntry(
  entry: RosterEntry,
  actorUid: string,
  actorRole: UserRole,
  actorUnitConfirmed?: boolean,
): boolean {
  if (!actorUid || !entry.assignedUserId) return false;
  if (entry.assignedUserId !== actorUid) return false;
  return isMemberUnitConfirmed(actorRole, actorUnitConfirmed);
}

export function canApproveDutySwap(
  actorRole: UserRole,
  actorUnitId: AssignableUnitId,
  swapUnitId: UnitSlug,
): boolean {
  return canManageRosterForUnit(actorRole, actorUnitId, swapUnitId);
}

export function countRecentDutiesForUser(
  userId: string,
  rosterEntries: readonly RosterEntry[],
  referenceDateIso?: string,
  windowDays = 30,
): number {
  if (!userId) return 0;
  const refMs =
    referenceDateIso && /^\d{4}-\d{2}-\d{2}$/.test(referenceDateIso)
      ? Date.parse(`${referenceDateIso}T12:00:00Z`)
      : Date.now();
  const cutoffMs = refMs - windowDays * 24 * 60 * 60 * 1000;
  const ceilingMs = refMs + 7 * 24 * 60 * 60 * 1000;

  let count = 0;
  for (const entry of rosterEntries) {
    if (entry.assignedUserId !== userId) continue;
    if (entry.confirmationStatus === 'declined') continue;
    const entryMs = Date.parse(`${entry.date}T12:00:00Z`);
    if (!Number.isFinite(entryMs)) {
      count += 1;
      continue;
    }
    if (entryMs >= cutoffMs && entryMs <= ceilingMs) {
      count += 1;
    }
  }
  return count;
}

export function evaluateMemberCandidatesForRole(params: {
  unitId: UnitSlug;
  requiredSkills: readonly string[];
  date: string;
  serviceName: string;
  eventType?: RosterEventType;
  members: readonly UserProfile[];
  memberDetailsByUid: Record<string, MemberDetails>;
  rosterEntries: readonly RosterEntry[];
  availabilityRecords?: readonly MemberAvailabilityRecord[];
  excludeEntryId?: string;
  includeOtherUnits?: boolean;
  excludeUserId?: string;
}): MemberCandidateEvaluation[] {
  const {
    unitId,
    requiredSkills,
    date,
    serviceName,
    eventType = 'service',
    members,
    memberDetailsByUid,
    rosterEntries,
    availabilityRecords = [],
    excludeEntryId,
    includeOtherUnits = false,
    excludeUserId,
  } = params;

  const normalizedRequired = requiredSkills.map((s) => s.trim().toLowerCase()).filter(Boolean);
  const normalizedService = serviceName.trim().toLowerCase();

  const filteredMembers = members.filter((m) => {
    if (m.isActive === false) return false;
    if (excludeUserId && m.uid === excludeUserId) return false;
    if (!includeOtherUnits && m.unitId !== unitId) return false;
    return true;
  });

  const evaluated: MemberCandidateEvaluation[] = filteredMembers.map((member) => {
    const isConfirmed = isMemberUnitConfirmed(member.role, member.unitConfirmed);
    const details = memberDetailsByUid[member.uid];
    const memberSkills = details?.skills ?? [];
    const matchingSkills = memberSkills.filter((skill) =>
      normalizedRequired.includes(skill.trim().toLowerCase()),
    );

    const conflicting = rosterEntries.filter((entry) => {
      if (excludeEntryId && entry.id === excludeEntryId) return false;
      if (entry.confirmationStatus === 'declined') return false;
      if (entry.date !== date) return false;
      const sameService =
        !normalizedService ||
        entry.serviceName.trim().toLowerCase() === normalizedService;
      if (!sameService) return false;
      return entry.assignedUserId === member.uid;
    });

    const isDoubleBooked = conflicting.length > 0;
    const recentDutyCount = countRecentDutiesForUser(member.uid, rosterEntries, date, 30);

    const availability: MemberCandidateEvaluation['availability'] = !isConfirmed
      ? 'unconfirmed'
      : isDoubleBooked
        ? 'double_booked'
        : 'available';

    const calRecord = resolveMemberAvailabilityForEvent({
      userId: member.uid,
      date,
      eventType,
      serviceName,
      availabilityRecords,
    });

    return {
      member,
      skills: memberSkills,
      matchingSkills,
      hasSkillMatch: matchingSkills.length > 0,
      recentDutyCount,
      isDoubleBooked,
      doubleBookedRoles: conflicting.map((c) => c.dutyRole),
      isSameUnit: member.unitId === unitId,
      isConfirmed,
      availability,
      calendarAvailability: calRecord?.status ?? 'unset',
      availabilityReason: calRecord?.reason ?? '',
    };
  });

  const calRank: Record<MemberCandidateEvaluation['calendarAvailability'], number> = {
    available: 0,
    unset: 1,
    tentative: 2,
    unavailable: 3,
  };

  // Sort: confirmed & same unit first -> calendar availability (available > unset > tentative > unavailable) -> not double-booked -> skill matches desc -> lowest recent duty count -> alphabetical
  evaluated.sort((a, b) => {
    if (a.isSameUnit !== b.isSameUnit) return a.isSameUnit ? -1 : 1;
    if (a.isConfirmed !== b.isConfirmed) return a.isConfirmed ? -1 : 1;
    if (calRank[a.calendarAvailability] !== calRank[b.calendarAvailability]) {
      return calRank[a.calendarAvailability] - calRank[b.calendarAvailability];
    }
    if (a.isDoubleBooked !== b.isDoubleBooked) return a.isDoubleBooked ? 1 : -1;
    if (a.matchingSkills.length !== b.matchingSkills.length) {
      return b.matchingSkills.length - a.matchingSkills.length;
    }
    if (a.recentDutyCount !== b.recentDutyCount) {
      return a.recentDutyCount - b.recentDutyCount;
    }
    return a.member.displayName.localeCompare(b.member.displayName);
  });

  return evaluated;
}

export function detectDoubleBookings(
  entries: readonly RosterEntry[],
): DoubleBookingWarning[] {
  const byKey = new Map<string, RosterEntry[]>();

  for (const entry of entries) {
    const uid = entry.assignedUserId.trim();
    if (!uid || entry.confirmationStatus === 'declined') continue;
    const key = `${uid}::${entry.date}::${entry.serviceName.trim().toLowerCase()}`;
    const list = byKey.get(key) ?? [];
    list.push(entry);
    byKey.set(key, list);
  }

  const warnings: DoubleBookingWarning[] = [];
  for (const [, group] of byKey.entries()) {
    if (group.length > 1) {
      warnings.push({
        userId: group[0].assignedUserId,
        userName: group[0].assignedUserName || 'Team member',
        date: group[0].date,
        serviceName: group[0].serviceName,
        roles: group.map((g) => g.dutyRole),
        entryIds: group.map((g) => g.id),
      });
    }
  }

  return warnings.sort((a, b) => a.date.localeCompare(b.date));
}

export function detectUnassignedRoleGaps(params: {
  dutyRoles: readonly DutyRole[];
  entries: readonly RosterEntry[];
  targetDate: string;
  serviceName: string;
  unitFilter?: UnitSlug | 'all';
}): UnassignedRoleGap[] {
  const { dutyRoles, entries, targetDate, serviceName, unitFilter = 'all' } = params;
  const gaps: UnassignedRoleGap[] = [];

  const scopedEntries = entries.filter(
    (e) =>
      (unitFilter === 'all' || e.unitId === unitFilter) &&
      (!targetDate || e.date === targetDate),
  );

  // 1. Flag existing entries that are unassigned or declined
  for (const entry of scopedEntries) {
    const isOpen =
      !entry.assignedUserId.trim() ||
      entry.assignedUserName.trim().toLowerCase() === 'unassigned';
    if (entry.confirmationStatus === 'declined') {
      gaps.push({
        id: `declined-${entry.id}`,
        kind: 'declined_entry',
        unitId: entry.unitId,
        date: entry.date,
        serviceName: entry.serviceName,
        dutyRoleName: entry.dutyRole,
        dutyRoleId: entry.dutyRoleId,
        entryId: entry.id,
        shortfall: 1,
        declineReason: entry.declineReason,
      });
    } else if (isOpen) {
      gaps.push({
        id: `open-${entry.id}`,
        kind: 'open_entry',
        unitId: entry.unitId,
        date: entry.date,
        serviceName: entry.serviceName,
        dutyRoleName: entry.dutyRole,
        dutyRoleId: entry.dutyRoleId,
        entryId: entry.id,
        shortfall: 1,
      });
    }
  }

  // 2. Compare catalog roles' peopleNeeded against assigned entries on targetDate
  const scopedRoles = dutyRoles.filter(
    (r) => unitFilter === 'all' || r.unitId === unitFilter,
  );
  for (const role of scopedRoles) {
    const matchingEntries = scopedEntries.filter((e) => {
      if (e.unitId !== role.unitId) return false;
      if (e.dutyRoleId && e.dutyRoleId === role.id) return true;
      return e.dutyRole.trim().toLowerCase() === role.name.trim().toLowerCase();
    });

    const coveredCount = matchingEntries.filter(
      (e) =>
        Boolean(e.assignedUserId.trim()) &&
        e.assignedUserName.trim().toLowerCase() !== 'unassigned' &&
        e.confirmationStatus !== 'declined',
    ).length;

    // Avoid duplicating gaps that are already represented as open/declined entries
    const openOrDeclinedCount = matchingEntries.length - coveredCount;
    const missingSlots = Math.max(0, role.peopleNeeded - coveredCount - openOrDeclinedCount);

    if (missingSlots > 0) {
      gaps.push({
        id: `catalog-${role.id}-${targetDate || 'next'}`,
        kind: 'missing_catalog_slot',
        unitId: role.unitId,
        date: targetDate,
        serviceName,
        dutyRoleName: role.name,
        dutyRoleId: role.id,
        shortfall: missingSlots,
      });
    }
  }

  return gaps;
}

export function suggestAvailableBackups(params: {
  entry: RosterEntry;
  dutyRole?: DutyRole | null;
  members: readonly UserProfile[];
  memberDetailsByUid: Record<string, MemberDetails>;
  rosterEntries: readonly RosterEntry[];
  availabilityRecords?: readonly MemberAvailabilityRecord[];
  maxResults?: number;
}): BackupSuggestion[] {
  const {
    entry,
    dutyRole,
    members,
    memberDetailsByUid,
    rosterEntries,
    availabilityRecords = [],
    maxResults = 4,
  } = params;

  const candidates = evaluateMemberCandidatesForRole({
    unitId: entry.unitId,
    requiredSkills: dutyRole?.requiredSkills ?? [],
    date: entry.date,
    serviceName: entry.serviceName,
    eventType: entry.eventType ?? 'service',
    members,
    memberDetailsByUid,
    rosterEntries,
    availabilityRecords,
    excludeEntryId: entry.id,
    excludeUserId: entry.assignedUserId,
  }).filter((c) => c.isConfirmed && !c.isDoubleBooked && c.calendarAvailability !== 'unavailable');

  const suggestions: BackupSuggestion[] = candidates.map((c) => ({
    member: c.member,
    isDesignatedBackup: Boolean(entry.backupUserId && c.member.uid === entry.backupUserId),
    matchingSkills: c.matchingSkills,
    hasSkillMatch: c.hasSkillMatch,
    recentDutyCount: c.recentDutyCount,
    isDoubleBooked: c.isDoubleBooked,
  }));

  suggestions.sort((a, b) => {
    if (a.isDesignatedBackup !== b.isDesignatedBackup) {
      return a.isDesignatedBackup ? -1 : 1;
    }
    if (a.matchingSkills.length !== b.matchingSkills.length) {
      return b.matchingSkills.length - a.matchingSkills.length;
    }
    if (a.recentDutyCount !== b.recentDutyCount) {
      return a.recentDutyCount - b.recentDutyCount;
    }
    return a.member.displayName.localeCompare(b.member.displayName);
  });

  return suggestions.slice(0, maxResults);
}

export function extractLinkedSopSteps(
  sop: SopRecord | null | undefined,
  sectionQuery?: string,
): string[] {
  if (!sop || !sop.extractedText.trim()) return [];
  const rawLines = sop.extractedText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const cleanedSteps = rawLines.map((line) => line.replace(/^\d+[.)]\s*|^[-•*]\s*/, '').trim());

  const query = (sectionQuery ?? '').trim().toLowerCase();
  if (!query) return cleanedSteps;

  const tokens = query.split(/[^a-z0-9]+/).filter((t) => t.length >= 3);
  if (tokens.length === 0) return cleanedSteps;

  const matched = cleanedSteps.filter((step) => {
    const lower = step.toLowerCase();
    return tokens.some((tok) => lower.includes(tok));
  });

  // If the section query matches a subset, show matched steps first followed by the rest,
  // or return all steps so the member always sees the full SOP procedure.
  if (matched.length > 0 && matched.length < cleanedSteps.length) {
    const rest = cleanedSteps.filter((step) => !matched.includes(step));
    return [...matched, ...rest];
  }

  return cleanedSteps;
}

export function addDaysToIsoDate(isoDate: string, days: number): string {
  const parsed = Date.parse(`${isoDate}T12:00:00Z`);
  if (!Number.isFinite(parsed)) return isoDate;
  const next = new Date(parsed + days * 24 * 60 * 60 * 1000);
  return next.toISOString().slice(0, 10);
}

export interface CopiedRosterDraft {
  date: string;
  serviceName: string;
  eventType: RosterEventType;
  unitId: UnitSlug;
  dutyRoleId?: string;
  dutyRole: string;
  assignedUserId: string;
  assignedUserName: string;
  backupUserId?: string;
  backupUserName?: string;
  confirmationStatus: 'pending';
  packingItems: string[];
  packingTime: string;
  packingVenue: string;
  setupLocation: string;
  setupTime: string;
  notes: string;
}

export function buildCopyLastWeekDrafts(params: {
  entries: readonly RosterEntry[];
  unitScope: UnitSlug | 'all';
}): CopiedRosterDraft[] {
  const { entries, unitScope } = params;
  const scoped = entries.filter(
    (e) => unitScope === 'all' || e.unitId === unitScope,
  );
  if (scoped.length === 0) return [];

  // Find the most recent date in scoped entries and copy all entries from that date forward by 7 days
  const latestDate = scoped.reduce(
    (max, e) => (e.date > max ? e.date : max),
    scoped[0].date,
  );
  const sourceEntries = scoped.filter((e) => e.date === latestDate);
  const nextDate = addDaysToIsoDate(latestDate, 7);

  return sourceEntries.map((entry) => ({
    date: nextDate,
    serviceName: entry.serviceName,
    eventType: entry.eventType ?? 'service',
    unitId: entry.unitId,
    dutyRoleId: entry.dutyRoleId,
    dutyRole: entry.dutyRole,
    assignedUserId: entry.assignedUserId,
    assignedUserName: entry.assignedUserName,
    backupUserId: entry.backupUserId,
    backupUserName: entry.backupUserName,
    confirmationStatus: 'pending',
    packingItems: [...entry.packingItems],
    packingTime: entry.packingTime,
    packingVenue: entry.packingVenue,
    setupLocation: entry.setupLocation,
    setupTime: entry.setupTime,
    notes: entry.notes,
  }));
}

export function filterQualifiedSwapPeers(params: {
  entry: RosterEntry;
  dutyRole?: DutyRole | null;
  currentUid: string;
  members: readonly UserProfile[];
  memberDetailsByUid: Record<string, MemberDetails>;
  rosterEntries: readonly RosterEntry[];
  availabilityRecords?: readonly MemberAvailabilityRecord[];
}): MemberCandidateEvaluation[] {
  return evaluateMemberCandidatesForRole({
    unitId: params.entry.unitId,
    requiredSkills: params.dutyRole?.requiredSkills ?? [],
    date: params.entry.date,
    serviceName: params.entry.serviceName,
    eventType: params.entry.eventType ?? 'service',
    members: params.members,
    memberDetailsByUid: params.memberDetailsByUid,
    rosterEntries: params.rosterEntries,
    availabilityRecords: params.availabilityRecords,
    excludeEntryId: params.entry.id,
    excludeUserId: params.currentUid,
  }).filter((c) => c.isSameUnit && c.isConfirmed && c.calendarAvailability !== 'unavailable');
}

export function resolveDutyRoleForEntry(
  entry: RosterEntry,
  dutyRoles: readonly DutyRole[],
): DutyRole | null {
  if (entry.dutyRoleId) {
    const byId = dutyRoles.find((r) => r.id === entry.dutyRoleId);
    if (byId) return byId;
  }
  const normalized = entry.dutyRole.trim().toLowerCase();
  const exact = dutyRoles.find(
    (r) => r.unitId === entry.unitId && r.name.trim().toLowerCase() === normalized,
  );
  if (exact) return exact;
  return (
    dutyRoles.find(
      (r) =>
        r.unitId === entry.unitId &&
        (normalized.includes(r.name.trim().toLowerCase()) ||
          r.name.trim().toLowerCase().includes(normalized)),
    ) ?? null
  );
}
