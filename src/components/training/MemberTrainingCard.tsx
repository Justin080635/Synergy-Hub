import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  GraduationCap,
  Send,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  TRAINING_LEVEL_META,
  computeMemberTrainingSummary,
  isDesignatedUnitTrainer,
} from '../../domain/operationsBatchB';
import { getUnitName } from '../../domain/permissions';
import { getUnitTheme } from '../../domain/unitThemes';
import type { UnitSlug } from '../../types/synergy';
import { Button, Card, ProgressBar, UnitBadge } from '../ui';
import { TeamTrainingMatrix } from './TeamTrainingMatrix';

export interface MemberTrainingCardProps {
  /** Defaults to signed-in member */
  targetUserId?: string;
  targetUnitId?: UnitSlug;
}

export function MemberTrainingCard({
  targetUserId,
  targetUnitId,
}: MemberTrainingCardProps) {
  const {
    profile,
    units,
    trainingCompetencies,
    memberTrainingProgress,
    requestCompetencySignOff,
  } = useAuth();

  const [openRequestCompId, setOpenRequestCompId] = useState<string | null>(null);
  const [requestNote, setRequestNote] = useState('');
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [showTrainerMatrix, setShowTrainerMatrix] = useState(false);

  const effectiveUserId = targetUserId || profile?.uid || '';
  const effectiveUnitId = (targetUnitId || profile?.unitId || '') as UnitSlug | '';
  const isOwnProfile = Boolean(profile && effectiveUserId === profile.uid);

  const summary = useMemo(() => {
    if (!effectiveUserId || !effectiveUnitId) return null;
    return computeMemberTrainingSummary(
      effectiveUserId,
      effectiveUnitId,
      trainingCompetencies,
      memberTrainingProgress,
    );
  }, [
    effectiveUnitId,
    effectiveUserId,
    memberTrainingProgress,
    trainingCompetencies,
  ]);

  if (!profile || !effectiveUnitId || !summary) return null;

  const unitTheme = getUnitTheme(effectiveUnitId);
  const unitName = getUnitName(effectiveUnitId, units);
  const isTrainer =
    isOwnProfile &&
    isDesignatedUnitTrainer(profile, effectiveUnitId, memberTrainingProgress);

  const handleRequestSignOff = async (competencyId: string) => {
    setSubmittingId(competencyId);
    try {
      const ok = await requestCompetencySignOff({
        competencyId,
        note: requestNote,
      });
      if (ok) {
        setOpenRequestCompId(null);
        setRequestNote('');
      }
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div className="space-y-4" data-testid="member-training-section">
      <Card className="overflow-hidden border border-black/8">
        {/* Unit-themed header band */}
        <div
          className={`px-5 py-4 ${
            unitTheme?.heroSurfaceClass ?? 'bg-[#0A0A0A]'
          } text-white border-b ${unitTheme?.heroBorderClass ?? 'border-[#FFC20E]/30'}`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="w-8 h-8 rounded-full bg-[#FFC20E] text-[#0A0A0A] inline-flex items-center justify-center shrink-0">
                  <GraduationCap className="w-4 h-4" aria-hidden="true" />
                </span>
                <h3 className="font-display text-base sm:text-lg font-extrabold text-white">
                  Skills &amp; Training
                </h3>
                <UnitBadge unitId={effectiveUnitId} label={unitName} onDark size="sm" />
                {isTrainer && (
                  <span
                    data-testid="designated-trainer-badge"
                    className="px-2.5 py-0.5 rounded-full bg-[#FFC20E] text-[#0A0A0A] text-[11px] font-extrabold"
                  >
                    Designated trainer
                  </span>
                )}
              </div>
              <p className="text-xs text-white/75">
                {unitName} competencies tied to your duty roles and SOP sections.
              </p>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <div className="text-right">
                <p className="text-[10px] font-bold uppercase tracking-wider text-white/65">
                  Readiness
                </p>
                <p
                  className="text-xl font-extrabold text-[#FFC20E] tabular-nums"
                  data-testid="member-training-overall-percent"
                >
                  {summary.overallPercent}%
                </p>
              </div>
              <div className="h-8 w-px bg-white/15" aria-hidden="true" />
              <div className="text-right">
                <p className="text-[10px] font-bold uppercase tracking-wider text-white/65">
                  Independent+
                </p>
                <p className="text-sm font-extrabold text-white tabular-nums">
                  {summary.independentOrAboveCount}/{summary.totalCompetencies}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-3">
            <div className="h-2 rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#FFC20E] transition-all duration-300"
                style={{ width: `${summary.overallPercent}%` }}
              />
            </div>
          </div>
        </div>

        {/* Competency list */}
        <div className="p-5 space-y-3 bg-white">
          {summary.items.length === 0 ? (
            <p className="text-xs text-[#5C5C5C] py-3 text-center">
              No training competencies configured for {unitName} yet.
            </p>
          ) : (
            summary.items.map((item) => {
              const meta = TRAINING_LEVEL_META[item.level];
              const isRequestOpen = openRequestCompId === item.competency.id;
              const canRequestSignOff =
                isOwnProfile &&
                item.level !== 'can_train' &&
                !item.signOffRequested;

              return (
                <div
                  key={item.competency.id}
                  data-testid={`member-competency-${item.competency.id}`}
                  className="rounded-2xl bg-[#FAFAF7] border border-black/8 p-4 space-y-2.5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="text-sm font-extrabold text-[#0A0A0A]">
                          {item.competency.title}
                        </h4>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                      </div>
                      <p className="text-xs text-[#5C5C5C] leading-relaxed">
                        {item.competency.description}
                      </p>
                    </div>

                    {/* Member-only sign-off request CTA (never direct self-promotion) */}
                    {isOwnProfile && (
                      <div className="shrink-0 flex items-center gap-2 self-start">
                        {item.signOffRequested ? (
                          <span
                            data-testid={`training-signoff-requested-${item.competency.id}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FFF4CC] border border-[#FFC20E] text-[11px] font-extrabold text-[#0A0A0A]"
                          >
                            <Clock className="w-3 h-3" aria-hidden="true" />
                            Sign-off requested
                          </span>
                        ) : item.level === 'can_train' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#DCFCE7] text-[#14532D] text-[11px] font-extrabold">
                            <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                            Top level
                          </span>
                        ) : canRequestSignOff ? (
                          <button
                            type="button"
                            data-testid={`training-request-signoff-${item.competency.id}`}
                            onClick={() => {
                              setOpenRequestCompId(
                                isRequestOpen ? null : item.competency.id,
                              );
                              setRequestNote('');
                            }}
                            className="min-h-[34px] px-3 rounded-full bg-white border border-black/15 hover:border-[#0A0A0A] hover:bg-[#FFF4CC] text-xs font-extrabold text-[#0A0A0A] transition-colors"
                          >
                            {isRequestOpen ? 'Cancel' : 'Request sign-off'}
                          </button>
                        ) : null}
                      </div>
                    )}
                  </div>

                  {/* Unit-themed progress bar */}
                  <div className="space-y-1">
                    <ProgressBar
                      value={item.percent}
                      unitId={effectiveUnitId}
                      completeGreen={item.level === 'can_train'}
                      ariaLabel={`${item.competency.title} progress`}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium text-[#5C5C5C]">
                      <span className="inline-flex items-center gap-1">
                        <BookOpen className="w-3 h-3 text-[#0A0A0A]" aria-hidden="true" />
                        {item.competency.sopSection}
                      </span>
                      <span>
                        Roles: {item.competency.dutyRoleNames.join(', ')}
                      </span>
                    </div>
                  </div>

                  {/* Assessor note + date */}
                  {item.progress && (item.progress.note || item.progress.assessedDate) && (
                    <div className="rounded-xl bg-white border border-black/6 px-3 py-2 text-xs text-[#0A0A0A] flex flex-wrap items-center justify-between gap-2">
                      <span>
                        {item.progress.note || 'Level recorded by unit leadership.'}
                      </span>
                      <span className="text-[11px] font-semibold text-[#5C5C5C] tabular-nums">
                        {item.progress.updatedByName
                          ? `${item.progress.updatedByName} · `
                          : ''}
                        {item.progress.assessedDate}
                      </span>
                    </div>
                  )}

                  {/* Inline sign-off request composer */}
                  {isRequestOpen && (
                    <div className="pt-1 flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        maxLength={240}
                        data-testid={`training-signoff-note-${item.competency.id}`}
                        value={requestNote}
                        onChange={(e) => setRequestNote(e.target.value)}
                        placeholder="Optional note (e.g., Ran line check at Tuesday rehearsal)"
                        className="flex-1 min-h-[38px] px-3 rounded-xl bg-white border border-black/15 text-xs text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                      />
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        data-testid={`training-signoff-submit-${item.competency.id}`}
                        loading={submittingId === item.competency.id}
                        loadingLabel="Sending..."
                        onClick={() => void handleRequestSignOff(item.competency.id)}
                        leftIcon={<Send className="w-3.5 h-3.5" aria-hidden="true" />}
                      >
                        Send request
                      </Button>
                    </div>
                  )}
                </div>
              );
            })
          )}

          {/* Designated Trainer shortcut to open their unit's Team Training Matrix */}
          {isTrainer && (
            <div className="pt-2 border-t border-black/8 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <p className="text-xs font-medium text-[#5C5C5C] flex items-center gap-1.5">
                <Users className="w-4 h-4 text-[#0A0A0A]" aria-hidden="true" />
                As a designated {unitName} trainer, you can assess teammates in your unit.
              </p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                data-testid="toggle-trainer-matrix-btn"
                onClick={() => setShowTrainerMatrix((v) => !v)}
                rightIcon={
                  showTrainerMatrix ? (
                    <ChevronUp className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="w-4 h-4" aria-hidden="true" />
                  )
                }
              >
                {showTrainerMatrix ? 'Hide team matrix' : 'Open team matrix'}
              </Button>
            </div>
          )}
        </div>
      </Card>

      {isTrainer && showTrainerMatrix && (
        <TeamTrainingMatrix
          initialUnitId={effectiveUnitId}
          allowUnitSwitch={false}
        />
      )}
    </div>
  );
}
