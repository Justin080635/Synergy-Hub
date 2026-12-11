import React, { useEffect, useState } from 'react';
import { Check, ClipboardPaste, FileText, GitCompare, Merge, Plus, X } from 'lucide-react';
import {
  applyIncomingPackingMerge,
  detectDuplicatePackingItems,
  diffPackingTemplates,
  formatPackingTemplateAsText,
  parsePastedPackingList,
  parsedLineToPackingItem,
} from '../../domain/packingLists';
import type {
  PackingDuplicateMatch,
  PackingItem,
  PackingTemplate,
  PackingTextDiffSummary,
} from '../../types/synergy';

interface EditPackingTextModalProps {
  open: boolean;
  mode: 'edit_as_text' | 'paste_more';
  template: PackingTemplate;
  onClose: () => void;
  onApplyEditAsText: (
    next: { title: string; items: PackingItem[]; doNotBring: string[]; notes: string },
    summary: string,
  ) => Promise<void>;
  onApplyPasteMore: (
    mergedItems: PackingItem[],
    extraDoNotBring: string[],
    extraNotes: string,
    summary: string,
  ) => Promise<void>;
}

export function EditPackingTextModal({
  open,
  mode,
  template,
  onClose,
  onApplyEditAsText,
  onApplyPasteMore,
}: EditPackingTextModalProps) {
  const [text, setText] = useState('');
  const [step, setStep] = useState<'input' | 'confirm'>('input');
  const [saving, setSaving] = useState(false);

  // Edit-as-text state
  const [parsedNext, setParsedNext] = useState<{
    title: string;
    items: PackingItem[];
    doNotBring: string[];
    notes: string;
  } | null>(null);
  const [diff, setDiff] = useState<PackingTextDiffSummary | null>(null);

  // Paste-more state
  const [uniqueIncoming, setUniqueIncoming] = useState<PackingItem[]>([]);
  const [duplicates, setDuplicates] = useState<PackingDuplicateMatch[]>([]);
  const [extraDoNotBring, setExtraDoNotBring] = useState<string[]>([]);
  const [extraNotes, setExtraNotes] = useState('');

  useEffect(() => {
    if (!open) return;
    setStep('input');
    setParsedNext(null);
    setDiff(null);
    setUniqueIncoming([]);
    setDuplicates([]);
    setExtraDoNotBring([]);
    setExtraNotes('');
    if (mode === 'edit_as_text') {
      setText(formatPackingTemplateAsText(template));
    } else {
      setText('');
    }
  }, [mode, open, template]);

  if (!open) return null;

  const handleAnalyze = () => {
    const parsed = parsePastedPackingList(text, { fallbackTitle: template.title });
    const incomingItems = parsed.items
      .filter((p) => p.name.trim().length > 0)
      .map(parsedLineToPackingItem);

    if (mode === 'edit_as_text') {
      // Preserve existing item IDs & assignees when normalized names match
      const existingByLower = new Map<string, PackingItem[]>();
      template.items.forEach((it) => {
        const key = it.name.trim().toLowerCase();
        const arr = existingByLower.get(key) || [];
        arr.push(it);
        existingByLower.set(key, arr);
      });
      const usedIds = new Set<string>();

      const reconciledItems = incomingItems.map((inc) => {
        const bucket = existingByLower.get(inc.name.trim().toLowerCase()) || [];
        const match = bucket.find((m) => !usedIds.has(m.id));
        if (match) {
          usedIds.add(match.id);
          return {
            ...inc,
            id: match.id,
            assignedToUid:
              inc.assignedToName === match.assignedToName ? match.assignedToUid : '',
          };
        }
        return inc;
      });

      const nextObj = {
        title: parsed.detectedTitle.trim() || template.title,
        items: reconciledItems,
        doNotBring: parsed.doNotBring,
        notes: parsed.notes,
      };
      setParsedNext(nextObj);
      setDiff(diffPackingTemplates(template, nextObj));
      setStep('confirm');
    } else {
      const { uniqueIncoming: uniq, duplicates: dups } = detectDuplicatePackingItems(
        template.items,
        incomingItems,
      );
      setUniqueIncoming(uniq);
      setDuplicates(dups);
      setExtraDoNotBring(parsed.doNotBring);
      setExtraNotes(parsed.notes);
      setStep('confirm');
    }
  };

  const handleConfirm = async () => {
    setSaving(true);
    try {
      if (mode === 'edit_as_text' && parsedNext && diff) {
        const parts: string[] = [];
        if (diff.added.length) parts.push(`+${diff.added.length} added`);
        if (diff.removed.length) parts.push(`-${diff.removed.length} removed`);
        if (diff.changed.length) parts.push(`${diff.changed.length} changed`);
        if (diff.doNotBringAdded.length || diff.doNotBringRemoved.length) {
          parts.push('Do not bring updated');
        }
        const summary = parts.length > 0 ? `Edited as text (${parts.join(', ')})` : 'Edited as text';
        await onApplyEditAsText(parsedNext, summary);
      } else if (mode === 'paste_more') {
        const merged = applyIncomingPackingMerge(template.items, uniqueIncoming, duplicates);
        const mergedCount = duplicates.filter((d) => d.resolution === 'merge').length;
        const keptCount = duplicates.filter((d) => d.resolution === 'keep_both').length;
        const summary = `Pasted more items (+${uniqueIncoming.length + keptCount} added${mergedCount ? `, ${mergedCount} merged` : ''})`;
        await onApplyPasteMore(merged, extraDoNotBring, extraNotes, summary);
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-[#0A0A0A]/60 p-0 md:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'edit_as_text' ? 'Edit packing list as text' : 'Paste more items'}
    >
      <div className="w-full max-w-2xl max-h-[92vh] flex flex-col rounded-t-3xl md:rounded-3xl bg-[#FAFAF7] border border-[#0A0A0A]/12 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-4 bg-[#0A0A0A] text-white shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {mode === 'edit_as_text' ? (
              <FileText className="w-5 h-5 text-[#FFC20E] shrink-0" />
            ) : (
              <ClipboardPaste className="w-5 h-5 text-[#FFC20E] shrink-0" />
            )}
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#FFC20E]">
                {step === 'input'
                  ? mode === 'edit_as_text'
                    ? 'Edit full list as plain text'
                    : 'Append or merge pasted items'
                  : mode === 'edit_as_text'
                    ? 'Confirm change summary'
                    : 'Confirm items & duplicates'}
              </p>
              <h2 className="font-display text-base font-extrabold truncate">{template.title}</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {step === 'input' ? (
            <>
              <p className="text-xs font-medium text-[#5C5C5C]">
                {mode === 'edit_as_text'
                  ? 'Edit quantities, bags, notes, [Remember: ...], or Do not bring lines directly. You will review a clear diff before saving.'
                  : 'Paste extra lines from WhatsApp or notes. Duplicates will be detected so you can merge quantities or keep both.'}
              </p>
              <textarea
                rows={13}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={
                  mode === 'paste_more'
                    ? 'e.g.\n2 speaker stands (check rubber feet) in brown bag\n4 XLR cables in cable pouch'
                    : ''
                }
                className="w-full rounded-2xl bg-white border border-[#0A0A0A]/15 p-4 font-mono text-xs sm:text-sm leading-relaxed text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
              />
            </>
          ) : mode === 'edit_as_text' && diff ? (
            <div className="space-y-3" data-testid="edit-text-diff-summary">
              <div className="flex items-center gap-2 text-sm font-extrabold text-[#0A0A0A]">
                <GitCompare className="w-4 h-4" />
                <span>Change summary</span>
              </div>

              {!diff.hasChanges ? (
                <div className="rounded-2xl bg-white border border-[#0A0A0A]/12 p-4 text-sm font-semibold text-[#5C5C5C]">
                  No changes detected — everything matches the current list intact.
                </div>
              ) : (
                <div className="space-y-3">
                  {diff.added.length > 0 && (
                    <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 space-y-1.5">
                      <p className="text-xs font-extrabold uppercase tracking-wide text-emerald-800">
                        Added ({diff.added.length})
                      </p>
                      {diff.added.map((it) => (
                        <p key={it.id} className="text-xs font-bold text-emerald-950">
                          + {it.quantity}× {it.name}
                          {it.container ? ` (${it.container})` : ''}
                        </p>
                      ))}
                    </div>
                  )}

                  {diff.changed.length > 0 && (
                    <div className="rounded-2xl bg-[#FFF8DB] border border-[#FFC20E]/80 p-3.5 space-y-1.5">
                      <p className="text-xs font-extrabold uppercase tracking-wide text-[#0A0A0A]">
                        Changed ({diff.changed.length})
                      </p>
                      {diff.changed.map((ch, idx) => (
                        <p key={idx} className="text-xs font-semibold text-[#0A0A0A]">
                          <strong>{ch.name}:</strong> {ch.changes.join(', ')}
                        </p>
                      ))}
                    </div>
                  )}

                  {diff.removed.length > 0 && (
                    <div className="rounded-2xl bg-red-50 border border-red-200 p-3.5 space-y-1.5">
                      <p className="text-xs font-extrabold uppercase tracking-wide text-red-800">
                        Removed ({diff.removed.length})
                      </p>
                      {diff.removed.map((it) => (
                        <p key={it.id} className="text-xs font-bold text-red-950 line-through">
                          − {it.quantity}× {it.name}
                        </p>
                      ))}
                    </div>
                  )}

                  {(diff.doNotBringAdded.length > 0 || diff.doNotBringRemoved.length > 0) && (
                    <div className="rounded-2xl bg-white border border-[#0A0A0A]/12 p-3.5 text-xs space-y-1">
                      <p className="font-extrabold text-[#0A0A0A] uppercase tracking-wide">
                        Do not bring updated
                      </p>
                      {diff.doNotBringAdded.length > 0 && (
                        <p className="text-emerald-800 font-semibold">
                          + {diff.doNotBringAdded.join(', ')}
                        </p>
                      )}
                      {diff.doNotBringRemoved.length > 0 && (
                        <p className="text-red-700 font-semibold">
                          − {diff.doNotBringRemoved.join(', ')}
                        </p>
                      )}
                    </div>
                  )}

                  {(diff.titleChanged || diff.notesChanged) && (
                    <div className="rounded-2xl bg-white border border-[#0A0A0A]/12 p-3 text-xs font-semibold text-[#5C5C5C]">
                      {[diff.titleChanged && 'Title updated', diff.notesChanged && 'Notes updated']
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            /* Paste More Confirm + Duplicate Merge vs Keep Both */
            <div className="space-y-4" data-testid="paste-more-confirm">
              {duplicates.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-amber-900">
                    <Merge className="w-4 h-4" />
                    <span>Duplicate items detected ({duplicates.length})</span>
                  </div>
                  {duplicates.map((dup) => (
                    <div
                      key={dup.incomingTempId}
                      className="rounded-2xl bg-[#FFF8DB] border border-[#FFC20E] p-3.5 space-y-2.5"
                    >
                      <div className="text-xs text-[#0A0A0A]">
                        <p className="font-extrabold">
                          &ldquo;{dup.incomingItem.name}&rdquo; is already in this list (qty{' '}
                          {dup.existingItem.quantity})
                        </p>
                        <p className="text-[#5C5C5C] mt-0.5">
                          Pasted: {dup.incomingItem.quantity}× {dup.incomingItem.name}
                          {dup.incomingItem.note ? ` (${dup.incomingItem.note})` : ''}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setDuplicates((prev) =>
                              prev.map((d) =>
                                d.incomingTempId === dup.incomingTempId
                                  ? { ...d, resolution: 'merge' }
                                  : d,
                              ),
                            )
                          }
                          className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-extrabold border transition-colors ${
                            dup.resolution === 'merge'
                              ? 'bg-[#0A0A0A] text-[#FFC20E] border-[#0A0A0A]'
                              : 'bg-white text-[#0A0A0A] border-[#0A0A0A]/15'
                          }`}
                        >
                          Merge (new qty: {dup.existingItem.quantity + dup.incomingItem.quantity})
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDuplicates((prev) =>
                              prev.map((d) =>
                                d.incomingTempId === dup.incomingTempId
                                  ? { ...d, resolution: 'keep_both' }
                                  : d,
                              ),
                            )
                          }
                          className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-extrabold border transition-colors ${
                            dup.resolution === 'keep_both'
                              ? 'bg-[#0A0A0A] text-[#FFC20E] border-[#0A0A0A]'
                              : 'bg-white text-[#0A0A0A] border-[#0A0A0A]/15'
                          }`}
                        >
                          Keep both
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {uniqueIncoming.length > 0 && (
                <div className="rounded-2xl bg-white border border-[#0A0A0A]/12 p-3.5 space-y-1.5">
                  <p className="text-xs font-extrabold uppercase tracking-wide text-emerald-800">
                    New items to add ({uniqueIncoming.length})
                  </p>
                  {uniqueIncoming.map((it) => (
                    <p key={it.id} className="text-xs font-semibold text-[#0A0A0A]">
                      + {it.quantity}× {it.name}
                      {it.container ? ` (${it.container})` : ''}
                    </p>
                  ))}
                </div>
              )}

              {uniqueIncoming.length === 0 && duplicates.length === 0 && extraDoNotBring.length === 0 && (
                <p className="text-sm text-[#5C5C5C]">No new items found in pasted text.</p>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 px-5 py-4 bg-white border-t border-[#0A0A0A]/10 shrink-0">
          {step === 'input' ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-[#0A0A0A]/15 text-xs font-extrabold text-[#0A0A0A]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!text.trim()}
                onClick={handleAnalyze}
                className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#FFC20E] text-[#0A0A0A] text-sm font-extrabold hover:bg-[#eab108] disabled:opacity-40"
              >
                {mode === 'edit_as_text' ? (
                  <>
                    <GitCompare className="w-4 h-4" />
                    <span>Preview changes</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4" />
                    <span>Check items</span>
                  </>
                )}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setStep('input')}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-[#0A0A0A]/15 text-xs font-extrabold text-[#0A0A0A]"
              >
                Back to edit
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleConfirm()}
                className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0A0A0A] text-[#FFC20E] text-sm font-extrabold hover:bg-[#1E1E1E] disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                <span>
                  {saving
                    ? 'Saving...'
                    : mode === 'edit_as_text'
                      ? 'Confirm & save'
                      : 'Add to list'}
                </span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
