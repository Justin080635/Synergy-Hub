import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Clock,
  Edit3,
  FileText,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { Button, Card } from '../ui';
import { useAuth } from '../../context/AuthContext';
import {
  REVIEWER_ROLE_LABELS,
  canManageDutyTypes,
  getDutyUnitLabel,
  parseChecklistStepsFromText,
} from '../../domain/dutyPipeline';
import { isAdminOrHodRole } from '../../domain/permissions';
import type {
  DutyChecklistStepTemplate,
  DutyMode,
  DutyStepKind,
  DutyType,
  PipelineReviewerRole,
  PipelineStageDeadlines,
  UnitSlug,
} from '../../types/synergy';

const UNIT_OPTIONS: { id: UnitSlug | 'all'; label: string }[] = [
  { id: 'all', label: 'All Units' },
  { id: 'audio-editing', label: 'Audio Editing' },
  { id: 'quality-control', label: 'Quality Control' },
  { id: 'console', label: 'Console' },
  { id: 'maintenance-electrical', label: 'Maintenance & Electrical' },
];

const STEP_KIND_OPTIONS: { id: DutyStepKind; label: string }[] = [
  { id: 'acknowledge', label: 'Acknowledge (Step 1)' },
  { id: 'confirm', label: 'Confirmation check' },
  { id: 'connection_test', label: 'Connection test' },
  { id: 'tool_timestamp', label: 'Timestamp tool' },
  { id: 'tool_live_feedback', label: 'Live feedback tool' },
  { id: 'tool_packing', label: 'Packing list tool' },
  { id: 'link_input', label: 'Paste link' },
  { id: 'send_output', label: 'Send output' },
  { id: 'review_submit', label: 'Submit for review' },
  { id: 'publish_link', label: 'Publish with link' },
  { id: 'note_submit', label: 'Submit notes' },
];

