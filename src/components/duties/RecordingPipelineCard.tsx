import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Download,
  ExternalLink,
  History,
  Link2,
  MessageSquarePlus,
  Play,
  Send,
  Settings2,
  Trash2,
} from 'lucide-react';
import { Button, Card } from '../ui';
import { useAuth } from '../../context/AuthContext';
import {
  PIPELINE_STAGE_INDEX,
  REVIEWER_ROLE_LABELS,
  canEditorStartEditing,
  canManageDutyTypes,
  canReviewPipeline,
  computePipelineStageMetadata,
  formatFriendlyDateShort,
  isValidExternalLink,
} from '../../domain/dutyPipeline';
import type {
  PipelineReviewNote,
  PipelineReviewerRole,
  PipelineStageDeadlines,
  RecordingPipeline,
  RecordingPipelineStage,
} from '../../types/synergy';

interface RecordingPipelineCardProps {
  pipeline: RecordingPipeline;
  compact?: boolean;
  onOpenFullBoard?: () => void;
}

const STEPPER_NODES: {
  key: string;
  label: string;
  shortLabel: string;
  index: number;
  matches: RecordingPipelineStage[];
}[] = [
  { key: 'recorded', label: 'Recorded', shortLabel: 'Recorded', index: 0, matches: ['recorded'] },
  { key: 'timestamps_sent', label: 'Timestamps sent', shortLabel: 'Timestamps', index: 1, matches: ['timestamps_sent'] },
  { key: 'received_by_editor', label: 'Received by editor', shortLabel: 'Received', index: 2, matches: ['received_by_editor'] },
  { key: 'editing', label: 'Editing', shortLabel: 'Editing', index: 3, matches: ['editing'] },
  { key: 'sent_for_reassessment', label: 'Reassessment', shortLabel: 'Review', index: 4, matches: ['sent_for_reassessment'] },
  {
    key: 'review_outcome',
    label: 'Approved / Changes',
    shortLabel: 'Decision',
    index: 5,
    matches: ['changes_requested', 'approved'],
  },
  { key: 'final_edit', label: 'Final edit', shortLabel: 'Final edit', index: 6, matches: ['final_edit'] },
  { key: 'published', label: 'Published', shortLabel: 'Published', index: 7, matches: ['published'] },
];

