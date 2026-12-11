import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildActionItemsFromPostServiceReport,
  buildRecurringIssueThreads,
  buildWeeklyReviewAgenda,
  canManageActionItem,
  canVerifyActionItem,
  canViewActionItem,
  computeActionPointMetrics,
  findSimilarActionItems,
  getIsoWeekKey,
  parseMeetingNotesToActions,
  raiseSeverity,
  resolveMostRecentServiceEvent,
  sanitizeActionItemForViewer,
} from './actionPoints.ts';
import { DEFAULT_UNITS } from './permissions.ts';
import { DEFAULT_SERVICES } from './schedule.ts';
import { buildPhase2SeedDataset } from './seedData.ts';
import { buildSyncContext } from './syncRetrieval.ts';
import { tryStructuredInstantLookup } from './syncStructured.ts';
import type { ActionItem, PostServiceReport, UserProfile } from '../types/synergy.ts';

const NOW = new Date('2026-12-10T10:00:00Z');

const SAMPLE_DIRECTORY: UserProfile[] = [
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
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
  },
  {
    uid: 'u-seun',
    displayName: 'Seun Babalola',
    photoURL: '',
    role: 'unit_head',
    unitId: 'console',
    memberCode: 'DCN-CON001',
    onboardingComplete: true,
    rulesAcknowledged: true,
    unitConfirmed: true,
    isActive: true,
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
  },
  {
    uid: 'u-chidi',
    displayName: 'Chidi Eze',
    photoURL: '',
    role: 'member',
    unitId: 'maintenance-electrical',
    memberCode: 'DCN-MEL201',
    onboardingComplete: true,
    rulesAcknowledged: true,
    unitConfirmed: true,
    isActive: true,
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
  },
];

function makeItem(overrides: Partial<ActionItem>): ActionItem {
  return {
    id: overrides.id ?? 'act-1',
    text: overrides.text ?? 'Graphic equalizer channel 2 has a low hum',
    suggestedFix: overrides.suggestedFix ?? '',
    category: overrides.category ?? 'equipment_fault',
    tags: overrides.tags ?? [],
    equipmentTag: overrides.equipmentTag ?? 'Graphic Equalizer (FOH)',
    eventLabel: overrides.eventLabel ?? 'The Experience (6 Dec)',
    eventDate: overrides.eventDate ?? '2026-12-06',
    eventType: overrides.eventType ?? 'service',
    unitId: overrides.unitId ?? 'console',
    severity: overrides.severity ?? 'medium',
    status: overrides.status ?? 'new',
    ownerUid: overrides.ownerUid ?? '',
    ownerName: overrides.ownerName ?? '',
    dueDate: overrides.dueDate ?? '',
    reviewWeek: overrides.reviewWeek ?? getIsoWeekKey(NOW),
    resolutionNote: overrides.resolutionNote ?? '',
    wontDoReason: overrides.wontDoReason ?? '',
    isAnonymous: overrides.isAnonymous ?? false,
    isPublicToUnit: overrides.isPublicToUnit ?? true,
    reporterUserId: overrides.reporterUserId ?? 'u-tobi',
    reporterDisplayName: overrides.reporterDisplayName ?? 'Tobi Adebayo',
    meTooUserIds: overrides.meTooUserIds ?? [],
    linkedThreadId: overrides.linkedThreadId ?? (overrides.id ?? 'act-1'),
    linkedItemIds: overrides.linkedItemIds ?? [],
    reopenCount: overrides.reopenCount ?? 0,
    photoDataUrl: '',
    voiceNoteTranscript: '',
    voiceNoteDurationSec: 0,
    sourceType: overrides.sourceType ?? 'quick_submit',
    sourceReportId: overrides.sourceReportId ?? '',
    sourceMeetingDate: overrides.sourceMeetingDate ?? '',
    doneAtIso: overrides.doneAtIso ?? '',
    verifiedAtIso: overrides.verifiedAtIso ?? '',
    history: overrides.history ?? [],
    createdAt: overrides.createdAt ?? '2026-12-07T12:00:00Z',
    updatedAt: overrides.updatedAt ?? '2026-12-07T12:00:00Z',
  };
}

