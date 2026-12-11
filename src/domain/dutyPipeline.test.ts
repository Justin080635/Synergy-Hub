import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_DUTY_TYPES,
  DEFAULT_PIPELINE_DEADLINES,
  DUTY_TYPE_ID_AUDIO_EDITOR,
  DUTY_TYPE_ID_PACKING,
  DUTY_TYPE_ID_QC_LISTENING,
  DUTY_TYPE_ID_TIMESTAMPS,
  buildPipelineId,
  buildTimestampsExportText,
  buildWhatsAppShareUrl,
  canEditorStartEditing,
  canManageDutyTypes,
  canRespondToLiveFeedback,
  canReviewPipeline,
  canViewLiveFeedbackFeed,
  canViewPipeline,
  computeDutyChecklistSummary,
  computeNextDueIsoForStage,
  computePipelineStageMetadata,
  findAssignedEditorForService,
  formatElapsedTimecode,
  parseChecklistStepsFromText,
  resolveDutyTypeForRosterEntry,
} from './dutyPipeline.ts';
import {
  detectMissingEditorsForTimestampRows,
  parsePastedRosterText,
} from './rosterParser.ts';
import type {
  DutyChecklistRun,
  RecordingPipeline,
  RosterEntry,
  TimestampMark,
  UserProfile,
} from '../types/synergy.ts';

function makeProfile(overrides: Partial<UserProfile>): UserProfile {
  return {
    uid: 'u1',
    displayName: 'Test Member',
    photoURL: '',
    role: 'member',
    unitId: 'audio-editing',
    memberCode: 'SYN-001',
    onboardingComplete: true,
    rulesAcknowledged: true,
    unitConfirmed: true,
    isActive: true,
    createdAt: '',
    updatedAt: '',
    ...overrides,
  };
}

test('seeded duty types cover Timestamps, QC Listening, Audio Editor, and Packing with exact step counts', () => {
  const ts = DEFAULT_DUTY_TYPES.find((d) => d.id === DUTY_TYPE_ID_TIMESTAMPS);
  const qc = DEFAULT_DUTY_TYPES.find((d) => d.id === DUTY_TYPE_ID_QC_LISTENING);
  const ed = DEFAULT_DUTY_TYPES.find((d) => d.id === DUTY_TYPE_ID_AUDIO_EDITOR);
  const pk = DEFAULT_DUTY_TYPES.find((d) => d.id === DUTY_TYPE_ID_PACKING);

  assert.ok(ts && qc && ed && pk);
  assert.equal(ts.steps.length, 7);
  assert.equal(ts.steps[0].kind, 'acknowledge');
  assert.equal(ts.steps[6].kind, 'send_output');

  assert.equal(qc.steps.length, 5);
  assert.equal(qc.mode, 'either');
  assert.equal(qc.steps[1].kind, 'connection_test');
  assert.equal(qc.steps[3].kind, 'tool_live_feedback');

  assert.equal(ed.steps.length, 6);
  assert.equal(ed.reviewerRole, 'audio_editing_unit_head');
  assert.equal(ed.steps[5].kind, 'publish_link');

  assert.equal(pk.isPackingType, true);
  assert.equal(pk.unitId, 'all');
});

test('parseChecklistStepsFromText parses pasted step lines and guarantees acknowledgement as Step 1', () => {
  const steps = parseChecklistStepsFromText(
    `1. Check main console power
     2. Run soundcheck line check
     - Confirm backup mic batteries`,
    'Console Operator',
  );
  assert.equal(steps.length, 4);
  assert.equal(steps[0].kind, 'acknowledge');
  assert.equal(steps[1].label, 'Check main console power');
  assert.equal(steps[3].label, 'Confirm backup mic batteries');
});

