import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_DUTY_ROLES,
  addDaysToIsoDate,
  buildCopyLastWeekDrafts,
  canApproveDutySwap,
  canManageDutyRolesForUnit,
  canRespondToRosterEntry,
  detectDoubleBookings,
  detectUnassignedRoleGaps,
  evaluateMemberCandidatesForRole,
  extractLinkedSopSteps,
  filterQualifiedSwapPeers,
  suggestAvailableBackups,
} from './rosterRoles.ts';
import type {
  MemberDetails,
  RosterEntry,
  SopRecord,
  UserProfile,
} from '../types/synergy';

const BASE_MEMBERS: UserProfile[] = [
  {
    uid: 'u-tobi',
    displayName: 'Tobi Adebayo',
    photoURL: '',
    role: 'member',
    unitId: 'console',
    memberCode: 'DCN-CON101',
    onboardingComplete: true,
    rulesAcknowledged: true,
    unitConfirmed: true,
    isActive: true,
    createdAt: null,
    updatedAt: null,
  },
  {
    uid: 'u-ngozi',
    displayName: 'Ngozi Chukwu',
    photoURL: '',
    role: 'member',
    unitId: 'console',
    memberCode: 'DCN-CON102',
    onboardingComplete: true,
    rulesAcknowledged: true,
    unitConfirmed: true,
    isActive: true,
    createdAt: null,
    updatedAt: null,
  },
  {
    uid: 'u-femi',
    displayName: 'Femi Ogunleye',
    photoURL: '',
    role: 'member',
    unitId: 'console',
    memberCode: 'DCN-CON103',
    onboardingComplete: true,
    rulesAcknowledged: true,
    unitConfirmed: true,
    isActive: true,
    createdAt: null,
    updatedAt: null,
  },
  {
    uid: 'u-pending',
    displayName: 'David Ojo',
    photoURL: '',
    role: 'member',
    unitId: 'console',
    memberCode: 'DCN-CON104',
    onboardingComplete: true,
    rulesAcknowledged: true,
    unitConfirmed: false,
    isActive: true,
    createdAt: null,
    updatedAt: null,
  },
  {
    uid: 'u-chidi',
    displayName: 'Chidi Nwosu',
    photoURL: '',
    role: 'unit_head',
    unitId: 'maintenance-electrical',
    memberCode: 'DCN-MNT201',
    onboardingComplete: true,
    rulesAcknowledged: true,
    unitConfirmed: true,
    isActive: true,
    createdAt: null,
    updatedAt: null,
  },
];

const BASE_DETAILS: Record<string, MemberDetails> = {
  'u-tobi': {
    uid: 'u-tobi',
    unitId: 'console',
    preferredName: 'Tobi Adebayo',
    birthdayDay: 1,
    birthdayMonth: 1,
    birthdayYear: 2000,
    memberType: 'student',
    academicDepartment: 'Engineering',
    course: 'EEE',
    level: '400L',
    hostel: 'Moremi',
    hobbies: ['Music'],
    skills: ['Sound engineering', 'Live streaming'],
    updatedAt: '2026-12-01',
  },
  'u-ngozi': {
    uid: 'u-ngozi',
    unitId: 'console',
    preferredName: 'Ngozi Chukwu',
    birthdayDay: 2,
    birthdayMonth: 2,
    birthdayYear: 0,
    memberType: 'student',
    academicDepartment: 'Science',
    course: 'CS',
    level: '300L',
    hostel: 'Off-campus',
    hobbies: ['Reading'],
    skills: ['Sound engineering', 'Networking and IT'],
    updatedAt: '2026-12-01',
  },
  'u-femi': {
    uid: 'u-femi',
    unitId: 'console',
    preferredName: 'Femi Ogunleye',
    birthdayDay: 3,
    birthdayMonth: 3,
    birthdayYear: 1995,
    memberType: 'professional',
    academicDepartment: '',
    course: '',
    level: '',
    hostel: '',
    hobbies: ['Football'],
    skills: ['Lighting', 'Driving'],
    updatedAt: '2026-12-01',
  },
};

