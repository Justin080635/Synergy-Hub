import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyIncomingPackingMerge,
  archiveLibraryItemInList,
  buildNewListSuggestions,
  canEditPackingForUnit,
  canTickPackingRunItem,
  computePackingProgress,
  detectDuplicatePackingItems,
  diffPackingTemplates,
  formatPackingTemplateAsText,
  learnItemsIntoLibrary,
  mergeLibraryItemsInList,
  parsePastedPackingList,
  parseSinglePackingLine,
  parsedLineToPackingItem,
  renameLibraryItemInList,
  suggestLibraryMatches,
} from './packingLists';
import type { PackingRun, PackingTemplate, UserProfile } from '../types/synergy';

test('parsePastedPackingList handles messy WhatsApp paste with headings, word quantities, containers, optional cues, Do Not Bring, and closing notes', () => {
  const messyPaste = `
[SUNDAY SERVICE PACKING LIST]

AUDIO GEAR:
*1.* Two wireless microphones (check batteries) inside the small white sack 🎤
*2* 4 speaker stands in the brown bag
3) XLR cables (6 of them) in brown bag
• Spare power extension (if it's in the store)

STAGE & EXTRAS
- Di box (if possible) inside the black pouch

Do not bring: the old broken mixer, spare projector and dusty tripod

Please use the list to cross-check every bag before loading the bus.
`;

  const res = parsePastedPackingList(messyPaste);

  assert.equal(res.detectedTitle, 'SUNDAY SERVICE PACKING LIST');
  assert.equal(res.items.length, 5);

  const [mics, stands, cables, ext, di] = res.items;

  assert.equal(mics.quantity, 2);
  assert.equal(mics.name, 'Wireless microphones');
  assert.equal(mics.note, 'check batteries');
  assert.equal(mics.container, 'Small white sack');
  assert.equal(mics.category, 'Audio Gear');
  assert.equal(mics.optional, false);

  assert.equal(stands.quantity, 4);
  assert.equal(stands.name, 'Speaker stands');
  assert.equal(stands.container, 'Brown bag');

  assert.equal(cables.quantity, 6);
  assert.equal(cables.name, 'XLR cables');
  assert.equal(cables.container, 'Brown bag');

  assert.equal(ext.optional, true);
  assert.equal(ext.name, 'Spare power extension');

  assert.equal(di.category, 'Stage & Extras');
  assert.equal(di.optional, true);
  assert.equal(di.container, 'Black pouch');

  assert.deepEqual(res.doNotBring, [
    'Old broken mixer',
    'Spare projector',
    'Dusty tripod',
  ]);
  assert.match(res.notes, /cross-check every bag/i);
});

test('parsePastedPackingList works with unnumbered plain lines', () => {
  const plain = `
Mixer console
2 talkback mics in black case
HDMI splitter (optional)
`;
  const res = parsePastedPackingList(plain);
  assert.equal(res.items.length, 3);
  assert.equal(res.items[0].name, 'Mixer console');
  assert.equal(res.items[1].quantity, 2);
  assert.equal(res.items[1].container, 'Black case');
  assert.equal(res.items[2].optional, true);
});

test('parseSinglePackingLine handles rapid type-in syntax accurately', () => {
  const parsed = parseSinglePackingLine('2 speaker stands (check condition) in brown bag');
  assert.equal(parsed.quantity, 2);
  assert.equal(parsed.name, 'Speaker stands');
  assert.equal(parsed.note, 'check condition');
  assert.equal(parsed.container, 'Brown bag');
  assert.equal(parsed.optional, false);
  assert.equal(parsed.needsReview, false);
});

