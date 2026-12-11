import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  GraduationCap,
  HelpCircle,
  Lock,
  Search,
  UserCheck,
  UserMinus,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  TRAINING_LEVEL_META,
  resolveMemberTrainingLevelForRole,
} from '../../domain/operationsBatchB';
import { evaluateMemberCandidatesForRole } from '../../domain/rosterRoles';
import { getUnitName } from '../../domain/permissions';
import type {
  MemberAvailabilityRecord,
  MemberDetails,
  RosterEntry,
  RosterEventType,
  UnitSlug,
  UserProfile,
} from '../../types/synergy';
import { Avatar } from '../ui';

export interface SmartMemberPickerProps {
  label: string;
  helperText?: string;
  unitId: UnitSlug;
  dutyRoleName?: string;
  requiredSkills: readonly string[];
  date: string;
  serviceName: string;
  eventType?: RosterEventType;
  selectedUserId: string;
  selectedUserName?: string;
  onSelect: (userId: string, userName: string) => void;
  members: readonly UserProfile[];
  memberDetailsByUid: Record<string, MemberDetails>;
  rosterEntries: readonly RosterEntry[];
  availabilityRecords?: readonly MemberAvailabilityRecord[];
  excludeEntryId?: string;
  excludeUserId?: string;
  emptyOptionLabel?: string;
  allowOtherUnits?: boolean;
  defaultExpanded?: boolean;
  testId?: string;
}

