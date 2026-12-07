import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDraftRosterRows,
  computeRosterCoverage,
  duplicateMostRecentRosterWeek,
  matchMemberAccount,
  normalizeIsoDate,
  normalizeTimeString,
  resolveUnitSlug,
  shiftIsoDateByDays,
  validateRosterDraftRow,
} from './rosterParser';
import type { RosterEntry, UserProfile } from '../types/synergy';

const SAMPLE_DIR: UserProfile[] = [
  {
    uid: 'u-tobi',
    displayName: 'Tobi Adebayo',
    photoURL: '',
    role: 'member',
    unitId: 'console',
    memberCode: 'DCN-CON101',
    onboardingComplete: true,
    rulesAcknowledged: true,
    isActive: true,
    createdAt: '',
    updatedAt: '',
  },
  {
    uid: 'u-chidi',
    displayName: 'Chidi Nwosu',
    photoURL: '',
    role: 'unit_head',
    unitId: 'maintenance-electrical',
    memberCode: 'DCN-MNT204',
    onboardingComplete: true,
    rulesAcknowledged: true,
    isActive: true,
    createdAt: '',
    updatedAt: '',
  },
  {
    uid: 'u-inactive',
    displayName: 'Former Member',
    photoURL: '',
    role: 'member',
    unitId: 'console',
    memberCode: 'DCN-OLD999',
    onboardingComplete: true,
    rulesAcknowledged: true,
    isActive: false,
    createdAt: '',
    updatedAt: '',
  },
];

test('resolveUnitSlug maps messy spreadsheet unit labels to canonical slugs', () => {
  assert.equal(resolveUnitSlug('Console'), 'console');
  assert.equal(resolveUnitSlug('FOH Sound Mix'), 'console');
  assert.equal(resolveUnitSlug('Maintenance & Electrical'), 'maintenance-electrical');
  assert.equal(resolveUnitSlug('Electrical / Power'), 'maintenance-electrical');
  assert.equal(resolveUnitSlug('Audio Editing'), 'audio-editing');
  assert.equal(resolveUnitSlug('QC'), 'quality-control');
  assert.equal(resolveUnitSlug('Unknown Unit'), '');
});

test('normalizeIsoDate and normalizeTimeString clean common Excel/PDF formats', () => {
  assert.equal(normalizeIsoDate('2026-12-13'), '2026-12-13');
  assert.equal(normalizeIsoDate('13/12/2026'), '2026-12-13');
  assert.equal(normalizeIsoDate('invalid-date'), '');
  assert.equal(normalizeTimeString('2:30 PM'), '14:30');
  assert.equal(normalizeTimeString('9am'), '09:00');
  assert.equal(normalizeTimeString('15:00'), '15:00');
});

test('matchMemberAccount finds exact/partial active members and ignores deactivated accounts', () => {
  const exact = matchMemberAccount('Tobi Adebayo', SAMPLE_DIR, 'console');
  assert.equal(exact.uid, 'u-tobi');
  assert.equal(exact.confidence, 'exact');

  const partial = matchMemberAccount('Chidi', SAMPLE_DIR, 'maintenance-electrical');
  assert.equal(partial.uid, 'u-chidi');
  assert.equal(partial.confidence, 'partial');

  const deactivated = matchMemberAccount('Former Member', SAMPLE_DIR, 'console');
  assert.equal(deactivated.uid, '');
  assert.equal(deactivated.confidence, 'unmatched');
});

test('buildDraftRosterRows and validateRosterDraftRow flag missing fields and unmatched members', () => {
  const drafts = buildDraftRosterRows(
    [
      {
        date: '13/12/2026',
        service: 'The Experience',
        unit: 'Console',
        duty: 'FOH Lead',
        memberName: 'Tobi Adebayo',
        packingItems: 'Wing Console, Wireless Mics',
        packingTime: '1:30 PM',
        packingVenue: 'Tech Store',
        setupLocation: 'FOH Booth',
        setupTime: '3:00 PM',
      },
      {
        date: 'bad-date',
        service: '',
        unit: 'Mystery Dept',
        duty: 'Helper',
        memberName: 'Ghost Person',
        packingTime: '',
        setupLocation: '',
      },
    ],
    SAMPLE_DIR,
  );

  assert.equal(drafts.length, 2);
  const v0 = validateRosterDraftRow(drafts[0]);
  assert.equal(v0.isValid, true);
  assert.equal(v0.unmatchedMember, false);

  const v1 = validateRosterDraftRow(drafts[1]);
  assert.equal(v1.isValid, false);
  assert.equal(v1.unmatchedMember, true);
  assert.ok(v1.missingFields.includes('date'));
  assert.ok(v1.missingFields.includes('unitId'));
  assert.ok(v1.missingFields.includes('assignedUserId'));
});

test('duplicateMostRecentRosterWeek shifts dates by +7 days and respects unit_head lock', () => {
  assert.equal(shiftIsoDateByDays('2026-12-06', 7), '2026-12-13');
  const entries: RosterEntry[] = [
    {
      id: 'r1',
      date: '2026-12-06',
      serviceName: 'The Experience',
      unitId: 'console',
      dutyRole: 'FOH Lead',
      assignedUserId: 'u-tobi',
      assignedUserName: 'Tobi Adebayo',
      packingItems: ['Wing Console'],
      packingTime: '13:30',
      packingVenue: 'Tech Store',
      setupLocation: 'FOH Booth',
      setupTime: '15:00',
      notes: '',
      createdBy: 'admin',
    },
    {
      id: 'r2',
      date: '2026-12-06',
      serviceName: 'The Experience',
      unitId: 'maintenance-electrical',
      dutyRole: 'Power Engineer',
      assignedUserId: 'u-chidi',
      assignedUserName: 'Chidi Nwosu',
      packingItems: ['Surge Strips'],
      packingTime: '13:00',
      packingVenue: 'Vault',
      setupLocation: 'Stage Left',
      setupTime: '15:00',
      notes: '',
      createdBy: 'admin',
    },
  ];

  const allDup = duplicateMostRecentRosterWeek(entries, SAMPLE_DIR, null);
  assert.equal(allDup.length, 2);
  assert.equal(allDup[0].date, '2026-12-13');

  const scopedDup = duplicateMostRecentRosterWeek(entries, SAMPLE_DIR, 'maintenance-electrical');
  assert.equal(scopedDup.length, 1);
  assert.equal(scopedDup[0].unitId, 'maintenance-electrical');
  assert.equal(scopedDup[0].date, '2026-12-13');
});

test('computeRosterCoverage counts filled vs missing units for the next service date', () => {
  const entries: RosterEntry[] = [
    {
      id: 'r1',
      date: '2026-12-13',
      serviceName: 'The Experience',
      unitId: 'console',
      dutyRole: 'FOH Lead',
      assignedUserId: 'u-tobi',
      assignedUserName: 'Tobi Adebayo',
      packingItems: [],
      packingTime: '13:30',
      packingVenue: 'Tech Store',
      setupLocation: 'FOH Booth',
      setupTime: '15:00',
      notes: '',
      createdBy: 'admin',
    },
  ];
  const cov = computeRosterCoverage(entries, '2026-12-13');
  assert.deepEqual(cov.filledUnits, ['console']);
  assert.equal(cov.missingUnits.length, 3);
  assert.equal(cov.totalUnits, 4);
});