test('findSimilarActionItems detects matching items within last 8 weeks and ignores older items', () => {
  const recent = makeItem({
    id: 'act-recent',
    text: 'Graphic equalizer channel 2 humming loudly during worship',
    equipmentTag: 'Graphic Equalizer (FOH)',
    createdAt: '2026-11-28T10:00:00Z',
  });
  const stale = makeItem({
    id: 'act-stale',
    text: 'Graphic equalizer channel 2 humming loudly during worship',
    equipmentTag: 'Graphic Equalizer (FOH)',
    createdAt: '2026-08-01T10:00:00Z', // > 8 weeks before Dec 10
  });

  const matches = findSimilarActionItems(
    {
      text: 'Equalizer channel 2 hum came back during soundcheck',
      category: 'equipment_fault',
      equipmentTag: 'Graphic Equalizer (FOH)',
      unitId: 'console',
    },
    [recent, stale],
    NOW,
  );

  assert.equal(matches.length, 1);
  assert.equal(matches[0].item.id, 'act-recent');
  assert.ok(matches[0].score >= 55);
});

test('buildRecurringIssueThreads produces accurate count and returned-after-Done timeline', () => {
  const seed = buildPhase2SeedDataset(
    { uid: 'u-tobi', displayName: 'Tobi Adebayo', unitId: 'console' },
    NOW,
  );
  const threads = buildRecurringIssueThreads(seed.actionItems);
  const eqThread = threads.find((t) => t.threadId === 'thread-console-eq-hum');
  assert.ok(eqThread, 'Expected recurring equalizer thread in seed data');
  assert.ok(eqThread.count >= 3);
  assert.equal(eqThread.returnedAfterDone, true);
  assert.match(eqThread.timelineSummary, /Raised \d+ times since .*last fixed .*returned/i);
});

test('permissions & anonymity: anonymous author never exposed to unit_head or hod, only admin', () => {
  const anonItem = makeItem({
    id: 'act-anon-1',
    isAnonymous: true,
    isPublicToUnit: true,
    reporterUserId: '',
    reporterDisplayName: 'Anonymous',
    unitId: 'console',
  });
  const authorMap = {
    'act-anon-1': {
      id: 'act-anon-1',
      itemId: 'act-anon-1',
      reporterUserId: 'u-tobi',
      reporterDisplayName: 'Tobi Adebayo',
      unitId: 'console' as const,
      createdAt: NOW.toISOString(),
    },
  };

  // Unit head and HOD must strictly see 'Anonymous'
  const forUnitHead = sanitizeActionItemForViewer(anonItem, 'unit_head', authorMap);
  const forHod = sanitizeActionItemForViewer(anonItem, 'hod', authorMap);
  const forAdmin = sanitizeActionItemForViewer(anonItem, 'admin', authorMap);

  assert.equal(forUnitHead.reporterDisplayName, 'Anonymous');
  assert.equal(forUnitHead.reporterUserId, '');
  assert.equal(forHod.reporterDisplayName, 'Anonymous');
  assert.equal(forHod.reporterUserId, '');
  assert.match(forAdmin.reporterDisplayName, /Tobi Adebayo/);

  // Member can verify own anonymous Done item via myAuthoredItemIds
  const doneAnon = { ...anonItem, status: 'done' as const };
  assert.equal(canVerifyActionItem('u-tobi', doneAnon, ['act-anon-1']), true);
  assert.equal(canVerifyActionItem('u-chidi', doneAnon, []), false);

  // Unit visibility boundaries
  const privateConsoleItem = makeItem({
    id: 'act-priv',
    unitId: 'console',
    isPublicToUnit: false,
    reporterUserId: 'u-tobi',
  });
  assert.equal(
    canViewActionItem({ role: 'member', uid: 'u-tobi', unitId: 'console' }, privateConsoleItem),
    true,
  );
  assert.equal(
    canViewActionItem({ role: 'member', uid: 'u-other', unitId: 'console' }, privateConsoleItem),
    false,
  );
  assert.equal(
    canViewActionItem({ role: 'unit_head', uid: 'u-seun', unitId: 'console' }, privateConsoleItem),
    true,
  );
  assert.equal(
    canManageActionItem({ role: 'unit_head', unitId: 'console' }, { unitId: 'maintenance-electrical' }),
    false,
  );
  assert.equal(
    canManageActionItem({ role: 'hod', unitId: 'console' }, { unitId: 'maintenance-electrical' }),
    true,
  );
});

test('raiseSeverity escalates low -> medium -> high cleanly', () => {
  assert.equal(raiseSeverity('low'), 'medium');
  assert.equal(raiseSeverity('medium'), 'high');
  assert.equal(raiseSeverity('high'), 'high');
});

