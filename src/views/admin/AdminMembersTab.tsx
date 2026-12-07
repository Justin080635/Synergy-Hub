import React, { useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  Cake,
  Download,
  Eye,
  GraduationCap,
  Mail,
  RotateCcw,
  Search,
  UserCheck,
  UserPlus,
  UserX,
} from 'lucide-react';
import { BirthdaysThisMonthCard } from '../../components/BirthdaysThisMonthCard';
import { MemberLeaderSheet } from '../../components/MemberLeaderSheet';
import {
  Avatar,
  BottomSheet,
  Button,
  Card,
  Chip,
  EmptyState,
  UnitBadge,
} from '../../components/ui';
import { useAuth, type InviteMemberInput } from '../../context/AuthContext';
import {
  MONTH_NAMES,
  buildMembersCsv,
  collectDistinctHostels,
  collectDistinctSkills,
  filterMembersWithDetails,
  formatBirthdayLabel,
} from '../../domain/memberDetails';
import {
  CANONICAL_ROLES,
  ROLE_LABELS,
  canAssignRole,
  canConfirmNewMember,
  canDeactivateMember,
  getUnitName,
} from '../../domain/permissions';
import type {
  AssignableUnitId,
  UnitSlug,
  UserProfile,
  UserRole,
} from '../../types/synergy';

interface AdminMembersTabProps {
  initialInviteOpen?: boolean;
}

