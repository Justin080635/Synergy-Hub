import {
  DEFAULT_UNITS,
  canAccessUnitRostersAndKpis,
  canViewKpi,
  getUnitName,
  isLeadershipRole,
} from './permissions.ts';
import {
  DAY_NAMES,
  formatTime12Hour,
  getLagosWallClock,
  getNextUpcomingService,
} from './schedule.ts';
import {
  ACTION_CATEGORY_LABELS,
  ACTION_STATUS_META,
  buildRecurringIssueThreads,
  canViewActionItem,
  formatRelativeAge,
  isActionItemOpen,
  sanitizeActionItemForViewer,
} from './actionPoints.ts';
import type {
  ActionItem,
  KpiRecord,
  MinistryUnit,
  PackingTemplate,
  RosterEntry,
  RuleRecord,
  ServiceSchedule,
  SopRecord,
  SyncContextItem,
  SyncQuotaStatus,
  SyncSourceRef,
  SyncStructuredReply,
  TaskItem,
  UserProfile,
  UserRole,
} from '../types/synergy.ts';

// Exact system prompt specified for Sync (core grounding + structured JSON card additions)
export const SYNC_SYSTEM_PROMPT =
  "You are Sync, the friendly assistant for the Technical Team of Disciples Christian Network. Answer using only the context provided. If the answer is not in the context, say: 'I don't have that information yet. Please check with your unit head.' Never guess times, names, venues or KPIs. Keep answers short, warm and clear, in plain words. Use short lists for steps or packing items. Never reveal information outside the user's permissions. Reply only in the required JSON schema. Prefer steps, packing, schedule and duty blocks over plain text. Follow SOP order exactly, add timing from the roster and service schedule, never skip safety steps, and never add steps that are not in the SOP. Keep each step under 20 words.";

export const SYNC_FALLBACK_MESSAGE =
  "I don't have that information yet. Please check with your unit head.";

export const SYNC_ERROR_MESSAGE =
  'Sync is resting for a moment. Try again shortly.';

export const DEFAULT_SYNC_DAILY_LIMIT = 30;
export const MIN_SYNC_DAILY_LIMIT = 5;
export const MAX_SYNC_DAILY_LIMIT = 200;

export const MAX_SYNC_CONTEXT_CHARS = 5200;
export const MAX_SYNC_CONTEXT_ITEMS = 10;
export const MAX_SYNC_HISTORY_TURNS = 6;
export const MAX_SYNC_QUESTION_CHARS = 500;
export const DEFAULT_SYNC_CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes

export const MEMBER_QUICK_ACTIONS: readonly string[] = [
  'What am I doing this week?',
  'What should I pack?',
  'Who is packing what?',
  'When and where is setup?',
  'Show my SOP',
  "What are my unit's KPIs?",
] as const;

export const LEADER_EXTRA_QUICK_ACTIONS: readonly string[] = [
  'Which duties are unassigned?',
] as const;

export function getSyncQuickActions(role: UserRole): string[] {
  if (isLeadershipRole(role)) {
    return [...MEMBER_QUICK_ACTIONS, ...LEADER_EXTRA_QUICK_ACTIONS];
  }
  return [...MEMBER_QUICK_ACTIONS];
}

export function clampDailyLimit(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_SYNC_DAILY_LIMIT;
  return Math.max(MIN_SYNC_DAILY_LIMIT, Math.min(MAX_SYNC_DAILY_LIMIT, Math.round(value)));
}

