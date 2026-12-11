import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  EyeOff,
  Filter,
  Hand,
  Link2,
  Play,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { Button, Card, UnitBadge } from '../components/ui';
import { PendingVerificationBanner } from '../components/actions/PendingVerificationBanner';
import { WeeklyReviewSwipeDeck } from '../components/actions/WeeklyReviewSwipeDeck';
import { RecurringIssuesPanel } from '../components/actions/RecurringIssuesPanel';
import { MeetingNotesImportModal } from '../components/actions/MeetingNotesImportModal';
import { useAuth } from '../context/AuthContext';
import {
  ACTION_CATEGORIES,
  ACTION_CATEGORY_LABELS,
  ACTION_ITEM_STATUSES,
  ACTION_SEVERITY_META,
  ACTION_STATUS_META,
  buildRecurringIssueThreads,
  buildWeeklyReviewAgenda,
  canManageActionItem,
  computeActionPointMetrics,
  formatRelativeAge,
  formatReviewWeekLabel,
  formatShortDate,
  getIsoWeekKey,
} from '../domain/actionPoints';
import {
  CANONICAL_UNIT_SLUGS,
  getUnitName,
  isAdminOrHodRole,
  isLeadershipRole,
} from '../domain/permissions';
import type {
  ActionItem,
  ActionItemCategory,
  ActionItemSeverity,
  ActionItemStatus,
  UnitSlug,
} from '../types/synergy';

type ActionViewTab = 'list' | 'my_items' | 'agenda' | 'recurring';