export function SmartMemberPicker({
  label,
  helperText,
  unitId,
  dutyRoleName,
  requiredSkills,
  date,
  serviceName,
  eventType,
  selectedUserId,
  selectedUserName,
  onSelect,
  members,
  memberDetailsByUid,
  rosterEntries,
  availabilityRecords: availabilityRecordsProp,
  excludeEntryId,
  excludeUserId,
  emptyOptionLabel = 'Unassigned (open slot)',
  allowOtherUnits = false,
  defaultExpanded = false,
  testId,
}: SmartMemberPickerProps) {
  const {
    memberAvailability: contextAvailability,
    profile,
    trainingCompetencies,
    memberTrainingProgress,
  } = useAuth();
  const effectiveAvailability = availabilityRecordsProp ?? contextAvailability;
  const effectiveDutyRole = dutyRoleName || requiredSkills[0] || label;
  const isLeaderViewer =
    profile?.role === 'unit_head' ||
    profile?.role === 'hod' ||
    profile?.role === 'admin';

  const [expanded, setExpanded] = useState(defaultExpanded);
  const [search, setSearch] = useState('');
  const [showOtherUnits, setShowOtherUnits] = useState(false);
  // Default: show ONLY available (or unset) members; leaders can toggle to reveal tentative/unavailable
  const [onlyAvailable, setOnlyAvailable] = useState(true);

  const candidates = useMemo(
    () =>
      evaluateMemberCandidatesForRole({
        unitId,
        requiredSkills,
        date,
        serviceName,
        eventType,
        members,
        memberDetailsByUid,
        rosterEntries,
        availabilityRecords: effectiveAvailability,
        excludeEntryId,
        excludeUserId,
        includeOtherUnits: allowOtherUnits && showOtherUnits,
      }),
    [
      unitId,
      requiredSkills,
      date,
      serviceName,
      eventType,
      members,
      memberDetailsByUid,
      rosterEntries,
      effectiveAvailability,
      excludeEntryId,
      excludeUserId,
      allowOtherUnits,
      showOtherUnits,
    ],
  );

  const hiddenByAvailabilityCount = useMemo(
    () =>
      candidates.filter(
        (c) =>
          c.calendarAvailability === 'tentative' ||
          c.calendarAvailability === 'unavailable',
      ).length,
    [candidates],
  );

  const filteredCandidates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return candidates.filter((c) => {
      if (
        onlyAvailable &&
        c.member.uid !== selectedUserId &&
        (c.calendarAvailability === 'tentative' ||
          c.calendarAvailability === 'unavailable')
      ) {
        return false;
      }
      if (!q) return true;
      const unitLabel = getUnitName(c.member.unitId).toLowerCase();
      return (
        c.member.displayName.toLowerCase().includes(q) ||
        unitLabel.includes(q) ||
        c.skills.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [candidates, search, onlyAvailable, selectedUserId]);

  const selectedCandidate = useMemo(
    () => candidates.find((c) => c.member.uid === selectedUserId) ?? null,
    [candidates, selectedUserId],
  );

  const selectedTrainingBadge = useMemo(() => {
    if (!selectedCandidate) return null;
    return resolveMemberTrainingLevelForRole(
      selectedCandidate.member.uid,
      unitId,
      effectiveDutyRole,
      trainingCompetencies,
      memberTrainingProgress,
    );
  }, [
    effectiveDutyRole,
    memberTrainingProgress,
    selectedCandidate,
    trainingCompetencies,
    unitId,
  ]);

  const displayName =
    selectedCandidate?.member.displayName ||
    selectedUserName ||
    emptyOptionLabel;

  const hasSelectedWarning =
    selectedCandidate?.isDoubleBooked ||
    selectedCandidate?.calendarAvailability === 'unavailable' ||
    selectedCandidate?.calendarAvailability === 'tentative';

  return (
    <div className="space-y-1.5" data-testid={testId}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-[#0A0A0A]">{label}</span>
        {requiredSkills.length > 0 && (
          <span className="text-[11px] font-semibold text-[#5C5C5C] truncate">
            Matches: {requiredSkills.join(', ')}
          </span>
        )}
      </div>

      {/* Trigger summary button */}
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className={`w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors ${
          selectedCandidate?.isDoubleBooked ||
          selectedCandidate?.calendarAvailability === 'unavailable'
            ? 'bg-[#FEF2F2] border-[#DC2626]/40 text-[#0A0A0A]'
            : selectedCandidate?.calendarAvailability === 'tentative'
              ? 'bg-[#FFFBEB] border-[#D97706]/40 text-[#0A0A0A]'
              : 'bg-white border-black/15 hover:border-black/35 text-[#0A0A0A]'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {selectedUserId && selectedCandidate ? (
            <Avatar
              name={selectedCandidate.member.displayName}
              src={selectedCandidate.member.photoURL}
              size="sm"
            />
          ) : (
            <span className="w-7 h-7 rounded-full bg-[#F2F2EC] text-[#5C5C5C] inline-flex items-center justify-center shrink-0">
              <UserMinus className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-sm font-bold text-[#0A0A0A] truncate">
                {displayName}
              </span>
              {selectedTrainingBadge && (
                <span
                  data-testid="picker-selected-training-level"
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    TRAINING_LEVEL_META[selectedTrainingBadge.level].badgeClass
                  }`}
                >
                  <GraduationCap className="w-2.5 h-2.5" aria-hidden="true" />
                  {selectedTrainingBadge.label}
                </span>
              )}
              {selectedCandidate?.hasSkillMatch && (
                <span className="px-2 py-0.5 rounded-full bg-[#FFF4CC] text-[#0A0A0A] text-[10px] font-bold">
                  Skill match
                </span>
              )}
              {selectedCandidate?.calendarAvailability === 'unavailable' && (
                <span className="px-2 py-0.5 rounded-full bg-[#FEE2E2] text-[#991B1B] text-[10px] font-bold inline-flex items-center gap-1">
                  <XCircle className="w-2.5 h-2.5" aria-hidden="true" />
                  Marked unavailable
                </span>
              )}
              {selectedCandidate?.calendarAvailability === 'tentative' && (
                <span className="px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#78350F] text-[10px] font-bold inline-flex items-center gap-1">
                  <HelpCircle className="w-2.5 h-2.5" aria-hidden="true" />
                  Tentative
                </span>
              )}
              {selectedCandidate?.isDoubleBooked && (
                <span className="px-2 py-0.5 rounded-full bg-[#FEE2E2] text-[#991B1B] text-[10px] font-bold inline-flex items-center gap-1">
                  <AlertTriangle className="w-2.5 h-2.5" aria-hidden="true" />
                  Double-booked
                </span>
              )}
            </div>
            {selectedCandidate && (
              <p className="text-[11px] font-medium text-[#5C5C5C] tabular-nums">
                {getUnitName(selectedCandidate.member.unitId)} ·{' '}
                {selectedCandidate.recentDutyCount}{' '}
                {selectedCandidate.recentDutyCount === 1 ? 'duty' : 'duties'} in 30d
              </p>
            )}
          </div>
        </div>
        <span className="text-[#5C5C5C] shrink-0">
          {expanded ? (
            <ChevronUp className="w-4 h-4" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4" aria-hidden="true" />
          )}
        </span>
      </button>

      {/* Selected member availability warning reason (leader-only) */}
      {hasSelectedWarning &&
        isLeaderViewer &&
        selectedCandidate?.availabilityReason && (
          <div className="rounded-lg bg-[#FFFBEB] border border-[#FDE68A] px-2.5 py-1.5 text-[11px] font-semibold text-[#92400E] flex items-center gap-1.5">
            <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>
              Member note: “{selectedCandidate.availabilityReason}”
            </span>
          </div>
        )}

      {helperText && !expanded && (
        <p className="text-[11px] font-medium text-[#5C5C5C]">{helperText}</p>
      )}

      {expanded && (
        <div className="rounded-2xl border border-black/10 bg-[#FAFAF7] p-2.5 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[120px]">
              <Search
                className="w-3.5 h-3.5 text-[#5C5C5C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search member or skill..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-white border border-black/10 text-xs font-medium text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
              />
            </div>

            {hiddenByAvailabilityCount > 0 && (
              <button
                type="button"
                data-testid="toggle-unavailable-members"
                onClick={() => setOnlyAvailable((v) => !v)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold max-w-full transition-colors ${
                  onlyAvailable
                    ? 'bg-[#DCFCE7] text-[#14532D] border border-[#86EFAC] hover:bg-[#BBF7D0]'
                    : 'bg-[#0A0A0A] text-[#FFC20E]'
                }`}
              >
                {onlyAvailable
                  ? `Show tentative & unavailable (${hiddenByAvailabilityCount})`
                  : 'Only available'}
              </button>
            )}

            {allowOtherUnits && (
              <button
                type="button"
                onClick={() => setShowOtherUnits((v) => !v)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 transition-colors ${
                  showOtherUnits
                    ? 'bg-[#0A0A0A] text-[#FFC20E]'
                    : 'bg-white border border-black/10 text-[#0A0A0A] hover:bg-black/5'
                }`}
              >
                {showOtherUnits ? 'All units' : 'Unit only'}
              </button>
            )}
          </div>

          <div className="max-h-60 overflow-y-auto space-y-1.5 pr-0.5">
            {/* Empty / Unassigned option */}
            <button
              type="button"
              onClick={() => {
                onSelect('', emptyOptionLabel.startsWith('Unassigned') ? 'Unassigned' : '');
                setExpanded(false);
              }}
              className={`w-full px-3 py-2 rounded-xl text-left flex items-center justify-between gap-2 transition-colors border ${
                !selectedUserId
                  ? 'bg-[#FFF4CC] border-[#FFC20E] text-[#0A0A0A]'
                  : 'bg-white border-black/5 hover:border-black/20 text-[#5C5C5C]'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <UserMinus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="text-xs font-bold truncate">{emptyOptionLabel}</span>
              </div>
              {!selectedUserId && (
                <Check className="w-4 h-4 text-[#0A0A0A] shrink-0" aria-hidden="true" />
              )}
            </button>

            {filteredCandidates.length === 0 ? (
              <p className="text-xs font-medium text-[#5C5C5C] text-center py-4">
                {onlyAvailable && hiddenByAvailabilityCount > 0
                  ? `No available members match. ${hiddenByAvailabilityCount} tentative or unavailable member(s) are hidden.`
                  : 'No matching members found in this unit.'}
              </p>
            ) : (
              filteredCandidates.map((candidate) => {
                const isSelected = selectedUserId === candidate.member.uid;
                const unitLabel = getUnitName(candidate.member.unitId);
                const isCalendarUnavailable =
                  candidate.calendarAvailability === 'unavailable';
                const isCalendarTentative =
                  candidate.calendarAvailability === 'tentative';
                const candidateTraining = resolveMemberTrainingLevelForRole(
                  candidate.member.uid,
                  unitId,
                  effectiveDutyRole,
                  trainingCompetencies,
                  memberTrainingProgress,
                );

                return (
                  <button
                    key={candidate.member.uid}
                    type="button"
                    onClick={() => {
                      onSelect(candidate.member.uid, candidate.member.displayName);
                      setExpanded(false);
                    }}
                    className={`w-full p-2.5 rounded-xl text-left transition-colors border ${
                      isSelected
                        ? 'bg-[#FFF4CC] border-[#0A0A0A]'
                        : isCalendarUnavailable
                          ? 'bg-[#FEF2F2]/70 border-[#FECACA] hover:border-[#DC2626]'
                          : isCalendarTentative
                            ? 'bg-[#FFFBEB]/80 border-[#FDE68A] hover:border-[#D97706]'
                            : candidate.hasSkillMatch && !candidate.isDoubleBooked
                              ? 'bg-white border-[#FFC20E]/70 hover:border-[#0A0A0A]'
                              : 'bg-white border-black/8 hover:border-black/25'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar
                          name={candidate.member.displayName}
                          src={candidate.member.photoURL}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-extrabold text-[#0A0A0A] truncate">
                              {candidate.member.displayName}
                            </span>
                            <span className="text-[10px] font-semibold text-[#5C5C5C]">
                              {unitLabel}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap mt-1">
                            {candidateTraining && (
                              <span
                                data-testid={`picker-candidate-training-${candidate.member.uid}`}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  TRAINING_LEVEL_META[candidateTraining.level].badgeClass
                                }`}
                              >
                                <GraduationCap className="w-2.5 h-2.5" aria-hidden="true" />
                                {candidateTraining.label}
                              </span>
                            )}
                            {isCalendarUnavailable ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FEE2E2] text-[#991B1B] text-[10px] font-bold">
                                <XCircle className="w-2.5 h-2.5" aria-hidden="true" />
                                Unavailable
                              </span>
                            ) : isCalendarTentative ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#78350F] text-[10px] font-bold">
                                <HelpCircle className="w-2.5 h-2.5" aria-hidden="true" />
                                Tentative
                              </span>
                            ) : candidate.availability === 'available' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#DCFCE7] text-[#14532D] text-[10px] font-bold">
                                <CheckCircle2 className="w-2.5 h-2.5" aria-hidden="true" />
                                Available
                              </span>
                            ) : null}

                            {candidate.availability === 'double_booked' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FEE2E2] text-[#991B1B] text-[10px] font-bold">
                                <AlertTriangle className="w-2.5 h-2.5" aria-hidden="true" />
                                Double-booked ({candidate.doubleBookedRoles.join(', ')})
                              </span>
                            )}
                            {candidate.availability === 'unconfirmed' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#78350F] text-[10px] font-bold">
                                Awaiting unit confirmation
                              </span>
                            )}
                            <span className="px-2 py-0.5 rounded-full bg-[#F2F2EC] text-[#0A0A0A] text-[10px] font-semibold tabular-nums">
                              {candidate.recentDutyCount}{' '}
                              {candidate.recentDutyCount === 1 ? 'duty' : 'duties'} / 30d
                            </span>
                          </div>
                        </div>
                      </div>

                      {isSelected && (
                        <span className="w-5 h-5 rounded-full bg-[#0A0A0A] text-[#FFC20E] inline-flex items-center justify-center shrink-0 mt-0.5">
                          <Check className="w-3 h-3" aria-hidden="true" />
                        </span>
                      )}
                    </div>

                    {/* Leader-only availability reason */}
                    {isLeaderViewer && candidate.availabilityReason && (
                      <p className="mt-1.5 pl-9 text-[11px] font-medium text-[#92400E] flex items-center gap-1">
                        <Lock className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">
                          Reason: “{candidate.availabilityReason}”
                        </span>
                      </p>
                    )}

                    {candidate.skills.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-2 pl-9">
                        {candidate.skills.map((skill) => {
                          const isMatch = candidate.matchingSkills.includes(skill);
                          return (
                            <span
                              key={skill}
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold inline-flex items-center gap-1 ${
                                isMatch
                                  ? 'bg-[#FFC20E] text-[#0A0A0A] font-bold'
                                  : 'bg-[#F2F2EC] text-[#5C5C5C]'
                              }`}
                            >
                              {isMatch && (
                                <UserCheck className="w-2.5 h-2.5" aria-hidden="true" />
                              )}
                              {skill}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

