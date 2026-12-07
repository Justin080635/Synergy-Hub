import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  BarChart3,
  Edit3,
  Lock,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  BottomSheet,
  Button,
  Card,
  Chip,
  EmptyState,
  ProgressBar,
  Tabs,
  UnitBadge,
} from '../../components/ui';
import { useAuth, type SaveKpiInput } from '../../context/AuthContext';
import {
  canEditKpi,
  getUnitName,
  isAdminOrHodRole,
} from '../../domain/permissions';
import { parseNumericProgress } from '../../domain/schedule';
import type {
  AssignableUnitId,
  KpiOwnerLevel,
  KpiRecord,
  UnitSlug,
} from '../../types/synergy';

interface AdminKpisTabProps {
  initialComposerOpen?: boolean;
}

type LevelFilter = 'all' | 'hod' | 'unit';
type StatusFilter = 'active' | 'archived';

export function AdminKpisTab({ initialComposerOpen = false }: AdminKpisTabProps) {
  const {
    profile,
    units,
    unitKpis,
    hodKpis,
    saveKpi,
    toggleArchiveKpi,
    deleteKpi,
  } = useAuth();

  if (!profile) return null;

  const isAdminOrHod = isAdminOrHodRole(profile.role);
  const isUnitHead = profile.role === 'unit_head';
  const lockedUnit: UnitSlug | null = isUnitHead && profile.unitId ? profile.unitId : null;

  const [levelFilter, setLevelFilter] = useState<LevelFilter>(
    isAdminOrHod ? 'all' : 'unit',
  );
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [unitFilter, setUnitFilter] = useState<string>(lockedUnit ?? 'all');

  const [sheetOpen, setSheetOpen] = useState(initialComposerOpen);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<SaveKpiInput>({
    title: '',
    description: '',
    target: '95%',
    currentValue: '0%',
    unitOfMeasure: '%',
    ownerLevel: isAdminOrHod ? 'unit' : 'unit',
    ownerName: profile.displayName,
    unitId: lockedUnit ?? 'console',
    period: 'Monthly',
    isArchived: false,
  });

  useEffect(() => {
    if (initialComposerOpen) {
      openCreateSheet();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialComposerOpen]);

  const openCreateSheet = () => {
    setForm({
      title: '',
      description: '',
      target: '95%',
      currentValue: '0%',
      unitOfMeasure: '%',
      ownerLevel: 'unit',
      ownerName: profile.displayName,
      unitId: lockedUnit ?? 'console',
      period: 'Monthly',
      isArchived: false,
    });
    setSheetOpen(true);
  };

  const openEditSheet = (kpi: KpiRecord) => {
    setForm({
      id: kpi.id,
      title: kpi.title,
      description: kpi.description,
      target: kpi.target,
      currentValue: kpi.currentValue,
      unitOfMeasure: kpi.unitOfMeasure || '%',
      ownerLevel: isAdminOrHod ? kpi.ownerLevel : 'unit',
      ownerName: kpi.ownerName || profile.displayName,
      unitId: isAdminOrHod ? kpi.unitId : lockedUnit ?? 'console',
      period: kpi.period || 'Monthly',
      isArchived: Boolean(kpi.isArchived),
    });
    setSheetOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const effectiveLevel: KpiOwnerLevel = isAdminOrHod ? form.ownerLevel : 'unit';
      const effectiveUnit: AssignableUnitId =
        effectiveLevel === 'hod'
          ? ''
          : lockedUnit ?? (form.unitId || 'console');

      const ok = await saveKpi({
        ...form,
        ownerLevel: effectiveLevel,
        unitId: effectiveUnit,
      });
      if (ok) {
        setSheetOpen(false);
      }
    } finally {
      setSaving(false);
    }
  };

  const allKpis = useMemo(() => {
    return [...hodKpis, ...unitKpis];
  }, [hodKpis, unitKpis]);

  const filteredKpis = useMemo(() => {
    return allKpis.filter((k) => {
      const archived = Boolean(k.isArchived);
      if (statusFilter === 'active' && archived) return false;
      if (statusFilter === 'archived' && !archived) return false;

      if (levelFilter === 'hod' && k.ownerLevel !== 'hod') return false;
      if (levelFilter === 'unit' && k.ownerLevel !== 'unit') return false;

      if (k.ownerLevel === 'unit') {
        if (lockedUnit && k.unitId !== lockedUnit) return false;
        if (!lockedUnit && unitFilter !== 'all' && k.unitId !== unitFilter) {
          return false;
        }
      }
      return true;
    });
  }, [allKpis, levelFilter, lockedUnit, statusFilter, unitFilter]);

  return (
    <div className="space-y-6">
      {/* Header & One Primary Yellow CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-lg font-extrabold text-[#0A0A0A]">
            {isAdminOrHod
              ? 'Department & unit KPIs'
              : `${getUnitName(profile.unitId, units)} KPIs`}
          </h3>
          <p className="text-xs text-[#5C5C5C] mt-0.5">
            {isAdminOrHod
              ? 'HOD-level KPIs are strictly leadership-only. Unit-level KPIs appear in members’ dashboard carousels.'
              : 'You can create, update, and archive KPIs for your unit. HOD-level KPIs remain read-only.'}
          </p>
        </div>

        <Button
          variant="primary"
          size="sm"
          onClick={openCreateSheet}
          leftIcon={<Plus className="w-4 h-4" aria-hidden="true" />}
        >
          Add KPI
        </Button>
      </div>

      {/* Filters Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <Tabs
            ariaLabel="Filter KPI level"
            value={levelFilter}
            onChange={setLevelFilter}
            options={[
              { id: 'all', label: 'All', count: allKpis.filter((k) => (statusFilter === 'archived' ? Boolean(k.isArchived) : !k.isArchived)).length },
              { id: 'hod', label: 'HOD-level', count: hodKpis.filter((k) => (statusFilter === 'archived' ? Boolean(k.isArchived) : !k.isArchived)).length },
              { id: 'unit', label: 'Unit-level', count: unitKpis.filter((k) => (statusFilter === 'archived' ? Boolean(k.isArchived) : !k.isArchived)).length },
            ]}
          />

          <Tabs
            ariaLabel="Filter KPI archive status"
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { id: 'active', label: 'Active' },
              { id: 'archived', label: 'Archived' },
            ]}
          />
        </div>

        {isAdminOrHod && levelFilter !== 'hod' && (
          <select
            aria-label="Filter KPIs by unit"
            value={unitFilter}
            onChange={(e) => setUnitFilter(e.target.value)}
            className="min-h-[44px] pl-3.5 pr-8 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm font-medium text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
          >
            <option value="all">All units</option>
            {units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* KPI List */}
      {filteredKpis.length === 0 ? (
        <Card padding="none">
          <EmptyState
            illustration="calm"
            title={
              statusFilter === 'archived'
                ? 'No archived KPIs'
                : 'No KPIs in this view yet'
            }
            description={
              statusFilter === 'archived'
                ? 'Archived KPIs stay out of members’ dashboards and can be restored anytime.'
                : 'Create a KPI to track targets clearly for your unit or leadership team.'
            }
            action={
              statusFilter === 'active' ? (
                <Button variant="outlined" onClick={openCreateSheet}>
                  Add KPI
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <>
          {/* Desktop Table */}
          <Card padding="none" className="hidden lg:block overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#0A0A0A]/[0.08] bg-[#FAFAF7] text-[11px] font-bold uppercase tracking-wider text-[#5C5C5C]">
                    <th className="py-3.5 px-5">KPI</th>
                    <th className="py-3.5 px-4">Level &amp; visibility</th>
                    <th className="py-3.5 px-4">Progress</th>
                    <th className="py-3.5 px-4">Period &amp; owner</th>
                    <th className="py-3.5 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#0A0A0A]/[0.06] text-sm">
                  {filteredKpis.map((kpi) => {
                    const editable = canEditKpi(
                      profile.role,
                      profile.unitId,
                      kpi.ownerLevel,
                      kpi.unitId,
                    );
                    const pct = parseNumericProgress(kpi.currentValue, kpi.target);
                    return (
                      <tr key={kpi.id} className="hover:bg-[#FAFAF7]/70 transition-colors">
                        <td className="py-3.5 px-5 max-w-[300px]">
                          <p className="font-bold text-[#0A0A0A] leading-snug">
                            {kpi.title}
                          </p>
                          {kpi.description && (
                            <p className="text-xs text-[#5C5C5C] truncate mt-0.5">
                              {kpi.description}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          {kpi.ownerLevel === 'hod' ? (
                            <Chip
                              tone="dark"
                              icon={<Lock className="w-3 h-3" aria-hidden="true" />}
                            >
                              HOD · Leadership only
                            </Chip>
                          ) : (
                            <UnitBadge
                              unitId={kpi.unitId}
                              label={getUnitName(kpi.unitId, units)}
                              size="sm"
                            />
                          )}
                        </td>
                        <td className="py-3.5 px-4 min-w-[180px]">
                          <div className="flex items-baseline justify-between gap-2 mb-1.5">
                            <span className="font-extrabold font-mono tabular-nums text-[#0A0A0A]">
                              {kpi.currentValue}
                            </span>
                            <span className="text-xs font-mono tabular-nums text-[#5C5C5C]">
                              / {kpi.target}
                            </span>
                          </div>
                          <ProgressBar
                            value={pct}
                            ariaLabel={`${kpi.title} progress`}
                            height="sm"
                            completeGreen
                          />
                        </td>
                        <td className="py-3.5 px-4 text-xs">
                          <p className="font-semibold text-[#0A0A0A]">{kpi.period}</p>
                          <p className="text-[#5C5C5C] mt-0.5">
                            {kpi.ownerName || 'Department lead'}
                          </p>
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          {editable ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditSheet(kpi)}
                                aria-label={`Edit ${kpi.title}`}
                                className="min-h-[36px] min-w-[36px] rounded-full inline-flex items-center justify-center text-[#0A0A0A] hover:bg-[#0A0A0A]/8 transition-colors"
                              >
                                <Edit3 className="w-4 h-4" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  toggleArchiveKpi(kpi.id, !kpi.isArchived)
                                }
                                aria-label={
                                  kpi.isArchived
                                    ? `Restore ${kpi.title}`
                                    : `Archive ${kpi.title}`
                                }
                                title={kpi.isArchived ? 'Restore KPI' : 'Archive KPI'}
                                className="min-h-[36px] min-w-[36px] rounded-full inline-flex items-center justify-center text-[#0A0A0A] hover:bg-[#0A0A0A]/8 transition-colors"
                              >
                                {kpi.isArchived ? (
                                  <ArchiveRestore className="w-4 h-4" aria-hidden="true" />
                                ) : (
                                  <Archive className="w-4 h-4" aria-hidden="true" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteKpi(kpi.id)}
                                aria-label={`Delete ${kpi.title}`}
                                className="min-h-[36px] min-w-[36px] rounded-full inline-flex items-center justify-center text-[#DC2626] hover:bg-[#FEF2F2] transition-colors"
                              >
                                <Trash2 className="w-4 h-4" aria-hidden="true" />
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-[#5C5C5C]">View only</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile Cards */}
          <div className="lg:hidden space-y-3">
            {filteredKpis.map((kpi) => {
              const editable = canEditKpi(
                profile.role,
                profile.unitId,
                kpi.ownerLevel,
                kpi.unitId,
              );
              const pct = parseNumericProgress(kpi.currentValue, kpi.target);
              return (
                <Card key={kpi.id} padding="md" className="space-y-3.5">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="space-y-1.5 min-w-0">
                      {kpi.ownerLevel === 'hod' ? (
                        <Chip
                          tone="dark"
                          icon={<Lock className="w-3 h-3" aria-hidden="true" />}
                        >
                          HOD · Leadership only
                        </Chip>
                      ) : (
                        <UnitBadge
                          unitId={kpi.unitId}
                          label={getUnitName(kpi.unitId, units)}
                          size="sm"
                        />
                      )}
                      <h4 className="text-base font-extrabold text-[#0A0A0A] leading-snug">
                        {kpi.title}
                      </h4>
                    </div>
                    <Chip tone="neutral">{kpi.period}</Chip>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-2xl font-extrabold font-mono tabular-nums text-[#0A0A0A]">
                        {kpi.currentValue}
                      </span>
                      <span className="text-xs font-mono tabular-nums text-[#5C5C5C]">
                        / {kpi.target}
                      </span>
                    </div>
                    <ProgressBar
                      value={pct}
                      ariaLabel={`${kpi.title} progress`}
                      height="sm"
                      completeGreen
                    />
                    {kpi.description && (
                      <p className="text-xs text-[#5C5C5C] leading-relaxed">
                        {kpi.description}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#0A0A0A]/[0.06]">
                    <span className="text-xs text-[#5C5C5C] truncate">
                      Owner: <strong className="text-[#0A0A0A]">{kpi.ownerName || 'Lead'}</strong>
                    </span>
                    {editable ? (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Button
                          variant="outlined"
                          size="sm"
                          onClick={() => openEditSheet(kpi)}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="outlined"
                          size="sm"
                          onClick={() => toggleArchiveKpi(kpi.id, !kpi.isArchived)}
                        >
                          {kpi.isArchived ? 'Restore' : 'Archive'}
                        </Button>
                      </div>
                    ) : (
                      <span className="text-xs text-[#5C5C5C]">View only</span>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      )}

      {/* Create / Edit KPI BottomSheet */}
      <BottomSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={form.id ? 'Edit KPI' : 'Add KPI'}
        subtitle={
          isAdminOrHod
            ? 'Choose HOD-level (leadership-only) or Unit-level visibility'
            : `Unit-level KPI for ${getUnitName(profile.unitId, units)}`
        }
        icon={<BarChart3 className="w-5 h-5" aria-hidden="true" />}
        size="lg"
        footer={
          <>
            <Button variant="outlined" size="sm" onClick={() => setSheetOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="admin-kpi-form"
              variant="primary"
              size="sm"
              loading={saving}
              loadingLabel="Saving..."
            >
              {form.id ? 'Save KPI' : 'Create KPI'}
            </Button>
          </>
        }
      >
        <form id="admin-kpi-form" onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="kpi-title"
              className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
            >
              KPI title
            </label>
            <input
              id="kpi-title"
              type="text"
              required
              minLength={3}
              maxLength={140}
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              placeholder="e.g. Zero-feedback soundcheck completion"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="kpi-level"
                className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
              >
                Visibility level
              </label>
              <select
                id="kpi-level"
                value={isAdminOrHod ? form.ownerLevel : 'unit'}
                disabled={!isAdminOrHod}
                onChange={(e) => {
                  const nextLevel = e.target.value as KpiOwnerLevel;
                  setForm((f) => ({
                    ...f,
                    ownerLevel: nextLevel,
                    unitId: nextLevel === 'hod' ? '' : f.unitId || 'console',
                  }));
                }}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] disabled:bg-[#F2F2EC] focus:outline-none focus:border-[#0A0A0A]"
              >
                <option value="unit">Unit-level (unit members + leads)</option>
                {isAdminOrHod && (
                  <option value="hod">HOD-level (leadership only)</option>
                )}
              </select>
            </div>

            {form.ownerLevel === 'unit' && (
              <div>
                <label
                  htmlFor="kpi-unit"
                  className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
                >
                  Unit
                </label>
                <select
                  id="kpi-unit"
                  value={lockedUnit ?? form.unitId}
                  disabled={Boolean(lockedUnit)}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      unitId: e.target.value as AssignableUnitId,
                    }))
                  }
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] disabled:bg-[#F2F2EC] focus:outline-none focus:border-[#0A0A0A]"
                >
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="kpi-current"
                className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
              >
                Current value
              </label>
              <input
                id="kpi-current"
                type="text"
                required
                maxLength={60}
                value={form.currentValue}
                onChange={(e) =>
                  setForm((f) => ({ ...f, currentValue: e.target.value }))
                }
                placeholder="92%"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm font-mono text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
              />
            </div>

            <div>
              <label
                htmlFor="kpi-target"
                className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
              >
                Target
              </label>
              <input
                id="kpi-target"
                type="text"
                required
                maxLength={60}
                value={form.target}
                onChange={(e) => setForm((f) => ({ ...f, target: e.target.value }))}
                placeholder="98%"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm font-mono text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
              />
            </div>

            <div className="col-span-2 sm:col-span-1">
              <label
                htmlFor="kpi-period"
                className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
              >
                Period
              </label>
              <input
                id="kpi-period"
                type="text"
                required
                maxLength={60}
                value={form.period}
                onChange={(e) => setForm((f) => ({ ...f, period: e.target.value }))}
                placeholder="Monthly / Q2 2026"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="kpi-owner"
              className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
            >
              KPI owner
            </label>
            <input
              id="kpi-owner"
              type="text"
              maxLength={100}
              value={form.ownerName}
              onChange={(e) => setForm((f) => ({ ...f, ownerName: e.target.value }))}
              placeholder="e.g. Chidi Nwosu (Unit Head)"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
            />
          </div>

          <div>
            <label
              htmlFor="kpi-desc"
              className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
            >
              Description
            </label>
            <textarea
              id="kpi-desc"
              rows={3}
              maxLength={500}
              value={form.description}
              onChange={(e) =>
                setForm((f) => ({ ...f, description: e.target.value }))
              }
              placeholder="Explain how this target is measured and why it matters for Sunday excellence..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
            />
          </div>
        </form>
      </BottomSheet>
    </div>
  );
}