test('Edit as text round-trip preserves title, categories, quantities, containers, notes, optional flags, remember notes, status, do not bring, and closing notes intact', () => {
  const original: Pick<PackingTemplate, 'title' | 'items' | 'doNotBring' | 'notes'> = {
    title: 'External Meeting Audio Pack',
    items: [
      {
        id: 'i1',
        name: 'Wireless microphones',
        quantity: 4,
        category: 'Audio',
        container: 'Small white sack',
        note: 'fresh AA cells',
        rememberNote: 'Check frequency group 3',
        optional: false,
        status: 'ready',
        assignedToUid: '',
        assignedToName: 'Brother Justin',
      },
      {
        id: 'i2',
        name: 'Stage monitor',
        quantity: 2,
        category: 'Monitors',
        container: 'Black flight case',
        note: 'if available',
        rememberNote: 'Lock latches before lifting',
        optional: true,
        status: 'under_repair',
        assignedToUid: '',
        assignedToName: '',
      },
    ],
    doNotBring: ['Old mixer', 'Spare projector'],
    notes: 'Please cross-check everything at the store door.',
  };

  const text = formatPackingTemplateAsText(original);
  const reparsed = parsePastedPackingList(text, { fallbackTitle: original.title });
  const reparsedItems = reparsed.items.map(parsedLineToPackingItem);

  assert.equal(reparsed.detectedTitle, original.title);
  assert.equal(reparsedItems.length, 2);
  assert.equal(reparsedItems[0].quantity, 4);
  assert.equal(reparsedItems[0].container, 'Small white sack');
  assert.equal(reparsedItems[0].rememberNote, 'Check frequency group 3');
  assert.equal(reparsedItems[0].assignedToName, 'Brother Justin');
  assert.equal(reparsedItems[1].optional, true);
  assert.equal(reparsedItems[1].status, 'under_repair');
  assert.equal(reparsedItems[1].rememberNote, 'Lock latches before lifting');
  assert.deepEqual(reparsed.doNotBring, original.doNotBring);
  assert.equal(reparsed.notes, original.notes);

  const diff = diffPackingTemplates(original, {
    title: reparsed.detectedTitle,
    items: reparsedItems,
    doNotBring: reparsed.doNotBring,
    notes: reparsed.notes,
  });
  assert.equal(diff.hasChanges, false);
});

test('detectDuplicatePackingItems and applyIncomingPackingMerge support merge vs keep_both', () => {
  const existing = [
    parsedLineToPackingItem(parseSinglePackingLine('2 speaker stands in brown bag')),
    parsedLineToPackingItem(parseSinglePackingLine('1 mixer console in rack case')),
  ];
  const incoming = [
    parsedLineToPackingItem(parseSinglePackingLine('2 speaker stands (spare pins)')),
    parsedLineToPackingItem(parseSinglePackingLine('4 XLR cables in cable pouch')),
  ];

  const { uniqueIncoming, duplicates } = detectDuplicatePackingItems(existing, incoming);
  assert.equal(uniqueIncoming.length, 1);
  assert.equal(duplicates.length, 1);

  const merged = applyIncomingPackingMerge(existing, uniqueIncoming, duplicates);
  assert.equal(merged.length, 3);
  const stands = merged.find((i) => i.name.toLowerCase().includes('speaker stand'));
  assert.equal(stands?.quantity, 4);
  assert.equal(stands?.note, 'spare pins');

  // Keep both mode
  const kept = applyIncomingPackingMerge(
    existing,
    uniqueIncoming,
    duplicates.map((d) => ({ ...d, resolution: 'keep_both' as const }))
  );
  assert.equal(kept.length, 4);
});

