import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APP_TOUR_STEPS,
  DEFAULT_MINISTRY_CONTENT,
  ONBOARDING_TOTAL_STEPS,
  UNCONFIRMED_MEMBER_BANNER_TEXT,
  buildIdCardQrPayload,
  clampOnboardingStep,
  mergeMinistryContent,
} from './onboarding.ts';
import {
  canAccessUnitRostersAndKpis,
  canConfirmNewMember,
  canManageMinistryContent,
  canViewKpi,
  isMemberUnitConfirmed,
} from './permissions.ts';
import { buildSyncContext } from './syncRetrieval.ts';
import { tryStructuredInstantLookup } from './syncStructured.ts';
import type {
  KpiRecord,
  MinistryUnit,
  RosterEntry,
  ServiceSchedule,
  SopRecord,
  UserProfile,
} from '../types/synergy.ts';

const UNITS: MinistryUnit[] = [
  {
    id: 'console',
    slug: 'console',
    name: 'Console',
    description: '',
    leadUserId: '',
    leadName: '',
    standardSetupMinutesBefore: 60,
    packingVenueDefault: 'Store',
  },
  {
    id: 'maintenance-electrical',
    slug: 'maintenance-electrical',
    name: 'Maintenance & Electrical',
    description: '',
    leadUserId: '',
    leadName: '',
    standardSetupMinutesBefore: 60,
    packingVenueDefault: 'Store',
  },
  {
    id: 'audio-editing',
    slug: 'audio-editing',
    name: 'Audio Editing',
    description: '',
    leadUserId: '',
    leadName: '',
    standardSetupMinutesBefore: 60,
    packingVenueDefault: 'Media Suite',
  },
  {
    id: 'quality-control',
    slug: 'quality-control',
    name: 'Quality Control',
    description: '',
    leadUserId: '',
    leadName: '',
    standardSetupMinutesBefore: 60,
    packingVenueDefault: 'Sanctuary',
  },
];

const SERVICES: ServiceSchedule[] = [
  {
    id: 'sunday-service',
    name: 'Sunday Service',
    dayOfWeek: 0,
    startTime: '08:00',
    setupDayOfWeek: 6,
    setupTime: '15:00',
    timezone: 'Africa/Lagos',
    isActive: true,
  },
];

const ROSTER: RosterEntry[] = [
  {
    id: 'r1',
    serviceName: 'Sunday Service',
    date: '2026-06-07',
    unitId: 'console',
    assignedUserId: 'u-new',
    assignedUserName: 'New Member',
    dutyRole: 'FOH Mixer',
    packingTime: '14:00',
    packingVenue: 'Equipment Store',
    packingItems: ['X32 Console', 'Wireless Mics'],
    setupTime: '15:00',
    setupLocation: 'Main Sanctuary',
    notes: '',
    createdBy: 'admin-1',
  },
];

const UNIT_KPIS: KpiRecord[] = [
  {
    id: 'kpi-1',
    title: 'On-time Console Setup',
    description: 'Ready 30 min early',
    ownerLevel: 'unit',
    unitId: 'console',
    target: '100%',
    currentValue: '96%',
    unitOfMeasure: '%',
    period: 'Monthly',
    visibility: 'unit',
    createdBy: 'hod-1',
  },
];

const SOPS: SopRecord[] = [
  {
    id: 'sop-1',
    title: 'General Sanctuary Setup Overview',
    unitId: 'all',
    summary: 'How the team prepares before Sunday doors open.',
    extractedText: '1. Arrive on time.\n2. Check cables and power cleanly.',
    fileUrl: '',
    fileName: 'general-setup.pdf',
    version: 'v1.0',
    createdBy: 'admin-1',
    updatedAt: '2026-06-01T00:00:00.000Z',
  },
];

test('onboarding helpers clamp steps, merge ministry content, and format QR payload', () => {
  assert.equal(ONBOARDING_TOTAL_STEPS, 7);
  assert.equal(APP_TOUR_STEPS.length, 7);
  assert.equal(clampOnboardingStep(-2), 1);
  assert.equal(clampOnboardingStep(4.7), 5);
  assert.equal(clampOnboardingStep(4.2), 4);
  assert.equal(clampOnboardingStep(99), 7);
  assert.equal(clampOnboardingStep(undefined), 1);

  const merged = mergeMinistryContent({
    visionBody: 'Custom ministry vision',
    unitCopy: {
      console: { summary: 'Custom console summary', details: 'Custom details' },
    } as typeof DEFAULT_MINISTRY_CONTENT.unitCopy,
  });
  assert.equal(merged.visionBody, 'Custom ministry vision');
  assert.equal(merged.missionBody, DEFAULT_MINISTRY_CONTENT.missionBody);
  assert.equal(merged.unitCopy.console.summary, 'Custom console summary');
  assert.equal(
    merged.unitCopy['quality-control'].summary,
    DEFAULT_MINISTRY_CONTENT.unitCopy['quality-control'].summary,
  );

  const qrRaw = buildIdCardQrPayload(
    {
      memberCode: 'DCN-NEW01',
      displayName: 'Tolu Ade',
      unitId: 'console',
      role: 'member',
      unitConfirmed: false,
    },
    'Console',
  );
  assert.equal(
    qrRaw,
    'DCN-TECH-ID|CODE:DCN-NEW01|NAME:Tolu Ade|UNIT:Console|STATUS:pending-confirmation',
  );
});

