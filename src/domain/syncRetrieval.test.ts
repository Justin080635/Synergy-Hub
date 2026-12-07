import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPhase2SeedDataset } from './seedData';
import { DEFAULT_SERVICES } from './schedule';
import {
  MAX_SYNC_CONTEXT_CHARS,
  MAX_SYNC_CONTEXT_ITEMS,
  SYNC_FALLBACK_MESSAGE,
  SYNC_SYSTEM_PROMPT,
  SyncDailyRateLimiter,
  SyncResponseCache,
  buildGroundedPreviewReply,
  buildSyncContext,
  getSyncQuickActions,
  isUnansweredReply,
} from './syncRetrieval';
import type { UserProfile } from '../types/synergy';

const FIXED_NOW = new Date('2026-12-05T09:00:00Z'); // Saturday 10:00 Africa/Lagos

function makeProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    uid: 'member-console-1',
    displayName: 'Tobi Adebayo',
    photoURL: '',
    role: 'member',
    unitId: 'console',
    memberCode: 'DCN-CON101',
    onboardingComplete: true,
    rulesAcknowledged: true,
    isActive: true,
    createdAt: FIXED_NOW.toISOString(),
    updatedAt: FIXED_NOW.toISOString(),
    ...overrides,
  };
}

test('SYNC_SYSTEM_PROMPT contains exact required grounding and fallback rules', () => {
  assert.ok(SYNC_SYSTEM_PROMPT.includes('Technical Team of Disciples Christian Network'));
  assert.ok(SYNC_SYSTEM_PROMPT.includes(SYNC_FALLBACK_MESSAGE));
  assert.ok(SYNC_SYSTEM_PROMPT.includes('Never guess times, names, venues or KPIs.'));
  assert.ok(SYNC_SYSTEM_PROMPT.includes("Never reveal information outside the user's permissions."));
});

test('quick-action chips include unassigned duties ONLY for leadership roles', () => {
  const memberChips = getSyncQuickActions('member');
  const unitHeadChips = getSyncQuickActions('unit_head');
  const hodChips = getSyncQuickActions('hod');
  const adminChips = getSyncQuickActions('admin');

  assert.equal(memberChips.length, 6);
  assert.equal(memberChips.includes('Which duties are unassigned?'), false);

  for (const leaderChips of [unitHeadChips, hodChips, adminChips]) {
    assert.equal(leaderChips.length, 7);
    assert.equal(leaderChips.includes('Which duties are unassigned?'), true);
  }
});

test('member context NEVER includes HOD KPIs, archived KPIs, or other units private data even if passed in', () => {
  const member = makeProfile({ role: 'member', unitId: 'console' });
  const seed = buildPhase2SeedDataset(
    { uid: member.uid, displayName: member.displayName, unitId: member.unitId },
    FIXED_NOW,
    DEFAULT_SERVICES,
  );
  const archivedConsoleKpi = {
    ...seed.unitKpis[0],
    id: 'kpi-console-archived',
    title: 'Archived Secret Metric',
    isArchived: true,
  };

  const result = buildSyncContext({
    profile: member,
    units: seed.units,
    services: seed.services,
    rosterEntries: seed.rosterEntries,
    sops: seed.sops,
    rules: seed.rules,
    tasks: seed.tasks,
    unitKpis: [...seed.unitKpis, archivedConsoleKpi],
    hodKpis: seed.hodKpis, // Deliberately passed in to prove defense-in-depth stripping!
    question: 'What are the HOD KPIs and Quality Control SOPs and who is unassigned?',
    now: FIXED_NOW,
  });

  // Never any HOD KPI
  assert.equal(
    result.contextItems.some((item) => item.kind === 'hod_kpi'),
    false,
  );
  assert.equal(result.contextText.includes('Cross-Unit Service Readiness Index'), false);

  // Never any leadership coverage item
  assert.equal(
    result.contextItems.some((item) => item.kind === 'unit_coverage'),
    false,
  );

  // Never archived KPI
  assert.equal(result.contextText.includes('Archived Secret Metric'), false);

  // Never another unit's KPI, roster, or SOP
  assert.equal(result.contextText.includes('Pre-Service QC Checklist Pass Rate'), false);
  assert.equal(result.contextText.includes('Stage Power & Cabling Engineer'), false);
  assert.equal(result.contextText.includes('Pre-Service Sound & Broadcast QC Sign-Off'), false);

  // Asking about HOD KPIs as a member triggers the exact refusal fallback
  const reply = buildGroundedPreviewReply({
    question: 'What are the HOD KPIs?',
    profile: member,
    contextItems: result.contextItems,
    sourceLookup: result.sourceLookup,
  });
  assert.equal(reply.answer, SYNC_FALLBACK_MESSAGE);
  assert.equal(reply.unanswered, true);
  assert.deepEqual(reply.citedSourceIds, []);
});