export function normalizeSyncQuestion(question: string): string {
  return question
    .toLowerCase()
    .replace(/[^a-z0-9\s'-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const STOP_WORDS = new Set([
  'the',
  'is',
  'are',
  'am',
  'what',
  'when',
  'where',
  'who',
  'which',
  'how',
  'can',
  'could',
  'would',
  'should',
  'do',
  'does',
  'did',
  'to',
  'for',
  'of',
  'in',
  'on',
  'at',
  'by',
  'a',
  'an',
  'and',
  'or',
  'me',
  'my',
  'our',
  'we',
  'i',
  'this',
  'that',
  'it',
  'about',
  'tell',
  'show',
  'give',
  'please',
  'sync',
]);

export function tokenizeForRetrieval(text: string): string[] {
  return normalizeSyncQuestion(text)
    .split(' ')
    .map((w) => w.replace(/^'+|'+$/g, ''))
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

export function hashStringFnv1a(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function getLagosDateKey(now: Date = new Date()): string {
  const parts = getLagosWallClock(now);
  return `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
}

function addDaysToIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const utc = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  return `${utc.getUTCFullYear()}-${String(utc.getUTCMonth() + 1).padStart(2, '0')}-${String(utc.getUTCDate()).padStart(2, '0')}`;
}

export interface BuildSyncContextInput {
  profile: UserProfile;
  units: readonly MinistryUnit[];
  services: readonly ServiceSchedule[];
  rosterEntries: readonly RosterEntry[];
  sops: readonly SopRecord[];
  rules: readonly RuleRecord[];
  tasks: readonly TaskItem[];
  unitKpis: readonly KpiRecord[];
  hodKpis: readonly KpiRecord[];
  actionItems?: readonly ActionItem[];
  myAuthoredActionItemIds?: readonly string[];
  packingTemplates?: readonly PackingTemplate[];
  question: string;
  now?: Date;
}

export interface BuildSyncContextResult {
  contextItems: SyncContextItem[];
  sourceLookup: Record<string, SyncSourceRef>;
  contextText: string;
  contextHash: string;
  totalChars: number;
}

function scoreTextMatch(tokens: readonly string[], haystack: string): number {
  if (tokens.length === 0) return 0;
  const lower = haystack.toLowerCase();
  let score = 0;
  for (const token of tokens) {
    if (lower.includes(token)) {
      score += token.length >= 5 ? 3 : 2;
    }
  }
  return score;
}

function snippetAroundTokens(
  text: string,
  tokens: readonly string[],
  maxChars: number,
): string {
  const clean = text.trim();
  if (clean.length <= maxChars) return clean;
  const lower = clean.toLowerCase();
  let bestIdx = 0;
  for (const token of tokens) {
    const idx = lower.indexOf(token);
    if (idx >= 0) {
      bestIdx = Math.max(0, idx - 140);
      break;
    }
  }
  const slice = clean.slice(bestIdx, bestIdx + maxChars).trim();
  return bestIdx > 0 ? `...${slice}` : `${slice}...`;
}

/**
 * Selectively retrieves ONLY the relevant, permission-scoped context items for Sync.
 * Guarantees:
 * 1. Members NEVER receive HOD KPIs, archived KPIs, leadership coverage audits, or another unit's private data.
 * 2. Unit heads ONLY receive their own unit's rosters/SOPs/unit KPIs plus permitted HOD KPIs.
 * 3. Context is strictly capped in item count and character budget (never dumps the whole database).
 */
export function buildSyncContext(input: BuildSyncContextInput): BuildSyncContextResult {
  const {
    profile,
    units,
    services,
    rosterEntries,
    sops,
    rules,
    tasks,
    unitKpis,
    hodKpis,
    actionItems = [],
    myAuthoredActionItemIds = [],
    packingTemplates = [],
    question,
    now = new Date(),
  } = input;

  const isLeader = isLeadershipRole(profile.role);
  const isAdminOrHod = profile.role === 'admin' || profile.role === 'hod';
  const normalizedQ = normalizeSyncQuestion(question);
  const tokens = tokenizeForRetrieval(question);
  const todayIso = getLagosDateKey(now);
  const minWindowIso = addDaysToIsoDate(todayIso, -1);
  const maxWindowIso = addDaysToIsoDate(todayIso, 14);

  const wantsRoster =
    /\b(doing|duty|duties|week|pack|packing|who|setup|venue|location|roster|assign|unassigned|gear|equipment|bring)\b/.test(
      normalizedQ,
    );
  const wantsSop =
    /\b(sop|sops|guide|procedure|power|console|cable|cabling|master|mastering|soundcheck|spl|lufs|teardown|checklist|steps|how)\b/.test(
      normalizedQ,
    );
  const wantsRules =
    /\b(rule|rules|conduct|policy|punctuality|late|dress|stewardship|48|hours|absent|cancel)\b/.test(
      normalizedQ,
    );
  const wantsKpi =
    /\b(kpi|kpis|target|targets|metric|metrics|score|goal|goals|performance|hod|readiness|compliance)\b/.test(
      normalizedQ,
    );
  const wantsSchedule =
    /\b(service|services|schedule|time|sunday|tuesday|saturday|experience|equip|rehearsal|rehearse|setup|when|where|next)\b/.test(
      normalizedQ,
    );
  const wantsTasks =
    /\b(task|tasks|checklist|todo|to-do|due|doing|week|done)\b/.test(normalizedQ);
  const wantsUnassigned =
    /\b(unassigned|open|missing|gap|gaps|vacant|coverage|lead|who is missing)\b/.test(
      normalizedQ,
    );
  const wantsActionItems =
    /\b(issue|issues|action|actions|point|points|recurring|repeat|before|equalizer|eq|mic|hum|buzz|fault|broken|fix|fixed|review|history|open)\b/.test(
      normalizedQ,
    );

  const items: SyncContextItem[] = [];
  const sourceLookup: Record<string, SyncSourceRef> = {};
  let totalChars = 0;

  const pushItem = (item: SyncContextItem, ref: SyncSourceRef): boolean => {
    if (items.length >= MAX_SYNC_CONTEXT_ITEMS) return false;
    const serializedLen = item.id.length + item.label.length + item.content.length + 32;
    if (totalChars + serializedLen > MAX_SYNC_CONTEXT_CHARS) {
      const remainingBudget = MAX_SYNC_CONTEXT_CHARS - totalChars - item.id.length - item.label.length - 40;
      if (remainingBudget < 160) return false;
      const trimmed: SyncContextItem = {
        ...item,
        content: `${item.content.slice(0, remainingBudget).trim()}...`,
      };
      items.push(trimmed);
      sourceLookup[trimmed.id] = ref;
      totalChars += trimmed.id.length + trimmed.label.length + trimmed.content.length + 32;
      return true;
    }
    items.push(item);
    sourceLookup[item.id] = ref;
    totalChars += serializedLen;
    return true;
  };

  // 1. Active Service & Rehearsal Schedules (next service + Tuesday + Rehearsal setup deadlines)
  const activeServices = services.filter((s) => s.isActive);
  const nextUpcoming = getNextUpcomingService(activeServices, now);
  if (activeServices.length > 0 && (wantsSchedule || wantsRoster || wantsSop || (!wantsKpi && items.length === 0))) {
    for (const svc of activeServices.slice(0, 4)) {
      const isNext = nextUpcoming?.service.id === svc.id;
      const isRehearsal = svc.id === 'rehearsal' || /\brehearsal\b/i.test(svc.name);
      const id = `service:${svc.id}`;
      const label = `${svc.name} Schedule`;
      const summaryLine = `${svc.name}${isRehearsal ? ' (Rehearsal)' : ''}: every ${DAY_NAMES[svc.dayOfWeek]} at ${formatTime12Hour(svc.startTime)} (${svc.timezone}). Standard setup: ${DAY_NAMES[svc.setupDayOfWeek]} by ${formatTime12Hour(svc.setupTime)}.${
        isNext && nextUpcoming
          ? ` Next upcoming date: ${nextUpcoming.serviceDateIso}.`
          : ''
      }`;
      pushItem(
        { id, kind: 'service', label, content: summaryLine },
        {
          id,
          kind: 'service',
          label,
          subtitle: isRehearsal
            ? 'Weekly rehearsal'
            : isNext
              ? 'Next upcoming service'
              : 'Recurring schedule',
          targetTab: isAdminOrHod ? 'settings' : 'dashboard',
          targetItemId: svc.id,
          detailTitle: svc.name,
          detailMeta: `${DAY_NAMES[svc.dayOfWeek]} ${formatTime12Hour(svc.startTime)} · Setup ${DAY_NAMES[svc.setupDayOfWeek]} ${formatTime12Hour(svc.setupTime)}`,
          detailBody: summaryLine,
        },
      );
    }
  }

  // 2. Permission-Scoped Roster Entries (upcoming window only; blocked for unconfirmed members)
  const canReadUnitRosters = canAccessUnitRostersAndKpis(profile.role, profile.unitConfirmed);
  const permittedRosters = canReadUnitRosters
    ? rosterEntries.filter((entry) => {
        if (isAdminOrHod) return true;
        if (entry.assignedUserId === profile.uid) return true;
        return Boolean(profile.unitId) && entry.unitId === profile.unitId;
      })
    : [];

  const upcomingRosters = permittedRosters.filter(
    (e) => e.date >= minWindowIso && e.date <= maxWindowIso,
  );
  const relevantRosters = (upcomingRosters.length > 0 ? upcomingRosters : permittedRosters)
    .slice()
    .sort((a, b) => {
      const aOwn = a.assignedUserId === profile.uid ? 0 : 1;
      const bOwn = b.assignedUserId === profile.uid ? 0 : 1;
      if (aOwn !== bOwn) return aOwn - bOwn;
      return a.date.localeCompare(b.date);
    });

  // Focus on the next upcoming service's roster entries first so context stays tiny & fast
  const nextServiceDateIso = nextUpcoming?.serviceDateIso;
  const nextServiceRosters = nextServiceDateIso
    ? relevantRosters.filter((e) => e.date === nextServiceDateIso)
    : [];
  const prioritizedRosters =
    nextServiceRosters.length > 0
      ? [
          ...nextServiceRosters,
          ...relevantRosters.filter((e) => e.date !== nextServiceDateIso),
        ]
      : relevantRosters;

  const maxRosterItems = wantsRoster || wantsUnassigned ? 4 : 2;
  for (const entry of prioritizedRosters.slice(0, maxRosterItems)) {
    const unitName = getUnitName(entry.unitId, units);
    const isMe = entry.assignedUserId === profile.uid;
    const id = `roster:${entry.id}`;
    const label = `${entry.serviceName} Roster`;
    const packStr =
      entry.packingItems.length > 0 ? entry.packingItems.join('; ') : 'No packing items listed';
    const content = [
      `Date: ${entry.date} | Service: ${entry.serviceName} | Unit: ${unitName}`,
      `Assigned Member: ${entry.assignedUserName}${isMe ? ' (THIS IS THE CURRENT USER)' : ''}`,
      `Duty: ${entry.dutyRole}`,
      `Packing Time: ${formatTime12Hour(entry.packingTime)} | Packing Venue: ${entry.packingVenue}`,
      `Packing Items: ${packStr}`,
      `Setup Time: ${formatTime12Hour(entry.setupTime)} | Setup Location: ${entry.setupLocation}`,
      entry.notes ? `Notes: ${entry.notes}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    pushItem(
      { id, kind: 'roster', label, content },
      {
        id,
        kind: 'roster',
        label,
        subtitle: `${unitName} · ${entry.date}`,
        targetTab: 'rosters',
        targetItemId: entry.id,
        unitId: entry.unitId,
        detailTitle: `${entry.dutyRole} — ${entry.serviceName}`,
        detailMeta: `${entry.date} · ${unitName} · Assigned to ${entry.assignedUserName}`,
        detailBody: `Pack at ${formatTime12Hour(entry.packingTime)} from ${entry.packingVenue}. Set up at ${entry.setupLocation} by ${formatTime12Hour(entry.setupTime)}.${entry.notes ? ` ${entry.notes}` : ''}`,
        detailBullets: entry.packingItems,
      },
    );
  }

  // 3. Leadership-ONLY Unassigned Duties & Coverage Summary (NEVER added for members)
  if (isLeader && (wantsUnassigned || wantsRoster)) {
    const scopedUnits = isAdminOrHod
      ? units.length > 0
        ? units
        : DEFAULT_UNITS
      : (units.length > 0 ? units : DEFAULT_UNITS).filter((u) => u.id === profile.unitId);

    const nextDate = nextUpcoming?.serviceDateIso ?? upcomingRosters[0]?.date ?? todayIso;
    const nextServiceName = nextUpcoming?.service.name ?? upcomingRosters[0]?.serviceName ?? 'Next Service';
    const entriesForNext = permittedRosters.filter((r) => r.date === nextDate);

    const unassignedUnits = scopedUnits.filter(
      (u) => !entriesForNext.some((e) => e.unitId === u.id),
    );
    const missingDetails = entriesForNext.filter(
      (e) =>
        !e.assignedUserId ||
        !e.assignedUserName ||
        e.assignedUserName.toLowerCase() === 'unassigned' ||
        e.packingItems.length === 0,
    );
    const unitsWithoutLead = scopedUnits.filter((u) => !u.leadUserId);

    const bullets: string[] = [];
    if (unassignedUnits.length > 0) {
      bullets.push(
        `Units with no roster duty on ${nextDate} (${nextServiceName}): ${unassignedUnits.map((u) => u.name).join(', ')}`,
      );
    } else {
      bullets.push(
        `All ${scopedUnits.length} unit(s) in scope have at least one roster duty scheduled for ${nextDate} (${nextServiceName}).`,
      );
    }
    if (missingDetails.length > 0) {
      bullets.push(
        `Entries with missing assignee or packing items: ${missingDetails.map((e) => `${e.dutyRole} (${getUnitName(e.unitId, units)})`).join(', ')}`,
      );
    }
    if (unitsWithoutLead.length > 0) {
      bullets.push(
        `Units currently without an assigned Unit Head: ${unitsWithoutLead.map((u) => u.name).join(', ')}`,
      );
    }

    const id = 'coverage:upcoming';
    const label = `${nextServiceName} Coverage`;
    pushItem(
      {
        id,
        kind: 'unit_coverage',
        label,
        content: `Leadership Coverage Check for ${nextServiceName} (${nextDate}):\n${bullets.map((b) => `- ${b}`).join('\n')}`,
      },
      {
        id,
        kind: 'unit_coverage',
        label,
        subtitle: `Leadership audit · ${nextDate}`,
        targetTab: 'admin',
        targetItemId: 'rosters',
        detailTitle: `Coverage Check — ${nextServiceName}`,
        detailMeta: `${nextDate} · Scoped to ${isAdminOrHod ? 'All 4 units' : getUnitName(profile.unitId, units)}`,
        detailBody: 'Summary of unassigned duties and unit leadership coverage for the upcoming service.',
        detailBullets: bullets,
      },
    );
  }

  // 4. Current User's Tasks (strictly own tasks)
  const myTasks = tasks.filter((t) => t.assignedUserId === profile.uid);
  if (myTasks.length > 0 && (wantsTasks || wantsRoster || !wantsKpi)) {
    const id = 'tasks:mine';
    const label = 'My Task Checklist';
    const taskLines = myTasks.slice(0, 8).map(
      (t) => `- [${t.done ? 'DONE' : 'DUE'}] ${t.title} (Due ${t.dueTime}): ${t.description}`,
    );
    pushItem(
      {
        id,
        kind: 'task',
        label,
        content: `Tasks assigned to ${profile.displayName}:\n${taskLines.join('\n')}`,
      },
      {
        id,
        kind: 'task',
        label,
        subtitle: `${myTasks.filter((t) => !t.done).length} remaining`,
        targetTab: 'dashboard',
        targetItemId: myTasks[0].id,
        unitId: profile.unitId,
        detailTitle: 'My Due Tasks',
        detailMeta: `${myTasks.filter((t) => t.done).length}/${myTasks.length} completed`,
        detailBody: 'Checklist items currently assigned to you for the upcoming service.',
        detailBullets: myTasks.map(
          (t) => `${t.done ? '✓' : '○'} ${t.title} (Due ${t.dueTime})`,
        ),
      },
    );
  }

  // 5. Permitted Unit KPIs (STRICT: canViewKpi blocks unconfirmed members, other units & archived KPIs)
  const permittedUnitKpis = unitKpis.filter((kpi) =>
    canViewKpi(
      profile.role,
      profile.unitId,
      'unit',
      kpi.unitId,
      Boolean(kpi.isArchived),
      profile.unitConfirmed !== false,
    ),
  );
  if (permittedUnitKpis.length > 0 && (wantsKpi || tokens.length === 0 || wantsSchedule === false)) {
    const prioritizedUnitKpis = permittedUnitKpis
      .slice()
      .sort((a, b) => {
        const aOwn = a.unitId === profile.unitId ? 0 : 1;
        const bOwn = b.unitId === profile.unitId ? 0 : 1;
        if (aOwn !== bOwn) return aOwn - bOwn;
        return (
          scoreTextMatch(tokens, `${b.title} ${b.description} ${b.unitId}`) -
          scoreTextMatch(tokens, `${a.title} ${a.description} ${a.unitId}`)
        );
      })
      .slice(0, wantsKpi ? (isLeader && /\bhod\b/.test(normalizedQ) ? 2 : 4) : 2);

    for (const kpi of prioritizedUnitKpis) {
      const unitName = getUnitName(kpi.unitId, units);
      const id = `kpi:${kpi.id}`;
      const shortKpi = kpi.title.length > 22 ? `${kpi.title.slice(0, 20).trim()}…` : kpi.title;
      const label = `${shortKpi} (KPI)`;
      const content = `Unit KPI (${unitName}): ${kpi.title} | Current: ${kpi.currentValue} | Target: ${kpi.target} | Period: ${kpi.period}${kpi.isArchived ? ' | Status: Archived' : ''} | Description: ${kpi.description}`;
      pushItem(
        { id, kind: 'unit_kpi', label, content },
        {
          id,
          kind: 'unit_kpi',
          label,
          subtitle: `${kpi.currentValue} / ${kpi.target}`,
          targetTab: 'kpis',
          targetItemId: kpi.id,
          unitId: kpi.unitId,
          detailTitle: kpi.title,
          detailMeta: `${unitName} · ${kpi.period} · Current ${kpi.currentValue} vs Target ${kpi.target}`,
          detailBody: kpi.description,
        },
      );
    }
  }

  // 6. HOD-Level KPIs (STRICT: NEVER included for members under any circumstance!)
  if (isLeader && hodKpis.length > 0 && wantsKpi) {
    const permittedHodKpis = hodKpis.filter((kpi) =>
      canViewKpi(profile.role, profile.unitId, 'hod', '', Boolean(kpi.isArchived)),
    );
    for (const kpi of permittedHodKpis.slice(0, 4)) {
      const id = `hod_kpi:${kpi.id}`;
      const shortKpi = kpi.title.length > 22 ? `${kpi.title.slice(0, 20).trim()}…` : kpi.title;
      const label = `${shortKpi} (HOD)`;
      const content = `HOD-Level KPI (Leadership only): ${kpi.title} | Current: ${kpi.currentValue} | Target: ${kpi.target} | Period: ${kpi.period} | Owner: ${kpi.ownerName || 'HOD'} | Description: ${kpi.description}`;
      pushItem(
        { id, kind: 'hod_kpi', label, content },
        {
          id,
          kind: 'hod_kpi',
          label,
          subtitle: `${kpi.currentValue} / ${kpi.target}`,
          targetTab: 'kpis',
          targetItemId: kpi.id,
          detailTitle: kpi.title,
          detailMeta: `HOD-Level · ${kpi.period} · Current ${kpi.currentValue} vs Target ${kpi.target}`,
          detailBody: kpi.description,
        },
      );
    }
  }

  // 7. Keyword-Matched SOPs (RBAC filtered, top matches only — never dump whole library)
  const permittedSops = sops.filter((sop) => {
    if (isAdminOrHod) return true;
    return sop.unitId === 'all' || (Boolean(profile.unitId) && sop.unitId === profile.unitId);
  });

  const rankedSops = permittedSops
    .map((sop) => {
      const unitBonus = sop.unitId === profile.unitId ? 4 : sop.unitId === 'all' ? 1 : 0;
      const textScore = scoreTextMatch(
        tokens,
        `${sop.title} ${sop.summary} ${sop.extractedText} ${getUnitName(sop.unitId, units)}`,
      );
      return { sop, score: textScore + (wantsSop ? unitBonus : 0), textScore };
    })
    .filter((x) => wantsSop || x.textScore > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, wantsSop ? 3 : 2);

  for (const { sop } of rankedSops) {
    const unitName = getUnitName(sop.unitId, units);
    const id = `sop:${sop.id}`;
    const shortTitle = sop.title.length > 26 ? `${sop.title.slice(0, 24).trim()}…` : sop.title;
    const label = `${shortTitle} ${sop.version}`.trim();
    const snippet = snippetAroundTokens(sop.extractedText || sop.summary, tokens, 580);
    const content = `SOP: ${sop.title} (${sop.version}, Unit: ${unitName})\nSummary: ${sop.summary}\nProcedure:\n${snippet}`;
    pushItem(
      { id, kind: 'sop', label, content },
      {
        id,
        kind: 'sop',
        label,
        subtitle: `${unitName} · ${sop.version}`,
        targetTab: 'library',
        targetItemId: sop.id,
        unitId: sop.unitId,
        detailTitle: sop.title,
        detailMeta: `${unitName} · ${sop.version}${sop.fileName ? ` · ${sop.fileName}` : ''}`,
        detailBody: sop.extractedText || sop.summary,
        fileUrl: sop.fileUrl || undefined,
      },
    );
  }

  // 8. Keyword-Matched Department Rules & Code of Conduct
  const permittedRules = rules.filter((r) => isAdminOrHod || r.isActive);
  const rankedRules = permittedRules
    .map((rule) => {
      const textScore = scoreTextMatch(tokens, `${rule.title} ${rule.content} ${rule.category}`);
      return { rule, score: textScore + (wantsRules ? 2 : 0), textScore };
    })
    .filter((x) => wantsRules || x.textScore > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, wantsRules ? 3 : 1);

  for (const { rule } of rankedRules) {
    const id = `rule:${rule.id}`;
    const shortTitle = rule.title.length > 26 ? `${rule.title.slice(0, 24).trim()}…` : rule.title;
    const label = `${shortTitle} ${rule.version}`.trim();
    const snippet = snippetAroundTokens(rule.content, tokens, 480);
    const categoryLabel =
      rule.category === 'code_of_conduct' ? 'Code of Conduct' : 'Department Rule';
    const content = `${categoryLabel}: ${rule.title} (${rule.version})\n${snippet}`;
    pushItem(
      { id, kind: 'rule', label, content },
      {
        id,
        kind: 'rule',
        label,
        subtitle: `${categoryLabel} · ${rule.version}`,
        targetTab: 'library',
        targetItemId: rule.id,
        unitId: rule.unitId,
        detailTitle: rule.title,
        detailMeta: `${categoryLabel} · ${rule.version}`,
        detailBody: rule.content,
        fileUrl: rule.fileUrl || undefined,
      },
    );
  }

  // 9. Permission-Scoped, Strictly Anonymized Action Points & Recurring History
  if (actionItems.length > 0 && wantsActionItems) {
    const visibleActions = actionItems
      .filter((item) => canViewActionItem(profile, item, myAuthoredActionItemIds))
      .map((item) => sanitizeActionItemForViewer(item, 'member'));
    // Note: pass 'member' role to sanitizeActionItemForViewer so Sync NEVER receives
    // private anonymous author identities even for Admins.
    const recurringThreads = buildRecurringIssueThreads(visibleActions);
    const threadByKey = new Map(recurringThreads.map((t) => [t.threadId, t]));

    const rankedActions = visibleActions
      .map((item) => {
        const unitName = getUnitName(item.unitId, units);
        const catLabel = ACTION_CATEGORY_LABELS[item.category] ?? item.category;
        const textScore = scoreTextMatch(
          tokens,
          `${item.text} ${item.equipmentTag} ${catLabel} ${unitName} ${(item.tags || []).join(' ')} ${item.eventLabel}`,
        );
        const openBonus = isActionItemOpen(item.status) ? 2 : 0;
        const repeatBonus =
          item.linkedThreadId && threadByKey.has(item.linkedThreadId) ? 2 : 0;
        return { item, score: textScore + openBonus + repeatBonus, textScore };
      })
      .filter((x) => x.textScore > 0 || isActionItemOpen(x.item.status))
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);

    for (const { item } of rankedActions) {
      const unitName = getUnitName(item.unitId, units);
      const statusLabel = ACTION_STATUS_META[item.status]?.label ?? item.status;
      const catLabel = ACTION_CATEGORY_LABELS[item.category] ?? item.category;
      const thread = threadByKey.get(item.linkedThreadId || item.id);
      const id = `action:${item.id}`;
      const shortTitle = item.text.length > 32 ? `${item.text.slice(0, 30).trim()}…` : item.text;
      const label = `${shortTitle} (${statusLabel})`;
      const reporterLabel = item.isAnonymous ? 'Anonymous' : item.reporterDisplayName || 'Team member';
      const content = [
        `Action Point (${unitName}) | Status: ${statusLabel} | Severity: ${item.severity.toUpperCase()} | Category: ${catLabel}`,
        `Issue: ${item.text}`,
        item.equipmentTag ? `Equipment/Location: ${item.equipmentTag}` : '',
        `Event: ${item.eventLabel} (${item.eventDate}) | Reported: ${formatRelativeAge(item.createdAt, now)} by ${reporterLabel}`,
        item.ownerName ? `Owner: ${item.ownerName}` : 'Owner: Unassigned',
        item.dueDate ? `Due Date: ${item.dueDate}` : '',
        item.resolutionNote ? `Resolution Note: ${item.resolutionNote}` : '',
        thread ? `Recurring History: ${thread.timelineSummary}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      pushItem(
        { id, kind: 'action_item', label, content },
        {
          id,
          kind: 'action_item',
          label,
          subtitle: `${unitName} · ${statusLabel}`,
          targetTab: 'actions',
          targetItemId: item.id,
          unitId: item.unitId,
          detailTitle: item.equipmentTag ? `${item.equipmentTag}: ${item.text}` : item.text,
          detailMeta: `${unitName} · ${statusLabel} · ${catLabel}${item.ownerName ? ` · Owner: ${item.ownerName}` : ''}`,
          detailBody: [
            item.text,
            item.suggestedFix ? `Suggested fix: ${item.suggestedFix}` : '',
            item.resolutionNote ? `Resolution: ${item.resolutionNote}` : '',
            thread ? `Recurring history: ${thread.timelineSummary}` : '',
          ]
            .filter(Boolean)
            .join('\n\n'),
        },
      );
    }
  }

  // 10. Permission-Scoped Saved Packing Lists
  if (packingTemplates.length > 0 && wantsRoster) {
    const visibleTemplates = packingTemplates
      .filter((tpl) => isAdminOrHod || tpl.unitId === profile.unitId)
      .slice(0, 4);

    for (const tpl of visibleTemplates) {
      const unitName = getUnitName(tpl.unitId, units);
      const id = `packing:${tpl.id}`;
      const itemLines = tpl.items
        .slice(0, 24)
        .map(
          (it) =>
            `${it.quantity > 1 ? `${it.quantity}x ` : ''}${it.name}${it.container ? ` (${it.container})` : ''}${it.rememberNote ? ` [Remember: ${it.rememberNote}]` : ''}`,
        );
      const content = [
        `Packing List: ${tpl.title} (${unitName})`,
        `Items (${tpl.items.length}): ${itemLines.join('; ')}`,
        tpl.doNotBring.length > 0 ? `DO NOT BRING: ${tpl.doNotBring.join(', ')}` : '',
        tpl.notes ? `Notes: ${tpl.notes}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      pushItem(
        { id, kind: 'packing_template', label: `${tpl.title} (Packing List)`, content },
        {
          id,
          kind: 'packing_template',
          label: `${tpl.title} (Packing List)`,
          subtitle: `${unitName} · ${tpl.items.length} items`,
          targetTab: 'rosters',
          targetItemId: tpl.id,
          unitId: tpl.unitId,
          detailTitle: tpl.title,
          detailMeta: `${unitName} · ${tpl.items.length} items`,
          detailBody: [
            tpl.doNotBring.length > 0 ? `Do not bring: ${tpl.doNotBring.join(', ')}` : '',
            tpl.notes || '',
          ]
            .filter(Boolean)
            .join('\n\n'),
          detailBullets: itemLines,
        },
      );
    }
  }

  const contextText = items
    .map((item) => `[SOURCE_ID: ${item.id} | LABEL: ${item.label}]\n${item.content}`)
    .join('\n\n---\n\n');

  const contextHash = hashStringFnv1a(
    `${profile.role}|${profile.unitId}|${contextText}`,
  );

  return {
    contextItems: items,
    sourceLookup,
    contextText,
    contextHash,
    totalChars: contextText.length,
  };
}

export function isUnansweredReply(
  answer: string,
  citedSourceIds: readonly string[],
  modelUnansweredFlag?: boolean,
): boolean {
  if (modelUnansweredFlag) return true;
  const lower = answer.toLowerCase();
  if (
    lower.includes("don't have that information yet") ||
    lower.includes('do not have that information yet') ||
    lower.includes('check with your unit head')
  ) {
    return true;
  }
  return citedSourceIds.length === 0 && lower.length < 40;
}

// ---------------------------------------------------------------------------
// Short-TTL Bounded Response Cache (reduces duplicate Gemini calls & cost)
// ---------------------------------------------------------------------------
export interface CachedSyncReply {
  answer: string;
  citedSourceIds: string[];
  unanswered: boolean;
  structured?: SyncStructuredReply;
}

interface CacheEntry {
  value: CachedSyncReply;
  expiresAtMs: number;
}

export class SyncResponseCache {
  private readonly store = new Map<string, CacheEntry>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;

  constructor(ttlMs = DEFAULT_SYNC_CACHE_TTL_MS, maxEntries = 200) {
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
  }

  static buildKey(params: {
    uid: string;
    role: UserRole;
    unitId: string;
    contextHash: string;
    question: string;
  }): string {
    return `${params.uid}::${params.role}::${params.unitId}::${params.contextHash}::${normalizeSyncQuestion(params.question)}`;
  }

  get(key: string, nowMs = Date.now()): CachedSyncReply | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (nowMs >= entry.expiresAtMs) {
      this.store.delete(key);
      return null;
    }
    return entry.value;
  }

  set(key: string, value: CachedSyncReply, nowMs = Date.now()): void {
    if (this.store.size >= this.maxEntries && !this.store.has(key)) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey) this.store.delete(oldestKey);
    }
    this.store.set(key, {
      value,
      expiresAtMs: nowMs + this.ttlMs,
    });
  }

  clear(): void {
    this.store.clear();
  }
}