test('buildWeeklyReviewAgenda groups recurring, carry-over, new, and waiting verification', () => {
  const seed = buildPhase2SeedDataset(
    { uid: 'u-tobi', displayName: 'Tobi Adebayo', unitId: 'console' },
    NOW,
  );
  const agenda = buildWeeklyReviewAgenda(seed.actionItems, getIsoWeekKey(NOW));
  assert.ok(agenda.totalCount >= 4);
  const recurringBucket = agenda.buckets.find((b) => b.id === 'recurring');
  const waitingBucket = agenda.buckets.find((b) => b.id === 'waiting_verification');
  assert.ok(recurringBucket && recurringBucket.items.length >= 1);
  assert.ok(waitingBucket && waitingBucket.items.length >= 1);
  // Verified items are excluded from the active review deck
  assert.equal(
    agenda.swipeDeck.some((i) => i.status === 'verified'),
    false,
  );
});

test('computeActionPointMetrics computes open count, avg days to close, repeat rate, and top faulty gear', () => {
  const seed = buildPhase2SeedDataset(
    { uid: 'u-tobi', displayName: 'Tobi Adebayo', unitId: 'console' },
    NOW,
  );
  const metrics = computeActionPointMetrics(seed.actionItems, NOW);
  assert.ok(metrics.openCount >= 3);
  assert.ok(metrics.avgDaysToClose > 0);
  assert.ok(metrics.repeatRatePercent > 0);
  assert.equal(metrics.topFaultyEquipment[0]?.equipmentTag, 'Graphic Equalizer (FOH)');
});

test('parseMeetingNotesToActions extracts meeting date, owners, due dates, and equipment tags', () => {
  const notes = `
Technical Leadership Review Notes - 2026-12-09
- Tobi to replace the loose Graphic Equalizer XLR cable by Friday
- Chidi will inspect Generator Changeover Panel phase B lug by 18 Dec
- Action: Update pre-service monitor checklist before Sunday (Seun)
  `;

  const parsed = parseMeetingNotesToActions({
    text: notes,
    directory: SAMPLE_DIRECTORY,
    units: DEFAULT_UNITS,
    defaultUnitId: 'console',
    now: NOW,
  });

  assert.equal(parsed.sourceMeetingDate, '2026-12-09');
  assert.equal(parsed.items.length, 3);
  assert.equal(parsed.items[0].ownerUid, 'u-tobi');
  assert.equal(parsed.items[0].equipmentTag, 'Graphic Equalizer (FOH)');
  assert.equal(parsed.items[1].ownerUid, 'u-chidi');
  assert.equal(parsed.items[1].unitId, 'maintenance-electrical');
  assert.equal(parsed.items[1].dueDate, '2026-12-18');
  assert.equal(parsed.items[2].ownerUid, 'u-seun');
});

test('buildActionItemsFromPostServiceReport converts unresolved report issues into deduped action items', () => {
  const report: PostServiceReport = {
    id: 'rep-2026-12-06-console',
    unitId: 'console',
    serviceName: 'The Experience',
    eventType: 'service',
    eventDate: '2026-12-06',
    reporterUserId: 'u-seun',
    reporterName: 'Seun Babalola',
    overallRating: 4,
    whatWentWell: 'Clean worship transition',
    issues: [
      {
        id: 'iss-1',
        type: 'equipment_fault',
        severity: 'high',
        resolved: false,
        notes: 'Stage Box AES50 port B dropped sync for 3 seconds during praise',
      },
      {
        id: 'iss-2',
        type: 'audio',
        severity: 'low',
        resolved: true,
        notes: 'Pulpit gain trimmed immediately',
      },
    ],
    equipmentFaults: 'Stage Box AES50',
    attendanceCount: 4,
    expectedCount: 4,
    rosterSummary: '4/4 checked in',
    followUpActions: 'Swap shielded Cat5e snake before Tuesday',
  };

  const firstRun = buildActionItemsFromPostServiceReport(report, [], NOW);
  assert.equal(firstRun.length, 1);
  assert.equal(firstRun[0].sourceType, 'post_service_report');
  assert.equal(firstRun[0].equipmentTag, 'Stage Box AES50');
  assert.equal(firstRun[0].severity, 'high');

  // Re-running with existing items must deduplicate
  const secondRun = buildActionItemsFromPostServiceReport(report, firstRun, NOW);
  assert.equal(secondRun.length, 0);
});

