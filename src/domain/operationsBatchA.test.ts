import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyOperationalMetricsToUnitKpis,
  buildUpcomingCalendarEvents,
  carryOverOpenIssues,
  classifyAttendancePunctuality,
  computeHodReportAggregation,
  computeOverallUnitAttendanceRate,
  computePostServiceReportReminders,
  computeUnitAttendanceSnapshot,
  evaluateTenDayAvailabilityPrompt,
  expandWeeklyAvailabilityDrafts,
  generateRotatingEventQrPayload,
  parseAndValidateEventQrPayload,
  parseMemberQrPayload,
  prefillPostServiceReport,
} from './operationsBatchA.ts';
import { evaluateMemberCandidatesForRole } from './rosterRoles.ts';
import type {
  AttendanceRecord,
  CheckInSession,
  KpiRecord,
  MemberAvailabilityRecord,
  PostServiceReport,
  RosterEntry,
  ServiceSchedule,
  UserProfile,
} from '../types/synergy';

const SAMPLE_SCHEDULES: ServiceSchedule[] = [
  {
    id: 'sunday-service',
    name: 'Sunday Service',
    dayOfWeek: 0,
    startTime: '08:30',
    setupDayOfWeek: 0,
    setupTime: '07:00',
    timezone: 'Africa/Lagos',
    isActive: true,
  },
  {
    id: 'wednesday-service',
    name: 'Wednesday Service',
    dayOfWeek: 3,
    startTime: '17:30',
    setupDayOfWeek: 3,
    setupTime: '16:30',
    timezone: 'Africa/Lagos',
    isActive: true,
  },
];