// ---------------------------------------------------------------------------
// Per-User Daily Rate Limiter (Africa/Lagos calendar day, admin-adjustable)
// ---------------------------------------------------------------------------
export class SyncDailyRateLimiter {
  private readonly counts = new Map<string, number>();
  private dailyLimit: number;

  constructor(initialLimit = DEFAULT_SYNC_DAILY_LIMIT) {
    this.dailyLimit = clampDailyLimit(initialLimit);
  }

  getLimit(): number {
    return this.dailyLimit;
  }

  setLimit(nextLimit: number): number {
    this.dailyLimit = clampDailyLimit(nextLimit);
    return this.dailyLimit;
  }

  private buildBucketKey(uid: string, dateKey: string): string {
    return `${uid}::${dateKey}`;
  }

  getStatus(uid: string, now: Date = new Date()): SyncQuotaStatus {
    const dateKey = getLagosDateKey(now);
    const used = this.counts.get(this.buildBucketKey(uid, dateKey)) ?? 0;
    return {
      used,
      limit: this.dailyLimit,
      remaining: Math.max(0, this.dailyLimit - used),
      dateKey,
    };
  }

  consume(uid: string, now: Date = new Date()): SyncQuotaStatus & { allowed: boolean } {
    const dateKey = getLagosDateKey(now);
    const key = this.buildBucketKey(uid, dateKey);
    const current = this.counts.get(key) ?? 0;
    if (current >= this.dailyLimit) {
      return {
        allowed: false,
        used: current,
        limit: this.dailyLimit,
        remaining: 0,
        dateKey,
      };
    }
    const nextUsed = current + 1;
    this.counts.set(key, nextUsed);
    return {
      allowed: true,
      used: nextUsed,
      limit: this.dailyLimit,
      remaining: Math.max(0, this.dailyLimit - nextUsed),
      dateKey,
    };
  }
}

