import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_UNITS } from './permissions.ts';
import { DEFAULT_SERVICES, isRehearsalSchedule } from './schedule.ts';
import { buildPhase2SeedDataset } from './seedData.ts';
import { SYNC_FALLBACK_MESSAGE, SYNC_SYSTEM_PROMPT, buildSyncContext } from './syncRetrieval.ts';
import {
  SYNC_MISSING_SOP_MESSAGE,
  SYNC_STRUCTURED_SYSTEM_ADDITIONS,
  buildStructuredPreviewReply,
  extractCompletedSyncStreamParts,
  formatStepsForTeamShare,
  normalizeSyncStructuredReply,
} from './syncStructured.ts';
import type { SyncStepsBlock, UnitSlug, UserProfile, UserRole } from '../types/synergy.ts';

const FIXED_NOW = new Date('2026-04-17T10:00:00+01:00'); // Friday 10:00 AM WAT

function makeSeededMember(unitId: UnitSlug, role: UserRole = 'member'): {
  profile: UserProfile;
  seed: ReturnType<typeof buildPhase2SeedDataset>;
} {
  const displayName =
    unitId === 'console'
      ? 'Tobi Adeyemi'
      : unitId === 'maintenance-electrical'
        ? 'Chinedu Okafor'
        : 'Zainab Bello';
  const uid = `test-${unitId}-${role}`;

  const seed = buildPhase2SeedDataset(
    { uid, displayName, unitId },
    FIXED_NOW,
    DEFAULT_SERVICES,
  );

  const profile: UserProfile = {
    uid,
    displayName,
    photoURL: '',
    role,
    unitId,
    memberCode: 'DCN-TEST-01',
    onboardingComplete: true,
    rulesAcknowledged: true,
    isActive: true,
    createdAt: FIXED_NOW.toISOString(),
    updatedAt: FIXED_NOW.toISOString(),
  };

  return { profile, seed };
}

function askStructured(unitId: UnitSlug, question: string, role: UserRole = 'member') {
  const { profile, seed } = makeSeededMember(unitId, role);
  const retrieved = buildSyncContext({
    profile,
    units: DEFAULT_UNITS,
    services: seed.services,
    rosterEntries: seed.rosterEntries,
    sops: seed.sops,
    rules: seed.rules,
    tasks: seed.tasks,
    unitKpis: seed.unitKpis,
    hodKpis: role === 'member' ? [] : seed.hodKpis,
    question,
    now: FIXED_NOW,
  });

  return buildStructuredPreviewReply({
    question,
    profile,
    units: DEFAULT_UNITS,
    services: seed.services,
    rosterEntries: seed.rosterEntries,
    sops: seed.sops,
    rules: seed.rules,
    tasks: seed.tasks,
    unitKpis: seed.unitKpis,
    hodKpis: role === 'member' ? [] : seed.hodKpis,
    contextItems: retrieved.contextItems,
    sourceLookup: retrieved.sourceLookup,
    now: FIXED_NOW,
  });
}

