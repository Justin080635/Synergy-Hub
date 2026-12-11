import React, { useMemo, useState } from 'react';
import { Archive, ArchiveRestore, BookMarked, Check, Merge, Pencil, Search, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { getUnitName } from '../../domain/permissions';
import type { AssignableUnitId } from '../../types/synergy';

interface PackingLibraryModalProps {
  open: boolean;
  onClose: () => void;
  unitFilter: AssignableUnitId | 'all';
}

export function PackingLibraryModal({
  open,
  onClose,
  unitFilter,
}: PackingLibraryModalProps) {
  const {
    units,
    packingItemLibrary,
    renamePackingLibraryItem,
    mergePackingLibraryItems,
    archivePackingLibraryItem,
  } = useAuth();

  const [search, setSearch] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [mergingId, setMergingId] = useState<string | null>(null);
  const [mergeTargetId, setMergeTargetId] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return packingItemLibrary.filter((item) => {
      if (!showArchived && item.archived) return false;
      if (unitFilter !== 'all' && item.unitId !== unitFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.usualContainer.toLowerCase().includes(q) ||
        item.usualNote.toLowerCase().includes(q)
      );
    });
  }, [packingItemLibrary, search, showArchived, unitFilter]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-[#0A0A0A]/60 p-0 md:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Packing item library manager"
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-t-3xl md:rounded-3xl bg-[#FAFAF7] border border-[#0A0A0A]/12 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-4 bg-[#0A0A0A] text-white shrink-0">
          <div className="flex items-center gap-2.5">
            <BookMarked className="w-5 h-5 text-[#FFC20E]" />
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#FFC20E]">
                Team item memory
              </p>
              <h2 className="font-display text-base font-extrabold">
                Item Library ({packingItemLibrary.filter((i) => !i.archived).length})
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close item library"
            className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 bg-white border-b border-[#0A0A0A]/10 flex flex-wrap items-center gap-3 shrink-0">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search remembered items or bags..."
              className="w-full min-h-[40px] pl-9 pr-3 py-1.5 rounded-xl bg-[#FAFAF7] border border-[#0A0A0A]/12 text-xs font-semibold text-[#0A0A0A]"
            />
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-bold text-[#0A0A0A] cursor-pointer">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
              className="w-4 h-4 accent-[#0A0A0A]"
            />
            <span>Show archived</span>
          </label>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {filtered.length === 0 ? (
            <div className="rounded-2xl bg-white border border-dashed border-[#0A0A0A]/20 p-8 text-center text-sm text-[#5C5C5C]">
              No remembered items yet. Items and bags are saved automatically whenever you create or update a packing list.
            </div>
          ) : (
            filtered.map((item) => {
              const mergeCandidates = packingItemLibrary.filter(
                (other) => other.id !== item.id && !other.archived && other.unitId === item.unitId,
              );

              return (
                <div
                  key={item.id}
                  className={`rounded-2xl bg-white border p-3.5 space-y-2.5 ${
                    item.archived ? 'border-[#0A0A0A]/10 opacity-65' : 'border-[#0A0A0A]/12'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      {editingId === item.id ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="flex-1 min-h-[36px] px-2.5 py-1 rounded-lg bg-[#FAFAF7] border border-[#0A0A0A] text-sm font-bold"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              if (editName.trim()) {
                                await renamePackingLibraryItem(item.id, editName.trim());
                              }
                              setEditingId(null);
                            }}
                            aria-label="Save rename"
                            className="w-9 h-9 rounded-lg bg-[#0A0A0A] text-[#FFC20E] flex items-center justify-center"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            aria-label="Cancel rename"
                            className="w-9 h-9 rounded-lg border border-[#0A0A0A]/15 flex items-center justify-center"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm font-extrabold text-[#0A0A0A]">{item.name}</p>
                            <span className="text-[11px] font-bold text-[#5C5C5C] tabular-nums">
                              Used {item.useCount}× · Usual qty {item.usualQuantity}
                            </span>
                            {item.archived && (
                              <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-neutral-200 text-neutral-700">
                                Archived
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#5C5C5C] mt-0.5">
                            {[
                              getUnitName(item.unitId, units),
                              item.usualContainer && `Bag: ${item.usualContainer}`,
                              item.usualNote && `Note: ${item.usualNote}`,
                              item.usualRememberNote && `Remember: ${item.usualRememberNote}`,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        </>
                      )}
                    </div>

                    {editingId !== item.id && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(item.id);
                            setEditName(item.name);
                          }}
                          title="Rename"
                          aria-label={`Rename ${item.name}`}
                          className="w-9 h-9 rounded-xl border border-[#0A0A0A]/12 hover:bg-[#FAFAF7] flex items-center justify-center text-[#0A0A0A]"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {mergeCandidates.length > 0 && !item.archived && (
                          <button
                            type="button"
                            onClick={() => {
                              setMergingId(mergingId === item.id ? null : item.id);
                              setMergeTargetId(mergeCandidates[0]?.id || '');
                            }}
                            title="Merge into another item"
                            aria-label={`Merge ${item.name}`}
                            className="w-9 h-9 rounded-xl border border-[#0A0A0A]/12 hover:bg-[#FFF8DB] flex items-center justify-center text-[#0A0A0A]"
                          >
                            <Merge className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void archivePackingLibraryItem(item.id, !item.archived)}
                          title={item.archived ? 'Restore' : 'Archive'}
                          aria-label={item.archived ? `Restore ${item.name}` : `Archive ${item.name}`}
                          className="w-9 h-9 rounded-xl border border-[#0A0A0A]/12 hover:bg-red-50 flex items-center justify-center text-[#0A0A0A]"
                        >
                          {item.archived ? (
                            <ArchiveRestore className="w-3.5 h-3.5" />
                          ) : (
                            <Archive className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    )}
                  </div>

                  {mergingId === item.id && mergeCandidates.length > 0 && (
                    <div className="rounded-xl bg-[#FFF8DB] border border-[#FFC20E] p-3 flex flex-wrap items-center gap-2">
                      <span className="text-xs font-extrabold text-[#0A0A0A]">Merge into:</span>
                      <select
                        value={mergeTargetId}
                        onChange={(e) => setMergeTargetId(e.target.value)}
                        className="flex-1 min-w-[160px] min-h-[36px] px-2.5 rounded-lg bg-white border border-[#0A0A0A]/20 text-xs font-bold text-[#0A0A0A]"
                      >
                        {mergeCandidates.map((cand) => (
                          <option key={cand.id} value={cand.id}>
                            {cand.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={async () => {
                          if (mergeTargetId) {
                            await mergePackingLibraryItems(item.id, mergeTargetId);
                            setMergingId(null);
                          }
                        }}
                        className="min-h-[36px] px-3 rounded-lg bg-[#0A0A0A] text-[#FFC20E] text-xs font-extrabold"
                      >
                        Confirm merge
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