// ---------------------------------------------------------------------------
// Deterministic Grounded Preview Responder (strictly for ?autostart=1 preview)
// Uses ONLY the already permission-filtered contextItems so isolation is real.
// ---------------------------------------------------------------------------
export function buildGroundedPreviewReply(params: {
  question: string;
  profile: UserProfile;
  contextItems: readonly SyncContextItem[];
  sourceLookup: Record<string, SyncSourceRef>;
}): CachedSyncReply {
  const { question, profile, contextItems, sourceLookup } = params;
  const q = normalizeSyncQuestion(question);
  const tokens = tokenizeForRetrieval(question);

  const rosters = contextItems.filter((i) => i.kind === 'roster');
  const myRoster = rosters.find((i) => i.content.includes('(THIS IS THE CURRENT USER)'));
  const services = contextItems.filter((i) => i.kind === 'service');
  const sops = contextItems.filter((i) => i.kind === 'sop');
  const rules = contextItems.filter((i) => i.kind === 'rule');
  const tasks = contextItems.filter((i) => i.kind === 'task');
  const unitKpis = contextItems.filter((i) => i.kind === 'unit_kpi');
  const hodKpis = contextItems.filter((i) => i.kind === 'hod_kpi');
  const coverage = contextItems.filter((i) => i.kind === 'unit_coverage');

  // Strict HOD KPI check: if asked about HOD KPIs and none are in context (e.g. member), refuse cleanly!
  if (/\bhod\b/.test(q) && /\b(kpi|kpis|target|metric|score|readiness)\b/.test(q)) {
    if (hodKpis.length === 0) {
      return {
        answer: SYNC_FALLBACK_MESSAGE,
        citedSourceIds: [],
        unanswered: true,
      };
    }
    const lines = hodKpis.map((item) => {
      const ref = sourceLookup[item.id];
      return `- ${ref?.detailTitle ?? item.label}: ${ref?.subtitle ?? ''}`;
    });
    return {
      answer: `Here are the current HOD-level KPIs:\n${lines.join('\n')}`,
      citedSourceIds: hodKpis.map((i) => i.id),
      unanswered: false,
    };
  }

  // Unassigned duties (leadership only)
  if (/\b(unassigned|missing|gap|coverage)\b/.test(q)) {
    if (coverage.length === 0) {
      return { answer: SYNC_FALLBACK_MESSAGE, citedSourceIds: [], unanswered: true };
    }
    const cov = coverage[0];
    const ref = sourceLookup[cov.id];
    const bullets = ref?.detailBullets?.map((b) => `- ${b}`).join('\n') ?? cov.content;
    return {
      answer: `Here is the latest duty coverage check:\n${bullets}`,
      citedSourceIds: [cov.id],
      unanswered: false,
    };
  }

  // Who is packing what?
  if (/\bwho\b/.test(q) && /\b(pack|packing|bringing|gear)\b/.test(q)) {
    if (rosters.length === 0) {
      return { answer: SYNC_FALLBACK_MESSAGE, citedSourceIds: [], unanswered: true };
    }
    const lines = rosters.slice(0, 4).map((r) => {
      const ref = sourceLookup[r.id];
      const itemsPreview = ref?.detailBullets?.slice(0, 3).join(', ') ?? 'Items on roster';
      return `- ${ref?.detailMeta.split('Assigned to ')[1] ?? 'Assigned member'} (${ref?.subtitle ?? ''}): ${itemsPreview}`;
    });
    return {
      answer: `Here is who is packing for the upcoming service:\n${lines.join('\n')}`,
      citedSourceIds: rosters.slice(0, 4).map((r) => r.id),
      unanswered: false,
    };
  }

  // What should I pack?
  if (/\b(pack|packing|gear|equipment|bring)\b/.test(q)) {
    const target = myRoster ?? rosters[0];
    if (!target) {
      return { answer: SYNC_FALLBACK_MESSAGE, citedSourceIds: [], unanswered: true };
    }
    const ref = sourceLookup[target.id];
    const bullets = ref?.detailBullets?.length
      ? ref.detailBullets.map((b) => `- ${b}`).join('\n')
      : '- No packing items listed yet';
    return {
      answer: `For ${ref?.detailTitle ?? target.label}, here is your packing list:\n${bullets}\n\n${ref?.detailBody ?? ''}`,
      citedSourceIds: [target.id],
      unanswered: false,
    };
  }

  // What am I doing this week?
  if (/\b(doing|duty|duties|week|my role|assigned to me)\b/.test(q)) {
    if (!myRoster && tasks.length === 0) {
      return { answer: SYNC_FALLBACK_MESSAGE, citedSourceIds: [], unanswered: true };
    }
    const cited: string[] = [];
    const parts: string[] = [];
    if (myRoster) {
      const ref = sourceLookup[myRoster.id];
      cited.push(myRoster.id);
      parts.push(
        `You are scheduled as ${ref?.detailTitle ?? 'Team Member'} (${ref?.subtitle ?? ''}). ${ref?.detailBody ?? ''}`,
      );
    }
    if (tasks[0]) {
      const tRef = sourceLookup[tasks[0].id];
      cited.push(tasks[0].id);
      parts.push(`Checklist: ${tRef?.subtitle ?? 'Tasks ready on your Home screen'}.`);
    }
    return {
      answer: parts.join('\n\n'),
      citedSourceIds: cited,
      unanswered: false,
    };
  }

  // When and where is setup?
  if (/\b(setup|set up|when|where|venue|location|schedule|service|experience|equip)\b/.test(q)) {
    const cited: string[] = [];
    const lines: string[] = [];
    if (services[0]) {
      cited.push(services[0].id);
      lines.push(services[0].content);
    }
    if (myRoster) {
      const ref = sourceLookup[myRoster.id];
      cited.push(myRoster.id);
      lines.push(`Your station: ${ref?.detailBody ?? ''}`);
    }
    if (lines.length === 0) {
      return { answer: SYNC_FALLBACK_MESSAGE, citedSourceIds: [], unanswered: true };
    }
    return {
      answer: lines.join('\n\n'),
      citedSourceIds: cited,
      unanswered: false,
    };
  }

  // Unit KPIs / KPIs
  if (/\b(kpi|kpis|target|targets|metric|metrics|performance|goal|goals)\b/.test(q)) {
    const available = [...unitKpis, ...hodKpis];
    if (available.length === 0) {
      return { answer: SYNC_FALLBACK_MESSAGE, citedSourceIds: [], unanswered: true };
    }
    const lines = available.slice(0, 4).map((item) => {
      const ref = sourceLookup[item.id];
      return `- ${ref?.detailTitle ?? item.label}: ${ref?.subtitle ?? ''}`;
    });
    const heading = isLeadershipRole(profile.role)
      ? 'Here are the KPIs available for your role:'
      : "Here are your unit's active KPIs:";
    return {
      answer: `${heading}\n${lines.join('\n')}`,
      citedSourceIds: available.slice(0, 4).map((i) => i.id),
      unanswered: false,
    };
  }

  // SOPs
  if (/\b(sop|sops|guide|procedure|power|console|cable|master|soundcheck|teardown|steps)\b/.test(q)) {
    if (sops.length === 0) {
      return { answer: SYNC_FALLBACK_MESSAGE, citedSourceIds: [], unanswered: true };
    }
    const top = sops[0];
    const ref = sourceLookup[top.id];
    return {
      answer: `From ${ref?.detailTitle ?? top.label} (${ref?.subtitle ?? ''}):\n${ref?.detailBody ?? top.content}`,
      citedSourceIds: [top.id],
      unanswered: false,
    };
  }

  // Rules & code of conduct
  if (/\b(rule|rules|conduct|policy|punctuality|late|48|hours|stewardship)\b/.test(q)) {
    if (rules.length === 0) {
      return { answer: SYNC_FALLBACK_MESSAGE, citedSourceIds: [], unanswered: true };
    }
    const top = rules[0];
    const ref = sourceLookup[top.id];
    return {
      answer: `From ${ref?.detailTitle ?? top.label}:\n${ref?.detailBody ?? top.content}`,
      citedSourceIds: [top.id],
      unanswered: false,
    };
  }

  // Check if any SOP or rule matches at least 2 meaningful question tokens strongly
  const strongMatch = [...sops, ...rules].find(
    (item) => scoreTextMatch(tokens, `${item.label} ${item.content}`) >= 5,
  );
  if (strongMatch) {
    const ref = sourceLookup[strongMatch.id];
    return {
      answer: `From ${ref?.detailTitle ?? strongMatch.label}:\n${ref?.detailBody ?? strongMatch.content}`,
      citedSourceIds: [strongMatch.id],
      unanswered: false,
    };
  }

  // Otherwise never guess — return exact required fallback
  return {
    answer: SYNC_FALLBACK_MESSAGE,
    citedSourceIds: [],
    unanswered: true,
  };
}

