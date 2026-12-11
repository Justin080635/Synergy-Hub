import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_TRAINING_COMPETENCIES,
  applyTrainingReadinessToUnitKpis,
  buildShoutOutSuggestionForMilestone,
  buildTeamTrainingMatrix,
  buildTrainingProgressId,
  canDeleteShoutOut,
  canEditMemberTraining,
  canFeatureShoutOut,
  canReadShoutOut,
  computeMemberTrainingSummary,
  filterShoutOutsByFeed,
  resolveMemberTrainingLevelForRole,
  toggleShoutOutThumbsUp,
} from './operationsBatchB';
import { detectRosterConflict, enqueueActionLatestWins } from './offlineQueue';
import { buildOfflineSafeSnapshot } from './workspaceCache';
import type {
  KpiRecord,
  MemberAvailabilityRecord,
  MemberTrainingProgress,
  MinistryContent,
  OfflineQueuedAction,
  RosterEntry,
  ShoutOutRecord,
  UserProfile,
} from '../types/synergy';

const TEST_MINISTRY_CONTENT: MinistryContent = {
  id: 'default',
  welcomeMessage: 'Welcome to Synergy Hub.',
  visionTitle: 'Vision',
  visionBody: 'Serve with clarity.',
  missionTitle: 'Mission',
  missionBody: 'Excellence in every service.',
  unitCopy: {
    console: { summary: 'Console', details: 'FOH mixing' },
    'maintenance-electrical': { summary: 'Power', details: 'Stage power' },
    'audio-editing': { summary: 'Audio', details: 'Mastering' },
    'quality-control': { summary: 'QC', details: 'Audits' },
  },
};

function makeUser(overrides: Partial<UserProfile>): UserProfile {
  return {
    uid: 'u-1',
    displayName: 'Tobi Adebayo',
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
    ...overrides,
  };
}

test('Training permissions: Unit Head, HOD, Admin, and designated trainers can edit; members cannot self-promote', () => {
  const member = makeUser({ uid: 'm1', role: 'member', unitId: 'console' });
  const trainer = makeUser({ uid: 'trainer1', role: 'member', unitId: 'console' });
  const consoleHead = makeUser({ uid: 'uh1', role: 'unit_head', unitId: 'console' });
  const elecHead = makeUser({
    uid: 'uh2',
    role: 'unit_head',
    unitId: 'maintenance-electrical',
  });
  const hod = makeUser({ uid: 'hod1', role: 'hod', unitId: '' });

  const progress: MemberTrainingProgress[] = [
    {
      id: buildTrainingProgressId('trainer1', 'comp-console-patch'),
      userId: 'trainer1',
      memberName: 'Ngozi Chukwu',
      unitId: 'console',
      competencyId: 'comp-console-patch',
      level: 'can_train',
      note: 'Certified trainer',
      assessedDate: '2026-03-01',
      updatedBy: 'uh1',
      updatedByName: 'Seun Babalola',
      signOffRequested: false,
    },
  ];

  // Member cannot edit self or others
  assert.equal(canEditMemberTraining(member, 'console', 'm1', progress), false);
  assert.equal(canEditMemberTraining(member, 'console', 'trainer1', progress), false);

  // Designated trainer can edit teammates in same unit, NOT self, NOT other units
  assert.equal(canEditMemberTraining(trainer, 'console', 'm1', progress), true);
  assert.equal(canEditMemberTraining(trainer, 'console', 'trainer1', progress), false);
  assert.equal(
    canEditMemberTraining(trainer, 'maintenance-electrical', 'm2', progress),
    false,
  );

  // Unit head scoped to own unit only
  assert.equal(canEditMemberTraining(consoleHead, 'console', 'm1', progress), true);
  assert.equal(canEditMemberTraining(elecHead, 'console', 'm1', progress), false);

  // HOD can edit any unit
  assert.equal(canEditMemberTraining(hod, 'console', 'm1', progress), true);
  assert.equal(
    canEditMemberTraining(hod, 'maintenance-electrical', 'm2', progress),
    true,
  );
});

