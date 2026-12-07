import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPhase2SeedDataset } from './seedData';
import { DEFAULT_SERVICES } from './schedule';
import {
  SYNC_PHRASE_INTERVAL_MS,
  SYNC_PHRASE_POOLS,
  SYNC_SLOW_PHRASE,
  SYNC_SLOW_THRESHOLD_MS,
  buildSyncStatusPhraseQueue,
  getContextAwareLeadPhrase,
  getNextPhraseIndex,
  resolveSyncThemeKey,
} from './syncExperience';
import {
  SYNC_FALLBACK_MESSAGE,
  SyncSessionContextCache,
  buildSyncContext,
  tryInstantSyncLookup,
} from './syncRetrieval';
import type { UserProfile } from '../types/synergy';

const FIXED_NOW = new Date('2026-12-05T09:00:00Z');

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

test('every unit and leadership pool has 6+ themed phrases and never uses generic Loading/Thinking', () => {
  const requiredByTheme: Record<keyof typeof SYNC_PHRASE_POOLS, string[]> = {
    console: [
      'Riding the faders...',
      'Checking levels on your question...',
      'Finding the right channel...',
      'Balancing the mix...',
    ],
    'maintenance-electrical': [
      'Tracing the circuit...',
      'Powering up the answer...',
      'Checking connections...',
      'Sending a current through the roster...',
    ],
    'audio-editing': [
      'Scrubbing the timeline...',
      'Trimming the answer...',
      'Lining up the cuts...',
      'Rendering your reply...',
    ],
    'quality-control': [
      'Double-checking the details...',
      'Scanning the SOPs...',
      'Verifying everything lines up...',
      'Signing off on this answer...',
    ],
    leadership: [
      'Gathering the roster...',
      'Reading the SOPs for you...',
      'Piecing it together...',
      'Almost ready...',
    ],
  };

  for (const [theme, required] of Object.entries(requiredByTheme)) {
    const pool = SYNC_PHRASE_POOLS[theme as keyof typeof SYNC_PHRASE_POOLS];
    assert.ok(pool.length >= 6, `${theme} pool must have at least 6 phrases`);
    for (const phrase of required) {
      assert.ok(pool.includes(phrase), `${theme} pool missing required phrase: ${phrase}`);
    }
    for (const phrase of pool) {
      assert.equal(/\b(loading|thinking)\b/i.test(phrase), false, `Generic phrase found: ${phrase}`);
    }
  }

  assert.equal(SYNC_SLOW_PHRASE, 'Taking a little longer than usual. Hang tight.');
  assert.equal(SYNC_SLOW_THRESHOLD_MS, 8000);
  assert.ok(SYNC_PHRASE_INTERVAL_MS >= 1500 && SYNC_PHRASE_INTERVAL_MS <= 2000);
});

test('resolveSyncThemeKey maps admin, hod, and unassigned users to leadership and unit members to their unit', () => {
  assert.equal(resolveSyncThemeKey('console', 'member'), 'console');
  assert.equal(resolveSyncThemeKey('maintenance-electrical', 'unit_head'), 'maintenance-electrical');
  assert.equal(resolveSyncThemeKey('audio-editing', 'member'), 'audio-editing');
  assert.equal(resolveSyncThemeKey('quality-control', 'member'), 'quality-control');
  assert.equal(resolveSyncThemeKey('console', 'admin'), 'leadership');
  assert.equal(resolveSyncThemeKey('console', 'hod'), 'leadership');
  assert.equal(resolveSyncThemeKey('', 'member'), 'leadership');
});

test('context-aware lead phrases match packing, setup, KPIs, SOPs, and roster questions without consecutive repeats', () => {
  assert.equal(getContextAwareLeadPhrase('What should I pack for Sunday?'), 'Looking through the packing list...');
  assert.equal(getContextAwareLeadPhrase('When and where is setup?'), "Checking Saturday's setup time...");
  assert.equal(getContextAwareLeadPhrase("What are my unit's KPIs?"), 'Checking your unit KPIs...');
  assert.equal(getContextAwareLeadPhrase('Show my SOP for console power'), 'Searching the SOPs and rules...');
  assert.equal(getContextAwareLeadPhrase('Who is on the roster this week?'), 'Checking the upcoming roster...');

  const queue = buildSyncStatusPhraseQueue('console', 'member', 'What should I pack?', 2);
  assert.equal(queue[0], 'Looking through the packing list...');
  assert.ok(queue.length >= 7);

  let idx = 0;
  for (let step = 0; step < queue.length * 2; step += 1) {
    const nextIdx = getNextPhraseIndex(idx, queue.length);
    assert.notEqual(queue[nextIdx], queue[idx], 'Phrases must never repeat consecutively');
    idx = nextIdx;
  }
});