const BASE_ROSTER: RosterEntry[] = [
  {
    id: 'r-1',
    date: '2026-12-13',
    serviceName: 'The Experience',
    eventType: 'service',
    unitId: 'console',
    dutyRoleId: 'role-console-foh',
    dutyRole: 'FOH Engineer',
    assignedUserId: 'u-tobi',
    assignedUserName: 'Tobi Adebayo',
    backupUserId: 'u-ngozi',
    backupUserName: 'Ngozi Chukwu',
    confirmationStatus: 'pending',
    packingItems: ['Console'],
    packingTime: '13:30',
    packingVenue: 'Tech Store',
    setupLocation: 'FOH Booth',
    setupTime: '15:00',
    notes: '',
    createdBy: 'admin',
  },
  {
    id: 'r-2',
    date: '2026-12-06',
    serviceName: 'The Experience',
    eventType: 'service',
    unitId: 'console',
    dutyRoleId: 'role-console-foh',
    dutyRole: 'FOH Engineer',
    assignedUserId: 'u-tobi',
    assignedUserName: 'Tobi Adebayo',
    confirmationStatus: 'confirmed',
    packingItems: ['Console'],
    packingTime: '13:30',
    packingVenue: 'Tech Store',
    setupLocation: 'FOH Booth',
    setupTime: '15:00',
    notes: '',
    createdBy: 'admin',
  },
];

test('DEFAULT_DUTY_ROLES includes roles across all four units matching ministry examples', () => {
  const names = DEFAULT_DUTY_ROLES.map((r) => r.name);
  assert.ok(names.includes('FOH Engineer'));
  assert.ok(names.includes('Monitor Engineer'));
  assert.ok(names.includes('Stream Operator'));
  assert.ok(names.includes('Power Lead'));
  assert.ok(names.includes('Cable Runner'));
  assert.ok(names.includes('Recorder'));
  assert.ok(names.includes('Editor'));
  assert.ok(names.includes('Sound Tester'));
  assert.ok(names.includes('Line Checker'));
});

test('permission guards enforce admin/hod all units, unit_head own unit only, member read/respond own', () => {
  assert.equal(canManageDutyRolesForUnit('admin', '', 'console'), true);
  assert.equal(canManageDutyRolesForUnit('hod', '', 'quality-control'), true);
  assert.equal(canManageDutyRolesForUnit('unit_head', 'console', 'console'), true);
  assert.equal(canManageDutyRolesForUnit('unit_head', 'console', 'audio-editing'), false);
  assert.equal(canManageDutyRolesForUnit('member', 'console', 'console'), false);

  assert.equal(canApproveDutySwap('unit_head', 'console', 'console'), true);
  assert.equal(canApproveDutySwap('unit_head', 'console', 'maintenance-electrical'), false);
  assert.equal(canApproveDutySwap('member', 'console', 'console'), false);

  assert.equal(canRespondToRosterEntry(BASE_ROSTER[0], 'u-tobi', 'member', true), true);
  assert.equal(canRespondToRosterEntry(BASE_ROSTER[0], 'u-tobi', 'member', false), false);
  assert.equal(canRespondToRosterEntry(BASE_ROSTER[0], 'u-ngozi', 'member', true), false);
});

test('evaluateMemberCandidatesForRole highlights matching skills, flags double-booking, and counts recent duties', () => {
  const candidates = evaluateMemberCandidatesForRole({
    unitId: 'console',
    requiredSkills: ['Sound engineering'],
    date: '2026-12-13',
    serviceName: 'The Experience',
    members: BASE_MEMBERS,
    memberDetailsByUid: BASE_DETAILS,
    rosterEntries: BASE_ROSTER,
  });

  // Ngozi is available + has matching skill -> ranked #1
  assert.equal(candidates[0].member.uid, 'u-ngozi');
  assert.equal(candidates[0].hasSkillMatch, true);
  assert.equal(candidates[0].isDoubleBooked, false);
  assert.equal(candidates[0].recentDutyCount, 0);

  // Femi is available (no skill match) -> ranked #2
  assert.equal(candidates[1].member.uid, 'u-femi');
  assert.equal(candidates[1].hasSkillMatch, false);
  assert.equal(candidates[1].isDoubleBooked, false);

  // Tobi is already booked on 2026-12-13 -> flagged double_booked with 2 recent duties
  const tobi = candidates.find((c) => c.member.uid === 'u-tobi')!;
  assert.equal(tobi.isDoubleBooked, true);
  assert.equal(tobi.availability, 'double_booked');
  assert.equal(tobi.recentDutyCount, 2);

  // Pending member flagged unconfirmed
  const pending = candidates.find((c) => c.member.uid === 'u-pending')!;
  assert.equal(pending.availability, 'unconfirmed');
});