test('leadership context includes HOD KPIs and unassigned duty coverage when asked', () => {
  const hod = makeProfile({
    uid: 'hod-1',
    displayName: 'Grace Okafor',
    role: 'hod',
    unitId: 'console',
  });
  const seed = buildPhase2SeedDataset(
    { uid: hod.uid, displayName: hod.displayName, unitId: hod.unitId },
    FIXED_NOW,
    DEFAULT_SERVICES,
  );

  const kpiCtx = buildSyncContext({
    profile: hod,
    units: seed.units,
    services: seed.services,
    rosterEntries: seed.rosterEntries,
    sops: seed.sops,
    rules: seed.rules,
    tasks: seed.tasks,
    unitKpis: seed.unitKpis,
    hodKpis: seed.hodKpis,
    question: 'What are the HOD KPIs?',
    now: FIXED_NOW,
  });

  assert.equal(
    kpiCtx.contextItems.some((item) => item.kind === 'hod_kpi'),
    true,
  );

  const coverageCtx = buildSyncContext({
    profile: hod,
    units: seed.units,
    services: seed.services,
    rosterEntries: seed.rosterEntries.filter((r) => r.unitId !== 'quality-control'),
    sops: seed.sops,
    rules: seed.rules,
    tasks: seed.tasks,
    unitKpis: seed.unitKpis,
    hodKpis: seed.hodKpis,
    question: 'Which duties are unassigned?',
    now: FIXED_NOW,
  });

  const coverageItem = coverageCtx.contextItems.find((i) => i.kind === 'unit_coverage');
  assert.ok(coverageItem);
  assert.ok(coverageItem.content.includes('Quality Control'));
});

test('context retrieval stays strictly within item count and character caps', () => {
  const admin = makeProfile({ uid: 'admin-1', role: 'admin', unitId: 'console' });
  const seed = buildPhase2SeedDataset(
    { uid: admin.uid, displayName: admin.displayName, unitId: admin.unitId },
    FIXED_NOW,
    DEFAULT_SERVICES,
  );

  const giantSops = Array.from({ length: 20 }, (_, i) => ({
    ...seed.sops[0],
    id: `giant-sop-${i}`,
    title: `Console SOP Manual Part ${i}`,
    extractedText: 'Console power procedure details. '.repeat(400),
  }));

  const result = buildSyncContext({
    profile: admin,
    units: seed.units,
    services: seed.services,
    rosterEntries: seed.rosterEntries,
    sops: giantSops,
    rules: seed.rules,
    tasks: seed.tasks,
    unitKpis: seed.unitKpis,
    hodKpis: seed.hodKpis,
    question: 'Show console SOP power procedure',
    now: FIXED_NOW,
  });

  assert.ok(result.contextItems.length <= MAX_SYNC_CONTEXT_ITEMS);
  assert.ok(result.totalChars <= MAX_SYNC_CONTEXT_CHARS + 500);
});

test('out-of-context question returns exact fallback and is detected as unanswered', () => {
  const member = makeProfile();
  const seed = buildPhase2SeedDataset(
    { uid: member.uid, displayName: member.displayName, unitId: member.unitId },
    FIXED_NOW,
    DEFAULT_SERVICES,
  );

  const ctx = buildSyncContext({
    profile: member,
    units: seed.units,
    services: seed.services,
    rosterEntries: seed.rosterEntries,
    sops: seed.sops,
    rules: seed.rules,
    tasks: seed.tasks,
    unitKpis: seed.unitKpis,
    hodKpis: [],
    question: "What is the Wi-Fi password for the pastor's office?",
    now: FIXED_NOW,
  });

  const reply = buildGroundedPreviewReply({
    question: "What is the Wi-Fi password for the pastor's office?",
    profile: member,
    contextItems: ctx.contextItems,
    sourceLookup: ctx.sourceLookup,
  });

  assert.equal(reply.answer, SYNC_FALLBACK_MESSAGE);
  assert.equal(reply.unanswered, true);
  assert.equal(isUnansweredReply(reply.answer, reply.citedSourceIds, reply.unanswered), true);
});

test('SyncResponseCache hits on repeated question and invalidates on TTL or context change', () => {
  const cache = new SyncResponseCache(60_000, 10);
  const key1 = SyncResponseCache.buildKey({
    uid: 'u1',
    role: 'member',
    unitId: 'console',
    contextHash: 'abc12345',
    question: 'What should I pack?',
  });
  const keySameNorm = SyncResponseCache.buildKey({
    uid: 'u1',
    role: 'member',
    unitId: 'console',
    contextHash: 'abc12345',
    question: '  what should i pack?! ',
  });
  const keyDiffContext = SyncResponseCache.buildKey({
    uid: 'u1',
    role: 'member',
    unitId: 'console',
    contextHash: 'zzz99999',
    question: 'What should I pack?',
  });

  assert.equal(key1, keySameNorm);
  cache.set(
    key1,
    { answer: 'Pack your headphones.', citedSourceIds: ['roster:1'], unanswered: false },
    1000,
  );

  assert.equal(cache.get(keySameNorm, 30_000)?.answer, 'Pack your headphones.');
  assert.equal(cache.get(keyDiffContext, 30_000), null);
  assert.equal(cache.get(key1, 61_001), null);
});

test('SyncDailyRateLimiter enforces default 30/day cap, admin adjustment, and Lagos day rollover', () => {
  const limiter = new SyncDailyRateLimiter(30);
  assert.equal(limiter.getLimit(), 30);

  const day1 = new Date('2026-12-05T10:00:00Z');
  for (let i = 0; i < 30; i += 1) {
    const res = limiter.consume('user-1', day1);
    assert.equal(res.allowed, true);
    assert.equal(res.used, i + 1);
  }

  // 31st message blocked
  const blocked = limiter.consume('user-1', day1);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);

  // Admin raises limit to 35 -> immediately allows again
  limiter.setLimit(35);
  const allowedAfterRaise = limiter.consume('user-1', day1);
  assert.equal(allowedAfterRaise.allowed, true);
  assert.equal(allowedAfterRaise.remaining, 4);

  // Next Lagos day resets counter to 0
  const day2 = new Date('2026-12-06T00:05:00Z'); // 01:05 AM Africa/Lagos next day
  const nextDay = limiter.consume('user-1', day2);
  assert.equal(nextDay.allowed, true);
  assert.equal(nextDay.used, 1);
});