test('Item Library learns items, powers autocomplete, suggests on second list, and supports rename/merge/archive', () => {
  const nowIso = '2026-12-11T10:00:00.000Z';
  const batch1 = [
    parsedLineToPackingItem(parseSinglePackingLine('4 speaker stands (check pins) in brown bag')),
    parsedLineToPackingItem(parseSinglePackingLine('6 XLR cables in brown bag')),
  ];

  let lib = learnItemsIntoLibrary([], batch1, 'tpl_1', 'console', nowIso);
  assert.equal(lib.length, 2);

  // Autocomplete works immediately
  const matches = suggestLibraryMatches(lib, 'speak', 'console');
  assert.equal(matches.length, 1);
  assert.equal(matches[0].usualContainer, 'Brown bag');
  assert.equal(matches[0].usualQuantity, 4);

  // Learn from a second template so useCount increments
  lib = learnItemsIntoLibrary(lib, batch1, 'tpl_2', 'console', nowIso);
  const mockTemplates: PackingTemplate[] = [
    {
      id: 'tpl_1',
      title: 'Meeting 1',
      eventType: 'external_meeting',
      unitId: 'console',
      notes: '',
      items: batch1,
      doNotBring: [],
      versionHistory: [],
      createdByUid: 'u1',
      createdByName: 'Head',
      updatedByUid: 'u1',
      updatedByName: 'Head',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'tpl_2',
      title: 'Meeting 2',
      eventType: 'external_meeting',
      unitId: 'console',
      notes: '',
      items: batch1,
      doNotBring: [],
      versionHistory: [],
      createdByUid: 'u1',
      createdByName: 'Head',
      updatedByUid: 'u1',
      updatedByName: 'Head',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const suggestions = buildNewListSuggestions(lib, mockTemplates, 'external_meeting', 'console');
  assert.ok(suggestions.some((s) => s.kind === 'recently_used'));
  assert.ok(suggestions.some((s) => s.kind === 'often_together'));

  // Rename, merge, archive
  const renamed = renameLibraryItemInList(lib, lib[0].id, 'Heavy Speaker Stands', nowIso);
  assert.equal(renamed.find((x) => x.id === lib[0].id)?.name, 'Heavy Speaker Stands');

  const merged = mergeLibraryItemsInList(renamed, renamed[1].id, renamed[0].id, nowIso);
  assert.equal(merged.length, 1);

  const archived = archiveLibraryItemInList(merged, merged[0].id, true, nowIso);
  assert.equal(suggestLibraryMatches(archived, 'speaker', 'console').length, 0);
});

test('computePackingProgress tracks items AND containers, and RBAC enforces member/unit-head/HOD rules', () => {
  const itemA = parsedLineToPackingItem(parseSinglePackingLine('2 mics in white sack'));
  itemA.assignedToUid = 'member_1';
  const itemB = parsedLineToPackingItem(parseSinglePackingLine('4 stands in brown bag'));
  itemB.status = 'under_repair';

  const template: PackingTemplate = {
    id: 'tpl_p',
    title: 'Sunday',
    eventType: 'sunday',
    unitId: 'console',
    notes: '',
    items: [itemA, itemB],
    doNotBring: [],
    versionHistory: [],
    createdByUid: 'uh_1',
    createdByName: 'Unit Head',
    updatedByUid: 'uh_1',
    updatedByName: 'Unit Head',
    createdAt: '',
    updatedAt: '',
  };

  const run: PackingRun = {
    id: 'run_1',
    templateId: 'tpl_p',
    templateTitle: 'Sunday',
    eventType: 'sunday',
    eventLabel: 'Sunday Service',
    eventDate: '2026-12-13',
    unitId: 'console',
    packingTime: '06:30',
    packingVenue: 'Main Store',
    itemStates: {
      [itemA.id]: {
        itemId: itemA.id,
        packed: true,
        packedAtIso: '2026-12-13T06:35:00Z',
        packedByUid: 'member_1',
        packedByName: 'Member One',
        assignedToUid: 'member_1',
        assignedToName: 'Member One',
      },
    },
    packDownResults: {},
    signOff: {
      signedOff: false,
      signedOffAtIso: '',
      signedOffByUid: '',
      signedOffByName: '',
      note: '',
    },
    createdAt: '',
    updatedAt: '',
  };

  const progress = computePackingProgress(template, run);
  assert.equal(progress.packedItems, 1);
  assert.equal(progress.totalItems, 2);
  assert.equal(progress.completedContainers, 1);
  assert.equal(progress.totalContainers, 2);
  assert.equal(progress.warningItemCount, 1);

  const member = {
    uid: 'member_1',
    role: 'member',
    unitId: 'console',
    displayName: 'Member One',
  } as unknown as UserProfile;
  const otherUnitHead = {
    uid: 'uh_2',
    role: 'unit_head',
    unitId: 'media',
    displayName: 'Media Head',
  } as unknown as UserProfile;
  const hod = {
    uid: 'hod_1',
    role: 'hod',
    unitId: 'all',
    displayName: 'HOD',
  } as unknown as UserProfile;

  assert.equal(canEditPackingForUnit(member, 'console'), false);
  assert.equal(canEditPackingForUnit(otherUnitHead, 'console'), false);
  assert.equal(canEditPackingForUnit(hod, 'console'), true);

  assert.equal(canTickPackingRunItem(member, 'console', itemA, run), true);
  assert.equal(canTickPackingRunItem(member, 'console', itemB, run), false);
});
