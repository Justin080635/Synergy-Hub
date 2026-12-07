import test from 'node:test';
import assert from 'node:assert/strict';
import { UNIT_THEMES, UNIT_THEME_LIST, getUnitTheme } from './unitThemes';
import { DEFAULT_MINISTRY_CONTENT } from './onboarding';
import {
  clearWorkspaceCache,
  getCachedWorkspace,
  isWorkspaceCacheStale,
  setCachedWorkspace,
  type WorkspaceCacheSnapshot,
} from './workspaceCache';

test('UNIT_THEMES defines all 4 units with exact hero lines', () => {
  assert.equal(UNIT_THEME_LIST.length, 4);
  assert.equal(UNIT_THEMES.console.heroLine, 'Dialled in. Every channel.');
  assert.equal(
    UNIT_THEMES['maintenance-electrical'].heroLine,
    'Powered up. Always on.',
  );
  assert.equal(UNIT_THEMES['audio-editing'].heroLine, 'Cut clean. Mix smooth.');
  assert.equal(UNIT_THEMES['quality-control'].heroLine, 'Checked. Trusted.');
});

test('getUnitTheme returns null for unknown or empty unit IDs', () => {
  assert.equal(getUnitTheme(''), null);
  assert.equal(getUnitTheme(null), null);
  assert.equal(getUnitTheme('all'), null);
  assert.equal(getUnitTheme('console')?.id, 'console');
});

test('workspace SWR cache stores, serves immediately, and detects staleness cleanly', () => {
  clearWorkspaceCache();

  const snapshot: WorkspaceCacheSnapshot = {
    uid: 'user-1',
    role: 'member',
    unitId: 'console',
    updatedAtMs: 1_000,
    units: [],
    unitsInitializedInDb: true,
    services: [],
    servicesInitializedInDb: true,
    directory: [],
    invites: [],
    rosterEntries: [],
    sops: [],
    rules: [],
    tasks: [],
    unitKpis: [],
    hodKpis: [],
    syncDailyLimit: 30,
    syncFeedback: [],
    syncUnanswered: [],
    ministryContent: DEFAULT_MINISTRY_CONTENT,
  };

  setCachedWorkspace(snapshot);

  const hit = getCachedWorkspace('user-1', 'member', 'console');
  assert.ok(hit);
  assert.equal(hit.uid, 'user-1');

  // Role/unit scoped cache key prevents leaking leadership data to member role
  assert.equal(getCachedWorkspace('user-1', 'admin', 'console'), null);

  assert.equal(isWorkspaceCacheStale(hit, 20_000, 45_000), false);
  assert.equal(isWorkspaceCacheStale(hit, 50_000, 45_000), true);

  clearWorkspaceCache('user-1');
  assert.equal(getCachedWorkspace('user-1', 'member', 'console'), null);
});