test('Training summary, role badge for SmartMemberPicker, team matrix, KPI feed, and shout-out suggestion', () => {
  const members: UserProfile[] = [
    makeUser({ uid: 'm1', displayName: 'Tobi Adebayo', unitId: 'console' }),
    makeUser({ uid: 'm2', displayName: 'Ngozi Chukwu', unitId: 'console' }),
  ];

  const progress: MemberTrainingProgress[] = [
    {
      id: buildTrainingProgressId('m1', 'comp-console-patch'),
      userId: 'm1',
      memberName: 'Tobi Adebayo',
      unitId: 'console',
      competencyId: 'comp-console-patch',
      level: 'independent',
      note: 'Clean stage patching',
      assessedDate: '2026-04-01',
      updatedBy: 'uh1',
      updatedByName: 'Seun Babalola',
      signOffRequested: false,
    },
    {
      id: buildTrainingProgressId('m1', 'comp-console-linecheck'),
      userId: 'm1',
      memberName: 'Tobi Adebayo',
      unitId: 'console',
      competencyId: 'comp-console-linecheck',
      level: 'can_assist',
      note: 'Working on gain staging',
      assessedDate: '2026-04-02',
      updatedBy: 'uh1',
      updatedByName: 'Seun Babalola',
      signOffRequested: true,
    },
    {
      id: buildTrainingProgressId('m2', 'comp-console-patch'),
      userId: 'm2',
      memberName: 'Ngozi Chukwu',
      unitId: 'console',
      competencyId: 'comp-console-patch',
      level: 'can_train',
      note: 'Lead trainer',
      assessedDate: '2026-03-20',
      updatedBy: 'uh1',
      updatedByName: 'Seun Babalola',
      signOffRequested: false,
    },
    {
      id: buildTrainingProgressId('m2', 'comp-console-broadcast'),
      userId: 'm2',
      memberName: 'Ngozi Chukwu',
      unitId: 'console',
      competencyId: 'comp-console-broadcast',
      level: 'independent',
      note: 'Solid monitor mixes',
      assessedDate: '2026-03-25',
      updatedBy: 'uh1',
      updatedByName: 'Seun Babalola',
      signOffRequested: false,
    },
  ];

  const summary = computeMemberTrainingSummary(
    'm1',
    'console',
    DEFAULT_TRAINING_COMPETENCIES,
    progress,
  );
  assert.equal(summary.totalCompetencies, 4);
  assert.equal(summary.independentOrAboveCount, 1);
  assert.equal(summary.pendingSignOffCount, 1);

  // Role badge for FOH Engineer checks patch + linecheck + feedback -> lowest is learning
  const fohBadge = resolveMemberTrainingLevelForRole(
    'm1',
    'console',
    'FOH Engineer',
    DEFAULT_TRAINING_COMPETENCIES,
    progress,
  );
  assert.ok(fohBadge);
  assert.equal(fohBadge.level, 'learning');
  assert.equal(fohBadge.readyForRole, false);

  // Stream Operator maps to comp-console-broadcast -> Ngozi is Independent
  const streamBadge = resolveMemberTrainingLevelForRole(
    'm2',
    'console',
    'Stream Operator',
    DEFAULT_TRAINING_COMPETENCIES,
    progress,
  );
  assert.ok(streamBadge);
  assert.equal(streamBadge.level, 'independent');
  assert.equal(streamBadge.readyForRole, true);

  // Matrix & KPI sync
  const matrix = buildTeamTrainingMatrix(
    'console',
    members,
    DEFAULT_TRAINING_COMPETENCIES,
    progress,
  );
  assert.equal(matrix.rows.length, 2);
  assert.equal(matrix.pendingSignOffCount, 1);
  assert.equal(matrix.unitReadinessPercent, 38); // 3 of 8 cells independent/can_train

  const kpis: KpiRecord[] = [
    {
      id: 'kpi-con-training',
      title: 'Unit Training Readiness',
      description: 'Percentage of unit competencies signed off at Independent or higher.',
      target: '80%',
      currentValue: '25%',
      unitOfMeasure: '%',
      period: 'Q2 2026',
      ownerLevel: 'unit',
      unitId: 'console',
      visibility: 'unit',
      isArchived: false,
      createdBy: 'uh1',
    },
  ];

  const { updatedKpis, changedKpiId } = applyTrainingReadinessToUnitKpis(
    kpis,
    'console',
    matrix.unitReadinessPercent,
  );
  assert.equal(changedKpiId, 'kpi-con-training');
  assert.equal(updatedKpis[0].currentValue, '38%');

  // Shout-out suggestion triggers on promotion to independent or can_train
  const suggestion = buildShoutOutSuggestionForMilestone({
    member: members[0],
    unitId: 'console',
    competency: DEFAULT_TRAINING_COMPETENCIES[1],
    previousLevel: 'can_assist',
    nextLevel: 'independent',
  });
  assert.ok(suggestion);
  assert.match(suggestion.suggestedMessage, /Independent/);

  // Demotion or learning->can_assist does not trigger celebration suggestion
  assert.equal(
    buildShoutOutSuggestionForMilestone({
      member: members[0],
      unitId: 'console',
      competency: DEFAULT_TRAINING_COMPETENCIES[1],
      previousLevel: 'learning',
      nextLevel: 'can_assist',
    }),
    null,
  );
});

