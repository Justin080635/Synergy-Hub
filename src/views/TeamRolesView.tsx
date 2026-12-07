import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Search, ShieldCheck } from 'lucide-react';
import { Avatar, Button, Card, EmptyState, Tabs, UnitBadge } from '../components/ui';
import {
  CANONICAL_ROLES,
  PERMISSION_MATRIX,
  ROLE_LABELS,
  canAssignRole,
  getUnitName,
  isLeadershipRole,
} from '../domain/permissions';
import { useAuth } from '../context/AuthContext';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import type { AssignableUnitId, UserProfile, UserRole } from '../types/synergy';

type TeamSubTab = 'directory' | 'matrix';

export function TeamRolesView() {
  const { profile, units, directory, updateMemberAccess } = useAuth();
  const [subTab, setSubTab] = useState<TeamSubTab>('directory');
  const [searchQuery, setSearchQuery] = useState('');
  const [unitFilter, setUnitFilter] = useState<'all' | 'unassigned' | string>('all');
  const [drafts, setDrafts] = useState<
    Record<string, { role: UserRole; unitId: AssignableUnitId }>
  >({});
  const [savingUid, setSavingUid] = useState<string | null>(null);

  const debouncedSearch = useDebouncedValue(searchQuery, 180);

  const filteredDirectory = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return directory.filter((member) => {
      const matchesUnit =
        unitFilter === 'all'
          ? true
          : unitFilter === 'unassigned'
            ? member.unitId === ''
            : member.unitId === unitFilter;
      if (!matchesUnit) return false;
      if (!q) return true;
      return (
        member.displayName.toLowerCase().includes(q) ||
        member.memberCode.toLowerCase().includes(q) ||
        ROLE_LABELS[member.role].toLowerCase().includes(q)
      );
    });
  }, [debouncedSearch, directory, unitFilter]);

  if (!profile) return null;

  if (!isLeadershipRole(profile.role)) {
    return (
      <Card padding="none" className="max-w-lg mx-auto">
        <EmptyState
          illustration="lock"
          title="Leadership access needed"
          description="Only Admins, the Head of Department, and Unit Heads can view the team roles directory."
        />
      </Card>
    );
  }

  const getDraftFor = (member: UserProfile) =>
    drafts[member.uid] ?? { role: member.role, unitId: member.unitId };

  const setMemberDraft = (
    member: UserProfile,
    patch: Partial<{ role: UserRole; unitId: AssignableUnitId }>,
  ) => {
    setDrafts((prev) => ({
      ...prev,
      [member.uid]: {
        ...(prev[member.uid] ?? { role: member.role, unitId: member.unitId }),
        ...patch,
      },
    }));
  };

  const handleSaveMember = async (member: UserProfile) => {
    const draft = getDraftFor(member);
    setSavingUid(member.uid);
    try {
      await updateMemberAccess(member.uid, draft);
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[member.uid];
        return next;
      });
    } finally {
      setSavingUid(null);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-[28px] font-extrabold tracking-tight text-[#0A0A0A] leading-tight">
            Team &amp; roles
          </h2>
          <p className="text-sm text-[#5C5C5C] mt-1">
            Assign ministry roles and units. Every permission is enforced directly in
            Firestore.
          </p>
        </div>

        <Tabs
          ariaLabel="Team sections"
          value={subTab}
          onChange={setSubTab}
          options={[
            { id: 'directory', label: 'Team directory', count: directory.length },
            { id: 'matrix', label: 'Role rules' },
          ]}
        />
      </div>

      {subTab === 'directory' ? (
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search
                className="w-4 h-4 text-[#5C5C5C] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <label htmlFor="team-search" className="sr-only">
                Search members by name, role, or ID code
              </label>
              <input
                id="team-search"
                type="search"
                placeholder="Search by name, role, or ID code..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full min-h-[44px] pl-11 pr-4 py-2.5 rounded-xl border border-[#0A0A0A]/12 bg-white text-sm text-[#0A0A0A] placeholder:text-[#5C5C5C]/70 focus:outline-none focus:border-[#0A0A0A]"
              />
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="team-unit-filter" className="sr-only">
                Filter directory by unit
              </label>
              <select
                id="team-unit-filter"
                value={unitFilter}
                onChange={(e) => setUnitFilter(e.target.value)}
                className="min-h-[44px] pl-4 pr-9 py-2.5 rounded-xl border border-[#0A0A0A]/12 bg-white text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
              >
                <option value="all">All units</option>
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
                <option value="unassigned">Unassigned</option>
              </select>
            </div>
          </div>

          {profile.role === 'unit_head' && (
            <Card padding="sm" className="text-xs text-[#5C5C5C]">
              Signed in as Unit Head: you can browse the team directory. Ask an Admin or
              HOD whenever a role or unit transfer is needed.
            </Card>
          )}

          <Card padding="none" className="overflow-hidden">
            {filteredDirectory.length === 0 ? (
              <EmptyState
                illustration="team"
                title="No matching team members"
                description="Try clearing your search or switching the unit filter."
                action={
                  <Button
                    variant="outlined"
                    size="sm"
                    onClick={() => {
                      setSearchQuery('');
                      setUnitFilter('all');
                    }}
                  >
                    Clear filters
                  </Button>
                }
              />
            ) : (
              <div className="divide-y divide-[#0A0A0A]/[0.06]">
                <div className="hidden md:grid md:grid-cols-12 gap-4 px-5 py-3.5 bg-[#FAFAF7] text-xs font-bold text-[#5C5C5C]">
                  <div className="col-span-4">Member</div>
                  <div className="col-span-3">Role</div>
                  <div className="col-span-3">Unit</div>
                  <div className="col-span-2 text-right">Action</div>
                </div>

                {filteredDirectory.map((member) => {
                  const draft = getDraftFor(member);
                  const isDirty =
                    draft.role !== member.role || draft.unitId !== member.unitId;
                  const canEditRow =
                    (profile.role === 'admin' && member.uid !== profile.uid) ||
                    (profile.role === 'hod' &&
                      (member.role === 'member' || member.role === 'unit_head'));

                  const allowedRoles = CANONICAL_ROLES.filter((r) =>
                    canAssignRole(profile.role, member.role, r),
                  );

                  return (
                    <div
                      key={member.uid}
                      className="px-5 py-4 grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-4 items-center"
                    >
                      <div className="md:col-span-4 flex items-center gap-3 min-w-0">
                        <Avatar name={member.displayName} src={member.photoURL} size="sm" />
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#0A0A0A] truncate">
                            {member.displayName}
                            {member.uid === profile.uid && (
                              <span className="text-xs font-medium text-[#5C5C5C] ml-1.5">
                                (You)
                              </span>
                            )}
                          </p>
                          <p className="text-xs text-[#5C5C5C] font-mono tabular-nums mt-0.5">
                            {member.memberCode}
                          </p>
                        </div>
                      </div>

                      <div className="md:col-span-3">
                        {canEditRow ? (
                          <select
                            aria-label={`Role for ${member.displayName}`}
                            value={draft.role}
                            onChange={(e) =>
                              setMemberDraft(member, {
                                role: e.target.value as UserRole,
                              })
                            }
                            className="w-full min-h-[44px] pl-3.5 pr-8 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                          >
                            {allowedRoles.map((r) => (
                              <option key={r} value={r}>
                                {ROLE_LABELS[r]}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-sm font-semibold text-[#0A0A0A]">
                            {ROLE_LABELS[member.role]}
                          </span>
                        )}
                      </div>

                      <div className="md:col-span-3">
                        {canEditRow ? (
                          <select
                            aria-label={`Unit for ${member.displayName}`}
                            value={draft.unitId}
                            onChange={(e) =>
                              setMemberDraft(member, {
                                unitId: e.target.value as AssignableUnitId,
                              })
                            }
                            className="w-full min-h-[44px] pl-3.5 pr-8 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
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
                      </div>

                      <div className="md:col-span-2 flex md:justify-end">
                        {canEditRow ? (
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={!isDirty}
                            loading={savingUid === member.uid}
                            loadingLabel="Saving..."
                            onClick={() => handleSaveMember(member)}
                          >
                            Save role
                          </Button>
                        ) : (
                          <span className="text-xs font-medium text-[#5C5C5C]">
                            Read only
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      ) : (
        <Card padding="none" className="overflow-hidden">
          <div className="px-6 py-4 border-b border-[#0A0A0A]/[0.06] flex items-center gap-3">
            <span className="w-9 h-9 rounded-full bg-[#FFF4CC] text-[#0A0A0A] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-sm font-extrabold text-[#0A0A0A]">
                Role &amp; KPI permission rules
              </h3>
              <p className="text-xs text-[#5C5C5C]">
                Enforced directly by Firestore Security Rules for every read and write.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#0A0A0A]/[0.06] bg-[#FAFAF7] text-xs font-bold text-[#5C5C5C]">
                  <th className="py-3.5 px-6">Capability</th>
                  <th className="py-3.5 px-4">Admin</th>
                  <th className="py-3.5 px-4">HOD</th>
                  <th className="py-3.5 px-4">Unit Head</th>
                  <th className="py-3.5 px-4">Member</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#0A0A0A]/[0.06] text-sm">
                {PERMISSION_MATRIX.map((row) => (
                  <tr key={row.capability} className="hover:bg-[#FAFAF7]/70">
                    <td className="py-3.5 px-6 font-bold text-[#0A0A0A] whitespace-nowrap">
                      {row.capability}
                    </td>
                    <td className="py-3.5 px-4 text-[#0A0A0A] whitespace-nowrap">
                      {row.admin}
                    </td>
                    <td className="py-3.5 px-4 text-[#0A0A0A] whitespace-nowrap">
                      {row.hod}
                    </td>
                    <td className="py-3.5 px-4 text-[#5C5C5C] whitespace-nowrap">
                      {row.unit_head}
                    </td>
                    <td className="py-3.5 px-4 text-[#5C5C5C] whitespace-nowrap">
                      {row.member}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </motion.div>
  );
}
