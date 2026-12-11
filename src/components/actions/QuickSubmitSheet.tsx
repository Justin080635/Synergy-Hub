import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Camera,
  CheckCircle2,
  EyeOff,
  Link2,
  Mic,
  MicOff,
  RefreshCw,
  WifiOff,
  X,
} from 'lucide-react';
import { Button } from '../ui';
import { useAuth } from '../../context/AuthContext';
import {
  ACTION_CATEGORIES,
  ACTION_STATUS_META,
  EQUIPMENT_TAG_SUGGESTIONS,
  findSimilarActionItems,
  formatRelativeAge,
  resolveMostRecentServiceEvent,
} from '../../domain/actionPoints';
import { CANONICAL_UNIT_SLUGS, getUnitName, isAdminOrHodRole } from '../../domain/permissions';
import { requestSemanticSimilarItems } from '../../lib/actionPointsApi';
import type { ActionItemCategory, UnitSlug } from '../../types/synergy';

interface QuickSubmitSheetProps {
  open: boolean;
  onClose: () => void;
  onOpenActionItem?: (itemId: string) => void;
}

async function resizePhotoToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 720;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not process image.'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.65));
      };
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

export function QuickSubmitSheet({
  open,
  onClose,
  onOpenActionItem,
}: QuickSubmitSheetProps) {
  const {
    profile,
    units,
    services,
    actionItems,
    isOnline,
    submitActionItem,
  } = useAuth();

  const recentEvent = useMemo(
    () => resolveMostRecentServiceEvent(services),
    [services],
  );

  const defaultUnit: UnitSlug = (profile?.unitId as UnitSlug) || 'console';
  const canChooseAnyUnit = profile ? isAdminOrHodRole(profile.role) : false;

  const [text, setText] = useState('');
  const [category, setCategory] = useState<ActionItemCategory>('equipment_fault');
  const [equipmentTag, setEquipmentTag] = useState('');
  const [showEquipmentDropdown, setShowEquipmentDropdown] = useState(false);
  const [suggestedFix, setSuggestedFix] = useState('');
  const [selectedEventIdx, setSelectedEventIdx] = useState(0);
  const [unitId, setUnitId] = useState<UnitSlug>(defaultUnit);
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [isPublicToUnit, setIsPublicToUnit] = useState(true);
  const [linkedTargetId, setLinkedTargetId] = useState<string>('');
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [voiceNoteTranscript, setVoiceNoteTranscript] = useState('');
  const [voiceNoteDurationSec, setVoiceNoteDurationSec] = useState(0);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorText, setErrorText] = useState('');
  const [confirmedState, setConfirmedState] = useState<'none' | 'online' | 'offline'>('none');
  const [aiExtraMatchIds, setAiExtraMatchIds] = useState<string[]>([]);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<{ stop?: () => void } | null>(null);
  const recordStartRef = useRef<number>(0);

  // Reset form gently whenever sheet opens
  useEffect(() => {
    if (!open) return;
    setUnitId(defaultUnit);
    setSelectedEventIdx(0);
    setErrorText('');
    setConfirmedState('none');
    setAiExtraMatchIds([]);
    const t = window.setTimeout(() => textareaRef.current?.focus(), 140);
    return () => window.clearTimeout(t);
  }, [defaultUnit, open]);

  // Deterministic 8-week similarity matching (instant)
  const similarMatches = useMemo(() => {
    if (text.trim().length < 5 && equipmentTag.trim().length < 3) return [];
    const base = findSimilarActionItems(
      { text, category, equipmentTag, unitId },
      actionItems,
    );
    if (aiExtraMatchIds.length === 0) return base;
    const seen = new Set(base.map((m) => m.item.id));
    const extras = aiExtraMatchIds
      .filter((id) => !seen.has(id))
      .map((id) => actionItems.find((a) => a.id === id))
      .filter((a): a is NonNullable<typeof a> => Boolean(a))
      .map((item) => ({
        item,
        score: 52,
        reasons: ['Matched as related issue'],
        threadCount: actionItems.filter(
          (other) => (other.linkedThreadId || other.id) === (item.linkedThreadId || item.id),
        ).length,
      }));
    return [...base, ...extras].slice(0, 4);
  }, [actionItems, aiExtraMatchIds, category, equipmentTag, text, unitId]);

  // Optional debounced Gemini semantic grouping when signed in online
  useEffect(() => {
    if (!open || !isOnline || text.trim().length < 16 || actionItems.length === 0) return;
    const timer = window.setTimeout(() => {
      void requestSemanticSimilarItems({
        draftText: text,
        equipmentTag,
        candidates: actionItems.slice(0, 25),
      }).then((res) => {
        if (res.matchedIds.length > 0) {
          setAiExtraMatchIds(res.matchedIds);
        }
      });
    }, 850);
    return () => window.clearTimeout(timer);
  }, [actionItems, equipmentTag, isOnline, open, text]);

  const equipmentSuggestions = useMemo(() => {
    const fromHistory = Array.from(
      new Set(actionItems.map((i) => i.equipmentTag).filter(Boolean)),
    );
    const merged = Array.from(new Set([...EQUIPMENT_TAG_SUGGESTIONS, ...fromHistory]));
    const q = equipmentTag.trim().toLowerCase();
    if (!q) return merged.slice(0, 6);
    return merged.filter((item) => item.toLowerCase().includes(q)).slice(0, 6);
  }, [actionItems, equipmentTag]);

  const activeEventOption =
    recentEvent.options[selectedEventIdx] ?? recentEvent.options[0];

  const handleToggleVoiceNote = () => {
    if (isRecordingVoice) {
      recognitionRef.current?.stop?.();
      const elapsed = Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000));
      setVoiceNoteDurationSec((prev) => prev || elapsed);
      setIsRecordingVoice(false);
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        continuous: boolean;
        interimResults: boolean;
        onresult: ((e: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        continuous: boolean;
        interimResults: boolean;
        onresult: ((e: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
    };

    const SpeechCtor = w.SpeechRecognition || w.webkitSpeechRecognition;
    recordStartRef.current = Date.now();
    if (!SpeechCtor) {
      setVoiceNoteTranscript('Voice note attached (dictation unavailable in this browser)');
      setVoiceNoteDurationSec(5);
      return;
    }

    try {
      const recog = new SpeechCtor();
      recog.lang = 'en-US';
      recog.continuous = false;
      recog.interimResults = false;
      recog.onresult = (event) => {
        const parts: string[] = [];
        for (let i = 0; i < event.results.length; i += 1) {
          parts.push(event.results[i][0].transcript);
        }
        const heard = parts.join(' ').trim();
        if (heard) {
          setVoiceNoteTranscript(heard.slice(0, 480));
          if (!text.trim()) setText(heard.slice(0, 500));
        }
        setVoiceNoteDurationSec(
          Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000)),
        );
      };
      recog.onerror = () => {
        setIsRecordingVoice(false);
      };
      recog.onend = () => {
        setIsRecordingVoice(false);
      };
      recognitionRef.current = recog;
      setIsRecordingVoice(true);
      recog.start();
    } catch {
      setIsRecordingVoice(false);
    }
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizePhotoToDataUrl(file);
      setPhotoDataUrl(dataUrl);
    } catch {
      setErrorText('Could not load that photo. Try a smaller JPG or PNG.');
    }
  };

  const resetForm = () => {
    setText('');
    setEquipmentTag('');
    setSuggestedFix('');
    setLinkedTargetId('');
    setPhotoDataUrl('');
    setVoiceNoteTranscript('');
    setVoiceNoteDurationSec(0);
    setIsAnonymous(false);
    setIsPublicToUnit(true);
    setErrorText('');
    setConfirmedState('none');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (text.trim().length < 3) {
      setErrorText('Tell us briefly what we should look at.');
      return;
    }
    setSubmitting(true);
    setErrorText('');
    const res = await submitActionItem({
      text,
      suggestedFix,
      category,
      equipmentTag,
      eventLabel: activeEventOption?.label ?? recentEvent.eventLabel,
      eventDate: activeEventOption?.date ?? recentEvent.eventDate,
      eventType: activeEventOption?.eventType ?? recentEvent.eventType,
      unitId,
      isAnonymous,
      isPublicToUnit,
      linkedTargetItemId: linkedTargetId || undefined,
      photoDataUrl,
      voiceNoteTranscript,
      voiceNoteDurationSec,
      sourceType: 'quick_submit',
    });
    setSubmitting(false);

    if (!res.ok) {
      setErrorText(res.error || 'Could not submit right now.');
      return;
    }

    setConfirmedState(res.queuedOffline ? 'offline' : 'online');
    window.setTimeout(() => {
      resetForm();
      onClose();
    }, 1400);
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Submit an action point"
          data-testid="quick-submit-sheet"
        >
          {/* Soft backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#0A0A0A]/45 backdrop-blur-[2px]"
          />

          {/* Light bottom sheet / desktop modal */}
          <motion.div
            initial={{ opacity: 0, y: 32, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full sm:max-w-lg max-h-[90vh] overflow-y-auto bg-[#FAFAF7] border border-[#E5E5DF] rounded-t-[24px] sm:rounded-[22px] shadow-[0_24px_64px_rgba(10,10,10,0.22)]"
          >
            {/* Mobile grab bar */}
            <div className="sm:hidden flex justify-center pt-2.5 pb-1">
              <span className="w-10 h-1 rounded-full bg-[#D8D8D0]" />
            </div>

            {confirmedState !== 'none' ? (
              <div
                className="px-6 py-10 text-center space-y-3"
                data-testid="quick-submit-confirmation"
              >
                <span className="w-12 h-12 mx-auto rounded-full bg-[#0A0A0A] text-[#FFC20E] flex items-center justify-center">
                  {confirmedState === 'offline' ? (
                    <WifiOff className="w-5 h-5" />
                  ) : (
                    <CheckCircle2 className="w-6 h-6" />
                  )}
                </span>
                <h3 className="text-lg font-extrabold text-[#0A0A0A]">
                  {confirmedState === 'offline'
                    ? 'Saved offline — queued for review'
                    : "Thanks, this goes to this week's review"}
                </h3>
                <p className="text-xs text-[#5C5C5C] max-w-xs mx-auto leading-relaxed">
                  {confirmedState === 'offline'
                    ? "Your note is safely stored on this device and will sync automatically once you're back online."
                    : 'Your unit leadership will triage it in the weekly review and keep you posted when it is fixed.'}
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-extrabold tracking-tight text-[#0A0A0A]">
                      Flag something for review
                    </h3>
                    <p className="text-xs text-[#5C5C5C] mt-0.5">
                      Takes under 20 seconds · Auto-filled for {getUnitName(unitId, units)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close quick submit"
                    className="w-8 h-8 rounded-full border border-[#E5E5DF] bg-white text-[#525252] hover:text-[#0A0A0A] flex items-center justify-center transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {!isOnline && (
                  <div className="rounded-[12px] bg-[#FFF5D1] border border-[#F3D37A] px-3 py-2 text-xs font-medium text-[#6B4E00] flex items-center gap-2">
                    <WifiOff className="w-3.5 h-3.5 shrink-0" />
                    You&apos;re offline — we&apos;ll queue this and send it once you reconnect.
                  </div>
                )}

                {/* Main question box */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="quick-action-text"
                    className="block text-xs font-bold text-[#0A0A0A]"
                  >
                    What should we look at?
                  </label>
                  <textarea
                    id="quick-action-text"
                    ref={textareaRef}
                    rows={3}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="e.g. Graphic equalizer channel 2 hummed during worship transitions..."
                    maxLength={600}
                    className="w-full rounded-[14px] border border-[#DFDFD8] bg-white px-3.5 py-2.5 text-sm text-[#0A0A0A] placeholder:text-[#9A9A92] focus:outline-none focus:border-[#0A0A0A] resize-none"
                    data-testid="quick-submit-textarea"
                  />
                </div>

                {/* Live Similarity Suggestion (Last 8 weeks) */}
                {similarMatches.length > 0 && (
                  <div
                    className="rounded-[14px] bg-[#FFF9E6] border border-[#F3D37A] p-3.5 space-y-2.5"
                    data-testid="quick-submit-similar-banner"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-extrabold text-[#5A4100] flex items-center gap-1.5">
                        <RefreshCw className="w-3.5 h-3.5" />
                        Similar to {similarMatches.length} earlier{' '}
                        {similarMatches.length === 1 ? 'item' : 'items'}
                      </p>
                      {linkedTargetId && (
                        <button
                          type="button"
                          onClick={() => setLinkedTargetId('')}
                          className="text-[11px] font-semibold text-[#5A4100] underline"
                        >
                          Unlink
                        </button>
                      )}
                    </div>

                    <div className="space-y-2">
                      {similarMatches.slice(0, 2).map((match) => {
                        const isLinked = linkedTargetId === match.item.id;
                        return (
                          <div
                            key={match.item.id}
                            className={`rounded-[10px] border p-2.5 bg-white flex flex-col gap-2 transition-colors ${
                              isLinked ? 'border-[#0A0A0A] ring-1 ring-[#0A0A0A]' : 'border-[#EDE7D1]'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  if (onOpenActionItem) {
                                    onOpenActionItem(match.item.id);
                                    onClose();
                                  }
                                }}
                                className="text-left text-xs font-semibold text-[#0A0A0A] hover:underline line-clamp-2"
                              >
                                {match.item.text}
                              </button>
                              <span
                                className={`shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                  ACTION_STATUS_META[match.item.status].tone
                                }`}
                              >
                                {ACTION_STATUS_META[match.item.status].shortLabel}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5C5C5C]">
                              <span>
                                {formatRelativeAge(match.item.createdAt)}
                                {match.threadCount > 1 ? ` · Raised ${match.threadCount}×` : ''}
                                {match.item.equipmentTag ? ` · ${match.item.equipmentTag}` : ''}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setLinkedTargetId(isLinked ? '' : match.item.id)
                                }
                                data-testid={`link-similar-btn-${match.item.id}`}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                                  isLinked
                                    ? 'bg-[#0A0A0A] text-[#FFC20E]'
                                    : 'bg-[#F4F4EE] text-[#0A0A0A] hover:bg-[#EAEAE0]'
                                }`}
                              >
                                <Link2 className="w-3 h-3" />
                                {isLinked ? 'Linked as same issue' : 'Link as the same issue'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Category Chips */}
                <div className="space-y-1.5">
                  <span className="block text-xs font-bold text-[#0A0A0A]">Category</span>
                  <div className="flex flex-wrap gap-1.5">
                    {ACTION_CATEGORIES.map((cat) => {
                      const active = category === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setCategory(cat.id)}
                          data-testid={`quick-category-${cat.id}`}
                          className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                            active
                              ? 'bg-[#0A0A0A] text-[#FFC20E] border-[#0A0A0A]'
                              : 'bg-white text-[#3F3F3F] border-[#E4E4DC] hover:border-[#0A0A0A]/40'
                          }`}
                        >
                          {cat.shortLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Optional Equipment / Location Tag with Autocomplete */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="relative space-y-1">
                    <label
                      htmlFor="quick-equipment-tag"
                      className="block text-xs font-bold text-[#0A0A0A]"
                    >
                      Equipment or location <span className="font-normal text-[#737373]">(optional)</span>
                    </label>
                    <input
                      id="quick-equipment-tag"
                      type="text"
                      value={equipmentTag}
                      onFocus={() => setShowEquipmentDropdown(true)}
                      onBlur={() => window.setTimeout(() => setShowEquipmentDropdown(false), 160)}
                      onChange={(e) => setEquipmentTag(e.target.value)}
                      placeholder="e.g. Graphic Equalizer (FOH)"
                      maxLength={100}
                      data-testid="quick-submit-equipment"
                      className="w-full rounded-[12px] border border-[#DFDFD8] bg-white px-3 py-2 text-xs text-[#0A0A0A] placeholder:text-[#9A9A92] focus:outline-none focus:border-[#0A0A0A]"
                    />
                    {showEquipmentDropdown && equipmentSuggestions.length > 0 && (
                      <div className="absolute z-20 left-0 right-0 mt-1 rounded-[12px] border border-[#E4E4DC] bg-white shadow-lg overflow-hidden">
                        {equipmentSuggestions.map((sug) => (
                          <button
                            key={sug}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setEquipmentTag(sug);
                              setShowEquipmentDropdown(false);
                            }}
                            className="w-full text-left px-3 py-2 text-xs text-[#0A0A0A] hover:bg-[#FAFAF7] border-b last:border-b-0 border-[#F2F2EC]"
                          >
                            {sug}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Auto-filled Recent Service / Rehearsal (changeable) */}
                  <div className="space-y-1">
                    <label
                      htmlFor="quick-event-select"
                      className="block text-xs font-bold text-[#0A0A0A]"
                    >
                      Service or rehearsal
                    </label>
                    <select
                      id="quick-event-select"
                      value={selectedEventIdx}
                      onChange={(e) => setSelectedEventIdx(Number(e.target.value))}
                      className="w-full rounded-[12px] border border-[#DFDFD8] bg-white px-3 py-2 text-xs text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                    >
                      {recentEvent.options.map((opt, idx) => (
                        <option key={`${opt.label}-${opt.date}`} value={idx}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Unit selector for Admin/HOD */}
                {canChooseAnyUnit && (
                  <div className="space-y-1">
                    <label
                      htmlFor="quick-unit-select"
                      className="block text-xs font-bold text-[#0A0A0A]"
                    >
                      Unit
                    </label>
                    <select
                      id="quick-unit-select"
                      value={unitId}
                      onChange={(e) => setUnitId(e.target.value as UnitSlug)}
                      className="w-full rounded-[12px] border border-[#DFDFD8] bg-white px-3 py-2 text-xs text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                    >
                      {CANONICAL_UNIT_SLUGS.map((slug) => (
                        <option key={slug} value={slug}>
                          {getUnitName(slug, units)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Suggest a fix (optional single line) */}
                <div className="space-y-1">
                  <label
                    htmlFor="quick-suggest-fix"
                    className="block text-xs font-bold text-[#0A0A0A]"
                  >
                    Suggest a fix <span className="font-normal text-[#737373]">(optional)</span>
                  </label>
                  <input
                    id="quick-suggest-fix"
                    type="text"
                    value={suggestedFix}
                    onChange={(e) => setSuggestedFix(e.target.value)}
                    placeholder="e.g. Swap channel 2 insert cable before Saturday setup"
                    maxLength={300}
                    className="w-full rounded-[12px] border border-[#DFDFD8] bg-white px-3 py-2 text-xs text-[#0A0A0A] placeholder:text-[#9A9A92] focus:outline-none focus:border-[#0A0A0A]"
                  />
                </div>

                {/* Optional Photo or Voice Note Attachments */}
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => photoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] border border-[#DFDFD8] bg-white text-xs font-semibold text-[#333333] hover:border-[#0A0A0A]/40 transition-colors"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    {photoDataUrl ? 'Change photo' : 'Add photo'}
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleVoiceNote}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] border text-xs font-semibold transition-colors ${
                      isRecordingVoice
                        ? 'bg-[#FEF2F2] border-[#FCA5A5] text-[#B91C1C]'
                        : 'bg-white border-[#DFDFD8] text-[#333333] hover:border-[#0A0A0A]/40'
                    }`}
                  >
                    {isRecordingVoice ? (
                      <>
                        <MicOff className="w-3.5 h-3.5" />
                        Stop voice note
                      </>
                    ) : (
                      <>
                        <Mic className="w-3.5 h-3.5" />
                        {voiceNoteTranscript ? `Voice note (${voiceNoteDurationSec}s)` : 'Voice note'}
                      </>
                    )}
                  </button>
                </div>

                {photoDataUrl && (
                  <div className="relative inline-block">
                    <img
                      src={photoDataUrl}
                      alt="Attached issue preview"
                      className="h-20 w-28 object-cover rounded-[10px] border border-[#E4E4DC]"
                    />
                    <button
                      type="button"
                      onClick={() => setPhotoDataUrl('')}
                      aria-label="Remove photo"
                      className="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-[#0A0A0A] text-white flex items-center justify-center text-[10px]"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}

                {voiceNoteTranscript && (
                  <div className="rounded-[10px] bg-white border border-[#E4E4DC] px-3 py-2 text-xs text-[#3F3F3F] flex items-center justify-between gap-2">
                    <span className="truncate">Voice note: &ldquo;{voiceNoteTranscript}&rdquo;</span>
                    <button
                      type="button"
                      onClick={() => {
                        setVoiceNoteTranscript('');
                        setVoiceNoteDurationSec(0);
                      }}
                      className="text-[11px] font-semibold text-[#737373] hover:text-[#0A0A0A]"
                    >
                      Clear
                    </button>
                  </div>
                )}

                {/* Anonymity & Unit Visibility */}
                <div className="rounded-[14px] bg-white border border-[#E6E6DF] p-3 space-y-2.5">
                  <label className="flex items-start justify-between gap-3 cursor-pointer">
                    <div className="flex items-start gap-2">
                      <EyeOff className="w-4 h-4 text-[#525252] mt-0.5 shrink-0" />
                      <div>
                        <span className="block text-xs font-bold text-[#0A0A0A]">
                          Submit anonymously
                        </span>
                        <span className="block text-[11px] text-[#666666]">
                          Leaders see &ldquo;Anonymous&rdquo; — your name stays hidden from everyone except Admin.
                        </span>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={isAnonymous}
                      onChange={(e) => setIsAnonymous(e.target.checked)}
                      data-testid="quick-submit-anonymous-toggle"
                      className="mt-0.5 h-4 w-4 accent-[#0A0A0A] rounded"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 cursor-pointer pt-2 border-t border-[#F0F0EA]">
                    <span className="text-[11px] text-[#525252]">
                      Let teammates in {getUnitName(unitId, units)} see this &amp; tap &ldquo;Me too&rdquo;
                    </span>
                    <input
                      type="checkbox"
                      checked={isPublicToUnit}
                      onChange={(e) => setIsPublicToUnit(e.target.checked)}
                      className="h-4 w-4 accent-[#0A0A0A] rounded"
                    />
                  </label>
                </div>

                {errorText && (
                  <p className="text-xs font-semibold text-[#B91C1C]" role="alert">
                    {errorText}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <Button type="button" variant="outlined" size="sm" onClick={onClose}>
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    disabled={submitting || text.trim().length < 3}
                    data-testid="quick-submit-send-btn"
                  >
                    {submitting
                      ? 'Sending...'
                      : linkedTargetId
                        ? 'Submit & link issue'
                        : 'Send to weekly review'}
                  </Button>
                </div>
              </form>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
