import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Backpack,
  Ban,
  Check,
  CheckCircle2,
  ClipboardCopy,
  ClipboardPaste,
  Clock,
  Copy,
  Download,
  FileDown,
  FileText,
  GripVertical,
  History,
  Lock,
  MapPin,
  PackageCheck,
  Pencil,
  ShieldAlert,
  StickyNote,
  Trash2,
  UserCheck,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  canEditPackingForUnit,
  canTickPackingRunItem,
  computePackingProgress,
  DEFAULT_CATEGORY_LABEL,
  DEFAULT_CONTAINER_LABEL,
  PACKING_EVENT_TYPE_LABELS,
  PACKING_ITEM_STATUS_META,
} from '../../domain/packingLists';
import {
  exportPackingListAsPdf,
  exportPackingListAsPng,
  formatPackingListForWhatsApp,
} from '../../domain/packingExport';
import { getUnitName } from '../../domain/permissions';
import { getUnitTheme } from '../../domain/unitThemes';
import { formatTime12Hour } from '../../domain/schedule';
import type {
  PackingItem,
  PackingItemStatus,
  PackingPackDownStatus,
  PackingRun,
  PackingTemplate,
} from '../../types/synergy';
import { PackingTypeInBar } from './PackingTypeInBar';
import { EditPackingTextModal } from './EditPackingTextModal';
import { PackingVersionHistoryModal } from './PackingVersionHistoryModal';

interface PackingListDetailProps {
  template: PackingTemplate;
  onBack: () => void;
  onOpenTemplate: (templateId: string) => void;
}