test('resolveMostRecentServiceEvent always returns a recent service or rehearsal option', () => {
  const resolved = resolveMostRecentServiceEvent(undefined, NOW);
  assert.ok(resolved.eventLabel.length > 0);
  assert.match(resolved.eventDate, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(resolved.options.length >= 1);
});

test('Sync answers open Console issues and recurring equalizer history with cards and strict permission/anonymity isolation', () => {
  const seed = buildPhase2SeedDataset(
    { uid: 'u-tobi', displayName: 'Tobi Adebayo', unitId: 'console' },
    NOW,
  );
  const consoleMember = SAMPLE_DIRECTORY[0];
  const audioMember: UserProfile = {
    ...SAMPLE_DIRECTORY[0],
    uid: 'u-audio-1',
    displayName: 'Bolu Ade',
    role: 'member',
    unitId: 'audio-editing',
    unitConfirmed: true,
  };

  // 1. Open issues for Console as Console member
  const ctx1 = buildSyncContext({
    profile: consoleMember,
    units: DEFAULT_UNITS,
    services: DEFAULT_SERVICES,
    rosterEntries: seed.rosterEntries,
    sops: seed.sops,
    rules: seed.rules,
    tasks: seed.tasks,
    unitKpis: seed.unitKpis,
    hodKpis: [],
    actionItems: seed.actionItems,
    myAuthoredActionItemIds: ['act-anon-setup'],
    question: 'What issues are still open for Console?',
    now: NOW,
  });

  const openReply = tryStructuredInstantLookup({
    question: 'What issues are still open for Console?',
    profile: consoleMember,
    units: DEFAULT_UNITS,
    services: DEFAULT_SERVICES,
    rosterEntries: seed.rosterEntries,
    sops: seed.sops,
    rules: seed.rules,
    tasks: seed.tasks,
    unitKpis: seed.unitKpis,
    hodKpis: [],
    actionItems: seed.actionItems,
    myAuthoredActionItemIds: ['act-anon-setup'],
    contextItems: ctx1.contextItems,
    sourceLookup: ctx1.sourceLookup,
    now: NOW,
  });

  assert.ok(openReply, 'Expected instant structured reply for open Console issues');
  assert.equal(openReply.unanswered, false);
  const openBlock = openReply.blocks.find((b) => b.type === 'action_items');
  assert.ok(openBlock && openBlock.type === 'action_items');
  assert.ok(openBlock.items.length >= 1);
  assert.ok(openBlock.items.every((i) => i.unitId === 'console'));
  // Ensure anonymous reporter identity is NEVER present in Sync context
  assert.equal(ctx1.contextText.includes('Tobi Adebayo (Anonymous'), false);

  // 2. Recurring equalizer history check
  const ctx2 = buildSyncContext({
    profile: consoleMember,
    units: DEFAULT_UNITS,
    services: DEFAULT_SERVICES,
    rosterEntries: seed.rosterEntries,
    sops: seed.sops,
    rules: seed.rules,
    tasks: seed.tasks,
    unitKpis: seed.unitKpis,
    hodKpis: [],
    actionItems: seed.actionItems,
    question: 'Has the equalizer issue come up before?',
    now: NOW,
  });

  const eqReply = tryStructuredInstantLookup({
    question: 'Has the equalizer issue come up before?',
    profile: consoleMember,
    units: DEFAULT_UNITS,
    services: DEFAULT_SERVICES,
    rosterEntries: seed.rosterEntries,
    sops: seed.sops,
    rules: seed.rules,
    tasks: seed.tasks,
    unitKpis: seed.unitKpis,
    hodKpis: [],
    actionItems: seed.actionItems,
    contextItems: ctx2.contextItems,
    sourceLookup: ctx2.sourceLookup,
    now: NOW,
  });

  assert.ok(eqReply, 'Expected instant structured reply for equalizer history');
  assert.equal(eqReply.unanswered, false);
  assert.match(eqReply.intro, /Yes — this came up/i);
  const eqBlock = eqReply.blocks.find((b) => b.type === 'action_items');
  assert.ok(eqBlock && eqBlock.type === 'action_items');
  assert.ok(eqBlock.items.some((i) => /equalizer/i.test(`${i.equipmentTag || ''} ${i.text}`)));
  assert.ok(eqBlock.items.some((i) => Boolean(i.repeatSummary && /Raised \d+ times/i.test(i.repeatSummary))));

  // 3. Cross-unit isolation: Audio Editing member cannot view Console issues
  const crossUnitReply = tryStructuredInstantLookup({
    question: 'What issues are still open for Console?',
    profile: audioMember,
    units: DEFAULT_UNITS,
    services: DEFAULT_SERVICES,
    rosterEntries: seed.rosterEntries,
    sops: seed.sops,
    rules: seed.rules,
    tasks: seed.tasks,
    unitKpis: seed.unitKpis,
    hodKpis: [],
    actionItems: seed.actionItems,
    contextItems: [],
    sourceLookup: {},
    now: NOW,
  });
  assert.ok(crossUnitReply);
  assert.equal(crossUnitReply.unanswered, true);
  assert.equal(crossUnitReply.blocks.length, 0);
});

