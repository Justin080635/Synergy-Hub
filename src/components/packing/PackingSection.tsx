import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Backpack,
  Ban,
  BookMarked,
  ClipboardPaste,
  Plus,
  Search,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  canManagePackingTemplates,
  computePackingProgress,
  PACKING_EVENT_TYPE_LABELS,
  PACKING_EVENT_TYPES,
} from '../../domain/packingLists';
import { getUnitName } from '../../domain/permissions';
import { getUnitTheme } from '../../domain/unitThemes';
import type { AssignableUnitId, PackingEventType } from '../../types/synergy';
import { NewPackingListModal } from './NewPackingListModal';
import { PackingListDetail } from './PackingListDetail';
import { PackingLibraryModal } from './PackingLibraryModal';

export function PackingSection() {
  const {
    profile,
    units,
    packingTemplates,
    packingRuns,
    packingItemLibrary,
    selectedPackingTemplateId,
    setSelectedPackingTemplateId,
    packingUnitFilter,
    setPackingUnitFilter,
  } = useAuth();

  const canCreate = canManagePackingTemplates(profile);
  const canFilterUnits = profile?.role === 'admin' || profile?.role === 'hod';

  const [search, setSearch] = useState('');
  const [eventFilter, setEventFilter] = useState<PackingEventType | 'all'>('all');
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [libraryModalOpen, setLibraryModalOpen] = useState(false);

  const defaultUnitId: AssignableUnitId =
    profile?.unitId ? (profile.unitId as AssignableUnitId) : 'console';

  const selectedTemplate = useMemo(
    () => packingTemplates.find((t) => t.id === selectedPackingTemplateId) || null,
    [packingTemplates, selectedPackingTemplateId],
  );

  const filteredTemplates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return packingTemplates.filter((tpl) => {
      if (canFilterUnits && packingUnitFilter !== 'all' && tpl.unitId !== packingUnitFilter) {
        return false;
      }
      if (eventFilter !== 'all' && tpl.eventType !== eventFilter) {
        return false;
      }
      if (!q) return true;
      return (
        tpl.title.toLowerCase().includes(q) ||
        tpl.items.some(
          (i) =>
            i.name.toLowerCase().includes(q) ||
            i.container.toLowerCase().includes(q),
        )
      );
    });
  }, [canFilterUnits, eventFilter, packingTemplates, packingUnitFilter, search]);

  // Detail View when a list is open
  if (selectedTemplate) {
    return (
      <PackingListDetail
        template={selectedTemplate}
        onBack={() => setSelectedPackingTemplateId(null)}
        onOpenTemplate={(id) => setSelectedPackingTemplateId(id)}
      />
    );
  }

  const activeLibraryCount = packingItemLibrary.filter((l) => !l.archived).length;

  return (
    <div className="space-y-5" data-testid="packing-section">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#0A0A0A]">
            Packing lists
          </h2>
          <p className="text-xs sm:text-sm text-[#5C5C5C] mt-0.5">
            Paste a list from WhatsApp or type items in. Reusable across services, rehearsals, and external meetings.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canCreate && (
            <>
              <button
                type="button"
                data-testid="open-item-library-btn"
                onClick={() => setLibraryModalOpen(true)}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-2xl bg-white border border-[#0A0A0A]/15 text-xs font-extrabold text-[#0A0A0A] hover:border-[#0A0A0A] transition-colors"
              >
                <BookMarked className="w-4 h-4" />
                <span>Item library ({activeLibraryCount})</span>
              </button>
              <button
                type="button"
                data-testid="new-packing-list-btn"
                onClick={() => setNewModalOpen(true)}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-2xl bg-[#0A0A0A] text-[#FFC20E] text-sm font-extrabold hover:bg-[#1E1E1E] active:scale-[0.98] transition-all"
              >
                <Plus className="w-4 h-4" />
                <span>New packing list</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Filters (shown once at least one list exists) */}
      {packingTemplates.length > 0 && (
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-[#737373] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search lists, gear, or bags..."
              className="w-full min-h-[42px] pl-10 pr-3.5 py-2 rounded-2xl bg-white border border-[#0A0A0A]/12 text-xs sm:text-sm font-semibold text-[#0A0A0A]"
            />
          </div>

          <select
            value={eventFilter}
            onChange={(e) => setEventFilter(e.target.value as PackingEventType | 'all')}
            aria-label="Filter by event type"
            className="min-h-[42px] px-3 py-2 rounded-2xl bg-white border border-[#0A0A0A]/12 text-xs font-bold text-[#0A0A0A]"
          >
            <option value="all">All events</option>
            {PACKING_EVENT_TYPES.map((et) => (
              <option key={et} value={et}>
                {PACKING_EVENT_TYPE_LABELS[et]}
              </option>
            ))}
          </select>

          {canFilterUnits && (
            <select
              value={packingUnitFilter}
              onChange={(e) => setPackingUnitFilter(e.target.value as AssignableUnitId | 'all')}
              aria-label="Filter by unit"
              className="min-h-[42px] px-3 py-2 rounded-2xl bg-white border border-[#0A0A0A]/12 text-xs font-bold text-[#0A0A0A]"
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
      )}

      {/* Template Grid or Crisp Empty State (Zero Hardcoded Lists) */}
      {filteredTemplates.length === 0 ? (
        <div
          data-testid="packing-empty-state"
          className="rounded-3xl bg-white border border-[#0A0A0A]/10 p-8 sm:p-12 text-center space-y-4"
        >
          <div className="w-14 h-14 rounded-2xl bg-[#FFF4CC] border border-[#FFC20E] flex items-center justify-center mx-auto">
            <Backpack className="w-7 h-7 text-[#0A0A0A]" />
          </div>
          <div className="max-w-md mx-auto space-y-1.5">
            <h3 className="font-display text-lg font-extrabold text-[#0A0A0A]">
              {packingTemplates.length === 0
                ? 'No packing lists yet'
                : 'No packing lists match your filter'}
            </h3>
            <p className="text-sm text-[#5C5C5C]">
              {packingTemplates.length === 0
                ? canCreate
                  ? 'Paste your first list straight from WhatsApp or start blank and type items in. Every item and bag is remembered automatically for next time.'
                  : 'Your unit head will publish packing lists here when ready.'
                : 'Try clearing the search or event filter above.'}
            </p>
          </div>
          {canCreate && packingTemplates.length === 0 && (
            <button
              type="button"
              onClick={() => setNewModalOpen(true)}
              className="inline-flex items-center gap-2 min-h-[46px] px-5 py-2.5 rounded-2xl bg-[#FFC20E] text-[#0A0A0A] text-sm font-extrabold hover:bg-[#eab108] transition-colors"
            >
              <ClipboardPaste className="w-4 h-4" />
              <span>Paste your first packing list</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredTemplates.map((tpl) => {
            const latestRun = packingRuns.find((r) => r.templateId === tpl.id) || null;
            const prog = computePackingProgress(tpl, latestRun);
            const uTheme = getUnitTheme(tpl.unitId);

            return (
              <button
                key={tpl.id}
                type="button"
                data-testid={`packing-template-card-${tpl.id}`}
                onClick={() => setSelectedPackingTemplateId(tpl.id)}
                className="text-left rounded-3xl bg-white border border-[#0A0A0A]/12 hover:border-[#0A0A0A] p-5 space-y-3.5 transition-all hover:shadow-md active:scale-[0.99]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wide ${
                          uTheme?.badgeIconBgClass || 'bg-[#0A0A0A] text-[#FFC20E]'
                        }`}
                      >
                        {getUnitName(tpl.unitId, units)}
                      </span>
                      <span className="text-[11px] font-bold text-[#5C5C5C]">
                        {PACKING_EVENT_TYPE_LABELS[tpl.eventType]}
                      </span>
                    </div>
                    <h3 className="font-display text-base sm:text-lg font-extrabold text-[#0A0A0A] leading-snug">
                      {tpl.title}
                    </h3>
                  </div>
                  <span className="w-9 h-9 rounded-xl bg-[#FAFAF7] border border-[#0A0A0A]/10 flex items-center justify-center shrink-0 text-[#0A0A0A]">
                    <ArrowRight className="w-4 h-4" />
                  </span>
                </div>

                {/* Metrics row */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-bold text-[#5C5C5C] tabular-nums">
                  <span>
                    <strong className="text-[#0A0A0A]">{prog.totalItems}</strong> item
                    {prog.totalItems === 1 ? '' : 's'}
                  </span>
                  <span>
                    <strong className="text-[#0A0A0A]">{prog.totalContainers}</strong> bag
                    {prog.totalContainers === 1 ? '' : 's'}
                  </span>
                  {latestRun && (
                    <span className="text-emerald-700">
                      {prog.packedItems}/{prog.totalItems} packed
                    </span>
                  )}
                </div>

                {/* Progress bar */}
                {latestRun && (
                  <div className="h-1.5 rounded-full bg-[#0A0A0A]/8 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#FFC20E]"
                      style={{ width: `${prog.itemPercent}%` }}
                    />
                  </div>
                )}

                {/* Alert badges: Do not bring & Under repair/Rented */}
                <div className="flex flex-wrap items-center gap-2">
                  {tpl.doNotBring.length > 0 && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 border border-red-200 text-[11px] font-extrabold text-red-800">
                      <Ban className="w-3 h-3" />
                      <span>{tpl.doNotBring.length} do not bring</span>
                    </span>
                  )}
                  {prog.warningItemCount > 0 && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-300 text-[11px] font-extrabold text-amber-900">
                      <AlertTriangle className="w-3 h-3" />
                      <span>{prog.warningItemCount} gear alert{prog.warningItemCount === 1 ? '' : 's'}</span>
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Modals */}
      <NewPackingListModal
        open={newModalOpen}
        onClose={() => setNewModalOpen(false)}
        defaultUnitId={defaultUnitId}
        onCreated={(created) => setSelectedPackingTemplateId(created.id)}
      />

      <PackingLibraryModal
        open={libraryModalOpen}
        onClose={() => setLibraryModalOpen(false)}
        unitFilter={canFilterUnits ? packingUnitFilter : defaultUnitId}
      />
    </div>
  );
}
