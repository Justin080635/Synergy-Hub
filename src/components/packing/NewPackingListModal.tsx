import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  BookmarkCheck,
  Check,
  ClipboardPaste,
  Plus,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  buildNewListSuggestions,
  DEFAULT_CATEGORY_LABEL,
  makePackingId,
  PACKING_EVENT_TYPE_LABELS,
  PACKING_EVENT_TYPES,
  parsePastedPackingList,
  parsedLineToPackingItem,
} from '../../domain/packingLists';
import { fixUnclearPackingLinesWithAi } from '../../lib/packingApi';
import type {
  AssignableUnitId,
  PackingEventType,
  PackingItem,
  PackingLibraryItem,
  PackingTemplate,
  ParsedPackingLine,
} from '../../types/synergy';
import { getUnitName } from '../../domain/permissions';

interface NewPackingListModalProps {
  open: boolean;
  onClose: () => void;
  defaultUnitId: AssignableUnitId;
  onCreated: (template: PackingTemplate) => void;
}

export function NewPackingListModal({
  open,
  onClose,
  defaultUnitId,
  onCreated,
}: NewPackingListModalProps) {
  const {
    profile,
    units,
    packingTemplates,
    packingItemLibrary,
    createPackingTemplate,
  } = useAuth();

  const canChooseAnyUnit = profile?.role === 'admin' || profile?.role === 'hod';

  const [step, setStep] = useState<'paste' | 'preview'>('paste');
  const [title, setTitle] = useState('');
  const [eventType, setEventType] = useState<PackingEventType>('sunday');
  const [unitId, setUnitId] = useState<AssignableUnitId>(defaultUnitId);
  const [rawPaste, setRawPaste] = useState('');

  const [previewItems, setPreviewItems] = useState<ParsedPackingLine[]>([]);
  const [doNotBring, setDoNotBring] = useState<string[]>([]);
  const [newDoNotBringInput, setNewDoNotBringInput] = useState('');
  const [notes, setNotes] = useState('');
  const [unreadableLines, setUnreadableLines] = useState<
    { lineNumber: number; rawLine: string; reason: string }[]
  >([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiBanner, setAiBanner] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showOriginalOnMobile, setShowOriginalOnMobile] = useState(false);

  const suggestions = useMemo(
    () => buildNewListSuggestions(packingItemLibrary, packingTemplates, eventType, unitId),
    [eventType, packingItemLibrary, packingTemplates, unitId],
  );

  const knownContainers = useMemo(() => {
    const set = new Set<string>();
    packingItemLibrary.forEach((l) => {
      if (!l.archived && l.usualContainer) set.add(l.usualContainer);
    });
    return Array.from(set).slice(0, 20);
  }, [packingItemLibrary]);

  if (!open) return null;

  const resetAndClose = () => {
    setStep('paste');
    setTitle('');
    setRawPaste('');
    setPreviewItems([]);
    setDoNotBring([]);
    setNotes('');
    setUnreadableLines([]);
    setAiBanner(null);
    onClose();
  };

  const handleConvert = () => {
    const parsed = parsePastedPackingList(rawPaste, { fallbackTitle: title });
    if (!title.trim() && parsed.detectedTitle) {
      setTitle(parsed.detectedTitle);
    }
    setPreviewItems(parsed.items);
    setDoNotBring(parsed.doNotBring);
    setNotes(parsed.notes);
    setUnreadableLines(parsed.unreadableLines);
    setAiBanner(null);
    setStep('preview');
  };

  const handleStartBlank = async () => {
    const effectiveTitle = title.trim() || `${PACKING_EVENT_TYPE_LABELS[eventType]} Packing List`;
    setSaving(true);
    try {
      const created = await createPackingTemplate({
        title: effectiveTitle,
        eventType,
        unitId,
        items: [],
        doNotBring: [],
        notes: '',
      });
      if (created) {
        onCreated(created);
        resetAndClose();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleAddSuggestionItems = (libItems: PackingLibraryItem[]) => {
    const lines = libItems.map((lib) => {
      const qty = lib.usualQuantity > 1 ? `${lib.usualQuantity} ` : '';
      const bag = lib.usualContainer ? ` in ${lib.usualContainer}` : '';
      const note = lib.usualNote ? ` (${lib.usualNote})` : '';
      const rem = lib.usualRememberNote ? ` [Remember: ${lib.usualRememberNote}]` : '';
      return `${qty}${lib.name}${note}${bag}${rem}`;
    });
    setRawPaste((prev) => (prev.trim() ? `${prev.trim()}\n${lines.join('\n')}` : lines.join('\n')));
  };

  const handleFixWithAi = async () => {
    const flagged = previewItems.filter((it) => it.needsReview);
    const targetLines =
      flagged.length > 0
        ? flagged.map((f) => ({ lineNumber: f.lineNumber, rawLine: f.rawLine }))
        : unreadableLines.map((u) => ({ lineNumber: u.lineNumber, rawLine: u.rawLine }));

    if (targetLines.length === 0) return;

    setAiLoading(true);
    setAiBanner(null);
    try {
      const res = await fixUnclearPackingLinesWithAi({
        unreadableLines: targetLines,
        listTitle: title,
        knownContainers,
      });

      if (res.items.length > 0) {
        const flaggedIds = new Set(flagged.map((f) => f.tempId));
        setPreviewItems((prev) => [
          ...prev.filter((it) => !flaggedIds.has(it.tempId)),
          ...res.items,
        ]);
        setUnreadableLines([]);
      }
      if (res.doNotBring.length > 0) {
        setDoNotBring((prev) => Array.from(new Set([...prev, ...res.doNotBring])));
      }
      if (res.notes.trim()) {
        setNotes((prev) => (prev.trim() ? `${prev.trim()}\n${res.notes.trim()}` : res.notes.trim()));
      }
      if (res.warning) {
        setAiBanner(res.warning);
      } else {
        setAiBanner(`Cleaned ${targetLines.length} unclear line${targetLines.length === 1 ? '' : 's'}.`);
      }
    } finally {
      setAiLoading(false);
    }
  };

  const updatePreviewRow = (tempId: string, patch: Partial<ParsedPackingLine>) => {
    setPreviewItems((prev) =>
      prev.map((row) =>
        row.tempId === tempId
          ? { ...row, ...patch, needsReview: false, parseWarning: '' }
          : row,
      ),
    );
  };

  const removePreviewRow = (tempId: string) => {
    setPreviewItems((prev) => prev.filter((row) => row.tempId !== tempId));
  };

  const addBlankPreviewRow = () => {
    setPreviewItems((prev) => [
      ...prev,
      {
        tempId: makePackingId('pl'),
        lineNumber: prev.length + 1,
        rawLine: '',
        name: '',
        quantity: 1,
        category: DEFAULT_CATEGORY_LABEL,
        container: '',
        note: '',
        rememberNote: '',
        optional: false,
        status: 'ready',
        assignedToName: '',
        needsReview: false,
        parseWarning: '',
      },
    ]);
  };

  const handleAddDoNotBring = () => {
    const clean = newDoNotBringInput.trim();
    if (!clean) return;
    if (!doNotBring.some((d) => d.toLowerCase() === clean.toLowerCase())) {
      setDoNotBring((prev) => [...prev, clean]);
    }
    setNewDoNotBringInput('');
  };

  const handleSave = async () => {
    const finalTitle = title.trim() || `${PACKING_EVENT_TYPE_LABELS[eventType]} Packing List`;
    const validItems: PackingItem[] = previewItems
      .filter((row) => row.name.trim().length > 0)
      .map(parsedLineToPackingItem);

    setSaving(true);
    try {
      const created = await createPackingTemplate({
        title: finalTitle,
        eventType,
        unitId,
        items: validItems,
        doNotBring,
        notes,
      });
      if (created) {
        onCreated(created);
        resetAndClose();
      }
    } finally {
      setSaving(false);
    }
  };

  const flaggedCount = previewItems.filter((it) => it.needsReview).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-[#0A0A0A]/60 p-0 md:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="New packing list"
    >
      <div className="w-full max-w-5xl max-h-[94vh] flex flex-col rounded-t-3xl md:rounded-3xl bg-[#FAFAF7] border border-[#0A0A0A]/12 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 bg-[#0A0A0A] text-white shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {step === 'preview' && (
              <button
                type="button"
                onClick={() => setStep('paste')}
                className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0 transition-colors"
                aria-label="Back to paste step"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#FFC20E]">
                {step === 'paste' ? 'Step 1 of 2 · Paste or build' : 'Step 2 of 2 · Review & save'}
              </p>
              <h2 className="font-display text-lg font-extrabold truncate">
                {step === 'paste' ? 'New packing list' : title.trim() || 'Preview packing list'}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {step === 'paste' ? (
            <div className="space-y-5">
              {/* Three Core Fields */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="packing-list-title"
                    className="block text-xs font-extrabold uppercase tracking-wide text-[#0A0A0A] mb-1.5"
                  >
                    List title
                  </label>
                  <input
                    id="packing-list-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Sunday Service Audio Pack (auto-filled from heading if pasted)"
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white border border-[#0A0A0A]/15 text-sm font-semibold text-[#0A0A0A] placeholder:text-[#737373] focus:outline-none focus:border-[#0A0A0A]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="packing-event-type"
                      className="block text-xs font-extrabold uppercase tracking-wide text-[#0A0A0A] mb-1.5"
                    >
                      Event type
                    </label>
                    <select
                      id="packing-event-type"
                      value={eventType}
                      onChange={(e) => setEventType(e.target.value as PackingEventType)}
                      className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-white border border-[#0A0A0A]/15 text-sm font-semibold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                    >
                      {PACKING_EVENT_TYPES.map((et) => (
                        <option key={et} value={et}>
                          {PACKING_EVENT_TYPE_LABELS[et]}
                        </option>
                      ))}
                    </select>
                  </div>

                  {canChooseAnyUnit && (
                    <div>
                      <label
                        htmlFor="packing-unit-select"
                        className="block text-xs font-extrabold uppercase tracking-wide text-[#0A0A0A] mb-1.5"
                      >
                        Unit
                      </label>
                      <select
                        id="packing-unit-select"
                        value={unitId}
                        onChange={(e) => setUnitId(e.target.value as AssignableUnitId)}
                        className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-white border border-[#0A0A0A]/15 text-sm font-semibold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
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
              </div>

              {/* Memory Suggestions (from Item Library — only shown once the team has created at least 1 list) */}
              {suggestions.length > 0 && (
                <div className="space-y-2.5" data-testid="packing-memory-suggestions">
                  <p className="text-xs font-extrabold uppercase tracking-wide text-[#5C5C5C]">
                    Remembered from your {getUnitName(unitId, units)} lists
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {suggestions.map((sug) => (
                      <div
                        key={sug.id}
                        className="rounded-2xl bg-[#FFF8DB] border border-[#FFC20E]/70 p-3.5 flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#0A0A0A]">
                            <BookmarkCheck className="w-4 h-4 shrink-0 text-[#0A0A0A]" />
                            <span className="leading-snug">{sug.headline}</span>
                          </div>
                          <p className="text-xs text-[#5C5C5C] mt-1 line-clamp-2">{sug.detail}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAddSuggestionItems(sug.items)}
                          className="shrink-0 min-h-[38px] px-3 py-1.5 rounded-xl bg-[#0A0A0A] text-[#FFC20E] text-xs font-extrabold hover:bg-[#1E1E1E] transition-colors"
                        >
                          Add {sug.items.length}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Big Paste Box */}
              <div>
                <label
                  htmlFor="packing-paste-textarea"
                  className="block text-xs font-extrabold uppercase tracking-wide text-[#0A0A0A] mb-1.5"
                >
                  Paste your list here
                </label>
                <textarea
                  id="packing-paste-textarea"
                  rows={10}
                  value={rawPaste}
                  onChange={(e) => setRawPaste(e.target.value)}
                  placeholder={`Paste your list here — WhatsApp messages, numbered lists, or plain lines all work.\n\nExample:\n[SUNDAY PACKING LIST]\n*1.* Two wireless mics (check batteries) inside the small white sack\n*2.* 4 speaker stands in brown bag\n3) Spare power extension (if it's in the store)\n\nDo not bring: old mixer, broken tripod\nPlease use the list to cross-check before loading.`}
                  className="w-full rounded-2xl bg-white border border-[#0A0A0A]/15 p-4 text-sm font-medium text-[#0A0A0A] placeholder:text-[#8A8A8A] leading-relaxed focus:outline-none focus:border-[#0A0A0A]"
                />
                <p className="text-xs text-[#5C5C5C] mt-1.5">
                  Reads headings, word or digit quantities, brackets as notes, bags/sacks, optional cues, &ldquo;Do not bring&rdquo; lines, and closing notes without needing AI.
                </p>
              </div>
            </div>
          ) : (
            /* Step 2: Side-by-side Original Text + Editable Preview */
            <div className="space-y-4">
              {aiBanner && (
                <div className="rounded-xl bg-[#FFF8DB] border border-[#FFC20E] px-4 py-2.5 text-xs font-bold text-[#0A0A0A]">
                  {aiBanner}
                </div>
              )}

              {flaggedCount > 0 && (
                <div className="rounded-2xl bg-amber-50 border border-amber-300 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-amber-950">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>
                      {flaggedCount} line{flaggedCount === 1 ? '' : 's'} looked unclear. Edit below or let AI clean just those lines.
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={aiLoading}
                    onClick={() => void handleFixWithAi()}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#0A0A0A] text-[#FFC20E] text-xs font-extrabold hover:bg-[#1E1E1E] disabled:opacity-50"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    <span>{aiLoading ? 'Fixing...' : 'Fix with AI'}</span>
                  </button>
                </div>
              )}

              {/* Mobile toggle for Original Pasted Text */}
              {rawPaste.trim().length > 0 && (
                <div className="lg:hidden">
                  <button
                    type="button"
                    onClick={() => setShowOriginalOnMobile((v) => !v)}
                    className="text-xs font-extrabold text-[#0A0A0A] underline underline-offset-4"
                  >
                    {showOriginalOnMobile ? 'Hide original pasted text' : 'Compare with original pasted text'}
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Left Column: Editable Structured Preview */}
                <div className={rawPaste.trim() ? 'lg:col-span-8 space-y-4' : 'lg:col-span-12 space-y-4'}>
                  {/* Title quick edit */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase tracking-wide text-[#5C5C5C] mb-1">
                      List title
                    </label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder={`${PACKING_EVENT_TYPE_LABELS[eventType]} Packing List`}
                      className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-white border border-[#0A0A0A]/15 text-sm font-extrabold text-[#0A0A0A]"
                    />
                  </div>

                  {/* Do Not Bring Preview */}
                  <div className="rounded-2xl bg-red-50/90 border border-red-200 p-3.5 space-y-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-red-800">
                      <Ban className="w-4 h-4" />
                      <span>Do not bring ({doNotBring.length})</span>
                    </div>
                    {doNotBring.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {doNotBring.map((entry) => (
                          <span
                            key={entry}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-red-200 text-xs font-bold text-red-900"
                          >
                            <span>{entry}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setDoNotBring((prev) => prev.filter((x) => x !== entry))
                              }
                              aria-label={`Remove ${entry}`}
                              className="text-red-600 hover:text-red-900"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newDoNotBringInput}
                        onChange={(e) => setNewDoNotBringInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddDoNotBring();
                          }
                        }}
                        placeholder="Add item to leave behind..."
                        className="flex-1 min-h-[38px] px-3 py-1.5 rounded-xl bg-white border border-red-200 text-xs font-semibold text-[#0A0A0A]"
                      />
                      <button
                        type="button"
                        onClick={handleAddDoNotBring}
                        className="min-h-[38px] px-3 rounded-xl bg-red-700 text-white text-xs font-bold hover:bg-red-800"
                      >
                        Add
                      </button>
                    </div>
                  </div>

                  {/* Editable Items List */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-extrabold uppercase tracking-wide text-[#0A0A0A]">
                        Items ({previewItems.length})
                      </h3>
                      <button
                        type="button"
                        onClick={addBlankPreviewRow}
                        className="inline-flex items-center gap-1 text-xs font-extrabold text-[#0A0A0A] hover:underline"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add row</span>
                      </button>
                    </div>

                    {previewItems.length === 0 ? (
                      <div className="rounded-2xl bg-white border border-dashed border-[#0A0A0A]/20 p-6 text-center text-sm text-[#5C5C5C]">
                        No items detected yet. Add a row or go back and paste your list.
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {previewItems.map((row) => (
                          <div
                            key={row.tempId}
                            className={`rounded-2xl bg-white border p-3.5 space-y-2.5 ${
                              row.needsReview
                                ? 'border-amber-400 bg-amber-50/40'
                                : 'border-[#0A0A0A]/12'
                            }`}
                          >
                            {row.needsReview && row.parseWarning && (
                              <p className="text-[11px] font-bold text-amber-800 flex items-center gap-1.5">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                <span>{row.parseWarning}</span>
                              </p>
                            )}
                            <div className="grid grid-cols-12 gap-2">
                              <div className="col-span-3 sm:col-span-2">
                                <label className="block text-[10px] font-bold uppercase text-[#5C5C5C] mb-0.5">
                                  Qty
                                </label>
                                <input
                                  type="number"
                                  min={1}
                                  max={999}
                                  value={row.quantity}
                                  onChange={(e) =>
                                    updatePreviewRow(row.tempId, {
                                      quantity: Math.max(1, parseInt(e.target.value, 10) || 1),
                                    })
                                  }
                                  className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl bg-[#FAFAF7] border border-[#0A0A0A]/12 text-sm font-extrabold tabular-nums text-[#0A0A0A]"
                                />
                              </div>
                              <div className="col-span-9 sm:col-span-5">
                                <label className="block text-[10px] font-bold uppercase text-[#5C5C5C] mb-0.5">
                                  Item name
                                </label>
                                <input
                                  type="text"
                                  value={row.name}
                                  onChange={(e) =>
                                    updatePreviewRow(row.tempId, { name: e.target.value })
                                  }
                                  className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl bg-[#FAFAF7] border border-[#0A0A0A]/12 text-sm font-bold text-[#0A0A0A]"
                                />
                              </div>
                              <div className="col-span-10 sm:col-span-4">
                                <label className="block text-[10px] font-bold uppercase text-[#5C5C5C] mb-0.5">
                                  Bag / Container
                                </label>
                                <input
                                  type="text"
                                  value={row.container}
                                  onChange={(e) =>
                                    updatePreviewRow(row.tempId, { container: e.target.value })
                                  }
                                  placeholder="e.g. Brown bag"
                                  className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl bg-[#FAFAF7] border border-[#0A0A0A]/12 text-sm font-medium text-[#0A0A0A]"
                                />
                              </div>
                              <div className="col-span-2 sm:col-span-1 flex items-end justify-end">
                                <button
                                  type="button"
                                  onClick={() => removePreviewRow(row.tempId)}
                                  aria-label={`Remove ${row.name || 'item'}`}
                                  className="w-9 h-[38px] rounded-xl text-[#737373] hover:text-red-700 hover:bg-red-50 flex items-center justify-center"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <input
                                type="text"
                                value={row.note}
                                onChange={(e) =>
                                  updatePreviewRow(row.tempId, { note: e.target.value })
                                }
                                placeholder="Note (e.g. check batteries)"
                                className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-[#FAFAF7] border border-[#0A0A0A]/10 text-xs font-medium text-[#0A0A0A]"
                              />
                              <input
                                type="text"
                                value={row.rememberNote}
                                onChange={(e) =>
                                  updatePreviewRow(row.tempId, { rememberNote: e.target.value })
                                }
                                placeholder="Remember note (yellow cue)"
                                className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-[#FFFDF2] border border-[#FFC20E]/60 text-xs font-semibold text-[#0A0A0A]"
                              />
                              <div className="flex items-center justify-between gap-2">
                                <input
                                  type="text"
                                  value={row.category}
                                  onChange={(e) =>
                                    updatePreviewRow(row.tempId, { category: e.target.value })
                                  }
                                  placeholder="Category"
                                  className="flex-1 min-w-0 min-h-[36px] px-2.5 py-1.5 rounded-xl bg-[#FAFAF7] border border-[#0A0A0A]/10 text-xs font-medium text-[#0A0A0A]"
                                />
                                <label className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0A0A0A] shrink-0 cursor-pointer select-none">
                                  <input
                                    type="checkbox"
                                    checked={row.optional}
                                    onChange={(e) =>
                                      updatePreviewRow(row.tempId, { optional: e.target.checked })
                                    }
                                    className="w-4 h-4 accent-[#0A0A0A]"
                                  />
                                  <span>Optional</span>
                                </label>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Closing Notes */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase tracking-wide text-[#5C5C5C] mb-1">
                      List notes
                    </label>
                    <textarea
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Closing instructions for the packing team..."
                      className="w-full rounded-xl bg-white border border-[#0A0A0A]/12 p-3 text-xs font-medium text-[#0A0A0A]"
                    />
                  </div>
                </div>

                {/* Right Column: Side-by-side Original Pasted Text */}
                {rawPaste.trim().length > 0 && (
                  <aside
                    data-testid="packing-original-paste-pane"
                    className={`lg:col-span-4 rounded-2xl bg-white border border-[#0A0A0A]/12 p-4 space-y-2 lg:sticky lg:top-0 ${
                      showOriginalOnMobile ? 'block' : 'hidden lg:block'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-[#0A0A0A]">
                      <ClipboardPaste className="w-4 h-4 text-[#0A0A0A]" />
                      <span>Original pasted text</span>
                    </div>
                    <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-[#404040] bg-[#FAFAF7] rounded-xl p-3 border border-[#0A0A0A]/8 max-h-[55vh] overflow-y-auto">
                      {rawPaste}
                    </pre>
                  </aside>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 bg-white border-t border-[#0A0A0A]/10 shrink-0">
          {step === 'paste' ? (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleStartBlank()}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-[#0A0A0A]/15 text-xs font-extrabold text-[#0A0A0A] hover:bg-[#FAFAF7] transition-colors"
              >
                Or start blank &amp; type items
              </button>
              <button
                type="button"
                disabled={!rawPaste.trim()}
                onClick={handleConvert}
                className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#FFC20E] text-[#0A0A0A] text-sm font-extrabold hover:bg-[#eab108] disabled:opacity-40 transition-colors"
              >
                <ClipboardPaste className="w-4 h-4" />
                <span>Convert to list</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setStep('paste')}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-[#0A0A0A]/15 text-xs font-extrabold text-[#0A0A0A] hover:bg-[#FAFAF7]"
              >
                Back to paste
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave()}
                className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0A0A0A] text-[#FFC20E] text-sm font-extrabold hover:bg-[#1E1E1E] disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                <span>{saving ? 'Saving...' : 'Save packing list'}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
