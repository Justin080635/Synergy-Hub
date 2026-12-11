import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Briefcase,
  Edit3,
  Minus,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { SKILL_SUGGESTIONS } from '../../domain/memberDetails';
import {
  CANONICAL_UNIT_SLUGS,
  getUnitName,
} from '../../domain/permissions';
import { canManageDutyRolesForUnit } from '../../domain/rosterRoles';
import type { DutyRole, UnitSlug } from '../../types/synergy';
import {
  BottomSheet,
  Button,
  Card,
  Chip,
  EmptyState,
  UnitBadge,
} from '../ui';

export interface DutyRoleCatalogSectionProps {
  /** When set (e.g. for Unit Head), strictly scopes catalog and modal to this unit. */
  lockedUnitId?: UnitSlug | null;
  /** Optional shortcut to immediately assign a roster duty using this catalog role. */
  onAssignRole?: (role: DutyRole) => void;
  /** Use single-column layout when embedded inside a BottomSheet modal. */
  singleColumn?: boolean;
}

interface RoleFormState {
  id?: string;
  unitId: UnitSlug;
  name: string;
  description: string;
  linkedSopId: string;
  linkedSopSection: string;
  requiredSkills: string[];
  peopleNeeded: number;
}

export function DutyRoleCatalogSection({
  lockedUnitId = null,
  onAssignRole,
  singleColumn = false,
}: DutyRoleCatalogSectionProps) {
  const {
    profile,
    units,
    dutyRoles,
    sops,
    saveDutyRole,
    deleteDutyRole,
  } = useAuth();

  const [unitFilter, setUnitFilter] = useState<'all' | UnitSlug>(
    lockedUnitId ?? 'all',
  );
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [customSkillInput, setCustomSkillInput] = useState('');

  const effectiveUnitFilter: 'all' | UnitSlug = lockedUnitId ?? unitFilter;

  const [form, setForm] = useState<RoleFormState>({
    unitId: lockedUnitId ?? 'console',
    name: '',
    description: '',
    linkedSopId: '',
    linkedSopSection: '',
    requiredSkills: [],
    peopleNeeded: 1,
  });

  const visibleRoles = useMemo(() => {
    return dutyRoles
      .filter((r) => {
        if (lockedUnitId) return r.unitId === lockedUnitId;
        if (effectiveUnitFilter === 'all') return true;
        return r.unitId === effectiveUnitFilter;
      })
      .sort((a, b) => {
        if (a.unitId !== b.unitId) return a.unitId.localeCompare(b.unitId);
        return a.name.localeCompare(b.name);
      });
  }, [dutyRoles, lockedUnitId, effectiveUnitFilter]);

  const sopById = useMemo(() => {
    const map = new Map<string, (typeof sops)[number]>();
    for (const sop of sops) {
      map.set(sop.id, sop);
    }
    return map;
  }, [sops]);

  const availableSopsForFormUnit = useMemo(() => {
    return sops.filter(
      (sop) => sop.unitId === form.unitId || sop.unitId === 'all',
    );
  }, [sops, form.unitId]);

  const canCreateAny = profile
    ? lockedUnitId
      ? canManageDutyRolesForUnit(profile.role, profile.unitId, lockedUnitId)
      : profile.role === 'admin' || profile.role === 'hod'
    : false;

  const openCreateModal = () => {
    const defaultUnit: UnitSlug =
      lockedUnitId ??
      (effectiveUnitFilter !== 'all' ? effectiveUnitFilter : 'console');
    const unitSops = sops.filter(
      (s) => s.unitId === defaultUnit || s.unitId === 'all',
    );
    setForm({
      unitId: defaultUnit,
      name: '',
      description: '',
      linkedSopId: unitSops[0]?.id ?? '',
      linkedSopSection: '',
      requiredSkills: [],
      peopleNeeded: 1,
    });
    setCustomSkillInput('');
    setModalOpen(true);
  };

  const openEditModal = (role: DutyRole) => {
    setForm({
      id: role.id,
      unitId: role.unitId,
      name: role.name,
      description: role.description,
      linkedSopId: role.linkedSopId,
      linkedSopSection: role.linkedSopSection,
      requiredSkills: [...role.requiredSkills],
      peopleNeeded: role.peopleNeeded,
    });
    setCustomSkillInput('');
    setModalOpen(true);
  };

  const toggleSkill = (skill: string) => {
    setForm((prev) => {
      const exists = prev.requiredSkills.includes(skill);
      return {
        ...prev,
        requiredSkills: exists
          ? prev.requiredSkills.filter((s) => s !== skill)
          : [...prev.requiredSkills, skill],
      };
    });
  };

  const handleAddCustomSkill = () => {
    const trimmed = customSkillInput.trim();
    if (!trimmed) return;
    setForm((prev) => ({
      ...prev,
      requiredSkills: prev.requiredSkills.includes(trimmed)
        ? prev.requiredSkills
        : [...prev.requiredSkills, trimmed],
    }));
    setCustomSkillInput('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      const ok = await saveDutyRole({
        id: form.id,
        unitId: lockedUnitId ?? form.unitId,
        name: form.name.trim(),
        description: form.description.trim(),
        linkedSopId: form.linkedSopId,
        linkedSopSection: form.linkedSopSection.trim(),
        requiredSkills: form.requiredSkills,
        peopleNeeded: Math.max(1, Math.min(20, form.peopleNeeded)),
      });
      if (ok) {
        setModalOpen(false);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (roleId: string) => {
    await deleteDutyRole(roleId);
    setConfirmDeleteId(null);
  };

  const allSkillOptions = useMemo(() => {
    const set = new Set<string>(SKILL_SUGGESTIONS);
    for (const skill of form.requiredSkills) {
      set.add(skill);
    }
    return Array.from(set);
  }, [form.requiredSkills]);

  return (
    <div className="space-y-4">
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h3 className="text-base font-extrabold text-[#0A0A0A]">
            Duty Role Catalog
          </h3>
          <p className="text-xs font-medium text-[#5C5C5C] mt-0.5">
            Define roles per unit with required skills, headcount, and linked SOP sections.
          </p>
        </div>
        {canCreateAny && (
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={openCreateModal}
            leftIcon={<Plus className="w-4 h-4" aria-hidden="true" />}
            data-testid="new-duty-role-btn"
          >
            New Duty Role
          </Button>
        )}
      </div>

      {/* Unit filter pills (Admin/HOD) or locked unit badge (Unit Head) */}
      {lockedUnitId ? (
        <div className="flex items-center gap-2">
          <UnitBadge
            unitId={lockedUnitId}
            label={`${getUnitName(lockedUnitId)} only`}
          />
          <span className="text-xs font-medium text-[#5C5C5C] tabular-nums">
            {visibleRoles.length} {visibleRoles.length === 1 ? 'role' : 'roles'}
          </span>
        </div>
      ) : (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setUnitFilter('all')}
            className={`px-3.5 py-2 rounded-full text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
              effectiveUnitFilter === 'all'
                ? 'bg-[#0A0A0A] text-[#FFC20E]'
                : 'bg-white border border-black/10 text-[#0A0A0A] hover:bg-black/5'
            }`}
          >
            All units ({dutyRoles.length})
          </button>
          {CANONICAL_UNIT_SLUGS.map((slug) => {
            const count = dutyRoles.filter((r) => r.unitId === slug).length;
            const unitName =
              units.find((u) => u.id === slug)?.name ?? getUnitName(slug);
            return (
              <button
                key={slug}
                type="button"
                onClick={() => setUnitFilter(slug)}
                className={`px-3.5 py-2 rounded-full text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                  effectiveUnitFilter === slug
                    ? 'bg-[#0A0A0A] text-[#FFC20E]'
                    : 'bg-white border border-black/10 text-[#0A0A0A] hover:bg-black/5'
                }`}
              >
                {unitName} ({count})
              </button>
            );
          })}
        </div>
      )}

      {/* Role cards */}
      {visibleRoles.length === 0 ? (
        <Card className="p-8">
          <EmptyState
            illustration="calm"
            title="No duty roles yet"
            description="Add standard duty roles like FOH Engineer, Cable Runner, or Sound Tester to speed up weekly roster assignments."
            action={
              canCreateAny ? (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={openCreateModal}
                  leftIcon={<Plus className="w-4 h-4" aria-hidden="true" />}
                >
                  Create first role
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div
          className={
            singleColumn
              ? 'grid grid-cols-1 gap-3.5'
              : 'grid grid-cols-1 md:grid-cols-2 gap-3.5'
          }
        >
          {visibleRoles.map((role) => {
            const sop = role.linkedSopId ? sopById.get(role.linkedSopId) : null;
            const canManage = profile
              ? canManageDutyRolesForUnit(profile.role, profile.unitId, role.unitId)
              : false;
            const unitName =
              units.find((u) => u.id === role.unitId)?.name ??
              getUnitName(role.unitId);

            return (
              <Card key={role.id} className="p-4 flex flex-col justify-between gap-3">
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <UnitBadge unitId={role.unitId} label={unitName} size="sm" />
                        <Chip
                          tone="neutral"
                          icon={<Users className="w-3 h-3" aria-hidden="true" />}
                        >
                          Needs {role.peopleNeeded}
                        </Chip>
                      </div>
                      <h4 className="text-base font-extrabold text-[#0A0A0A] leading-snug pt-0.5">
                        {role.name}
                      </h4>
                    </div>
                  </div>

                  {role.description && (
                    <p className="text-xs font-medium text-[#5C5C5C] leading-relaxed">
                      {role.description}
                    </p>
                  )}

                  {(sop || role.linkedSopSection) && (
                    <div className="rounded-xl bg-[#FAFAF7] border border-black/8 px-3 py-2 flex items-start gap-2">
                      <BookOpen
                        className="w-3.5 h-3.5 text-[#0A0A0A] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <div className="min-w-0 text-[11px]">
                        <p className="font-bold text-[#0A0A0A] truncate">
                          {sop ? sop.title : 'Linked SOP'}
                        </p>
                        {role.linkedSopSection && (
                          <p className="font-medium text-[#5C5C5C] truncate">
                            Section: {role.linkedSopSection}
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {role.requiredSkills.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {role.requiredSkills.map((skill) => (
                        <span
                          key={skill}
                          className="px-2.5 py-0.5 rounded-full bg-[#FFF4CC] text-[#0A0A0A] text-[11px] font-bold"
                        >
                          {skill}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-black/6">
                  {onAssignRole ? (
                    <Button
                      type="button"
                      variant="outlined"
                      size="sm"
                      onClick={() => onAssignRole(role)}
                    >
                      Assign
                    </Button>
                  ) : (
                    <span />
                  )}

                  {canManage && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(role)}
                        aria-label={`Edit ${role.name}`}
                        className="min-h-[36px] px-3 rounded-full bg-[#F2F2EC] hover:bg-black/10 text-[#0A0A0A] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                      >
                        <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                        Edit
                      </button>
                      {confirmDeleteId === role.id ? (
                        <button
                          type="button"
                          onClick={() => handleDelete(role.id)}
                          className="min-h-[36px] px-3 rounded-full bg-[#DC2626] text-white text-xs font-bold whitespace-nowrap shrink-0"
                        >
                          Confirm delete
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(role.id)}
                          aria-label={`Delete ${role.name}`}
                          className="min-h-[36px] min-w-[36px] rounded-full bg-[#FEE2E2] text-[#991B1B] hover:bg-[#FECACA] inline-flex items-center justify-center shrink-0 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create / Edit Role BottomSheet */}
      <BottomSheet
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.id ? 'Edit Duty Role' : 'New Duty Role'}
        subtitle="Standardise role expectations, skills, and SOP references."
        icon={<Briefcase className="w-5 h-5" aria-hidden="true" />}
        size="lg"
        footer={
          <>
            <Button
              type="button"
              variant="outlined"
              size="sm"
              onClick={() => setModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="duty-role-form"
              variant="primary"
              size="sm"
              disabled={saving || !form.name.trim()}
            >
              {saving ? 'Saving...' : form.id ? 'Save changes' : 'Create role'}
            </Button>
          </>
        }
      >
        <form id="duty-role-form" onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-bold text-[#0A0A0A]">Ministry unit</span>
              <select
                value={lockedUnitId ?? form.unitId}
                disabled={Boolean(lockedUnitId)}
                onChange={(e) => {
                  const nextUnit = e.target.value as UnitSlug;
                  const unitSops = sops.filter(
                    (s) => s.unitId === nextUnit || s.unitId === 'all',
                  );
                  setForm((prev) => ({
                    ...prev,
                    unitId: nextUnit,
                    linkedSopId: unitSops.some((s) => s.id === prev.linkedSopId)
                      ? prev.linkedSopId
                      : unitSops[0]?.id ?? '',
                  }));
                }}
                className="w-full min-h-[44px] px-3 rounded-xl bg-white border border-black/15 text-sm font-semibold text-[#0A0A0A] disabled:bg-[#F2F2EC]"
              >
                {CANONICAL_UNIT_SLUGS.map((slug) => (
                  <option key={slug} value={slug}>
                    {units.find((u) => u.id === slug)?.name ?? getUnitName(slug)}
                  </option>
                ))}
              </select>
            </label>

            <div className="space-y-1">
              <span className="text-xs font-bold text-[#0A0A0A] block">
                People needed per service
              </span>
              <div className="flex items-center gap-2 min-h-[44px]">
                <button
                  type="button"
                  aria-label="Decrease people needed"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      peopleNeeded: Math.max(1, prev.peopleNeeded - 1),
                    }))
                  }
                  className="w-10 h-10 rounded-xl bg-white border border-black/15 inline-flex items-center justify-center text-[#0A0A0A] hover:bg-black/5"
                >
                  <Minus className="w-4 h-4" aria-hidden="true" />
                </button>
                <span className="flex-1 text-center text-base font-extrabold text-[#0A0A0A] tabular-nums">
                  {form.peopleNeeded}
                </span>
                <button
                  type="button"
                  aria-label="Increase people needed"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      peopleNeeded: Math.min(20, prev.peopleNeeded + 1),
                    }))
                  }
                  className="w-10 h-10 rounded-xl bg-white border border-black/15 inline-flex items-center justify-center text-[#0A0A0A] hover:bg-black/5"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-bold text-[#0A0A0A]">Role name</span>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
              placeholder="e.g. FOH Engineer, Cable Runner, Sound Tester"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-white border border-black/15 text-sm font-semibold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-bold text-[#0A0A0A]">Short description</span>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, description: e.target.value }))
              }
              placeholder="What does this person own during setup and service?"
              className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-black/15 text-sm font-medium text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-bold text-[#0A0A0A]">Linked SOP</span>
              <select
                value={form.linkedSopId}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, linkedSopId: e.target.value }))
                }
                className="w-full min-h-[44px] px-3 rounded-xl bg-white border border-black/15 text-sm font-semibold text-[#0A0A0A]"
              >
                <option value="">No linked SOP</option>
                {availableSopsForFormUnit.map((sop) => (
                  <option key={sop.id} value={sop.id}>
                    {sop.title} ({sop.version})
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-bold text-[#0A0A0A]">
                Linked SOP section
              </span>
              <input
                type="text"
                value={form.linkedSopSection}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    linkedSopSection: e.target.value,
                  }))
                }
                placeholder="e.g. Power-Up & Scene Recall"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-white border border-black/15 text-sm font-medium text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
              />
            </label>
          </div>

          <div className="space-y-2">
            <span className="text-xs font-bold text-[#0A0A0A] block">
              Required skills (used to highlight matching members)
            </span>
            <div className="flex flex-wrap gap-1.5">
              {allSkillOptions.map((skill) => {
                const active = form.requiredSkills.includes(skill);
                return (
                  <button
                    key={skill}
                    type="button"
                    onClick={() => toggleSkill(skill)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${
                      active
                        ? 'bg-[#FFC20E] text-[#0A0A0A] ring-1 ring-[#0A0A0A]'
                        : 'bg-white border border-black/12 text-[#5C5C5C] hover:text-[#0A0A0A]'
                    }`}
                  >
                    {skill}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-2 pt-1">
              <input
                type="text"
                value={customSkillInput}
                onChange={(e) => setCustomSkillInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCustomSkill();
                  }
                }}
                placeholder="Add another skill..."
                className="flex-1 min-h-[38px] px-3 rounded-xl bg-white border border-black/15 text-xs font-medium text-[#0A0A0A]"
              />
              <Button
                type="button"
                variant="outlined"
                size="sm"
                onClick={handleAddCustomSkill}
              >
                Add
              </Button>
            </div>
          </div>
        </form>
      </BottomSheet>
    </div>
  );
}
