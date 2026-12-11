import type { User } from 'firebase/auth';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { CANONICAL_UNIT_SLUGS } from '../domain/permissions';
import {
  type ClassifiedSyncError,
  type SyncDiagnosticCheckResult,
  type SyncDiagnosticReport,
  type SyncFailureType,
  type SyncRequestLogEntry,
  type SyncStageTimings,
  SyncRequestLogStore,
  classifySyncError,
} from '../domain/syncDiagnostics';
import {
  DEFAULT_SYNC_DAILY_LIMIT,
  SYNC_ERROR_MESSAGE,
  SyncDailyRateLimiter,
  SyncResponseCache,
} from '../domain/syncRetrieval';
import {
  buildStructuredPreviewReply,
  structuredReplyToPlainText,
  tryStructuredInstantLookup,
} from '../domain/syncStructured';
import { db } from './firebase';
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
  SyncHistoryTurn,
  SyncQuotaStatus,
  SyncReplyBlock,
  SyncSourceRef,
  SyncStructuredReply,
  TaskItem,
  UserProfile,
} from '../types/synergy';

// Preview-only local cache & rate limiter (used ONLY when ?autostart=1 preview mode is active)
const previewCache = new SyncResponseCache();
const previewRateLimiter = new SyncDailyRateLimiter(DEFAULT_SYNC_DAILY_LIMIT);

// Client-side Sync request log store (captures instant, cache, stream, render timings & network errors)
const clientSyncLogStore = new SyncRequestLogStore(30);

const CLIENT_SYNC_FETCH_TIMEOUT_MS = 35_000;
const CLIENT_SYNC_FIRST_TOKEN_STALL_MS = 22_000;

export class SyncApiError extends Error {
  readonly type: SyncFailureType;
  readonly title: string;
  readonly friendlyMessage: string;
  readonly retryable: boolean;
  readonly httpStatus?: number;
  readonly rawDetail?: string;

  constructor(classified: ClassifiedSyncError, meta?: { httpStatus?: number; rawDetail?: string }) {
    super(classified.friendlyMessage);
    this.name = 'SyncApiError';
    this.type = classified.type;
    this.title = classified.title;
    this.friendlyMessage = classified.friendlyMessage;
    this.retryable = classified.retryable;
    this.httpStatus = meta?.httpStatus;
    this.rawDetail = meta?.rawDetail;
  }

  toClassified(): ClassifiedSyncError {
    return {
      type: this.type,
      title: this.title,
      friendlyMessage: this.friendlyMessage,
      retryable: this.retryable,
    };
  }
}

export function recordClientSyncLog(entry: SyncRequestLogEntry): void {
  clientSyncLogStore.add(entry);
}

export function getRecentClientSyncLogs(limitCount = 20): SyncRequestLogEntry[] {
  return clientSyncLogStore.list(limitCount);
}

export interface AskSyncResponse {
  structured: SyncStructuredReply;
  answer: string;
  citedSourceIds: string[];
  unanswered: boolean;
  cached: boolean;
  mode: 'instant' | 'cache' | 'stream';
  responseTimeMs: number;
  requestId?: string;
  timings: SyncStageTimings;
  quota: SyncQuotaStatus;
}

export function setPreviewSyncDailyLimit(nextLimit: number): void {
  previewRateLimiter.setLimit(nextLimit);
}

export async function fetchSyncQuota(params: {
  firebaseUser: User | null;
  profile: UserProfile;
  isPreviewMode: boolean;
  dailyLimitFallback: number;
}): Promise<SyncQuotaStatus> {
  const { firebaseUser, profile, isPreviewMode, dailyLimitFallback } = params;
  if (isPreviewMode || !firebaseUser) {
    previewRateLimiter.setLimit(dailyLimitFallback);
    return previewRateLimiter.getStatus(profile.uid);
  }

  try {
    const idToken = await firebaseUser.getIdToken();
    const resp = await fetch('/api/sync/quota', {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!resp.ok) {
      return {
        used: 0,
        limit: dailyLimitFallback,
        remaining: dailyLimitFallback,
        dateKey: '',
      };
    }
    const json = (await resp.json()) as { quota?: SyncQuotaStatus };
    return (
      json.quota ?? {
        used: 0,
        limit: dailyLimitFallback,
        remaining: dailyLimitFallback,
        dateKey: '',
      }
    );
  } catch {
    return {
      used: 0,
      limit: dailyLimitFallback,
      remaining: dailyLimitFallback,
      dateKey: '',
    };
  }
}

export async function syncAdminDailyLimitToServer(params: {
  firebaseUser: User | null;
  dailyLimitPerUser: number;
  isPreviewMode: boolean;
}): Promise<void> {
  const { firebaseUser, dailyLimitPerUser, isPreviewMode } = params;
  if (isPreviewMode || !firebaseUser) {
    previewRateLimiter.setLimit(dailyLimitPerUser);
    return;
  }
  const idToken = await firebaseUser.getIdToken();
  await fetch('/api/admin/sync-config', {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ dailyLimitPerUser }),
  });
}

