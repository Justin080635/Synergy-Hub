import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SyncRequestLogStore,
  classifySyncError,
  formatSyncTimingLine,
} from './syncDiagnostics';

test('classifySyncError maps every Sync failure category to a friendly retryable/non-retryable message', () => {
  const apiKeyErr = classifySyncError('API_KEY_INVALID: bad key', 403);
  assert.equal(apiKeyErr.type, 'api_key');
  assert.equal(apiKeyErr.retryable, false);

  const modelErr = classifySyncError('models/foo is NOT_FOUND', 404);
  assert.equal(modelErr.type, 'model_unavailable');
  assert.equal(modelErr.retryable, true);

  const quotaErr = classifySyncError('RESOURCE_EXHAUSTED: quota exceeded', 429);
  assert.equal(quotaErr.type, 'quota_exceeded');
  assert.equal(quotaErr.retryable, true);

  const dailyLimitErr = classifySyncError(
    "You've reached today's Sync message limit (30/day).",
    429,
  );
  assert.equal(dailyLimitErr.type, 'rate_limit');
  assert.equal(dailyLimitErr.retryable, false);

  const timeoutErr = classifySyncError('AbortError: Request timed out waiting for first token');
  assert.equal(timeoutErr.type, 'timeout');
  assert.equal(timeoutErr.retryable, true);

  const parseErr = classifySyncError('Unterminated string in JSON at position 65640');
  assert.equal(parseErr.type, 'schema_parse');
  assert.equal(parseErr.retryable, true);

  const authErr = classifySyncError('Authentication token expired or invalid.', 401);
  assert.equal(authErr.type, 'auth');
  assert.equal(authErr.retryable, true);

  const networkErr = classifySyncError('TypeError: Failed to fetch');
  assert.equal(networkErr.type, 'network');
  assert.equal(networkErr.retryable, true);

  const offlineErr = classifySyncError('You appear to be offline');
  assert.equal(offlineErr.type, 'offline');
  assert.equal(offlineErr.retryable, true);
});

test('SyncRequestLogStore caps history and categorizes quota, network/CORS, and other errors', () => {
  const store = new SyncRequestLogStore(5);
  store.add({
    id: 'r1',
    timestamp: '2026-12-08T10:00:00Z',
    source: 'server',
    mode: 'stream',
    ok: true,
    timings: { contextFetchMs: 12, modelCallMs: 1100, parseMs: 4, totalMs: 1116 },
  });
  store.add({
    id: 'r2',
    timestamp: '2026-12-08T10:01:00Z',
    source: 'server',
    mode: 'error',
    ok: false,
    httpStatus: 429,
    errorType: 'quota_exceeded',
    errorMessage: 'RESOURCE_EXHAUSTED',
    timings: { totalMs: 450 },
  });
  store.add({
    id: 'r3',
    timestamp: '2026-12-08T10:02:00Z',
    source: 'client',
    mode: 'error',
    ok: false,
    errorType: 'network',
    errorMessage: 'CORS policy blocked request',
    timings: { totalMs: 220 },
  });

  const summary = store.getErrorSummary();
  assert.equal(summary.totalLogged, 3);
  assert.equal(summary.errorCount, 2);
  assert.equal(summary.quotaOrRateLimitErrors.length, 1);
  assert.equal(summary.networkOrCorsErrors.length, 1);
  assert.equal(summary.otherErrors.length, 0);
});

test('formatSyncTimingLine includes context, firstToken, model, parse, render, and total stages', () => {
  const line = formatSyncTimingLine(
    'sync-123',
    {
      contextFetchMs: 14,
      firstTokenMs: 850,
      modelCallMs: 1240,
      parseMs: 6,
      renderMs: 18,
      totalMs: 1278,
    },
    { mode: 'stream', model: 'gemini-3.1-flash-lite', ok: true },
  );
  assert.match(line, /context=14ms/);
  assert.match(line, /firstToken=850ms/);
  assert.match(line, /model=1240ms/);
  assert.match(line, /parse=6ms/);
  assert.match(line, /render=18ms/);
  assert.match(line, /total=1278ms/);
});