test('tryInstantSyncLookup answers simple factual queries directly with zero AI call and delegates open questions to Gemini', () => {
  const member = makeProfile({ role: 'member', unitId: 'console' });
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
    question: 'upcoming service setup duty packing tasks unit kpis',
    now: FIXED_NOW,
  });

  const packingRes = tryInstantSyncLookup({
    question: 'What should I pack?',
    profile: member,
    contextItems: ctx.contextItems,
    sourceLookup: ctx.sourceLookup,
  });
  assert.ok(packingRes);
  assert.equal(packingRes.lookupKind, 'my_packing');
  assert.equal(packingRes.unanswered, false);
  assert.ok(packingRes.citedSourceIds.length > 0);

  const setupRes = tryInstantSyncLookup({
    question: 'When and where is setup?',
    profile: member,
    contextItems: ctx.contextItems,
    sourceLookup: ctx.sourceLookup,
  });
  assert.ok(setupRes);
  assert.equal(setupRes.lookupKind, 'setup');
  assert.ok(setupRes.answer.includes('The Experience'));

  const dutyRes = tryInstantSyncLookup({
    question: 'What am I doing this week?',
    profile: member,
    contextItems: ctx.contextItems,
    sourceLookup: ctx.sourceLookup,
  });
  assert.ok(dutyRes);
  assert.equal(dutyRes.lookupKind, 'my_duty');

  // Strict RBAC: member asking HOD KPIs gets exact refusal with zero leakage
  const hodRefusal = tryInstantSyncLookup({
    question: 'What are the HOD KPIs?',
    profile: member,
    contextItems: ctx.contextItems,
    sourceLookup: ctx.sourceLookup,
  });
  assert.ok(hodRefusal);
  assert.equal(hodRefusal.answer, SYNC_FALLBACK_MESSAGE);
  assert.equal(hodRefusal.unanswered, true);
  assert.deepEqual(hodRefusal.citedSourceIds, []);

  // Open-ended / procedural SOP question returns null so Gemini streams it
  const openRes = tryInstantSyncLookup({
    question: 'How do I power up the console step by step if there is hum?',
    profile: member,
    contextItems: ctx.contextItems,
    sourceLookup: ctx.sourceLookup,
  });
  assert.equal(openRes, null);
});

test('SyncSessionContextCache prefetches once per data fingerprint and invalidates when data updates', () => {
  const member = makeProfile();
  const seed = buildPhase2SeedDataset(
    { uid: member.uid, displayName: member.displayName, unitId: member.unitId },
    FIXED_NOW,
    DEFAULT_SERVICES,
  );

  const cache = new SyncSessionContextCache();
  const first = cache.prefetch({
    profile: member,
    units: seed.units,
    services: seed.services,
    rosterEntries: seed.rosterEntries,
    sops: seed.sops,
    rules: seed.rules,
    tasks: seed.tasks,
    unitKpis: seed.unitKpis,
    hodKpis: [],
    now: FIXED_NOW,
  });
  const second = cache.prefetch({
    profile: member,
    units: seed.units,
    services: seed.services,
    rosterEntries: seed.rosterEntries,
    sops: seed.sops,
    rules: seed.rules,
    tasks: seed.tasks,
    unitKpis: seed.unitKpis,
    hodKpis: [],
    now: FIXED_NOW,
  });
  assert.equal(first, second, 'Repeated prefetch with identical data returns cached reference');

  const updatedTasks = seed.tasks.map((t, idx) => (idx === 0 ? { ...t, done: !t.done } : t));
  const third = cache.prefetch({
    profile: member,
    units: seed.units,
    services: seed.services,
    rosterEntries: seed.rosterEntries,
    sops: seed.sops,
    rules: seed.rules,
    tasks: updatedTasks,
    unitKpis: seed.unitKpis,
    hodKpis: [],
    now: FIXED_NOW,
  });
  assert.notEqual(first.fingerprint, third.fingerprint, 'Fingerprint updates when task changes');
});
