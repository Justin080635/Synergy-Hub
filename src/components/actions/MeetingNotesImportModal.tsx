import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ClipboardList, X } from 'lucide-react';
import { Button } from '../ui';
import { useAuth } from '../../context/AuthContext';
import {
  ACTION_CATEGORIES,
  parseMeetingNotesToActions,
} from '../../domain/actionPoints';
import {
  CANONICAL_UNIT_SLUGS,
  getUnitName,
  isAdminOrHodRole,
  isValidUnitSlug,
} from '../../domain/permissions';
import { matchMemberAccount } from '../../domain/rosterParser';
import { requestAiMeetingNotesExtraction } from '../../lib/actionPointsApi';
import type {
  ActionItemCategory,
  MeetingNoteExtractedItem,
  UnitSlug,
} from '../../types/synergy';

interface MeetingNotesImportModalProps {
  open: boolean;
  onClose: () => void;
}

const SAMPLE_NOTES_PLACEHOLDER = `Technical Leadership Review — 2026-12-09
- Tobi to replace Graphic Equalizer channel 2 insert cable by Friday
- Chidi will inspect Generator Changeover Panel phase B lug by 18 Dec
- Action: Update pre-service monitor soundcheck SOP before Sunday (Seun)`;

export function MeetingNotesImportModal({ open, onClose }: MeetingNotesImportModalProps) {
  const {
    profile,
    units,
    directory,
    memberDetailsByUid,
    submitMeetingActionItemsBatch,
  } = useAuth();

  const defaultUnit: UnitSlug = (profile?.unitId as UnitSlug) || 'console';
  const canPickAnyUnit = profile ? isAdminOrHodRole(profile.role) : false;

  const [step, setStep] = useState<'paste' | 'review'>('paste');
  const [rawNotes, setRawNotes] = useState('');
  const [sourceMeetingDate, setSourceMeetingDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [extracted, setExtracted] = useState<MeetingNoteExtractedItem[]>([]);
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorText, setErrorText] = useState('');

  const assignableMembers = useMemo(
    () =>
      directory
        .filter((m) => m.isActive !== false)
        .sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [directory],
  );

  const handleExtract = async () => {
    if (rawNotes.trim().length < 8) {
      setErrorText('Paste your meeting notes first.');
      return;
    }
    setExtracting(true);
    setErrorText('');

    const deterministic = parseMeetingNotesToActions({
      text: rawNotes,
      directory,
      memberDetailsByUid,
      units,
      defaultUnitId: defaultUnit,
    });

    if (deterministic.items.length > 0) {
      setSourceMeetingDate(deterministic.sourceMeetingDate);
      setExtracted(
        canPickAnyUnit
          ? deterministic.items
          : deterministic.items.map((it) => ({ ...it, unitId: defaultUnit })),
      );
      setStep('review');
      setExtracting(false);
      return;
    }

    // Fallback to optional Gemini extraction for unstructured prose
    const aiRes = await requestAiMeetingNotesExtraction({
      text: rawNotes,
      defaultUnitId: defaultUnit,
      memberNames: assignableMembers.map((m) => m.displayName),
    });

    if (aiRes.items.length > 0) {
      const mapped: MeetingNoteExtractedItem[] = aiRes.items.map((raw, idx) => {
        const targetUnit: UnitSlug =
          canPickAnyUnit && raw.unitId && isValidUnitSlug(raw.unitId)
            ? raw.unitId
            : defaultUnit;
        const match = raw.ownerName
          ? matchMemberAccount(raw.ownerName, directory, targetUnit, memberDetailsByUid)
          : { uid: '', displayName: '', photoURL: '', confidence: 'unmatched' as const, scorePercent: 0 };
        return {
          tempId: `ai-meet-${idx}`,
          text: raw.text.slice(0, 280),
          suggestedFix: '',
          category: (raw.category as ActionItemCategory) || 'equipment_fault',
          equipmentTag: raw.equipmentTag || '',
          unitId: targetUnit,
          rawOwnerName: raw.ownerName || '',
          ownerUid: match.uid,
          ownerName: match.displayName || raw.ownerName || '',
          ownerMatchConfidence: match.confidence,
          dueDate: raw.dueDate || '',
          severity: raw.severity || 'medium',
          selected: true,
        };
      });
      if (aiRes.sourceMeetingDate) setSourceMeetingDate(aiRes.sourceMeetingDate);
      setExtracted(mapped);
      setStep('review');
    } else {
      setErrorText(
        'No action lines were detected. Try putting each action item on its own line starting with "-" or a verb.',
      );
    }
    setExtracting(false);
  };

  const handleSaveAll = async () => {
    setSaving(true);
    const count = await submitMeetingActionItemsBatch(extracted, sourceMeetingDate);
    setSaving(false);
    if (count > 0) {
      setRawNotes('');
      setExtracted([]);
      setStep('paste');
      onClose();
    }
  };

  const selectedCount = extracted.filter((i) => i.selected).length;

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Paste meeting notes"
          data-testid="meeting-notes-modal"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#0A0A0A]/45 backdrop-blur-[2px]"
          />

          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.98 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full sm:max-w-2xl max-h-[90vh] overflow-y-auto bg-[#FAFAF7] border border-[#E5E5DF] rounded-t-[24px] sm:rounded-[22px] shadow-2xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-[11px] bg-[#0A0A0A] text-[#FFC20E] flex items-center justify-center shrink-0">
                  <ClipboardList className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="text-lg font-extrabold text-[#0A0A0A]">
                    {step === 'paste' ? 'Paste meeting notes' : 'Review extracted action points'}
                  </h3>
                  <p className="text-xs text-[#5C5C5C]">
                    {step === 'paste'
                      ? 'Turn bullet points from leadership or unit meetings into tracked action points.'
                      : 'Check owners, units, and due dates before saving.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close meeting notes tool"
                className="w-8 h-8 rounded-full border border-[#E5E5DF] bg-white text-[#525252] hover:text-[#0A0A0A] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {step === 'paste' ? (
              <div className="space-y-3">
                <textarea
                  rows={8}
                  value={rawNotes}
                  onChange={(e) => setRawNotes(e.target.value)}
                  placeholder={SAMPLE_NOTES_PLACEHOLDER}
                  data-testid="meeting-notes-textarea"
                  className="w-full rounded-[14px] border border-[#DFDFD8] bg-white p-3.5 text-sm text-[#0A0A0A] placeholder:text-[#9A9A92] focus:outline-none focus:border-[#0A0A0A]"
                />
                {errorText && (
                  <p className="text-xs font-semibold text-[#B91C1C]" role="alert">
                    {errorText}
                  </p>
                )}
                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setRawNotes(SAMPLE_NOTES_PLACEHOLDER)}
                    className="text-xs font-semibold text-[#5C5C5C] hover:text-[#0A0A0A] underline"
                  >
                    Fill example notes
                  </button>
                  <div className="flex items-center gap-2">
                    <Button variant="outlined" size="sm" onClick={onClose}>
                      Cancel
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={extracting || rawNotes.trim().length < 8}
                      onClick={() => void handleExtract()}
                      data-testid="meeting-notes-extract-btn"
                    >
                      {extracting ? 'Extracting...' : 'Extract action points'}
                    </Button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] bg-white border border-[#E6E6DF] px-3.5 py-2.5">
                  <label className="text-xs font-bold text-[#0A0A0A] flex items-center gap-2">
                    <span>Source meeting date:</span>
                    <input
                      type="date"
                      value={sourceMeetingDate}
                      onChange={(e) => setSourceMeetingDate(e.target.value)}
                      className="rounded-[8px] border border-[#DFDFD8] px-2 py-1 text-xs font-semibold"
                    />
                  </label>
                  <span className="text-xs font-semibold text-[#5C5C5C]">
                    {selectedCount} of {extracted.length} selected
                  </span>
                </div>

                <div className="space-y-2.5 max-h-[48vh] overflow-y-auto pr-1">
                  {extracted.map((item, idx) => (
                    <div
                      key={item.tempId}
                      className={`rounded-[14px] border p-3.5 bg-white space-y-2.5 ${
                        item.selected ? 'border-[#DFDFD8]' : 'border-[#F0F0EA] opacity-60'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={item.selected}
                          onChange={(e) =>
                            setExtracted((prev) =>
                              prev.map((it, i) =>
                                i === idx ? { ...it, selected: e.target.checked } : it,
                              ),
                            )
                          }
                          className="mt-1 h-4 w-4 accent-[#0A0A0A]"
                        />
                        <input
                          type="text"
                          value={item.text}
                          onChange={(e) =>
                            setExtracted((prev) =>
                              prev.map((it, i) =>
                                i === idx ? { ...it, text: e.target.value } : it,
                              ),
                            )
                          }
                          className="flex-1 text-sm font-bold text-[#0A0A0A] bg-transparent border-b border-transparent focus:border-[#0A0A0A] focus:outline-none pb-0.5"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pl-6">
                        <select
                          value={item.ownerUid}
                          onChange={(e) => {
                            const m = assignableMembers.find((u) => u.uid === e.target.value);
                            setExtracted((prev) =>
                              prev.map((it, i) =>
                                i === idx
                                  ? {
                                      ...it,
                                      ownerUid: m?.uid ?? '',
                                      ownerName: m?.displayName ?? '',
                                    }
                                  : it,
                              ),
                            );
                          }}
                          className="rounded-[9px] border border-[#E4E4DC] bg-[#FAFAF7] px-2.5 py-1.5 text-xs text-[#0A0A0A]"
                        >
                          <option value="">
                            {item.rawOwnerName
                              ? `Unmatched (${item.rawOwnerName})`
                              : 'Unassigned owner'}
                          </option>
                          {assignableMembers.map((m) => (
                            <option key={m.uid} value={m.uid}>
                              {m.displayName}
                            </option>
                          ))}
                        </select>

                        <input
                          type="date"
                          value={item.dueDate}
                          onChange={(e) =>
                            setExtracted((prev) =>
                              prev.map((it, i) =>
                                i === idx ? { ...it, dueDate: e.target.value } : it,
                              ),
                            )
                          }
                          className="rounded-[9px] border border-[#E4E4DC] bg-[#FAFAF7] px-2.5 py-1.5 text-xs text-[#0A0A0A]"
                        />

                        {canPickAnyUnit ? (
                          <select
                            value={item.unitId}
                            onChange={(e) =>
                              setExtracted((prev) =>
                                prev.map((it, i) =>
                                  i === idx ? { ...it, unitId: e.target.value as UnitSlug } : it,
                                ),
                              )
                            }
                            className="rounded-[9px] border border-[#E4E4DC] bg-[#FAFAF7] px-2.5 py-1.5 text-xs text-[#0A0A0A]"
                          >
                            {CANONICAL_UNIT_SLUGS.map((slug) => (
                              <option key={slug} value={slug}>
                                {getUnitName(slug, units)}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <select
                            value={item.category}
                            onChange={(e) =>
                              setExtracted((prev) =>
                                prev.map((it, i) =>
                                  i === idx
                                    ? { ...it, category: e.target.value as ActionItemCategory }
                                    : it,
                                ),
                              )
                            }
                            className="rounded-[9px] border border-[#E4E4DC] bg-[#FAFAF7] px-2.5 py-1.5 text-xs text-[#0A0A0A]"
                          >
                            {ACTION_CATEGORIES.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.shortLabel}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E6E6DF]">
                  <Button variant="outlined" size="sm" onClick={() => setStep('paste')}>
                    Back to notes
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={saving || selectedCount === 0}
                    onClick={() => void handleSaveAll()}
                    data-testid="meeting-notes-save-btn"
                    leftIcon={<Check className="w-3.5 h-3.5" />}
                  >
                    {saving
                      ? 'Saving...'
                      : `Save ${selectedCount} action ${selectedCount === 1 ? 'point' : 'points'}`}
                  </Button>
                </div>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
