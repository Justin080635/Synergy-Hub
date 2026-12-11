export type SyncFailureType =
  | 'api_key'
  | 'model_unavailable'
  | 'quota_exceeded'
  | 'rate_limit'
  | 'timeout'
  | 'schema_parse'
  | 'auth'
  | 'offline'
  | 'network'
  | 'unknown';

export interface ClassifiedSyncError {
  type: SyncFailureType;
  title: string;
  friendlyMessage: string;
  retryable: boolean;
}

export interface SyncStageTimings {
  contextFetchMs: number;
  modelCallMs: number;
  firstTokenMs: number | null;
  parseMs: number;
  renderMs: number;
  totalMs: number;
}

export interface SyncRequestLogEntry {
  id: string;
  timestamp: string;
  source: 'server' | 'client';
  userRole?: string;
  model?: string;
  mode: 'instant' | 'cache' | 'stream' | 'json' | 'error';
  ok: boolean;
  httpStatus?: number;
  errorType?: SyncFailureType;
  errorMessage?: string;
  timings: Partial<SyncStageTimings>;
}

export type SyncDiagnosticCheckId = 'a' | 'b' | 'c' | 'd' | 'e' | 'f';

export interface SyncDiagnosticCheckResult {
  id: SyncDiagnosticCheckId;
  label: string;
  status: 'pass' | 'fail';
  durationMs: number;
  summary: string;
  errorText?: string;
  details?: Record<string, unknown>;
}

export interface SyncDiagnosticReport {
  ranAt: string;
  configuredModel: string;
  configuredThinkingLevel: string;
  allPassed: boolean;
  checks: SyncDiagnosticCheckResult[];
  recentLogs: SyncRequestLogEntry[];
}

/**
 * Maps raw Gemini / HTTP / network / parse errors into a specific failure type
 * and a warm, plain-language message for the Sync chat UI (never leaking secrets).
 */
export function classifySyncError(
  rawMessage: string,
  httpStatus?: number,
): ClassifiedSyncError {
  const msg = (rawMessage || '').trim();
  const lower = msg.toLowerCase();

  if (
    lower.includes('offline') ||
    lower.includes('internet_disconnected') ||
    lower.includes('you appear to be offline')
  ) {
    return {
      type: 'offline',
      title: 'You appear to be offline',
      friendlyMessage:
        'Sync needs an internet connection to answer new questions. Reconnect and tap Retry, or browse your saved SOPs and roster.',
      retryable: true,
    };
  }

  if (
    httpStatus === 401 ||
    lower.includes('please sign in') ||
    lower.includes('authentication token') ||
    lower.includes('session expired') ||
    lower.includes('verified email required')
  ) {
    return {
      type: 'auth',
      title: 'Sign-in refresh needed',
      friendlyMessage:
        'Your Synergy Hub sign-in session needs a quick refresh. Refresh the page or sign in again, then retry.',
      retryable: true,
    };
  }

  if (
    (lower.includes('daily') || lower.includes("today's") || lower.includes('message limit')) &&
    lower.includes('limit')
  ) {
    return {
      type: 'rate_limit',
      title: 'Daily Sync limit reached',
      friendlyMessage:
        msg ||
        "You've reached today's Sync message limit. Try again tomorrow or browse SOPs and rosters directly.",
      retryable: false,
    };
  }

  if (
    lower.includes('gemini_api_key') ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied') ||
    httpStatus === 403
  ) {
    return {
      type: 'api_key',
      title: 'Sync service configuration issue',
      friendlyMessage:
        'Sync cannot reach the AI service because the server API key is missing or invalid. Please ask an Admin to check Settings > Secrets.',
      retryable: false,
    };
  }

  if (
    httpStatus === 404 ||
    lower.includes('not_found') ||
    lower.includes('model is not found') ||
    lower.includes('not supported for generatecontent')
  ) {
    return {
      type: 'model_unavailable',
      title: 'AI model temporarily unavailable',
      friendlyMessage:
        'The configured Sync AI model could not be reached. Please ask an Admin to run Sync Diagnostics.',
      retryable: true,
    };
  }

  if (
    httpStatus === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('too many requests')
  ) {
    return {
      type: 'quota_exceeded',
      title: 'Sync is busy right now',
      friendlyMessage:
        'Sync hit a temporary usage limit. Wait a few seconds and tap Retry.',
      retryable: true,
    };
  }

  if (
    httpStatus === 504 ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('aborterror') ||
    lower.includes('aborted') ||
    lower.includes('stalled before')
  ) {
    return {
      type: 'timeout',
      title: 'Sync took too long to respond',
      friendlyMessage:
        'The answer took longer than expected, so we stopped waiting. Tap Retry to try again.',
      retryable: true,
    };
  }

  if (
    lower.includes('unterminated string') ||
    lower.includes('unexpected token') ||
    lower.includes('json') ||
    lower.includes('schema') ||
    lower.includes('runaway_output')
  ) {
    return {
      type: 'schema_parse',
      title: 'Sync returned an incomplete answer',
      friendlyMessage:
        'The response got cut off before finishing. Tap Retry to ask Sync again.',
      retryable: true,
    };
  }

  if (
    httpStatus === 503 ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded')
  ) {
    return {
      type: 'model_unavailable',
      title: 'Sync is experiencing high demand',
      friendlyMessage:
        'The AI service is momentarily busy. Give it a second and tap Retry.',
      retryable: true,
    };
  }

  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('load failed') ||
    lower.includes('cors') ||
    lower.includes('econnreset') ||
    lower.includes('enotfound')
  ) {
    return {
      type: 'network',
      title: 'Connection interrupted',
      friendlyMessage:
        'We lost connection while talking to Sync. Check your signal and tap Retry.',
      retryable: true,
    };
  }

  return {
    type: 'unknown',
    title: 'Sync hit a quick snag',
    friendlyMessage:
      'Sync could not finish that answer right now. Tap Retry, or check SOPs and Rosters directly.',
    retryable: true,
  };
}