test('Shout-out permissions, thumbs-up toggle, and featured ordering without leaderboards', () => {
  const member = makeUser({ uid: 'm1', role: 'member', unitId: 'console' });
  const consoleHead = makeUser({ uid: 'uh1', role: 'unit_head', unitId: 'console' });
  const elecHead = makeUser({
    uid: 'uh2',
    role: 'unit_head',
    unitId: 'maintenance-electrical',
  });
  const admin = makeUser({ uid: 'adm1', role: 'admin', unitId: '' });

  const consoleShout: ShoutOutRecord = {
    id: 'so-1',
    senderUserId: 'm2',
    senderName: 'Ngozi Chukwu',
    recipientUserId: 'm1',
    recipientName: 'Tobi Adebayo',
    recipientPhotoURL: '',
    recipientUnitId: 'console',
    scope: 'unit',
    unitId: 'console',
    message: 'Kept worship vocals crystal clear all morning!',
    tag: 'Calm under pressure',
    featured: false,
    likedByUserIds: [],
    createdAt: '2026-04-05T10:00:00.000Z',
  };

  assert.equal(canReadShoutOut(member, consoleShout), true);
  assert.equal(canReadShoutOut(elecHead, consoleShout), false);
  assert.equal(canFeatureShoutOut(member, consoleShout), false);
  assert.equal(canFeatureShoutOut(consoleHead, consoleShout), true);
  assert.equal(canFeatureShoutOut(elecHead, consoleShout), false);
  assert.equal(canDeleteShoutOut(member, consoleShout), false);
  assert.equal(canDeleteShoutOut(consoleHead, consoleShout), true);
  assert.equal(canDeleteShoutOut(admin, consoleShout), true);

  const liked = toggleShoutOutThumbsUp(consoleShout, 'm1');
  assert.deepEqual(liked.likedByUserIds, ['m1']);
  const unliked = toggleShoutOutThumbsUp(liked, 'm1');
  assert.deepEqual(unliked.likedByUserIds, []);

  const deptFeatured: ShoutOutRecord = {
    ...consoleShout,
    id: 'so-2',
    scope: 'department',
    featured: true,
    likedByUserIds: [],
    createdAt: '2026-04-04T10:00:00.000Z',
  };
  const popularUnfeatured: ShoutOutRecord = {
    ...consoleShout,
    id: 'so-3',
    scope: 'department',
    featured: false,
    likedByUserIds: ['a', 'b', 'c', 'd', 'e'],
    createdAt: '2026-04-06T10:00:00.000Z',
  };

  const ordered = filterShoutOutsByFeed(
    [popularUnfeatured, deptFeatured],
    'department',
    'console',
  );
  // Featured stays first; non-featured ordered chronologically (never by like count)
  assert.equal(ordered[0].id, 'so-2');
  assert.equal(ordered[1].id, 'so-3');
});