// ---------------------------------------------------------------------------
// Session-Scoped In-Memory Context Prefetch Cache (warmed when Sync opens)
// ---------------------------------------------------------------------------
export interface SyncPrefetchedContext {
  fingerprint: string;
  warmedAtMs: number;
  baseResult: BuildSyncContextResult;
}

export function buildSyncSessionFingerprint(input: {
  profile: UserProfile;
  services: readonly ServiceSchedule[];
  rosterEntries: readonly RosterEntry[];
  sops: readonly SopRecord[];
  rules: readonly RuleRecord[];
  tasks: readonly TaskItem[];
  unitKpis: readonly KpiRecord[];
  hodKpis: readonly KpiRecord[];
  actionItems?: readonly ActionItem[];
  packingTemplates?: readonly PackingTemplate[];
  nowDateKey: string;
}): string {
  const {
    profile,
    services,
    rosterEntries,
    sops,
    rules,
    tasks,
    unitKpis,
    hodKpis,
    actionItems = [],
    packingTemplates = [],
    nowDateKey,
  } = input;
  const raw = [
    profile.uid,
    profile.role,
    profile.unitId,
    profile.unitConfirmed === false ? 'unconfirmed' : 'confirmed',
    nowDateKey,
    services.map((s) => `${s.id}:${s.startTime}:${s.setupTime}:${s.isActive}`).join(','),
    rosterEntries.map((r) => `${r.id}:${r.date}:${r.assignedUserId}:${r.packingItems.length}`).join(','),
    sops.map((s) => `${s.id}:${s.version}:${s.updatedAt}`).join(','),
    rules.map((r) => `${r.id}:${r.version}:${r.updatedAt}`).join(','),
    tasks.map((t) => `${t.id}:${t.done}`).join(','),
    unitKpis.map((k) => `${k.id}:${k.currentValue}:${k.isArchived}`).join(','),
    profile.role === 'member'
      ? 'no-hod'
      : hodKpis.map((k) => `${k.id}:${k.currentValue}:${k.isArchived}`).join(','),
    actionItems
      .map((a) => `${a.id}:${a.status}:${a.severity}:${a.linkedThreadId || ''}:${a.reopenCount || 0}`)
      .join(','),
    packingTemplates.map((p) => `${p.id}:${p.items.length}:${p.doNotBring.length}`).join(','),
  ].join('|');
  return hashStringFnv1a(raw);
}

