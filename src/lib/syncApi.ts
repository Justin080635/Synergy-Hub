import type { User } from 'firebase/auth';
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
import type {
  KpiRecord,
  MinistryUnit,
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

export interface AskSyncResponse {
  structured: SyncStructuredReply;
  answer: string;
  citedSourceIds: string[];
  unanswered: boolean;
  cached: boolean;
  mode: 'instant' | 'cache' | 'stream';
  responseTimeMs: number;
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
  onIntro?: (intro: string) => void,
  onBlock?: (block: SyncReplyBlock, index: number) => void,
): Promise<AskSyncResponse> {
  const body = response.body;
  if (!body) {
    throw new Error(SYNC_ERROR_MESSAGE);
  }

  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const streamState: {
    intro: string;
    blocks: SyncReplyBlock[];
    donePayload: Partial<AskSyncResponse> | null;
    streamError: string | null;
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
      streamState.donePayload = parsed as Partial<AskSyncResponse>;
    } else if (eventName === 'error') {
      streamState.streamError =
        typeof parsed.error === 'string' && parsed.error
          ? parsed.error
          : SYNC_ERROR_MESSAGE;
    }
  };

  while (true) {
    const { value, done } = await reader.read();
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
    throw new Error(streamState.streamError);
  }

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

  return {
    structured,
    answer: finalAnswer,
    citedSourceIds: structured.citedSourceIds,
    unanswered: structured.unanswered,
    cached: isCached,
    mode: isCached ? 'cache' : 'stream',
    responseTimeMs: Math.max(1, Math.round(performance.now() - startedAtMs)),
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
  contextItems: SyncContextItem[];
  sourceLookup: Record<string, SyncSourceRef>;
  contextHash: string;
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
    contextItems,
    sourceLookup,
    contextHash,
    history,
    now = new Date(),
    onIntro,
    onBlock,
  } = params;

  const startedAtMs = performance.now();
  const safeHodKpis = profile.role === 'member' ? [] : hodKpis;

  // 1. Instant Zero-AI Structured Lookup for simple factual queries
  // (packing, setup time, my duty, who is packing, unit/HOD KPIs, contact, ambiguous setup clarification)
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
    contextItems,
    sourceLookup,
    now,
    hasHistory: history.length > 0,
  });

  if (instantStructured) {
    return {
      structured: instantStructured,
      answer: structuredReplyToPlainText(instantStructured),
      citedSourceIds: instantStructured.citedSourceIds,
      unanswered: instantStructured.unanswered,
      cached: false,
      mode: 'instant',
      responseTimeMs: Math.max(1, Math.round(performance.now() - startedAtMs)),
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
        return {
          structured: hit.structured,
          answer: hit.answer,
          citedSourceIds: hit.citedSourceIds,
          unanswered: hit.unanswered,
          cached: true,
          mode: 'cache',
          responseTimeMs: Math.max(1, Math.round(performance.now() - startedAtMs)),
          quota: previewRateLimiter.getStatus(profile.uid),
        };
      }
    }

    const quotaRes = previewRateLimiter.consume(profile.uid);
    if (!quotaRes.allowed) {
      throw new Error(
        `You've reached today's Sync message limit (${quotaRes.limit}/day). Try again tomorrow or browse SOPs & Rosters directly.`,
      );
    }

    const waitMs = waitOverride > 0 ? waitOverride : 180;
    await new Promise((r) => setTimeout(r, waitMs));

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
      contextItems,
      sourceLookup,
      now,
      hasHistory: history.length > 0,
    });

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

    return {
      structured,
      answer: plainAnswer,
      citedSourceIds: structured.citedSourceIds,
      unanswered: structured.unanswered,
      cached: false,
      mode: 'stream',
      responseTimeMs: Math.max(1, Math.round(performance.now() - startedAtMs)),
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
    throw new Error('Please sign in with your Synergy Hub account to chat with Sync.');
  }

  let response: Response;
  try {
    const idToken = await firebaseUser.getIdToken();
    response = await fetch('/api/sync/ask', {
      method: 'POST',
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
        contextItems,
        history,
        stream: true,
      }),
    });
  } catch {
    throw new Error(SYNC_ERROR_MESSAGE);
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (response.ok && contentType.includes('text/event-stream')) {
    return consumeStructuredSseStream(
      response,
      dailyLimitFallback,
      startedAtMs,
      onIntro,
      onBlock,
    );
  }

  const data = (await response.json().catch(() => ({}))) as Partial<AskSyncResponse> & {
    error?: string;
  };

  if (!response.ok) {
    throw new Error(data.error || SYNC_ERROR_MESSAGE);
  }

  const fallbackStructured: SyncStructuredReply = data.structured ?? {
    intro: data.answer || SYNC_ERROR_MESSAGE,
    blocks: [],
    followUps: [],
    clarification: null,
    citedSourceIds: Array.isArray(data.citedSourceIds) ? data.citedSourceIds : [],
    unanswered: Boolean(data.unanswered),
  };

  await streamBlocksIncrementally(fallbackStructured, onIntro, onBlock);

  return {
    structured: fallbackStructured,
    answer: data.answer || structuredReplyToPlainText(fallbackStructured),
    citedSourceIds: fallbackStructured.citedSourceIds,
    unanswered: fallbackStructured.unanswered,
    cached: Boolean(data.cached),
    mode: data.cached ? 'cache' : 'stream',
    responseTimeMs: Math.max(1, Math.round(performance.now() - startedAtMs)),
    quota: data.quota ?? {
      used: 0,
      limit: dailyLimitFallback,
      remaining: dailyLimitFallback,
      dateKey: '',
    },
  };
}