test('Flow 1: Timestamps export formatting, timer formatting, and checklist progress computation', () => {
  assert.equal(formatElapsedTimecode(0), '00:00:00');
  assert.equal(formatElapsedTimecode(754000), '00:12:34');

  const marks: TimestampMark[] = [
    { id: 'm1', elapsedMs: 754000, timecode: '00:12:34', category: 'mistake', note: 'Repeated verse', createdAtIso: '2026-12-13T10:12:34Z' },
    { id: 'm2', elapsedMs: 1105000, timecode: '00:18:25', category: 'cough_or_noise', note: 'Mic bump', createdAtIso: '2026-12-13T10:18:25Z' },
    { id: 'm3', elapsedMs: 1500000, timecode: '00:25:00', category: 'mic_issue', note: 'Brief pop', createdAtIso: '2026-12-13T10:25:00Z' },
    { id: 'm4', elapsedMs: 1860000, timecode: '00:31:00', category: 'silence', note: '6s pause', createdAtIso: '2026-12-13T10:31:00Z' },
    { id: 'm5', elapsedMs: 2400000, timecode: '00:40:00', category: 'wrong_word', note: 'Misquoted chapter', createdAtIso: '2026-12-13T10:40:00Z' },
  ];

  const text = buildTimestampsExportText({
    serviceName: 'The Experience',
    date: '2026-12-13',
    marks,
    rawRecordingUrl: 'https://drive.google.com/file/d/raw-dec13',
    authorName: 'Brother Justin',
  });

  assert.match(text, /Timestamps for The Experience, 13 Dec:/);
  assert.match(text, /00:12:34 Mistake - Repeated verse/);
  assert.match(text, /00:40:00 Wrong word - Misquoted chapter/);
  assert.match(text, /Raw recording: https:\/\/drive\.google\.com\/file\/d\/raw-dec13/);
  assert.ok(buildWhatsAppShareUrl(text).startsWith('https://wa.me/?text='));

  const tsDuty = DEFAULT_DUTY_TYPES.find((d) => d.id === DUTY_TYPE_ID_TIMESTAMPS)!;
  const partialRun: DutyChecklistRun = {
    id: 'dcr_1',
    rosterEntryId: 're_1',
    dutyTypeId: DUTY_TYPE_ID_TIMESTAMPS,
    dutyTypeName: 'Timestamps',
    unitId: 'audio-editing',
    serviceName: 'The Experience',
    date: '2026-12-13',
    mode: 'onsite',
    assignedUserId: 'u_ts',
    assignedUserName: 'Justin',
    acknowledged: true,
    acknowledgedAtIso: '2026-12-13T08:00:00Z',
    acknowledgedByUid: 'u_ts',
    acknowledgedByName: 'Justin',
    status: 'in_progress',
    stepStates: {
      'ts-step-1': { stepId: 'ts-step-1', done: true, doneAtIso: '2026-12-13T08:00:00Z', doneByUid: 'u_ts', doneByName: 'Justin' },
      'ts-step-2': { stepId: 'ts-step-2', done: true, doneAtIso: '2026-12-13T08:01:00Z', doneByUid: 'u_ts', doneByName: 'Justin' },
    },
  };
  const summary = computeDutyChecklistSummary(partialRun, tsDuty);
  assert.equal(summary.status, 'in_progress');
  assert.equal(summary.completedCount, 2);
  assert.equal(summary.totalCount, 7);
  assert.equal(summary.nextStep?.id, 'ts-step-3');
});

test('Flow 2: Editor cannot start editing until BOTH timestamps and a raw recording link exist', () => {
  const basePipeline: RecordingPipeline = {
    id: buildPipelineId('2026-12-13', 'The Experience'),
    serviceName: 'The Experience',
    date: '2026-12-13',
    unitId: 'audio-editing',
    stage: 'received_by_editor',
    timestampTakerUid: 'u_ts',
    timestampTakerName: 'Justin',
    editorUid: 'u_ed',
    editorName: 'Shemilore',
    reviewerRole: 'audio_editing_unit_head',
    reviewerUid: 'u_uh_ae',
    reviewerName: 'Audio Head',
    rawRecordingUrl: '',
    draftUrl: '',
    publishedUrl: '',
    timestampSessionId: 'ts_1',
    timestampFormattedText: 'Timestamps for The Experience, 13 Dec:\n00:12:34 Mistake',
    reviewRounds: [],
    deadlines: DEFAULT_PIPELINE_DEADLINES,
    stageEnteredAtIso: '2026-12-13T12:00:00Z',
    dueAtIso: computeNextDueIsoForStage(
      'received_by_editor',
      '2026-12-13T12:00:00Z',
      '2026-12-13',
      DEFAULT_PIPELINE_DEADLINES,
    ),
    history: [],
  };

  // Missing recording link -> blocked
  const checkNoLink = canEditorStartEditing(basePipeline);
  assert.equal(checkNoLink.allowed, false);
  assert.deepEqual(checkNoLink.missing, ['recording_link']);

  // Missing timestamps -> blocked
  const checkNoTs = canEditorStartEditing({
    ...basePipeline,
    stage: 'recorded',
    timestampSessionId: '',
    timestampFormattedText: '',
    rawRecordingUrl: 'https://drive.google.com/file/d/raw',
  });
  assert.equal(checkNoTs.allowed, false);
  assert.deepEqual(checkNoTs.missing, ['timestamps']);

  // Both present -> allowed
  const checkBoth = canEditorStartEditing({
    ...basePipeline,
    rawRecordingUrl: 'https://drive.google.com/file/d/raw',
  });
  assert.equal(checkBoth.allowed, true);

  const meta = computePipelineStageMetadata(basePipeline, Date.parse('2026-12-13T14:30:00Z'));
  assert.equal(meta.ownerName, 'Shemilore');
  assert.equal(meta.timeSpentLabel, '2h 30m');
});

