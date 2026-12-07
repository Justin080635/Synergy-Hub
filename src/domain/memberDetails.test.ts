import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMembersCsv,
  canViewMemberDetails,
  filterMembersWithDetails,
  formatBirthdayLabel,
  getBirthdaysInMonth,
  getOnboardingScreenSequence,
  HOBBY_SUGGESTIONS,
  isBirthdayTodayInLagos,
  sanitizeMemberDetailsInput,
  scopeMemberDetailsForViewer,
  SKILL_SUGGESTIONS,
  validateOnboardingScreen,
} from './memberDetails.ts';
import { DEFAULT_UNITS } from './permissions.ts';
import type { MemberDetails, UserProfile } from '../types/synergy.ts';

function makeUser(overrides: Partial<UserProfile>): UserProfile {
  return {
    uid: 'u1',
    displayName: 'Tobi Adebayo',
    photoURL: '',
    role: 'member',
    unitId: 'console',
    memberCode: 'DCN-CON101',
    onboardingComplete: true,
    rulesAcknowledged: true,
    unitConfirmed: true,
    isActive: true,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function makeDetails(overrides: Partial<MemberDetails>): MemberDetails {
  return {
    uid: 'u1',
    unitId: 'console',
    preferredName: 'Tobi Adebayo',
    birthdayDay: 7,
    birthdayMonth: 12,
    birthdayYear: 2001,
    memberType: 'student',
    academicDepartment: 'Faculty of Engineering',
    course: 'Electrical Engineering',
    level: '400 Level',
    hostel: 'Moremi Hall',
    hobbies: ['Music', 'Gaming'],
    skills: ['Sound engineering', 'Video editing'],
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

test('suggestion catalogs match required hobby and skill lists', () => {
  assert.equal(HOBBY_SUGGESTIONS.length, 12);
  assert.ok(HOBBY_SUGGESTIONS.includes('Videography'));
  assert.ok(HOBBY_SUGGESTIONS.includes('Dancing'));

  assert.equal(SKILL_SUGGESTIONS.length, 15);
  assert.ok(SKILL_SUGGESTIONS.includes('Sound engineering'));
  assert.ok(SKILL_SUGGESTIONS.includes('Video editing'));
  assert.ok(SKILL_SUGGESTIONS.includes('Electrical work'));
  assert.ok(SKILL_SUGGESTIONS.includes('Driving'));
});

test('onboarding screen sequence includes student_details ONLY for students and skips straight to personal for professionals', () => {
  const studentFull = getOnboardingScreenSequence('full', 'student');
  assert.deepEqual(studentFull, [
    'welcome',
    'vision',
    'mission',
    'departments',
    'basics',
    'life_stage',
    'student_details',
    'personal',
    'rules',
    'done',
  ]);

  const profFull = getOnboardingScreenSequence('full', 'professional');
  assert.deepEqual(profFull, [
    'welcome',
    'vision',
    'mission',
    'departments',
    'basics',
    'life_stage',
    'personal',
    'rules',
    'done',
  ]);
  assert.ok(!profFull.includes('student_details'));

  const detailsOnlyStudent = getOnboardingScreenSequence('details_only', 'student');
  assert.equal(detailsOnlyStudent[0], 'basics');
  assert.ok(detailsOnlyStudent.includes('student_details'));
});

test('validateOnboardingScreen enforces required fields with friendly errors and allows optional fields to be skipped', () => {
  const missingBasics = validateOnboardingScreen('basics', {
    preferredName: 'A',
    unitId: '',
    birthdayDay: 0,
    birthdayMonth: 0,
    birthdayYear: 0,
    memberType: '',
    academicDepartment: '',
    course: '',
    level: '',
    hostel: '',
    rulesAgreed: false,
  });
  assert.equal(missingBasics.valid, false);
  assert.ok(missingBasics.errors.preferredName);
  assert.ok(missingBasics.errors.unitId);
  assert.ok(missingBasics.errors.birthday);

  // Valid basics with optional birthday year omitted (0)
  const validBasicsNoYear = validateOnboardingScreen('basics', {
    preferredName: 'Adaeze',
    unitId: 'console',
    birthdayDay: 14,
    birthdayMonth: 5,
    birthdayYear: 0,
    memberType: '',
    academicDepartment: '',
    course: '',
    level: '',
    hostel: '',
    rulesAgreed: false,
  });
  assert.equal(validBasicsNoYear.valid, true);

  // Invalid date like Feb 30 rejected
  const invalidFeb = validateOnboardingScreen('basics', {
    preferredName: 'Adaeze',
    unitId: 'console',
    birthdayDay: 30,
    birthdayMonth: 2,
    birthdayYear: 0,
    memberType: '',
    academicDepartment: '',
    course: '',
    level: '',
    hostel: '',
    rulesAgreed: false,
  });
  assert.equal(invalidFeb.valid, false);
  assert.ok(invalidFeb.errors.birthday);

  // Student details requires department, course, hostel — level is optional
  const validStudentNoLevel = validateOnboardingScreen('student_details', {
    preferredName: 'Adaeze',
    unitId: 'console',
    birthdayDay: 14,
    birthdayMonth: 5,
    birthdayYear: 0,
    memberType: 'student',
    academicDepartment: 'Faculty of Science',
    course: 'Computer Science',
    level: '',
    hostel: 'Off-campus',
    rulesAgreed: false,
  });
  assert.equal(validStudentNoLevel.valid, true);

  // Personal screen is always skippable
  const skippedPersonal = validateOnboardingScreen('personal', {
    preferredName: 'Adaeze',
    unitId: 'console',
    birthdayDay: 14,
    birthdayMonth: 5,
    birthdayYear: 0,
    memberType: 'professional',
    academicDepartment: '',
    course: '',
    level: '',
    hostel: '',
    rulesAgreed: false,
  });
  assert.equal(skippedPersonal.valid, true);
});

test('sanitizeMemberDetailsInput clears student fields when switching to professional and deduplicates tags', () => {
  const cleaned = sanitizeMemberDetailsInput({
    uid: 'u-prof',
    unitId: 'console',
    preferredName: '  Chinedu  ',
    birthdayDay: 20,
    birthdayMonth: 3,
    birthdayYear: 0,
    memberType: 'professional',
    academicDepartment: 'Old Faculty',
    course: 'Old Course',
    level: '400 Level',
    hostel: 'Old Hall',
    hobbies: ['Music', 'music', '  Photography '],
    skills: ['Video editing', 'VIDEO EDITING', 'Electrical work'],
  });
  assert.equal(cleaned.academicDepartment, '');
  assert.equal(cleaned.course, '');
  assert.equal(cleaned.level, '');
  assert.equal(cleaned.hostel, '');
  assert.deepEqual(cleaned.hobbies, ['Music', 'Photography']);
  assert.deepEqual(cleaned.skills, ['Video editing', 'Electrical work']);
});

test('privacy scoping strictly enforces member=self only, unit_head=own unit only, hod/admin=all', () => {
  const consoleMember = makeUser({ uid: 'm-con', role: 'member', unitId: 'console' });
  const consoleHead = makeUser({ uid: 'uh-con', role: 'unit_head', unitId: 'console' });
  const hod = makeUser({ uid: 'hod-1', role: 'hod', unitId: '' });

  const allDetails: MemberDetails[] = [
    makeDetails({ uid: 'm-con', unitId: 'console' }),
    makeDetails({ uid: 'm-con-2', unitId: 'console' }),
    makeDetails({ uid: 'm-elec', unitId: 'maintenance-electrical' }),
  ];

  // Member sees ONLY self
  assert.equal(canViewMemberDetails(consoleMember, 'm-con', 'console'), true);
  assert.equal(canViewMemberDetails(consoleMember, 'm-con-2', 'console'), false);
  const memberScoped = scopeMemberDetailsForViewer(consoleMember, allDetails);
  assert.deepEqual(Object.keys(memberScoped), ['m-con']);

  // Unit head sees ONLY own unit
  assert.equal(canViewMemberDetails(consoleHead, 'm-con-2', 'console'), true);
  assert.equal(canViewMemberDetails(consoleHead, 'm-elec', 'maintenance-electrical'), false);
  const headScoped = scopeMemberDetailsForViewer(consoleHead, allDetails);
  assert.deepEqual(Object.keys(headScoped).sort(), ['m-con', 'm-con-2']);

  // HOD sees ALL
  const hodScoped = scopeMemberDetailsForViewer(hod, allDetails);
  assert.equal(Object.keys(hodScoped).length, 3);
});

test('birthday helpers match Africa/Lagos date and sort monthly birthdays chronologically', () => {
  const dec7 = new Date('2026-12-07T11:00:00+01:00');
  const d1 = makeDetails({ uid: 'u1', birthdayMonth: 12, birthdayDay: 7, birthdayYear: 2000 });
  const d2 = makeDetails({ uid: 'u2', birthdayMonth: 12, birthdayDay: 22, birthdayYear: 0 });
  const d3 = makeDetails({ uid: 'u3', birthdayMonth: 4, birthdayDay: 10, birthdayYear: 1998 });

  assert.equal(isBirthdayTodayInLagos(d1, dec7), true);
  assert.equal(isBirthdayTodayInLagos(d2, dec7), false);
  assert.equal(formatBirthdayLabel(d2), 'December 22');
  assert.equal(formatBirthdayLabel(d1, { includeYear: true }), 'December 7, 2000');

  const users = [
    makeUser({ uid: 'u2', displayName: 'Zara' }),
    makeUser({ uid: 'u1', displayName: 'Tobi' }),
    makeUser({ uid: 'u3', displayName: 'Bola' }),
  ];
  const decBirthdays = getBirthdaysInMonth(users, { u1: d1, u2: d2, u3: d3 }, dec7);
  assert.equal(decBirthdays.length, 2);
  assert.equal(decBirthdays[0].member.uid, 'u1');
  assert.equal(decBirthdays[0].isToday, true);
  assert.equal(decBirthdays[1].member.uid, 'u2');
});

test('filterMembersWithDetails filters by type, hostel, skill, birthday month, and exports valid CSV', () => {
  const members = [
    makeUser({ uid: 'u1', displayName: 'Tobi Adebayo', unitId: 'console' }),
    makeUser({ uid: 'u2', displayName: 'Bola Adesina', unitId: 'maintenance-electrical' }),
    makeUser({ uid: 'u3', displayName: 'Damilola Eze', unitId: 'audio-editing' }),
  ];
  const detailsByUid: Record<string, MemberDetails> = {
    u1: makeDetails({
      uid: 'u1',
      unitId: 'console',
      memberType: 'student',
      hostel: 'Moremi Hall',
      skills: ['Sound engineering', 'Video editing'],
      birthdayMonth: 12,
      birthdayDay: 7,
    }),
    u2: makeDetails({
      uid: 'u2',
      unitId: 'maintenance-electrical',
      memberType: 'professional',
      hostel: '',
      skills: ['Electrical work', 'Driving'],
      birthdayMonth: 3,
      birthdayDay: 19,
    }),
    u3: makeDetails({
      uid: 'u3',
      unitId: 'audio-editing',
      memberType: 'student',
      hostel: 'Off-campus',
      skills: ['Video editing', 'Music production'],
      birthdayMonth: 12,
      birthdayDay: 18,
    }),
  };

  const videoEditors = filterMembersWithDetails(members, detailsByUid, {
    searchQuery: '',
    unitFilter: 'all',
    statusFilter: 'all',
    memberTypeFilter: 'all',
    hostelFilter: 'all',
    skillFilter: 'Video editing',
    birthdayMonthFilter: 0,
  });
  assert.deepEqual(videoEditors.map((m) => m.uid), ['u1', 'u3']);

  const offCampusStudents = filterMembersWithDetails(members, detailsByUid, {
    searchQuery: '',
    unitFilter: 'all',
    statusFilter: 'all',
    memberTypeFilter: 'student',
    hostelFilter: 'Off-campus',
    skillFilter: 'all',
    birthdayMonthFilter: 12,
  });
  assert.deepEqual(offCampusStudents.map((m) => m.uid), ['u3']);

  const csv = buildMembersCsv(videoEditors, detailsByUid, DEFAULT_UNITS);
  const lines = csv.split('\n');
  assert.equal(lines.length, 3);
  assert.ok(lines[0].includes('Name,Member Code,Role,Unit,Status,Type,Birthday'));
  assert.ok(lines[1].includes('Tobi Adebayo'));
  assert.ok(lines[2].includes('Off-campus'));
});
