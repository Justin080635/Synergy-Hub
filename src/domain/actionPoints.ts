import {
  DEFAULT_UNITS,
  getUnitName,
  isAdminOrHodRole,
  isValidUnitSlug,
} from './permissions.ts';
import { matchMemberAccount } from './rosterParser.ts';
import { DEFAULT_SERVICES } from './schedule.ts';
import type {
  ActionItem,
  ActionItemAuthorRecord,
  ActionItemCategory,
  ActionItemHistoryEntry,
  ActionItemSeverity,
  ActionItemStatus,
  ActionPointsKpiSummary,
  AssignableUnitId,
  MeetingNoteExtractedItem,
  MemberDetails,
  MinistryUnit,
  PostServiceIssue,
  PostServiceReport,
  RecurringIssueThread,
  ServiceSchedule,
  SimilarActionMatch,
  UnitSlug,
  UserProfile,
  UserRole,
} from '../types/synergy.ts';

export const ACTION_ITEM_STATUSES: readonly ActionItemStatus[] = [
  'new',
  'in_review',
  'planned',
  'done',
  'verified',
  'wont_do',
] as const;

export const OPEN_ACTION_STATUSES: readonly ActionItemStatus[] = [
  'new',
  'in_review',
  'planned',
] as const;

export const CLOSED_ACTION_STATUSES: readonly ActionItemStatus[] = [
  'done',
  'verified',
  'wont_do',
] as const;

export const ACTION_STATUS_META: Record<
  ActionItemStatus,
  { label: string; shortLabel: string; tone: string }
> = {
  new: {
    label: 'New',
    shortLabel: 'New',
    tone: 'bg-[#FFF5D1] text-[#6B4E00] border-[#F3D37A]',
  },
  in_review: {
    label: 'In review',
    shortLabel: 'In review',
    tone: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]',
  },
  planned: {
    label: 'Planned',
    shortLabel: 'Planned',
    tone: 'bg-[#F3E8FF] text-[#6D28D9] border-[#DDD6FE]',
  },
  done: {
    label: 'Done',
    shortLabel: 'Done',
    tone: 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]',
  },
  verified: {
    label: 'Verified',
    shortLabel: 'Verified',
    tone: 'bg-[#0A0A0A] text-[#FFC20E] border-[#0A0A0A]',
  },
  wont_do: {
    label: "Won't do",
    shortLabel: "Won't do",
    tone: 'bg-[#F5F5F0] text-[#525252] border-[#D8D8D2]',
  },
};

export const ACTION_CATEGORIES: readonly {
  id: ActionItemCategory;
  label: string;
  shortLabel: string;
  defaultUnit?: UnitSlug;
}[] = [
  { id: 'equipment_fault', label: 'Equipment fault', shortLabel: 'Equipment', defaultUnit: 'console' },
  { id: 'audio_sound', label: 'Audio & mix', shortLabel: 'Audio', defaultUnit: 'console' },
  { id: 'power_electrical', label: 'Power & electrical', shortLabel: 'Power', defaultUnit: 'maintenance-electrical' },
  { id: 'setup_cabling', label: 'Setup & cabling', shortLabel: 'Cabling', defaultUnit: 'maintenance-electrical' },
  { id: 'broadcast_stream', label: 'Recording & stream', shortLabel: 'Recording', defaultUnit: 'audio-editing' },
  { id: 'roster_people', label: 'Roster & people', shortLabel: 'Roster' },
  { id: 'sop_process', label: 'SOP & process', shortLabel: 'Process', defaultUnit: 'quality-control' },
  { id: 'safety_other', label: 'Venue & other', shortLabel: 'Other' },
] as const;

export const ACTION_CATEGORY_LABELS: Record<ActionItemCategory, string> = {
  equipment_fault: 'Equipment fault',
  audio_sound: 'Audio & mix',
  power_electrical: 'Power & electrical',
  setup_cabling: 'Setup & cabling',
  broadcast_stream: 'Recording & stream',
  roster_people: 'Roster & people',
  sop_process: 'SOP & process',
  safety_other: 'Venue & other',
};

export const ACTION_SEVERITY_META: Record<
  ActionItemSeverity,
  { label: string; tone: string; weight: number }
> = {
  low: {
    label: 'Low',
    tone: 'bg-[#F5F5F0] text-[#525252] border-[#E0E0D8]',
    weight: 1,
  },
  medium: {
    label: 'Medium',
    tone: 'bg-[#FFF5D1] text-[#7A5900] border-[#F3D37A]',
    weight: 2,
  },
  high: {
    label: 'High',
    tone: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
    weight: 3,
  },
};

export const EQUIPMENT_TAG_SUGGESTIONS: readonly string[] = [
  'Graphic Equalizer (FOH)',
  'FOH Main Console',
  'Stage Box AES50',
  'Wireless Mic #1 (Pulpit)',
  'Wireless Mic #2 (Backup)',
  'Wireless Mic #3 (Worship)',
  'Main PA Amp Rack',
  'Stage Monitor Wedges',
  'Subwoofer Array',
  'Generator Changeover Panel',
  'Stage Power Distribution Box',
  'Multitrack Recorder',
  'Media Edit Workstation',
  'Livestream Audio Encoder',
  'Control Booth Loudness Meter',
  'Main Auditorium Rack Bay A',
  'Equipment Vault Cage',
];

const STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'for', 'to', 'of', 'in', 'on', 'at', 'by', 'is', 'are',
  'was', 'were', 'be', 'been', 'being', 'with', 'from', 'that', 'this', 'it', 'its', 'we',
  'our', 'my', 'your', 'they', 'their', 'has', 'have', 'had', 'do', 'does', 'did', 'not',
  'no', 'but', 'if', 'as', 'so', 'up', 'out', 'about', 'after', 'before', 'during', 'again',
  'still', 'very', 'just', 'some', 'any', 'can', 'could', 'should', 'would', 'will', 'needs',
  'need', 'please', 'check', 'look', 'issue', 'problem', 'service', 'sunday', 'tuesday',
]);