export class SyncSessionContextCache {
  private prefetched: SyncPrefetchedContext | null = null;
  private readonly queryContextCache = new Map<string, BuildSyncContextResult>();

  prefetch(input: Omit<BuildSyncContextInput, 'question'>): SyncPrefetchedContext {
    const now = input.now ?? new Date();
    const fingerprint = buildSyncSessionFingerprint({
      profile: input.profile,
      services: input.services,
      rosterEntries: input.rosterEntries,
      sops: input.sops,
      rules: input.rules,
      tasks: input.tasks,
      unitKpis: input.unitKpis,
      hodKpis: input.profile.role === 'member' ? [] : input.hodKpis,
      actionItems: input.actionItems,
      packingTemplates: input.packingTemplates,
      nowDateKey: getLagosDateKey(now),
    });

    if (this.prefetched && this.prefetched.fingerprint === fingerprint) {
      return this.prefetched;
    }

    // Clear stale per-question retrieval cache when underlying data changes
    this.queryContextCache.clear();
    const baseResult = buildSyncContext({
      ...input,
      hodKpis: input.profile.role === 'member' ? [] : input.hodKpis,
      question: 'upcoming service setup duty packing tasks unit kpis',
      now,
    });

    this.prefetched = {
      fingerprint,
      warmedAtMs: Date.now(),
      baseResult,
    };
    return this.prefetched;
  }