export const RecordingPipelineCard: React.FC<RecordingPipelineCardProps> = ({
  pipeline,
  compact = false,
  onOpenFullBoard,
}) => {
  const {
    profile,
    markTimestampsReceivedByEditor,
    updatePipelineRecordingLink,
    startPipelineEditing,
    submitPipelineDraftForReview,
    submitPipelineReviewDecision,
    startPipelineFinalEdit,
    publishPipelineMessage,
    updatePipelineDeadlines,
  } = useAuth();

  const [rawLinkInput, setRawLinkInput] = useState(pipeline.rawRecordingUrl || '');
  const [draftLinkInput, setDraftLinkInput] = useState(pipeline.draftUrl || '');
  const [publishedLinkInput, setPublishedLinkInput] = useState(pipeline.publishedUrl || '');

  // Reviewer timestamped notes composer
  const [reviewTimecode, setReviewTimecode] = useState('');
  const [reviewNoteText, setReviewNoteText] = useState('');
  const [draftNotes, setDraftNotes] = useState<PipelineReviewNote[]>([]);

  // Per-service deadline & reviewer role adjuster
  const [showSettings, setShowSettings] = useState(false);
  const [deadlinesForm, setDeadlinesForm] = useState<PipelineStageDeadlines>(pipeline.deadlines);
  const [reviewerRoleForm, setReviewerRoleForm] = useState<PipelineReviewerRole>(
    pipeline.reviewerRole,
  );

  const [showHistory, setShowHistory] = useState(false);
  const [copiedTs, setCopiedTs] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const meta = useMemo(() => computePipelineStageMetadata(pipeline), [pipeline]);
  const editGate = useMemo(() => canEditorStartEditing(pipeline), [pipeline]);
  const currentIdx = PIPELINE_STAGE_INDEX[pipeline.stage];

  const isReviewer = canReviewPipeline(profile, pipeline);
  const isLeader = canManageDutyTypes(profile, pipeline.unitId);
  const isAssignedEditor =
    Boolean(profile?.uid) &&
    (pipeline.editorUid === profile?.uid || isLeader);
  const isTimestampTaker =
    Boolean(profile?.uid) && pipeline.timestampTakerUid === profile?.uid;
  const canEditRawLink = isAssignedEditor || isTimestampTaker || isLeader;

  const notify = (tone: 'success' | 'error', text: string) => {
    setFeedbackBanner({ tone, text });
    window.setTimeout(() => setFeedbackBanner(null), 4000);
  };

  const handleCopyTimestamps = async () => {
    if (!pipeline.timestampFormattedText) return;
    try {
      await navigator.clipboard.writeText(pipeline.timestampFormattedText);
      setCopiedTs(true);
      window.setTimeout(() => setCopiedTs(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleDownloadTimestamps = () => {
    if (!pipeline.timestampFormattedText) return;
    const blob = new Blob([pipeline.timestampFormattedText], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `timestamps-${pipeline.date}-${pipeline.serviceName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleSaveRawLink = async () => {
    if (!isValidExternalLink(rawLinkInput)) {
      notify('error', 'Paste a valid https:// link to the raw recording.');
      return;
    }
    setBusyAction('raw_link');
    try {
      await updatePipelineRecordingLink(pipeline.id, 'rawRecordingUrl', rawLinkInput.trim());
      notify('success', 'Raw recording link saved.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleMarkReceived = async () => {
    setBusyAction('received');
    try {
      await markTimestampsReceivedByEditor(pipeline.id, pipeline.timestampSessionId || undefined);
      notify('success', 'Marked timestamps received by editor.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleStartEditing = async () => {
    setBusyAction('start_edit');
    try {
      const res = await startPipelineEditing(pipeline.id);
      if (!res.ok) {
        notify('error', res.error || 'Cannot start editing yet.');
      } else {
        notify('success', 'Pipeline moved to Editing.');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleSubmitDraft = async () => {
    const clean = draftLinkInput.trim();
    if (!isValidExternalLink(clean)) {
      notify('error', 'Paste a valid https:// link to the edited draft.');
      return;
    }
    setBusyAction('submit_draft');
    try {
      const res = await submitPipelineDraftForReview(pipeline.id, clean);
      if (!res.ok) {
        notify('error', res.error || 'Could not submit draft.');
      } else {
        notify('success', 'Draft sent for reassessment.');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleAddReviewNote = () => {
    if (!reviewNoteText.trim()) return;
    const note: PipelineReviewNote = {
      id: `rn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timecode: reviewTimecode.trim() || '00:00:00',
      note: reviewNoteText.trim(),
      authorUid: profile?.uid ?? 'reviewer',
      authorName: profile?.displayName ?? 'Reviewer',
      createdAtIso: new Date().toISOString(),
    };
    setDraftNotes((prev) => [...prev, note]);
    setReviewTimecode('');
    setReviewNoteText('');
  };

  const handleSubmitReviewDecision = async (decision: 'approved' | 'changes_requested') => {
    // Include any unsaved text currently typed in the note box automatically
    const allNotes = [...draftNotes];
    if (reviewNoteText.trim()) {
      allNotes.push({
        id: `rn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timecode: reviewTimecode.trim() || '00:00:00',
        note: reviewNoteText.trim(),
        authorUid: profile?.uid ?? 'reviewer',
        authorName: profile?.fullName ?? 'Reviewer',
        createdAtIso: new Date().toISOString(),
      });
    }
    setBusyAction(`review_${decision}`);
    try {
      const res = await submitPipelineReviewDecision({
        pipelineId: pipeline.id,
        decision,
        notes: allNotes,
      });
      if (!res.ok) {
        notify('error', res.error || 'Could not save review decision.');
      } else {
        setDraftNotes([]);
        setReviewTimecode('');
        setReviewNoteText('');
        notify(
          'success',
          decision === 'approved'
            ? 'Edit approved! Audio Editor has been notified to publish.'
            : 'Changes requested — Audio Editor notified with your timestamped notes.',
        );
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleStartFinalEdit = async () => {
    setBusyAction('final_edit');
    try {
      await startPipelineFinalEdit(pipeline.id);
      notify('success', 'Moved to Final edit.');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePublish = async () => {
    const clean = publishedLinkInput.trim();
    if (!isValidExternalLink(clean)) {
      notify('error', 'Paste a valid https:// published link to complete the pipeline.');
      return;
    }
    setBusyAction('publish');
    try {
      const res = await publishPipelineMessage(pipeline.id, clean);
      if (!res.ok) {
        notify('error', res.error || 'Could not publish message.');
      } else {
        notify('success', 'Message published and logged!');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveDeadlines = async () => {
    setBusyAction('save_deadlines');
    try {
      await updatePipelineDeadlines(pipeline.id, deadlinesForm, reviewerRoleForm);
      setShowSettings(false);
      notify('success', 'Service deadlines and reviewer role updated.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <Card
      className="p-5 space-y-5"
      data-testid={`pipeline-card-${pipeline.id}`}
    >
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-base font-semibold text-[#0A0A0A]">
              {pipeline.serviceName}
            </h3>
            <span className="text-xs text-[#5C5C5C]">
              · {formatFriendlyDateShort(pipeline.date)}
            </span>
          </div>
          <p className="text-xs text-[#5C5C5C] flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span>
              Stage: <strong className="text-[#0A0A0A]">{meta.stageLabel}</strong>
            </span>
            <span>·</span>
            <span>
              Owner: <strong className="text-[#0A0A0A]">{meta.ownerName}</strong>
            </span>
            <span>·</span>
            <span className="font-mono tabular-nums">{meta.timeSpentLabel} in stage</span>
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <span
            className={`text-xs font-semibold flex items-center gap-1 ${
              meta.isOverdue
                ? 'text-red-700'
                : pipeline.stage === 'published'
                  ? 'text-emerald-700'
                  : 'text-[#5C5C5C]'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            {meta.dueLabel}
          </span>
          {!compact && isLeader && (
            <button
              type="button"
              onClick={() => setShowSettings((prev) => !prev)}
              className="min-h-[36px] px-2.5 rounded-lg border border-black/15 text-xs font-medium text-[#0A0A0A] hover:bg-black/5 flex items-center gap-1"
            >
              <Settings2 className="w-3.5 h-3.5" />
              Deadlines
            </button>
          )}
          {compact && onOpenFullBoard && (
            <Button size="sm" variant="outlined" onClick={onOpenFullBoard}>
              Open pipeline
            </Button>
          )}
        </div>
      </div>

      {/* Horizontal Stepper on Desktop (md+) */}
      <div
        className="hidden md:grid grid-cols-8 gap-1.5"
        data-testid="pipeline-stepper-desktop"
      >
        {STEPPER_NODES.map((node) => {
          const isCurrent = node.matches.includes(pipeline.stage);
          const isDone =
            pipeline.stage === 'published'
              ? true
              : currentIdx > node.index && !isCurrent;
          const isChangesRequested =
            isCurrent && pipeline.stage === 'changes_requested';

          const displayLabel =
            node.key === 'review_outcome'
              ? pipeline.stage === 'changes_requested'
                ? 'Changes'
                : pipeline.stage === 'approved' || currentIdx > 5
                  ? 'Approved'
                  : 'Decision'
              : node.shortLabel;

          return (
            <div key={node.key} className="flex flex-col items-start gap-1.5 min-w-0">
              <div className="w-full flex items-center gap-1">
                <div
                  className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${
                    isChangesRequested
                      ? 'bg-amber-500 text-white'
                      : isCurrent
                        ? 'bg-[#FFC20E] text-[#0A0A0A]'
                        : isDone
                          ? 'bg-[#0A0A0A] text-white'
                          : 'bg-[#ECECE6] text-[#5C5C5C]'
                  }`}
                >
                  {isDone ? <Check className="w-3.5 h-3.5" /> : node.index + 1}
                </div>
                {node.index < STEPPER_NODES.length - 1 && (
                  <div
                    className={`h-0.5 flex-1 rounded-full ${
                      isDone ? 'bg-[#0A0A0A]' : 'bg-black/10'
                    }`}
                  />
                )}
              </div>
              <span
                className={`text-[11px] leading-tight truncate w-full ${
                  isCurrent
                    ? 'font-semibold text-[#0A0A0A]'
                    : isDone
                      ? 'text-[#222222]'
                      : 'text-[#767676]'
                }`}
              >
                {displayLabel}
              </span>
            </div>
          );
        })}
      </div>

      {/* Vertical Timeline on Mobile (<md) */}
      <ol className="md:hidden space-y-2" data-testid="pipeline-timeline-mobile">
        {STEPPER_NODES.map((node) => {
          const isCurrent = node.matches.includes(pipeline.stage);
          const isDone =
            pipeline.stage === 'published'
              ? true
              : currentIdx > node.index && !isCurrent;
          const isChangesRequested =
            isCurrent && pipeline.stage === 'changes_requested';
          const displayLabel =
            node.key === 'review_outcome'
              ? pipeline.stage === 'changes_requested'
                ? 'Changes requested'
                : pipeline.stage === 'approved' || currentIdx > 5
                  ? 'Approved'
                  : 'Review decision'
              : node.label;

          return (
            <li key={node.key} className="flex items-center gap-3">
              <div
                className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${
                  isChangesRequested
                    ? 'bg-amber-500 text-white'
                    : isCurrent
                      ? 'bg-[#FFC20E] text-[#0A0A0A]'
                      : isDone
                        ? 'bg-[#0A0A0A] text-white'
                        : 'bg-[#ECECE6] text-[#5C5C5C]'
                }`}
              >
                {isDone ? <Check className="w-3.5 h-3.5" /> : node.index + 1}
              </div>
              <div className="flex-1 flex items-center justify-between gap-2 min-w-0">
                <span
                  className={`text-xs ${
                    isCurrent
                      ? 'font-semibold text-[#0A0A0A]'
                      : isDone
                        ? 'text-[#222222]'
                        : 'text-[#767676]'
                  }`}
                >
                  {displayLabel}
                </span>
                {isCurrent && (
                  <span className="text-[11px] font-semibold text-[#8A6100]">
                    Current · {meta.ownerName}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {/* Next step strip */}
      <div className="rounded-xl bg-[#FAFAF7] border border-black/10 px-3.5 py-2.5 text-xs text-[#222222] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <span>
          <strong className="text-[#0A0A0A]">Next step:</strong> {meta.nextStepLabel}
        </span>
        <span className="text-[#5C5C5C] shrink-0">
          Reviewer: {REVIEWER_ROLE_LABELS[pipeline.reviewerRole]}
        </span>
      </div>

      {feedbackBanner && (
        <div
          className={`rounded-xl px-3.5 py-2.5 text-xs flex items-center gap-2 ${
            feedbackBanner.tone === 'success'
              ? 'bg-emerald-50 border border-emerald-200 text-emerald-900'
              : 'bg-red-50 border border-red-200 text-red-900'
          }`}
        >
          {feedbackBanner.tone === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedbackBanner.text}</span>
        </div>
      )}

      {!compact && (
        <>
          {/* Per-service Deadline & Reviewer Adjuster */}
          {showSettings && isLeader && (
            <div className="rounded-2xl bg-[#FAFAF7] border border-black/15 p-4 space-y-3">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-[#0A0A0A]">
                Service Deadlines & Reviewer Role
              </h4>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <label className="space-y-1 text-xs">
                  <span className="text-[#5C5C5C]">Editor receive (hrs)</span>
                  <input
                    type="number"
                    min={0.5}
                    step={0.5}
                    value={deadlinesForm.editorReceiveHours}
                    onChange={(e) =>
                      setDeadlinesForm((p) => ({
                        ...p,
                        editorReceiveHours: Number(e.target.value) || 1,
                      }))
                    }
                    className="w-full min-h-[40px] rounded-xl border border-black/15 bg-white px-2.5 text-sm"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="text-[#5C5C5C]">Draft send (hrs)</span>
                  <input
                    type="number"
                    min={1}
                    value={deadlinesForm.draftSendHours}
                    onChange={(e) =>
                      setDeadlinesForm((p) => ({
                        ...p,
                        draftSendHours: Number(e.target.value) || 24,
                      }))
                    }
                    className="w-full min-h-[40px] rounded-xl border border-black/15 bg-white px-2.5 text-sm"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="text-[#5C5C5C]">Reassessment (hrs)</span>
                  <input
                    type="number"
                    min={1}
                    value={deadlinesForm.reassessmentHours}
                    onChange={(e) =>
                      setDeadlinesForm((p) => ({
                        ...p,
                        reassessmentHours: Number(e.target.value) || 12,
                      }))
                    }
                    className="w-full min-h-[40px] rounded-xl border border-black/15 bg-white px-2.5 text-sm"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="text-[#5C5C5C]">Reviewer role</span>
                  <select
                    value={reviewerRoleForm}
                    onChange={(e) =>
                      setReviewerRoleForm(e.target.value as PipelineReviewerRole)
                    }
                    className="w-full min-h-[40px] rounded-xl border border-black/15 bg-white px-2.5 text-xs"
                  >
                    {(Object.keys(REVIEWER_ROLE_LABELS) as PipelineReviewerRole[]).map((role) => (
                      <option key={role} value={role}>
                        {REVIEWER_ROLE_LABELS[role]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="outlined" onClick={() => setShowSettings(false)}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  disabled={busyAction === 'save_deadlines'}
                  onClick={() => void handleSaveDeadlines()}
                >
                  Save targets
                </Button>
              </div>
            </div>
          )}

          {/* Editor Timestamps Inbox */}
          {pipeline.timestampFormattedText && (
            <div className="rounded-2xl bg-[#FAFAF7] border border-black/10 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-[#0A0A0A]">
                  Received Timestamps
                </h4>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => void handleCopyTimestamps()}
                    className="min-h-[36px] px-3 rounded-lg border border-black/15 bg-white text-xs font-medium text-[#0A0A0A] hover:bg-black/5 flex items-center gap-1"
                  >
                    {copiedTs ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedTs ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadTimestamps}
                    className="min-h-[36px] px-3 rounded-lg border border-black/15 bg-white text-xs font-medium text-[#0A0A0A] hover:bg-black/5 flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download
                  </button>
                  {isAssignedEditor && pipeline.stage === 'timestamps_sent' && (
                    <Button
                      size="sm"
                      data-testid={`pipeline-confirm-received-${pipeline.id}`}
                      disabled={busyAction === 'received'}
                      onClick={() => void handleMarkReceived()}
                    >
                      <Check className="w-3.5 h-3.5" />
                      Received
                    </Button>
                  )}
                </div>
              </div>
              <pre className="text-xs font-mono whitespace-pre-wrap text-[#222222] bg-white rounded-xl border border-black/10 p-3 max-h-48 overflow-y-auto">
                {pipeline.timestampFormattedText}
              </pre>
            </div>
          )}

          {/* External Links Only (Raw, Draft, Published) */}
          <div className="rounded-2xl bg-white border border-black/10 p-4 space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-[#5C5C5C] flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5" />
              Recording Links (stored as links only)
            </h4>

            {/* Raw recording link */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#0A0A0A]">Raw recording link</span>
                {isValidExternalLink(pipeline.rawRecordingUrl) && (
                  <a
                    href={pipeline.rawRecordingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-semibold text-[#0A0A0A] hover:underline flex items-center gap-1"
                  >
                    Open raw link
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              {canEditRawLink && pipeline.stage !== 'published' ? (
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    data-testid={`pipeline-raw-link-${pipeline.id}`}
                    value={rawLinkInput}
                    onChange={(e) => setRawLinkInput(e.target.value)}
                    placeholder="Paste Drive / cloud link to raw recording (https://...)"
                    className="flex-1 min-h-[42px] rounded-xl border border-black/15 bg-[#FAFAF7] px-3 text-sm"
                  />
                  <Button
                    size="sm"
                    variant="outlined"
                    data-testid={`pipeline-save-raw-link-${pipeline.id}`}
                    disabled={busyAction === 'raw_link'}
                    onClick={() => void handleSaveRawLink()}
                    className="min-h-[42px]"
                  >
                    Save link
                  </Button>
                </div>
              ) : (
                <p className="text-xs text-[#5C5C5C]">
                  {pipeline.rawRecordingUrl || 'Not attached yet.'}
                </p>
              )}
            </div>

            {/* Draft & Published links quick openers when present */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="rounded-xl bg-[#FAFAF7] border border-black/10 px-3 py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase text-[#5C5C5C]">Edited draft</p>
                  <p className="text-xs text-[#0A0A0A] truncate">
                    {pipeline.draftUrl || 'Not submitted yet'}
                  </p>
                </div>
                {isValidExternalLink(pipeline.draftUrl) && (
                  <a
                    href={pipeline.draftUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[36px] px-2.5 rounded-lg bg-white border border-black/15 text-xs font-semibold text-[#0A0A0A] flex items-center gap-1 shrink-0"
                  >
                    Open
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>

              <div className="rounded-xl bg-[#FAFAF7] border border-black/10 px-3 py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase text-[#5C5C5C]">
                    Published version
                  </p>
                  <p className="text-xs text-[#0A0A0A] truncate">
                    {pipeline.publishedUrl || 'Pending publication'}
                  </p>
                </div>
                {isValidExternalLink(pipeline.publishedUrl) && (
                  <a
                    href={pipeline.publishedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[36px] px-2.5 rounded-lg bg-white border border-black/15 text-xs font-semibold text-[#0A0A0A] flex items-center gap-1 shrink-0"
                  >
                    Open
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          </div>

          {/* Stage-driven Editor Actions */}
          {isAssignedEditor && pipeline.stage !== 'published' && (
            <div className="rounded-2xl bg-[#FFFDF5] border border-[#FFC20E]/45 p-4 space-y-3">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-[#0A0A0A]">
                Editor Actions
              </h4>

              {/* Gate before starting editing */}
              {(pipeline.stage === 'recorded' ||
                pipeline.stage === 'timestamps_sent' ||
                pipeline.stage === 'received_by_editor') && (
                <div className="space-y-2">
                  {!editGate.allowed && (
                    <div
                      data-testid={`pipeline-edit-gate-warning-${pipeline.id}`}
                      className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900 flex items-start gap-2"
                    >
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                      <span>{editGate.reason}</span>
                    </div>
                  )}
                  <Button
                    data-testid={`pipeline-start-editing-${pipeline.id}`}
                    disabled={!editGate.allowed || busyAction === 'start_edit'}
                    onClick={() => void handleStartEditing()}
                  >
                    <Play className="w-4 h-4" />
                    Start editing
                  </Button>
                </div>
              )}

              {/* Submit draft for reassessment (during editing or after changes_requested) */}
              {(pipeline.stage === 'editing' || pipeline.stage === 'changes_requested') && (
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-[#0A0A0A]">
                    {pipeline.stage === 'changes_requested'
                      ? 'Paste updated draft link to resubmit for reassessment'
                      : 'Paste edited draft link to send for reassessment'}
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="url"
                      data-testid={`pipeline-draft-link-${pipeline.id}`}
                      value={draftLinkInput}
                      onChange={(e) => setDraftLinkInput(e.target.value)}
                      placeholder="https://drive.google.com/file/d/edited-draft..."
                      className="flex-1 min-h-[44px] rounded-xl border border-black/15 bg-white px-3 text-sm"
                    />
                    <Button
                      data-testid={`pipeline-submit-draft-${pipeline.id}`}
                      disabled={busyAction === 'submit_draft'}
                      onClick={() => void handleSubmitDraft()}
                      className="min-h-[44px] whitespace-nowrap"
                    >
                      <Send className="w-4 h-4" />
                      {pipeline.stage === 'changes_requested'
                        ? 'Resubmit for review'
                        : 'Send for reassessment'}
                    </Button>
                  </div>
                </div>
              )}

              {/* Final edit & Publish (after Approved or Final edit) */}
              {(pipeline.stage === 'approved' || pipeline.stage === 'final_edit') && (
                <div className="space-y-3">
                  {pipeline.stage === 'approved' && (
                    <Button
                      size="sm"
                      variant="outlined"
                      data-testid={`pipeline-start-final-edit-${pipeline.id}`}
                      disabled={busyAction === 'final_edit'}
                      onClick={() => void handleStartFinalEdit()}
                    >
                      Mark Final edit in progress
                    </Button>
                  )}
                  <div className="space-y-2">
                    <label className="block text-xs font-medium text-[#0A0A0A]">
                      Paste final published link to complete pipeline
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="url"
                        data-testid={`pipeline-published-link-${pipeline.id}`}
                        value={publishedLinkInput}
                        onChange={(e) => setPublishedLinkInput(e.target.value)}
                        placeholder="https://t.me/channel/123 or podcast/YouTube URL"
                        className="flex-1 min-h-[44px] rounded-xl border border-black/15 bg-white px-3 text-sm"
                      />
                      <Button
                        data-testid={`pipeline-publish-btn-${pipeline.id}`}
                        disabled={busyAction === 'publish'}
                        onClick={() => void handlePublish()}
                        className="min-h-[44px] whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Publish & Confirm
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Reassessment Review Panel (visible to assigned Reviewer) */}
          {isReviewer && pipeline.stage === 'sent_for_reassessment' && (
            <div
              data-testid={`pipeline-review-panel-${pipeline.id}`}
              className="rounded-2xl bg-[#FAFAF7] border border-black/15 p-4 space-y-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-[#0A0A0A]">
                    Reassessment Review (Round {pipeline.reviewRounds.length || 1})
                  </h4>
                  <p className="text-xs text-[#5C5C5C]">
                    Listen to the draft, add timestamped notes if fixes are needed, then approve or
                    request changes.
                  </p>
                </div>
                {isValidExternalLink(pipeline.draftUrl) && (
                  <a
                    href={pipeline.draftUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[40px] px-3.5 rounded-xl bg-white border border-black/15 text-xs font-semibold text-[#0A0A0A] flex items-center gap-1.5 hover:bg-black/5 whitespace-nowrap"
                  >
                    Open draft link
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>

              {/* Add timestamped note */}
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  data-testid={`review-timecode-input-${pipeline.id}`}
                  value={reviewTimecode}
                  onChange={(e) => setReviewTimecode(e.target.value)}
                  placeholder="00:14:20"
                  className="sm:w-28 min-h-[42px] rounded-xl border border-black/15 bg-white px-3 text-sm font-mono tabular-nums"
                />
                <input
                  type="text"
                  data-testid={`review-note-input-${pipeline.id}`}
                  value={reviewNoteText}
                  onChange={(e) => setReviewNoteText(e.target.value)}
                  placeholder="e.g. breath too loud, trim dead air"
                  className="flex-1 min-h-[42px] rounded-xl border border-black/15 bg-white px-3 text-sm"
                />
                <Button
                  size="sm"
                  variant="outlined"
                  data-testid={`review-add-note-btn-${pipeline.id}`}
                  onClick={handleAddReviewNote}
                  className="min-h-[42px] whitespace-nowrap"
                >
                  <MessageSquarePlus className="w-4 h-4" />
                  Add note
                </Button>
              </div>

              {draftNotes.length > 0 && (
                <ul className="space-y-1.5 bg-white rounded-xl border border-black/10 p-3">
                  {draftNotes.map((n) => (
                    <li
                      key={n.id}
                      className="flex items-center justify-between gap-2 text-xs text-[#0A0A0A]"
                    >
                      <span>
                        <strong className="font-mono tabular-nums mr-1.5">{n.timecode}</strong>
                        {n.note}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftNotes((prev) => prev.filter((item) => item.id !== n.id))
                        }
                        className="p-1 text-[#5C5C5C] hover:text-red-600"
                        aria-label="Remove review note"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <div className="flex flex-wrap gap-2.5 pt-1">
                <Button
                  data-testid={`review-approve-btn-${pipeline.id}`}
                  disabled={busyAction !== null}
                  onClick={() => void handleSubmitReviewDecision('approved')}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Approve
                </Button>
                <Button
                  variant="outlined"
                  data-testid={`review-request-changes-btn-${pipeline.id}`}
                  disabled={busyAction !== null}
                  onClick={() => void handleSubmitReviewDecision('changes_requested')}
                >
                  Request changes
                </Button>
              </div>
            </div>
          )}

          {/* Review Rounds History */}
          {pipeline.reviewRounds.length > 0 && (
            <div className="space-y-2.5" data-testid={`pipeline-review-history-${pipeline.id}`}>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-[#5C5C5C]">
                Reassessment History ({pipeline.reviewRounds.length}{' '}
                {pipeline.reviewRounds.length === 1 ? 'round' : 'rounds'})
              </h4>
              <div className="space-y-2">
                {pipeline.reviewRounds.map((round) => (
                  <div
                    key={round.roundNumber}
                    className="rounded-xl bg-[#FAFAF7] border border-black/10 p-3 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#0A0A0A]">
                        Round {round.roundNumber} · Submitted by {round.submittedByName}
                      </span>
                      <span
                        className={`font-semibold ${
                          round.decision === 'approved'
                            ? 'text-emerald-700'
                            : round.decision === 'changes_requested'
                              ? 'text-amber-700'
                              : 'text-[#5C5C5C]'
                        }`}
                      >
                        {round.decision === 'approved'
                          ? 'Approved'
                          : round.decision === 'changes_requested'
                            ? 'Changes requested'
                            : 'Pending review'}
                      </span>
                    </div>
                    {round.notes.length > 0 && (
                      <ul className="space-y-1 pt-1">
                        {round.notes.map((n) => (
                          <li key={n.id} className="text-xs text-[#222222]">
                            <span className="font-mono tabular-nums font-semibold mr-1.5">
                              {n.timecode}
                            </span>
                            {n.note}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Collapsible Status Change Audit Log */}
          <div className="pt-1 border-t border-black/10">
            <button
              type="button"
              onClick={() => setShowHistory((prev) => !prev)}
              className="flex items-center gap-1.5 text-xs font-medium text-[#5C5C5C] hover:text-[#0A0A0A]"
            >
              <History className="w-3.5 h-3.5" />
              Status log ({pipeline.history.length})
              {showHistory ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
            {showHistory && (
              <ul className="mt-2.5 space-y-1.5 text-xs text-[#5C5C5C]">
                {pipeline.history.map((entry) => (
                  <li key={entry.id} className="flex flex-wrap items-baseline justify-between gap-2">
                    <span>
                      <strong className="text-[#0A0A0A]">{entry.actorName}</strong> · {entry.note}
                    </span>
                    <span className="font-mono tabular-nums text-[11px]">
                      {new Date(entry.atIso).toLocaleString('en-GB', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </Card>
  );
};
