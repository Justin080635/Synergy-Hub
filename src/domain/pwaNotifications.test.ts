import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_FCM_TOKENS_PER_USER,
  PWA_INSTALL_BANNER_COPY,
  PWA_OFFLINE_BANNER_COPY,
  PWA_UPDATE_TOAST_COPY,
  SYNERGY_PUSH_ICON_PATH,
  evaluateDueSetupReminders,
  formatWarmPushPayload,
  isIosSafariUserAgent,
  isPushEventMuted,
  isStandaloneDisplayMode,
  mergeFcmDeviceTokens,
  removeFcmDeviceToken,
  resolveInstallPromptMode,
  shouldShowPostOnboardingPushPrompt,
} from './pwaNotifications';
import { buildOfflineSafeSnapshot } from './workspaceCache';
import { DEFAULT_MINISTRY_CONTENT } from './onboarding';
import type { KpiRecord, RosterEntry, UserProfile } from '../types/synergy';

test('PWA copy strings match required user-facing phrasing', () => {
  assert.equal(
    PWA_INSTALL_BANNER_COPY,
    'Install Synergy Hub for quick access on your phone',
  );
  assert.equal(
    PWA_OFFLINE_BANNER_COPY,
    "You're offline. Showing your last saved info",
  );
  assert.equal(PWA_UPDATE_TOAST_COPY, 'Update available. Refresh');
});

test('iOS Safari and standalone display mode detection work accurately', () => {
  assert.equal(
    isIosSafariUserAgent(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    ),
    true,
  );
  assert.equal(
    isIosSafariUserAgent(
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
    ),
    false,
  );
  assert.equal(isStandaloneDisplayMode(true, false), true);
  assert.equal(isStandaloneDisplayMode(false, true), true);
  assert.equal(isStandaloneDisplayMode(false, false), false);
});

test('Install prompt never shows before login, during onboarding, or in standalone mode', () => {
  assert.equal(
    resolveInstallPromptMode({
      isAuthenticated: false,
      onboardingComplete: false,
      isStandalone: false,
      dismissed: false,
      hasNativePrompt: true,
      isIos: false,
    }),
    'none',
  );
  assert.equal(
    resolveInstallPromptMode({
      isAuthenticated: true,
      onboardingComplete: false,
      isStandalone: false,
      dismissed: false,
      hasNativePrompt: true,
      isIos: false,
    }),
    'none',
  );
  assert.equal(
    resolveInstallPromptMode({
      isAuthenticated: true,
      onboardingComplete: true,
      isStandalone: true,
      dismissed: false,
      hasNativePrompt: true,
      isIos: false,
    }),
    'none',
  );
  assert.equal(
    resolveInstallPromptMode({
      isAuthenticated: true,
      onboardingComplete: true,
      isStandalone: false,
      dismissed: false,
      hasNativePrompt: true,
      isIos: false,
    }),
    'native',
  );
  assert.equal(
    resolveInstallPromptMode({
      isAuthenticated: true,
      onboardingComplete: true,
      isStandalone: false,
      dismissed: false,
      hasNativePrompt: false,
      isIos: true,
    }),
    'ios',
  );
});

test('Push permission prompt only appears after onboarding and tour finish', () => {
  assert.equal(
    shouldShowPostOnboardingPushPrompt({
      isAuthenticated: false,
      onboardingComplete: false,
      tourOpen: false,
      notificationSupported: true,
      permission: 'default',
      dismissed: false,
    }),
    false,
  );
  assert.equal(
    shouldShowPostOnboardingPushPrompt({
      isAuthenticated: true,
      onboardingComplete: true,
      tourOpen: true,
      notificationSupported: true,
      permission: 'default',
      dismissed: false,
    }),
    false,
  );
  assert.equal(
    shouldShowPostOnboardingPushPrompt({
      isAuthenticated: true,
      onboardingComplete: true,
      tourOpen: false,
      notificationSupported: true,
      permission: 'granted',
      dismissed: false,
    }),
    false,
  );
  assert.equal(
    shouldShowPostOnboardingPushPrompt({
      isAuthenticated: true,
      onboardingComplete: true,
      tourOpen: false,
      notificationSupported: true,
      permission: 'default',
      dismissed: false,
    }),
    true,
  );
});

test('Warm push payloads include Synergy icon, warm copy, and target deep-link URLs', () => {
  const twoHour = formatWarmPushPayload({
    kind: 'setup_reminder_2h',
    unitId: 'console',
    setupTime: '06:30',
  });
  assert.equal(twoHour.icon, SYNERGY_PUSH_ICON_PATH);
  assert.equal(
    twoHour.body,
    "Setup starts in 2 hours. You're on Console. Tap to see your checklist.",
  );
  assert.equal(twoHour.url, '/dashboard');

  const duty = formatWarmPushPayload({
    kind: 'duty_assigned',
    unitId: 'audio-editing',
    dutyRole: 'Broadcast Mix',
    serviceName: 'The Experience',
  });
  assert.equal(duty.url, '/rosters');
  assert.equal(duty.category, 'duty_assigned');
  assert.ok(duty.body.includes('Audio Editing'));

  const confirmed = formatWarmPushPayload({
    kind: 'unit_confirmed',
    unitId: 'quality-control',
  });
  assert.equal(confirmed.category, 'unit_confirmed');
  assert.equal(confirmed.url, '/dashboard');
  assert.ok(confirmed.body.includes('Quality Control'));
});