export const DutyTypeBuilderSection: React.FC = () => {
  const {
    profile,
    dutyTypes,
    pipelineDeadlineDefaults,
    saveDutyType,
    deleteDutyType,
    updateGlobalPipelineDeadlines,
  } = useAuth();

  const isGlobalLeader = Boolean(profile && isAdminOrHodRole(profile.role));
  const canManageAny = canManageDutyTypes(profile);

  const visibleDutyTypes = useMemo(() => {
    if (isGlobalLeader) return dutyTypes;
    if (profile?.role === 'unit_head' && profile.unitId) {
      return dutyTypes.filter((d) => d.unitId === 'all' || d.unitId === profile.unitId);
    }
    return dutyTypes;
  }, [dutyTypes, isGlobalLeader, profile]);

  // Modal state for Create/Edit Duty Type
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [unitId, setUnitId] = useState<UnitSlug | 'all'>('audio-editing');
  const [mode, setMode] = useState<DutyMode>('onsite');
  const [timingHint, setTimingHint] = useState('During service');
  const [description, setDescription] = useState('');
  const [outputRecipientRole, setOutputRecipientRole] = useState('');
  const [reviewerRole, setReviewerRole] = useState<PipelineReviewerRole>(
    'audio_editing_unit_head',
  );
  const [remindersText, setRemindersText] = useState('1440, 120, 30');
  const [stepsMode, setStepsMode] = useState<'list' | 'paste'>('list');
  const [pasteStepsText, setPasteStepsText] = useState('');
  const [steps, setSteps] = useState<DutyChecklistStepTemplate[]>([]);
  const [saving, setSaving] = useState(false);

  // Global deadlines form (Admin/HOD)
  const [globalDeadlines, setGlobalDeadlines] = useState<PipelineStageDeadlines>(
    pipelineDeadlineDefaults,
  );
  const [deadlinesSavedNotice, setDeadlinesSavedNotice] = useState(false);

  if (!canManageAny) return null;

  const openCreateModal = () => {
    const defaultUnit: UnitSlug | 'all' =
      profile?.role === 'unit_head' && profile.unitId ? profile.unitId : 'console';
    setEditingId(undefined);
    setName('');
    setUnitId(defaultUnit);
    setMode('onsite');
    setTimingHint('During service');
    setDescription('');
    setOutputRecipientRole('');
    setReviewerRole('audio_editing_unit_head');
    setRemindersText('1440, 120, 30');
    setStepsMode('paste');
    setPasteStepsText(
      '1. Acknowledge your duty for this service\n2. Complete pre-service station check\n3. Confirm readiness 20 minutes before start',
    );
    setSteps([
      {
        id: 'step-1',
        order: 1,
        label: 'Acknowledge your duty for this service',
        helperText: 'Records acknowledgement time and notifies your unit head.',
        kind: 'acknowledge',
        modeFilter: 'all',
        required: true,
      },
    ]);
    setEditorOpen(true);
  };

  const openEditModal = (dt: DutyType) => {
    setEditingId(dt.id);
    setName(dt.name);
    setUnitId(dt.unitId);
    setMode(dt.mode);
    setTimingHint(dt.timingHint || 'During service');
    setDescription(dt.description || '');
    setOutputRecipientRole(dt.outputRecipientRole || '');
    setReviewerRole(dt.reviewerRole ?? 'audio_editing_unit_head');
    setRemindersText((dt.reminderMinutesBefore || [1440, 120]).join(', '));
    setSteps(dt.steps.map((s) => ({ ...s })));
    setPasteStepsText(dt.steps.map((s) => `${s.order}. ${s.label}`).join('\n'));
    setStepsMode('list');
    setEditorOpen(true);
  };

  const handleConvertPastedSteps = () => {
    const parsed = parseChecklistStepsFromText(pasteStepsText, name || 'this duty');
    setSteps(parsed);
    setStepsMode('list');
  };

  const handleAddStepRow = () => {
    const order = steps.length + 1;
    setSteps((prev) => [
      ...prev,
      {
        id: `step-${Date.now()}-${order}`,
        order,
        label: '',
        helperText: '',
        kind: order === 1 ? 'acknowledge' : 'confirm',
        modeFilter: 'all',
        required: true,
      },
    ]);
  };

  const handleSaveDutyType = async () => {
    const cleanName = name.trim();
    if (!cleanName) return;
    setSaving(true);
    try {
      const finalSteps =
        stepsMode === 'paste' && pasteStepsText.trim()
          ? parseChecklistStepsFromText(pasteStepsText, cleanName)
          : steps
              .filter((s) => s.label.trim().length > 0)
              .map((s, idx) => ({ ...s, order: idx + 1 }));

      const reminders = remindersText
        .split(/[,\s]+/)
        .map((n) => Number(n.trim()))
        .filter((n) => Number.isFinite(n) && n > 0);

      await saveDutyType({
        id: editingId,
        name: cleanName,
        unitId,
        mode,
        description: description.trim(),
        timingHint: timingHint.trim() || 'During service',
        steps:
          finalSteps.length > 0
            ? finalSteps
            : parseChecklistStepsFromText(`Acknowledge ${cleanName}`, cleanName),
        outputRecipientRole: outputRecipientRole.trim(),
        reviewerRole,
        reminderMinutesBefore: reminders.length > 0 ? reminders : [1440, 120],
      });
      setEditorOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveGlobalDeadlines = async () => {
    await updateGlobalPipelineDeadlines(globalDeadlines);
    setDeadlinesSavedNotice(true);
    window.setTimeout(() => setDeadlinesSavedNotice(false), 2500);
  };

  return (
    <div className="space-y-6" data-testid="duty-type-builder-section">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#0A0A0A] flex items-center gap-2">
            <ClipboardList className="w-5 h-5 text-[#0A0A0A]" />
            Duty Types & Checklists
          </h2>
          <p className="text-xs text-[#5C5C5C] mt-0.5">
            Roster assignments link to a duty type so each member gets the right checklist, tools,
            and reminders.
          </p>
        </div>
        <Button
          size="sm"
          data-testid="create-duty-type-btn"
          onClick={openCreateModal}
          className="self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          New Duty Type
        </Button>
      </div>

      {/* Duty Types Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {visibleDutyTypes.map((dt) => {
          const canEditThis = canManageDutyTypes(profile, dt.unitId);
          return (
            <Card key={dt.id} className="p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-[#0A0A0A]">{dt.name}</h3>
                    <p className="text-xs text-[#5C5C5C]">
                      {getDutyUnitLabel(dt.unitId)} ·{' '}
                      {dt.mode === 'either'
                        ? 'Online or Onsite'
                        : dt.mode === 'online'
                          ? 'Online'
                          : 'Onsite'}{' '}
                      · {dt.timingHint}
                    </p>
                  </div>
                  <span className="text-xs font-mono tabular-nums font-semibold text-[#0A0A0A] shrink-0">
                    {dt.steps.length} steps
                  </span>
                </div>

                {dt.description && (
                  <p className="text-xs text-[#5C5C5C] leading-relaxed">{dt.description}</p>
                )}

                <div className="text-xs text-[#5C5C5C] space-y-0.5 pt-1">
                  {dt.outputRecipientRole && (
                    <p>
                      Output goes to:{' '}
                      <strong className="text-[#0A0A0A]">{dt.outputRecipientRole}</strong>
                    </p>
                  )}
                  {dt.reviewerRole && (
                    <p>
                      Reassessment reviewer:{' '}
                      <strong className="text-[#0A0A0A]">
                        {REVIEWER_ROLE_LABELS[dt.reviewerRole]}
                      </strong>
                    </p>
                  )}
                  {dt.isPackingType && (
                    <p className="text-[#8A6100] font-medium">
                      Linked directly to existing Packing Lists
                    </p>
                  )}
                </div>

                <ol className="pt-2 space-y-1 border-t border-black/10">
                  {dt.steps.slice(0, 4).map((s) => (
                    <li key={s.id} className="text-xs text-[#222222] truncate">
                      <span className="font-mono tabular-nums text-[#767676] mr-1.5">
                        {s.order}.
                      </span>
                      {s.label}
                    </li>
                  ))}
                  {dt.steps.length > 4 && (
                    <li className="text-xs text-[#767676]">
                      +{dt.steps.length - 4} more steps
                    </li>
                  )}
                </ol>
              </div>

              {canEditThis && (
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-black/10">
                  <Button
                    size="sm"
                    variant="outlined"
                    onClick={() => openEditModal(dt)}
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit checklist
                  </Button>
                  {!dt.isSystemSeed && (
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => void deleteDutyType(dt.id)}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </Button>
                  )}
                </div>
              )}
            </Card>
          );
        })}
      </div>

      {/* Admin / HOD Global Recording Pipeline Target Times */}
      {isGlobalLeader && (
        <Card className="p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-[#0A0A0A] flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#0A0A0A]" />
                Global Recording Pipeline Target Times
              </h3>
              <p className="text-xs text-[#5C5C5C]">
                Default stage deadlines for every new service pipeline (unit heads can adjust per
                service).
              </p>
            </div>
            {deadlinesSavedNotice && (
              <span className="text-xs font-semibold text-emerald-700 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Saved
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <label className="space-y-1 text-xs">
              <span className="text-[#5C5C5C]">Editor receive (h)</span>
              <input
                type="number"
                min={0.5}
                step={0.5}
                value={globalDeadlines.editorReceiveHours}
                onChange={(e) =>
                  setGlobalDeadlines((p) => ({
                    ...p,
                    editorReceiveHours: Number(e.target.value) || 1,
                  }))
                }
                className="w-full min-h-[40px] rounded-xl border border-black/15 bg-[#FAFAF7] px-2.5 text-sm font-mono tabular-nums"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-[#5C5C5C]">Draft send (h)</span>
              <input
                type="number"
                min={1}
                value={globalDeadlines.draftSendHours}
                onChange={(e) =>
                  setGlobalDeadlines((p) => ({
                    ...p,
                    draftSendHours: Number(e.target.value) || 24,
                  }))
                }
                className="w-full min-h-[40px] rounded-xl border border-black/15 bg-[#FAFAF7] px-2.5 text-sm font-mono tabular-nums"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-[#5C5C5C]">Reassessment (h)</span>
              <input
                type="number"
                min={1}
                value={globalDeadlines.reassessmentHours}
                onChange={(e) =>
                  setGlobalDeadlines((p) => ({
                    ...p,
                    reassessmentHours: Number(e.target.value) || 12,
                  }))
                }
                className="w-full min-h-[40px] rounded-xl border border-black/15 bg-[#FAFAF7] px-2.5 text-sm font-mono tabular-nums"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-[#5C5C5C]">Final edit (h)</span>
              <input
                type="number"
                min={1}
                value={globalDeadlines.finalEditHours}
                onChange={(e) =>
                  setGlobalDeadlines((p) => ({
                    ...p,
                    finalEditHours: Number(e.target.value) || 12,
                  }))
                }
                className="w-full min-h-[40px] rounded-xl border border-black/15 bg-[#FAFAF7] px-2.5 text-sm font-mono tabular-nums"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-[#5C5C5C]">Publish (+days)</span>
              <input
                type="number"
                min={1}
                max={14}
                value={globalDeadlines.publishTargetDayOffset}
                onChange={(e) =>
                  setGlobalDeadlines((p) => ({
                    ...p,
                    publishTargetDayOffset: Number(e.target.value) || 3,
                  }))
                }
                className="w-full min-h-[40px] rounded-xl border border-black/15 bg-[#FAFAF7] px-2.5 text-sm font-mono tabular-nums"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-[#5C5C5C]">Publish time</span>
              <input
                type="time"
                value={globalDeadlines.publishTargetTime}
                onChange={(e) =>
                  setGlobalDeadlines((p) => ({
                    ...p,
                    publishTargetTime: e.target.value || '18:00',
                  }))
                }
                className="w-full min-h-[40px] rounded-xl border border-black/15 bg-[#FAFAF7] px-2.5 text-sm font-mono tabular-nums"
              />
            </label>
          </div>

          <div className="flex justify-end">
            <Button size="sm" onClick={() => void handleSaveGlobalDeadlines()}>
              Save global targets
            </Button>
          </div>
        </Card>
      )}

      {/* Create / Edit Duty Type Modal */}
      {editorOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-[2px] p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editingId ? 'Edit Duty Type' : 'Create Duty Type'}
        >
          <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#FAFAF7] border border-black/10 shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 bg-[#FAFAF7]/95 backdrop-blur border-b border-black/10">
              <h3 className="text-base font-semibold text-[#0A0A0A]">
                {editingId ? `Edit ${name}` : 'Create Duty Type'}
              </h3>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#5C5C5C] hover:bg-black/5"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-[#0A0A0A]">Duty name</span>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Console Operator, Power Check, Uniform"
                    className="w-full min-h-[42px] rounded-xl border border-black/15 bg-white px-3 text-sm"
                  />
                </label>

                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-[#0A0A0A]">Unit</span>
                  <select
                    value={unitId}
                    onChange={(e) => setUnitId(e.target.value as UnitSlug | 'all')}
                    disabled={!isGlobalLeader && profile?.role === 'unit_head'}
                    className="w-full min-h-[42px] rounded-xl border border-black/15 bg-white px-3 text-sm"
                  >
                    {UNIT_OPTIONS.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-[#0A0A0A]">Mode</span>
                  <select
                    value={mode}
                    onChange={(e) => setMode(e.target.value as DutyMode)}
                    className="w-full min-h-[42px] rounded-xl border border-black/15 bg-white px-3 text-sm"
                  >
                    <option value="onsite">Onsite</option>
                    <option value="online">Online</option>
                    <option value="either">Either (Online or Onsite)</option>
                  </select>
                </label>

                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-[#0A0A0A]">When</span>
                  <input
                    type="text"
                    value={timingHint}
                    onChange={(e) => setTimingHint(e.target.value)}
                    placeholder="During service / After service / Before setup"
                    className="w-full min-h-[42px] rounded-xl border border-black/15 bg-white px-3 text-sm"
                  />
                </label>

                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-[#0A0A0A]">Output recipient (optional)</span>
                  <input
                    type="text"
                    value={outputRecipientRole}
                    onChange={(e) => setOutputRecipientRole(e.target.value)}
                    placeholder="e.g. Audio Editor, Console Team"
                    className="w-full min-h-[42px] rounded-xl border border-black/15 bg-white px-3 text-sm"
                  />
                </label>

                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-[#0A0A0A]">Reassessment reviewer role</span>
                  <select
                    value={reviewerRole}
                    onChange={(e) => setReviewerRole(e.target.value as PipelineReviewerRole)}
                    className="w-full min-h-[42px] rounded-xl border border-black/15 bg-white px-3 text-sm"
                  >
                    {(Object.keys(REVIEWER_ROLE_LABELS) as PipelineReviewerRole[]).map((role) => (
                      <option key={role} value={role}>
                        {REVIEWER_ROLE_LABELS[role]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-[#0A0A0A]">Short description</span>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="What does this duty cover?"
                  className="w-full min-h-[42px] rounded-xl border border-black/15 bg-white px-3 text-sm"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-[#0A0A0A]">
                  Reminder timings (minutes before service, comma separated)
                </span>
                <input
                  type="text"
                  value={remindersText}
                  onChange={(e) => setRemindersText(e.target.value)}
                  placeholder="1440, 120, 30"
                  className="w-full min-h-[42px] rounded-xl border border-black/15 bg-white px-3 text-sm font-mono tabular-nums"
                />
              </label>

              {/* Checklist Steps Editor: List OR Paste one-per-line */}
              <div className="rounded-2xl bg-white border border-black/10 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-[#0A0A0A]">
                    Checklist steps
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setStepsMode('list')}
                      className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold ${
                        stepsMode === 'list'
                          ? 'bg-[#0A0A0A] text-white'
                          : 'bg-[#F3F3EE] text-[#5C5C5C]'
                      }`}
                    >
                      Step rows
                    </button>
                    <button
                      type="button"
                      onClick={() => setStepsMode('paste')}
                      className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1 ${
                        stepsMode === 'paste'
                          ? 'bg-[#0A0A0A] text-white'
                          : 'bg-[#F3F3EE] text-[#5C5C5C]'
                      }`}
                    >
                      <FileText className="w-3.5 h-3.5" />
                      Paste steps
                    </button>
                  </div>
                </div>

                {stepsMode === 'paste' ? (
                  <div className="space-y-2">
                    <textarea
                      rows={6}
                      value={pasteStepsText}
                      onChange={(e) => setPasteStepsText(e.target.value)}
                      placeholder="Paste checklist steps, one per line..."
                      className="w-full rounded-xl border border-black/15 bg-[#FAFAF7] p-3 text-sm"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-[#5C5C5C]">
                        Step 1 is automatically guaranteed to be an acknowledgment step.
                      </span>
                      <Button size="sm" variant="outlined" onClick={handleConvertPastedSteps}>
                        Preview as rows
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {steps.map((s, idx) => (
                      <div key={s.id} className="flex flex-col sm:flex-row gap-2 items-start sm:items-center">
                        <span className="text-xs font-mono tabular-nums text-[#767676] w-5 shrink-0">
                          {idx + 1}.
                        </span>
                        <input
                          type="text"
                          value={s.label}
                          onChange={(e) =>
                            setSteps((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, label: e.target.value } : row,
                              ),
                            )
                          }
                          placeholder="Checklist step text"
                          className="flex-1 min-h-[40px] rounded-xl border border-black/15 bg-[#FAFAF7] px-3 text-sm w-full"
                        />
                        <select
                          value={s.kind}
                          onChange={(e) =>
                            setSteps((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, kind: e.target.value as DutyStepKind }
                                  : row,
                              ),
                            )
                          }
                          className="min-h-[40px] rounded-xl border border-black/15 bg-[#FAFAF7] px-2.5 text-xs"
                        >
                          {STEP_KIND_OPTIONS.map((k) => (
                            <option key={k.id} value={k.id}>
                              {k.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => setSteps((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-2 text-[#5C5C5C] hover:text-red-600"
                          aria-label="Remove step"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                    <Button size="sm" variant="outlined" onClick={handleAddStepRow}>
                      <Plus className="w-3.5 h-3.5" />
                      Add step
                    </Button>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <Button variant="outlined" onClick={() => setEditorOpen(false)}>
                  Cancel
                </Button>
                <Button
                  disabled={saving || !name.trim()}
                  onClick={() => void handleSaveDutyType()}
                >
                  {saving ? 'Saving…' : editingId ? 'Save changes' : 'Create duty type'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