export function AdminMembersTab({ initialInviteOpen = false }: AdminMembersTabProps) {
  const {
    profile,
    units,
    directory,
    memberDetailsByUid,
    rosterEntries,
    tasks,
    leaderNotes,
    invites,
    updateMemberAccess,
    confirmOrReassignMemberUnit,
    inviteOrAddMember,
    toggleMemberActive,
    addLeaderMemberNote,
    deleteLeaderMemberNote,
    notify,
  } = useAuth();

  if (!profile) return null;

  const isAdmin = profile.role === 'admin';
  const isUnitHead = profile.role === 'unit_head';
  const [searchQuery, setSearchQuery] = useState('');
  const [unitFilter, setUnitFilter] = useState<string>(
    isUnitHead && profile.unitId ? profile.unitId : 'all',
  );
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [memberTypeFilter, setMemberTypeFilter] = useState<'all' | 'student' | 'professional'>('all');
  const [hostelFilter, setHostelFilter] = useState<string>('all');
  const [skillFilter, setSkillFilter] = useState<string>('all');
  const [birthdayMonthFilter, setBirthdayMonthFilter] = useState<number>(0);
  const [selectedMember, setSelectedMember] = useState<UserProfile | null>(null);

  const [inviteOpen, setInviteOpen] = useState(initialInviteOpen && isAdmin);
  const [inviteSaving, setInviteSaving] = useState(false);
  const [inviteForm, setInviteForm] = useState<InviteMemberInput>({
    displayName: '',
    email: '',
    role: 'member',
    unitId: 'console',
  });

  // Track pending inline edits per user
  const [drafts, setDrafts] = useState<
    Record<string, { role: UserRole; unitId: AssignableUnitId }>
  >({});
  const [savingUid, setSavingUid] = useState<string | null>(null);
  const [pendingUnitDrafts, setPendingUnitDrafts] = useState<Record<string, UnitSlug>>({});
  const [confirmingUid, setConfirmingUid] = useState<string | null>(null);

  useEffect(() => {
    if (initialInviteOpen && isAdmin) {
      setInviteOpen(true);
    }
  }, [initialInviteOpen, isAdmin]);

  const pendingNewMembers = useMemo(
    () =>
      directory.filter(
        (m) =>
          m.role === 'member' &&
          m.unitConfirmed === false &&
          canConfirmNewMember(profile.role, profile.unitId, m.unitId, m.role),
      ),
    [directory, profile.role, profile.unitId],
  );

  const scopedDirectory = useMemo(
    () =>
      isUnitHead && profile.unitId
        ? directory.filter((m) => m.unitId === profile.unitId)
        : directory,
    [directory, isUnitHead, profile.unitId],
  );

  const distinctHostels = useMemo(
    () => collectDistinctHostels(scopedDirectory, memberDetailsByUid),
    [memberDetailsByUid, scopedDirectory],
  );

  const distinctSkills = useMemo(
    () => collectDistinctSkills(scopedDirectory, memberDetailsByUid),
    [memberDetailsByUid, scopedDirectory],
  );

  const filteredMembers = useMemo(
    () =>
      filterMembersWithDetails(
        scopedDirectory,
        memberDetailsByUid,
        {
          searchQuery,
          unitFilter: isUnitHead && profile.unitId ? profile.unitId : unitFilter,
          statusFilter,
          memberTypeFilter,
          hostelFilter,
          skillFilter,
          birthdayMonthFilter,
        },
        { role: profile.role, unitId: profile.unitId },
      ),
    [
      birthdayMonthFilter,
      hostelFilter,
      isUnitHead,
      memberDetailsByUid,
      memberTypeFilter,
      profile.role,
      profile.unitId,
      scopedDirectory,
      searchQuery,
      skillFilter,
      statusFilter,
      unitFilter,
    ],
  );

  const hasActiveFilters = Boolean(
    searchQuery.trim() ||
      (!isUnitHead && unitFilter !== 'all') ||
      statusFilter !== 'all' ||
      memberTypeFilter !== 'all' ||
      hostelFilter !== 'all' ||
      skillFilter !== 'all' ||
      birthdayMonthFilter > 0,
  );

  const handleResetFilters = () => {
    setSearchQuery('');
    if (!isUnitHead) setUnitFilter('all');
    setStatusFilter('all');
    setMemberTypeFilter('all');
    setHostelFilter('all');
    setSkillFilter('all');
    setBirthdayMonthFilter(0);
  };

  const handleExportCsv = () => {
    const csv = buildMembersCsv(filteredMembers, memberDetailsByUid, units);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `synergy-hub-members-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    notify(
      'success',
      `Exported ${filteredMembers.length} ${filteredMembers.length === 1 ? 'member' : 'members'} to CSV.`,
    );
  };

  const handleConfirmPending = async (uid: string, targetUnit: UnitSlug) => {
    setConfirmingUid(uid);
    try {
      await confirmOrReassignMemberUnit(uid, targetUnit);
    } finally {
      setConfirmingUid(null);
    }
  };

  const getDraft = (m: UserProfile) =>
    drafts[m.uid] ?? { role: m.role, unitId: m.unitId };

  const setMemberDraft = (
    m: UserProfile,
    patch: Partial<{ role: UserRole; unitId: AssignableUnitId }>,
  ) => {
    const curr = getDraft(m);
    setDrafts((prev) => ({
      ...prev,
      [m.uid]: { ...curr, ...patch },
    }));
  };

  const handleSaveRow = async (m: UserProfile) => {
    const draft = getDraft(m);
    setSavingUid(m.uid);
    try {
      await updateMemberAccess(m.uid, draft);
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[m.uid];
        return next;
      });
    } finally {
      setSavingUid(null);
    }
  };

  const handleSubmitInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteSaving(true);
    try {
      const ok = await inviteOrAddMember(inviteForm);
      if (ok) {
        setInviteOpen(false);
        setInviteForm({
          displayName: '',
          email: '',
          role: 'member',
          unitId: 'console',
        });
      }
    } finally {
      setInviteSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Admin-only Primary Yellow CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-lg font-extrabold text-[#0A0A0A]">
            {isUnitHead ? 'New members & unit directory' : 'Member management'}
          </h3>
          <p className="text-xs text-[#5C5C5C] mt-0.5">
            {isAdmin
              ? 'Confirm new volunteers, add or invite accounts, assign units and roles, or deactivate accounts.'
              : isUnitHead
                ? `Confirm or reassign new members joining ${getUnitName(profile.unitId, units)}.`
                : 'Confirm new volunteers and assign units and Member / Unit Head roles across the department.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outlined"
            size="sm"
            data-testid="export-members-csv-btn"
            onClick={handleExportCsv}
            disabled={filteredMembers.length === 0}
            leftIcon={<Download className="w-4 h-4" aria-hidden="true" />}
          >
            Export CSV ({filteredMembers.length})
          </Button>
          {isAdmin && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => setInviteOpen(true)}
              leftIcon={<UserPlus className="w-4 h-4" aria-hidden="true" />}
            >
              Add or invite member
            </Button>
          )}
        </div>
      </div>

      {/* Birthdays This Month (Unit-scoped for Unit Head, All units for HOD/Admin) */}
      <BirthdaysThisMonthCard
        members={scopedDirectory}
        memberDetailsByUid={memberDetailsByUid}
        units={units}
        showUnit={!isUnitHead}
        subheading={
          isUnitHead
            ? `Celebrating ${getUnitName(profile.unitId, units)} members this month`
            : 'Celebrating Technical Team members across all four units'
        }
        onSelectMember={setSelectedMember}
        testId="admin-birthdays-card"
      />

      {/* New Members Confirmation Queue */}
      <Card
        padding="md"
        data-testid="members-tab-new-members"
        className={
          pendingNewMembers.length > 0
            ? 'border border-[#FFC20E]/60 bg-[#FFFDF5] space-y-4'
            : 'space-y-2'
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-full bg-[#FFC20E] text-[#0A0A0A] flex items-center justify-center shrink-0">
              <UserCheck className="w-4 h-4" aria-hidden="true" />
            </span>
            <div>
              <h4 className="text-sm font-extrabold text-[#0A0A0A]">
                New members awaiting confirmation
              </h4>
              <p className="text-xs text-[#5C5C5C]">
                Until confirmed, new volunteers can view general schedules, SOPs, and Sync, but not unit rosters or KPIs.
              </p>
            </div>
          </div>
          <Chip tone={pendingNewMembers.length > 0 ? 'yellow' : 'success'}>
            {pendingNewMembers.length > 0
              ? `${pendingNewMembers.length} pending`
              : 'All caught up'}
          </Chip>
        </div>

        {pendingNewMembers.length > 0 && (
          <ul className="divide-y divide-[#0A0A0A]/[0.06]">
            {pendingNewMembers.map((member) => {
              const selectedUnit =
                pendingUnitDrafts[member.uid] ?? (member.unitId || 'console');
              const isReassigning =
                Boolean(member.unitId) && selectedUnit !== member.unitId;
              return (
                <li
                  key={member.uid}
                  className="py-3 first:pt-1 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar
                      name={member.displayName}
                      src={member.photoURL}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-[#0A0A0A] truncate">
                        {member.displayName}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 mt-0.5">
                        <UnitBadge
                          unitId={member.unitId}
                          label={getUnitName(member.unitId, units)}
                          size="sm"
                        />
                        <span className="text-xs font-mono tabular-nums text-[#5C5C5C]">
                          {member.memberCode}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <select
                      aria-label={`Confirm unit for ${member.displayName}`}
                      value={selectedUnit}
                      onChange={(e) =>
                        setPendingUnitDrafts((prev) => ({
                          ...prev,
                          [member.uid]: e.target.value as UnitSlug,
                        }))
                      }
                      className="min-h-[38px] px-3 py-1 rounded-xl border border-[#0A0A0A]/15 bg-white text-xs font-semibold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                    >
                      {units.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                    </select>
                    <Button
                      variant="primary"
                      size="sm"
                      loading={confirmingUid === member.uid}
                      loadingLabel="Confirming..."
                      onClick={() =>
                        void handleConfirmPending(member.uid, selectedUnit)
                      }
                    >
                      {isReassigning ? 'Reassign & confirm' : 'Confirm'}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {/* Filters */}
      <Card padding="sm" className="space-y-3" data-testid="admin-members-filters">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-[#5C5C5C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              data-testid="admin-members-search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, code, course, hostel, skill, or hobby..."
              aria-label="Search members"
              className="w-full min-h-[42px] pl-10 pr-4 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] placeholder:text-[#5C5C5C]/70 focus:outline-none focus:border-[#0A0A0A]"
            />
          </div>

          {!isUnitHead && (
            <select
              aria-label="Filter members by unit"
              data-testid="filter-unit"
              value={unitFilter}
              onChange={(e) => setUnitFilter(e.target.value)}
              className="min-h-[42px] pl-3.5 pr-8 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-xs font-semibold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
            >
              <option value="all">All units</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          )}

          <select
            aria-label="Filter members by account status"
            data-testid="filter-status"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')
            }
            className="min-h-[42px] pl-3.5 pr-8 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-xs font-semibold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
          >
            <option value="all">All statuses</option>
            <option value="active">Active only</option>
            <option value="inactive">Deactivated</option>
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <select
            aria-label="Filter members by student or professional"
            data-testid="filter-member-type"
            value={memberTypeFilter}
            onChange={(e) =>
              setMemberTypeFilter(
                e.target.value as 'all' | 'student' | 'professional',
              )
            }
            className="min-h-[40px] pl-3 pr-7 py-1.5 rounded-xl border border-[#0A0A0A]/15 bg-[#FAFAF7] text-xs font-semibold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
          >
            <option value="all">All life stages</option>
            <option value="student">Student</option>
            <option value="professional">Professional</option>
          </select>

          <select
            aria-label="Filter members by hostel"
            data-testid="filter-hostel"
            value={hostelFilter}
            onChange={(e) => setHostelFilter(e.target.value)}
            className="min-h-[40px] pl-3 pr-7 py-1.5 rounded-xl border border-[#0A0A0A]/15 bg-[#FAFAF7] text-xs font-semibold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
          >
            <option value="all">All hostels</option>
            {distinctHostels.map((hostel) => (
              <option key={hostel} value={hostel}>
                {hostel}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter members by skill"
            data-testid="filter-skill"
            value={skillFilter}
            onChange={(e) => setSkillFilter(e.target.value)}
            className="min-h-[40px] pl-3 pr-7 py-1.5 rounded-xl border border-[#0A0A0A]/15 bg-[#FAFAF7] text-xs font-semibold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
          >
            <option value="all">All skills</option>
            {distinctSkills.map((skill) => (
              <option key={skill} value={skill}>
                {skill}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter members by birthday month"
            data-testid="filter-birthday-month"
            value={birthdayMonthFilter}
            onChange={(e) => setBirthdayMonthFilter(Number(e.target.value))}
            className="min-h-[40px] pl-3 pr-7 py-1.5 rounded-xl border border-[#0A0A0A]/15 bg-[#FAFAF7] text-xs font-semibold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
          >
            <option value={0}>All birth months</option>
            {MONTH_NAMES.map((mName, idx) => (
              <option key={mName} value={idx + 1}>
                {mName}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-[#5C5C5C]">
          <span data-testid="admin-members-count">
            Showing <strong className="text-[#0A0A0A]">{filteredMembers.length}</strong> of{' '}
            {scopedDirectory.length}{' '}
            {scopedDirectory.length === 1 ? 'member' : 'members'}
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              data-testid="reset-member-filters-btn"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1 font-bold text-[#0A0A0A] hover:underline"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              Reset filters
            </button>
          )}
        </div>
      </Card>

      {/* Members Directory (Desktop Table + Mobile Cards) */}
      {filteredMembers.length === 0 ? (
        <Card padding="none">
          <EmptyState
            illustration="calm"
            title="No members match this filter"
            description="Try clearing your search or adjusting the filters above."
            action={
              hasActiveFilters ? (
                <Button variant="outlined" size="sm" onClick={handleResetFilters}>
                  Reset filters
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <>
          <Card padding="none" className="hidden lg:block overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#0A0A0A]/[0.08] bg-[#FAFAF7] text-[11px] font-bold uppercase tracking-wider text-[#5C5C5C]">
                    <th className="py-3.5 px-5">Member</th>
                    <th className="py-3.5 px-4">About &amp; skills</th>
                    <th className="py-3.5 px-4">Role</th>
                    <th className="py-3.5 px-4">Unit</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#0A0A0A]/[0.06] text-sm">
                  {filteredMembers.map((member) => {
                    const details = memberDetailsByUid[member.uid];
                    const draft = getDraft(member);
                    const isSelf = member.uid === profile.uid;
                    const active = member.isActive !== false;
                    const canEditRole =
                      !isSelf && canAssignRole(profile.role, member.role, draft.role);
                    const allowedRoles = CANONICAL_ROLES.filter((r) =>
                      canAssignRole(profile.role, member.role, r),
                    );
                    const canDeactivate = canDeactivateMember(
                      profile.role,
                      profile.uid,
                      member.uid,
                    );
                    const isDirty =
                      draft.role !== member.role || draft.unitId !== member.unitId;

                    return (
                      <tr
                        key={member.uid}
                        className={`transition-colors ${
                          active ? 'hover:bg-[#FAFAF7]/70' : 'bg-[#FAFAF7]/80 opacity-75'
                        }`}
                      >
                        <td className="py-3.5 px-5">
                          <button
                            type="button"
                            onClick={() => setSelectedMember(member)}
                            data-testid={`member-row-btn-${member.uid}`}
                            className="flex items-center gap-3 text-left group"
                          >
                            <Avatar
                              name={member.displayName}
                              src={member.photoURL}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <p className="font-bold text-[#0A0A0A] truncate group-hover:underline">
                                {member.displayName}
                                {isSelf && (
                                  <span className="ml-1.5 text-[11px] font-semibold text-[#5C5C5C]">
                                    (You)
                                  </span>
                                )}
                              </p>
                              <p className="text-xs font-mono tabular-nums text-[#5C5C5C]">
                                {member.memberCode}
                              </p>
                            </div>
                          </button>
                        </td>
                        <td className="py-3.5 px-4 max-w-[260px]">
                          {details ? (
                            <div className="space-y-1.5">
                              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                {details.memberType === 'student' && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FFF4CC] text-[#0A0A0A] font-bold text-[11px]">
                                    <GraduationCap className="w-3 h-3" aria-hidden="true" />
                                    Student
                                  </span>
                                )}
                                {details.memberType === 'professional' && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F2F2EC] text-[#0A0A0A] font-bold text-[11px]">
                                    <Briefcase className="w-3 h-3" aria-hidden="true" />
                                    Professional
                                  </span>
                                )}
                                {details.birthdayMonth > 0 && (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5C5C5C]">
                                    <Cake className="w-3 h-3" aria-hidden="true" />
                                    {formatBirthdayLabel(details, { short: true })}
                                  </span>
                                )}
                              </div>
                              {details.memberType === 'student' &&
                                (details.hostel || details.course) && (
                                  <p className="text-[11px] text-[#5C5C5C] truncate">
                                    {[details.course, details.hostel].filter(Boolean).join(' · ')}
                                  </p>
                                )}
                              {details.skills.length > 0 && (
                                <div className="flex flex-wrap gap-1">
                                  {details.skills.slice(0, 2).map((skill) => (
                                    <span
                                      key={skill}
                                      className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FAFAF7] border border-[#0A0A0A]/10 text-[#0A0A0A]"
                                    >
                                      {skill}
                                    </span>
                                  ))}
                                  {details.skills.length > 2 && (
                                    <span className="text-[10px] font-bold text-[#5C5C5C] px-1">
                                      +{details.skills.length - 2}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-[#5C5C5C]">—</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          {allowedRoles.length > 0 && !isSelf ? (
                            <select
                              aria-label={`Role for ${member.displayName}`}
                              value={draft.role}
                              onChange={(e) =>
                                setMemberDraft(member, {
                                  role: e.target.value as UserRole,
                                })
                              }
                              className="min-h-[38px] px-3 py-1 rounded-xl border border-[#0A0A0A]/15 bg-white text-xs font-semibold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                            >
                              {allowedRoles.map((r) => (
                                <option key={r} value={r}>
                                  {ROLE_LABELS[r]}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <Chip tone={member.role === 'admin' ? 'dark' : 'neutral'}>
                              {ROLE_LABELS[member.role]}
                            </Chip>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          {!isSelf && canEditRole ? (
                            <select
                              aria-label={`Unit for ${member.displayName}`}
                              value={draft.unitId}
                              onChange={(e) =>
                                setMemberDraft(member, {
                                  unitId: e.target.value as AssignableUnitId,
                                })
                              }
                              className="min-h-[38px] px-3 py-1 rounded-xl border border-[#0A0A0A]/15 bg-white text-xs font-semibold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                            >
                              <option value="">Unassigned</option>
                              {units.map((u) => (
                                <option key={u.id} value={u.id}>
                                  {u.name}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <UnitBadge
                              unitId={member.unitId}
                              label={getUnitName(member.unitId, units)}
                              size="sm"
                            />
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <Chip tone={active ? 'success' : 'danger'}>
                            {active ? 'Active' : 'Deactivated'}
                          </Chip>
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <Button
                              variant="outlined"
                              size="sm"
                              onClick={() => setSelectedMember(member)}
                              leftIcon={<Eye className="w-3.5 h-3.5" aria-hidden="true" />}
                            >
                              Details
                            </Button>
                            {isDirty && (
                              <Button
                                variant="secondary"
                                size="sm"
                                loading={savingUid === member.uid}
                                loadingLabel="Saving..."
                                onClick={() => handleSaveRow(member)}
                              >
                                Save
                              </Button>
                            )}
                            {canDeactivate && (
                              <Button
                                variant="outlined"
                                size="sm"
                                onClick={() => toggleMemberActive(member.uid, !active)}
                                leftIcon={
                                  active ? (
                                    <UserX className="w-3.5 h-3.5 text-[#DC2626]" aria-hidden="true" />
                                  ) : (
                                    <UserCheck className="w-3.5 h-3.5 text-[#16A34A]" aria-hidden="true" />
                                  )
                                }
                              >
                                {active ? 'Deactivate' : 'Restore'}
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile Member Cards */}
          <div className="lg:hidden space-y-3">
            {filteredMembers.map((member) => {
              const details = memberDetailsByUid[member.uid];
              const draft = getDraft(member);
              const isSelf = member.uid === profile.uid;
              const active = member.isActive !== false;
              const allowedRoles = CANONICAL_ROLES.filter((r) =>
                canAssignRole(profile.role, member.role, r),
              );
              const canDeactivate = canDeactivateMember(
                profile.role,
                profile.uid,
                member.uid,
              );
              const isDirty =
                draft.role !== member.role || draft.unitId !== member.unitId;

              return (
                <Card
                  key={member.uid}
                  padding="md"
                  className={`space-y-3.5 ${!active ? 'opacity-80' : ''}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setSelectedMember(member)}
                      className="flex items-center gap-3 min-w-0 text-left"
                    >
                      <Avatar
                        name={member.displayName}
                        src={member.photoURL}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-extrabold text-[#0A0A0A] truncate">
                          {member.displayName}
                          {isSelf ? ' (You)' : ''}
                        </p>
                        <p className="text-xs font-mono tabular-nums text-[#5C5C5C]">
                          {member.memberCode}
                        </p>
                      </div>
                    </button>
                    <Chip tone={active ? 'success' : 'danger'}>
                      {active ? 'Active' : 'Deactivated'}
                    </Chip>
                  </div>

                  {details && (
                    <div className="rounded-xl bg-[#FAFAF7] px-3 py-2.5 space-y-1.5 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {details.memberType === 'student' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FFF4CC] text-[#0A0A0A] font-bold text-[11px]">
                            <GraduationCap className="w-3 h-3" aria-hidden="true" />
                            Student
                          </span>
                        )}
                        {details.memberType === 'professional' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-[#0A0A0A]/10 text-[#0A0A0A] font-bold text-[11px]">
                            <Briefcase className="w-3 h-3" aria-hidden="true" />
                            Professional
                          </span>
                        )}
                        {details.birthdayMonth > 0 && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5C5C5C]">
                            <Cake className="w-3 h-3" aria-hidden="true" />
                            {formatBirthdayLabel(details, { short: true })}
                          </span>
                        )}
                      </div>
                      {details.memberType === 'student' && (details.course || details.hostel) && (
                        <p className="text-[11px] text-[#5C5C5C]">
                          {[details.course, details.hostel].filter(Boolean).join(' · ')}
                        </p>
                      )}
                      {details.skills.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {details.skills.slice(0, 3).map((skill) => (
                            <span
                              key={skill}
                              className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-white border border-[#0A0A0A]/10 text-[#0A0A0A]"
                            >
                              {skill}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {!isSelf && allowedRoles.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#5C5C5C] mb-1">
                          Role
                        </label>
                        <select
                          aria-label={`Role for ${member.displayName}`}
                          value={draft.role}
                          onChange={(e) =>
                            setMemberDraft(member, {
                              role: e.target.value as UserRole,
                            })
                          }
                          className="w-full min-h-[42px] px-3 py-1.5 rounded-xl border border-[#0A0A0A]/15 bg-white text-xs font-semibold text-[#0A0A0A]"
                        >
                          {allowedRoles.map((r) => (
                            <option key={r} value={r}>
                              {ROLE_LABELS[r]}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#5C5C5C] mb-1">
                          Unit
                        </label>
                        <select
                          aria-label={`Unit for ${member.displayName}`}
                          value={draft.unitId}
                          onChange={(e) =>
                            setMemberDraft(member, {
                              unitId: e.target.value as AssignableUnitId,
                            })
                          }
                          className="w-full min-h-[42px] px-3 py-1.5 rounded-xl border border-[#0A0A0A]/15 bg-white text-xs font-semibold text-[#0A0A0A]"
                        >
                          <option value="">Unassigned</option>
                          {units.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <Chip tone="neutral">{ROLE_LABELS[member.role]}</Chip>
                      <UnitBadge
                        unitId={member.unitId}
                        label={getUnitName(member.unitId, units)}
                        size="sm"
                      />
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#0A0A0A]/[0.06]">
                    <Button
                      variant="outlined"
                      size="sm"
                      onClick={() => setSelectedMember(member)}
                      leftIcon={<Eye className="w-3.5 h-3.5" aria-hidden="true" />}
                    >
                      Details
                    </Button>
                    {isDirty && (
                      <Button
                        variant="secondary"
                        size="sm"
                        loading={savingUid === member.uid}
                        loadingLabel="Saving..."
                        onClick={() => handleSaveRow(member)}
                      >
                        Save changes
                      </Button>
                    )}
                    {canDeactivate && (
                      <Button
                        variant="outlined"
                        size="sm"
                        onClick={() => toggleMemberActive(member.uid, !active)}
                      >
                        {active ? 'Deactivate' : 'Restore'}
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      )}

      {/* Pending Invites (Admin Only) */}
      {isAdmin && invites.length > 0 && (
        <Card padding="md" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-extrabold text-[#0A0A0A]">
                Recent invitations
              </h4>
              <p className="text-xs text-[#5C5C5C]">
                Pre-registered accounts ready to be rostered immediately
              </p>
            </div>
            <Chip tone="accent">{invites.length}</Chip>
          </div>

          <ul className="divide-y divide-[#0A0A0A]/[0.06]">
            {invites.map((inv) => (
              <li
                key={inv.id}
                className="py-2.5 first:pt-1 last:pb-0 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-full bg-[#FFF4CC] text-[#0A0A0A] flex items-center justify-center shrink-0">
                    <Mail className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#0A0A0A] truncate">
                      {inv.displayName}
                    </p>
                    <p className="text-xs text-[#5C5C5C] truncate">
                      {inv.email} · {ROLE_LABELS[inv.role]} ·{' '}
                      {getUnitName(inv.unitId, units)}
                    </p>
                  </div>
                </div>
                <Chip tone="neutral">{inv.status}</Chip>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* Add / Invite Member BottomSheet (Admin Only) */}
      {isAdmin && (
        <BottomSheet
          open={inviteOpen}
          onClose={() => setInviteOpen(false)}
          title="Add or invite member"
          subtitle="Create their profile now so you can assign them to rosters immediately"
          icon={<UserPlus className="w-5 h-5" aria-hidden="true" />}
          footer={
            <>
              <Button variant="outlined" size="sm" onClick={() => setInviteOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                form="admin-invite-form"
                variant="primary"
                size="sm"
                loading={inviteSaving}
                loadingLabel="Adding..."
              >
                Add member
              </Button>
            </>
          }
        >
          <form id="admin-invite-form" onSubmit={handleSubmitInvite} className="space-y-4">
            <div>
              <label
                htmlFor="invite-name"
                className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
              >
                Full name
              </label>
              <input
                id="invite-name"
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={inviteForm.displayName}
                onChange={(e) =>
                  setInviteForm((f) => ({ ...f, displayName: e.target.value }))
                }
                placeholder="e.g. Daniel Okoye"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
              />
            </div>

            <div>
              <label
                htmlFor="invite-email"
                className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
              >
                Google email address
              </label>
              <input
                id="invite-email"
                type="email"
                required
                maxLength={254}
                value={inviteForm.email}
                onChange={(e) =>
                  setInviteForm((f) => ({ ...f, email: e.target.value }))
                }
                placeholder="daniel.okoye@gmail.com"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="invite-role"
                  className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
                >
                  Role
                </label>
                <select
                  id="invite-role"
                  value={inviteForm.role}
                  onChange={(e) =>
                    setInviteForm((f) => ({
                      ...f,
                      role: e.target.value as UserRole,
                    }))
                  }
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                >
                  {CANONICAL_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="invite-unit"
                  className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
                >
                  Unit
                </label>
                <select
                  id="invite-unit"
                  value={inviteForm.unitId}
                  onChange={(e) =>
                    setInviteForm((f) => ({
                      ...f,
                      unitId: e.target.value as AssignableUnitId,
                    }))
                  }
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                >
                  <option value="">Unassigned</option>
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </form>
        </BottomSheet>
      )}

      {/* Leader Member Detail Sheet (Shows birthday, student/professional info, hostel, hobbies, skills, leader notes) */}
      <MemberLeaderSheet
        open={Boolean(selectedMember)}
        onClose={() => setSelectedMember(null)}
        member={selectedMember}
        memberDetails={selectedMember ? (memberDetailsByUid[selectedMember.uid] ?? null) : null}
        units={units}
        rosterEntries={rosterEntries}
        tasks={tasks}
        notes={leaderNotes}
        onAddNote={addLeaderMemberNote}
        onDeleteNote={deleteLeaderMemberNote}
      />
    </div>
  );
}