export function timestampToMs(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'object' && value !== null) {
    const maybe = value as { toMillis?: () => number; seconds?: number };
    if (typeof maybe.toMillis === 'function') return maybe.toMillis();
    if (typeof maybe.seconds === 'number') return maybe.seconds * 1000;
  }
  return 0;
}

export function timestampToIso(value: unknown): string {
  const ms = timestampToMs(value);
  return ms > 0 ? new Date(ms).toISOString() : '';
}

export function getIsoWeekKey(dateInput: Date | string = new Date()): string {
  const d =
    typeof dateInput === 'string'
      ? new Date(dateInput.length === 10 ? `${dateInput}T12:00:00Z` : dateInput)
      : new Date(dateInput.getTime());
  if (Number.isNaN(d.getTime())) return '2026-W50';
  const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function formatReviewWeekLabel(weekKey: string): string {
  const m = weekKey.match(/^(\d{4})-W(\d{2})$/);
  if (!m) return weekKey;
  return `Week ${Number(m[2])}, ${m[1]}`;
}

export function formatShortDate(isoOrYmd: string): string {
  if (!isoOrYmd) return '';
  const d = new Date(isoOrYmd.length === 10 ? `${isoOrYmd}T12:00:00Z` : isoOrYmd);
  if (Number.isNaN(d.getTime())) return isoOrYmd;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d.getUTCDate()} ${months[d.getUTCMonth()]}`;
}

export function formatRelativeAge(createdAt: unknown, now: Date = new Date()): string {
  const ms = timestampToMs(createdAt);
  if (!ms) return 'Today';
  const diffMs = Math.max(0, now.getTime() - ms);
  const diffHours = Math.floor(diffMs / (60 * 60 * 1000));
  if (diffHours < 1) return 'Just now';
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return '1d ago';
  if (diffDays < 14) return `${diffDays}d ago`;
  const weeks = Math.floor(diffDays / 7);
  return `${weeks}w ago`;
}

export function raiseSeverity(current: ActionItemSeverity): ActionItemSeverity {
  if (current === 'low') return 'medium';
  return 'high';
}

export function isActionItemOpen(status: ActionItemStatus): boolean {
  return status === 'new' || status === 'in_review' || status === 'planned';
}

/**
 * Resolves the most recent service or rehearsal relative to `now` so Quick Submit
 * auto-fills the event in under 2 seconds.
 */
export function resolveMostRecentServiceEvent(
  services: readonly ServiceSchedule[] = DEFAULT_SERVICES,
  now: Date = new Date(),
): {
  eventLabel: string;
  eventDate: string;
  eventType: 'service' | 'rehearsal';
  options: { label: string; date: string; eventType: 'service' | 'rehearsal' }[];
} {
  const list = services.length > 0 ? services : DEFAULT_SERVICES;
  const candidates: {
    label: string;
    date: string;
    eventType: 'service' | 'rehearsal';
    diffMs: number;
  }[] = [];

  for (let daysBack = 0; daysBack <= 14; daysBack += 1) {
    const d = new Date(now.getTime() - daysBack * 24 * 60 * 60 * 1000);
    const dow = d.getDay();
    const ymd = d.toISOString().slice(0, 10);
    for (const svc of list) {
      if (svc.dayOfWeek === dow) {
        const eventType: 'service' | 'rehearsal' = /rehearsal|practice|setup/i.test(svc.name)
          ? 'rehearsal'
          : 'service';
        candidates.push({
          label: `${svc.name} (${formatShortDate(ymd)})`,
          date: ymd,
          eventType,
          diffMs: daysBack * 86400000,
        });
      }
      if (svc.setupDayOfWeek === dow && svc.setupDayOfWeek !== svc.dayOfWeek) {
        candidates.push({
          label: `${svc.name} Setup (${formatShortDate(ymd)})`,
          date: ymd,
          eventType: 'rehearsal',
          diffMs: daysBack * 86400000 + 1000,
        });
      }
    }
  }

  candidates.sort((a, b) => a.diffMs - b.diffMs);
  const deduped: { label: string; date: string; eventType: 'service' | 'rehearsal' }[] = [];
  const seen = new Set<string>();
  for (const c of candidates) {
    const key = `${c.label}|${c.date}`;
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push({ label: c.label, date: c.date, eventType: c.eventType });
    }
    if (deduped.length >= 6) break;
  }

  const todayIso = now.toISOString().slice(0, 10);
  if (deduped.length === 0) {
    const fallback = {
      label: `Sunday Service (${formatShortDate(todayIso)})`,
      date: todayIso,
      eventType: 'service' as const,
    };
    return {
      eventLabel: fallback.label,
      eventDate: fallback.date,
      eventType: fallback.eventType,
      options: [fallback],
    };
  }

  return {
    eventLabel: deduped[0].label,
    eventDate: deduped[0].date,
    eventType: deduped[0].eventType,
    options: deduped,
  };
}

// ---------------------------------------------------------------------------
// Permissions & Anonymity Hardening
// ---------------------------------------------------------------------------

/**
 * Checks whether `actor` is allowed to view `item`.
 * - Admin & HOD: all items across all units.
 * - Unit Head: all items in their own unit (plus any item they authored or own).
 * - Member: items they authored (including own anonymous items via `myAuthoredItemIds`),
 *   items they own, OR items in their own unit marked `isPublicToUnit`.
 */
export function canViewActionItem(
  actor: { role: UserRole; uid: string; unitId: AssignableUnitId },
  item: ActionItem,
  myAuthoredItemIds: readonly string[] = [],
): boolean {
  if (isAdminOrHodRole(actor.role)) return true;
  if (item.ownerUid && item.ownerUid === actor.uid) return true;
  if (!item.isAnonymous && item.reporterUserId === actor.uid) return true;
  if (myAuthoredItemIds.includes(item.id)) return true;
  if (actor.role === 'unit_head') {
    return Boolean(actor.unitId) && actor.unitId === item.unitId;
  }
  return Boolean(actor.unitId) && actor.unitId === item.unitId && item.isPublicToUnit;
}

/**
 * Checks whether `actor` can manage (change status, assign owner, due date, weekly review) `item`.
 * - Admin & HOD: all units.
 * - Unit Head: own unit only.
 * - Member: never (except verifying their own Done item via dedicated verify flow).
 */
export function canManageActionItem(
  actor: { role: UserRole; unitId: AssignableUnitId },
  item: Pick<ActionItem, 'unitId'>,
): boolean {
  if (isAdminOrHodRole(actor.role)) return true;
  if (actor.role === 'unit_head') {
    return Boolean(actor.unitId) && actor.unitId === item.unitId;
  }
  return false;
}

export function canVerifyActionItem(
  actorUid: string,
  item: ActionItem,
  myAuthoredItemIds: readonly string[] = [],
): boolean {
  if (item.status !== 'done') return false;
  if (!item.isAnonymous && item.reporterUserId === actorUid) return true;
  return myAuthoredItemIds.includes(item.id);
}

/**
 * Guarantees anonymous authors are NEVER exposed to anyone except Admin.
 * Even if an Admin views an anonymous item, the private author map is only resolved
 * when `viewerRole === 'admin'` and `authorMap` is provided.
 */
export function sanitizeActionItemForViewer(
  item: ActionItem,
  viewerRole: UserRole,
  authorMap?: Record<string, ActionItemAuthorRecord>,
): ActionItem {
  if (!item.isAnonymous) return item;
  if (viewerRole === 'admin' && authorMap?.[item.id]) {
    const rec = authorMap[item.id];
    return {
      ...item,
      reporterUserId: rec.reporterUserId,
      reporterDisplayName: `${rec.reporterDisplayName} (Anonymous to team)`,
    };
  }
  return {
    ...item,
    reporterUserId: '',
    reporterDisplayName: 'Anonymous',
    history: (item.history || []).map((entry) =>
      entry.field === 'created' || entry.field === 'verified' || entry.field === 'reopened'
        ? { ...entry, actorUid: '', actorName: 'Anonymous' }
        : entry,
    ),
  };
}

// ---------------------------------------------------------------------------
// Similarity Detection (8-week window) & Recurring Issue Threading
// ---------------------------------------------------------------------------

export function tokenizeForSimilarity(text: string): string[] {
  const raw = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w));

  const stemmed = raw.map((w) => {
    if (w.endsWith('ing') && w.length > 5) return w.slice(0, -3);
    if (w.endsWith('ed') && w.length > 4) return w.slice(0, -2);
    if (w.endsWith('es') && w.length > 4) return w.slice(0, -2);
    if (w.endsWith('s') && w.length > 3) return w.slice(0, -1);
    return w;
  });

  return Array.from(new Set(stemmed));
}

function normalizeTag(tag: string): string {
  return tag.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Checks the last 8 weeks (56 days) of items for similar issues using
 * equipment tag, category, and keyword overlap.
 */
export function findSimilarActionItems(
  draft: {
    text: string;
    category?: ActionItemCategory;
    equipmentTag?: string;
    unitId?: UnitSlug;
  },
  existingItems: readonly ActionItem[],
  now: Date = new Date(),
  windowDays: number = 56,
): SimilarActionMatch[] {
  const draftTokens = tokenizeForSimilarity(`${draft.text} ${draft.equipmentTag ?? ''}`);
  const draftEqNorm = normalizeTag(draft.equipmentTag ?? '');
  if (draftTokens.length === 0 && !draftEqNorm) return [];

  const cutoffMs = now.getTime() - windowDays * 24 * 60 * 60 * 1000;

  // Precompute thread counts for context
  const threadCounts = new Map<string, number>();
  for (const item of existingItems) {
    const key = item.linkedThreadId || item.id;
    threadCounts.set(key, (threadCounts.get(key) ?? 0) + 1);
  }

  const matches: SimilarActionMatch[] = [];

  for (const item of existingItems) {
    const createdMs = timestampToMs(item.createdAt) || timestampToMs(item.eventDate);
    if (createdMs > 0 && createdMs < cutoffMs) continue;

    let score = 0;
    const reasons: string[] = [];

    const itemEqNorm = normalizeTag(item.equipmentTag ?? '');
    const exactEquipmentMatch = Boolean(draftEqNorm && itemEqNorm && draftEqNorm === itemEqNorm);
    const partialEquipmentMatch =
      !exactEquipmentMatch &&
      Boolean(
        draftEqNorm &&
          itemEqNorm &&
          (draftEqNorm.includes(itemEqNorm) || itemEqNorm.includes(draftEqNorm)),
      );

    if (exactEquipmentMatch) {
      score += 45;
      reasons.push(`Same equipment (${item.equipmentTag})`);
    } else if (partialEquipmentMatch) {
      score += 28;
      reasons.push(`Related equipment (${item.equipmentTag})`);
    }

    if (draft.category && item.category === draft.category) {
      score += 18;
      reasons.push(`Same category (${ACTION_CATEGORY_LABELS[item.category]})`);
    }

    const itemTokens = tokenizeForSimilarity(`${item.text} ${item.equipmentTag ?? ''} ${(item.tags || []).join(' ')}`);
    if (draftTokens.length > 0 && itemTokens.length > 0) {
      const itemSet = new Set(itemTokens);
      const overlap = draftTokens.filter((t) => itemSet.has(t));
      const unionSize = new Set([...draftTokens, ...itemTokens]).size;
      const jaccard = unionSize > 0 ? overlap.length / unionSize : 0;
      const recall = overlap.length / Math.min(draftTokens.length, itemTokens.length);
      const keywordScore = Math.round(Math.max(jaccard * 70, recall * 55));
      if (overlap.length >= 1) {
        score += keywordScore;
        if (overlap.length >= 2 || keywordScore >= 25) {
          reasons.push(`Matching keywords: ${overlap.slice(0, 3).join(', ')}`);
        }
      }
    }

    if (draft.unitId && item.unitId === draft.unitId && score >= 28) {
      score += 6;
    }

    const clamped = Math.min(100, score);
    // Require meaningful overlap: either equipment + keyword/category, or strong keyword overlap
    const hasSubstance =
      exactEquipmentMatch ||
      (partialEquipmentMatch && clamped >= 40) ||
      clamped >= 42;

    if (hasSubstance) {
      const threadKey = item.linkedThreadId || item.id;
      matches.push({
        item,
        score: clamped,
        reasons,
        threadCount: threadCounts.get(threadKey) ?? 1,
      });
    }
  }

  return matches
    .sort((a, b) => b.score - a.score || timestampToMs(b.item.createdAt) - timestampToMs(a.item.createdAt))
    .slice(0, 5);
}

/**
 * Groups items into recurring threads (items sharing `linkedThreadId` with count >= 2,
 * OR single items reopened after Done).
 */
export function buildRecurringIssueThreads(
  items: readonly ActionItem[],
): RecurringIssueThread[] {
  const byThread = new Map<string, ActionItem[]>();
  for (const item of items) {
    const key = item.linkedThreadId || item.id;
    const list = byThread.get(key) ?? [];
    list.push(item);
    byThread.set(key, list);
  }

  const threads: RecurringIssueThread[] = [];
  for (const [threadId, group] of byThread.entries()) {
    const sorted = [...group].sort(
      (a, b) =>
        (timestampToMs(a.createdAt) || timestampToMs(a.eventDate)) -
        (timestampToMs(b.createdAt) || timestampToMs(b.eventDate)),
    );
    const totalRaises = sorted.length + sorted.reduce((acc, i) => acc + (i.reopenCount || 0), 0);
    const hasReopen = sorted.some((i) => (i.reopenCount || 0) > 0);
    if (sorted.length < 2 && !hasReopen) continue;

    const first = sorted[0];
    const latest = sorted[sorted.length - 1];
    const firstIso = timestampToIso(first.createdAt) || first.eventDate;
    const lastIso = timestampToIso(latest.createdAt) || latest.eventDate;

    const doneDates = sorted
      .map((i) => i.doneAtIso || i.verifiedAtIso)
      .filter(Boolean)
      .sort();
    const lastFixedIso = doneDates.length > 0 ? doneDates[doneDates.length - 1] : '';

    const returnedAfterDone =
      hasReopen ||
      (Boolean(lastFixedIso) &&
        sorted.some((i) => {
          const created = timestampToMs(i.createdAt) || timestampToMs(i.eventDate);
          const fixedMs = timestampToMs(lastFixedIso);
          return (created > fixedMs && isActionItemOpen(i.status)) || (i.reopenCount || 0) > 0;
        }));

    const unitIds = Array.from(new Set(sorted.map((i) => i.unitId)));
    const highestSeverity = sorted.reduce<ActionItemSeverity>((best, item) => {
      return ACTION_SEVERITY_META[item.severity].weight > ACTION_SEVERITY_META[best].weight
        ? item.severity
        : best;
    }, 'low');

    const title =
      latest.equipmentTag
        ? `${latest.equipmentTag} — ${latest.text.slice(0, 72)}`
        : latest.text.slice(0, 88);

    const timelineParts: string[] = [
      `Raised ${totalRaises} ${totalRaises === 1 ? 'time' : 'times'} since ${formatShortDate(firstIso)}`,
    ];
    if (lastFixedIso) {
      timelineParts.push(`last fixed ${formatShortDate(lastFixedIso)}`);
    }
    if (returnedAfterDone) {
      timelineParts.push('returned');
    } else if (isActionItemOpen(latest.status)) {
      timelineParts.push('still open');
    } else {
      timelineParts.push(ACTION_STATUS_META[latest.status].label.toLowerCase());
    }

    threads.push({
      threadId,
      title,
      category: latest.category,
      equipmentTag: latest.equipmentTag || first.equipmentTag || '',
      unitId: latest.unitId,
      unitIds,
      items: sorted,
      count: totalRaises,
      firstRaisedIso: firstIso,
      lastRaisedIso: lastIso,
      lastFixedIso,
      returnedAfterDone,
      latestStatus: latest.status,
      highestSeverity,
      timelineSummary: timelineParts.join(', '),
    });
  }

  return threads.sort(
    (a, b) =>
      Number(b.returnedAfterDone) - Number(a.returnedAfterDone) ||
      b.count - a.count ||
      timestampToMs(b.lastRaisedIso) - timestampToMs(a.lastRaisedIso),
  );
}

// ---------------------------------------------------------------------------
// KPI Metrics & Recurring Dashboard Analytics
// ---------------------------------------------------------------------------

export function computeActionPointMetrics(
  items: readonly ActionItem[],
  now: Date = new Date(),
): ActionPointsKpiSummary {
  const openItems = items.filter((i) => isActionItemOpen(i.status));
  const waitingVerification = items.filter((i) => i.status === 'done');
  const closedItems = items.filter(
    (i) => i.status === 'done' || i.status === 'verified',
  );

  let totalCloseDays = 0;
  let countedClose = 0;
  for (const item of closedItems) {
    const startMs = timestampToMs(item.createdAt) || timestampToMs(item.eventDate);
    const endMs =
      timestampToMs(item.verifiedAtIso) ||
      timestampToMs(item.doneAtIso) ||
      timestampToMs(item.updatedAt);
    if (startMs > 0 && endMs >= startMs) {
      totalCloseDays += (endMs - startMs) / (24 * 60 * 60 * 1000);
      countedClose += 1;
    }
  }
  const avgDaysToClose =
    countedClose > 0 ? Math.round((totalCloseDays / countedClose) * 10) / 10 : 0;

  const threads = buildRecurringIssueThreads(items);
  const recurringItemIds = new Set<string>();
  for (const thread of threads) {
    for (const item of thread.items) recurringItemIds.add(item.id);
  }
  const repeatRatePercent =
    items.length > 0 ? Math.round((recurringItemIds.size / items.length) * 100) : 0;

  const returnedAfterDoneItems = items.filter(
    (i) =>
      (i.reopenCount || 0) > 0 ||
      threads.some((t) => t.returnedAfterDone && t.items.some((ti) => ti.id === i.id)),
  );

  // Trending categories: last 28 days vs prior 28 days
  const fourWeeksAgo = now.getTime() - 28 * 86400000;
  const eightWeeksAgo = now.getTime() - 56 * 86400000;
  const recentByCat = new Map<ActionItemCategory, number>();
  const prevByCat = new Map<ActionItemCategory, number>();
  for (const item of items) {
    const ms = timestampToMs(item.createdAt) || timestampToMs(item.eventDate);
    if (ms >= fourWeeksAgo) {
      recentByCat.set(item.category, (recentByCat.get(item.category) ?? 0) + 1);
    } else if (ms >= eightWeeksAgo) {
      prevByCat.set(item.category, (prevByCat.get(item.category) ?? 0) + 1);
    }
  }
  const trendingCategories = ACTION_CATEGORIES.map((cat) => {
    const recentCount = recentByCat.get(cat.id) ?? 0;
    const previousCount = prevByCat.get(cat.id) ?? 0;
    return {
      category: cat.id,
      label: cat.label,
      recentCount,
      previousCount,
      delta: recentCount - previousCount,
    };
  })
    .filter((c) => c.recentCount > 0)
    .sort((a, b) => b.delta - a.delta || b.recentCount - a.recentCount)
    .slice(0, 5);

  // Equipment with most faults
  const eqMap = new Map<
    string,
    { equipmentTag: string; count: number; openCount: number; unitIds: Set<UnitSlug> }
  >();
  for (const item of items) {
    const tag = (item.equipmentTag || '').trim();
    if (!tag) continue;
    const key = tag.toLowerCase();
    const cur = eqMap.get(key) ?? {
      equipmentTag: tag,
      count: 0,
      openCount: 0,
      unitIds: new Set<UnitSlug>(),
    };
    cur.count += 1;
    if (isActionItemOpen(item.status)) cur.openCount += 1;
    cur.unitIds.add(item.unitId);
    eqMap.set(key, cur);
  }
  const topFaultyEquipment = Array.from(eqMap.values())
    .map((e) => ({
      equipmentTag: e.equipmentTag,
      count: e.count,
      openCount: e.openCount,
      unitIds: Array.from(e.unitIds),
    }))
    .sort((a, b) => b.count - a.count || b.openCount - a.openCount)
    .slice(0, 6);

  return {
    totalItems: items.length,
    openCount: openItems.length,
    waitingVerificationCount: waitingVerification.length,
    closedCount: closedItems.length,
    avgDaysToClose,
    repeatRatePercent,
    returnedAfterDoneCount: threads.filter((t) => t.returnedAfterDone).length,
    topRepeatThreads: threads.slice(0, 6),
    returnedAfterDoneItems,
    trendingCategories,
    topFaultyEquipment,
  };
}

// ---------------------------------------------------------------------------
// Weekly Review Agenda Builder
// ---------------------------------------------------------------------------

export type WeeklyReviewBucketId =
  | 'recurring'
  | 'carry_over'
  | 'new_items'
  | 'waiting_verification';

export interface WeeklyReviewAgenda {
  reviewWeek: string;
  reviewWeekLabel: string;
  buckets: {
    id: WeeklyReviewBucketId;
    title: string;
    subtitle: string;
    items: ActionItem[];
  }[];
  byCategory: {
    category: ActionItemCategory;
    label: string;
    items: ActionItem[];
  }[];
  swipeDeck: ActionItem[];
  totalCount: number;
}

export function buildWeeklyReviewAgenda(
  items: readonly ActionItem[],
  currentWeekKey: string = getIsoWeekKey(),
): WeeklyReviewAgenda {
  const threads = buildRecurringIssueThreads(items);
  const recurringIds = new Set<string>();
  for (const thread of threads) {
    for (const ti of thread.items) recurringIds.add(ti.id);
  }

  const actionable = items.filter(
    (i) => i.status !== 'verified' && i.status !== 'wont_do',
  );

  const recurring: ActionItem[] = [];
  const carryOver: ActionItem[] = [];
  const newItems: ActionItem[] = [];
  const waitingVerification: ActionItem[] = [];

  for (const item of actionable) {
    if (item.status === 'done') {
      waitingVerification.push(item);
    } else if (recurringIds.has(item.id) || (item.reopenCount || 0) > 0) {
      recurring.push(item);
    } else if (item.reviewWeek && item.reviewWeek < currentWeekKey) {
      carryOver.push(item);
    } else {
      newItems.push(item);
    }
  }

  const sortByPriority = (a: ActionItem, b: ActionItem) =>
    ACTION_SEVERITY_META[b.severity].weight - ACTION_SEVERITY_META[a.severity].weight ||
    (b.meTooUserIds?.length ?? 0) - (a.meTooUserIds?.length ?? 0) ||
    timestampToMs(b.createdAt) - timestampToMs(a.createdAt);

  recurring.sort(sortByPriority);
  carryOver.sort(sortByPriority);
  newItems.sort(sortByPriority);
  waitingVerification.sort(sortByPriority);

  const swipeDeck = [...recurring, ...carryOver, ...newItems, ...waitingVerification];

  const byCatMap = new Map<ActionItemCategory, ActionItem[]>();
  for (const item of swipeDeck) {
    const arr = byCatMap.get(item.category) ?? [];
    arr.push(item);
    byCatMap.set(item.category, arr);
  }
  const byCategory = ACTION_CATEGORIES.map((cat) => ({
    category: cat.id,
    label: cat.label,
    items: byCatMap.get(cat.id) ?? [],
  })).filter((g) => g.items.length > 0);

  return {
    reviewWeek: currentWeekKey,
    reviewWeekLabel: formatReviewWeekLabel(currentWeekKey),
    buckets: [
      {
        id: 'recurring',
        title: 'Recurring issues',
        subtitle: 'Came up more than once or returned after being fixed',
        items: recurring,
      },
      {
        id: 'carry_over',
        title: 'Carry-overs',
        subtitle: 'Still open from earlier weeks',
        items: carryOver,
      },
      {
        id: 'new_items',
        title: 'New this week',
        subtitle: 'Fresh items raised since the last review',
        items: newItems,
      },
      {
        id: 'waiting_verification',
        title: 'Waiting for verification',
        subtitle: 'Marked Done — waiting for reporter confirmation',
        items: waitingVerification,
      },
    ],
    byCategory,
    swipeDeck,
    totalCount: swipeDeck.length,
  };
}

// ---------------------------------------------------------------------------
// Deterministic Meeting Notes -> Action Points Extractor
// ---------------------------------------------------------------------------

function inferCategoryFromText(text: string): ActionItemCategory {
  const lower = text.toLowerCase();
  if (/(generator|power|voltage|socket|breaker|phase|electrical|battery|ground|earth)/i.test(lower)) {
    return 'power_electrical';
  }
  if (/(cable|xlr|snake|stage box|patch|setup|stand|rigging|pack)/i.test(lower)) {
    return 'setup_cabling';
  }
  if (/(stream|livestream|record|multitrack|edit|sermon|podcast|lufs|encoder|obs)/i.test(lower)) {
    return 'broadcast_stream';
  }
  if (/(equalizer|eq|console|mixer|mic|feedback|hum|hiss|gain|monitor|fader|speaker|amp|subwoofer)/i.test(lower)) {
    return /(broken|fault|replace|repair|loose|dead|crackl|intermittent)/i.test(lower)
      ? 'equipment_fault'
      : 'audio_sound';
  }
  if (/(roster|schedule|shift|late|attendance|member|train|assign)/i.test(lower)) {
    return 'roster_people';
  }
  if (/(sop|checklist|protocol|rule|procedure|audit|qc|quality)/i.test(lower)) {
    return 'sop_process';
  }
  return 'equipment_fault';
}

function inferUnitFromText(
  text: string,
  category: ActionItemCategory,
  defaultUnitId: UnitSlug,
  units: readonly MinistryUnit[],
): UnitSlug {
  const lower = text.toLowerCase();
  for (const unit of units) {
    if (lower.includes(unit.name.toLowerCase()) || lower.includes(unit.slug)) {
      return unit.slug;
    }
  }
  if (/(console|foh|mixer|equalizer|monitor|pulpit mic)/i.test(lower)) return 'console';
  if (/(maintenance|electrical|power|generator|cabling|amp rack|battery)/i.test(lower)) {
    return 'maintenance-electrical';
  }
  if (/(audio edit|editing|sermon|multitrack|mastering|podcast)/i.test(lower)) {
    return 'audio-editing';
  }
  if (/(quality control|\bqc\b|loudness|lufs|soundcheck audit|livestream)/i.test(lower)) {
    return 'quality-control';
  }
  const catMeta = ACTION_CATEGORIES.find((c) => c.id === category);
  return catMeta?.defaultUnit ?? defaultUnitId;
}

function inferEquipmentTagFromText(text: string): string {
  const lower = text.toLowerCase();
  for (const suggestion of EQUIPMENT_TAG_SUGGESTIONS) {
    const base = suggestion.toLowerCase().replace(/\s*\([^)]*\)/g, '').trim();
    if (lower.includes(base)) return suggestion;
  }
  if (/\b(eq|equalizer)\b/i.test(lower)) return 'Graphic Equalizer (FOH)';
  if (/\b(console|desk|mixer)\b/i.test(lower)) return 'FOH Main Console';
  if (/\b(stage\s*box|aes50)\b/i.test(lower)) return 'Stage Box AES50';
  if (/\b(generator|changeover)\b/i.test(lower)) return 'Generator Changeover Panel';
  if (/\b(wireless\s*mic|pulpit\s*mic|handheld)\b/i.test(lower)) return 'Wireless Mic #1 (Pulpit)';
  if (/\b(livestream|encoder)\b/i.test(lower)) return 'Livestream Audio Encoder';
  return '';
}

function extractDueDateFromLine(line: string, now: Date): string {
  // ISO YYYY-MM-DD
  const isoMatch = line.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (isoMatch) return isoMatch[1];

  // "by Friday", "by Sunday", "by next Tuesday", "by 18 Dec" / "Dec 18"
  const monthNames: Record<string, number> = {
    jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3,
    may: 4, jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7,
    sep: 8, sept: 8, september: 8, oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11,
  };
  const dayMonth = line.match(/\b(?:by|before|due)?\s*(\d{1,2})(?:st|nd|rd|th)?\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/i);
  if (dayMonth) {
    const day = Number(dayMonth[1]);
    const monthIdx = monthNames[dayMonth[2].toLowerCase()];
    if (monthIdx !== undefined && day >= 1 && day <= 31) {
      const candidate = new Date(Date.UTC(now.getUTCFullYear(), monthIdx, day));
      return candidate.toISOString().slice(0, 10);
    }
  }
  const monthDay = line.match(/\b(?:by|before|due)?\s*(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?\b/i);
  if (monthDay) {
    const monthIdx = monthNames[monthDay[1].toLowerCase()];
    const day = Number(monthDay[2]);
    if (monthIdx !== undefined && day >= 1 && day <= 31) {
      const candidate = new Date(Date.UTC(now.getUTCFullYear(), monthIdx, day));
      return candidate.toISOString().slice(0, 10);
    }
  }

  const weekdayMap: Record<string, number> = {
    sunday: 0, sun: 0, monday: 1, mon: 1, tuesday: 2, tue: 2, tues: 2,
    wednesday: 3, wed: 3, thursday: 4, thu: 4, thurs: 4, friday: 5, fri: 5, saturday: 6, sat: 6,
  };
  const wdMatch = line.match(/\b(?:by|before|on|next)\s+(sunday|sun|monday|mon|tuesday|tues?|wednesday|wed|thursday|thurs?|friday|fri|saturday|sat)\b/i);
  if (wdMatch) {
    const targetDow = weekdayMap[wdMatch[1].toLowerCase()];
    if (targetDow !== undefined) {
      const currentDow = now.getUTCDay();
      let delta = (targetDow - currentDow + 7) % 7;
      if (delta === 0) delta = 7;
      const d = new Date(now.getTime() + delta * 86400000);
      return d.toISOString().slice(0, 10);
    }
  }

  // Default to 7 days from now
  const fallback = new Date(now.getTime() + 7 * 86400000);
  return fallback.toISOString().slice(0, 10);
}

function extractOwnerCandidateFromLine(
  line: string,
  directory: readonly UserProfile[],
): string {
  // Pattern 1: "Owner: Name", "Assigned to Name", "@Name", "(Name)"
  const explicit =
    line.match(/(?:owner|assigned to|action|lead)\s*[:\-]\s*([A-Za-z][A-Za-z .'-]{1,40}?)(?:\s*(?:by|before|due|[-–—|;,]|$))/i) ||
    line.match(/@([A-Za-z][A-Za-z.'-]{1,30}(?:\s+[A-Za-z.'-]{1,25})?)/) ||
    line.match(/\(([A-Za-z][A-Za-z .'-]{2,32}?)(?:\s*(?:by|due|,|-).*)?\)\s*$/);
  if (explicit?.[1]) return explicit[1].trim();

  // Pattern 2: "Tobi to replace...", "Brother Tobi will check..."
  const subjectLead = line.match(/^(?:[-*•\d.)]+\s*)?(?:(?:bro(?:ther)?|sis(?:ter)?|pastor|pst)\.?\s+)?([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s+(?:to|will|should|needs to)\s+/);
  if (subjectLead?.[1]) return subjectLead[1].trim();

  // Pattern 3: Match any known directory member's full or first name in the line
  const lower = line.toLowerCase();
  for (const member of directory) {
    if (member.isActive === false) continue;
    const full = member.displayName.trim().toLowerCase();
    const first = full.split(/\s+/)[0];
    if (full && lower.includes(full)) return member.displayName;
    if (first && first.length >= 4 && new RegExp(`\\b${first}\\b`, 'i').test(lower)) {
      return member.displayName;
    }
  }
  return '';
}

export function parseMeetingNotesToActions(params: {
  text: string;
  directory: readonly UserProfile[];
  memberDetailsByUid?: Record<string, MemberDetails>;
  units?: readonly MinistryUnit[];
  defaultUnitId: UnitSlug;
  now?: Date;
}): {
  sourceMeetingDate: string;
  items: MeetingNoteExtractedItem[];
} {
  const now = params.now ?? new Date();
  const units = params.units ?? DEFAULT_UNITS;
  const rawLines = params.text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let sourceMeetingDate = now.toISOString().slice(0, 10);
  const extracted: MeetingNoteExtractedItem[] = [];

  for (let i = 0; i < rawLines.length; i += 1) {
    const line = rawLines[i];
    // Detect meeting date in header lines
    if (i < 3 && /(meeting|notes|minutes|review|sync|date)/i.test(line)) {
      const iso = line.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
      if (iso) {
        sourceMeetingDate = iso[1];
        continue;
      }
      const parsedHeaderDate = extractDueDateFromLine(line, now);
      if (/(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(line)) {
        sourceMeetingDate = parsedHeaderDate;
        continue;
      }
      if (/^(meeting|minutes|notes|agenda|attendees)/i.test(line)) continue;
    }

    // Ignore pure section headers
    if (/^(attendees|present|agenda|action\s*(items|points)?|summary|notes)\s*:?$/i.test(line)) {
      continue;
    }

    const isBulletOrAction =
      /^[-*•□☐\[\]]/.test(line) ||
      /^\d+[.)]\s+/.test(line) ||
      /\b(action|todo|to-do|fix|replace|check|order|update|clean|test|label|prepare|follow up|follow-up|inspect|repair|recalibrate|schedule|verify|bring)\b/i.test(
        line,
      );

    if (!isBulletOrAction && rawLines.length > 2) continue;

    const cleanedText = line
      .replace(/^[-*•□☐]+\s*/, '')
      .replace(/^\[[\sxX]?\]\s*/, '')
      .replace(/^\d+[.)]\s*/, '')
      .replace(/^action\s*(?:item|point)?\s*[:\-]\s*/i, '')
      .trim();

    if (cleanedText.length < 6) continue;

    const category = inferCategoryFromText(cleanedText);
    const unitId = inferUnitFromText(cleanedText, category, params.defaultUnitId, units);
    const equipmentTag = inferEquipmentTagFromText(cleanedText);
    const rawOwnerName = extractOwnerCandidateFromLine(cleanedText, params.directory);
    const match = rawOwnerName
      ? matchMemberAccount(rawOwnerName, params.directory, unitId, params.memberDetailsByUid)
      : { uid: '', displayName: '', photoURL: '', confidence: 'unmatched' as const, scorePercent: 0 };
    const dueDate = extractDueDateFromLine(cleanedText, now);
    const severity: ActionItemSeverity = /(urgent|critical|asap|immediately|broken|safety|power failure|no sound)/i.test(
      cleanedText,
    )
      ? 'high'
      : /(soon|before sunday|check|replace|fix|repair)/i.test(cleanedText)
        ? 'medium'
        : 'low';

    extracted.push({
      tempId: `meeting-act-${i + 1}-${cleanedText.slice(0, 12).replace(/[^a-z0-9]/gi, '')}`,
      text: cleanedText.slice(0, 280),
      suggestedFix: '',
      category,
      equipmentTag,
      unitId,
      rawOwnerName,
      ownerUid: match.uid,
      ownerName: match.displayName || rawOwnerName,
      ownerMatchConfidence: match.confidence,
      dueDate,
      severity,
      selected: true,
    });
  }

  return {
    sourceMeetingDate,
    items: extracted.slice(0, 25),
  };
}

// ---------------------------------------------------------------------------
// Post-Service Report -> Action Item Converter
// ---------------------------------------------------------------------------

export function mapReportIssueTypeToActionCategory(
  type: PostServiceIssue['type'],
): ActionItemCategory {
  switch (type) {
    case 'audio':
      return 'audio_sound';
    case 'power_electrical':
      return 'power_electrical';
    case 'broadcast_stream':
      return 'broadcast_stream';
    case 'equipment_fault':
      return 'equipment_fault';
    case 'stage_cabling':
      return 'setup_cabling';
    case 'staffing_readiness':
      return 'roster_people';
    default:
      return 'safety_other';
  }
}

export function buildActionItemsFromPostServiceReport(
  report: PostServiceReport,
  existingActionItems: readonly ActionItem[],
  now: Date = new Date(),
): ActionItem[] {
  const created: ActionItem[] = [];
  const unresolved = (report.issues || []).filter((iss) => !iss.resolved && iss.notes.trim().length > 0);
  const nowIso = now.toISOString();
  const reviewWeek = getIsoWeekKey(report.eventDate || now);

  for (const issue of unresolved) {
    const deterministicId = `act-rep-${report.id}-${issue.id}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 110);
    if (existingActionItems.some((a) => a.id === deterministicId)) continue;

    const category = mapReportIssueTypeToActionCategory(issue.type);
    const equipmentTag = inferEquipmentTagFromText(`${issue.notes} ${report.equipmentFaults || ''}`);
    const severity: ActionItemSeverity =
      issue.severity === 'critical' || issue.severity === 'high'
        ? 'high'
        : issue.severity === 'medium'
          ? 'medium'
          : 'low';

    const similar = findSimilarActionItems(
      { text: issue.notes, category, equipmentTag, unitId: report.unitId },
      [...existingActionItems, ...created],
      now,
    );
    const topMatch = similar[0];
    const linkedThreadId =
      topMatch && topMatch.score >= 55
        ? topMatch.item.linkedThreadId || topMatch.item.id
        : deterministicId;
    const linkedItemIds = topMatch && topMatch.score >= 55 ? [topMatch.item.id] : [];

    const historyEntry: ActionItemHistoryEntry = {
      id: `hist-${deterministicId}-0`,
      atIso: nowIso,
      actorUid: report.reporterUserId,
      actorName: report.reporterName || 'Unit Lead',
      field: 'created',
      fromValue: '',
      toValue: 'new',
      note: `Auto-created from ${report.serviceName} post-service report`,
    };

    created.push({
      id: deterministicId,
      text: issue.notes.trim().slice(0, 320),
      suggestedFix: report.followUpActions?.trim().slice(0, 220) || '',
      category,
      tags: ['post-service-report'],
      equipmentTag,
      eventLabel: `${report.serviceName} (${formatShortDate(report.eventDate)})`,
      eventDate: report.eventDate,
      eventType: report.eventType,
      unitId: report.unitId,
      severity,
      status: 'new',
      ownerUid: '',
      ownerName: '',
      dueDate: '',
      reviewWeek,
      resolutionNote: '',
      wontDoReason: '',
      isAnonymous: false,
      isPublicToUnit: true,
      reporterUserId: report.reporterUserId,
      reporterDisplayName: report.reporterName || 'Unit Lead',
      meTooUserIds: [],
      linkedThreadId,
      linkedItemIds,
      reopenCount: 0,
      photoDataUrl: issue.photoDataUrl || '',
      voiceNoteTranscript: '',
      voiceNoteDurationSec: 0,
      sourceType: 'post_service_report',
      sourceReportId: report.id,
      sourceMeetingDate: '',
      doneAtIso: '',
      verifiedAtIso: '',
      history: [historyEntry],
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  }

  return created;
}

export function getActionItemUnitLabel(
  unitId: UnitSlug,
  units: readonly MinistryUnit[] = DEFAULT_UNITS,
): string {
  return isValidUnitSlug(unitId) ? getUnitName(unitId, units) : 'Technical Team';
}
