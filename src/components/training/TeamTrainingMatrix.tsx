import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Check,
  Clock,
  GraduationCap,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  TRAINING_LEVEL_META,
  TRAINING_LEVEL_ORDER,
  buildTeamTrainingMatrix,
  canEditMemberTraining,
  canViewTeamTrainingMatrix,
} from '../../domain/operationsBatchB';
import { CANONICAL_UNIT_SLUGS, getUnitName } from '../../domain/permissions';
import { getUnitTheme } from '../../domain/unitThemes';
import type {
  MemberTrainingProgress,
  TrainingCompetency,
  TrainingLevel,
  TrainingShoutOutSuggestion,
  UnitSlug,
  UserProfile,
} from '../../types/synergy';
import { Avatar, BottomSheet, Button, Card, UnitBadge } from '../ui';
import {
  SendShoutOutModal,
  type ShoutOutPrefill,
} from '../shoutouts/SendShoutOutModal';

export interface TeamTrainingMatrixProps {
  initialUnitId?: UnitSlug;
  allowUnitSwitch?: boolean;
  onOpenSendShoutOut?: (prefill: ShoutOutPrefill) => void;
}

interface ActiveCellEdit {
  member: UserProfile;
  competency: TrainingCompetency;
  currentLevel: TrainingLevel;
  progress: MemberTrainingProgress | null;
}

