import { getUnitName, isAdminOrHodRole } from './permissions.ts';
import type {
  DutyActiveMode,
  DutyChecklistRun,
  DutyChecklistStatus,
  DutyChecklistStepTemplate,
  DutyMode,
  DutyStepKind,
  DutyType,
  LiveFeedbackChip,
  LiveFeedbackItem,
  PipelineReviewerRole,
  PipelineStageDeadlines,
  RecordingPipeline,
  RecordingPipelineStage,
  RosterEntry,
  TimestampMark,
  TimestampMarkCategory,
  UnitSlug,
  UserProfile,
} from '../types/synergy.ts';

// ---------------------------------------------------------------------------
// Seeded Duty Types (TIMESTAMPS, QC LISTENING, AUDIO EDITOR, PACKING)
// ---------------------------------------------------------------------------

export const DUTY_TYPE_ID_TIMESTAMPS = 'duty-timestamps';
export const DUTY_TYPE_ID_QC_LISTENING = 'duty-qc-listening';
export const DUTY_TYPE_ID_AUDIO_EDITOR = 'duty-audio-editor';
export const DUTY_TYPE_ID_PACKING = 'duty-packing';

export const DEFAULT_PIPELINE_DEADLINES: PipelineStageDeadlines = {
  editorReceiveHours: 1,
  draftSendHours: 24,
  reassessmentHours: 12,
  finalEditHours: 12,
  publishTargetDayOffset: 3,
  publishTargetTime: '18:00',
};

export const REVIEWER_ROLE_LABELS: Record<PipelineReviewerRole, string> = {
  audio_editing_unit_head: 'Audio Editing Unit Head',
  quality_control: 'Quality Control Unit',
  hod: 'Head of Department',
  admin: 'Admin',
};