export function ActionPointsView() {
  const {
    profile,
    units,
    directory,
    actionItems,
    myAuthoredActionItemIds,
    setQuickSubmitOpen,
    updateActionItem,
    toggleActionItemMeToo,
    linkActionItemsAsSameIssue,
  } = useAuth();

  const isLeader = profile ? isLeadershipRole(profile.role) : false;
  const isCrossUnit = profile ? isAdminOrHodRole(profile.role) : false;

  const [activeSubTab, setActiveSubTab] = useState<ActionViewTab>('list');
  const [swipeReviewOpen, setSwipeReviewOpen] = useState(false);
  const [meetingModalOpen, setMeetingModalOpen] = useState(false);

  // Filters
  const [unitFilter, setUnitFilter] = useState<'all' | UnitSlug>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | ActionItemStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ActionItemCategory>('all');
  const [ownerFilter, setOwnerFilter] = useState<string>('all');
  const [weekFilter, setWeekFilter] = useState<string>('all');
  const [threadFilter, setThreadFilter] = useState<string>('');
  const [showFilters, setShowFilters] = useState(false);

  // Expanded row state (defaults to calm collapsed rows)
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editingStatus, setEditingStatus] = useState<Record<string, ActionItemStatus>>({});
  const [editingOwner, setEditingOwner] = useState<Record<string, string>>({});
  const [editingDue, setEditingDue] = useState<Record<string, string>>({});
  const [editingNote, setEditingNote] = useState<Record<string, string>>({});
  const [editingWontDo, setEditingWontDo] = useState<Record<string, string>>({});
  const [editingSeverity, setEditingSeverity] = useState<Record<string, ActionItemSeverity>>({});
  const [rowError, setRowError] = useState<Record<string, string>>({});
  const [savingRowId, setSavingRowId] = useState<string | null>(null);
  const [linkingRowId, setLinkingRowId] = useState<string | null>(null);

  const currentWeekKey = useMemo(() => getIsoWeekKey(), []);

  const scopedItems = useMemo(() => {
    if (!profile) return [];
    if (isCrossUnit && unitFilter !== 'all') {
      return actionItems.filter((i) => i.unitId === unitFilter);
    }
    return actionItems;
  }, [actionItems, isCrossUnit, profile, unitFilter]);

  const threadsById = useMemo(() => {
    const threads = buildRecurringIssueThreads(scopedItems);
    return new Map(threads.map((t) => [t.threadId, t]));
  }, [scopedItems]);

  const agenda = useMemo(
    () => buildWeeklyReviewAgenda(scopedItems, currentWeekKey),
    [currentWeekKey, scopedItems],
  );

  const metrics = useMemo(() => computeActionPointMetrics(scopedItems), [scopedItems]);

  const availableWeeks = useMemo(() => {
    const set = new Set<string>([currentWeekKey]);
    for (const item of actionItems) {
      if (item.reviewWeek) set.add(item.reviewWeek);
    }
    return Array.from(set).sort().reverse();
  }, [actionItems, currentWeekKey]);

  const filteredItems = useMemo(() => {
    if (!profile) return [];
    return scopedItems
      .filter((item) => {
        if (activeSubTab === 'my_items') {
          const isReporter =
            (!item.isAnonymous && item.reporterUserId === profile.uid) ||
            myAuthoredActionItemIds.includes(item.id);
          const isOwner = item.ownerUid === profile.uid;
          if (!isReporter && !isOwner) return false;
        }
        if (threadFilter && (item.linkedThreadId || item.id) !== threadFilter) return false;
        if (statusFilter === 'open') {
          if (item.status !== 'new' && item.status !== 'in_review' && item.status !== 'planned') {
            return false;
          }
        } else if (statusFilter !== 'all' && item.status !== statusFilter) {
          return false;
        }
        if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
        if (ownerFilter !== 'all') {
          if (ownerFilter === 'unassigned' && item.ownerUid) return false;
          if (ownerFilter !== 'unassigned' && item.ownerUid !== ownerFilter) return false;
        }
        if (weekFilter !== 'all' && item.reviewWeek !== weekFilter) return false;
        return true;
      })
      .sort((a, b) => {
        const aTime = Date.parse(String(a.createdAt || a.eventDate)) || 0;
        const bTime = Date.parse(String(b.createdAt || b.eventDate)) || 0;
        return bTime - aTime;
      });
  }, [
    activeSubTab,
    categoryFilter,
    myAuthoredActionItemIds,
    ownerFilter,
    profile,
    scopedItems,
    statusFilter,
    threadFilter,
    weekFilter,
  ]);

  if (!profile) return null;

  const activeUnitLabel = isCrossUnit
    ? unitFilter === 'all'
      ? 'All units'
      : getUnitName(unitFilter, units)
    : getUnitName(profile.unitId, units);

  const toggleExpand = (item: ActionItem) => {
    if (expandedId === item.id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(item.id);
    setEditingStatus((prev) => ({ ...prev, [item.id]: item.status }));
    setEditingOwner((prev) => ({ ...prev, [item.id]: item.ownerUid || '' }));
    setEditingDue((prev) => ({ ...prev, [item.id]: item.dueDate || '' }));
    setEditingNote((prev) => ({ ...prev, [item.id]: item.resolutionNote || '' }));
    setEditingWontDo((prev) => ({ ...prev, [item.id]: item.wontDoReason || '' }));
    setEditingSeverity((prev) => ({ ...prev, [item.id]: item.severity }));
    setRowError((prev) => ({ ...prev, [item.id]: '' }));
  };

  const handleSaveRow = async (item: ActionItem) => {
    const nextStatus = editingStatus[item.id] ?? item.status;
    const nextWontDo = (editingWontDo[item.id] ?? item.wontDoReason).trim();
    if (nextStatus === 'wont_do' && nextWontDo.length < 3) {
      setRowError((prev) => ({
        ...prev,
        [item.id]: "Please add a short reason before marking Won't do.",
      }));
      return;
    }
    setSavingRowId(item.id);
    setRowError((prev) => ({ ...prev, [item.id]: '' }));
    const nextOwnerUid = editingOwner[item.id] ?? item.ownerUid;
    const ownerMember = directory.find((m) => m.uid === nextOwnerUid);
    const res = await updateActionItem(item.id, {
      status: nextStatus,
      severity: editingSeverity[item.id] ?? item.severity,
      ownerUid: nextOwnerUid,
      ownerName: ownerMember?.displayName ?? (nextOwnerUid ? item.ownerName : ''),
      dueDate: editingDue[item.id] ?? item.dueDate,
      resolutionNote: editingNote[item.id] ?? item.resolutionNote,
      wontDoReason: nextStatus === 'wont_do' ? nextWontDo : '',
      note: nextStatus === 'wont_do' ? nextWontDo : editingNote[item.id],
    });
    setSavingRowId(null);
    if (!res.ok) {
      setRowError((prev) => ({ ...prev, [item.id]: res.error || 'Could not update item.' }));
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-6"
      data-testid="action-points-view"
    >
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 className="text-[28px] font-extrabold tracking-tight text-[#0A0A0A] leading-tight">
            Action Points &amp; Weekly Review
          </h2>
          <p className="text-sm text-[#5C5C5C] mt-1">
            {activeUnitLabel} · {metrics.openCount} open · {agenda.reviewWeekLabel}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            size="sm"
            onClick={() => setQuickSubmitOpen(true)}
            data-testid="actions-new-btn"
            leftIcon={<Plus className="w-4 h-4" />}
          >
            New item
          </Button>
          {isLeader && (
            <>
              <Button
                variant="outlined"
                size="sm"
                onClick={() => setSwipeReviewOpen((prev) => !prev)}
                data-testid="start-weekly-review-btn"
                leftIcon={<Play className="w-3.5 h-3.5" />}
              >
                {swipeReviewOpen
                  ? 'Exit review mode'
                  : `Weekly review (${agenda.totalCount})`}
              </Button>
              <Button
                variant="outlined"
                size="sm"
                onClick={() => setMeetingModalOpen(true)}
                data-testid="open-meeting-notes-btn"
                leftIcon={<ClipboardList className="w-3.5 h-3.5" />}
              >
                Paste meeting notes
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Pending Done Verification Prompts for Original Reporters */}
      <PendingVerificationBanner />

      {/* Swipeable Weekly Review Mode */}
      {swipeReviewOpen && isLeader ? (
        <WeeklyReviewSwipeDeck
          agenda={agenda}
          unitLabel={activeUnitLabel}
          onExit={() => setSwipeReviewOpen(false)}
        />
      ) : (
        <>
          {/* Calm Sub-Navigation */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8E8E0] pb-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'list', label: isCrossUnit ? 'All items' : 'Unit items' },
                  { id: 'my_items', label: 'My items' },
                  ...(isLeader
                    ? [
                        { id: 'agenda', label: `Weekly agenda (${agenda.totalCount})` },
                        {
                          id: 'recurring',
                          label: `Recurring issues (${metrics.topRepeatThreads.length})`,
                        },
                      ]
                    : []),
                ] as { id: ActionViewTab; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveSubTab(tab.id);
                    setThreadFilter('');
                  }}
                  data-testid={`actions-tab-${tab.id}`}
                  className={`px-3.5 py-2 rounded-full text-xs font-bold transition-colors ${
                    activeSubTab === tab.id
                      ? 'bg-[#0A0A0A] text-[#FFC20E]'
                      : 'bg-white text-[#4A4A4A] border border-[#E4E4DC] hover:border-[#0A0A0A]/30'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {(activeSubTab === 'list' || activeSubTab === 'my_items') && (
              <button
                type="button"
                onClick={() => setShowFilters((f) => !f)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border border-[#E4E4DC] bg-white text-[#3F3F3F] hover:border-[#0A0A0A]/40"
              >
                <Filter className="w-3.5 h-3.5" />
                Filters
              </button>
            )}
          </div>

          {/* Filter Bar */}
          {showFilters && (activeSubTab === 'list' || activeSubTab === 'my_items') && (
            <Card padding="sm" className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 bg-white">
              {isCrossUnit && (
                <select
                  value={unitFilter}
                  onChange={(e) => setUnitFilter(e.target.value as 'all' | UnitSlug)}
                  aria-label="Filter by unit"
                  className="rounded-[10px] border border-[#E4E4DC] bg-[#FAFAF7] px-2.5 py-2 text-xs text-[#0A0A0A]"
                >
                  <option value="all">All units</option>
                  {CANONICAL_UNIT_SLUGS.map((slug) => (
                    <option key={slug} value={slug}>
                      {getUnitName(slug, units)}
                    </option>
                  ))}
                </select>
              )}

              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as 'all' | 'open' | ActionItemStatus)
                }
                aria-label="Filter by status"
                className="rounded-[10px] border border-[#E4E4DC] bg-[#FAFAF7] px-2.5 py-2 text-xs text-[#0A0A0A]"
              >
                <option value="all">All statuses</option>
                <option value="open">Open only</option>
                {ACTION_ITEM_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {ACTION_STATUS_META[s].label}
                  </option>
                ))}
              </select>

              <select
                value={categoryFilter}
                onChange={(e) =>
                  setCategoryFilter(e.target.value as 'all' | ActionItemCategory)
                }
                aria-label="Filter by category"
                className="rounded-[10px] border border-[#E4E4DC] bg-[#FAFAF7] px-2.5 py-2 text-xs text-[#0A0A0A]"
              >
                <option value="all">All categories</option>
                {ACTION_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>

              <select
                value={ownerFilter}
                onChange={(e) => setOwnerFilter(e.target.value)}
                aria-label="Filter by owner"
                className="rounded-[10px] border border-[#E4E4DC] bg-[#FAFAF7] px-2.5 py-2 text-xs text-[#0A0A0A]"
              >
                <option value="all">Any owner</option>
                <option value="unassigned">Unassigned</option>
                {directory
                  .filter((m) => m.isActive !== false)
                  .map((m) => (
                    <option key={m.uid} value={m.uid}>
                      {m.displayName}
                    </option>
                  ))}
              </select>

              <select
                value={weekFilter}
                onChange={(e) => setWeekFilter(e.target.value)}
                aria-label="Filter by review week"
                className="rounded-[10px] border border-[#E4E4DC] bg-[#FAFAF7] px-2.5 py-2 text-xs text-[#0A0A0A]"
              >
                <option value="all">All weeks</option>
                {availableWeeks.map((w) => (
                  <option key={w} value={w}>
                    {formatReviewWeekLabel(w)}
                  </option>
                ))}
              </select>
            </Card>
          )}

          {threadFilter && (
            <div className="flex items-center justify-between gap-2 rounded-[12px] bg-[#FFF5D1] border border-[#F3D37A] px-3.5 py-2 text-xs font-bold text-[#6B4E00]">
              <span>Showing linked items in this recurring thread</span>
              <button
                type="button"
                onClick={() => setThreadFilter('')}
                className="underline"
              >
                Clear filter
              </button>
            </div>
          )}

          {/* RECURRING ISSUES DASHBOARD (Leaders & HOD) */}
          {activeSubTab === 'recurring' && isLeader && (
            <RecurringIssuesPanel
              metrics={metrics}
              units={units}
              isCrossUnit={isCrossUnit}
              onSelectThread={(tid) => {
                setThreadFilter(tid);
                setActiveSubTab('list');
              }}
            />
          )}

          {/* AUTO-BUILT WEEKLY AGENDA VIEW (Leaders) */}
          {activeSubTab === 'agenda' && isLeader && (
            <div className="space-y-4" data-testid="weekly-agenda-panel">
              {agenda.totalCount === 0 ? (
                <Card padding="lg" className="text-center space-y-2">
                  <p className="text-base font-extrabold text-[#0A0A0A]">
                    Nothing waiting. Great setup, team.
                  </p>
                  <p className="text-xs text-[#5C5C5C]">
                    No open or unverified action points are queued for {agenda.reviewWeekLabel}.
                  </p>
                </Card>
              ) : (
                <>
                  <Card
                    padding="md"
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#0A0A0A] text-white border-[#0A0A0A]"
                  >
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#FFC20E]">
                        Auto-built agenda · {agenda.reviewWeekLabel}
                      </p>
                      <p className="text-base font-extrabold mt-0.5">
                        {agenda.totalCount} {agenda.totalCount === 1 ? 'item' : 'items'} ready for review across {agenda.byCategory.length}{' '}
                        {agenda.byCategory.length === 1 ? 'category' : 'categories'}
                      </p>
                    </div>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => setSwipeReviewOpen(true)}
                      leftIcon={<Play className="w-3.5 h-3.5" />}
                    >
                      Start swipe review
                    </Button>
                  </Card>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {agenda.buckets
                      .filter((b) => b.items.length > 0)
                      .map((bucket) => (
                        <Card key={bucket.id} padding="md" className="space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <h3 className="text-sm font-extrabold text-[#0A0A0A]">
                                {bucket.title}
                              </h3>
                              <p className="text-[11px] text-[#666666]">{bucket.subtitle}</p>
                            </div>
                            <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-[#FAFAF7] border border-[#E4E4DC] tabular-nums">
                              {bucket.items.length}
                            </span>
                          </div>
                          <div className="space-y-1.5">
                            {bucket.items.slice(0, 5).map((item) => (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => {
                                  setActiveSubTab('list');
                                  toggleExpand(item);
                                }}
                                className="w-full text-left rounded-[10px] bg-[#FAFAF7] border border-[#ECECE6] px-3 py-2 hover:border-[#0A0A0A]/30 transition-colors flex items-center justify-between gap-2"
                              >
                                <span className="text-xs font-semibold text-[#0A0A0A] truncate">
                                  {item.text}
                                </span>
                                <span className="shrink-0 text-[10px] font-bold text-[#5C5C5C]">
                                  {ACTION_CATEGORY_LABELS[item.category]}
                                </span>
                              </button>
                            ))}
                          </div>
                        </Card>
                      ))}
                  </div>
                </>
              )}
            </div>
          )}

          {/* CALM COLLAPSED LIST VIEW (All Items / My Items) */}
          {(activeSubTab === 'list' || activeSubTab === 'my_items') && (
            <div className="space-y-2.5" data-testid="action-items-list">
              {filteredItems.length === 0 ? (
                <Card
                  padding="lg"
                  className="text-center space-y-2.5 py-10"
                  data-testid="actions-empty-state"
                >
                  <span className="w-10 h-10 mx-auto rounded-full bg-[#F5F5F0] text-[#0A0A0A] flex items-center justify-center">
                    <CheckCircle2 className="w-5 h-5" />
                  </span>
                  <p className="text-base font-extrabold text-[#0A0A0A]">
                    Nothing waiting. Great setup, team.
                  </p>
                  <p className="text-xs text-[#5C5C5C] max-w-sm mx-auto">
                    {activeSubTab === 'my_items'
                      ? "You haven't raised or been assigned any matching items yet."
                      : 'No action points match these filters right now.'}
                  </p>
                </Card>
              ) : (
                filteredItems.map((item) => {
                  const isExpanded = expandedId === item.id;
                  const canManage = canManageActionItem(
                    { role: profile.role, unitId: profile.unitId },
                    item,
                  );
                  const thread = threadsById.get(item.linkedThreadId || item.id);
                  const hasMeToo = (item.meTooUserIds ?? []).includes(profile.uid);
                  const rowStatus = editingStatus[item.id] ?? item.status;
                  const unitMembers = directory
                    .filter(
                      (m) =>
                        m.isActive !== false &&
                        (m.unitId === item.unitId || m.role === 'hod' || m.role === 'admin'),
                    )
                    .sort((a, b) => a.displayName.localeCompare(b.displayName));

                  return (
                    <div
                      key={item.id}
                      data-testid={`action-row-${item.id}`}
                      className="rounded-[16px] bg-white border border-[#E6E6DF] overflow-hidden transition-colors hover:border-[#0A0A0A]/25"
                    >
                      {/* Calm Collapsed Summary Row */}
                      <button
                        type="button"
                        onClick={() => toggleExpand(item)}
                        aria-expanded={isExpanded}
                        data-testid={`action-row-toggle-${item.id}`}
                        className="w-full text-left px-4 py-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                                ACTION_STATUS_META[item.status].tone
                              }`}
                            >
                              {ACTION_STATUS_META[item.status].shortLabel}
                            </span>
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#F5F5F0] text-[#525252] border border-[#E6E6DF]">
                              {ACTION_CATEGORY_LABELS[item.category]}
                            </span>
                            {isCrossUnit && (
                              <UnitBadge
                                unitId={item.unitId}
                                label={getUnitName(item.unitId, units)}
                                size="sm"
                              />
                            )}
                            {thread && (
                              <span
                                data-testid={`action-repeat-badge-${item.id}`}
                                className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#FFF5D1] text-[#6B4E00] border border-[#F3D37A]"
                              >
                                <RefreshCw className="w-3 h-3" />
                                {thread.count}× repeat
                              </span>
                            )}
                            {item.isAnonymous && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#666666]">
                                <EyeOff className="w-3 h-3" />
                                Anonymous
                              </span>
                            )}
                          </div>
                          <p className="text-sm font-bold text-[#0A0A0A] leading-snug line-clamp-1">
                            {item.text}
                          </p>
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0">
                          <span className="hidden sm:inline text-xs font-medium text-[#737373] tabular-nums">
                            {formatRelativeAge(item.createdAt)}
                          </span>
                          {isExpanded ? (
                            <ChevronUp className="w-4 h-4 text-[#525252]" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-[#525252]" />
                          )}
                        </div>
                      </button>

                      {/* Expanded Details & Inline Controls */}
                      <AnimatePresence initial={false}>
                        {isExpanded && (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.18 }}
                            className="overflow-hidden border-t border-[#F0F0EA] bg-[#FAFAF7]"
                          >
                            <div className="p-4 space-y-4">
                              {/* Full Description & Metadata */}
                              <div className="space-y-2">
                                <p className="text-sm text-[#0A0A0A] leading-relaxed">
                                  {item.text}
                                </p>
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5C5C5C]">
                                  <span>{item.eventLabel}</span>
                                  {item.equipmentTag && (
                                    <span>· Gear: <strong className="text-[#0A0A0A]">{item.equipmentTag}</strong></span>
                                  )}
                                  <span>
                                    · Raised by{' '}
                                    <strong
                                      className="text-[#0A0A0A]"
                                      data-testid={`action-reporter-${item.id}`}
                                    >
                                      {item.isAnonymous ? 'Anonymous' : item.reporterDisplayName}
                                    </strong>
                                  </span>
                                  {item.sourceMeetingDate && (
                                    <span>· Meeting notes ({formatShortDate(item.sourceMeetingDate)})</span>
                                  )}
                                  <span
                                    className={`font-bold px-2 py-0.5 rounded-full border ${
                                      ACTION_SEVERITY_META[item.severity].tone
                                    }`}
                                  >
                                    {ACTION_SEVERITY_META[item.severity].label} priority
                                  </span>
                                </div>

                                {item.suggestedFix && (
                                  <p className="text-xs text-[#3F3F3F] bg-white border border-[#E8E8E0] rounded-[10px] px-3 py-2">
                                    <strong className="text-[#0A0A0A]">Suggested fix:</strong>{' '}
                                    {item.suggestedFix}
                                  </p>
                                )}

                                {item.resolutionNote && (
                                  <p className="text-xs text-[#047857] bg-[#ECFDF5] border border-[#A7F3D0] rounded-[10px] px-3 py-2">
                                    <strong>Resolution note:</strong> {item.resolutionNote}
                                  </p>
                                )}

                                {item.wontDoReason && item.status === 'wont_do' && (
                                  <p className="text-xs text-[#525252] bg-white border border-[#E4E4DC] rounded-[10px] px-3 py-2">
                                    <strong>Won&apos;t do reason:</strong> {item.wontDoReason}
                                  </p>
                                )}

                                {thread && (
                                  <div
                                    data-testid={`action-thread-summary-${item.id}`}
                                    className="rounded-[10px] bg-[#FFF5D1] border border-[#F3D37A] px-3 py-2 text-xs font-bold text-[#6B4E00]"
                                  >
                                    {thread.timelineSummary}
                                  </div>
                                )}

                                {item.photoDataUrl && (
                                  <img
                                    src={item.photoDataUrl}
                                    alt="Issue attachment"
                                    className="max-h-44 rounded-[12px] border border-[#E4E4DC]"
                                  />
                                )}
                                {item.voiceNoteTranscript && (
                                  <p className="text-xs text-[#525252] italic">
                                    Voice note: &ldquo;{item.voiceNoteTranscript}&rdquo;
                                  </p>
                                )}
                              </div>

                              {/* Member "Me too" Action + Leader Link Helper */}
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => void toggleActionItemMeToo(item.id)}
                                  data-testid={`action-metoo-${item.id}`}
                                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${
                                    hasMeToo
                                      ? 'bg-[#0A0A0A] text-[#FFC20E] border-[#0A0A0A]'
                                      : 'bg-white text-[#3F3F3F] border-[#DFDFD8] hover:border-[#0A0A0A]/40'
                                  }`}
                                >
                                  <Hand className="w-3.5 h-3.5" />
                                  Me too ({item.meTooUserIds?.length ?? 0})
                                </button>

                                {canManage && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setLinkingRowId(linkingRowId === item.id ? null : item.id)
                                    }
                                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#5C5C5C] hover:text-[#0A0A0A]"
                                  >
                                    <Link2 className="w-3.5 h-3.5" />
                                    Link to earlier issue
                                  </button>
                                )}
                              </div>

                              {/* Optional Manual Link Picker for Leaders */}
                              {canManage && linkingRowId === item.id && (
                                <div className="rounded-[12px] bg-white border border-[#E4E4DC] p-3 space-y-2">
                                  <p className="text-xs font-bold text-[#0A0A0A]">
                                    Pick an earlier issue to group into one recurring thread:
                                  </p>
                                  <div className="space-y-1 max-h-36 overflow-y-auto">
                                    {actionItems
                                      .filter((other) => other.id !== item.id)
                                      .slice(0, 6)
                                      .map((other) => (
                                        <button
                                          key={other.id}
                                          type="button"
                                          onClick={async () => {
                                            await linkActionItemsAsSameIssue(item.id, other.id);
                                            setLinkingRowId(null);
                                          }}
                                          className="w-full text-left px-2.5 py-1.5 rounded-[8px] text-xs hover:bg-[#FAFAF7] border border-transparent hover:border-[#E4E4DC] flex items-center justify-between gap-2"
                                        >
                                          <span className="truncate font-medium text-[#0A0A0A]">
                                            {other.text}
                                          </span>
                                          <span className="shrink-0 text-[10px] text-[#737373]">
                                            {formatRelativeAge(other.createdAt)}
                                          </span>
                                        </button>
                                      ))}
                                  </div>
                                </div>
                              )}

                              {/* Leader Inline Management Controls */}
                              {canManage && (
                                <div className="rounded-[14px] bg-white border border-[#E4E4DC] p-3.5 space-y-3">
                                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                                    <div className="space-y-1">
                                      <label className="block text-[11px] font-bold text-[#525252]">
                                        Status
                                      </label>
                                      <select
                                        value={rowStatus}
                                        onChange={(e) =>
                                          setEditingStatus((prev) => ({
                                            ...prev,
                                            [item.id]: e.target.value as ActionItemStatus,
                                          }))
                                        }
                                        data-testid={`manage-status-${item.id}`}
                                        className="w-full rounded-[9px] border border-[#DFDFD8] bg-[#FAFAF7] px-2.5 py-1.5 text-xs font-semibold text-[#0A0A0A]"
                                      >
                                        {ACTION_ITEM_STATUSES.map((st) => (
                                          <option key={st} value={st}>
                                            {ACTION_STATUS_META[st].label}
                                          </option>
                                        ))}
                                      </select>
                                    </div>

                                    <div className="space-y-1">
                                      <label className="block text-[11px] font-bold text-[#525252]">
                                        Owner
                                      </label>
                                      <select
                                        value={editingOwner[item.id] ?? item.ownerUid}
                                        onChange={(e) =>
                                          setEditingOwner((prev) => ({
                                            ...prev,
                                            [item.id]: e.target.value,
                                          }))
                                        }
                                        className="w-full rounded-[9px] border border-[#DFDFD8] bg-[#FAFAF7] px-2.5 py-1.5 text-xs text-[#0A0A0A]"
                                      >
                                        <option value="">Unassigned</option>
                                        {unitMembers.map((m) => (
                                          <option key={m.uid} value={m.uid}>
                                            {m.displayName}
                                          </option>
                                        ))}
                                      </select>
                                    </div>

                                    <div className="space-y-1">
                                      <label className="block text-[11px] font-bold text-[#525252]">
                                        Due date
                                      </label>
                                      <input
                                        type="date"
                                        value={editingDue[item.id] ?? item.dueDate}
                                        onChange={(e) =>
                                          setEditingDue((prev) => ({
                                            ...prev,
                                            [item.id]: e.target.value,
                                          }))
                                        }
                                        className="w-full rounded-[9px] border border-[#DFDFD8] bg-[#FAFAF7] px-2.5 py-1.5 text-xs text-[#0A0A0A]"
                                      />
                                    </div>

                                    <div className="space-y-1">
                                      <label className="block text-[11px] font-bold text-[#525252]">
                                        Severity
                                      </label>
                                      <select
                                        value={editingSeverity[item.id] ?? item.severity}
                                        onChange={(e) =>
                                          setEditingSeverity((prev) => ({
                                            ...prev,
                                            [item.id]: e.target.value as ActionItemSeverity,
                                          }))
                                        }
                                        className="w-full rounded-[9px] border border-[#DFDFD8] bg-[#FAFAF7] px-2.5 py-1.5 text-xs text-[#0A0A0A]"
                                      >
                                        <option value="low">Low</option>
                                        <option value="medium">Medium</option>
                                        <option value="high">High</option>
                                      </select>
                                    </div>
                                  </div>

                                  {rowStatus === 'wont_do' ? (
                                    <input
                                      type="text"
                                      value={editingWontDo[item.id] ?? item.wontDoReason}
                                      onChange={(e) =>
                                        setEditingWontDo((prev) => ({
                                          ...prev,
                                          [item.id]: e.target.value,
                                        }))
                                      }
                                      placeholder="Reason required for Won't do..."
                                      data-testid={`manage-wontdo-${item.id}`}
                                      className="w-full rounded-[9px] border border-[#FCA5A5] bg-white px-3 py-1.5 text-xs text-[#0A0A0A]"
                                    />
                                  ) : (
                                    <input
                                      type="text"
                                      value={editingNote[item.id] ?? item.resolutionNote}
                                      onChange={(e) =>
                                        setEditingNote((prev) => ({
                                          ...prev,
                                          [item.id]: e.target.value,
                                        }))
                                      }
                                      placeholder="Add resolution or progress note..."
                                      className="w-full rounded-[9px] border border-[#DFDFD8] bg-[#FAFAF7] px-3 py-1.5 text-xs text-[#0A0A0A]"
                                    />
                                  )}

                                  {rowError[item.id] && (
                                    <p className="text-xs font-semibold text-[#B91C1C]">
                                      {rowError[item.id]}
                                    </p>
                                  )}

                                  <div className="flex justify-end">
                                    <Button
                                      variant="primary"
                                      size="sm"
                                      disabled={savingRowId === item.id}
                                      onClick={() => void handleSaveRow(item)}
                                      data-testid={`manage-save-${item.id}`}
                                    >
                                      {savingRowId === item.id ? 'Saving...' : 'Save changes'}
                                    </Button>
                                  </div>
                                </div>
                              )}

                              {/* History Audit Trail */}
                              {item.history && item.history.length > 0 && (
                                <div className="pt-2 border-t border-[#ECECE6] space-y-1">
                                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#737373]">
                                    Change history
                                  </p>
                                  <ul className="space-y-1">
                                    {item.history.slice(-4).map((h) => (
                                      <li
                                        key={h.id}
                                        className="text-[11px] text-[#5C5C5C] flex flex-wrap items-center gap-1.5"
                                      >
                                        <span className="font-semibold text-[#0A0A0A]">
                                          {h.actorName || 'Anonymous'}
                                        </span>
                                        <span>
                                          {h.field === 'created'
                                            ? 'raised item'
                                            : h.field === 'verified'
                                              ? 'verified fix'
                                              : h.field === 'reopened'
                                                ? 'reopened (still happening)'
                                                : `changed ${h.field} to ${h.toValue}`}
                                        </span>
                                        {h.note && <span className="text-[#737373]">— {h.note}</span>}
                                        <span className="text-[#999999]">
                                          ({formatShortDate(h.atIso)})
                                        </span>
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </>
      )}

      {/* Meeting Notes Paste-to-Actions Modal */}
      <MeetingNotesImportModal
        open={meetingModalOpen}
        onClose={() => setMeetingModalOpen(false)}
      />
    </motion.div>
  );
}