test('Flow 4: Roster parser maps Audio Editing, Time Stamp, and QC (Online/Onsite) to exact duty types & flags missing editors', () => {
  const dir: UserProfile[] = [
    makeProfile({ uid: 'u_kp', displayName: 'King Praise', unitId: 'audio-editing' }),
    makeProfile({ uid: 'u_ola', displayName: 'Olamilekan', unitId: 'audio-editing' }),
    makeProfile({ uid: 'u_jus', displayName: 'Justin', unitId: 'audio-editing' }),
    makeProfile({ uid: 'u_she', displayName: 'Shemilore', unitId: 'audio-editing' }),
    makeProfile({ uid: 'u_ada', displayName: 'Ada', unitId: 'quality-control' }),
  ];

  const aeRes = parsePastedRosterText({
    text: `AUDIO EDITING ROSTER – DECEMBER 2026
Tuesday 1st December
Brother King Praise
Sunday, 6th December
Brother Olamilekan
Tuesday, 8th December
Brother Justin
Sunday, 13th December
Sister Shemilore`,
    directory: dir,
    dutyTypes: DEFAULT_DUTY_TYPES,
  });
  assert.equal(aeRes.detectedUnitId, 'audio-editing');
  assert.equal(aeRes.detectedDutyTypeId, DUTY_TYPE_ID_AUDIO_EDITOR);
  assert.equal(aeRes.rows.length, 4);
  assert.ok(aeRes.rows.every((r) => r.dutyTypeId === DUTY_TYPE_ID_AUDIO_EDITOR));

  const tsRes = parsePastedRosterText({
    text: `*TIME STAMP ROSTER - DECEMBER 2026*
*Sundays*
6th December
Bro Justin & Sis Ada
13 Dec
Brother King Praise, Sister Shemilore
Dec 20
Bro Olamilekan`,
    directory: dir,
    dutyTypes: DEFAULT_DUTY_TYPES,
  });
  assert.equal(tsRes.detectedUnitId, 'audio-editing');
  assert.equal(tsRes.detectedDutyTypeId, DUTY_TYPE_ID_TIMESTAMPS);
  assert.ok(tsRes.rows.every((r) => r.dutyTypeId === DUTY_TYPE_ID_TIMESTAMPS));

  // Build published Audio Editor entries from aeRes (covers 1st, 6th, 8th, 13th — NOT Dec 20!)
  const publishedEditors: RosterEntry[] = aeRes.rows.map((r, i) => ({
    id: `ed_${i}`,
    date: r.date,
    serviceName: r.serviceName,
    unitId: 'audio-editing',
    dutyRole: r.dutyRole,
    dutyTypeId: r.dutyTypeId,
    assignedUserId: r.assignedUserId,
    assignedUserName: r.assignedUserName,
    packingItems: [],
    packingTime: '13:30',
    packingVenue: 'Tech Store',
    setupLocation: 'Online',
    setupTime: '15:00',
    notes: '',
    createdBy: 'admin',
  }));

  // 13 Dec finds Shemilore; 20 Dec triggers missing editor warning!
  const dec13Lookup = findAssignedEditorForService({
    date: '2026-12-13',
    serviceName: 'The Experience',
    rosterEntries: publishedEditors,
  });
  assert.equal(dec13Lookup.editorEntry?.assignedUserId, 'u_she');
  assert.equal(dec13Lookup.missingWarning, null);

  const missingWarnings = detectMissingEditorsForTimestampRows(tsRes.rows, publishedEditors);
  assert.equal(missingWarnings.length, 1);
  assert.equal(missingWarnings[0].date, '2026-12-20');
  assert.match(missingWarnings[0].message, /No Audio Editor is assigned/i);

  // QC Roster with Online and Onsite sections
  const qcRes = parsePastedRosterText({
    text: `QUALITY CONTROL ROSTER – DECEMBER 2026
Online
Sunday, 6th December
Sister Ada
Onsite
Sunday, 13th December
Brother Justin`,
    directory: dir,
    dutyTypes: DEFAULT_DUTY_TYPES,
  });
  assert.equal(qcRes.detectedUnitId, 'quality-control');
  assert.equal(qcRes.detectedDutyTypeId, DUTY_TYPE_ID_QC_LISTENING);
  assert.equal(qcRes.rows.length, 2);
  assert.equal(qcRes.rows[0].dutyMode, 'online');
  assert.equal(qcRes.rows[1].dutyMode, 'onsite');
});