export const DEFAULT_DUTY_TYPES: readonly DutyType[] = [
  {
    id: DUTY_TYPE_ID_TIMESTAMPS,
    slug: 'timestamps',
    name: 'Timestamps',
    unitId: 'audio-editing',
    mode: 'onsite',
    description:
      'Run primary & backup recordings, time the teaching message, mark errors live, and send clean timestamps to the assigned Audio Editor.',
    timingHint: 'During service',
    outputRecipientRole: 'Audio Editor',
    reviewerRole: 'audio_editing_unit_head',
    reminderMinutesBefore: [1440, 120, 30],
    isSystemSeed: true,
    isPackingType: false,
    createdBy: 'system',
    steps: [
      {
        id: 'ts-step-1',
        order: 1,
        label: 'Acknowledge that you are on timestamps for this service',
        helperText: 'Tap "I acknowledge" to lock in your spot and alert your unit head.',
        kind: 'acknowledge',
        modeFilter: 'all',
        required: true,
      },
      {
        id: 'ts-step-2',
        order: 2,
        label: 'Confirm you have cellular data',
        helperText: 'Needed to send timestamps and sync your session after service.',
        kind: 'confirm',
        modeFilter: 'all',
        required: true,
      },
      {
        id: 'ts-step-3',
        order: 3,
        label: 'Set up the primary recording and confirm',
        helperText: 'Confirm your primary recorder is armed and running (the Hub does not record audio).',
        kind: 'confirm',
        modeFilter: 'all',
        required: true,
      },
      {
        id: 'ts-step-4',
        order: 4,
        label: 'Set up the backup recording and confirm',
        helperText: 'Confirm your secondary/backup recorder is running safely alongside primary.',
        kind: 'confirm',
        modeFilter: 'all',
        required: true,
      },
      {
        id: 'ts-step-5',
        order: 5,
        label: 'Restart the message timer when the message starts',
        helperText: 'Open the Timestamp tool and tap Restart at the exact start of the teaching.',
        kind: 'tool_timestamp',
        modeFilter: 'all',
        required: true,
      },
      {
        id: 'ts-step-6',
        order: 6,
        label: 'Take timestamps of errors during the teaching',
        helperText: 'Use the Timestamp tool to mark mistakes, mic issues, noises, or interruptions live.',
        kind: 'tool_timestamp',
        modeFilter: 'all',
        required: true,
      },
      {
        id: 'ts-step-7',
        order: 7,
        label: 'Save and send the timestamps to the Audio Editor assigned for that date',
        helperText: 'Final step: sends clean timestamps (plus optional raw recording link) to the editor and advances the pipeline.',
        kind: 'send_output',
        modeFilter: 'all',
        required: true,
      },
    ],
  },
  {
    id: DUTY_TYPE_ID_QC_LISTENING,
    slug: 'qc-listening',
    name: 'QC Listening',
    unitId: 'quality-control',
    mode: 'either',
    description:
      'Monitor live sound quality online or onsite throughout service and send instant feedback to the Console team.',
    timingHint: 'During service',
    outputRecipientRole: 'Console Team & QC Lead',
    reminderMinutesBefore: [1440, 120, 20],
    isSystemSeed: true,
    isPackingType: false,
    createdBy: 'system',
    steps: [
      {
        id: 'qc-step-1',
        order: 1,
        label: 'Acknowledge that you are on QC listening for this service',
        helperText: 'Confirm your QC listening shift and mode (Online or Onsite).',
        kind: 'acknowledge',
        modeFilter: 'all',
        required: true,
      },
      {
        id: 'qc-step-2',
        order: 2,
        label: 'Confirm you have a stable cellular network',
        helperText: 'Run a quick connection check so live feedback reaches Console without delay.',
        kind: 'connection_test',
        modeFilter: 'all',
        required: true,
      },
      {
        id: 'qc-step-3',
        order: 3,
        label: 'Join the live stream (online) or take your listening position (onsite)',
        helperText: 'Settle in before service begins with headphones or your designated sanctuary seat.',
        kind: 'confirm',
        modeFilter: 'all',
        required: true,
      },
      {
        id: 'qc-step-4',
        order: 4,
        label: 'Follow the service live throughout and send feedback to the Console team',
        helperText: 'Use the Live Feedback tool to flag loudness, echo, hum, sync, or stream drops.',
        kind: 'tool_live_feedback',
        modeFilter: 'all',
        required: true,
      },
      {
        id: 'qc-step-5',
        order: 5,
        label: 'Submit your end-of-service notes',
        helperText: 'Wrap up with summary observations that feed the post-service report.',
        kind: 'note_submit',
        modeFilter: 'all',
        required: true,
      },
    ],
  },
  {
    id: DUTY_TYPE_ID_AUDIO_EDITOR,
    slug: 'audio-editor',
    name: 'Audio Editor',
    unitId: 'audio-editing',
    mode: 'online',
    description:
      'Receive the raw recording and timestamps, edit the message, complete reassessment review, and publish the final audio.',
    timingHint: 'After service',
    outputRecipientRole: 'Audio Editing Reviewer',
    reviewerRole: 'audio_editing_unit_head',
    reminderMinutesBefore: [1440, 60],
    isSystemSeed: true,
    isPackingType: false,
    createdBy: 'system',
    steps: [
      {
        id: 'ed-step-1',
        order: 1,
        label: 'Acknowledge that you are the editor for this message',
        helperText: 'Confirm your editing assignment so the timestamp taker knows who to send to.',
        kind: 'acknowledge',
        modeFilter: 'all',
        required: true,
      },
      {
        id: 'ed-step-2',
        order: 2,
        label: 'Receive the recording and the timestamps (confirm receipt of both)',
        helperText: 'Both the raw recording link and timestamps must be present before editing starts.',
        kind: 'link_input',
        modeFilter: 'all',
        required: true,
        linkFieldKey: 'rawRecordingUrl',
      },
      {
        id: 'ed-step-3',
        order: 3,
        label: 'Edit the message using the timestamps',
        helperText: 'Clean errors, pauses, noise, and level issues following the received timestamps.',
        kind: 'confirm',
        modeFilter: 'all',
        required: true,
      },
      {
        id: 'ed-step-4',
        order: 4,
        label: 'Send a copy of the edit for reassessment',
        helperText: 'Paste the edited draft link and submit to the assigned reviewer.',
        kind: 'review_submit',
        modeFilter: 'all',
        required: true,
        linkFieldKey: 'draftUrl',
      },
      {
        id: 'ed-step-5',
        order: 5,
        label: 'Make the final edit (including any changes requested)',
        helperText: 'Apply all timestamped reviewer feedback and get final approval.',
        kind: 'confirm',
        modeFilter: 'all',
        required: true,
      },
      {
        id: 'ed-step-6',
        order: 6,
        label: 'Publish the message and confirm with the published link',
        helperText: 'Paste the live published link to complete the recording pipeline.',
        kind: 'publish_link',
        modeFilter: 'all',
        required: true,
        linkFieldKey: 'publishedUrl',
      },
    ],
  },
  {
    id: DUTY_TYPE_ID_PACKING,
    slug: 'packing',
    name: 'Packing',
    unitId: 'all',
    mode: 'onsite',
    description:
      'Prepare, tick off, and pack down all unit equipment using the existing Packing Lists tool.',
    timingHint: 'Before setup & after service',
    outputRecipientRole: 'Unit Head',
    reminderMinutesBefore: [1440, 120],
    isSystemSeed: true,
    isPackingType: true,
    createdBy: 'system',
    steps: [
      {
        id: 'pk-step-1',
        order: 1,
        label: 'Acknowledge your packing assignment',
        helperText: 'Confirm you are covering gear packing for this service.',
        kind: 'acknowledge',
        modeFilter: 'all',
        required: true,
      },
      {
        id: 'pk-step-2',
        order: 2,
        label: 'Open the unit Packing List and pack all required items',
        helperText: 'Uses your existing Packing Lists checklist, bags, and pack-down sign-off.',
        kind: 'tool_packing',
        modeFilter: 'all',
        required: true,
      },
    ],
  },
];