function getPreviewDelayOverrideMs(): number {
  if (typeof window === 'undefined') return 0;
  const raw = new URLSearchParams(window.location.search).get('syncWaitMs');
  if (!raw) return 0;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, 10_000) : 0;
}

function getPreviewErrorOverride(): string | null {
  if (typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get('syncFail');
}

async function streamBlocksIncrementally(
  structured: SyncStructuredReply,
  onIntro?: (intro: string) => void,
  onBlock?: (block: SyncReplyBlock, index: number) => void,
): Promise<void> {
  if (structured.intro) {
    onIntro?.(structured.intro);
  }
  if (!onBlock || structured.blocks.length === 0) return;

  for (let i = 0; i < structured.blocks.length; i += 1) {
    if (i > 0) {
      await new Promise((r) => setTimeout(r, 48));
    }
    onBlock(structured.blocks[i], i);
  }
}

async function consumeStructuredSseStream(
  response: Response,
  dailyLimitFallback: number,
  startedAtMs: number,
  contextFetchMs: number,
  onIntro?: (intro: string) => void,
  onBlock?: (block: SyncReplyBlock, index: number) => void,
): Promise<AskSyncResponse> {
  const body = response.body;
  if (!body) {
    throw new SyncApiError(classifySyncError('Empty response stream body', response.status), {
      httpStatus: response.status,
      rawDetail: 'Missing response.body stream',
    });
  }

  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let receivedFirstEvent = false;
  let clientFirstTokenMs: number | null = null;

  const streamState: {
    intro: string;
    blocks: SyncReplyBlock[];
    donePayload: (Partial<AskSyncResponse> & {
      timings?: Partial<SyncStageTimings>;
      requestId?: string;
    }) | null;
    streamError: { message: string; errorType?: SyncFailureType; retryable?: boolean } | null;
  } = {
    intro: '',
    blocks: [],
    donePayload: null,
    streamError: null,
  };

  const processBlock = (rawBlock: string) => {
    const lines = rawBlock.split(/\r?\n/);
    let eventName = 'message';
    const dataLines: string[] = [];

    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }

    if (dataLines.length === 0) return;
    const rawData = dataLines.join('\n');
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawData) as Record<string, unknown>;
    } catch {
      return;
    }

    if (!receivedFirstEvent) {
      receivedFirstEvent = true;
      clientFirstTokenMs = Math.max(1, Math.round(performance.now() - startedAtMs));
    }

    if (eventName === 'intro') {
      const intro = typeof parsed.intro === 'string' ? parsed.intro : '';
      if (intro) {
        streamState.intro = intro;
        onIntro?.(intro);
      }
    } else if (eventName === 'block') {
      const block = parsed.block as SyncReplyBlock | undefined;
      const index =
        typeof parsed.index === 'number' ? parsed.index : streamState.blocks.length;
      if (block && typeof block === 'object' && typeof block.type === 'string') {
        streamState.blocks[index] = block;
        onBlock?.(block, index);
      }
    } else if (eventName === 'done') {
      streamState.donePayload = parsed as Partial<AskSyncResponse> & {
        timings?: Partial<SyncStageTimings>;
        requestId?: string;
      };
    } else if (eventName === 'error') {
      streamState.streamError = {
        message:
          typeof parsed.error === 'string' && parsed.error
            ? parsed.error
            : SYNC_ERROR_MESSAGE,
        errorType:
          typeof parsed.errorType === 'string'
            ? (parsed.errorType as SyncFailureType)
            : undefined,
        retryable:
          typeof parsed.retryable === 'boolean' ? parsed.retryable : true,
      };
    }
  };

  // Guard against streaming stalls before the first SSE event arrives
  const readWithStallGuard = async () => {
    if (receivedFirstEvent) {
      return reader.read();
    }
    let stallTimer: ReturnType<typeof setTimeout> | null = null;
    try {
      return await Promise.race([
        reader.read(),
        new Promise<never>((_, reject) => {
          stallTimer = setTimeout(() => {
            void reader.cancel().catch(() => {});
            reject(
              new SyncApiError(
                classifySyncError('Stream stalled before first token', 504),
                { httpStatus: 504, rawDetail: 'First-token stall timeout (22s)' },
              ),
            );
          }, CLIENT_SYNC_FIRST_TOKEN_STALL_MS);
        }),
      ]);
    } finally {
      if (stallTimer) clearTimeout(stallTimer);
    }
  };

  while (true) {
    const { value, done } = await readWithStallGuard();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let separatorIdx = buffer.indexOf('\n\n');
    while (separatorIdx !== -1) {
      const block = buffer.slice(0, separatorIdx).trim();
      buffer = buffer.slice(separatorIdx + 2);
      if (block) processBlock(block);
      separatorIdx = buffer.indexOf('\n\n');
    }
  }

  const tail = buffer.trim();
  if (tail) processBlock(tail);

  if (streamState.streamError) {
    const base = classifySyncError(streamState.streamError.message);
    throw new SyncApiError(
      {
        type: streamState.streamError.errorType ?? base.type,
        title: base.title,
        friendlyMessage: streamState.streamError.message || base.friendlyMessage,
        retryable: streamState.streamError.retryable ?? base.retryable,
      },
      { rawDetail: streamState.streamError.message },
    );
  }

  const parseStartMs = performance.now();
  const donePayload = streamState.donePayload;
  const fallbackStructured: SyncStructuredReply = {
    intro: streamState.intro || SYNC_ERROR_MESSAGE,
    blocks: streamState.blocks.filter(Boolean),
    followUps: [],
    clarification: null,
    citedSourceIds: Array.isArray(donePayload?.citedSourceIds)
      ? donePayload.citedSourceIds
      : [],
    unanswered: Boolean(donePayload?.unanswered),
  };

  const structured = donePayload?.structured ?? fallbackStructured;
  const finalAnswer = (
    donePayload?.answer ||
    structuredReplyToPlainText(structured) ||
    SYNC_ERROR_MESSAGE
  ).trim();
  const isCached = Boolean(donePayload?.cached);
  const clientParseMs = Math.max(0, Math.round(performance.now() - parseStartMs));
  const totalElapsedMs = Math.max(1, Math.round(performance.now() - startedAtMs));
  const serverTimings = donePayload?.timings;

  const timings: SyncStageTimings = {
    contextFetchMs: serverTimings?.contextFetchMs ?? contextFetchMs,
    modelCallMs: serverTimings?.modelCallMs ?? totalElapsedMs,
    firstTokenMs: serverTimings?.firstTokenMs ?? clientFirstTokenMs,
    parseMs: serverTimings?.parseMs ?? clientParseMs,
    renderMs: 0,
    totalMs: totalElapsedMs + contextFetchMs,
  };

  return {
    structured,
    answer: finalAnswer,
    citedSourceIds: structured.citedSourceIds,
    unanswered: structured.unanswered,
    cached: isCached,
    mode: isCached ? 'cache' : 'stream',
    responseTimeMs: totalElapsedMs,
    requestId: donePayload?.requestId,
    timings,
    quota: donePayload?.quota ?? {
      used: 0,
      limit: dailyLimitFallback,
      remaining: dailyLimitFallback,
      dateKey: '',
    },
  };
}