test('permissions enforce unconfirmed member lockout and leadership confirmation scope', () => {
  assert.equal(isMemberUnitConfirmed('member', undefined), true);
  assert.equal(isMemberUnitConfirmed('member', true), true);
  assert.equal(isMemberUnitConfirmed('member', false), false);
  assert.equal(isMemberUnitConfirmed('unit_head', false), true);

  assert.equal(canAccessUnitRostersAndKpis('member', false), false);
  assert.equal(canAccessUnitRostersAndKpis('member', true), true);
  assert.equal(canAccessUnitRostersAndKpis('hod', false), true);

  assert.equal(canViewKpi('member', 'console', 'unit', 'console', false, false), false);
  assert.equal(canViewKpi('member', 'console', 'unit', 'console', false, true), true);

  assert.equal(canConfirmNewMember('admin', 'console', 'quality-control', 'member'), true);
  assert.equal(canConfirmNewMember('hod', 'console', 'maintenance-electrical', 'member'), true);
  assert.equal(canConfirmNewMember('unit_head', 'console', 'console', 'member'), true);
  assert.equal(canConfirmNewMember('unit_head', 'console', 'audio-editing', 'member'), false);
  assert.equal(canConfirmNewMember('member', 'console', 'console', 'member'), false);

  assert.equal(canManageMinistryContent('admin'), true);
  assert.equal(canManageMinistryContent('hod'), true);
  assert.equal(canManageMinistryContent('unit_head'), false);
  assert.equal(canManageMinistryContent('member'), false);
});

test('Sync retrieval and instant lookups hide unit rosters and KPIs for unconfirmed members', () => {
  const unconfirmedProfile: UserProfile = {
    uid: 'u-new',
    displayName: 'New Member',
    photoURL: '',
    role: 'member',
    unitId: 'console',
    unitConfirmed: false,
    memberCode: 'DCN-NEW01',
    onboardingComplete: true,
    rulesAcknowledged: true,
    isActive: true,
    createdAt: '2026-06-01T00:00:00.000Z',
    updatedAt: '2026-06-01T00:00:00.000Z',
  };

  const ctx = buildSyncContext({
    profile: unconfirmedProfile,
    units: UNITS,
    services: SERVICES,
    rosterEntries: ROSTER,
    sops: SOPS,
    rules: [],
    tasks: [],
    unitKpis: UNIT_KPIS,
    hodKpis: [],
    question: 'What is my duty, setup, and KPI for Sunday?',
    now: new Date('2026-06-05T10:00:00Z'),
  });

  // Roster & KPI context items must NOT leak for an unconfirmed member
  assert.equal(
    ctx.contextItems.some(
      (item) =>
        item.kind === 'roster' ||
        item.kind === 'unit_kpi' ||
        item.kind === 'hod_kpi',
    ),
    false,
  );
  // General schedule & SOPs remain accessible
  assert.equal(
    ctx.contextItems.some((item) => item.kind === 'service'),
    true,
  );
  assert.equal(
    ctx.contextItems.some((item) => item.kind === 'sop'),
    true,
  );

  // Instant lookup for "my duty" tells the unconfirmed member to await confirmation
  const dutyLookup = tryStructuredInstantLookup({
    question: 'What is my duty for Sunday?',
    profile: unconfirmedProfile,
    units: UNITS,
    services: SERVICES,
    rosterEntries: ROSTER,
    sops: SOPS,
    rules: [],
    tasks: [],
    unitKpis: UNIT_KPIS,
    hodKpis: [],
    contextItems: ctx.contextItems,
    sourceLookup: ctx.sourceLookup,
    now: new Date('2026-06-05T10:00:00Z'),
  });

  assert.ok(dutyLookup);
  assert.match(dutyLookup.intro, new RegExp(UNCONFIRMED_MEMBER_BANNER_TEXT.slice(0, 24)));

  // Instant lookup for "When is the next service?" still answers schedule without leaking roster
  const serviceLookup = tryStructuredInstantLookup({
    question: 'When is the next service?',
    profile: unconfirmedProfile,
    units: UNITS,
    services: SERVICES,
    rosterEntries: ROSTER,
    sops: SOPS,
    rules: [],
    tasks: [],
    unitKpis: UNIT_KPIS,
    hodKpis: [],
    contextItems: ctx.contextItems,
    sourceLookup: ctx.sourceLookup,
    now: new Date('2026-06-05T10:00:00Z'),
  });

  assert.ok(serviceLookup);
  assert.equal(
    serviceLookup.blocks.some((b) => b.type === 'schedule'),
    true,
  );
  assert.equal(
    serviceLookup.blocks.some((b) => b.type === 'person_duty'),
    false,
  );
});