// ---------------------------------------------------------------------------
// Timestamp Categories & Live Feedback Chips
// ---------------------------------------------------------------------------

export const TIMESTAMP_MARK_CATEGORIES: readonly {
  id: TimestampMarkCategory;
  label: string;
  shortLabel: string;
}[] = [
  { id: 'mistake', label: 'Mistake', shortLabel: 'Mistake' },
  { id: 'wrong_word', label: 'Wrong word', shortLabel: 'Wrong word' },
  { id: 'cough_or_noise', label: 'Cough or noise', shortLabel: 'Cough/noise' },
  { id: 'mic_issue', label: 'Mic issue', shortLabel: 'Mic issue' },
  { id: 'silence', label: 'Silence', shortLabel: 'Silence' },
  { id: 'interruption', label: 'Interruption', shortLabel: 'Interruption' },
  { id: 'other', label: 'Other', shortLabel: 'Other' },
];

export const LIVE_FEEDBACK_CHIPS: readonly {
  id: LiveFeedbackChip;
  label: string;
  severity: 'high' | 'medium';
  categoryHint: 'audio' | 'stream';
}[] = [
  { id: 'too_loud', label: 'Too loud', severity: 'high', categoryHint: 'audio' },
  { id: 'too_quiet', label: 'Too quiet', severity: 'medium', categoryHint: 'audio' },
  { id: 'echo', label: 'Echo', severity: 'medium', categoryHint: 'audio' },
  { id: 'hum_or_buzz', label: 'Hum or buzz', severity: 'high', categoryHint: 'audio' },
  { id: 'distortion', label: 'Distortion', severity: 'high', categoryHint: 'audio' },
  { id: 'feedback', label: 'Feedback', severity: 'high', categoryHint: 'audio' },
  { id: 'mic_dropping', label: 'Mic dropping', severity: 'high', categoryHint: 'audio' },
  { id: 'bass_heavy', label: 'Bass heavy', severity: 'medium', categoryHint: 'audio' },
  { id: 'voice_unclear', label: 'Voice unclear', severity: 'high', categoryHint: 'audio' },
  { id: 'stream_out_of_sync', label: 'Stream out of sync', severity: 'high', categoryHint: 'stream' },
  { id: 'stream_dropped', label: 'Stream dropped', severity: 'high', categoryHint: 'stream' },
  { id: 'other', label: 'Other', severity: 'medium', categoryHint: 'audio' },
];

// ---------------------------------------------------------------------------
// Recording Pipeline Stage Metadata
// ---------------------------------------------------------------------------