export function PackingListDetail({
  template,
  onBack,
  onOpenTemplate,
}: PackingListDetailProps) {
  const {
    profile,
    units,
    directory,
    packingRuns,
    packingItemLibrary,
    packingPersonalReminders,
    updatePackingTemplate,
    restorePackingTemplateVersion,
    duplicatePackingTemplate,
    deletePackingTemplate,
    startOrGetPackingRun,
    togglePackingRunItemTick,
    assignPackingRunItems,
    completePackingRunSignOff,
    recordPackDownOutcome,
    upsertPersonalPackingReminder,
    notify,
  } = useAuth();

  const canEdit = canEditPackingForUnit(profile, template.unitId);
  const unitTheme = getUnitTheme(template.unitId);
  const unitName = getUnitName(template.unitId, units);

  const [groupBy, setGroupBy] = useState<'container' | 'category'>('container');
  const [mode, setMode] = useState<'pack' | 'pack_down'>('pack');
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [textModalMode, setTextModalMode] = useState<'edit_as_text' | 'paste_more' | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [personalReminderItemId, setPersonalReminderItemId] = useState<string | null>(null);
  const [personalReminderDraft, setPersonalReminderDraft] = useState('');
  const [draggedItemId, setDraggedItemId] = useState<string | null>(null);
  const [confirmDeleteList, setConfirmDeleteList] = useState(false);

  // Touch swipe-to-delete state
  const swipeStartXRef = useRef<number | null>(null);
  const [swipedItemId, setSwipedItemId] = useState<string | null>(null);

  // Ensure an active run exists for this template so ticks, assignees & pack-down persist seamlessly
  useEffect(() => {
    let cancelled = false;
    const existing = packingRuns.find((r) => r.templateId === template.id);
    if (existing) {
      setActiveRunId(existing.id);
      return;
    }
    void startOrGetPackingRun(template.id).then((run) => {
      if (!cancelled && run) {
        setActiveRunId(run.id);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [packingRuns, startOrGetPackingRun, template.id]);

  const activeRun: PackingRun | null = useMemo(
    () =>
      packingRuns.find((r) => r.id === activeRunId) ||
      packingRuns.find((r) => r.templateId === template.id) ||
      null,
    [activeRunId, packingRuns, template.id],
  );

  const progress = useMemo(
    () => computePackingProgress(template, activeRun),
    [activeRun, template],
  );

  const unitMembers = useMemo(
    () =>
      directory.filter(
        (m) =>
          m.isActive !== false &&
          (m.unitId === template.unitId || m.role === 'hod' || m.role === 'admin'),
      ),
    [directory, template.unitId],
  );

  const existingContainers = useMemo(
    () =>
      Array.from(
        new Set(template.items.map((it) => it.container.trim()).filter(Boolean)),
      ),
    [template.items],
  );

  // Personal reminders lookup (strictly for the current signed-in user)
  const personalReminderByItemId = useMemo(() => {
    const map = new Map<string, string>();
    if (!profile) return map;
    packingPersonalReminders.forEach((r) => {
      if (r.templateId === template.id && r.userId === profile.uid && r.note.trim()) {
        map.set(r.itemId, r.note);
      }
    });
    return map;
  }, [packingPersonalReminders, profile, template.id]);

  // Split required vs optional items, then group required items by container or category
  const { groupedRequired, optionalItems } = useMemo(() => {
    const req = template.items.filter((i) => !i.optional);
    const opt = template.items.filter((i) => i.optional);

    const map = new Map<string, PackingItem[]>();
    req.forEach((item) => {
      const key =
        groupBy === 'container'
          ? item.container.trim() || DEFAULT_CONTAINER_LABEL
          : item.category.trim() || DEFAULT_CATEGORY_LABEL;
      const list = map.get(key) || [];
      list.push(item);
      map.set(key, list);
    });

    return {
      groupedRequired: Array.from(map.entries()),
      optionalItems: opt,
    };
  }, [groupBy, template.items]);

  const editingItem = useMemo(
    () => template.items.find((i) => i.id === editingItemId) || null,
    [editingItemId, template.items],
  );

  const handleQuickAddItem = async (newItem: PackingItem) => {
    await updatePackingTemplate(
      template.id,
      { items: [...template.items, newItem] },
      `Added ${newItem.quantity > 1 ? `${newItem.quantity}× ` : ''}${newItem.name}`,
    );
  };

  const handleUpdateSingleItem = async (itemId: string, patch: Partial<PackingItem>) => {
    const nextItems = template.items.map((it) =>
      it.id === itemId ? { ...it, ...patch } : it,
    );
    const target = nextItems.find((i) => i.id === itemId);
    await updatePackingTemplate(
      template.id,
      { items: nextItems },
      target ? `Updated ${target.name}` : 'Updated item',
    );
  };

  const handleDeleteSingleItem = async (item: PackingItem) => {
    const nextItems = template.items.filter((it) => it.id !== item.id);
    setSwipedItemId(null);
    if (editingItemId === item.id) setEditingItemId(null);
    await updatePackingTemplate(
      template.id,
      { items: nextItems },
      `Removed ${item.name}`,
    );
  };

  const handleReorderItems = async (fromId: string, toId: string) => {
    if (!canEdit || fromId === toId) return;
    const fromIdx = template.items.findIndex((i) => i.id === fromId);
    const toIdx = template.items.findIndex((i) => i.id === toId);
    if (fromIdx < 0 || toIdx < 0) return;

    const next = [...template.items];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    await updatePackingTemplate(template.id, { items: next }, `Reordered ${moved.name}`);
  };

  const handleMoveItemStep = async (itemId: string, direction: -1 | 1) => {
    const idx = template.items.findIndex((i) => i.id === itemId);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= template.items.length) return;
    await handleReorderItems(itemId, template.items[targetIdx].id);
  };

  const handleCopyAsText = async () => {
    const text = formatPackingListForWhatsApp(template, activeRun);
    try {
      await navigator.clipboard.writeText(text);
      notify('success', 'Copied packing list text — ready to paste into WhatsApp.');
    } catch {
      notify('error', 'Could not access clipboard.');
    }
  };

  const handleSharePng = () => {
    const dataUrl = exportPackingListAsPng(template, activeRun);
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${template.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'packing-list'}.png`;
    a.click();
    notify('success', 'Downloaded WhatsApp-ready packing image.');
  };

  const handleSharePdf = () => {
    exportPackingListAsPdf(template, activeRun);
    notify('success', 'Downloaded packing list PDF.');
  };

  const handleDuplicate = async () => {
    const copy = await duplicatePackingTemplate(template.id);
    if (copy) {
      onOpenTemplate(copy.id);
    }
  };

  const renderItemRow = (item: PackingItem, indexInFullList: number) => {
    const runState = activeRun?.itemStates?.[item.id];
    const isPacked = Boolean(runState?.packed);
    const canTick = canTickPackingRunItem(profile, template.unitId, item, activeRun);
    const assignedName = runState?.assignedToName || item.assignedToName;
    const statusMeta = PACKING_ITEM_STATUS_META[item.status] || PACKING_ITEM_STATUS_META.ready;
    const personalNote = personalReminderByItemId.get(item.id) || '';
    const pd = activeRun?.packDownResults?.[item.id];
    const isSwiped = swipedItemId === item.id;

    return (
      <div
        key={item.id}
        data-testid={`packing-item-row-${item.id}`}
        draggable={canEdit && mode === 'pack'}
        onDragStart={() => setDraggedItemId(item.id)}
        onDragOver={(e) => {
          if (canEdit && mode === 'pack') e.preventDefault();
        }}
        onDrop={() => {
          if (draggedItemId) {
            void handleReorderItems(draggedItemId, item.id);
          }
          setDraggedItemId(null);
        }}
        onTouchStart={(e) => {
          if (!canEdit) return;
          swipeStartXRef.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          if (!canEdit || swipeStartXRef.current === null) return;
          const endX = e.changedTouches[0]?.clientX ?? swipeStartXRef.current;
          const delta = swipeStartXRef.current - endX;
          if (delta > 65) {
            setSwipedItemId(item.id);
          } else if (delta < -30 && swipedItemId === item.id) {
            setSwipedItemId(null);
          }
          swipeStartXRef.current = null;
        }}
        className={`relative rounded-2xl border transition-all ${
          item.status === 'under_repair' || item.status === 'rented'
            ? 'bg-amber-50/75 border-amber-300'
            : item.status === 'missing'
              ? 'bg-red-50/70 border-red-300'
              : mode === 'pack' && isPacked
                ? 'bg-emerald-50/60 border-emerald-200'
                : 'bg-white border-[#0A0A0A]/12'
        } ${draggedItemId === item.id ? 'opacity-50' : ''}`}
      >
        <div className="p-3.5 sm:p-4 flex items-start gap-3">
          {/* Drag handle (leaders) */}
          {canEdit && mode === 'pack' && (
            <div className="hidden sm:flex flex-col items-center gap-0.5 pt-2 text-[#A3A3A3]">
              <GripVertical className="w-4 h-4 cursor-grab" aria-hidden="true" />
            </div>
          )}

          {/* Big >=44px Tick Button in Pack Mode */}
          {mode === 'pack' && (
            <button
              type="button"
              disabled={!canTick || !activeRun}
              onClick={() => activeRun && void togglePackingRunItemTick(activeRun.id, item.id)}
              aria-label={isPacked ? `Unpack ${item.name}` : `Mark ${item.name} packed`}
              className={`w-11 h-11 rounded-2xl border-2 flex items-center justify-center shrink-0 transition-all active:scale-95 ${
                isPacked
                  ? 'bg-[#0A0A0A] border-[#0A0A0A] text-[#FFC20E]'
                  : canTick
                    ? 'bg-[#FAFAF7] border-[#0A0A0A]/25 text-transparent hover:border-[#0A0A0A]'
                    : 'bg-neutral-100 border-neutral-200 text-transparent opacity-50 cursor-not-allowed'
              }`}
            >
              <Check className="w-5 h-5 stroke-[3]" />
            </button>
          )}

          {/* Main Item Content */}
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 rounded-lg bg-[#0A0A0A] text-[#FFC20E] text-xs font-extrabold tabular-nums">
                    {item.quantity}×
                  </span>
                  <h4
                    className={`text-sm sm:text-base font-extrabold leading-snug ${
                      mode === 'pack' && isPacked
                        ? 'line-through text-[#5C5C5C]'
                        : 'text-[#0A0A0A]'
                    }`}
                  >
                    {item.name}
                  </h4>
                  {item.optional && (
                    <span className="text-[11px] font-bold uppercase tracking-wide text-[#5C5C5C] bg-[#0A0A0A]/6 px-2 py-0.5 rounded-md">
                      Optional
                    </span>
                  )}
                </div>

                {/* Metadata line: container, category, note, assignee */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-xs text-[#5C5C5C]">
                  {groupBy === 'category' && item.container && (
                    <span className="font-semibold text-[#0A0A0A]">Bag: {item.container}</span>
                  )}
                  {groupBy === 'container' &&
                    item.category &&
                    item.category !== DEFAULT_CATEGORY_LABEL && (
                      <span>{item.category}</span>
                    )}
                  {item.note && <span className="italic">&ldquo;{item.note}&rdquo;</span>}
                  {assignedName && (
                    <span className="inline-flex items-center gap-1 font-bold text-[#0A0A0A]">
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>{assignedName}</span>
                    </span>
                  )}
                </div>
              </div>

              {/* Quick Edit & Delete controls (leaders) */}
              {canEdit && mode === 'pack' && (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleMoveItemStep(item.id, -1)}
                    disabled={indexInFullList === 0}
                    aria-label={`Move ${item.name} up`}
                    className="hidden sm:flex w-8 h-8 rounded-lg hover:bg-[#0A0A0A]/6 items-center justify-center text-[#5C5C5C] disabled:opacity-25"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleMoveItemStep(item.id, 1)}
                    disabled={indexInFullList === template.items.length - 1}
                    aria-label={`Move ${item.name} down`}
                    className="hidden sm:flex w-8 h-8 rounded-lg hover:bg-[#0A0A0A]/6 items-center justify-center text-[#5C5C5C] disabled:opacity-25"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingItemId(item.id)}
                    aria-label={`Edit ${item.name}`}
                    className="w-9 h-9 rounded-xl border border-[#0A0A0A]/12 bg-white hover:bg-[#FFF8DB] flex items-center justify-center text-[#0A0A0A]"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteSingleItem(item)}
                    aria-label={`Delete ${item.name}`}
                    className="w-9 h-9 rounded-xl border border-[#0A0A0A]/12 bg-white hover:bg-red-50 hover:text-red-700 flex items-center justify-center text-[#5C5C5C]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            {/* Prominent Status Warning (Under repair / Rented / Missing) */}
            {statusMeta.warning && (
              <div
                data-testid={`packing-status-warning-${item.id}`}
                className={`rounded-xl px-3 py-2 text-xs font-extrabold flex items-center gap-2 ${
                  item.status === 'missing'
                    ? 'bg-red-100 text-red-900 border border-red-300'
                    : 'bg-amber-100 text-amber-950 border border-amber-300'
                }`}
              >
                <Wrench className="w-4 h-4 shrink-0" />
                <span>
                  {item.status === 'under_repair'
                    ? 'Warning: Under repair — verify replacement or status before packing.'
                    : item.status === 'rented'
                      ? 'Warning: Rented gear — confirm vendor pickup & return slip.'
                      : 'Warning: Marked missing — check store or log replacement.'}
                </span>
              </div>
            )}

            {/* Team-wide Yellow Remember Chip (highlighted even more prominently in Pack-Down mode) */}
            {item.rememberNote && (
              <div
                data-testid={`packing-remember-chip-${item.id}`}
                className={`inline-flex items-start gap-2 rounded-xl px-3 py-1.5 text-xs font-extrabold ${
                  mode === 'pack_down'
                    ? 'bg-[#FFC20E] text-[#0A0A0A] border-2 border-[#0A0A0A] shadow-sm'
                    : 'bg-[#FFF4CC] text-[#0A0A0A] border border-[#FFC20E]'
                }`}
              >
                <StickyNote className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>Remember: {item.rememberNote}</span>
              </div>
            )}

            {/* Strictly Private Personal Reminder (visible ONLY to signed-in user) */}
            <div className="flex flex-wrap items-center gap-2">
              {personalNote && personalReminderItemId !== item.id && (
                <button
                  type="button"
                  data-testid={`personal-reminder-chip-${item.id}`}
                  onClick={() => {
                    setPersonalReminderItemId(item.id);
                    setPersonalReminderDraft(personalNote);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-neutral-900 text-white text-[11px] font-bold hover:bg-neutral-800"
                >
                  <Lock className="w-3 h-3 text-[#FFC20E] shrink-0" />
                  <span>My reminder: {personalNote}</span>
                </button>
              )}

              {!personalNote && personalReminderItemId !== item.id && (
                <button
                  type="button"
                  onClick={() => {
                    setPersonalReminderItemId(item.id);
                    setPersonalReminderDraft('');
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#5C5C5C] hover:text-[#0A0A0A]"
                >
                  <Lock className="w-3 h-3" />
                  <span>Add private reminder</span>
                </button>
              )}
            </div>

            {personalReminderItemId === item.id && (
              <div className="rounded-xl bg-[#FAFAF7] border border-[#0A0A0A]/15 p-2.5 flex flex-wrap items-center gap-2">
                <Lock className="w-3.5 h-3.5 text-[#5C5C5C] shrink-0" />
                <input
                  type="text"
                  autoFocus
                  value={personalReminderDraft}
                  onChange={(e) => setPersonalReminderDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void upsertPersonalPackingReminder(
                        template.id,
                        item.id,
                        personalReminderDraft,
                      );
                      setPersonalReminderItemId(null);
                    }
                  }}
                  placeholder="Private reminder (only you can see this)..."
                  className="flex-1 min-w-[180px] min-h-[36px] px-2.5 py-1 rounded-lg bg-white border border-[#0A0A0A]/15 text-xs font-semibold text-[#0A0A0A]"
                />
                <button
                  type="button"
                  onClick={async () => {
                    await upsertPersonalPackingReminder(
                      template.id,
                      item.id,
                      personalReminderDraft,
                    );
                    setPersonalReminderItemId(null);
                  }}
                  className="min-h-[36px] px-3 rounded-lg bg-[#0A0A0A] text-[#FFC20E] text-xs font-extrabold"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setPersonalReminderItemId(null)}
                  className="min-h-[36px] px-2.5 rounded-lg border border-[#0A0A0A]/15 text-xs font-bold text-[#5C5C5C]"
                >
                  Cancel
                </button>
              </div>
            )}

            {/* Pack-Down Verification Controls */}
            {mode === 'pack_down' && activeRun && (
              <div className="pt-2 border-t border-[#0A0A0A]/8 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      { status: 'returned', label: 'Returned', activeCls: 'bg-emerald-700 text-white border-emerald-700' },
                      { status: 'missing', label: 'Missing', activeCls: 'bg-amber-600 text-white border-amber-600' },
                      { status: 'damaged', label: 'Damaged', activeCls: 'bg-red-700 text-white border-red-700' },
                    ] as { status: PackingPackDownStatus; label: string; activeCls: string }[]
                  ).map((opt) => {
                    const isSelected = pd?.status === opt.status;
                    return (
                      <button
                        key={opt.status}
                        type="button"
                        disabled={!canTick}
                        onClick={() =>
                          void recordPackDownOutcome(activeRun.id, item.id, opt.status)
                        }
                        className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-extrabold border transition-colors disabled:opacity-40 ${
                          isSelected
                            ? opt.activeCls
                            : 'bg-white text-[#0A0A0A] border-[#0A0A0A]/15 hover:border-[#0A0A0A]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                {pd?.actionItemId && (
                  <span
                    data-testid={`packdown-action-logged-${item.id}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-red-50 border border-red-200 text-[11px] font-extrabold text-red-800"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>Action point logged</span>
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Mobile Swipe-to-Delete Confirmation Strip */}
        {isSwiped && canEdit && (
          <div className="sm:hidden border-t border-red-200 bg-red-600 text-white px-4 py-2.5 rounded-b-2xl flex items-center justify-between">
            <span className="text-xs font-extrabold">Delete &ldquo;{item.name}&rdquo;?</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSwipedItemId(null)}
                className="px-3 py-1 rounded-lg bg-white/15 text-xs font-bold"
              >
                Keep
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteSingleItem(item)}
                className="px-3 py-1 rounded-lg bg-white text-red-700 text-xs font-extrabold"
              >
                Delete
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5 pb-20 md:pb-8" data-testid="packing-list-detail">
      {/* Top Navigation & Header Card */}
      <div className="rounded-3xl bg-[#0A0A0A] text-white p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to packing lists"
              className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0 transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`px-2.5 py-0.5 rounded-md text-[11px] font-extrabold uppercase tracking-wide ${
                    unitTheme?.badgeIconBgClass || 'bg-[#FFC20E] text-[#0A0A0A]'
                  }`}
                >
                  {unitName}
                </span>
                <span className="text-xs font-bold text-[#FFC20E]">
                  {PACKING_EVENT_TYPE_LABELS[template.eventType]}
                </span>
                {activeRun?.signOff?.signedOff && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 text-[11px] font-extrabold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Signed off</span>
                  </span>
                )}
              </div>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold mt-1 leading-tight">
                {template.title}
              </h2>
            </div>
          </div>

          {/* Mode Toggle: Packing vs Pack-Down */}
          <div className="inline-flex rounded-2xl bg-white/10 p-1 shrink-0">
            <button
              type="button"
              onClick={() => setMode('pack')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition-colors ${
                mode === 'pack'
                  ? 'bg-[#FFC20E] text-[#0A0A0A]'
                  : 'text-white/80 hover:text-white'
              }`}
            >
              Pack
            </button>
            <button
              type="button"
              data-testid="toggle-pack-down-mode"
              onClick={() => setMode('pack_down')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition-colors ${
                mode === 'pack_down'
                  ? 'bg-[#FFC20E] text-[#0A0A0A]'
                  : 'text-white/80 hover:text-white'
              }`}
            >
              Pack-down
            </button>
          </div>
        </div>

        {/* Roster-linked Packing Time & Venue */}
        {activeRun && (activeRun.packingTime || activeRun.packingVenue || activeRun.eventLabel) && (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-white/80 pt-1">
            {activeRun.eventLabel && (
              <span className="font-bold text-white">
                {activeRun.eventLabel}
                {activeRun.eventDate ? ` · ${activeRun.eventDate}` : ''}
              </span>
            )}
            {activeRun.packingTime && (
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <Clock className="w-3.5 h-3.5 text-[#FFC20E]" />
                <span>Pack by {formatTime12Hour(activeRun.packingTime)}</span>
              </span>
            )}
            {activeRun.packingVenue && (
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#FFC20E]" />
                <span>{activeRun.packingVenue}</span>
              </span>
            )}
          </div>
        )}

        {/* Dual Progress Bars: Items AND Bags/Containers */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div className="rounded-2xl bg-white/8 p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-white/80">
                {mode === 'pack_down' ? 'Items returned' : 'Items packed'}
              </span>
              <span className="font-extrabold text-[#FFC20E] tabular-nums">
                {mode === 'pack_down'
                  ? `${progress.packDownReturned}/${progress.totalItems}`
                  : `${progress.packedItems}/${progress.totalItems} (${progress.itemPercent}%)`}
              </span>
            </div>
            <div className="h-2 rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#FFC20E] transition-all duration-300"
                style={{
                  width: `${
                    mode === 'pack_down'
                      ? progress.totalItems === 0
                        ? 0
                        : Math.round((progress.packDownReturned / progress.totalItems) * 100)
                      : progress.itemPercent
                  }%`,
                }}
              />
            </div>
          </div>

          <div className="rounded-2xl bg-white/8 p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-white/80">
                {mode === 'pack_down' ? 'Missing / Damaged' : 'Bags & containers ready'}
              </span>
              <span className="font-extrabold text-white tabular-nums">
                {mode === 'pack_down'
                  ? `${progress.packDownMissing} missing · ${progress.packDownDamaged} damaged`
                  : `${progress.completedContainers}/${progress.totalContainers} (${progress.containerPercent}%)`}
              </span>
            </div>
            <div className="h-2 rounded-full bg-white/15 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  mode === 'pack_down' && (progress.packDownMissing > 0 || progress.packDownDamaged > 0)
                    ? 'bg-red-500'
                    : 'bg-emerald-400'
                }`}
                style={{
                  width: `${
                    mode === 'pack_down'
                      ? progress.packDownMissing + progress.packDownDamaged > 0
                        ? 100
                        : 0
                      : progress.containerPercent
                  }%`,
                }}
              />
            </div>
          </div>
        </div>

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => setTextModalMode('edit_as_text')}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-white/12 hover:bg-white/20 text-xs font-extrabold transition-colors"
              >
                <FileText className="w-3.5 h-3.5 text-[#FFC20E]" />
                <span>Edit as text</span>
              </button>
              <button
                type="button"
                onClick={() => setTextModalMode('paste_more')}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-white/12 hover:bg-white/20 text-xs font-extrabold transition-colors"
              >
                <ClipboardPaste className="w-3.5 h-3.5 text-[#FFC20E]" />
                <span>Paste more items</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDuplicate()}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-white/12 hover:bg-white/20 text-xs font-extrabold transition-colors"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Duplicate</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => void handleCopyAsText()}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-white/12 hover:bg-white/20 text-xs font-extrabold transition-colors"
          >
            <ClipboardCopy className="w-3.5 h-3.5" />
            <span>Copy as text</span>
          </button>
          <button
            type="button"
            onClick={handleSharePng}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-white/12 hover:bg-white/20 text-xs font-extrabold transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>PNG</span>
          </button>
          <button
            type="button"
            onClick={handleSharePdf}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-white/12 hover:bg-white/20 text-xs font-extrabold transition-colors"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-white/12 hover:bg-white/20 text-xs font-extrabold transition-colors"
          >
            <History className="w-3.5 h-3.5" />
            <span>History ({template.versionHistory.length})</span>
          </button>
          {canEdit && activeRun && !activeRun.signOff.signedOff && mode === 'pack' && (
            <button
              type="button"
              onClick={() => void completePackingRunSignOff(activeRun.id)}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#FFC20E] text-[#0A0A0A] text-xs font-extrabold hover:bg-[#eab108] transition-colors ml-auto"
            >
              <PackageCheck className="w-4 h-4" />
              <span>Sign off pack</span>
            </button>
          )}
        </div>
      </div>

      {/* Pack-Down Guidance Strip */}
      {mode === 'pack_down' && (
        <div
          data-testid="pack-down-banner"
          className="rounded-2xl bg-[#FFF8DB] border-2 border-[#FFC20E] p-4 flex items-start gap-3"
        >
          <AlertTriangle className="w-5 h-5 text-[#0A0A0A] shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm text-[#0A0A0A] space-y-0.5">
            <p className="font-extrabold">Pack-down mode active</p>
            <p className="text-[#404040] font-medium">
              Tick each item as Returned. Marking anything Missing or Damaged automatically creates an Action Point for this week&apos;s review. Remember notes are highlighted below.
            </p>
          </div>
        </div>
      )}

      {/* Always-visible Type-in Bar (Leaders only in Pack mode) */}
      {canEdit && mode === 'pack' && (
        <PackingTypeInBar
          unitId={template.unitId}
          library={packingItemLibrary}
          existingContainers={existingContainers}
          onAddItem={handleQuickAddItem}
          onTapLastAdded={(itemId) => setEditingItemId(itemId)}
        />
      )}

      {/* Pinned Red "Do not bring" Box at Top */}
      {template.doNotBring.length > 0 && (
        <section
          data-testid="packing-do-not-bring-box"
          className="rounded-2xl bg-red-50 border-2 border-red-300 p-4 space-y-2"
        >
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-red-800">
            <Ban className="w-4 h-4 shrink-0" />
            <span>Do not bring ({template.doNotBring.length})</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {template.doNotBring.map((entry) => (
              <span
                key={entry}
                className="inline-flex items-center px-3 py-1 rounded-xl bg-white border border-red-200 text-xs sm:text-sm font-extrabold text-red-900"
              >
                {entry}
              </span>
            ))}
          </div>
        </section>
      )}

      {/* View Switcher: By container (default) vs By category */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-2xl bg-white border border-[#0A0A0A]/12 p-1">
          <button
            type="button"
            onClick={() => setGroupBy('container')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition-colors ${
              groupBy === 'container'
                ? 'bg-[#0A0A0A] text-[#FFC20E]'
                : 'text-[#5C5C5C] hover:text-[#0A0A0A]'
            }`}
          >
            By container ({progress.totalContainers})
          </button>
          <button
            type="button"
            onClick={() => setGroupBy('category')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition-colors ${
              groupBy === 'category'
                ? 'bg-[#0A0A0A] text-[#FFC20E]'
                : 'text-[#5C5C5C] hover:text-[#0A0A0A]'
            }`}
          >
            By category
          </button>
        </div>

        {!canEdit && (
          <span className="text-xs font-bold text-[#5C5C5C]">
            Tick items assigned to you · Add private reminders anytime
          </span>
        )}
      </div>

      {/* Grouped Required Items */}
      {template.items.length === 0 ? (
        <div className="rounded-3xl bg-white border border-dashed border-[#0A0A0A]/20 p-10 text-center space-y-2">
          <Backpack className="w-8 h-8 text-[#5C5C5C] mx-auto" />
          <p className="font-display text-base font-extrabold text-[#0A0A0A]">
            This packing list is empty
          </p>
          <p className="text-xs text-[#5C5C5C]">
            Type an item in the bar above or click &ldquo;Paste more items&rdquo; to add gear quickly.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {groupedRequired.map(([groupLabel, groupItems]) => {
            const groupPacked = groupItems.filter((i) =>
              Boolean(activeRun?.itemStates?.[i.id]?.packed),
            ).length;
            const groupItemIds = groupItems.map((i) => i.id);
            const commonAssigneeUid =
              groupItems.every(
                (i) =>
                  (activeRun?.itemStates?.[i.id]?.assignedToUid || i.assignedToUid) ===
                  (activeRun?.itemStates?.[groupItems[0].id]?.assignedToUid ||
                    groupItems[0].assignedToUid),
              )
                ? activeRun?.itemStates?.[groupItems[0].id]?.assignedToUid ||
                  groupItems[0].assignedToUid
                : '';

            return (
              <section key={groupLabel} className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                  <div className="flex items-center gap-2">
                    <h3 className="font-display text-sm font-extrabold uppercase tracking-wide text-[#0A0A0A]">
                      {groupLabel}
                    </h3>
                    <span className="text-xs font-extrabold text-[#5C5C5C] tabular-nums">
                      {groupPacked}/{groupItems.length}
                    </span>
                  </div>

                  {/* Whole-bag / whole-group assignee picker for leaders */}
                  {canEdit && activeRun && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-bold text-[#5C5C5C]">
                        Assign {groupBy === 'container' ? 'bag' : 'group'}:
                      </span>
                      <select
                        value={commonAssigneeUid}
                        onChange={(e) => {
                          const uid = e.target.value;
                          const member = unitMembers.find((m) => m.uid === uid);
                          void assignPackingRunItems(
                            activeRun.id,
                            groupItemIds,
                            uid,
                            member?.displayName || '',
                          );
                        }}
                        aria-label={`Assign ${groupLabel}`}
                        className="min-h-[34px] px-2.5 py-1 rounded-xl bg-white border border-[#0A0A0A]/15 text-xs font-bold text-[#0A0A0A]"
                      >
                        <option value="">Unassigned</option>
                        {unitMembers.map((m) => (
                          <option key={m.uid} value={m.uid}>
                            {m.displayName}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <div className="space-y-2.5">
                  {groupItems.map((item) =>
                    renderItemRow(
                      item,
                      template.items.findIndex((x) => x.id === item.id),
                    ),
                  )}
                </div>
              </section>
            );
          })}

          {/* Dedicated Optional Items Group */}
          {optionalItems.length > 0 && (
            <section className="space-y-2.5 pt-2" data-testid="packing-optional-group">
              <div className="flex items-center gap-2 px-1">
                <h3 className="font-display text-sm font-extrabold uppercase tracking-wide text-[#5C5C5C]">
                  Optional items ({optionalItems.length})
                </h3>
                <span className="text-xs text-[#737373]">Bring if available or space allows</span>
              </div>
              <div className="space-y-2.5">
                {optionalItems.map((item) =>
                  renderItemRow(
                    item,
                    template.items.findIndex((x) => x.id === item.id),
                  ),
                )}
              </div>
            </section>
          )}
        </div>
      )}

      {/* List Notes Footer */}
      {template.notes.trim() && (
        <section className="rounded-2xl bg-white border border-[#0A0A0A]/12 p-4 space-y-1">
          <p className="text-[11px] font-extrabold uppercase tracking-wide text-[#5C5C5C]">
            List notes
          </p>
          <p className="text-sm font-medium text-[#262626] whitespace-pre-line">{template.notes}</p>
        </section>
      )}

      {/* Danger Zone: Delete Template (Leaders only) */}
      {canEdit && (
        <div className="pt-2 flex justify-end">
          {!confirmDeleteList ? (
            <button
              type="button"
              onClick={() => setConfirmDeleteList(true)}
              className="text-xs font-bold text-[#737373] hover:text-red-700"
            >
              Delete this packing list
            </button>
          ) : (
            <div className="inline-flex items-center gap-2 rounded-xl bg-red-50 border border-red-200 px-3 py-2">
              <span className="text-xs font-extrabold text-red-900">Delete permanently?</span>
              <button
                type="button"
                onClick={async () => {
                  await deletePackingTemplate(template.id);
                  onBack();
                }}
                className="px-3 py-1 rounded-lg bg-red-700 text-white text-xs font-extrabold"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteList(false)}
                className="px-2.5 py-1 rounded-lg bg-white border border-red-200 text-xs font-bold text-red-900"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      )}

      {/* Tap-to-Edit Item Modal */}
      {editingItem && canEdit && (
        <div
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-[#0A0A0A]/60 p-0 md:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Edit ${editingItem.name}`}
        >
          <div className="w-full max-w-lg rounded-t-3xl md:rounded-3xl bg-[#FAFAF7] border border-[#0A0A0A]/12 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 bg-[#0A0A0A] text-white">
              <h3 className="font-display text-base font-extrabold truncate">
                Edit item · {editingItem.name}
              </h3>
              <button
                type="button"
                onClick={() => setEditingItemId(null)}
                aria-label="Close item editor"
                className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 max-h-[75vh] overflow-y-auto">
              <div className="grid grid-cols-12 gap-3">
                <div className="col-span-3">
                  <label className="block text-[11px] font-extrabold uppercase text-[#5C5C5C] mb-1">
                    Qty
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={999}
                    value={editingItem.quantity}
                    onChange={(e) =>
                      void handleUpdateSingleItem(editingItem.id, {
                        quantity: Math.max(1, parseInt(e.target.value, 10) || 1),
                      })
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#0A0A0A]/15 text-sm font-extrabold tabular-nums"
                  />
                </div>
                <div className="col-span-9">
                  <label className="block text-[11px] font-extrabold uppercase text-[#5C5C5C] mb-1">
                    Item name
                  </label>
                  <input
                    type="text"
                    value={editingItem.name}
                    onChange={(e) =>
                      void handleUpdateSingleItem(editingItem.id, { name: e.target.value })
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#0A0A0A]/15 text-sm font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-extrabold uppercase text-[#5C5C5C] mb-1">
                    Bag / Container
                  </label>
                  <input
                    type="text"
                    value={editingItem.container}
                    onChange={(e) =>
                      void handleUpdateSingleItem(editingItem.id, { container: e.target.value })
                    }
                    placeholder="e.g. Small white sack"
                    className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#0A0A0A]/15 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-extrabold uppercase text-[#5C5C5C] mb-1">
                    Category
                  </label>
                  <input
                    type="text"
                    value={editingItem.category}
                    onChange={(e) =>
                      void handleUpdateSingleItem(editingItem.id, { category: e.target.value })
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#0A0A0A]/15 text-sm font-semibold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-extrabold uppercase text-[#5C5C5C] mb-1">
                  Note
                </label>
                <input
                  type="text"
                  value={editingItem.note}
                  onChange={(e) =>
                    void handleUpdateSingleItem(editingItem.id, { note: e.target.value })
                  }
                  placeholder="Condition, spare cables, etc."
                  className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#0A0A0A]/15 text-sm font-medium"
                />
              </div>

              <div>
                <label className="block text-[11px] font-extrabold uppercase text-[#0A0A0A] mb-1">
                  Team &ldquo;Remember&rdquo; note (yellow chip on pack &amp; pack-down)
                </label>
                <input
                  type="text"
                  value={editingItem.rememberNote}
                  onChange={(e) =>
                    void handleUpdateSingleItem(editingItem.id, { rememberNote: e.target.value })
                  }
                  placeholder="e.g. Check latch before lifting or don't leave power brick behind"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#FFFDF2] border-2 border-[#FFC20E] text-sm font-semibold text-[#0A0A0A]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-extrabold uppercase text-[#5C5C5C] mb-1">
                    Gear status
                  </label>
                  <select
                    value={editingItem.status}
                    onChange={(e) =>
                      void handleUpdateSingleItem(editingItem.id, {
                        status: e.target.value as PackingItemStatus,
                      })
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#0A0A0A]/15 text-sm font-bold"
                  >
                    <option value="ready">Ready</option>
                    <option value="under_repair">Under repair (warns packer)</option>
                    <option value="rented">Rented (warns packer)</option>
                    <option value="missing">Missing</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-extrabold uppercase text-[#5C5C5C] mb-1">
                    Assigned to
                  </label>
                  <select
                    value={editingItem.assignedToUid}
                    onChange={(e) => {
                      const uid = e.target.value;
                      const member = unitMembers.find((m) => m.uid === uid);
                      if (activeRun) {
                        void assignPackingRunItems(
                          activeRun.id,
                          [editingItem.id],
                          uid,
                          member?.displayName || '',
                        );
                      } else {
                        void handleUpdateSingleItem(editingItem.id, {
                          assignedToUid: uid,
                          assignedToName: member?.displayName || '',
                        });
                      }
                    }}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#0A0A0A]/15 text-sm font-bold"
                  >
                    <option value="">Unassigned</option>
                    {unitMembers.map((m) => (
                      <option key={m.uid} value={m.uid}>
                        {m.displayName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2.5 pt-1 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={editingItem.optional}
                  onChange={(e) =>
                    void handleUpdateSingleItem(editingItem.id, { optional: e.target.checked })
                  }
                  className="w-5 h-5 accent-[#0A0A0A]"
                />
                <span className="text-sm font-bold text-[#0A0A0A]">
                  Mark as Optional (moves to Optional items group)
                </span>
              </label>
            </div>

            <div className="px-5 py-4 bg-white border-t border-[#0A0A0A]/10 flex justify-end">
              <button
                type="button"
                onClick={() => setEditingItemId(null)}
                className="min-h-[42px] px-5 rounded-xl bg-[#0A0A0A] text-[#FFC20E] text-sm font-extrabold"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit as Text / Paste More Modal */}
      {textModalMode && (
        <EditPackingTextModal
          open={Boolean(textModalMode)}
          mode={textModalMode}
          template={template}
          onClose={() => setTextModalMode(null)}
          onApplyEditAsText={async (next, summary) => {
            await updatePackingTemplate(template.id, next, summary);
            notify('success', 'Packing list updated from text.');
          }}
          onApplyPasteMore={async (mergedItems, extraDoNotBring, extraNotes, summary) => {
            const nextDoNotBring = Array.from(
              new Set([...template.doNotBring, ...extraDoNotBring]),
            );
            const nextNotes = extraNotes
              ? template.notes
                ? `${template.notes}\n${extraNotes}`
                : extraNotes
              : template.notes;
            await updatePackingTemplate(
              template.id,
              { items: mergedItems, doNotBring: nextDoNotBring, notes: nextNotes },
              summary,
            );
            notify('success', summary);
          }}
        />
      )}

      {/* Version History Modal */}
      <PackingVersionHistoryModal
        open={historyOpen}
        template={template}
        canEdit={canEdit}
        onClose={() => setHistoryOpen(false)}
        onRestore={async (versionId) => {
          await restorePackingTemplateVersion(template.id, versionId);
        }}
      />
    </div>
  );
}