export function TeamTrainingMatrix({
  initialUnitId,
  allowUnitSwitch = false,
  onOpenSendShoutOut,
}: TeamTrainingMatrixProps) {
  const {
    profile,
    units,
    directory,
    trainingCompetencies,
    memberTrainingProgress,
    shoutOutSuggestions,
    updateMemberCompetencyLevel,
    dismissShoutOutSuggestion,
  } = useAuth();

  const defaultUnit: UnitSlug =
    initialUnitId ||
    ((profile?.unitId || 'console') as UnitSlug);

  const [selectedUnit, setSelectedUnit] = useState<UnitSlug>(defaultUnit);
  const activeUnitId: UnitSlug = allowUnitSwitch ? selectedUnit : defaultUnit;

  const [activeEdit, setActiveEdit] = useState<ActiveCellEdit | null>(null);
  const [draftLevel, setDraftLevel] = useState<TrainingLevel>('learning');
  const [draftNote, setDraftNote] = useState('');
  const [draftDate, setDraftDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [saving, setSaving] = useState(false);

  // Built-in shout-out modal fallback if parent doesn't supply onOpenSendShoutOut
  const [localShoutOutOpen, setLocalShoutOutOpen] = useState(false);
  const [localShoutOutPrefill, setLocalShoutOutPrefill] =
    useState<ShoutOutPrefill | null>(null);

  const matrix = useMemo(
    () =>
      buildTeamTrainingMatrix(
        activeUnitId,
        directory,
        trainingCompetencies,
        memberTrainingProgress,
      ),
    [activeUnitId, directory, trainingCompetencies, memberTrainingProgress],
  );

  const unitTheme = getUnitTheme(activeUnitId);
  const unitName = getUnitName(activeUnitId, units);

  const visibleSuggestions = useMemo(
    () =>
      shoutOutSuggestions.filter((s) =>
        allowUnitSwitch ? s.unitId === activeUnitId : s.unitId === defaultUnit,
      ),
    [activeUnitId, allowUnitSwitch, defaultUnit, shoutOutSuggestions],
  );

  if (
    !profile ||
    !canViewTeamTrainingMatrix(profile, activeUnitId, memberTrainingProgress)
  ) {
    return null;
  }

  const openCellEditor = (
    member: UserProfile,
    competency: TrainingCompetency,
    currentLevel: TrainingLevel,
    progress: MemberTrainingProgress | null,
  ) => {
    setActiveEdit({ member, competency, currentLevel, progress });
    setDraftLevel(currentLevel);
    setDraftNote(progress?.note ?? '');
    setDraftDate(progress?.assessedDate || new Date().toISOString().slice(0, 10));
  };

  const handleSaveLevel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEdit || saving) return;
    setSaving(true);
    try {
      const ok = await updateMemberCompetencyLevel({
        member: activeEdit.member,
        competencyId: activeEdit.competency.id,
        level: draftLevel,
        note: draftNote,
        assessedDate: draftDate,
      });
      if (ok) {
        setActiveEdit(null);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleTriggerSuggestionShoutOut = (
    suggestion: TrainingShoutOutSuggestion,
  ) => {
    const prefill: ShoutOutPrefill = {
      recipientUid: suggestion.memberUid,
      message: suggestion.suggestedMessage,
      tag: suggestion.suggestedTag,
      scope: 'unit',
      fromSuggestionId: suggestion.id,
    };
    if (onOpenSendShoutOut) {
      onOpenSendShoutOut(prefill);
    } else {
      setLocalShoutOutPrefill(prefill);
      setLocalShoutOutOpen(true);
    }
  };

  const canEditActiveCell = activeEdit
    ? canEditMemberTraining(
        profile,
        activeUnitId,
        activeEdit.member.uid,
        memberTrainingProgress,
      )
    : false;

  return (
    <Card
      className="p-5 sm:p-6 space-y-5"
      data-testid="team-training-matrix"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="w-8 h-8 rounded-full bg-[#0A0A0A] text-[#FFC20E] inline-flex items-center justify-center shrink-0">
              <GraduationCap className="w-4 h-4" aria-hidden="true" />
            </span>
            <h3 className="font-display text-lg font-extrabold text-[#0A0A0A]">
              Team Training Matrix
            </h3>
            <UnitBadge unitId={activeUnitId} label={unitName} size="sm" />
          </div>
          <p className="text-xs font-medium text-[#5C5C5C]">
            Track member competencies tied to duty roles and SOP sections, spot
            coverage gaps, and sign off ready teammates.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="px-3 py-1.5 rounded-xl bg-[#FAFAF7] border border-black/8 text-right">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#5C5C5C]">
              Unit readiness
            </p>
            <p
              className="text-base font-extrabold text-[#0A0A0A] tabular-nums"
              data-testid="training-unit-readiness-percent"
            >
              {matrix.unitReadinessPercent}%
            </p>
          </div>
          {matrix.pendingSignOffCount > 0 && (
            <span
              data-testid="training-pending-signoffs-badge"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FFF4CC] border border-[#FFC20E] text-xs font-extrabold text-[#0A0A0A]"
            >
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              {matrix.pendingSignOffCount} sign-off{' '}
              {matrix.pendingSignOffCount === 1 ? 'request' : 'requests'}
            </span>
          )}
        </div>
      </div>

      {/* HOD / Admin cross-unit switcher */}
      {allowUnitSwitch && (
        <div
          className="flex flex-wrap gap-1.5"
          role="tablist"
          aria-label="Filter training matrix by ministry unit"
          data-testid="training-matrix-unit-switcher"
        >
          {CANONICAL_UNIT_SLUGS.map((slug) => {
            const active = slug === activeUnitId;
            return (
              <button
                key={slug}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`training-unit-tab-${slug}`}
                onClick={() => setSelectedUnit(slug)}
                className={`px-3.5 py-2 rounded-full text-xs font-bold transition-colors ${
                  active
                    ? 'bg-[#0A0A0A] text-[#FFC20E]'
                    : 'bg-[#F2F2EC] text-[#0A0A0A] hover:bg-[#FFF4CC]'
                }`}
              >
                {getUnitName(slug, units)}
              </button>
            );
          })}
        </div>
      )}

      {/* Leader Shout-Out Suggestions triggered by training milestones */}
      {visibleSuggestions.length > 0 && (
        <div className="space-y-2" data-testid="training-shoutout-suggestions">
          {visibleSuggestions.map((suggestion) => (
            <div
              key={suggestion.id}
              data-testid={`training-suggestion-${suggestion.id}`}
              className="rounded-2xl bg-[#FFF4CC] border border-[#FFC20E] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start sm:items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-full bg-[#0A0A0A] text-[#FFC20E] inline-flex items-center justify-center shrink-0">
                  <Award className="w-4 h-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-[#0A0A0A]">
                    Milestone reached: {suggestion.memberName} is now{' '}
                    {TRAINING_LEVEL_META[suggestion.newLevel].label}
                  </p>
                  <p className="text-xs text-[#0A0A0A]/80 mt-0.5">
                    {suggestion.competencyTitle} — celebrate them with a quick
                    team shout-out!
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  data-testid="training-suggestion-shoutout-btn"
                  onClick={() => handleTriggerSuggestionShoutOut(suggestion)}
                  leftIcon={<Award className="w-3.5 h-3.5" aria-hidden="true" />}
                >
                  Send shout-out
                </Button>
                <button
                  type="button"
                  onClick={() => dismissShoutOutSuggestion(suggestion.id)}
                  aria-label="Dismiss shout-out suggestion"
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[#0A0A0A]/70 hover:text-[#0A0A0A] hover:bg-black/8"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Competency Coverage Gaps Strip */}
      {matrix.gaps.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-extrabold text-[#0A0A0A] uppercase tracking-wider">
              Training priorities &amp; gaps ({unitName})
            </p>
            <span className="text-[11px] font-medium text-[#5C5C5C]">
              Tap any cell below to assess
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {matrix.gaps.map((gap) => {
              const isTight =
                gap.totalMembers > 0 && gap.readyCount <= Math.max(1, Math.floor(gap.totalMembers / 3));
              return (
                <div
                  key={gap.competency.id}
                  className={`rounded-xl p-3 border ${
                    isTight
                      ? 'bg-[#FFFBEB] border-[#FDE68A]'
                      : 'bg-[#FAFAF7] border-black/8'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-extrabold text-[#0A0A0A] leading-snug">
                      {gap.competency.title}
                    </p>
                    {isTight && (
                      <AlertTriangle
                        className="w-3.5 h-3.5 text-[#D97706] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  <p className="text-[11px] font-bold text-[#5C5C5C] mt-1 tabular-nums">
                    {gap.readyCount}/{gap.totalMembers} ready (Independent+)
                  </p>
                  {gap.pendingRequests > 0 && (
                    <p className="text-[10px] font-extrabold text-[#92400E] mt-0.5">
                      {gap.pendingRequests} awaiting sign-off
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
        <span className="text-[#5C5C5C] mr-1">Levels:</span>
        {TRAINING_LEVEL_ORDER.map((lvl) => (
          <span
            key={lvl}
            className={`px-2.5 py-0.5 rounded-full ${TRAINING_LEVEL_META[lvl].badgeClass}`}
          >
            {TRAINING_LEVEL_META[lvl].label}
          </span>
        ))}
      </div>

      {/* Responsive Matrix Table */}
      {matrix.rows.length === 0 ? (
        <div className="rounded-2xl bg-[#FAFAF7] border border-black/8 p-6 text-center">
          <p className="text-sm font-bold text-[#0A0A0A]">
            No active members in {unitName} yet.
          </p>
          <p className="text-xs text-[#5C5C5C] mt-1">
            Confirmed members assigned to {unitName} will appear here.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto -mx-2 px-2">
          <table className="w-full border-separate border-spacing-y-2 min-w-[640px]">
            <thead>
              <tr>
                <th className="text-left text-[11px] font-extrabold uppercase tracking-wider text-[#5C5C5C] pb-1 pr-3 w-48">
                  Team member
                </th>
                {matrix.competencies.map((comp) => (
                  <th
                    key={comp.id}
                    className="text-left text-[11px] font-extrabold text-[#0A0A0A] pb-1 px-1.5 align-bottom"
                  >
                    <div className="space-y-0.5 max-w-[160px]">
                      <p className="leading-snug">{comp.title}</p>
                      <p className="text-[10px] font-medium text-[#5C5C5C] truncate">
                        {comp.dutyRoleNames.join(' · ')}
                      </p>
                    </div>
                  </th>
                ))}
                <th className="text-right text-[11px] font-extrabold uppercase tracking-wider text-[#5C5C5C] pb-1 pl-2 w-20">
                  Progress
                </th>
              </tr>
            </thead>
            <tbody>
              {matrix.rows.map((row) => {
                const canEditMember = canEditMemberTraining(
                  profile,
                  activeUnitId,
                  row.member.uid,
                  memberTrainingProgress,
                );
                return (
                  <tr
                    key={row.member.uid}
                    className="bg-[#FAFAF7] hover:bg-[#FFF4CC]/25 transition-colors"
                  >
                    <td className="py-2.5 pl-3 pr-3 rounded-l-xl border-y border-l border-black/8">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar
                          name={row.member.displayName}
                          src={row.member.photoURL}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-[#0A0A0A] truncate">
                            {row.member.displayName}
                          </p>
                          <p className="text-[10px] font-semibold text-[#5C5C5C] truncate">
                            {row.member.role === 'unit_head'
                              ? 'Unit Head'
                              : `${row.independentCount}/${matrix.competencies.length} ready`}
                          </p>
                        </div>
                      </div>
                    </td>

                    {row.cells.map((cell) => {
                      const comp = matrix.competencies.find(
                        (c) => c.id === cell.competencyId,
                      );
                      if (!comp) return null;
                      const meta = TRAINING_LEVEL_META[cell.level];
                      return (
                        <td
                          key={cell.competencyId}
                          className="py-2 px-1.5 border-y border-black/8"
                        >
                          <button
                            type="button"
                            data-testid={`training-cell-${row.member.uid}-${comp.id}`}
                            onClick={() =>
                              openCellEditor(
                                row.member,
                                comp,
                                cell.level,
                                cell.progress,
                              )
                            }
                            aria-label={`${row.member.displayName} — ${comp.title}: ${meta.label}${cell.signOffRequested ? ' (Sign-off requested)' : ''}`}
                            className={`w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border text-left transition-all flex items-center justify-between gap-1.5 ${
                              meta.cellClass
                            } ${
                              canEditMember
                                ? 'hover:scale-[1.01] hover:ring-2 hover:ring-[#0A0A0A]/25 cursor-pointer'
                                : 'opacity-90 cursor-pointer'
                            }`}
                          >
                            <span className="text-[11px] font-extrabold truncate">
                              {meta.shortLabel}
                            </span>
                            {cell.signOffRequested && (
                              <span
                                title="Sign-off requested"
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#FFC20E] text-[#0A0A0A] text-[9px] font-extrabold shrink-0"
                              >
                                Req
                              </span>
                            )}
                          </button>
                        </td>
                      );
                    })}

                    <td className="py-2.5 pl-2 pr-3 rounded-r-xl border-y border-r border-black/8 text-right">
                      <span
                        className="text-xs font-extrabold tabular-nums text-[#0A0A0A]"
                        style={{
                          borderBottom: `2px solid ${unitTheme?.strokeAccent ?? '#FFC20E'}`,
                        }}
                      >
                        {row.overallPercent}%
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Assessment / Sign-Off BottomSheet */}
      <BottomSheet
        open={Boolean(activeEdit)}
        onClose={() => setActiveEdit(null)}
        title={
          canEditActiveCell ? 'Update training level' : 'Competency details'
        }
        subtitle={
          activeEdit
            ? `${activeEdit.member.displayName} · ${activeEdit.competency.title}`
            : undefined
        }
        icon={<GraduationCap className="w-5 h-5" aria-hidden="true" />}
        size="md"
      >
        {activeEdit && (
          <form
            onSubmit={(e) => void handleSaveLevel(e)}
            className="space-y-4"
            data-testid="training-edit-form"
          >
            {/* SOP & Duty Role context */}
            <div className="rounded-xl bg-[#FAFAF7] border border-black/8 p-3 space-y-1.5">
              <p className="text-xs font-medium text-[#0A0A0A] leading-relaxed">
                {activeEdit.competency.description}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] font-bold text-[#5C5C5C]">
                <span className="inline-flex items-center gap-1">
                  <BookOpen className="w-3.5 h-3.5 text-[#0A0A0A]" aria-hidden="true" />
                  {activeEdit.competency.sopSection}
                </span>
              </div>
            </div>

            {/* Pending Sign-Off Request Callout */}
            {activeEdit.progress?.signOffRequested && (
              <div
                data-testid="training-signoff-callout"
                className="rounded-xl bg-[#FFF4CC] border border-[#FFC20E] px-3.5 py-2.5 space-y-1"
              >
                <p className="text-xs font-extrabold text-[#0A0A0A] flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  {activeEdit.member.displayName} requested a sign-off
                </p>
                {activeEdit.progress.signOffRequestNote && (
                  <p className="text-xs text-[#0A0A0A]/85">
                    &ldquo;{activeEdit.progress.signOffRequestNote}&rdquo;
                  </p>
                )}
              </div>
            )}

            {/* Level Picker */}
            <div className="space-y-1.5">
              <span className="text-xs font-extrabold text-[#0A0A0A]">
                Competency level
              </span>
              <div className="grid grid-cols-2 gap-2">
                {TRAINING_LEVEL_ORDER.map((lvl) => {
                  const active = draftLevel === lvl;
                  const meta = TRAINING_LEVEL_META[lvl];
                  return (
                    <button
                      key={lvl}
                      type="button"
                      disabled={!canEditActiveCell}
                      data-testid={`training-level-option-${lvl}`}
                      onClick={() => setDraftLevel(lvl)}
                      className={`p-3 rounded-xl border text-left transition-all flex items-center justify-between gap-2 ${
                        active
                          ? 'bg-[#0A0A0A] text-[#FFC20E] border-[#0A0A0A]'
                          : 'bg-white text-[#0A0A0A] border-black/12 hover:border-black/35'
                      } disabled:opacity-70`}
                    >
                      <div>
                        <p className="text-xs font-extrabold">{meta.label}</p>
                        <p
                          className={`text-[10px] font-semibold mt-0.5 ${
                            active ? 'text-white/75' : 'text-[#5C5C5C]'
                          }`}
                        >
                          {meta.percent}% mastery
                        </p>
                      </div>
                      {active && (
                        <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Assessment Date & Note */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1 sm:col-span-1">
                <label
                  htmlFor="training-date-input"
                  className="text-xs font-extrabold text-[#0A0A0A]"
                >
                  Date
                </label>
                <input
                  id="training-date-input"
                  type="date"
                  disabled={!canEditActiveCell}
                  value={draftDate}
                  onChange={(e) => setDraftDate(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-black/15 text-xs font-bold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label
                  htmlFor="training-note-input"
                  className="text-xs font-extrabold text-[#0A0A0A]"
                >
                  Trainer note
                </label>
                <input
                  id="training-note-input"
                  data-testid="training-note-input"
                  type="text"
                  maxLength={400}
                  disabled={!canEditActiveCell}
                  value={draftNote}
                  onChange={(e) => setDraftNote(e.target.value)}
                  placeholder="e.g., Completed Sunday soundcheck cleanly with zero feedback"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-white border border-black/15 text-xs font-medium text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>
            </div>

            {activeEdit.progress?.updatedByName && (
              <p className="text-[11px] font-medium text-[#5C5C5C]">
                Last updated by {activeEdit.progress.updatedByName} on{' '}
                {activeEdit.progress.assessedDate}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outlined"
                size="sm"
                onClick={() => setActiveEdit(null)}
              >
                {canEditActiveCell ? 'Cancel' : 'Close'}
              </Button>
              {canEditActiveCell && (
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  data-testid="training-save-btn"
                  loading={saving}
                  loadingLabel="Saving..."
                >
                  Save assessment
                </Button>
              )}
            </div>
          </form>
        )}
      </BottomSheet>

      {/* Fallback Shout-Out Modal when parent doesn't supply onOpenSendShoutOut */}
      {!onOpenSendShoutOut && (
        <SendShoutOutModal
          open={localShoutOutOpen}
          onClose={() => {
            setLocalShoutOutOpen(false);
            setLocalShoutOutPrefill(null);
          }}
          defaultUnitId={activeUnitId}
          prefill={localShoutOutPrefill}
        />
      )}
    </Card>
  );
}