test('detectDoubleBookings catches same-date/service duplicate assignments and ignores declined duties', () => {
  const duplicateEntry: RosterEntry = {
    ...BASE_ROSTER[0],
    id: 'r-dup',
    dutyRoleId: 'role-console-stream',
    dutyRole: 'Stream Operator',
  };
  const warnings = detectDoubleBookings([...BASE_ROSTER, duplicateEntry]);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].userId, 'u-tobi');
  assert.deepEqual(warnings[0].roles, ['FOH Engineer', 'Stream Operator']);

  // Declined duplicate should not trigger a double-booking warning
  const declinedDup: RosterEntry = { ...duplicateEntry, confirmationStatus: 'declined' };
  assert.equal(detectDoubleBookings([...BASE_ROSTER, declinedDup]).length, 0);
});

test('detectUnassignedRoleGaps flags open entries, declined entries, and catalog role shortfalls', () => {
  const declinedEntry: RosterEntry = {
    ...BASE_ROSTER[0],
    confirmationStatus: 'declined',
    declineReason: 'Out of town for family event',
  };
  const gaps = detectUnassignedRoleGaps({
    dutyRoles: DEFAULT_DUTY_ROLES,
    entries: [declinedEntry],
    targetDate: '2026-12-13',
    serviceName: 'The Experience',
    unitFilter: 'console',
  });

  assert.ok(gaps.some((g) => g.kind === 'declined_entry' && g.entryId === 'r-1'));
  assert.ok(gaps.some((g) => g.kind === 'missing_catalog_slot' && g.dutyRoleName === 'Monitor Engineer'));
  assert.ok(gaps.some((g) => g.kind === 'missing_catalog_slot' && g.dutyRoleName === 'Stream Operator'));
});

test('suggestAvailableBackups prioritizes designated backup first, then skill-matched available peers', () => {
  const suggestions = suggestAvailableBackups({
    entry: BASE_ROSTER[0],
    dutyRole: DEFAULT_DUTY_ROLES[0],
    members: BASE_MEMBERS,
    memberDetailsByUid: BASE_DETAILS,
    rosterEntries: BASE_ROSTER,
  });

  assert.equal(suggestions[0].member.uid, 'u-ngozi');
  assert.equal(suggestions[0].isDesignatedBackup, true);
  assert.equal(suggestions[0].hasSkillMatch, true);
  assert.ok(suggestions.every((s) => s.member.uid !== 'u-tobi'));
  assert.ok(suggestions.every((s) => s.member.uid !== 'u-pending'));
});

test('extractLinkedSopSteps parses numbered SOP procedures cleanly', () => {
  const sop: SopRecord = {
    id: 'sop-console-powerup',
    title: 'FOH Console Power-Up',
    unitId: 'console',
    version: 'v2.1',
    summary: 'Power sequence',
    fileUrl: '',
    fileName: 'sop.pdf',
    extractedText: '1. Confirm AC power.\n2. Power on Wing console.\n3. Power on PA amps last.',
    createdBy: 'admin',
  };
  const steps = extractLinkedSopSteps(sop, 'Power-Up');
  assert.equal(steps.length, 3);
  assert.equal(steps[0], 'Confirm AC power.');
  assert.equal(steps[1], 'Power on Wing console.');
});

test('buildCopyLastWeekDrafts shifts latest service date forward +7 days and resets confirmation to pending', () => {
  assert.equal(addDaysToIsoDate('2026-12-13', 7), '2026-12-20');
  const drafts = buildCopyLastWeekDrafts({
    entries: BASE_ROSTER,
    unitScope: 'console',
  });
  assert.equal(drafts.length, 1);
  assert.equal(drafts[0].date, '2026-12-20');
  assert.equal(drafts[0].dutyRole, 'FOH Engineer');
  assert.equal(drafts[0].backupUserId, 'u-ngozi');
  assert.equal(drafts[0].confirmationStatus, 'pending');
});

test('filterQualifiedSwapPeers returns only confirmed same-unit teammates excluding requester', () => {
  const peers = filterQualifiedSwapPeers({
    entry: BASE_ROSTER[0],
    dutyRole: DEFAULT_DUTY_ROLES[0],
    currentUid: 'u-tobi',
    members: BASE_MEMBERS,
    memberDetailsByUid: {}, // Regular member cannot read teammate memberDetails
    rosterEntries: BASE_ROSTER,
  });
  const uids = peers.map((p) => p.member.uid);
  assert.deepEqual(uids.sort(), ['u-femi', 'u-ngozi']);
});