/**
 * Bounded in-memory ring buffer for Sync request logs & timing telemetry.
 */
export class SyncRequestLogStore {
  private readonly maxEntries: number;
  private entries: SyncRequestLogEntry[] = [];

  constructor(maxEntries = 50) {
    this.maxEntries = Math.max(5, maxEntries);
  }

  add(entry: SyncRequestLogEntry): void {
    this.entries.unshift(entry);
    if (this.entries.length > this.maxEntries) {
      this.entries.length = this.maxEntries;
    }
  }

  list(limitCount = 25): SyncRequestLogEntry[] {
    return this.entries.slice(0, Math.max(1, limitCount));
  }

  getErrorSummary(): {
    totalLogged: number;
    errorCount: number;
    quotaOrRateLimitErrors: SyncRequestLogEntry[];
    networkOrCorsErrors: SyncRequestLogEntry[];
    otherErrors: SyncRequestLogEntry[];
  } {
    const errors = this.entries.filter((e) => !e.ok);
    const quotaOrRateLimitErrors = errors.filter(
      (e) =>
        e.errorType === 'quota_exceeded' ||
        e.errorType === 'rate_limit' ||
        e.httpStatus === 429,
    );
    const networkOrCorsErrors = errors.filter(
      (e) =>
        e.errorType === 'network' ||
        e.errorType === 'timeout' ||
        e.errorType === 'offline' ||
        (e.errorMessage ?? '').toLowerCase().includes('cors'),
    );
    const otherErrors = errors.filter(
      (e) =>
        !quotaOrRateLimitErrors.includes(e) && !networkOrCorsErrors.includes(e),
    );
    return {
      totalLogged: this.entries.length,
      errorCount: errors.length,
      quotaOrRateLimitErrors,
      networkOrCorsErrors,
      otherErrors,
    };
  }

  clear(): void {
    this.entries = [];
  }
}

export function formatSyncTimingLine(
  reqId: string,
  timings: Partial<SyncStageTimings>,
  meta?: { mode?: string; model?: string; ok?: boolean; errorType?: string },
): string {
  const parts = [
    `[Sync Timing ${reqId}]`,
    meta?.mode ? `mode=${meta.mode}` : null,
    meta?.model ? `model=${meta.model}` : null,
    typeof timings.contextFetchMs === 'number'
      ? `context=${timings.contextFetchMs}ms`
      : null,
    typeof timings.firstTokenMs === 'number'
      ? `firstToken=${timings.firstTokenMs}ms`
      : null,
    typeof timings.modelCallMs === 'number'
      ? `model=${timings.modelCallMs}ms`
      : null,
    typeof timings.parseMs === 'number' ? `parse=${timings.parseMs}ms` : null,
    typeof timings.renderMs === 'number' ? `render=${timings.renderMs}ms` : null,
    typeof timings.totalMs === 'number' ? `total=${timings.totalMs}ms` : null,
    meta?.ok === false ? `error=${meta.errorType || 'unknown'}` : 'ok=true',
  ].filter(Boolean);
  return parts.join(' | ');
}