  getOrBuildQueryContext(input: BuildSyncContextInput): BuildSyncContextResult {
    const prefetched = this.prefetch(input);
    const cacheKey = `${prefetched.fingerprint}::${normalizeSyncQuestion(input.question)}`;
    const existing = this.queryContextCache.get(cacheKey);
    if (existing) return existing;

    const built = buildSyncContext({
      ...input,
      hodKpis: input.profile.role === 'member' ? [] : input.hodKpis,
    });
    if (this.queryContextCache.size >= 40) {
      const oldest = this.queryContextCache.keys().next().value;
      if (oldest) this.queryContextCache.delete(oldest);
    }
    this.queryContextCache.set(cacheKey, built);
    return built;
  }

  clear(): void {
    this.prefetched = null;
    this.queryContextCache.clear();
  }
}

// ---------------------------------------------------------------------------
// Zero-AI-Call Instant Lookup for Simple Factual Queries (Strict RBAC)
// Returns null for open-ended, procedural, or nuanced questions so Gemini streams them.
// ---------------------------------------------------------------------------
export interface InstantSyncLookupResult extends CachedSyncReply {
  lookupKind:
    | 'next_service'
    | 'setup'
    | 'my_duty'
    | 'my_packing'
    | 'who_packing'
    | 'unit_kpis'
    | 'hod_kpis'
    | 'unassigned';
}

const OPEN_ENDED_QUESTION_PATTERN =
  /\b(how|why|explain|troubleshoot|fix|issue|problem|steps|step|guide|walkthrough|procedure|protocol|sop|sops|manual|rule|rules|conduct|policy|dress|compare|summarize|help me|what if|can i|should i do if|feedback|hum|buzz|gain|eq|lufs|cable fault)\b/;

