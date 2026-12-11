import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Disc3,
  Headphones,
  Package,
  Timer,
  Wifi,
} from 'lucide-react';
import { Button, Card, ProgressBar } from '../ui';
import { useAuth } from '../../context/AuthContext';
import {
  DUTY_TYPE_ID_AUDIO_EDITOR,
  DUTY_TYPE_ID_PACKING,
  DUTY_TYPE_ID_QC_LISTENING,
  DUTY_TYPE_ID_TIMESTAMPS,
  buildPipelineId,
  computeDutyChecklistSummary,
  computePipelineStageMetadata,
  findAssignedEditorForService,
  formatFriendlyDateShort,
  resolveDutyTypeForRosterEntry,
} from '../../domain/dutyPipeline';
import type { DutyActiveMode, RosterEntry } from '../../types/synergy';
import { TimestampToolModal } from './TimestampToolModal';
import { LiveFeedbackToolModal } from './LiveFeedbackToolModal';

interface MemberDutyChecklistCardProps {
  entry: RosterEntry;
  timeLeftLabel?: string;
  onOpenPacking?: () => void;
  onOpenPipeline?: () => void;
}

export const MemberDutyChecklistCard: React.FC<MemberDutyChecklistCardProps> = ({
  entry,
  timeLeftLabel,
  onOpenPacking,
  onOpenPipeline,
}) => {
  const {
    profile,
    rosterEntries,
    dutyTypes,
    dutyChecklistRuns,
    recordingPipelines,
    acknowledgeDutyChecklist,
    toggleDutyChecklistStep,
  } = useAuth();

  const [timestampToolOpen, setTimestampToolOpen] = useState(false);
  const [liveFeedbackOpen, setLiveFeedbackOpen] = useState(false);
  const [selectedMode, setSelectedMode] = useState<DutyActiveMode>(
    entry.dutyMode ?? 'online',
  );
  const [endOfServiceNote, setEndOfServiceNote] = useState('');
  const [connCheckLabel, setConnCheckLabel] = useState<string | null>(null);
  const [busyStepId, setBusyStepId] = useState<string | null>(null);

  const dutyType = useMemo(
    () => resolveDutyTypeForRosterEntry(entry, dutyTypes),
    [entry, dutyTypes],
  );

  const checklistRun = useMemo(
    () => dutyChecklistRuns.find((r) => r.rosterEntryId === entry.id) ?? null,
    [dutyChecklistRuns, entry.id],
  );

  const summary = useMemo(
    () => computeDutyChecklistSummary(checklistRun, dutyType),
    [checklistRun, dutyType],
  );

  const isTimestampsDuty =
    dutyType?.id === DUTY_TYPE_ID_TIMESTAMPS || dutyType?.slug === 'timestamps';
  const isQcListeningDuty =
    dutyType?.id === DUTY_TYPE_ID_QC_LISTENING || dutyType?.slug === 'qc-listening';
  const isAudioEditorDuty =
    dutyType?.id === DUTY_TYPE_ID_AUDIO_EDITOR || dutyType?.slug === 'audio-editor';
  const isPackingDuty =
    Boolean(dutyType?.isPackingType) || dutyType?.id === DUTY_TYPE_ID_PACKING;

  const editorLookup = useMemo(() => {
    if (!isTimestampsDuty) return null;
    return findAssignedEditorForService({
      date: entry.date,
      serviceName: entry.serviceName,
      rosterEntries,
      dutyTypes,
    });
  }, [isTimestampsDuty, entry.date, entry.serviceName, rosterEntries, dutyTypes]);

  const linkedPipeline = useMemo(() => {
    if (!isAudioEditorDuty && !isTimestampsDuty) return null;
    const expectedId = buildPipelineId(entry.date, entry.serviceName);
    return (
      recordingPipelines.find((p) => p.id === expectedId) ??
      recordingPipelines.find(
        (p) => p.date === entry.date && (p.editorUid === profile?.uid || p.timestampTakerUid === profile?.uid),
      ) ??
      null
    );
  }, [isAudioEditorDuty, isTimestampsDuty, entry.date, entry.serviceName, recordingPipelines, profile?.uid]);

  const pipelineMeta = useMemo(
    () => (linkedPipeline ? computePipelineStageMetadata(linkedPipeline) : null),
    [linkedPipeline],
  );

  if (!dutyType) return null;

  const activeMode: DutyActiveMode =
    checklistRun?.mode ??
    entry.dutyMode ??
    (dutyType.mode === 'either' ? selectedMode : dutyType.mode);

  const handleAcknowledge = async () => {
    setBusyStepId('ack');
    try {
      await acknowledgeDutyChecklist(entry, activeMode);
    } finally {
      setBusyStepId(null);
    }
  };

  const handleToggleStep = async (stepId: string, currentlyDone: boolean) => {
    setBusyStepId(stepId);
    try {
      await toggleDutyChecklistStep(entry, stepId, !currentlyDone, {
        mode: activeMode,
      });
    } finally {
      setBusyStepId(null);
    }
  };

  const handleConnectionProbe = async (stepId: string) => {
    setBusyStepId(stepId);
    const start = performance.now();
    try {
      const res = await fetch('/api/health', { cache: 'no-store' });
      const ms = Math.round(performance.now() - start);
      const label = res.ok ? `Connection OK (${ms}ms)` : 'Network reachable';
      setConnCheckLabel(label);
      await toggleDutyChecklistStep(entry, stepId, true, {
        note: label,
        mode: activeMode,
      });
    } catch {
      setConnCheckLabel('Offline — updates will queue locally');
      await toggleDutyChecklistStep(entry, stepId, true, {
        note: 'Offline check logged',
        mode: activeMode,
      });
    } finally {
      setBusyStepId(null);
    }
  };

  const handleSubmitNoteStep = async (stepId: string) => {
    setBusyStepId(stepId);
    try {
      await toggleDutyChecklistStep(entry, stepId, true, {
        note: endOfServiceNote.trim() || 'End-of-service notes submitted',
        mode: activeMode,
      });
      setEndOfServiceNote('');
    } finally {
      setBusyStepId(null);
    }
  };

  const acknowledged = summary.status !== 'not_acknowledged';

  return (
    <>
      <Card
        className="p-5 space-y-4"
        data-testid={`member-duty-checklist-${entry.id}`}
      >
        {/* Top Row */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-semibold uppercase tracking-wide text-[#8A6100]">
                My Duty Checklist
              </span>
              <span className="text-xs text-[#5C5C5C]">
                · {dutyType.timingHint} · {activeMode === 'online' ? 'Online' : 'Onsite'}
              </span>
            </div>
            <h3 className="text-lg font-semibold text-[#0A0A0A]">
              {dutyType.name} — {entry.serviceName}
            </h3>
            <p className="text-xs text-[#5C5C5C]">
              {formatFriendlyDateShort(entry.date)}
              {timeLeftLabel ? ` · ${timeLeftLabel}` : ''}
              {` · ${summary.completedCount}/${summary.totalCount} steps done`}
            </p>
          </div>

          {/* Primary Quick-Launch Tool Button */}
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {isTimestampsDuty && (
              <Button
                size="sm"
                data-testid={`open-timestamp-tool-${entry.id}`}
                onClick={() => setTimestampToolOpen(true)}
              >
                <Timer className="w-4 h-4" />
                Open Timestamp Tool
              </Button>
            )}
            {isQcListeningDuty && (
              <Button
                size="sm"
                data-testid={`open-live-feedback-tool-${entry.id}`}
                onClick={() => setLiveFeedbackOpen(true)}
              >
                <Headphones className="w-4 h-4" />
                Open Live Feedback
              </Button>
            )}
            {isPackingDuty && onOpenPacking && (
              <Button size="sm" onClick={onOpenPacking}>
                <Package className="w-4 h-4" />
                Open Packing List
              </Button>
            )}
            {(isAudioEditorDuty || isTimestampsDuty) && onOpenPipeline && (
              <Button
                size="sm"
                variant="outlined"
                data-testid={`open-pipeline-btn-${entry.id}`}
                onClick={onOpenPipeline}
              >
                <Disc3 className="w-4 h-4" />
                Pipeline
              </Button>
            )}
          </div>
        </div>

        {/* Mode toggle when duty supports Online or Onsite */}
        {dutyType.mode === 'either' && !acknowledged && (
          <div className="flex items-center gap-2 text-xs">
            <span className="text-[#5C5C5C] font-medium">Mode:</span>
            {(['online', 'onsite'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setSelectedMode(m)}
                className={`min-h-[34px] px-3 rounded-lg font-semibold capitalize ${
                  activeMode === m
                    ? 'bg-[#0A0A0A] text-white'
                    : 'bg-[#F3F3EE] text-[#5C5C5C]'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        )}

        {/* Progress Bar */}
        <div className="space-y-1.5">
          <ProgressBar value={summary.percent} ariaLabel={`${dutyType?.name ?? entry.dutyRole} checklist progress`} />
          <div className="flex items-center justify-between text-xs text-[#5C5C5C]">
            <span>
              {summary.status === 'done'
                ? 'All steps completed'
                : summary.nextStep
                  ? `Next: ${summary.nextStep.label}`
                  : 'Ready'}
            </span>
            <span className="font-mono tabular-nums font-semibold text-[#0A0A0A]">
              {summary.percent}%
            </span>
          </div>
        </div>

        {/* Missing Editor pre-service alert for Timestamps takers */}
        {editorLookup?.missingWarning && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-red-900">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <span>{editorLookup.missingWarning}</span>
          </div>
        )}

        {/* Audio Editor "My Edit" Current Stage & Next Step Card */}
        {isAudioEditorDuty && linkedPipeline && pipelineMeta && (
          <div
            data-testid={`editor-my-edit-summary-${entry.id}`}
            className="rounded-2xl bg-[#0A0A0A] text-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="space-y-1 min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#FFC20E]">
                My Edit · {pipelineMeta.stageLabel}
              </p>
              <p className="text-sm font-medium text-white">
                {pipelineMeta.nextStepLabel}
              </p>
              <p className="text-xs text-white/65 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                {pipelineMeta.dueLabel} · {pipelineMeta.timeSpentLabel} in stage
              </p>
            </div>
            {onOpenPipeline && (
              <button
                type="button"
                onClick={onOpenPipeline}
                className="min-h-[42px] px-4 rounded-xl bg-[#FFC20E] text-[#0A0A0A] text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-[#f0b400] whitespace-nowrap shrink-0"
              >
                Open My Edit
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Explicit Step 1 Acknowledge Banner when not yet acknowledged */}
        {!acknowledged && (
          <div className="rounded-2xl bg-[#FFF4CC] border border-[#FFC20E]/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-[#0A0A0A]">
                Step 1: Confirm your duty
              </p>
              <p className="text-xs text-[#594100]">
                {dutyType.steps[0]?.label || 'Acknowledge that you are covering this service.'}
              </p>
            </div>
            <Button
              data-testid={`acknowledge-duty-btn-${entry.id}`}
              disabled={busyStepId === 'ack'}
              onClick={() => void handleAcknowledge()}
              className="min-h-[44px] whitespace-nowrap shrink-0"
            >
              <CheckCircle2 className="w-4 h-4" />
              I acknowledge
            </Button>
          </div>
        )}

        {/* Checklist Steps */}
        <ol className="divide-y divide-black/10">
          {dutyType.steps.map((step) => {
            const state = checklistRun?.stepStates?.[step.id];
            const isAckStep = step.kind === 'acknowledge';
            const done = isAckStep ? acknowledged || Boolean(state?.done) : Boolean(state?.done);

            return (
              <li key={step.id} className="py-3 first:pt-1 last:pb-0 flex items-start gap-3">
                <button
                  type="button"
                  data-testid={`duty-step-toggle-${step.id}`}
                  disabled={busyStepId === step.id || (isAckStep && done)}
                  onClick={() => {
                    if (isAckStep && !done) {
                      void handleAcknowledge();
                    } else if (!isAckStep) {
                      void handleToggleStep(step.id, done);
                    }
                  }}
                  aria-label={done ? `Completed: ${step.label}` : `Mark done: ${step.label}`}
                  className={`mt-0.5 w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 transition ${
                    done
                      ? 'bg-[#0A0A0A] border-[#0A0A0A] text-white'
                      : 'border-black/25 bg-white hover:border-[#0A0A0A]'
                  }`}
                >
                  {done && <Check className="w-3.5 h-3.5" />}
                </button>

                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <p
                      className={`text-sm leading-snug ${
                        done ? 'line-through text-[#767676]' : 'text-[#0A0A0A] font-medium'
                      }`}
                    >
                      <span className="font-mono tabular-nums text-xs text-[#767676] mr-1.5">
                        {step.order}.
                      </span>
                      {step.label}
                    </p>

                    {/* Contextual inline step action */}
                    {step.kind === 'connection_test' && (
                      <button
                        type="button"
                        data-testid={`step-conn-test-${step.id}`}
                        disabled={busyStepId === step.id}
                        onClick={() => void handleConnectionProbe(step.id)}
                        className="min-h-[36px] px-3 rounded-lg border border-black/15 bg-white text-xs font-semibold text-[#0A0A0A] hover:bg-black/5 flex items-center gap-1.5 whitespace-nowrap shrink-0 self-start"
                      >
                        <Wifi className="w-3.5 h-3.5" />
                        Test my connection
                      </button>
                    )}

                    {step.kind === 'tool_timestamp' && (
                      <button
                        type="button"
                        onClick={() => setTimestampToolOpen(true)}
                        className="min-h-[36px] px-3 rounded-lg bg-[#FFF4CC] text-xs font-semibold text-[#0A0A0A] hover:bg-[#FFC20E]/40 whitespace-nowrap shrink-0 self-start"
                      >
                        Open Timestamp Tool
                      </button>
                    )}

                    {step.kind === 'send_output' && isTimestampsDuty && (
                      <button
                        type="button"
                        onClick={() => setTimestampToolOpen(true)}
                        className="min-h-[36px] px-3 rounded-lg bg-[#0A0A0A] text-white text-xs font-semibold hover:bg-black/85 whitespace-nowrap shrink-0 self-start"
                      >
                        Save & Send
                      </button>
                    )}

                    {step.kind === 'tool_live_feedback' && (
                      <button
                        type="button"
                        onClick={() => setLiveFeedbackOpen(true)}
                        className="min-h-[36px] px-3 rounded-lg bg-[#FFF4CC] text-xs font-semibold text-[#0A0A0A] hover:bg-[#FFC20E]/40 whitespace-nowrap shrink-0 self-start"
                      >
                        Send Live Feedback
                      </button>
                    )}

                    {step.kind === 'tool_packing' && onOpenPacking && (
                      <button
                        type="button"
                        onClick={onOpenPacking}
                        className="min-h-[36px] px-3 rounded-lg bg-[#FFF4CC] text-xs font-semibold text-[#0A0A0A] hover:bg-[#FFC20E]/40 whitespace-nowrap shrink-0 self-start"
                      >
                        Open Packing List
                      </button>
                    )}

                    {(step.kind === 'link_input' ||
                      step.kind === 'review_submit' ||
                      step.kind === 'publish_link') &&
                      onOpenPipeline && (
                        <button
                          type="button"
                          onClick={onOpenPipeline}
                          className="min-h-[36px] px-3 rounded-lg border border-black/15 bg-white text-xs font-semibold text-[#0A0A0A] hover:bg-black/5 whitespace-nowrap shrink-0 self-start"
                        >
                          Open Pipeline
                        </button>
                      )}
                  </div>

                  {step.helperText && !done && (
                    <p className="text-xs text-[#5C5C5C]">{step.helperText}</p>
                  )}

                  {step.kind === 'connection_test' && connCheckLabel && (
                    <p className="text-xs text-emerald-700 font-medium">{connCheckLabel}</p>
                  )}

                  {step.kind === 'note_submit' && !done && (
                    <div className="flex flex-col sm:flex-row gap-2 pt-1">
                      <input
                        type="text"
                        value={endOfServiceNote}
                        onChange={(e) => setEndOfServiceNote(e.target.value)}
                        placeholder="End-of-service summary notes (feeds post-service report)"
                        className="flex-1 min-h-[40px] rounded-xl border border-black/15 bg-[#FAFAF7] px-3 text-xs"
                      />
                      <Button
                        size="sm"
                        onClick={() => void handleSubmitNoteStep(step.id)}
                        disabled={busyStepId === step.id}
                      >
                        Submit notes
                      </Button>
                    </div>
                  )}

                  {done && state?.doneAtIso && (
                    <p className="text-[11px] text-[#767676]">
                      Done by {state.doneByName || checklistRun?.acknowledgedByName} ·{' '}
                      {new Date(state.doneAtIso).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                      {state.note ? ` · ${state.note}` : ''}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </Card>

      {isTimestampsDuty && (
        <TimestampToolModal
          open={timestampToolOpen}
          entry={entry}
          onClose={() => setTimestampToolOpen(false)}
        />
      )}

      {isQcListeningDuty && (
        <LiveFeedbackToolModal
          open={liveFeedbackOpen}
          entry={entry}
          initialMode={activeMode}
          onClose={() => setLiveFeedbackOpen(false)}
        />
      )}
    </>
  );
};