export const RECORDING_PIPELINE_STAGES: readonly {
  id: RecordingPipelineStage;
  label: string;
  shortLabel: string;
  ownerRoleLabel: string;
}[] = [
  { id: 'recorded', label: 'Recorded', shortLabel: 'Recorded', ownerRoleLabel: 'Timestamp Taker' },
  { id: 'timestamps_sent', label: 'Timestamps sent', shortLabel: 'Sent', ownerRoleLabel: 'Audio Editor' },
  { id: 'received_by_editor', label: 'Received by editor', shortLabel: 'Received', ownerRoleLabel: 'Audio Editor' },
  { id: 'editing', label: 'Editing', shortLabel: 'Editing', ownerRoleLabel: 'Audio Editor' },
  { id: 'sent_for_reassessment', label: 'Sent for reassessment', shortLabel: 'In Review', ownerRoleLabel: 'Reviewer' },
  { id: 'changes_requested', label: 'Changes requested', shortLabel: 'Changes', ownerRoleLabel: 'Audio Editor' },
  { id: 'approved', label: 'Approved', shortLabel: 'Approved', ownerRoleLabel: 'Audio Editor' },
  { id: 'final_edit', label: 'Final edit', shortLabel: 'Final edit', ownerRoleLabel: 'Audio Editor' },
  { id: 'published', label: 'Published', shortLabel: 'Published', ownerRoleLabel: 'Complete' },
];

export const PIPELINE_STAGE_INDEX: Record<RecordingPipelineStage, number> = {
  recorded: 0,
  timestamps_sent: 1,
  received_by_editor: 2,
  editing: 3,
  sent_for_reassessment: 4,
  changes_requested: 5,
  approved: 5,
  final_edit: 6,
  published: 7,
};

// ---------------------------------------------------------------------------
// Pure Helpers
// ---------------------------------------------------------------------------

export function slugifyDutyName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'custom-duty';
}

export function buildPipelineId(date: string, serviceName: string): string {
  const cleanDate = date.replace(/[^0-9-]/g, '') || 'undated';
  const slug = serviceName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'service';
  return `pipe_${cleanDate}_${slug}`;
}