export function tryInstantSyncLookup(params: {
  question: string;
  profile: UserProfile;
  contextItems: readonly SyncContextItem[];
  sourceLookup: Record<string, SyncSourceRef>;
  hasHistory?: boolean;
}): InstantSyncLookupResult | null {
  const { question, profile, contextItems, sourceLookup, hasHistory = false } = params;
  const q = normalizeSyncQuestion(question);

  // Follow-up turns or open-ended / SOP / procedural questions always go to Gemini
  if (!q || hasHistory || q.length > 96 || OPEN_ENDED_QUESTION_PATTERN.test(q)) {
    return null;
  }

  const rosters = contextItems.filter((i) => i.kind === 'roster');
  const myRoster = rosters.find((i) => i.content.includes('(THIS IS THE CURRENT USER)'));
  const services = contextItems.filter((i) => i.kind === 'service');
  const tasks = contextItems.filter((i) => i.kind === 'task');
  const unitKpis = contextItems.filter((i) => i.kind === 'unit_kpi');
  const hodKpis = contextItems.filter((i) => i.kind === 'hod_kpi');
  const coverage = contextItems.filter((i) => i.kind === 'unit_coverage');

  // 1. Strict HOD KPI check (zero AI call, zero leak for members)
  if (/\bhod\b/.test(q) && /\b(kpi|kpis|target|targets|metric|metrics|goal|goals|score)\b/.test(q)) {
    if (profile.role === 'member' || hodKpis.length === 0) {
      return {
        lookupKind: 'hod_kpis',
        answer: SYNC_FALLBACK_MESSAGE,
        citedSourceIds: [],
        unanswered: true,
      };
    }
    const lines = hodKpis.map((item) => {
      const ref = sourceLookup[item.id];
      return `- ${ref?.detailTitle ?? item.label}: ${ref?.subtitle ?? ''}`;
    });
    return {
      lookupKind: 'hod_kpis',
      answer: `Here are the current HOD-level KPIs:\n${lines.join('\n')}`,
      citedSourceIds: hodKpis.map((i) => i.id),
      unanswered: false,
    };
  }

  // 2. Unassigned duties (leadership only)
  if (/^(which|what|any|show|list)?\s*(duties|units|roles|shifts)?.*(unassigned|missing|open duties|coverage)\b/.test(q)) {
    if (!isLeadershipRole(profile.role) || coverage.length === 0) {
      return {
        lookupKind: 'unassigned',
        answer: SYNC_FALLBACK_MESSAGE,
        citedSourceIds: [],
        unanswered: true,
      };
    }
    const cov = coverage[0];
    const ref = sourceLookup[cov.id];
    const bullets = ref?.detailBullets?.map((b) => `- ${b}`).join('\n') ?? cov.content;
    return {
      lookupKind: 'unassigned',
      answer: `Here is the latest duty coverage check:\n${bullets}`,
      citedSourceIds: [cov.id],
      unanswered: false,
    };
  }

  // 3. Who is packing what?
  if (/\bwho\b/.test(q) && /\b(pack|packing|bringing|gear)\b/.test(q)) {
    if (rosters.length === 0) return null;
    const lines = rosters.slice(0, 4).map((r) => {
      const ref = sourceLookup[r.id];
      const assignee = ref?.detailMeta.split('Assigned to ')[1] ?? 'Assigned member';
      const itemsPreview = ref?.detailBullets?.slice(0, 3).join(', ') ?? 'Items on roster';
      return `- ${assignee} (${ref?.subtitle ?? ''}): ${itemsPreview}`;
    });
    return {
      lookupKind: 'who_packing',
      answer: `Here is who is packing for the upcoming service:\n${lines.join('\n')}`,
      citedSourceIds: rosters.slice(0, 4).map((r) => r.id),
      unanswered: false,
    };
  }

  // 4. What should I pack?
  if (/\b(what should i pack|what am i packing|my packing|packing list|what to pack|what do i pack)\b/.test(q)) {
    const target = myRoster ?? rosters[0];
    if (!target) return null;
    const ref = sourceLookup[target.id];
    const bullets = ref?.detailBullets?.length
      ? ref.detailBullets.map((b) => `- ${b}`).join('\n')
      : '- No packing items listed yet';
    return {
      lookupKind: 'my_packing',
      answer: `For ${ref?.detailTitle ?? target.label}, here is your packing list:\n${bullets}\n\n${ref?.detailBody ?? ''}`,
      citedSourceIds: [target.id],
      unanswered: false,
    };
  }

  // 5. My duty / what am I doing this week?
  if (/\b(what am i doing|my duty|my duties|my role|my shift|assigned to me|what is my duty)\b/.test(q)) {
    if (!myRoster && tasks.length === 0) return null;
    const cited: string[] = [];
    const parts: string[] = [];
    if (myRoster) {
      const ref = sourceLookup[myRoster.id];
      cited.push(myRoster.id);
      parts.push(
        `You are scheduled as ${ref?.detailTitle ?? 'Team Member'} (${ref?.subtitle ?? ''}). ${ref?.detailBody ?? ''}`,
      );
    }
    if (tasks[0]) {
      const tRef = sourceLookup[tasks[0].id];
      cited.push(tasks[0].id);
      parts.push(`Checklist: ${tRef?.subtitle ?? 'Tasks ready on your Home screen'}.`);
    }
    return {
      lookupKind: 'my_duty',
      answer: parts.join('\n\n'),
      citedSourceIds: cited,
      unanswered: false,
    };
  }

  // 6. Setup time & location
  if (/\b(setup|set up)\b/.test(q) && /\b(when|where|time|venue|location|what time|saturday)\b/.test(q)) {
    const cited: string[] = [];
    const lines: string[] = [];
    const nextSvc =
      services.find((s) => sourceLookup[s.id]?.subtitle === 'Next upcoming service') ??
      services[0];
    if (nextSvc) {
      cited.push(nextSvc.id);
      lines.push(nextSvc.content);
    }
    if (myRoster) {
      const ref = sourceLookup[myRoster.id];
      cited.push(myRoster.id);
      lines.push(`Your setup details: ${ref?.detailBody ?? ''}`);
    }
    if (lines.length === 0) return null;
    return {
      lookupKind: 'setup',
      answer: lines.join('\n\n'),
      citedSourceIds: cited,
      unanswered: false,
    };
  }

  // 7. Next service time / schedule
  if (
    /\b(next service|service time|what time is (church|service|the experience|believer)|when is (the next service|the experience|believer|church|service))\b/.test(
      q,
    )
  ) {
    if (services.length === 0) return null;
    const nextSvc =
      services.find((s) => sourceLookup[s.id]?.subtitle === 'Next upcoming service') ??
      services[0];
    return {
      lookupKind: 'next_service',
      answer: nextSvc.content,
      citedSourceIds: [nextSvc.id],
      unanswered: false,
    };
  }

  // 8. My unit's KPIs
  if (/\b(my unit|unit'?s?|our)\b/.test(q) && /\b(kpi|kpis|target|targets|metric|metrics)\b/.test(q)) {
    if (unitKpis.length === 0) return null;
    const lines = unitKpis.slice(0, 4).map((item) => {
      const ref = sourceLookup[item.id];
      return `- ${ref?.detailTitle ?? item.label}: ${ref?.subtitle ?? ''}`;
    });
    return {
      lookupKind: 'unit_kpis',
      answer: `Here are your unit's active KPIs:\n${lines.join('\n')}`,
      citedSourceIds: unitKpis.slice(0, 4).map((i) => i.id),
      unanswered: false,
    };
  }

  return null;
}
