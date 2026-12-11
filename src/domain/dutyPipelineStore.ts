import {
  DEFAULT_DUTY_TYPES,
  DEFAULT_PIPELINE_DEADLINES,
  DUTY_TYPE_ID_AUDIO_EDITOR,
  DUTY_TYPE_ID_TIMESTAMPS,
  buildPipelineId,
  computeNextDueIsoForStage,
} from './dutyPipeline.ts';
import type {
  DutyChecklistRun,
  DutyType,
  LiveFeedbackItem,
  PipelineStageDeadlines,
  RecordingPipeline,
  RosterEntry,
  TimestampSession,
} from '../types/synergy.ts';

export const DUTY_PIPELINE_STORAGE_KEY = 'synergy_duty_pipeline_v1';

export interface DutyPipelineLocalStore {
  dutyTypes: DutyType[];
  checklistRuns: DutyChecklistRun[];
  timestampSessions: TimestampSession[];
  liveFeedback: LiveFeedbackItem[];
  pipelines: RecordingPipeline[];
  deadlines: PipelineStageDeadlines;
}

function defaultStore(): DutyPipelineLocalStore {
  return {
    dutyTypes: DEFAULT_DUTY_TYPES.map((d) => ({ ...d, steps: [...d.steps] })),
    checklistRuns: [],
    timestampSessions: [],
    liveFeedback: [],
    pipelines: [],
    deadlines: { ...DEFAULT_PIPELINE_DEADLINES },
  };
}

export function mergeSystemDutyTypes(stored: readonly DutyType[]): DutyType[] {
  const byId = new Map<string, DutyType>();
  for (const seed of DEFAULT_DUTY_TYPES) {
    byId.set(seed.id, { ...seed, steps: [...seed.steps] });
  }
  for (const item of stored) {
    if (item && item.id) {
      byId.set(item.id, item);
    }
  }
  return Array.from(byId.values());
}

export function readDutyPipelineLocalStore(): DutyPipelineLocalStore {
  if (typeof window === 'undefined') return defaultStore();
  try {
    const raw = window.localStorage.getItem(DUTY_PIPELINE_STORAGE_KEY);
    if (!raw) return defaultStore();
    const parsed = JSON.parse(raw) as Partial<DutyPipelineLocalStore>;
    return {
      dutyTypes: mergeSystemDutyTypes(Array.isArray(parsed.dutyTypes) ? parsed.dutyTypes : []),
      checklistRuns: Array.isArray(parsed.checklistRuns) ? parsed.checklistRuns : [],
      timestampSessions: Array.isArray(parsed.timestampSessions) ? parsed.timestampSessions : [],
      liveFeedback: Array.isArray(parsed.liveFeedback) ? parsed.liveFeedback : [],
      pipelines: Array.isArray(parsed.pipelines) ? parsed.pipelines : [],
      deadlines:
        parsed.deadlines && typeof parsed.deadlines === 'object'
          ? { ...DEFAULT_PIPELINE_DEADLINES, ...parsed.deadlines }
          : { ...DEFAULT_PIPELINE_DEADLINES },
    };
  } catch {
    return defaultStore();
  }
}

export function writeDutyPipelineLocalStore(patch: Partial<DutyPipelineLocalStore>): void {
  if (typeof window === 'undefined') return;
  try {
    const current = readDutyPipelineLocalStore();
    const next: DutyPipelineLocalStore = {
      dutyTypes: patch.dutyTypes ? mergeSystemDutyTypes(patch.dutyTypes) : current.dutyTypes,
      checklistRuns: patch.checklistRuns ?? current.checklistRuns,
      timestampSessions: patch.timestampSessions ?? current.timestampSessions,
      liveFeedback: patch.liveFeedback ?? current.liveFeedback,
      pipelines: patch.pipelines ?? current.pipelines,
      deadlines: patch.deadlines ?? current.deadlines,
    };
    window.localStorage.setItem(DUTY_PIPELINE_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Non-fatal storage quota fallback
  }
}

/**
 * Generates baseline preview recording pipelines & live feedback so preview roles
 * (Audio Editing, QC Listening, Console, Unit Head, HOD/Admin) can exercise all workflows immediately.
 */
export function buildPreviewDutyPipelineSeeds(params: {
  rosterEntries: readonly RosterEntry[];
  nowIso: string;
}): {
  pipelines: RecordingPipeline[];
  liveFeedback: LiveFeedbackItem[];
} {
  const tsEntry = params.rosterEntries.find(
    (r) => r.dutyTypeId === DUTY_TYPE_ID_TIMESTAMPS || /time\s*stamp/i.test(r.dutyRole),
  );
  const edEntry = params.rosterEntries.find(
    (r) =>
      (r.dutyTypeId === DUTY_TYPE_ID_AUDIO_EDITOR || /audio\s*edit|editor/i.test(r.dutyRole)) &&
      (!tsEntry || r.date === tsEntry.date),
  );

  const pipelines: RecordingPipeline[] = [];
  if (tsEntry || edEntry) {
    const ref = tsEntry ?? edEntry!;
    const pipeId = buildPipelineId(ref.date, ref.serviceName);
    pipelines.push({
      id: pipeId,
      serviceName: ref.serviceName,
      date: ref.date,
      unitId: 'audio-editing',
      stage: 'recorded',
      timestampTakerUid: tsEntry?.assignedUserId ?? '',
      timestampTakerName: tsEntry?.assignedUserName ?? '',
      editorUid: edEntry?.assignedUserId ?? '',
      editorName: edEntry?.assignedUserName ?? '',
      reviewerRole: 'audio_editing_unit_head',
      reviewerUid: '',
      reviewerName: 'Audio Editing Unit Head',
      rawRecordingUrl: '',
      draftUrl: '',
      publishedUrl: '',
      timestampSessionId: tsEntry ? `ts_${tsEntry.id}` : '',
      timestampFormattedText: '',
      reviewRounds: [],
      deadlines: { ...DEFAULT_PIPELINE_DEADLINES },
      stageEnteredAtIso: params.nowIso,
      dueAtIso: computeNextDueIsoForStage(
        'recorded',
        params.nowIso,
        ref.date,
        DEFAULT_PIPELINE_DEADLINES,
      ),
      history: [
        {
          id: `log-init-${pipeId}`,
          fromStage: 'created',
          toStage: 'recorded',
          actorUid: 'system',
          actorName: 'Synergy Hub',
          note: `Pipeline opened for ${ref.serviceName}.`,
          atIso: params.nowIso,
        },
      ],
      createdAt: params.nowIso,
      updatedAt: params.nowIso,
    });
  }

  return {
    pipelines,
    liveFeedback: [],
  };
}