describe('Sync Upgrade: Structured JSON Cards & SOP-Guided Steps', () => {
  it('includes the exact required structured JSON & SOP-faithfulness system prompt additions', () => {
    assert.ok(SYNC_SYSTEM_PROMPT.includes(SYNC_STRUCTURED_SYSTEM_ADDITIONS));
  });

  it('includes an editable Rehearsal schedule in DEFAULT_SERVICES', () => {
    const rehearsal = DEFAULT_SERVICES.find((s) => isRehearsalSchedule(s));
    assert.ok(rehearsal, 'Expected a Rehearsal schedule in DEFAULT_SERVICES');
    assert.equal(rehearsal.dayOfWeek, 6);
    assert.equal(rehearsal.timezone, 'Africa/Lagos');
  });

  it('streams intro and completed blocks incrementally from partial JSON', () => {
    const validSources = new Set(['sop:sop-console-power', 'service:the-experience']);
    const chunk1 = '{"intro":"Here are your Console steps.","blocks":[{"type":"steps","title":"Console setup","sourceId":"sop:sop-console-power","steps":[{"id":"s1","number":1,"text":"Verify AC power before turning on mixer"}]}';
    const part1 = extractCompletedSyncStreamParts(chunk1, validSources);
    assert.equal(part1.intro, 'Here are your Console steps.');
    assert.equal(part1.blocks.length, 1);
    assert.equal(part1.blocks[0].type, 'steps');

    const chunk2 = `${chunk1},{"type":"warning","title":"Safety","body":"Never power amps before console boot.","sourceId":"sop:sop-console-power"}],"followUps":["What should I pack?"]}`;
    const part2 = extractCompletedSyncStreamParts(chunk2, validSources);
    assert.equal(part2.blocks.length, 2);
    assert.equal(part2.blocks[1].type, 'warning');
  });

  it('answers all 4 test questions accurately across Console, Electrical, and QC with zero invented steps', () => {
    const unitExpectations: Array<{
      unitId: UnitSlug;
      sopTitle: string;
      sopVersion: string;
      expectedStepCount: number;
      firstStepSnippet: string;
    }> = [
      {
        unitId: 'console',
        sopTitle: 'FOH Console Power-Up & Scene Recall',
        sopVersion: 'v2.1',
        expectedStepCount: 4,
        firstStepSnippet: 'AC power',
      },
      {
        unitId: 'maintenance-electrical',
        sopTitle: 'Stage Power Safety & Cable Dressing Checklist',
        sopVersion: 'v1.4',
        expectedStepCount: 4,
        firstStepSnippet: 'multimeter',
      },
      {
        unitId: 'quality-control',
        sopTitle: 'Pre-Service Sound & Broadcast QC Sign-Off',
        sopVersion: 'v2.0',
        expectedStepCount: 4,
        firstStepSnippet: 'vocal clarity',
      },
    ];

    for (const exp of unitExpectations) {
      // 1. Sunday setup
      const sunReply = askStructured(exp.unitId, 'How do I set up for Sunday?');
      assert.equal(sunReply.unanswered, false);
      const sunSteps = sunReply.blocks.find((b): b is SyncStepsBlock => b.type === 'steps');
      assert.ok(sunSteps, `${exp.unitId} Sunday should return a steps block`);
      assert.equal(sunSteps.sourceSopTitle, exp.sopTitle);
      assert.equal(sunSteps.sourceSopVersion, exp.sopVersion);
      assert.equal(sunSteps.steps.length, exp.expectedStepCount, 'Never invent extra SOP steps');
      assert.ok(
        sunSteps.steps[0].text.toLowerCase().includes(exp.firstStepSnippet.toLowerCase()),
        `${exp.unitId} step 1 must match SOP order`,
      );
      for (const s of sunSteps.steps) {
        assert.ok(s.text.split(/\s+/).length <= 20, `Step must be <= 20 words: ${s.text}`);
        assert.ok(s.time, 'Sunday setup step must include counted-back concrete time');
      }
      assert.equal(sunSteps.steps[sunSteps.steps.length - 1].time, '3:00 PM');
      assert.ok(sunReply.blocks.some((b) => b.type === 'schedule'), 'Should include schedule timeline');
      assert.ok(sunReply.followUps.length >= 2);

      // 2. Tuesday setup
      const tueReply = askStructured(exp.unitId, 'Setup for Tuesday?');
      const tueSteps = tueReply.blocks.find((b): b is SyncStepsBlock => b.type === 'steps');
      assert.ok(tueSteps, `${exp.unitId} Tuesday should return a steps block`);
      assert.equal(tueSteps.sourceSopTitle, exp.sopTitle);
      assert.equal(tueSteps.steps.length, exp.expectedStepCount);
      assert.equal(tueSteps.steps[tueSteps.steps.length - 1].time, '2:00 PM');

      // 3. Rehearsal
      const rehReply = askStructured(exp.unitId, 'What do I need for rehearsal?');
      const rehSteps = rehReply.blocks.find((b): b is SyncStepsBlock => b.type === 'steps');
      assert.ok(rehSteps, `${exp.unitId} Rehearsal should return a steps block`);
      assert.equal(rehSteps.sourceSopTitle, exp.sopTitle);
      assert.ok(
        rehReply.blocks.some((b) => b.type === 'packing'),
        `${exp.unitId} Rehearsal should include packing card`,
      );
      assert.ok(
        rehReply.blocks.some((b) => b.type === 'schedule'),
        `${exp.unitId} Rehearsal should include rehearsal schedule card`,
      );

      // 4. Packing
      const packReply = askStructured(exp.unitId, 'What should I pack?');
      assert.equal(packReply.unanswered, false);
      const packBlock = packReply.blocks.find((b) => b.type === 'packing');
      assert.ok(packBlock && packBlock.type === 'packing', `${exp.unitId} should return packing block`);
      assert.ok(packBlock.items.length > 0);
    }
  });

  it('asks one quick clarifying question when event type is unclear', () => {
    const reply = askStructured('console', 'How do I set up?');
    assert.equal(reply.unanswered, false);
    assert.ok(reply.clarification, 'Should ask a quick clarifying question');
    assert.deepEqual(reply.clarification.options, ['Sunday', 'Tuesday', 'Rehearsal']);
  });

  it('flags missing SOP with exact message and never invents steps', () => {
    const { profile, seed } = makeSeededMember('console');
    const retrieved = buildSyncContext({
      profile,
      units: DEFAULT_UNITS,
      services: seed.services,
      rosterEntries: seed.rosterEntries,
      sops: [], // No SOPs stored for unit!
      rules: seed.rules,
      tasks: seed.tasks,
      unitKpis: seed.unitKpis,
      hodKpis: [],
      question: 'How do I set up for Sunday?',
      now: FIXED_NOW,
    });

    const reply = buildStructuredPreviewReply({
      question: 'How do I set up for Sunday?',
      profile,
      units: DEFAULT_UNITS,
      services: seed.services,
      rosterEntries: seed.rosterEntries,
      sops: [],
      rules: seed.rules,
      tasks: seed.tasks,
      unitKpis: seed.unitKpis,
      hodKpis: [],
      contextItems: retrieved.contextItems,
      sourceLookup: retrieved.sourceLookup,
      now: FIXED_NOW,
    });

    assert.equal(reply.unanswered, true);
    assert.equal(reply.intro, SYNC_MISSING_SOP_MESSAGE);
    assert.equal(reply.blocks.length, 0);
  });

  it('enforces RBAC: members never receive HOD KPIs while HODs receive structured KPI tiles', () => {
    const memberReply = askStructured('console', 'What are the HOD KPIs?', 'member');
    assert.equal(memberReply.unanswered, true);
    assert.equal(memberReply.intro, SYNC_FALLBACK_MESSAGE);
    assert.equal(memberReply.blocks.length, 0);

    const hodReply = askStructured('console', 'What are the HOD KPIs?', 'hod');
    assert.equal(hodReply.unanswered, false);
    assert.ok(hodReply.blocks.some((b) => b.type === 'kpi'));
  });

  it('normalizes missing-SOP Gemini output and formats clean shareable team steps', () => {
    const normalized = normalizeSyncStructuredReply(
      {
        intro: SYNC_MISSING_SOP_MESSAGE,
        blocks: [],
        followUps: [],
        citedSourceIds: [],
        unanswered: true,
      },
      new Set(),
    );
    assert.equal(normalized.unanswered, true);
    assert.equal(normalized.intro, SYNC_MISSING_SOP_MESSAGE);

    const sunReply = askStructured('console', 'How do I set up for Sunday?');
    const stepsBlock = sunReply.blocks.find((b): b is SyncStepsBlock => b.type === 'steps');
    assert.ok(stepsBlock);
    const sharedText = formatStepsForTeamShare(stepsBlock, 'Console');
    assert.ok(sharedText.includes('Synergy Hub · Console'));
    assert.ok(sharedText.includes('1.'));
    assert.ok(sharedText.includes('FOH Console Power-Up & Scene Recall'));
  });
});