test('Offline queue: latest edit wins for personal items and detects leader roster conflicts', () => {
  const q1: OfflineQueuedAction = {
    id: 'act-1',
    uid: 'm1',
    type: 'checklist_toggle',
    entityKey: 'task-1',
    label: 'Ticked setup checklist',
    createdAtMs: 1000,
    payload: { taskId: 'task-1', done: true },
  };
  const q2: OfflineQueuedAction = {
    id: 'act-2',
    uid: 'm1',
    type: 'checklist_toggle',
    entityKey: 'task-1',
    label: 'Unchecked setup checklist',
    createdAtMs: 2000,
    payload: { taskId: 'task-1', done: false },
  };
  const merged = enqueueActionLatestWins([q1], q2);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].payload.done, false);

  // Leader roster conflict detection
  const rosterQueued: OfflineQueuedAction = {
    id: 'act-roster-1',
    uid: 'uh1',
    type: 'roster_update',
    entityKey: 'roster-1',
    label: 'Updated FOH Engineer',
    createdAtMs: 3000,
    baseUpdatedAtMs: Date.parse('2026-04-05T10:00:00.000Z'),
    payload: {
      id: 'roster-1',
      dutyRole: 'FOH Engineer',
      assignedUserId: 'm1',
      assignedUserName: 'Tobi Adebayo',
      setupTime: '15:00',
    },
  };

  const serverEntry: RosterEntry = {
    id: 'roster-1',
    date: '2026-04-12',
    serviceName: 'The Experience',
    unitId: 'console',
    dutyRole: 'FOH Engineer',
    assignedUserId: 'm2',
    assignedUserName: 'Ngozi Chukwu',
    packingItems: [],
    packingTime: '14:00',
    packingVenue: 'Tech Store',
    setupLocation: 'FOH Booth',
    setupTime: '15:00',
    notes: '',
    createdBy: 'hod1',
    updatedAt: '2026-04-05T12:00:00.000Z',
  };

  const conflict = detectRosterConflict(rosterQueued, serverEntry);
  assert.ok(conflict);
  assert.match(conflict.summary, /Roster conflict/);

  // No conflict if server entry wasn't modified after baseUpdatedAtMs
  const noConflict = detectRosterConflict(rosterQueued, {
    ...serverEntry,
    updatedAt: '2026-04-05T09:00:00.000Z',
  });
  assert.equal(noConflict, null);
});

test('Offline snapshot strictly excludes HOD KPIs, other members availability reasons, and PII', () => {
  const member = makeUser({ uid: 'm1', role: 'member', unitId: 'console' });
  const avail: MemberAvailabilityRecord[] = [
    {
      id: 'a1',
      userId: 'm1',
      memberName: 'Tobi Adebayo',
      unitId: 'console',
      date: '2026-04-12',
      serviceName: 'The Experience',
      eventType: 'service',
      status: 'available',
      reason: 'Ready early',
      repeatWeekly: false,
      dayOfWeek: 0,
    },
    {
      id: 'a2',
      userId: 'm2',
      memberName: 'Ngozi Chukwu',
      unitId: 'console',
      date: '2026-04-12',
      serviceName: 'The Experience',
      eventType: 'service',
      status: 'unavailable',
      reason: 'PRIVATE MEDICAL REASON SHOULD NEVER CACHE',
      repeatWeekly: false,
      dayOfWeek: 0,
    },
  ];
  const kpis: KpiRecord[] = [
    {
      id: 'k-unit',
      title: 'Unit Setup',
      description: 'Unit only',
      target: '95%',
      currentValue: '90%',
      unitOfMeasure: '%',
      period: 'Q2',
      ownerLevel: 'unit',
      unitId: 'console',
      visibility: 'unit',
      isArchived: false,
      createdBy: 'uh1',
    },
    {
      id: 'k-hod',
      title: 'HOD Confidential KPI',
      description: 'Secret',
      target: '100%',
      currentValue: '80%',
      unitOfMeasure: '%',
      period: 'Q2',
      ownerLevel: 'hod',
      unitId: '',
      visibility: 'leadership',
      isArchived: false,
      createdBy: 'hod1',
    },
  ];

  const snapshot = buildOfflineSafeSnapshot(member, {
    units: [],
    ministryContent: TEST_MINISTRY_CONTENT,
    services: [],
    rosterEntries: [],
    sops: [],
    rules: [],
    tasks: [],
    unitKpis: kpis,
    announcements: [],
    notifications: [],
    memberAvailability: avail,
    trainingCompetencies: [...DEFAULT_TRAINING_COMPETENCIES],
    memberTrainingProgress: [],
    shoutOuts: [],
  });

  const serialized = JSON.stringify(snapshot);
  assert.equal(snapshot.myAvailability.length, 1);
  assert.equal(snapshot.myAvailability[0].userId, 'm1');
  assert.equal(serialized.includes('PRIVATE MEDICAL REASON'), false);
  assert.equal(serialized.includes('HOD Confidential KPI'), false);
  assert.equal(snapshot.unitKpis.length, 1);
  // Member only caches own unit competencies
  assert.equal(
    snapshot.trainingCompetencies.every((c) => c.unitId === 'console'),
    true,
  );
});