export async function askSyncAssistant(params: {
  question: string;
  profile: UserProfile;
  firebaseUser: User | null;
  isPreviewMode: boolean;
  dailyLimitFallback: number;
  currentQuota: SyncQuotaStatus;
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
  contextItems: SyncContextItem[];
  sourceLookup: Record<string, SyncSourceRef>;
  contextHash: string;
  contextFetchMs?: number;
  history: SyncHistoryTurn[];
  now?: Date;
  onIntro?: (intro: string) => void;
  onBlock?: (block: SyncReplyBlock, index: number) => void;
}): Promise<AskSyncResponse> {
  const {
    question,
    profile,
    firebaseUser,
    isPreviewMode,
    dailyLimitFallback,
    currentQuota,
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
    contextItems,
    sourceLookup,
    contextHash,
    contextFetchMs = 0,
    history,
    now = new Date(),
    onIntro,
    onBlock,
  } = params;

  const startedAtMs = performance.now();
  const safeHodKpis = profile.role === 'member' ? [] : hodKpis;

  // Test hook for verifying failure states & Retry in browser checks (?syncFail=timeout|network|offline|quota|api_key)
  const previewFailType = isPreviewMode ? getPreviewErrorOverride() : null;
  if (previewFailType) {
    const simulatedMessages: Record<string, { msg: string; status?: number }> = {
      timeout: { msg: 'Request timed out waiting for Sync response.', status: 504 },
      network: { msg: 'Failed to fetch /api/sync/ask (network interrupted)', status: 0 },
      offline: { msg: 'You appear to be offline.', status: 0 },
      quota: { msg: 'RESOURCE_EXHAUSTED: quota exceeded', status: 429 },
      api_key: { msg: 'GEMINI_API_KEY is missing on the server.', status: 403 },
      schema: { msg: 'Unterminated string in JSON at position 2184', status: 503 },
    };
    const sim = simulatedMessages[previewFailType] ?? simulatedMessages.network;
    throw new SyncApiError(classifySyncError(sim.msg, sim.status), {
      httpStatus: sim.status,
      rawDetail: sim.msg,
    });
  }

  // Offline check before firing network requests
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new SyncApiError(classifySyncError('You appear to be offline'), {
      rawDetail: 'navigator.onLine === false',
    });
  }

  // 1. Instant Zero-AI Structured Lookup for simple factual queries
  const instantStructured = tryStructuredInstantLookup({
    question,
    profile,
    units,
    services,
    rosterEntries,
    sops,
    rules,
    tasks,
    unitKpis,
    hodKpis: safeHodKpis,
    actionItems,
    myAuthoredActionItemIds,
    packingTemplates,
    contextItems,
    sourceLookup,
    now,
    hasHistory: history.length > 0,
  });

  if (instantStructured) {
    const parseMs = Math.max(1, Math.round(performance.now() - startedAtMs));
    return {
      structured: instantStructured,
      answer: structuredReplyToPlainText(instantStructured),
      citedSourceIds: instantStructured.citedSourceIds,
      unanswered: instantStructured.unanswered,
      cached: false,
      mode: 'instant',
      responseTimeMs: parseMs,
      timings: {
        contextFetchMs,
        modelCallMs: 0,
        firstTokenMs: parseMs,
        parseMs,
        renderMs: 0,
        totalMs: contextFetchMs + parseMs,
      },
      quota: currentQuota,
    };
  }

  // 2. Deterministic preview-only mode (?autostart=1) for SOP-guided & open questions
  if (isPreviewMode) {
    previewRateLimiter.setLimit(dailyLimitFallback);
    const cacheKey = SyncResponseCache.buildKey({
      uid: profile.uid,
      role: profile.role,
      unitId: profile.unitId,
      contextHash,
      question,
    });
    const waitOverride = getPreviewDelayOverrideMs();

    if (history.length === 0 && waitOverride === 0) {
      const hit = previewCache.get(cacheKey);
      if (hit?.structured) {
        const elapsed = Math.max(1, Math.round(performance.now() - startedAtMs));
        return {
          structured: hit.structured,
          answer: hit.answer,
          citedSourceIds: hit.citedSourceIds,
          unanswered: hit.unanswered,
          cached: true,
          mode: 'cache',
          responseTimeMs: elapsed,
          timings: {
            contextFetchMs,
            modelCallMs: 0,
            firstTokenMs: elapsed,
            parseMs: elapsed,
            renderMs: 0,
            totalMs: contextFetchMs + elapsed,
          },
          quota: previewRateLimiter.getStatus(profile.uid),
        };
      }
    }

    const quotaRes = previewRateLimiter.consume(profile.uid);
    if (!quotaRes.allowed) {
      const msg = `You've reached today's Sync message limit (${quotaRes.limit}/day). Try again tomorrow or browse SOPs & Rosters directly.`;
      throw new SyncApiError(classifySyncError(msg, 429), {
        httpStatus: 429,
        rawDetail: msg,
      });
    }

    const waitMs = waitOverride > 0 ? waitOverride : 180;
    await new Promise((r) => setTimeout(r, waitMs));

    const parseStart = performance.now();
    const structured = buildStructuredPreviewReply({
      question,
      profile,
      units,
      services,
      rosterEntries,
      sops,
      rules,
      tasks,
      unitKpis,
      hodKpis: safeHodKpis,
      actionItems,
      myAuthoredActionItemIds,
      packingTemplates,
      contextItems,
      sourceLookup,
      now,
      hasHistory: history.length > 0,
    });
    const parseMs = Math.max(1, Math.round(performance.now() - parseStart));

    await streamBlocksIncrementally(structured, onIntro, onBlock);

    const plainAnswer = structuredReplyToPlainText(structured);
    if (history.length === 0) {
      previewCache.set(cacheKey, {
        answer: plainAnswer,
        citedSourceIds: structured.citedSourceIds,
        unanswered: structured.unanswered,
        structured,
      });
    }

    const elapsed = Math.max(1, Math.round(performance.now() - startedAtMs));
    return {
      structured,
      answer: plainAnswer,
      citedSourceIds: structured.citedSourceIds,
      unanswered: structured.unanswered,
      cached: false,
      mode: 'stream',
      responseTimeMs: elapsed,
      timings: {
        contextFetchMs,
        modelCallMs: waitMs,
        firstTokenMs: waitMs,
        parseMs,
        renderMs: 0,
        totalMs: contextFetchMs + elapsed,
      },
      quota: {
        used: quotaRes.used,
        limit: quotaRes.limit,
        remaining: quotaRes.remaining,
        dateKey: quotaRes.dateKey,
      },
    };
  }

  // 3. Live signed-in user: stream structured blocks one by one from /api/sync/ask
  if (!firebaseUser) {
    throw new SyncApiError(
      classifySyncError('Please sign in with your Synergy Hub account to chat with Sync.', 401),
      { httpStatus: 401 },
    );
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), CLIENT_SYNC_FETCH_TIMEOUT_MS);

  let response: Response;
  try {
    const idToken = await firebaseUser.getIdToken();
    response = await fetch('/api/sync/ask', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
        Accept: 'text/event-stream, application/json',
      },
      body: JSON.stringify({
        question,
        userName: profile.displayName,
        unitId: profile.unitId,
        contextHash,
        contextFetchMs,
        contextItems,
        history,
        stream: true,
      }),
    });
  } catch (err) {
    clearTimeout(timeoutId);
    const rawMsg =
      err instanceof DOMException && err.name === 'AbortError'
        ? 'Request timed out waiting for Sync response.'
        : err instanceof Error
          ? err.message
          : 'Failed to fetch /api/sync/ask';
    throw new SyncApiError(classifySyncError(rawMsg), { rawDetail: rawMsg });
  }

  try {
    const contentType = response.headers.get('content-type') ?? '';
    if (response.ok && contentType.includes('text/event-stream')) {
      return await consumeStructuredSseStream(
        response,
        dailyLimitFallback,
        startedAtMs,
        contextFetchMs,
        onIntro,
        onBlock,
      );
    }

    const data = (await response.json().catch(() => ({}))) as Partial<AskSyncResponse> & {
      error?: string;
      errorType?: SyncFailureType;
      retryable?: boolean;
      timings?: Partial<SyncStageTimings>;
      requestId?: string;
    };

    if (!response.ok) {
      const rawMsg = data.error || `HTTP ${response.status}`;
      const base = classifySyncError(rawMsg, response.status);
      throw new SyncApiError(
        {
          type: data.errorType ?? base.type,
          title: base.title,
          friendlyMessage: data.error || base.friendlyMessage,
          retryable: typeof data.retryable === 'boolean' ? data.retryable : base.retryable,
        },
        { httpStatus: response.status, rawDetail: rawMsg },
      );
    }

    const parseStartMs = performance.now();
    const fallbackStructured: SyncStructuredReply = data.structured ?? {
      intro: data.answer || SYNC_ERROR_MESSAGE,
      blocks: [],
      followUps: [],
      clarification: null,
      citedSourceIds: Array.isArray(data.citedSourceIds) ? data.citedSourceIds : [],
      unanswered: Boolean(data.unanswered),
    };

    await streamBlocksIncrementally(fallbackStructured, onIntro, onBlock);

    const clientParseMs = Math.max(0, Math.round(performance.now() - parseStartMs));
    const totalElapsedMs = Math.max(1, Math.round(performance.now() - startedAtMs));
    const serverTimings = data.timings;

    return {
      structured: fallbackStructured,
      answer: data.answer || structuredReplyToPlainText(fallbackStructured),
      citedSourceIds: fallbackStructured.citedSourceIds,
      unanswered: fallbackStructured.unanswered,
      cached: Boolean(data.cached),
      mode: data.cached ? 'cache' : 'stream',
      responseTimeMs: totalElapsedMs,
      requestId: data.requestId,
      timings: {
        contextFetchMs: serverTimings?.contextFetchMs ?? contextFetchMs,
        modelCallMs: serverTimings?.modelCallMs ?? totalElapsedMs,
        firstTokenMs: serverTimings?.firstTokenMs ?? totalElapsedMs,
        parseMs: serverTimings?.parseMs ?? clientParseMs,
        renderMs: 0,
        totalMs: totalElapsedMs + contextFetchMs,
      },
      quota: data.quota ?? {
        used: 0,
        limit: dailyLimitFallback,
        remaining: dailyLimitFallback,
        dateKey: '',
      },
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Verifies browser-side Firestore context readability for the signed-in user
 * using the exact rule-scoped queries used by AuthContext.
 */
async function runBrowserFirestoreContextCheck(
  profile: UserProfile,
): Promise<SyncDiagnosticCheckResult> {
  const t0 = performance.now();
  const perCollection: Record<
    string,
    { ok: boolean; count?: number; durationMs: number; error?: string }
  > = {};
  const failures: string[] = [];

  const isGlobalLeader = profile.role === 'admin' || profile.role === 'hod';
  const unitFilter = isGlobalLeader
    ? [...CANONICAL_UNIT_SLUGS]
    : profile.unitId
      ? [profile.unitId]
      : [...CANONICAL_UNIT_SLUGS];

  const queriesToRun = [
    {
      name: 'rosterEntries',
      q: query(collection(db, 'rosterEntries'), where('unitId', 'in', unitFilter), limit(5)),
    },
    {
      name: 'sops',
      q: query(collection(db, 'sops'), where('unitId', 'in', ['all', ...unitFilter]), limit(5)),
    },
    {
      name: 'rules',
      q: isGlobalLeader
        ? query(collection(db, 'rules'), where('isActive', 'in', [true, false]), limit(5))
        : query(collection(db, 'rules'), where('isActive', '==', true), limit(5)),
    },
    {
      name: 'services',
      q: isGlobalLeader
        ? query(collection(db, 'services'), where('isActive', 'in', [true, false]), limit(5))
        : query(collection(db, 'services'), where('isActive', '==', true), limit(5)),
    },
  ];

  await Promise.all(
    queriesToRun.map(async (item) => {
      const colStart = performance.now();
      try {
        const snap = await getDocs(item.q);
        perCollection[item.name] = {
          ok: true,
          count: snap.size,
          durationMs: Math.max(1, Math.round(performance.now() - colStart)),
        };
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        perCollection[item.name] = {
          ok: false,
          durationMs: Math.max(1, Math.round(performance.now() - colStart)),
          error: errMsg,
        };
        failures.push(`${item.name}: ${errMsg}`);
      }
    }),
  );

  return {
    id: 'c',
    label: 'c. Signed-in user Firestore context fetch (roster, SOPs, rules, schedule)',
    status: failures.length === 0 ? 'pass' : 'fail',
    durationMs: Math.max(1, Math.round(performance.now() - t0)),
    summary:
      failures.length === 0
        ? 'All 4 Firestore collections (rosterEntries, sops, rules, services) fetched cleanly via client SDK.'
        : `${failures.length} of 4 Firestore collections blocked or failed.`,
    errorText: failures.length > 0 ? failures.join(' | ') : undefined,
    details: { perCollection, checkedVia: 'browser-firestore-sdk' },
  };
}

/**
 * Temporary Admin-only Sync diagnostic runner (checks a–f in order).
 */
export async function runAdminSyncDiagnostics(params: {
  firebaseUser: User | null;
  profile: UserProfile;
  isPreviewMode: boolean;
}): Promise<SyncDiagnosticReport> {
  const { firebaseUser, profile, isPreviewMode } = params;
  if (profile.role !== 'admin') {
    throw new Error('Admin access required to run Sync diagnostics.');
  }

  // Browser-side secret exposure guard for check (a)
  const viteEnv = (import.meta as unknown as { env?: Record<string, unknown> }).env ?? {};
  const leakedInBrowser = Boolean(
    viteEnv.VITE_GEMINI_API_KEY || viteEnv.GEMINI_API_KEY,
  );

  if (isPreviewMode || !firebaseUser) {
    // Preview mode cannot call Firebase-authenticated admin server endpoints without a real ID token.
    // Still check browser secret isolation + server health + client logs honestly without faking live Gemini passes.
    const t0 = performance.now();
    let serverReachable = false;
    let healthError: string | undefined;
    try {
      const h = await fetch('/api/health');
      serverReachable = h.ok;
      if (!h.ok) healthError = `HTTP ${h.status} from /api/health`;
    } catch (err) {
      healthError = err instanceof Error ? err.message : String(err);
    }
    const healthMs = Math.max(1, Math.round(performance.now() - t0));
    const clientSummary = clientSyncLogStore.getErrorSummary();
    const clientErrLines = [
      ...clientSummary.quotaOrRateLimitErrors.map((e) => `[quota/rate-limit] ${e.errorMessage}`),
      ...clientSummary.networkOrCorsErrors.map((e) => `[network/cors] ${e.errorMessage}`),
      ...clientSummary.otherErrors.map((e) => `[${e.errorType || 'error'}] ${e.errorMessage}`),
    ];

    const previewNote =
      'Preview mode active (no signed-in Firebase Admin ID token). Sign in with your Admin Google account to execute live server Gemini & Firestore probes.';

    const checks: SyncDiagnosticCheckResult[] = [
      {
        id: 'a',
        label: 'a. Server Gemini API key & tiny test call',
        status: leakedInBrowser ? 'fail' : 'fail',
        durationMs: healthMs,
        summary: leakedInBrowser
          ? 'GEMINI_API_KEY is exposed in browser env!'
          : serverReachable
            ? 'API key is NOT exposed in browser. Sign in as Admin to run live server test call.'
            : 'Server health probe failed.',
        errorText: leakedInBrowser
          ? 'Client bundle exposes VITE_GEMINI_API_KEY or GEMINI_API_KEY.'
          : healthError ?? previewNote,
        details: { browserKeyExposed: leakedInBrowser, serverReachable },
      },
      {
        id: 'b',
        label: 'b. Model name valid & list available models',
        status: 'fail',
        durationMs: 1,
        summary: 'Requires signed-in Admin ID token to call /api/admin/sync-diagnostics.',
        errorText: previewNote,
      },
      {
        id: 'c',
        label: 'c. Signed-in user Firestore context fetch (roster, SOPs, rules, schedule)',
        status: 'fail',
        durationMs: 1,
        summary: 'Requires signed-in Firebase Auth session to test live Firestore rules.',
        errorText: previewNote,
      },
      {
        id: 'd',
        label: 'd. Structured-output JSON schema validation',
        status: 'fail',
        durationMs: 1,
        summary: 'Requires signed-in Admin ID token to call live schema validation.',
        errorText: previewNote,
      },
      {
        id: 'e',
        label: 'e. Streaming first-token & completion check',
        status: 'fail',
        durationMs: 1,
        summary: 'Requires signed-in Admin ID token to test live streaming.',
        errorText: previewNote,
      },
      {
        id: 'f',
        label: 'f. Quota, rate-limit, CORS & network log audit',
        status: clientSummary.errorCount > 0 ? 'fail' : 'pass',
        durationMs: 1,
        summary:
          clientSummary.errorCount > 0
            ? `Found ${clientSummary.errorCount} client Sync error(s) in this session.`
            : `No client quota, rate-limit, CORS, or network errors (${clientSummary.totalLogged} local request(s) logged).`,
        errorText: clientErrLines.length > 0 ? clientErrLines.slice(0, 5).join(' | ') : undefined,
      },
    ];

    return {
      ranAt: new Date().toISOString(),
      configuredModel: 'gemini-3.5-flash-lite',
      configuredThinkingLevel: 'LOW',
      allPassed: false,
      checks,
      recentLogs: clientSyncLogStore.list(20),
    };
  }

  // Live signed-in Admin: run server checks (a-f) AND browser Firestore SDK check (c) in parallel
  const idToken = await firebaseUser.getIdToken();
  const [serverResp, browserCheckC] = await Promise.all([
    fetch('/api/admin/sync-diagnostics', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
    }),
    runBrowserFirestoreContextCheck(profile),
  ]);

  if (!serverResp.ok) {
    const errBody = (await serverResp.json().catch(() => ({}))) as { error?: string };
    throw new Error(
      errBody.error || `Diagnostics endpoint returned HTTP ${serverResp.status}.`,
    );
  }

  const serverReport = (await serverResp.json()) as SyncDiagnosticReport;
  const clientSummary = clientSyncLogStore.getErrorSummary();

  const mergedChecks: SyncDiagnosticCheckResult[] = serverReport.checks.map((chk) => {
    if (chk.id === 'a' && leakedInBrowser) {
      return {
        ...chk,
        status: 'fail',
        summary: 'Security failure: Gemini API key is exposed in browser env.',
        errorText: 'Remove VITE_GEMINI_API_KEY / GEMINI_API_KEY from client environment.',
        details: { ...(chk.details ?? {}), browserKeyExposed: true },
      };
    }
    if (chk.id === 'a') {
      return {
        ...chk,
        summary: `${chk.summary} Not exposed in browser.`,
        details: { ...(chk.details ?? {}), browserKeyExposed: false },
      };
    }
    if (chk.id === 'c') {
      // Combine browser Firestore SDK verification with server REST verification
      const bothOk = chk.status === 'pass' && browserCheckC.status === 'pass';
      const combinedError = [browserCheckC.errorText, chk.errorText]
        .filter(Boolean)
        .join(' | ');
      return {
        ...browserCheckC,
        status: bothOk ? 'pass' : 'fail',
        summary: bothOk
          ? browserCheckC.summary
          : browserCheckC.status === 'fail'
            ? browserCheckC.summary
            : chk.summary,
        errorText: combinedError || undefined,
        details: {
          browserSdk: browserCheckC.details?.perCollection,
          serverRest: chk.details?.perCollection,
        },
      };
    }
    if (chk.id === 'f' && clientSummary.errorCount > 0) {
      const clientErrs = [
        ...clientSummary.quotaOrRateLimitErrors.map((e) => `[client quota] ${e.errorMessage}`),
        ...clientSummary.networkOrCorsErrors.map((e) => `[client network/cors] ${e.errorMessage}`),
        ...clientSummary.otherErrors.map((e) => `[client ${e.errorType}] ${e.errorMessage}`),
      ];
      return {
        ...chk,
        status: 'fail',
        summary: `${chk.summary} Also found ${clientSummary.errorCount} browser-side error(s).`,
        errorText: [chk.errorText, ...clientErrs].filter(Boolean).slice(0, 6).join(' | '),
      };
    }
    return chk;
  });

  // Merge server & client timing logs, newest first
  const combinedLogs = [...clientSyncLogStore.list(15), ...(serverReport.recentLogs ?? [])]
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .slice(0, 25);

  return {
    ...serverReport,
    allPassed: mergedChecks.every((c) => c.status === 'pass'),
    checks: mergedChecks,
    recentLogs: combinedLogs,
  };
}
