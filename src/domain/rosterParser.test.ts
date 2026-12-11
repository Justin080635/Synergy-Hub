import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCopyLastMonthDrafts,
  buildDraftRosterRows,
  cleanRosterLine,
  computeRosterCoverage,
  computeUnassignedMonthServices,
  detectCrossRosterConflicts,
  duplicateMostRecentRosterWeek,
  extractPersonTitle,
  findAutoLinkableRosterEntries,
  formatRosterPersonDisplay,
  matchMemberAccount,
  normalizeIsoDate,
  normalizeTimeString,
  parsePastedRosterText,
  parsePersonLine,
  parseRosterHeading,
  resolveUnitSlug,
  shiftIsoDateByDays,
  validateRosterDraftRow,
} from './rosterParser';
import { DEFAULT_SERVICES } from './schedule';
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
    uid: 'u-king',
    displayName: 'King Praise',
    photoURL: 'https://example.com/king.png',
    role: 'member',
    unitId: 'audio-editing',
    memberCode: 'DCN-AUD318',
    onboardingComplete: true,
    rulesAcknowledged: true,
    isActive: true,
    createdAt: '',
    updatedAt: '',
  },
  {
    uid: 'u-ola',
    displayName: 'Olamilekan Adeyemi',
    photoURL: '',
    role: 'member',
    unitId: 'audio-editing',
    memberCode: 'DCN-AUD321',
    onboardingComplete: true,
    rulesAcknowledged: true,
    isActive: true,
    createdAt: '',
    updatedAt: '',
  },
  {
    uid: 'u-justin',
    displayName: 'Justin Okoro',
    photoURL: '',
    role: 'member',
    unitId: 'audio-editing',
    memberCode: 'DCN-AUD325',
    onboardingComplete: true,
    rulesAcknowledged: true,
    isActive: true,
    createdAt: '',
    updatedAt: '',
  },
  {
    uid: 'u-ada',
    displayName: 'Adaeze Nwankwo',
    photoURL: '',
    role: 'member',
    unitId: 'console',
    memberCode: 'DCN-CON120',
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

const AUDIO_EDITING_DEC_2026 = `AUDIO EDITING ROSTER – DECEMBER 2026
Tuesday 1st December
Brother King Praise
Sunday, 6th December
Brother Olamilekan
Tuesday, 8th December
Brother Justin
Sunday, 13th December
Sister Shemilore`;

const TIME_STAMP_DEC_2026 = `*TIME STAMP ROSTER - DECEMBER 2026* 🎧
*Sundays*
6th December
Bro Justin & Sis Ada
13 Dec
Brother King Praise, Sister Shemilore
Dec 20
Bro Olamilekon
27/12
TBA

Tuesdays
1st December
Brother King Praise
8/12
Bro Justin and Sis Ada
15 Dec
Open`;

test('resolveUnitSlug maps messy spreadsheet unit labels to canonical slugs', () => {
  assert.equal(resolveUnitSlug('Console'), 'console');
  assert.equal(resolveUnitSlug('FOH Sound Mix'), 'console');
  assert.equal(resolveUnitSlug('Maintenance & Electrical'), 'maintenance-electrical');
  assert.equal(resolveUnitSlug('Electrical / Power'), 'maintenance-electrical');
  assert.equal(resolveUnitSlug('Audio Editing'), 'audio-editing');
  assert.equal(resolveUnitSlug('QC'), 'quality-control');
  assert.equal(resolveUnitSlug('Time Stamp'), '');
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

test('cleanRosterLine removes WhatsApp formatting, bullets, emojis, and zero-width characters', () => {
  assert.equal(cleanRosterLine('*Sundays* 🎵\u200B'), 'Sundays');
  assert.equal(cleanRosterLine('• _Brother King Praise_'), 'Brother King Praise');
  assert.equal(cleanRosterLine('  ~Bro Justin~  '), 'Bro Justin');
});

test('extractPersonTitle expands shorthand titles and keeps full display name', () => {
  assert.deepEqual(extractPersonTitle('Bro Justin'), {
    title: 'Brother',
    name: 'Justin',
    display: 'Brother Justin',
  });
  assert.deepEqual(extractPersonTitle('Sis. Shemilore'), {
    title: 'Sister',
    name: 'Shemilore',
    display: 'Sister Shemilore',
  });
  assert.deepEqual(extractPersonTitle('Pst Samuel'), {
    title: 'Pastor',
    name: 'Samuel',
    display: 'Pastor Samuel',
  });
  assert.deepEqual(extractPersonTitle('Dcn Chidi'), {
    title: 'Deacon',
    name: 'Chidi',
    display: 'Deacon Chidi',
  });
  assert.deepEqual(extractPersonTitle('Min Tobi'), {
    title: 'Minister',
    name: 'Tobi',
    display: 'Minister Tobi',
  });
});

test('matchMemberAccount ignores titles, supports slight spelling mistakes, and ignores deactivated accounts', () => {
  const exact = matchMemberAccount('Brother King Praise', SAMPLE_DIR, 'audio-editing');
  assert.equal(exact.uid, 'u-king');
  assert.equal(exact.confidence, 'exact');
  assert.equal(exact.photoURL, 'https://example.com/king.png');

  const firstNameMatch = matchMemberAccount('Brother Olamilekan', SAMPLE_DIR, 'audio-editing');
  assert.equal(firstNameMatch.uid, 'u-ola');
  assert.ok(firstNameMatch.confidence === 'exact' || firstNameMatch.confidence === 'partial');

  // Slight misspelling: Olamilekon -> Olamilekan Adeyemi
  const misspelled = matchMemberAccount('Bro Olamilekon', SAMPLE_DIR, 'audio-editing');
  assert.equal(misspelled.uid, 'u-ola');
  assert.equal(misspelled.confidence, 'partial');

  const notOnApp = matchMemberAccount('Sister Shemilore', SAMPLE_DIR, 'audio-editing');
  assert.equal(notOnApp.uid, '');
  assert.equal(notOnApp.confidence, 'unmatched');

  const deactivated = matchMemberAccount('Former Member', SAMPLE_DIR, 'console');
  assert.equal(deactivated.uid, '');
  assert.equal(deactivated.confidence, 'unmatched');
});

test('Example 1: Audio Editing December 2026 parses deterministically with zero AI and detects 5 unassigned Dec services', () => {
  const result = parsePastedRosterText({
    text: AUDIO_EDITING_DEC_2026,
    directory: SAMPLE_DIR,
    services: DEFAULT_SERVICES,
  });

  assert.equal(result.usedAiFallback, false);
  assert.equal(result.titleKind, 'unit');
  assert.equal(result.detectedUnitId, 'audio-editing');
  assert.equal(result.needsUnitSelection, false);
  assert.equal(result.month, 12);
  assert.equal(result.year, 2026);
  assert.equal(result.unreadableLines.length, 0);
  assert.equal(result.rows.length, 4);

  assert.equal(result.rows[0].date, '2026-12-01');
  assert.equal(result.rows[0].serviceName, "Believer's Equip");
  assert.equal(result.rows[0].serviceTime, '16:00');
  assert.equal(result.rows[0].assignedUserId, 'u-king');
  assert.equal(result.rows[0].personTitle, 'Brother');
  assert.equal(formatRosterPersonDisplay(result.rows[0]), 'Brother King Praise');

  assert.equal(result.rows[1].date, '2026-12-06');
  assert.equal(result.rows[1].serviceName, 'The Experience');
  assert.equal(result.rows[1].serviceTime, '09:00');
  assert.equal(result.rows[1].assignedUserId, 'u-ola');

  assert.equal(result.rows[2].date, '2026-12-08');
  assert.equal(result.rows[2].serviceName, "Believer's Equip");
  assert.equal(result.rows[2].assignedUserId, 'u-justin');

  assert.equal(result.rows[3].date, '2026-12-13');
  assert.equal(result.rows[3].serviceName, 'The Experience');
  assert.equal(result.rows[3].assignedUserId, '');
  assert.equal(result.rows[3].matchConfidence, 'unmatched');
  assert.equal(result.rows[3].assignedUserName, 'Sister Shemilore');

  // Remaining unassigned Sundays & Tuesdays in December 2026:
  // Tue 15th, Sun 20th, Tue 22nd, Sun 27th, Tue 29th
  const unassignedDates = result.unassignedServices.map((s) => s.date);
  assert.deepEqual(unassignedDates, [
    '2026-12-15',
    '2026-12-20',
    '2026-12-22',
    '2026-12-27',
    '2026-12-29',
  ]);
});

test('Example 2: Time Stamp December 2026 handles group headings, date formats, multi-name splits, TBA/Open, and duty-role prompt', () => {
  const result = parsePastedRosterText({
    text: TIME_STAMP_DEC_2026,
    directory: SAMPLE_DIR,
    services: DEFAULT_SERVICES,
  });

  assert.equal(result.usedAiFallback, false);
  assert.equal(result.titleKind, 'duty_role');
  assert.equal(result.detectedUnitId, 'audio-editing');
  assert.equal(result.detectedDutyRoleName, 'Timestamps');
  assert.equal(result.detectedDutyTypeId, 'duty-timestamps');
  assert.equal(result.needsUnitSelection, false);
  assert.equal(result.month, 12);
  assert.equal(result.year, 2026);
  assert.equal(result.unreadableLines.length, 0);

  // 6 Dec (2), 13 Dec (2), 20 Dec (1), 27 Dec (1 TBA), 1 Dec (1), 8 Dec (2), 15 Dec (1 Open) = 10 entries
  assert.equal(result.rows.length, 10);

  // Verify group heading assignment & weekday validation
  const dec6Rows = result.rows.filter((r) => r.date === '2026-12-06');
  assert.equal(dec6Rows.length, 2);
  assert.equal(dec6Rows[0].groupLabel, 'Sundays');
  assert.equal(dec6Rows[0].dutyRole, 'Timestamps');
  assert.equal(dec6Rows[0].dutyTypeId, 'duty-timestamps');
  assert.equal(formatRosterPersonDisplay(dec6Rows[0]), 'Brother Justin Okoro');
  assert.equal(formatRosterPersonDisplay(dec6Rows[1]), 'Sister Adaeze Nwankwo');

  // Verify fuzzy misspelled name on Dec 20
  const dec20 = result.rows.find((r) => r.date === '2026-12-20');
  assert.ok(dec20);
  assert.equal(dec20.assignedUserId, 'u-ola');
  assert.equal(dec20.matchConfidence, 'partial');

  // Verify TBA & Open slots (marked as open slots AND flagged in unassigned services!)
  const dec27 = result.rows.find((r) => r.date === '2026-12-27');
  assert.ok(dec27);
  assert.equal(dec27.isOpenSlot, true);
  assert.equal(dec27.assignedUserId, '');

  const dec15 = result.rows.find((r) => r.date === '2026-12-15');
  assert.ok(dec15);
  assert.equal(dec15.isOpenSlot, true);
  assert.equal(dec15.groupLabel, 'Tuesdays');

  // Open/TBA slots are NOT counted as covered, so unassigned includes Tue 15, Tue 22, Sun 27, Tue 29
  const unassignedDates = result.unassignedServices.map((s) => s.date);
  assert.deepEqual(unassignedDates, ['2026-12-15', '2026-12-22', '2026-12-27', '2026-12-29']);
});

test('Messy variations: inline role, inline date+names, wrong weekday, duplicate person, outside month, and unreadable lines', () => {
  const messy = `AUDIO EDITING ROSTER - DECEMBER 2026
*Sundays*
Wednesday 6th December
Brother Justin (Editor)
Console: Sister Ada
Sunday 20th: Bro King Praise / Bro Justin
Tuesday, 8th December
Brother Justin
Brother Justin
5th January
Brother King Praise
Totally gibberish random line ### 999`;

  const result = parsePastedRosterText({
    text: messy,
    directory: SAMPLE_DIR,
    services: DEFAULT_SERVICES,
  });

  // Should still parse all valid rows without losing them even though gibberish is present
  assert.ok(result.rows.length >= 6);

  // Explicit wrong weekday: 2026-12-06 is Sunday, not Wednesday
  const dec6 = result.rows.find((r) => r.date === '2026-12-06');
  assert.ok(dec6);
  assert.ok(
    (dec6.validationWarnings ?? []).some((w) => w.includes('Wednesday') && w.includes('Sunday')),
  );
  assert.equal(dec6.dutyRole, 'Editor');

  // Colon inline role: "Console: Sister Ada"
  const adaRow = result.rows.find((r) => r.assignedUserId === 'u-ada');
  assert.ok(adaRow);
  assert.equal(adaRow.dutyRole, 'Console');

  // Inline "Sunday 20th: Bro King Praise / Bro Justin"
  const dec20Rows = result.rows.filter((r) => r.date === '2026-12-20');
  assert.equal(dec20Rows.length, 2);

  // Duplicate person on same date (Dec 8)
  const dec8Rows = result.rows.filter((r) => r.date === '2026-12-08');
  assert.equal(dec8Rows.length, 2);
  assert.ok(
    dec8Rows.some((r) =>
      (r.validationWarnings ?? []).some((w) => w.toLowerCase().includes('twice') || w.toLowerCase().includes('duplicate')),
    ),
  );

  // Outside-month warning for 5th January inside December 2026 roster
  const janRow = result.rows.find((r) => r.date === '2026-01-05');
  assert.ok(janRow);
  assert.ok(
    (janRow.validationWarnings ?? []).some((w) => w.toLowerCase().includes('outside') || w.includes('December 2026')),
  );

  // Group-heading mismatch: 8th December is Tuesday under *Sundays* heading
  const groupMismatchInput = `TIME STAMP ROSTER - DECEMBER 2026
*Sundays*
8th December
Bro Justin`;
  const gm = parsePastedRosterText({
    text: groupMismatchInput,
    directory: SAMPLE_DIR,
    services: DEFAULT_SERVICES,
  });
  assert.equal(gm.rows.length, 1);
  assert.ok(
    (gm.rows[0].validationWarnings ?? []).some((w) => w.includes('Sunday') && w.includes('Tuesday')),
  );
});

test('parsePersonLine splits multiple names cleanly and preserves inline roles', () => {
  const split = parsePersonLine('Bro Justin (Lead), Sis Ada & Bro King Praise');
  assert.equal(split.length, 3);
  assert.equal(split[0].displayName, 'Brother Justin');
  assert.equal(split[0].roleOverride, 'Lead');
  assert.equal(split[1].displayName, 'Sister Ada');
  assert.equal(split[2].displayName, 'Brother King Praise');
});

test('parseRosterHeading distinguishes known ministry units from custom duty roles', () => {
  const unitHeading = parseRosterHeading('AUDIO EDITING ROSTER – DECEMBER 2026');
  assert.ok(unitHeading);
  assert.equal(unitHeading.titleKind, 'unit');
  assert.equal(unitHeading.detectedUnitId, 'audio-editing');
  assert.equal(unitHeading.month, 12);
  assert.equal(unitHeading.year, 2026);

  const roleHeading = parseRosterHeading('Time Stamp Roster — Dec 2026');
  assert.ok(roleHeading);
  assert.equal(roleHeading.titleKind, 'duty_role');
  assert.equal(roleHeading.detectedUnitId, 'audio-editing');
  assert.equal(roleHeading.detectedDutyRoleName, 'Timestamps');
  assert.equal(roleHeading.detectedDutyTypeId, 'duty-timestamps');
  assert.equal(roleHeading.month, 12);
  assert.equal(roleHeading.year, 2026);
});

test('detectCrossRosterConflicts surfaces non-blocking soft warnings when person is already on another roster that day', () => {
  const existing: RosterEntry[] = [
    {
      id: 'existing-1',
      date: '2026-12-08',
      serviceName: "Believer's Equip",
      unitId: 'audio-editing',
      dutyRole: 'Audio Editing',
      assignedUserId: 'u-justin',
      assignedUserName: 'Justin Okoro',
      packingItems: [],
      packingTime: '13:30',
      packingVenue: 'Media Suite',
      setupLocation: 'Edit Desk',
      setupTime: '14:00',
      notes: '',
      createdBy: 'admin',
    },
  ];

  const parsed = parsePastedRosterText({
    text: TIME_STAMP_DEC_2026,
    directory: SAMPLE_DIR,
    services: DEFAULT_SERVICES,
    selectedUnitId: 'console',
  });

  const dec8Justin = parsed.rows.find(
    (r) => r.date === '2026-12-08' && r.assignedUserId === 'u-justin',
  );
  assert.ok(dec8Justin);
  const conflicts = detectCrossRosterConflicts(parsed.rows, existing);
  const justinConflict = conflicts.find((c) => c.rowTempId === dec8Justin.tempId);
  assert.ok(justinConflict);
  assert.equal(justinConflict.existingUnitName, 'Audio Editing');
  assert.ok(justinConflict.message.includes('Audio Editing'));
});

test('findAutoLinkableRosterEntries matches placeholder rows when a member signs up later', () => {
  const entries: RosterEntry[] = [
    {
      id: 'placeholder-1',
      date: '2026-12-13',
      serviceName: 'The Experience',
      unitId: 'audio-editing',
      dutyRole: 'Audio Editing',
      assignedUserId: '',
      assignedUserName: 'Sister Shemilore',
      packingItems: [],
      packingTime: '14:00',
      packingVenue: 'Media Suite',
      setupLocation: 'Media Control Room',
      setupTime: '15:00',
      notes: '',
      createdBy: 'admin',
    },
  ];
  const newUser: UserProfile = {
    uid: 'u-shemilore',
    displayName: 'Shemilore Balogun',
    photoURL: '',
    role: 'member',
    unitId: 'audio-editing',
    memberCode: 'DCN-AUD330',
    onboardingComplete: true,
    rulesAcknowledged: true,
    isActive: true,
    createdAt: '',
    updatedAt: '',
  };
  const linkable = findAutoLinkableRosterEntries(newUser, 'shemilore@dcn.church', entries);
  assert.equal(linkable.length, 1);
  assert.equal(linkable[0].id, 'placeholder-1');
});

test('buildCopyLastMonthDrafts shifts previous month entries to matching weekday positions in target month', () => {
  const prevEntries: RosterEntry[] = [
    {
      id: 'nov-1',
      date: '2026-11-01', // 1st Sunday of Nov 2026
      serviceName: 'The Experience',
      unitId: 'audio-editing',
      dutyRole: 'Audio Editing',
      assignedUserId: 'u-king',
      assignedUserName: 'Brother King Praise',
      packingItems: ['Laptop'],
      packingTime: '14:00',
      packingVenue: 'Media Suite',
      setupLocation: 'Control Room',
      setupTime: '15:00',
      notes: '',
      createdBy: 'admin',
    },
  ];
  const copied = buildCopyLastMonthDrafts({
    entries: prevEntries,
    directory: SAMPLE_DIR,
    targetYear: 2026,
    targetMonth: 12,
    unitScope: 'audio-editing',
  });
  assert.equal(copied.length, 1);
  assert.equal(copied[0].date, '2026-12-06'); // 1st Sunday of Dec 2026
});

test('buildDraftRosterRows and validateRosterDraftRow support placeholder rows when allowPlaceholders is true', () => {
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
        date: '13/12/2026',
        service: 'The Experience',
        unit: 'Audio Editing',
        duty: 'Editor',
        memberName: 'Sister Shemilore',
        packingTime: '2:00 PM',
        packingVenue: 'Media Suite',
        setupLocation: 'Edit Desk',
        setupTime: '3:00 PM',
      },
    ],
    SAMPLE_DIR,
  );

  assert.equal(drafts.length, 2);
  const v0 = validateRosterDraftRow(drafts[0]);
  assert.equal(v0.isValid, true);
  assert.equal(v0.unmatchedMember, false);

  const strictUnmatched = validateRosterDraftRow(drafts[1], null, { allowPlaceholders: false });
  assert.equal(strictUnmatched.isValid, false);
  assert.equal(strictUnmatched.unmatchedMember, true);

  const placeholderAllowed = validateRosterDraftRow(drafts[1], null, { allowPlaceholders: true });
  assert.equal(placeholderAllowed.isValid, true);
  assert.equal(placeholderAllowed.unmatchedMember, true);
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

test('computeRosterCoverage and computeUnassignedMonthServices compute coverage accurately', () => {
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

  const unassigned = computeUnassignedMonthServices(2026, 12, [], DEFAULT_SERVICES);
  // Dec 2026 has 4 Sundays (6, 13, 20, 27) + 5 Tuesdays (1, 8, 15, 22, 29) = 9 regular services
  assert.equal(unassigned.length, 9);
});