test('Section 9 RBAC: strict permissions for pipelines, reviewers, live feedback, and duty types', () => {
  const tsMember = makeProfile({ uid: 'u_ts', role: 'member', unitId: 'audio-editing' });
  const editor = makeProfile({ uid: 'u_ed', role: 'member', unitId: 'audio-editing' });
  const unrelatedMember = makeProfile({ uid: 'u_other', role: 'member', unitId: 'maintenance-electrical' });
  const consoleMember = makeProfile({ uid: 'u_con', role: 'member', unitId: 'console' });
  const qcMember = makeProfile({ uid: 'u_qc', role: 'member', unitId: 'quality-control' });
  const aeHead = makeProfile({ uid: 'u_uh_ae', role: 'unit_head', unitId: 'audio-editing' });
  const hod = makeProfile({ uid: 'u_hod', role: 'hod', unitId: '' });

  const pipeline: RecordingPipeline = {
    id: 'pipe_2026-12-13_the-experience',
    serviceName: 'The Experience',
    date: '2026-12-13',
    unitId: 'audio-editing',
    stage: 'sent_for_reassessment',
    timestampTakerUid: 'u_ts',
    timestampTakerName: 'TS',
    editorUid: 'u_ed',
    editorName: 'Editor',
    reviewerRole: 'audio_editing_unit_head',
    reviewerUid: '',
    reviewerName: '',
    rawRecordingUrl: 'https://drive.google.com/raw',
    draftUrl: 'https://drive.google.com/draft',
    publishedUrl: '',
    timestampSessionId: 'ts_1',
    timestampFormattedText: 'Timestamps...',
    reviewRounds: [],
    deadlines: DEFAULT_PIPELINE_DEADLINES,
    stageEnteredAtIso: '2026-12-13T12:00:00Z',
    dueAtIso: '2026-12-14T12:00:00Z',
    history: [],
  };

  assert.equal(canViewPipeline(tsMember, pipeline), true);
  assert.equal(canViewPipeline(editor, pipeline), true);
  assert.equal(canViewPipeline(aeHead, pipeline), true);
  assert.equal(canViewPipeline(hod, pipeline), true);
  assert.equal(canViewPipeline(unrelatedMember, pipeline), false);

  // Reviewer role defaults to Audio Editing Unit Head, switchable to QC
  assert.equal(canReviewPipeline(aeHead, pipeline), true);
  assert.equal(canReviewPipeline(qcMember, pipeline), false);
  assert.equal(canReviewPipeline(qcMember, { ...pipeline, reviewerRole: 'quality_control' }), true);

  // Live feedback feed: Console + QC + HOD/Admin see; Console + HOD/Admin can mark Seen/Fixed
  assert.equal(canViewLiveFeedbackFeed(consoleMember), true);
  assert.equal(canRespondToLiveFeedback(consoleMember), true);
  assert.equal(canViewLiveFeedbackFeed(qcMember), true);
  assert.equal(canRespondToLiveFeedback(qcMember), false);
  assert.equal(canViewLiveFeedbackFeed(unrelatedMember), false);

  // Duty types management: Admin/HOD + own Unit Head only
  assert.equal(canManageDutyTypes(tsMember, 'audio-editing'), false);
  assert.equal(canManageDutyTypes(aeHead, 'audio-editing'), true);
  assert.equal(canManageDutyTypes(aeHead, 'console'), false);
  assert.equal(canManageDutyTypes(hod, 'console'), true);

  // Resolve legacy packing entry to PACKING duty type
  const legacyPackEntry: Pick<RosterEntry, 'dutyTypeId' | 'dutyRole' | 'unitId' | 'packingItems'> = {
    dutyRole: 'Packing Crew',
    unitId: 'console',
    packingItems: ['Mixer', 'Mic bag'],
  };
  assert.equal(resolveDutyTypeForRosterEntry(legacyPackEntry, DEFAULT_DUTY_TYPES)?.id, DUTY_TYPE_ID_PACKING);
});
