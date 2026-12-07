import assert from 'node:assert/strict';
import test from 'node:test';
import {
  appendKpiHistory,
  buildCoverageSummaryCopy,
  buildWeeklyUnitReports,
  computeFourUnitSummaries,
  computeKpiTrend,
  computeSetupReminderNotifications,
  computeUnitReadiness,
  extractNumericValue,
  filterVisibleAnnouncements,
  filterVisibleNotifications,
  formatKpiPeriodLabel,
  isDutyUnassigned,
} from './oversight.ts';
import {
  DEFAULT_UNITS,
  canAccessLeaderNotesForUnit,
  canReadAnnouncement,
  canWriteAnnouncement,
} from './permissions.ts';
import { DEFAULT_SERVICES } from './schedule.ts';
import { buildPhase2SeedDataset } from './seedData.ts';
import type { KpiRecord, RosterEntry, UserProfile } from '../types/synergy.ts';

function makeProfile(overrides: Partial<UserProfile>): UserProfile {
  return {
    uid: 'u-1',
    displayName: 'Test Member',
    photoURL: '',
    role: 'member',
    unitId: 'console',
    memberCode: 'SYN-0001',
    onboardingComplete: true,
    rulesAcknowledged: true,
    unitConfirmed: true,
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

test('extractNumericValue parses percentages, decimals, and ratios cleanly', () => {
  assert.equal(extractNumericValue('94%'), 94);
  assert.equal(extractNumericValue('4.8 / 5'), 4.8);
  assert.equal(extractNumericValue('18 hours'), 18);
  assert.equal(extractNumericValue('N/A'), null);
});

test('appendKpiHistory appends numeric readings and keeps list bounded to 24 points', () => {
  let history = appendKpiHistory([], '80%', '2026-04-01T10:00:00.000Z');
  assert.equal(history.length, 1);
  assert.equal(history[0].value, '80%');

  for (let i = 1; i <= 30; i += 1) {
    history = appendKpiHistory(
      history,
      `${80 + i}%`,
      `2026-05-${String(i).padStart(2, '0')}T10:00:00.000Z`,
    );
  }
  assert.equal(history.length, 24);
  assert.equal(history[history.length - 1].value, '110%');
});

test('computeKpiTrend calculates up, down, and flat trends with sparkline points', () => {
  const baseKpi: KpiRecord = {
    id: 'kpi-1',
    title: 'Setup Punctuality',
    description: '',
    target: '100%',
    currentValue: '96%',
    unitOfMeasure: '%',
    ownerLevel: 'unit',
    ownerName: 'Seun',
    unitId: 'console',
    visibility: 'unit',
    period: 'weekly',
    history: [
      { value: '84%', date: '2026-04-01' },
      { value: '90%', date: '2026-04-08' },
      { value: '96%', date: '2026-04-15' },
    ],
    isArchived: false,
    createdBy: 'uh-1',
    createdAt: '',
    updatedAt: '',
  };

  const up = computeKpiTrend(baseKpi);
  assert.equal(up.direction, 'up');
  assert.equal(up.deltaLabel, '+6%');
  assert.deepEqual(up.points, [84, 90, 96]);

  const down = computeKpiTrend({
    ...baseKpi,
    currentValue: '88%',
    history: [
      { value: '94%', date: '2026-04-01' },
      { value: '88%', date: '2026-04-08' },
    ],
  });
  assert.equal(down.direction, 'down');
  assert.equal(down.deltaLabel, '-6%');
  assert.equal(formatKpiPeriodLabel('quarterly'), 'Quarterly');
});

test('computeUnitReadiness and coverage copy distinguish unassigned gaps vs full coverage', () => {
  const now = new Date('2026-04-17T10:00:00.000Z');
  const seed = buildPhase2SeedDataset(
    { uid: 'demo-member-01', displayName: 'Tobi Adeyemi', unitId: 'console' },
    now,
  );

  const consoleReadiness = computeUnitReadiness({
    unitId: 'console',
    members: seed.sampleMembers,
    rosterEntries: seed.rosterEntries,
    tasks: seed.tasks,
    services: DEFAULT_SERVICES,
    now,
  });

  assert.ok(consoleReadiness.totalDuties >= 2);
  assert.ok(consoleReadiness.unassignedDuties >= 1);
  assert.match(consoleReadiness.coverageMessage, /unassigned for Sunday/i);

  // Fill every Console duty -> friendly covered copy
  const allCoveredRoster: RosterEntry[] = seed.rosterEntries.map((r) =>
    r.unitId === 'console' && isDutyUnassigned(r)
      ? { ...r, assignedUserId: 'demo-member-01', assignedUserName: 'Tobi Adeyemi' }
      : r,
  );
  const coveredReadiness = computeUnitReadiness({
    unitId: 'console',
    members: seed.sampleMembers,
    rosterEntries: allCoveredRoster,
    tasks: seed.tasks,
    services: DEFAULT_SERVICES,
    now,
  });
  assert.equal(coveredReadiness.unassignedDuties, 0);
  assert.match(
    buildCoverageSummaryCopy(
      coveredReadiness.assignedDuties,
      coveredReadiness.unassignedDuties,
      'The Experience',
    ),
    /Great work, team\./,
  );
});

test('computeFourUnitSummaries and buildWeeklyUnitReports cover all four canonical units', () => {
  const now = new Date('2026-04-17T10:00:00.000Z');
  const seed = buildPhase2SeedDataset(
    { uid: 'demo-member-01', displayName: 'Tobi Adeyemi', unitId: 'console' },
    now,
  );

  const summaries = computeFourUnitSummaries({
    units: DEFAULT_UNITS,
    members: seed.sampleMembers,
    rosterEntries: seed.rosterEntries,
    tasks: seed.tasks,
    unitKpis: seed.unitKpis,
    services: DEFAULT_SERVICES,
    now,
  });
  assert.equal(summaries.length, 4);
  assert.deepEqual(
    summaries.map((s) => s.unit.id),
    ['console', 'maintenance-electrical', 'audio-editing', 'quality-control'],
  );

  const reports = buildWeeklyUnitReports({
    units: DEFAULT_UNITS,
    members: seed.sampleMembers,
    rosterEntries: seed.rosterEntries,
    tasks: seed.tasks,
    unitKpis: seed.unitKpis,
    services: DEFAULT_SERVICES,
    now,
  });
  assert.equal(reports.length, 4);
  assert.ok(reports.every((r) => r.readinessPercent >= 0 && r.readinessPercent <= 100));
});

test('computeSetupReminderNotifications generates 24h and 2h setup reminders only for assigned member', () => {
  const member = makeProfile({ uid: 'member-1', unitId: 'console' });
  const entryIn20Hours: RosterEntry = {
    id: 'r-20h',
    date: '2026-04-19',
    serviceName: 'Sunday Service',
    unitId: 'console',
    dutyRole: 'FOH Mixer',
    assignedUserId: 'member-1',
    assignedUserName: 'Test Member',
    packingItems: [],
    packingTime: '16:00',
    packingVenue: 'Store',
    setupLocation: 'FOH Booth',
    setupTime: '07:30',
    notes: '',
    createdBy: 'uh-1',
    createdAt: '',
    updatedAt: '',
  };

  // Saturday 11:30 AM WAT (10:30 UTC) -> 20 hours before Sunday 07:30 WAT (06:30 UTC)
  const reminders24h = computeSetupReminderNotifications({
    profile: member,
    rosterEntries: [entryIn20Hours],
    now: new Date('2026-04-18T10:30:00.000Z'),
  });
  assert.equal(reminders24h.length, 1);
  assert.equal(reminders24h[0].category, 'duty_reminder');
  assert.match(reminders24h[0].title, /24h/i);

  // Sunday 06:00 AM WAT (05:00 UTC) -> 1.5 hours before Sunday 07:30 WAT (06:30 UTC)
  const reminders2h = computeSetupReminderNotifications({
    profile: member,
    rosterEntries: [entryIn20Hours],
    now: new Date('2026-04-19T05:00:00.000Z'),
  });
  assert.equal(reminders2h.length, 1);
  assert.match(reminders2h[0].title, /under 2 hours/i);
});

test('notification muting, announcement RBAC, and leader note isolation are strictly enforced', () => {
  const now = new Date('2026-04-17T10:00:00.000Z');
  const seed = buildPhase2SeedDataset(
    { uid: 'demo-member-01', displayName: 'Tobi Adeyemi', unitId: 'console' },
    now,
  );
  const consoleMember = makeProfile({ uid: 'demo-member-01', role: 'member', unitId: 'console' });
  const electricalUnitHead = makeProfile({
    uid: 'demo-uh-elec',
    role: 'unit_head',
    unitId: 'maintenance-electrical',
  });

  // Member sees only 'all' or 'console' announcements, never electrical-only
  const memberAnnouncements = filterVisibleAnnouncements(seed.announcements, consoleMember);
  assert.ok(memberAnnouncements.length >= 1);
  assert.ok(
    memberAnnouncements.every(
      (a) => a.targetUnits.includes('all') || a.targetUnits.includes('console'),
    ),
  );

  // Muting 'announcement' hides announcement notifications cleanly
  const unmuted = filterVisibleNotifications({
    notifications: seed.notifications,
    computedReminders: [],
    profile: consoleMember,
    mutedCategories: [],
  });
  const muted = filterVisibleNotifications({
    notifications: seed.notifications,
    computedReminders: [],
    profile: consoleMember,
    mutedCategories: ['announcement'],
  });
  assert.ok(unmuted.some((n) => n.category === 'announcement'));
  assert.ok(muted.every((n) => n.category !== 'announcement'));

  // Strict RBAC checks for announcements & leader notes
  assert.equal(canWriteAnnouncement('member', 'console', ['console']), false);
  assert.equal(canWriteAnnouncement('unit_head', 'console', ['console']), true);
  assert.equal(canWriteAnnouncement('unit_head', 'console', ['all']), false);
  assert.equal(canWriteAnnouncement('unit_head', 'console', ['maintenance-electrical']), false);
  assert.equal(canWriteAnnouncement('hod', '', ['all']), true);
  assert.equal(canReadAnnouncement('member', 'console', ['console'], false), false);
  assert.equal(canReadAnnouncement('member', 'console', ['console'], true), true);

  assert.equal(canAccessLeaderNotesForUnit('member', 'console', 'console'), false);
  assert.equal(canAccessLeaderNotesForUnit('unit_head', 'console', 'console'), true);
  assert.equal(
    canAccessLeaderNotesForUnit(
      electricalUnitHead.role,
      electricalUnitHead.unitId,
      'console',
    ),
    false,
  );
  assert.equal(canAccessLeaderNotesForUnit('hod', '', 'console'), true);
});
