import React, { useMemo, useRef, useState } from 'react';
import { Backpack, Check, Plus, X } from 'lucide-react';
import {
  DEFAULT_CATEGORY_LABEL,
  makePackingId,
  parseSinglePackingLine,
  parsedLineToPackingItem,
  suggestLibraryMatches,
} from '../../domain/packingLists';
import type {
  AssignableUnitId,
  PackingItem,
  PackingLibraryItem,
} from '../../types/synergy';

interface PackingTypeInBarProps {
  unitId: AssignableUnitId;
  library: PackingLibraryItem[];
  existingContainers: string[];
  onAddItem: (item: PackingItem) => Promise<void>;
  onTapLastAdded?: (itemId: string) => void;
}

const QUICK_QUANTITIES = [1, 2, 4, 6, 8];

export function PackingTypeInBar({
  unitId,
  library,
  existingContainers,
  onAddItem,
  onTapLastAdded,
}: PackingTypeInBarProps) {
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const [lastAdded, setLastAdded] = useState<PackingItem | null>(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  // Mobile sheet quick-tap state
  const [sheetText, setSheetText] = useState('');
  const [sheetQty, setSheetQty] = useState<number | null>(null);
  const [sheetContainer, setSheetContainer] = useState('');

  const inputRef = useRef<HTMLInputElement | null>(null);

  const suggestions = useMemo(
    () => (query.trim().length >= 1 ? suggestLibraryMatches(library, query, unitId, 5) : []),
    [library, query, unitId],
  );

  const sheetSuggestions = useMemo(
    () => (sheetText.trim().length >= 1 ? suggestLibraryMatches(library, sheetText, unitId, 4) : []),
    [library, sheetText, unitId],
  );

  const containerChips = useMemo(() => {
    const set = new Set<string>(existingContainers.filter(Boolean));
    library.forEach((l) => {
      if (!l.archived && l.unitId === unitId && l.usualContainer) {
        set.add(l.usualContainer);
      }
    });
    return Array.from(set).slice(0, 8);
  }, [existingContainers, library, unitId]);

  const submitSmartLine = async (
    rawText: string,
    overrides?: { qty?: number | null; container?: string },
  ) => {
    const trimmed = rawText.trim();
    if (!trimmed) return;

    const parsed = parseSinglePackingLine(trimmed);
    // Auto-fill from exact/best library match when container/note wasn't typed explicitly
    const exactMatch = suggestLibraryMatches(library, parsed.name, unitId, 1)[0];
    const isStrongMatch =
      exactMatch &&
      exactMatch.name.toLowerCase() === parsed.name.toLowerCase();

    const item: PackingItem = {
      ...parsedLineToPackingItem(parsed),
      quantity: overrides?.qty ?? parsed.quantity,
      container:
        overrides?.container?.trim() ||
        parsed.container ||
        (isStrongMatch ? exactMatch.usualContainer : ''),
      note: parsed.note || (isStrongMatch ? exactMatch.usualNote : ''),
      rememberNote: parsed.rememberNote || (isStrongMatch ? exactMatch.usualRememberNote : ''),
      category:
        parsed.category !== DEFAULT_CATEGORY_LABEL
          ? parsed.category
          : isStrongMatch && exactMatch.usualCategory
            ? exactMatch.usualCategory
            : DEFAULT_CATEGORY_LABEL,
    };

    setLastAdded(item);
    await onAddItem(item);
  };

  const handleDesktopSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    const toSubmit = query;
    setQuery('');
    await submitSmartLine(toSubmit);
    // Keep input focused for rapid entry
    inputRef.current?.focus();
  };

  const handlePickLibrarySuggestion = async (lib: PackingLibraryItem, fromSheet = false) => {
    const leadingQtyMatch = (fromSheet ? sheetText : query).trim().match(/^(\d{1,3})\s+/);
    const qty =
      (fromSheet && sheetQty) ||
      (leadingQtyMatch ? parseInt(leadingQtyMatch[1], 10) : lib.usualQuantity || 1);

    const item: PackingItem = {
      id: makePackingId('item'),
      name: lib.name,
      quantity: Math.max(1, qty),
      category: lib.usualCategory || DEFAULT_CATEGORY_LABEL,
      container: (fromSheet && sheetContainer) || lib.usualContainer || '',
      note: lib.usualNote || '',
      rememberNote: lib.usualRememberNote || '',
      optional: false,
      status: 'ready',
      assignedToUid: '',
      assignedToName: '',
    };

    setLastAdded(item);
    if (fromSheet) {
      setSheetText('');
      setSheetQty(null);
    } else {
      setQuery('');
    }
    await onAddItem(item);
    if (!fromSheet) {
      inputRef.current?.focus();
    }
  };

  const handleSheetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sheetText.trim()) return;
    const toSubmit = sheetText;
    const qtyOverride = sheetQty;
    const containerOverride = sheetContainer;
    setSheetText('');
    setSheetQty(null);
    await submitSmartLine(toSubmit, { qty: qtyOverride, container: containerOverride });
  };

  return (
    <>
      {/* Always-visible top Type-in Bar */}
      <div className="relative" data-testid="packing-type-in-bar">
        <form onSubmit={(e) => void handleDesktopSubmit(e)} className="flex items-center gap-2">
          <div className="relative flex-1">
            <input
              ref={inputRef}
              type="text"
              value={query}
              onFocus={() => setFocused(true)}
              onBlur={() => window.setTimeout(() => setFocused(false), 160)}
              onChange={(e) => setQuery(e.target.value)}
              placeholder='Type an item — e.g. "2 speaker stands (check condition) in brown bag"'
              aria-label="Type an item"
              className="w-full min-h-[46px] pl-4 pr-10 py-2.5 rounded-2xl bg-white border-2 border-[#0A0A0A]/15 text-sm font-semibold text-[#0A0A0A] placeholder:text-[#737373] focus:outline-none focus:border-[#0A0A0A] transition-colors"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  inputRef.current?.focus();
                }}
                aria-label="Clear input"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg text-[#737373] hover:text-[#0A0A0A] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            )}

            {/* Autocomplete dropdown from Team Item Library */}
            {focused && suggestions.length > 0 && (
              <div
                data-testid="packing-library-autocomplete"
                className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 rounded-2xl bg-white border border-[#0A0A0A]/15 shadow-xl overflow-hidden"
              >
                <p className="px-3.5 py-2 text-[10px] font-extrabold uppercase tracking-wider text-[#5C5C5C] bg-[#FAFAF7] border-b border-[#0A0A0A]/8">
                  Remembered items — tap to add with usual bag &amp; note
                </p>
                {suggestions.map((lib) => (
                  <button
                    key={lib.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      void handlePickLibrarySuggestion(lib, false);
                    }}
                    className="w-full px-3.5 py-2.5 text-left hover:bg-[#FFF8DB] flex items-center justify-between gap-3 border-b last:border-b-0 border-[#0A0A0A]/6 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-[#0A0A0A] truncate">
                        {lib.usualQuantity > 1 ? `${lib.usualQuantity}× ` : ''}
                        {lib.name}
                      </p>
                      <p className="text-xs text-[#5C5C5C] truncate">
                        {[
                          lib.usualContainer && `Bag: ${lib.usualContainer}`,
                          lib.usualNote,
                          lib.usualRememberNote && `Remember: ${lib.usualRememberNote}`,
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'Saved in item library'}
                      </p>
                    </div>
                    <span className="text-[11px] font-bold text-[#5C5C5C] tabular-nums shrink-0">
                      Used {lib.useCount}×
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={!query.trim()}
            className="shrink-0 inline-flex items-center justify-center gap-1.5 min-h-[46px] px-4 rounded-2xl bg-[#0A0A0A] text-[#FFC20E] text-sm font-extrabold hover:bg-[#1E1E1E] disabled:opacity-40 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">Add</span>
          </button>
        </form>

        {/* Compact tappable parsed chip for the item just added */}
        {lastAdded && (
          <div className="mt-2 flex items-center gap-2 flex-wrap">
            <button
              type="button"
              data-testid="packing-last-added-chip"
              onClick={() => onTapLastAdded?.(lastAdded.id)}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#FFF8DB] border border-[#FFC20E] text-xs font-bold text-[#0A0A0A] hover:bg-[#FFC20E]/40 transition-colors"
            >
              <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <span>
                Added: <strong>{lastAdded.quantity}× {lastAdded.name}</strong>
                {lastAdded.container ? ` · ${lastAdded.container}` : ''}
                {lastAdded.note ? ` (${lastAdded.note})` : ''}
              </span>
              <span className="underline underline-offset-2 text-[11px]">Tap to edit</span>
            </button>
            <button
              type="button"
              onClick={() => setLastAdded(null)}
              aria-label="Dismiss added chip"
              className="text-[#737373] hover:text-[#0A0A0A] p-1"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Mobile Floating "+ Add item" button */}
      <button
        type="button"
        data-testid="mobile-floating-add-item"
        onClick={() => setMobileSheetOpen(true)}
        className="md:hidden fixed bottom-20 right-4 z-30 inline-flex items-center gap-2 min-h-[48px] px-4 py-3 rounded-2xl bg-[#0A0A0A] text-[#FFC20E] text-sm font-extrabold shadow-xl border border-[#FFC20E]/40 active:scale-95 transition-transform"
      >
        <Plus className="w-4 h-4" />
        <span>Add item</span>
      </button>

      {/* Mobile Bottom Sheet with smart input + quick-tap quantity & container chips */}
      {mobileSheetOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 flex items-end bg-[#0A0A0A]/60"
          role="dialog"
          aria-modal="true"
          aria-label="Quick add packing item"
        >
          <div className="w-full rounded-t-3xl bg-[#FAFAF7] border-t border-[#0A0A0A]/15 p-5 pb-7 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Backpack className="w-5 h-5 text-[#0A0A0A]" />
                <h3 className="font-display text-base font-extrabold text-[#0A0A0A]">
                  Quick add item
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setMobileSheetOpen(false)}
                aria-label="Close quick add"
                className="w-10 h-10 rounded-xl bg-white border border-[#0A0A0A]/12 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSheetSubmit(e)} className="space-y-4">
              <input
                type="text"
                autoFocus
                value={sheetText}
                onChange={(e) => setSheetText(e.target.value)}
                placeholder='e.g. "2 speaker stands (check pins) in brown bag"'
                className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-white border-2 border-[#0A0A0A]/20 text-sm font-semibold text-[#0A0A0A]"
              />

              {sheetSuggestions.length > 0 && (
                <div className="rounded-2xl bg-white border border-[#0A0A0A]/12 overflow-hidden">
                  {sheetSuggestions.map((lib) => (
                    <button
                      key={lib.id}
                      type="button"
                      onClick={() => void handlePickLibrarySuggestion(lib, true)}
                      className="w-full px-3.5 py-2.5 text-left border-b last:border-b-0 border-[#0A0A0A]/8 flex items-center justify-between gap-2 active:bg-[#FFF8DB]"
                    >
                      <span className="text-xs font-extrabold text-[#0A0A0A] truncate">
                        {lib.usualQuantity > 1 ? `${lib.usualQuantity}× ` : ''}
                        {lib.name}
                      </span>
                      <span className="text-[11px] text-[#5C5C5C] shrink-0">
                        {lib.usualContainer || 'Tap to add'}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {/* Quick-tap Quantity Chips */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-extrabold uppercase tracking-wide text-[#5C5C5C]">
                  Quantity
                </p>
                <div className="flex flex-wrap gap-2">
                  {QUICK_QUANTITIES.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => setSheetQty((prev) => (prev === q ? null : q))}
                      className={`min-w-[48px] min-h-[44px] px-3 rounded-xl text-sm font-extrabold tabular-nums border transition-colors ${
                        sheetQty === q
                          ? 'bg-[#0A0A0A] text-[#FFC20E] border-[#0A0A0A]'
                          : 'bg-white text-[#0A0A0A] border-[#0A0A0A]/15'
                      }`}
                    >
                      {q}×
                    </button>
                  ))}
                </div>
              </div>

              {/* Quick-tap Container Chips */}
              {containerChips.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-extrabold uppercase tracking-wide text-[#5C5C5C]">
                    Bag / Container
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {containerChips.map((bag) => (
                      <button
                        key={bag}
                        type="button"
                        onClick={() => setSheetContainer((prev) => (prev === bag ? '' : bag))}
                        className={`min-h-[44px] px-3.5 rounded-xl text-xs font-extrabold border transition-colors ${
                          sheetContainer === bag
                            ? 'bg-[#FFC20E] text-[#0A0A0A] border-[#0A0A0A]'
                            : 'bg-white text-[#0A0A0A] border-[#0A0A0A]/15'
                        }`}
                      >
                        {bag}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={!sheetText.trim()}
                className="w-full min-h-[48px] rounded-2xl bg-[#0A0A0A] text-[#FFC20E] text-sm font-extrabold disabled:opacity-40"
              >
                Add to list
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
