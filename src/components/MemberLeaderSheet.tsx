import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  Cake,
  CalendarClock,
  CheckCircle2,
  GraduationCap,
  Home,
  Lock,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  Avatar,
  BottomSheet,
  Button,
  Chip,
  ProgressBar,
  UnitBadge,
} from './ui';
import { formatBirthdayLabel } from '../domain/memberDetails';
import { ROLE_LABELS, getUnitName } from '../domain/permissions';
import { formatTime12Hour } from '../domain/schedule';
import type {
  LeaderMemberNote,
  MemberDetails,
  MinistryUnit,
  RosterEntry,
  TaskItem,
  UnitSlug,
  UserProfile,
} from '../types/synergy';

interface MemberLeaderSheetProps {
  open: boolean;
  onClose: () => void;
  member: UserProfile | null;
  memberDetails?: MemberDetails | null;
  units: MinistryUnit[];
  rosterEntries: RosterEntry[];
  tasks: TaskItem[];
  notes: LeaderMemberNote[];
  onAddNote: (input: {
    memberId: string;
    unitId: UnitSlug;
    content: string;
  }) => Promise<boolean>;
  onDeleteNote: (noteId: string) => Promise<void>;
}

export function MemberLeaderSheet({
  open,
  onClose,
  member,
  memberDetails,
  units,
  rosterEntries,
  tasks,
  notes,
  onAddNote,
  onDeleteNote,
}: MemberLeaderSheetProps) {
  const [noteDraft, setNoteDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  const memberDuties = useMemo(() => {
    if (!member) return [];
    return rosterEntries
      .filter((r) => r.assignedUserId === member.uid)
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [member, rosterEntries]);

  const memberTasks = useMemo(() => {
    if (!member) return [];
    return tasks.filter((t) => t.assignedUserId === member.uid);
  }, [member, tasks]);

  const memberNotes = useMemo(() => {
    if (!member) return [];
    return notes
      .filter((n) => n.memberId === member.uid)
      .sort((a, b) => {
        const aStr = typeof a.createdAt === 'string' ? a.createdAt : '';
        const bStr = typeof b.createdAt === 'string' ? b.createdAt : '';
        return bStr.localeCompare(aStr);
      });
  }, [member, notes]);

  if (!member) return null;

  const doneCount = memberTasks.filter((t) => t.done).length;
  const totalCount = memberTasks.length;
  const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;
  const unitName = getUnitName(member.unitId, units);

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteDraft.trim() || !member.unitId) return;
    setSavingNote(true);
    try {
      const ok = await onAddNote({
        memberId: member.uid,
        unitId: member.unitId,
        content: noteDraft.trim(),
      });
      if (ok) {
        setNoteDraft('');
      }
    } finally {
      setSavingNote(false);
    }
  };

  const birthdayText = memberDetails
    ? formatBirthdayLabel(memberDetails, { includeYear: true })
    : 'Not set';

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      size="lg"
      title={member.displayName}
      subtitle={`${ROLE_LABELS[member.role]} · ${member.memberCode}`}
      icon={<Avatar name={member.displayName} src={member.photoURL} size="sm" />}
    >
      <div className="space-y-5" data-testid="member-leader-sheet">
        {/* Unit & Status Summary */}
        <div className="flex flex-wrap items-center gap-2">
          <UnitBadge unitId={member.unitId} label={unitName} />
          <Chip
            tone={member.unitConfirmed === false ? 'warning' : 'success'}
            icon={<CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />}
          >
            {member.unitConfirmed === false ? 'Awaiting confirmation' : 'Confirmed member'}
          </Chip>
          {memberDetails?.memberType === 'student' && (
            <Chip
              tone="accent"
              icon={<GraduationCap className="w-3.5 h-3.5" aria-hidden="true" />}
            >
              Student
            </Chip>
          )}
          {memberDetails?.memberType === 'professional' && (
            <Chip
              tone="neutral"
              icon={<Briefcase className="w-3.5 h-3.5" aria-hidden="true" />}
            >
              Professional
            </Chip>
          )}
        </div>

        {/* Private Member Personal Details (Leader-only) */}
        <div
          className="rounded-2xl bg-[#FAFAF7] border border-[#0A0A0A]/[0.06] p-4 space-y-3"
          data-testid="leader-sheet-member-details"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#5C5C5C]">
              About member
            </h3>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5C5C5C]">
              <Lock className="w-3 h-3" aria-hidden="true" />
              Leader view
            </span>
          </div>

          {!memberDetails ? (
            <p className="text-xs text-[#5C5C5C]">
              No personal details recorded yet for {member.displayName}.
            </p>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl bg-white px-3 py-2.5 border border-[#0A0A0A]/[0.05] flex items-center gap-2">
                  <Cake className="w-3.5 h-3.5 text-[#0A0A0A] shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#5C5C5C]">
                      Birthday
                    </p>
                    <p className="font-bold text-[#0A0A0A] truncate">{birthdayText}</p>
                  </div>
                </div>

                {memberDetails.memberType === 'student' && (
                  <div className="rounded-xl bg-white px-3 py-2.5 border border-[#0A0A0A]/[0.05] flex items-center gap-2">
                    <Home className="w-3.5 h-3.5 text-[#0A0A0A] shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[#5C5C5C]">
                        Hostel / residence
                      </p>
                      <p className="font-bold text-[#0A0A0A] truncate">
                        {memberDetails.hostel || 'Not set'}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {memberDetails.memberType === 'student' &&
                (memberDetails.academicDepartment ||
                  memberDetails.course ||
                  memberDetails.level) && (
                  <div className="rounded-xl bg-white px-3.5 py-2.5 border border-[#0A0A0A]/[0.05] text-xs space-y-1">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#5C5C5C]">
                      Academic details
                    </p>
                    <p className="font-bold text-[#0A0A0A]">
                      {memberDetails.course || 'Course not set'}
                      {memberDetails.level ? ` · ${memberDetails.level}` : ''}
                    </p>
                    {memberDetails.academicDepartment && (
                      <p className="text-[#5C5C5C]">{memberDetails.academicDepartment}</p>
                    )}
                  </div>
                )}

              {memberDetails.skills.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#5C5C5C]">
                    Skills
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {memberDetails.skills.map((skill) => (
                      <span
                        key={skill}
                        className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#FFF4CC] text-[#0A0A0A] border border-[#FFC20E]/50"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {memberDetails.hobbies.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#5C5C5C]">
                    Hobbies &amp; interests
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {memberDetails.hobbies.map((hobby) => (
                      <span
                        key={hobby}
                        className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold bg-white text-[#5C5C5C] border border-[#0A0A0A]/10"
                      >
                        {hobby}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Checklist Progress (Factual & respectful, no public ranking) */}
        <div className="rounded-2xl bg-[#FAFAF7] border border-[#0A0A0A]/[0.06] p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-extrabold text-[#0A0A0A]">Checklist completion</p>
              <p className="text-[11px] text-[#5C5C5C]">
                {totalCount === 0
                  ? 'No preparation steps assigned yet.'
                  : `${doneCount} of ${totalCount} preparation steps completed`}
              </p>
            </div>
            <span className="text-base font-extrabold tabular-nums text-[#0A0A0A]">
              {totalCount === 0 ? '—' : `${pct}%`}
            </span>
          </div>
          {totalCount > 0 && (
            <ProgressBar
              value={pct}
              ariaLabel={`${member.displayName} checklist completion`}
              height="sm"
              completeGreen
              unitId={member.unitId}
            />
          )}
        </div>

        {/* Upcoming Duties */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#5C5C5C]">
              Scheduled duties ({memberDuties.length})
            </h3>
          </div>

          {memberDuties.length === 0 ? (
            <p className="text-xs text-[#5C5C5C] rounded-xl bg-[#FAFAF7] px-3.5 py-3">
              No upcoming roster duties assigned yet.
            </p>
          ) : (
            <div className="space-y-2">
              {memberDuties.map((duty) => (
                <div
                  key={duty.id}
                  className="rounded-xl bg-white border border-[#0A0A0A]/[0.08] px-3.5 py-3 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#0A0A0A] leading-snug">
                      {duty.dutyRole}
                    </p>
                    <p className="text-xs text-[#5C5C5C] mt-0.5">
                      {duty.serviceName} · <span className="font-mono tabular-nums">{duty.date}</span>
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-mono font-semibold text-[#0A0A0A] bg-[#FFF4CC] px-2.5 py-1 rounded-full shrink-0">
                    <CalendarClock className="w-3 h-3" aria-hidden="true" />
                    {formatTime12Hour(duty.setupTime)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Private Leader Notes (Strict: Leaders only) */}
        <div className="space-y-3 pt-2 border-t border-[#0A0A0A]/[0.08]">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-[#0A0A0A]">Leader notes</h3>
              <p className="text-[11px] text-[#5C5C5C]">
                Private coaching and handover notes. Never shown to members.
              </p>
            </div>
            <Chip
              tone="dark"
              icon={<Lock className="w-3 h-3" aria-hidden="true" />}
              className="text-[10px] py-0.5 px-2.5"
            >
              Leaders only
            </Chip>
          </div>

          {member.unitId && (
            <form onSubmit={handleSaveNote} className="space-y-2.5">
              <label htmlFor="leader-note-input" className="sr-only">
                Add a private leader note for {member.displayName}
              </label>
              <textarea
                id="leader-note-input"
                rows={2}
                maxLength={1000}
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="Add a factual, encouraging note (e.g. ready to lead Sunday desk check)..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A] resize-none"
              />
              <div className="flex justify-end">
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  loading={savingNote}
                  loadingLabel="Saving..."
                  disabled={noteDraft.trim().length < 2}
                  data-testid="save-leader-note-btn"
                  leftIcon={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
                >
                  Add note
                </Button>
              </div>
            </form>
          )}

          {memberNotes.length === 0 ? (
            <p className="text-xs text-[#5C5C5C] rounded-xl bg-[#FAFAF7] px-3.5 py-3">
              No leader notes recorded yet for {member.displayName}.
            </p>
          ) : (
            <div className="space-y-2">
              {memberNotes.map((note) => (
                <div
                  key={note.id}
                  data-testid={`leader-note-${note.id}`}
                  className="rounded-xl bg-[#FAFAF7] border border-[#0A0A0A]/[0.07] p-3.5 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm text-[#0A0A0A] leading-relaxed">{note.content}</p>
                    <p className="text-[11px] text-[#5C5C5C]">
                      {note.authorName} ·{' '}
                      <span className="font-mono tabular-nums">
                        {typeof note.createdAt === 'string'
                          ? note.createdAt.slice(0, 10)
                          : 'Recently'}
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onDeleteNote(note.id)}
                    aria-label="Delete leader note"
                    className="min-h-[34px] min-w-[34px] rounded-full flex items-center justify-center text-[#5C5C5C] hover:text-[#991B1B] hover:bg-[#FEE2E2]/60 shrink-0 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </BottomSheet>
  );
}