test('Category mute preferences properly suppress muted push event kinds', () => {
  assert.equal(isPushEventMuted('setup_reminder_2h', ['duty_reminder']), true);
  assert.equal(isPushEventMuted('setup_reminder_24h', ['duty_reminder']), true);
  assert.equal(isPushEventMuted('duty_assigned', ['duty_reminder']), false);
  assert.equal(isPushEventMuted('announcement', ['announcement']), true);
  assert.equal(isPushEventMuted('unit_confirmed', ['unit_confirmed']), true);
});

test('Server-side setup reminder evaluator detects exact 24h and 2h windows in Africa/Lagos time and deduplicates', () => {
  // Sunday 2026-12-13 setupTime 06:30 Africa/Lagos (UTC+1) => 2026-12-13T05:30:00Z
  const entries: RosterEntry[] = [
    {
      id: 'roster-sun-console',
      date: '2026-12-13',
      serviceName: 'The Experience',
      unitId: 'console',
      dutyRole: 'FOH Mixer',
      assignedUserId: 'uid-console-1',
      assignedUserName: 'Tunde',
      packingItems: ['Console'],
      packingTime: '06:00',
      packingVenue: 'Tech Store',
      setupLocation: 'FOH Booth',
      setupTime: '06:30',
      notes: '',
      createdBy: 'admin-1',
    },
    {
      id: 'roster-unassigned',
      date: '2026-12-13',
      serviceName: 'The Experience',
      unitId: 'console',
      dutyRole: 'Stage Mic Tech',
      assignedUserId: '',
      assignedUserName: 'Unassigned',
      packingItems: [],
      packingTime: '06:00',
      packingVenue: 'Tech Store',
      setupLocation: 'Main Stage',
      setupTime: '06:30',
      notes: '',
      createdBy: 'admin-1',
    },
  ];

  // Exactly 24h before setup (Saturday 06:30 Lagos = 05:30 UTC)
  const at24h = new Date('2026-12-12T05:30:00Z');
  const due24h = evaluateDueSetupReminders(entries, at24h, new Set());
  assert.equal(due24h.length, 1);
  assert.equal(due24h[0].windowType, '24h');
  assert.equal(due24h[0].recipientUserId, 'uid-console-1');
  assert.equal(due24h[0].payload.url, '/rosters');

  // Re-running with dedupeKey suppresses duplicate send
  const deduped24h = evaluateDueSetupReminders(
    entries,
    at24h,
    new Set([due24h[0].dedupeKey]),
  );
  assert.equal(deduped24h.length, 0);

  // Exactly 2h before setup (Sunday 04:30 Lagos = 03:30 UTC)
  const at2h = new Date('2026-12-13T03:30:00Z');
  const due2h = evaluateDueSetupReminders(entries, at2h, new Set([due24h[0].dedupeKey]));
  assert.equal(due2h.length, 1);
  assert.equal(due2h[0].windowType, '2h');
  assert.equal(
    due2h[0].payload.body,
    "Setup starts in 2 hours. You're on Console. Tap to see your checklist.",
  );
});

test('FCM device token merge deduplicates and enforces max token cap', () => {
  const initial = Array.from({ length: 12 }, (_, i) => `token-${i}`);
  const merged = mergeFcmDeviceTokens(initial, 'token-new');
  assert.equal(merged.length, MAX_FCM_TOKENS_PER_USER);
  assert.equal(merged[merged.length - 1], 'token-new');
  assert.equal(removeFcmDeviceToken(merged, 'token-new').includes('token-new'), false);
});

test('Offline snapshot strips HOD/leadership KPIs and never stores sensitive leader fields', () => {
  const profile: UserProfile = {
    uid: 'uid-1',
    displayName: 'Tunde',
    photoURL: '',
    role: 'hod',
    unitId: 'console',
    memberCode: 'DCN-001',
    onboardingComplete: true,
    rulesAcknowledged: true,
    unitConfirmed: true,
    createdAt: '',
    updatedAt: '',
  };

  const mixedKpis: KpiRecord[] = [
    {
      id: 'kpi-unit-1',
      title: 'Soundcheck readiness',
      description: '',
      target: '100%',
      currentValue: '92%',
      unitOfMeasure: '%',
      ownerLevel: 'unit',
      unitId: 'console',
      visibility: 'unit',
      period: 'monthly',
      createdBy: 'uid-1',
    },
    {
      id: 'kpi-hod-secret',
      title: 'HOD confidential score',
      description: '',
      target: '95%',
      currentValue: '88%',
      unitOfMeasure: '%',
      ownerLevel: 'hod',
      unitId: '',
      visibility: 'leadership',
      period: 'quarterly',
      createdBy: 'uid-1',
    },
  ];

  const safe = buildOfflineSafeSnapshot(profile, {
    units: [],
    ministryContent: DEFAULT_MINISTRY_CONTENT,
    services: [],
    rosterEntries: [],
    sops: [],
    rules: [],
    tasks: [],
    unitKpis: mixedKpis,
    announcements: [],
    notifications: [],
  });

  assert.equal(safe.unitKpis.length, 1);
  assert.equal(safe.unitKpis[0].id, 'kpi-unit-1');
  assert.equal('hodKpis' in safe, false);
  assert.equal('leaderNotes' in safe, false);
  assert.equal('memberDetailsByUid' in safe, false);
  assert.equal('invites' in safe, false);
});