const SAMPLE_MEMBERS: UserProfile[] = [
  {
    uid: 'u-con-1',
    displayName: 'Tunde FOH',
    photoURL: '',
    role: 'member',
    unitId: 'console',
    memberCode: 'DCN-CON101',
    onboardingComplete: true,
    rulesAcknowledged: true,
    unitConfirmed: true,
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    uid: 'u-con-2',
    displayName: 'Amaka Monitors',
    photoURL: '',
    role: 'member',
    unitId: 'console',
    memberCode: 'DCN-CON108',
    onboardingComplete: true,
    rulesAcknowledged: true,
    unitConfirmed: true,
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    uid: 'u-con-3',
    displayName: 'Chidi Stream',
    photoURL: '',
    role: 'member',
    unitId: 'console',
    memberCode: 'DCN-CON112',
    onboardingComplete: true,
    rulesAcknowledged: true,
    unitConfirmed: true,
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

const SAMPLE_LEADER: UserProfile = {
  uid: 'lead-1',
  displayName: 'Console Lead',
  photoURL: '',
  role: 'unit_head',
  unitId: 'console',
  memberCode: 'DCN-CON001',
  onboardingComplete: true,
  rulesAcknowledged: true,
  unitConfirmed: true,
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const SAMPLE_ROSTER: RosterEntry[] = [
  {
    id: 'r-1',
    date: '2026-12-13',
    serviceName: 'Sunday Service',
    eventType: 'service',
    unitId: 'console',
    dutyRole: 'FOH Engineer',
    assignedUserId: 'u-con-1',
    assignedUserName: 'Tunde FOH',
    packingItems: ['X32 Mixer'],
    packingTime: '6:30 AM',
    packingVenue: 'Main Store',
    setupLocation: 'FOH Desk',
    setupTime: '07:00',
    notes: '',
    createdBy: 'lead-1',
  },
  {
    id: 'r-2',
    date: '2026-12-13',
    serviceName: 'Sunday Service',
    eventType: 'service',
    unitId: 'console',
    dutyRole: 'Monitor Engineer',
    assignedUserId: 'u-con-2',
    assignedUserName: 'Amaka Monitors',
    packingItems: ['Wedges'],
    packingTime: '6:30 AM',
    packingVenue: 'Main Store',
    setupLocation: 'Stage Left',
    setupTime: '07:00',
    notes: '',
    createdBy: 'lead-1',
  },
];

test('QR check-in: parses member QR payloads cleanly (URL & raw code)', () => {
  assert.equal(parseMemberQrPayload('https://synergy.app/verify/DCN-CON108'), 'DCN-CON108');
  assert.equal(parseMemberQrPayload('/verify/dcn-con101?foo=1'), 'DCN-CON101');
  assert.equal(parseMemberQrPayload('  DCN-ELC204  '), 'DCN-ELC204');
  assert.equal(parseMemberQrPayload('not-a-valid-code'), null);
});

test('QR check-in: rotating Event QR token validates within window and rejects expired/wrong tokens', () => {
  const session: CheckInSession = {
    id: 'sess-sun-1',
    eventDate: '2026-12-13',
    serviceName: 'Sunday Service',
    eventType: 'service',
    unitScope: 'console',
    setupTime: '07:00',
    secretSalt: 'seed-998877',
    isActive: true,
    createdBy: 'lead-1',
    createdByName: 'Console Lead',
  };

  const t0 = Date.UTC(2026, 11, 13, 5, 50, 5);
  const generated = generateRotatingEventQrPayload(session, t0);
  assert.ok(generated.payload.startsWith('SYNERGY-CHECKIN|sess-sun-1|'));

  const okNow = parseAndValidateEventQrPayload(generated.payload, [session], t0 + 10_000);
  assert.equal(okNow.valid, true);
  assert.equal(okNow.session?.id, 'sess-sun-1');

  const okShort = parseAndValidateEventQrPayload(generated.shortCode, [session], t0 + 10_000);
  assert.equal(okShort.valid, true);

  const okGrace = parseAndValidateEventQrPayload(generated.payload, [session], t0 + 35_000);
  assert.equal(okGrace.valid, true);

  const expired = parseAndValidateEventQrPayload(generated.payload, [session], t0 + 95_000);
  assert.equal(expired.valid, false);
  assert.match(expired.error ?? '', /expired/i);

  const forged = parseAndValidateEventQrPayload(
    `SYNERGY-CHECKIN|sess-sun-1|${generated.slot}|DEADBEEF`,
    [session],
    t0,
  );
  assert.equal(forged.valid, false);
});

test('QR check-in: classifies Early, On time, and Late accurately against Africa/Lagos setup time', () => {
  // Setup time is 07:00 WAT (06:00 UTC)
  assert.equal(
    classifyAttendancePunctuality(Date.parse('2026-12-13T05:45:00.000Z'), '2026-12-13', '07:00'),
    'early',
  );
  assert.equal(
    classifyAttendancePunctuality(Date.parse('2026-12-13T06:03:00.000Z'), '2026-12-13', '07:00'),
    'on_time',
  );
  assert.equal(
    classifyAttendancePunctuality(Date.parse('2026-12-13T06:14:00.000Z'), '2026-12-13', '07:00'),
    'late',
  );
});

test('QR check-in: unit arrivals & missing snapshot + attendance rate KPI linking', () => {
  const attendance: AttendanceRecord[] = [
    {
      id: 'att-1',
      sessionId: 'sess-sun-1',
      eventDate: '2026-12-13',
      serviceName: 'Sunday Service',
      eventType: 'service',
      unitId: 'console',
      userId: 'u-con-1',
      memberName: 'Tunde FOH',
      memberPhotoURL: '',
      memberCode: 'DCN-CON101',
      checkedInAtIso: '2026-12-13T05:48:00.000Z',
      setupTime: '07:00',
      punctuality: 'early',
      method: 'leader_scan',
      recordedBy: 'lead-1',
      recordedByName: 'Console Lead',
    },
  ];

  const snapshot = computeUnitAttendanceSnapshot({
    unitId: 'console',
    eventDate: '2026-12-13',
    serviceName: 'Sunday Service',
    eventType: 'service',
    members: SAMPLE_MEMBERS,
    rosterEntries: SAMPLE_ROSTER,
    attendanceRecords: attendance,
  });

  assert.equal(snapshot.expectedCount, 3);
  assert.equal(snapshot.arrived.length, 1);
  assert.equal(snapshot.missing.length, 2);
  // Rostered missing member (u-con-2) sorted before non-rostered (u-con-3)
  assert.equal(snapshot.missing[0].uid, 'u-con-2');
  assert.equal(snapshot.attendanceRatePercent, 33);

  const overall = computeOverallUnitAttendanceRate({
    unitId: 'console',
    attendanceRecords: attendance,
    confirmedMemberCount: 3,
  });
  assert.equal(overall.attendanceRatePercent, 33);
  assert.equal(overall.punctualityRatePercent, 100);
});

test('Availability calendar: 10-day prompt, weekly repeat expansion, and roster candidate ranking', () => {
  const now = new Date('2026-12-08T10:00:00Z');
  const events = buildUpcomingCalendarEvents(SAMPLE_SCHEDULES, now, 3);
  assert.ok(events.length >= 6);

  const weeklyDrafts = expandWeeklyAvailabilityDrafts({
    userId: 'u-con-2',
    memberName: 'Amaka Monitors',
    unitId: 'console',
    date: '2026-12-13',
    eventType: 'service',
    serviceName: 'Sunday Service',
    status: 'unavailable',
    reason: 'Away for university exams',
    repeatWeekly: true,
    dayOfWeek: 0,
    weeksCount: 4,
  });
  assert.equal(weeklyDrafts.length, 4);
  assert.equal(weeklyDrafts[1].date, '2026-12-20');
  assert.equal(weeklyDrafts[3].date, '2027-01-03');

  const prompt = evaluateTenDayAvailabilityPrompt({
    userId: 'u-con-1',
    upcomingEvents: events,
    availabilityRecords: [],
    now,
  });
  assert.equal(prompt.showPrompt, true);
  assert.ok(prompt.unrespondedCount >= 2);

  const availabilityRecords: MemberAvailabilityRecord[] = [
    {
      id: 'avail-1',
      userId: 'u-con-3',
      memberName: 'Chidi Stream',
      unitId: 'console',
      date: '2026-12-13',
      eventType: 'service',
      serviceName: 'Sunday Service',
      status: 'available',
      reason: '',
      repeatWeekly: false,
      dayOfWeek: 0,
    },
    {
      id: 'avail-2',
      userId: 'u-con-2',
      memberName: 'Amaka Monitors',
      unitId: 'console',
      date: '2026-12-13',
      eventType: 'service',
      serviceName: 'Sunday Service',
      status: 'unavailable',
      reason: 'Family travel out of town',
      repeatWeekly: false,
      dayOfWeek: 0,
    },
    {
      id: 'avail-3',
      userId: 'u-con-1',
      memberName: 'Tunde FOH',
      unitId: 'console',
      date: '2026-12-13',
      eventType: 'service',
      serviceName: 'Sunday Service',
      status: 'tentative',
      reason: 'Might arrive 10 mins late from shift',
      repeatWeekly: false,
      dayOfWeek: 0,
    },
  ];

  const ranked = evaluateMemberCandidatesForRole({
    unitId: 'console',
    requiredSkills: [],
    date: '2026-12-13',
    serviceName: 'Sunday Service',
    eventType: 'service',
    members: SAMPLE_MEMBERS,
    memberDetailsByUid: {},
    rosterEntries: [],
    availabilityRecords,
  });

  assert.equal(ranked[0].member.uid, 'u-con-3');
  assert.equal(ranked[0].calendarAvailability, 'available');
  assert.equal(ranked[1].member.uid, 'u-con-1');
  assert.equal(ranked[1].calendarAvailability, 'tentative');
  assert.equal(ranked[1].availabilityReason, 'Might arrive 10 mins late from shift');
  assert.equal(ranked[2].member.uid, 'u-con-2');
  assert.equal(ranked[2].calendarAvailability, 'unavailable');
  assert.equal(ranked[2].availabilityReason, 'Family travel out of town');
});

test('Post-service report: prefills roster/check-in, carries over open issues, aggregates HOD recurring issues, updates KPIs, and schedules 1h reminder', () => {
  const priorReports: PostServiceReport[] = [
    {
      id: 'rep-prev-1',
      eventDate: '2026-12-06',
      serviceName: 'Sunday Service',
      eventType: 'service',
      unitId: 'console',
      reporterUserId: 'lead-1',
      reporterName: 'Console Lead',
      overallRating: 4,
      whatWentWell: 'Clean vocal balance during worship.',
      issues: [
        {
          id: 'iss-1',
          type: 'audio',
          severity: 'high',
          resolved: false,
          notes: 'Wireless handheld mic #3 intermittent dropout',
        },
        {
          id: 'iss-2',
          type: 'staffing_readiness',
          severity: 'low',
          resolved: true,
          notes: 'Late mic stand swap',
        },
      ],
      equipmentFaults: 'Handheld mic #3 RF dropout',
      attendanceCount: 4,
      expectedCount: 4,
      followUpActions: 'Inspect antenna combiner before next Sunday',
      rosterSummary: 'FOH: Tunde',
    },
    {
      id: 'rep-prev-2',
      eventDate: '2026-12-09',
      serviceName: 'Wednesday Service',
      eventType: 'service',
      unitId: 'quality-control',
      reporterUserId: 'lead-qc',
      reporterName: 'QC Lead',
      overallRating: 3,
      whatWentWell: 'Stream loudness on target.',
      issues: [
        {
          id: 'iss-3',
          type: 'audio',
          severity: 'medium',
          resolved: false,
          notes: 'Wireless handheld mic #3 dropout noted during sermon',
        },
      ],
      equipmentFaults: 'Handheld mic #3',
      attendanceCount: 3,
      expectedCount: 3,
      followUpActions: 'Coordinate with Console unit',
      rosterSummary: 'QC: Chidi',
    },
  ];

  const carried = carryOverOpenIssues('console', priorReports);
  assert.equal(carried.length, 1);
  assert.equal(carried[0].carriedOverFromReportId, 'rep-prev-1');
  assert.equal(carried[0].resolved, false);

  const prefill = prefillPostServiceReport({
    unitId: 'console',
    eventDate: '2026-12-13',
    serviceName: 'Sunday Service',
    eventType: 'service',
    rosterEntries: SAMPLE_ROSTER,
    attendanceRecords: [
      {
        id: 'att-1',
        sessionId: 'sess-1',
        eventDate: '2026-12-13',
        serviceName: 'Sunday Service',
        eventType: 'service',
        unitId: 'console',
        userId: 'u-con-1',
        memberName: 'Tunde FOH',
        memberPhotoURL: '',
        memberCode: 'DCN-CON101',
        checkedInAtIso: '2026-12-13T05:50:00.000Z',
        setupTime: '07:00',
        punctuality: 'early',
        method: 'event_qr',
        recordedBy: 'u-con-1',
        recordedByName: 'Tunde FOH',
      },
    ],
    existingReports: priorReports,
    unitMembers: SAMPLE_MEMBERS,
  });

  assert.equal(prefill.attendanceCount, 1);
  assert.equal(prefill.expectedCount, 3);
  assert.equal(prefill.carriedOverIssues.length, 1);
  assert.match(prefill.rosterSummary, /Tunde FOH/);

  const hodAgg = computeHodReportAggregation(priorReports);
  assert.equal(hodAgg.totalReports, 2);
  assert.equal(hodAgg.departmentAvgRating, 3.5);
  assert.equal(hodAgg.totalOpenIssues, 2);
  assert.equal(hodAgg.recurringIssues.length, 1);
  assert.equal(hodAgg.recurringIssues[0].type, 'audio');
  assert.equal(hodAgg.recurringIssues[0].count, 2);

  const unitKpis: KpiRecord[] = [
    {
      id: 'kpi-att',
      title: 'Unit Attendance Rate',
      description: 'Percentage of rostered team members checking in on time.',
      target: '95%',
      currentValue: '80%',
      unitOfMeasure: '%',
      ownerLevel: 'unit',
      unitId: 'console',
      visibility: 'unit',
      period: 'Q4 2026',
      createdBy: 'lead-1',
    },
    {
      id: 'kpi-rating',
      title: 'Post-Service Quality Rating',
      description: 'Average post-service execution rating.',
      target: '4.5',
      currentValue: '3.5',
      unitOfMeasure: '/5',
      ownerLevel: 'unit',
      unitId: 'console',
      visibility: 'unit',
      period: 'Q4 2026',
      createdBy: 'lead-1',
    },
  ];

  const updatedKpis = applyOperationalMetricsToUnitKpis({
    unitId: 'console',
    unitKpis,
    confirmedMemberCount: 2,
    dateIso: '2026-12-13',
    attendanceRecords: [
      {
        id: 'att-1',
        sessionId: 's1',
        eventDate: '2026-12-13',
        serviceName: 'Sunday Service',
        eventType: 'service',
        unitId: 'console',
        userId: 'u-con-1',
        memberName: 'Tunde FOH',
        memberPhotoURL: '',
        memberCode: 'DCN-CON101',
        checkedInAtIso: '2026-12-13T05:50:00.000Z',
        setupTime: '07:00',
        punctuality: 'early',
        method: 'leader_scan',
        recordedBy: 'lead-1',
        recordedByName: 'Console Lead',
      },
      {
        id: 'att-2',
        sessionId: 's1',
        eventDate: '2026-12-13',
        serviceName: 'Sunday Service',
        eventType: 'service',
        unitId: 'console',
        userId: 'u-con-2',
        memberName: 'Amaka Monitors',
        memberPhotoURL: '',
        memberCode: 'DCN-CON108',
        checkedInAtIso: '2026-12-13T06:00:00.000Z',
        setupTime: '07:00',
        punctuality: 'on_time',
        method: 'event_qr',
        recordedBy: 'u-con-2',
        recordedByName: 'Amaka Monitors',
      },
    ],
    reports: priorReports,
  });

  assert.equal(updatedKpis.find((k) => k.id === 'kpi-att')?.currentValue, '100%');
  assert.equal(updatedKpis.find((k) => k.id === 'kpi-rating')?.currentValue, '4');

  // 1-hour post-service reminder fires when 1h after service end has elapsed and no report exists yet
  // Sunday Service starts 08:30 WAT, ends 10:30 WAT, 1h reminder at 11:30 WAT (10:30 UTC)
  const reminders = computePostServiceReportReminders({
    profile: SAMPLE_LEADER,
    services: SAMPLE_SCHEDULES,
    reports: [],
    now: new Date('2026-12-13T11:00:00Z'),
  });
  assert.equal(reminders.length, 1);
  assert.match(reminders[0].title, /Post-service report due/i);
});