export function formatElapsedTimecode(ms: number): string {
  const safe = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatFriendlyDateShort(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return isoDate;
  const [y, m, d] = parts;
  const dt = new Date(Date.UTC(y, m - 1, d));
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${dt.getUTCDate()} ${months[dt.getUTCMonth()]}`;
}

export function getTimestampCategoryLabel(category: TimestampMarkCategory): string {
  return TIMESTAMP_MARK_CATEGORIES.find((c) => c.id === category)?.label ?? 'Other';
}

export function getLiveFeedbackLabel(chip: LiveFeedbackChip): string {
  return LIVE_FEEDBACK_CHIPS.find((c) => c.id === chip)?.label ?? 'Other';
}

export function buildTimestampsExportText(params: {
  serviceName: string;
  date: string;
  marks: readonly TimestampMark[];
  rawRecordingUrl?: string;
  authorName?: string;
}): string {
  const dateLabel = formatFriendlyDateShort(params.date);
  const header = `Timestamps for ${params.serviceName}, ${dateLabel}:`;
  const sorted = [...params.marks].sort((a, b) => a.elapsedMs - b.elapsedMs);
  const lines =
    sorted.length > 0
      ? sorted.map((m) => {
          const cat = getTimestampCategoryLabel(m.category);
          const cleanNote = m.note.trim();
          return cleanNote ? `${m.timecode} ${cat} - ${cleanNote}` : `${m.timecode} ${cat}`;
        })
      : ['No error marks recorded — clean teaching recording.'];

  const footer: string[] = [];
  if (params.rawRecordingUrl?.trim()) {
    footer.push(`Raw recording: ${params.rawRecordingUrl.trim()}`);
  }
  if (params.authorName?.trim()) {
    footer.push(`Sent by: ${params.authorName.trim()}`);
  }

  return [header, ...lines, ...(footer.length > 0 ? ['', ...footer] : [])].join('\n');
}

export function buildWhatsAppShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/**
 * Parses pasted checklist lines (one step per line) into structured steps.
 * Automatically strips numbering/bullets and guarantees Step 1 is an acknowledgement step.
 */
export function parseChecklistStepsFromText(
  rawText: string,
  dutyName: string,
): DutyChecklistStepTemplate[] {
  const rawLines = rawText
    .split(/\r?\n/)
    .map((line) =>
      line
        .trim()
        .replace(/^(\d+[\.\)\-:]\s*|[•\-\*]\s*)/, '')
        .trim(),
    )
    .filter((line) => line.length > 0);

  const steps: DutyChecklistStepTemplate[] = [];
  const hasAckFirst =
    rawLines.length > 0 && /\b(acknowledge|confirm.*duty|accept.*duty)\b/i.test(rawLines[0]);

  if (!hasAckFirst) {
    steps.push({
      id: `step-1`,
      order: 1,
      label: `Acknowledge that you are on ${dutyName.trim() || 'this duty'} for this service`,
      helperText: 'Records your acknowledgement time and notifies your unit head.',
      kind: 'acknowledge',
      modeFilter: 'all',
      required: true,
    });
  }

  rawLines.forEach((line) => {
    const order = steps.length + 1;
    const lower = line.toLowerCase();
    let kind: DutyStepKind = 'confirm';
    if (order === 1 && /\backnowledge\b/.test(lower)) {
      kind = 'acknowledge';
    } else if (/\b(timestamp|timer)\b/.test(lower)) {
      kind = 'tool_timestamp';
    } else if (/\b(live feedback|feedback to.*console)\b/.test(lower)) {
      kind = 'tool_live_feedback';
    } else if (/\b(cellular network|test.*connection|internet)\b/.test(lower)) {
      kind = 'connection_test';
    } else if (/\b(packing list|pack.*gear)\b/.test(lower)) {
      kind = 'tool_packing';
    } else if (/\b(publish|published link)\b/.test(lower)) {
      kind = 'publish_link';
    } else if (/\b(reassessment|review)\b/.test(lower)) {
      kind = 'review_submit';
    } else if (/\b(send.*to|submit.*to)\b/.test(lower)) {
      kind = 'send_output';
    } else if (/\b(link|url)\b/.test(lower)) {
      kind = 'link_input';
    } else if (/\b(end-of-service notes|submit.*notes)\b/.test(lower)) {
      kind = 'note_submit';
    }

    steps.push({
      id: `step-${order}`,
      order,
      label: line.slice(0, 180),
      helperText: '',
      kind,
      modeFilter: 'all',
      required: true,
    });
  });

  return steps;
}

/**
 * Resolves the linked DutyType for any RosterEntry by explicit dutyTypeId first,
 * falling back to smart title/unit matching so legacy entries also get the right checklist.
 */
export function resolveDutyTypeForRosterEntry(
  entry: Pick<RosterEntry, 'dutyTypeId' | 'dutyRole' | 'unitId' | 'packingItems'>,
  dutyTypes: readonly DutyType[],
): DutyType | null {
  const pool = dutyTypes.length > 0 ? dutyTypes : DEFAULT_DUTY_TYPES;
  if (entry.dutyTypeId) {
    const exact = pool.find((dt) => dt.id === entry.dutyTypeId);
    if (exact) return exact;
  }

  const roleLower = (entry.dutyRole || '').trim().toLowerCase();
  if (/time\s*stamp/.test(roleLower)) {
    return pool.find((dt) => dt.id === DUTY_TYPE_ID_TIMESTAMPS || dt.slug === 'timestamps') ?? null;
  }
  if (/\b(qc|quality\s*control|listening|listener)\b/.test(roleLower)) {
    return pool.find((dt) => dt.id === DUTY_TYPE_ID_QC_LISTENING || dt.slug === 'qc-listening') ?? null;
  }
  if (/\b(audio\s*edit|editor|post[-\s]?production|mix\s*down)\b/.test(roleLower)) {
    return pool.find((dt) => dt.id === DUTY_TYPE_ID_AUDIO_EDITOR || dt.slug === 'audio-editor') ?? null;
  }
  if (/\bpack(ing|er)?\b/.test(roleLower)) {
    return pool.find((dt) => dt.id === DUTY_TYPE_ID_PACKING || dt.isPackingType) ?? null;
  }

  // Exact or substring match against custom duty types for the same unit
  const customMatch = pool.find(
    (dt) =>
      (dt.unitId === entry.unitId || dt.unitId === 'all') &&
      roleLower.length > 0 &&
      (dt.name.toLowerCase() === roleLower || roleLower.includes(dt.name.toLowerCase())),
  );
  if (customMatch) return customMatch;

  // Fallback by unit defaults when role is generic
  if (entry.unitId === 'quality-control') {
    return pool.find((dt) => dt.id === DUTY_TYPE_ID_QC_LISTENING) ?? null;
  }
  if (entry.packingItems && entry.packingItems.length > 0) {
    return pool.find((dt) => dt.id === DUTY_TYPE_ID_PACKING) ?? null;
  }
  return null;
}

/**
 * Looks up the Audio Editor assigned to a given date's service from the roster.
 * Returns a warning message when no Audio Editor is assigned yet.
 */
export function findAssignedEditorForService(params: {
  date: string;
  serviceName?: string;
  rosterEntries: readonly RosterEntry[];
  dutyTypes?: readonly DutyType[];
}): {
  editorEntry: RosterEntry | null;
  missingWarning: string | null;
} {
  const dutyTypes = params.dutyTypes ?? DEFAULT_DUTY_TYPES;
  const candidates = params.rosterEntries.filter((entry) => {
    if (entry.date !== params.date) return false;
    const dt = resolveDutyTypeForRosterEntry(entry, dutyTypes);
    const isEditor =
      dt?.id === DUTY_TYPE_ID_AUDIO_EDITOR ||
      dt?.slug === 'audio-editor' ||
      entry.dutyTypeId === DUTY_TYPE_ID_AUDIO_EDITOR ||
      /\b(audio\s*edit|editor)\b/i.test(entry.dutyRole);
    return isEditor && Boolean(entry.assignedUserId || entry.assignedUserName);
  });

  // Prefer matching serviceName if multiple services exist on the same date
  const exactService = params.serviceName
    ? candidates.find(
        (c) =>
          c.serviceName.trim().toLowerCase() === params.serviceName!.trim().toLowerCase(),
      )
    : null;
  const chosen = exactService ?? candidates[0] ?? null;

  if (!chosen) {
    const label = params.serviceName
      ? `${params.serviceName} (${formatFriendlyDateShort(params.date)})`
      : formatFriendlyDateShort(params.date);
    return {
      editorEntry: null,
      missingWarning: `No Audio Editor is assigned for ${label}. Alert the Audio Editing Unit Head so someone can receive these timestamps.`,
    };
  }

  return { editorEntry: chosen, missingWarning: null };
}

/**
 * Enforces the rule: "The editor cannot start editing until both the timestamps
 * and a recording link are present."
 */
export function canEditorStartEditing(pipeline: RecordingPipeline): {
  allowed: boolean;
  missing: ('timestamps' | 'recording_link')[];
  reason: string;
} {
  const hasTimestamps =
    Boolean(pipeline.timestampFormattedText?.trim()) ||
    Boolean(pipeline.timestampSessionId?.trim()) ||
    PIPELINE_STAGE_INDEX[pipeline.stage] >= PIPELINE_STAGE_INDEX.timestamps_sent;
  const hasRecordingLink = isValidExternalLink(pipeline.rawRecordingUrl);

  const missing: ('timestamps' | 'recording_link')[] = [];
  if (!hasTimestamps) missing.push('timestamps');
  if (!hasRecordingLink) missing.push('recording_link');

  if (missing.length === 0) {
    return { allowed: true, missing: [], reason: '' };
  }
  if (missing.length === 2) {
    return {
      allowed: false,
      missing,
      reason: 'Both timestamps and the raw recording link are required before editing can start.',
    };
  }
  if (missing[0] === 'timestamps') {
    return {
      allowed: false,
      missing,
      reason: 'Waiting for timestamps from the timestamp taker before editing can start.',
    };
  }
  return {
    allowed: false,
    missing,
    reason: 'Add the raw recording link (Drive or cloud storage) before editing can start.',
  };
}

export function isValidExternalLink(raw: string | undefined): boolean {
  const clean = (raw || '').trim();
  if (!clean) return false;
  return /^https?:\/\/[^\s]{4,}$/i.test(clean);
}

export function computeDutyChecklistSummary(
  run: DutyChecklistRun | null | undefined,
  dutyType: DutyType | null | undefined,
): {
  status: DutyChecklistStatus;
  completedCount: number;
  totalCount: number;
  percent: number;
  nextStep: DutyChecklistStepTemplate | null;
} {
  const steps = dutyType?.steps ?? [];
  const totalCount = steps.length;
  if (!run) {
    return {
      status: 'not_acknowledged',
      completedCount: 0,
      totalCount,
      percent: 0,
      nextStep: steps[0] ?? null,
    };
  }

  const completedCount = steps.filter((s) => {
    if (s.kind === 'acknowledge') return run.acknowledged || Boolean(run.stepStates[s.id]?.done);
    return Boolean(run.stepStates[s.id]?.done);
  }).length;

  const acknowledged =
    run.acknowledged ||
    steps.some((s) => s.kind === 'acknowledge' && Boolean(run.stepStates[s.id]?.done));

  let status: DutyChecklistStatus = 'not_acknowledged';
  if (totalCount > 0 && completedCount >= totalCount) {
    status = 'done';
  } else if (acknowledged || completedCount > 0) {
    status = 'in_progress';
  }

  const nextStep =
    steps.find((s) => {
      if (s.kind === 'acknowledge') return !acknowledged;
      return !run.stepStates[s.id]?.done;
    }) ?? null;

  const percent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  return { status, completedCount, totalCount, percent, nextStep };
}

export function computeNextDueIsoForStage(
  stage: RecordingPipelineStage,
  enteredAtIso: string,
  serviceDateIso: string,
  deadlines: PipelineStageDeadlines,
): string {
  const baseMs = Date.parse(enteredAtIso) || Date.now();
  const hourMs = 3600 * 1000;
  switch (stage) {
    case 'recorded':
      return new Date(baseMs + 2 * hourMs).toISOString();
    case 'timestamps_sent':
      return new Date(baseMs + Math.max(0.5, deadlines.editorReceiveHours) * hourMs).toISOString();
    case 'received_by_editor':
    case 'editing':
      return new Date(baseMs + Math.max(1, deadlines.draftSendHours) * hourMs).toISOString();
    case 'sent_for_reassessment':
      return new Date(baseMs + Math.max(1, deadlines.reassessmentHours) * hourMs).toISOString();
    case 'changes_requested':
    case 'approved':
    case 'final_edit': {
      const parts = serviceDateIso.split('-').map(Number);
      if (parts.length === 3 && parts.every(Number.isFinite)) {
        const [h, m] = (deadlines.publishTargetTime || '18:00').split(':').map(Number);
        const dt = new Date(
          Date.UTC(
            parts[0],
            parts[1] - 1,
            parts[2] + Math.max(1, deadlines.publishTargetDayOffset),
            Number.isFinite(h) ? h - 1 : 17, // Africa/Lagos UTC+1
            Number.isFinite(m) ? m : 0,
          ),
        );
        return dt.toISOString();
      }
      return new Date(baseMs + Math.max(1, deadlines.finalEditHours) * hourMs).toISOString();
    }
    case 'published':
      return enteredAtIso;
  }
}

export function computePipelineStageMetadata(
  pipeline: RecordingPipeline,
  nowMs: number = Date.now(),
): {
  stageLabel: string;
  ownerName: string;
  ownerRoleLabel: string;
  timeSpentLabel: string;
  dueLabel: string;
  isOverdue: boolean;
  nextStepLabel: string;
} {
  const meta =
    RECORDING_PIPELINE_STAGES.find((s) => s.id === pipeline.stage) ?? RECORDING_PIPELINE_STAGES[0];
  const enteredMs = Date.parse(pipeline.stageEnteredAtIso) || nowMs;
  const elapsedMin = Math.max(0, Math.floor((nowMs - enteredMs) / 60000));
  let timeSpentLabel = 'Just started';
  if (elapsedMin >= 1440) {
    const days = Math.floor(elapsedMin / 1440);
    const hrs = Math.floor((elapsedMin % 1440) / 60);
    timeSpentLabel = hrs > 0 ? `${days}d ${hrs}h` : `${days}d`;
  } else if (elapsedMin >= 60) {
    const hrs = Math.floor(elapsedMin / 60);
    const mins = elapsedMin % 60;
    timeSpentLabel = mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
  } else if (elapsedMin > 0) {
    timeSpentLabel = `${elapsedMin}m`;
  }

  let ownerName = pipeline.editorName || 'Unassigned Editor';
  if (pipeline.stage === 'recorded') {
    ownerName = pipeline.timestampTakerName || 'Timestamp Taker';
  } else if (pipeline.stage === 'sent_for_reassessment') {
    ownerName = pipeline.reviewerName || REVIEWER_ROLE_LABELS[pipeline.reviewerRole];
  } else if (pipeline.stage === 'published') {
    ownerName = pipeline.editorName || 'Audio Editing';
  }

  const dueMs = Date.parse(pipeline.dueAtIso) || 0;
  const isOverdue = pipeline.stage !== 'published' && dueMs > 0 && nowMs > dueMs;
  let dueLabel = 'Completed';
  if (pipeline.stage !== 'published' && dueMs > 0) {
    const dt = new Date(dueMs);
    const short = dt.toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
    dueLabel = isOverdue ? `Overdue · ${short}` : `Due ${short}`;
  }

  const nextStepMap: Record<RecordingPipelineStage, string> = {
    recorded: 'Send timestamps & raw recording link to editor',
    timestamps_sent: 'Editor confirms receipt of timestamps & recording link',
    received_by_editor: 'Verify raw recording link and start editing',
    editing: 'Finish edit and paste draft link for reassessment',
    sent_for_reassessment: 'Reviewer inspects draft and approves or requests changes',
    changes_requested: 'Apply reviewer timestamp notes and resubmit draft',
    approved: 'Complete final export and publish with link',
    final_edit: 'Publish final audio and confirm published link',
    published: 'Published and logged',
  };

  return {
    stageLabel: meta.label,
    ownerName,
    ownerRoleLabel: meta.ownerRoleLabel,
    timeSpentLabel,
    dueLabel,
    isOverdue,
    nextStepLabel: nextStepMap[pipeline.stage],
  };
}

// ---------------------------------------------------------------------------
// Section 9: Strict Permissions Helpers
// ---------------------------------------------------------------------------

export function canManageDutyTypes(
  profile: UserProfile | null | undefined,
  unitId?: UnitSlug | 'all',
): boolean {
  if (!profile) return false;
  if (isAdminOrHodRole(profile.role)) return true;
  if (profile.role === 'unit_head') {
    if (!unitId || unitId === 'all') return true;
    return profile.unitId === unitId;
  }
  return false;
}

export function canReviewPipeline(
  profile: UserProfile | null | undefined,
  pipeline: RecordingPipeline,
): boolean {
  if (!profile) return false;
  if (isAdminOrHodRole(profile.role)) return true;
  if (pipeline.reviewerUid && pipeline.reviewerUid === profile.uid) return true;
  switch (pipeline.reviewerRole) {
    case 'audio_editing_unit_head':
      return profile.role === 'unit_head' && profile.unitId === 'audio-editing';
    case 'quality_control':
      return profile.unitId === 'quality-control' && (profile.role === 'unit_head' || Boolean(profile.unitConfirmed));
    case 'hod':
      return profile.role === 'hod';
    case 'admin':
      return profile.role === 'admin';
    default:
      return false;
  }
}

export function canViewPipeline(
  profile: UserProfile | null | undefined,
  pipeline: RecordingPipeline,
): boolean {
  if (!profile) return false;
  if (isAdminOrHodRole(profile.role)) return true;
  if (profile.role === 'unit_head' && profile.unitId === pipeline.unitId) return true;
  if (pipeline.timestampTakerUid === profile.uid) return true;
  if (pipeline.editorUid === profile.uid) return true;
  if (canReviewPipeline(profile, pipeline)) return true;
  return false;
}

export function canViewLiveFeedbackFeed(profile: UserProfile | null | undefined): boolean {
  if (!profile) return false;
  if (isAdminOrHodRole(profile.role)) return true;
  if (profile.unitId === 'console' && (profile.unitConfirmed || profile.role === 'unit_head')) {
    return true;
  }
  if (profile.unitId === 'quality-control' && (profile.unitConfirmed || profile.role === 'unit_head')) {
    return true;
  }
  return false;
}

export function canRespondToLiveFeedback(profile: UserProfile | null | undefined): boolean {
  if (!profile) return false;
  if (isAdminOrHodRole(profile.role)) return true;
  if (profile.unitId === 'console' && (profile.unitConfirmed || profile.role === 'unit_head')) {
    return true;
  }
  return false;
}

export function canUpdateLiveFeedbackItem(
  profile: UserProfile | null | undefined,
  item: LiveFeedbackItem,
): boolean {
  if (!profile) return false;
  if (canRespondToLiveFeedback(profile)) return true;
  return item.senderUid === profile.uid;
}

export function getDutyUnitLabel(unitId: UnitSlug | 'all'): string {
  if (unitId === 'all') return 'All Units';
  return getUnitName(unitId);
}
