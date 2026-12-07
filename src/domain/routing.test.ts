import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMemberVerificationUrl,
  clampOnboardingStep,
  getOnboardingStepsForMode,
  resolveOnboardingMode,
} from './onboarding.ts';
import {
  parsePathname,
  resolveGuardedRoute,
  tabToPath,
} from './routing.ts';
import type { UserProfile } from '../types/synergy.ts';

function makeProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    uid: 'u-1',
    displayName: 'Adaeze Nwankwo',
    photoURL: '',
    role: 'member',
    unitId: 'console',
    memberCode: 'DCN-NEW408',
    onboardingComplete: true,
    onboardingStep: 7,
    rulesAcknowledged: true,
    unitConfirmed: true,
    createdAt: '2026-06-01T00:00:00.000Z',
    updatedAt: '2026-06-01T00:00:00.000Z',
    ...overrides,
  };
}

test('unauthenticated users can access landing, sign-in, and public verification, while protected routes redirect to /signin', () => {
  assert.deepEqual(resolveGuardedRoute('/', null), {
    kind: 'landing',
    canonicalPath: '/',
  });
  assert.deepEqual(resolveGuardedRoute('/signin', null), {
    kind: 'signin',
    canonicalPath: '/signin',
  });
  assert.deepEqual(resolveGuardedRoute('/verify/dcn-con101', null), {
    kind: 'verify',
    memberCode: 'DCN-CON101',
    canonicalPath: '/verify/DCN-CON101',
  });
  assert.deepEqual(resolveGuardedRoute('/dashboard', null), {
    kind: 'signin',
    canonicalPath: '/signin',
  });
  assert.deepEqual(resolveGuardedRoute('/rosters', null), {
    kind: 'signin',
    canonicalPath: '/signin',
  });
  assert.deepEqual(resolveGuardedRoute('/onboarding', null), {
    kind: 'signin',
    canonicalPath: '/signin',
  });
});

test('guaranteed onboarding route guard blocks EVERY app route when onboardingComplete is false', () => {
  const newMember = makeProfile({
    onboardingComplete: false,
    onboardingStep: 3,
    unitId: '',
    rulesAcknowledged: false,
  });

  const blockedUrls = [
    '/',
    '/signin',
    '/dashboard',
    '/rosters',
    '/library',
    '/units',
    '/kpis',
    '/account',
    '/admin',
    '/settings',
    '/team',
    '/onboarding',
  ];

  for (const url of blockedUrls) {
    const resolved = resolveGuardedRoute(url, newMember);
    assert.equal(resolved.kind, 'onboarding', `Expected ${url} to be blocked into onboarding`);
    if (resolved.kind === 'onboarding') {
      assert.equal(resolved.mode, 'full');
      assert.equal(resolved.canonicalPath, '/onboarding');
    }
  }

  // Public verification page stays viewable even during onboarding
  assert.deepEqual(resolveGuardedRoute('/verify/DCN-NEW408', newMember), {
    kind: 'verify',
    memberCode: 'DCN-NEW408',
    canonicalPath: '/verify/DCN-NEW408',
  });
});

test('existing member with account but missing unit or rules is routed through details_only steps (5, 6, 7)', () => {
  const legacyMemberMissingUnit = makeProfile({
    onboardingComplete: true,
    unitId: '',
    rulesAcknowledged: false,
  });

  assert.equal(resolveOnboardingMode(legacyMemberMissingUnit), 'details_only');
  assert.deepEqual(getOnboardingStepsForMode('details_only'), [5, 6, 7]);
  assert.equal(clampOnboardingStep(1, 'details_only'), 5);
  assert.equal(clampOnboardingStep(6, 'details_only'), 6);

  const guarded = resolveGuardedRoute('/dashboard', legacyMemberMissingUnit);
  assert.deepEqual(guarded, {
    kind: 'onboarding',
    mode: 'details_only',
    canonicalPath: '/onboarding',
  });
});

test('onboarded users access allowed tabs, redirect away from /signin or /onboarding, and obey RBAC', () => {
  const onboardedMember = makeProfile({ onboardingComplete: true });
  assert.deepEqual(resolveGuardedRoute('/', onboardedMember), {
    kind: 'app',
    tab: 'dashboard',
    canonicalPath: '/dashboard',
  });
  assert.deepEqual(resolveGuardedRoute('/onboarding', onboardedMember), {
    kind: 'app',
    tab: 'dashboard',
    canonicalPath: '/dashboard',
  });
  assert.deepEqual(resolveGuardedRoute('/account', onboardedMember), {
    kind: 'app',
    tab: 'account',
    canonicalPath: '/account',
  });
  // Member cannot access /admin
  assert.deepEqual(resolveGuardedRoute('/admin', onboardedMember), {
    kind: 'app',
    tab: 'dashboard',
    canonicalPath: '/dashboard',
  });

  const admin = makeProfile({ role: 'admin', unitId: '', onboardingComplete: true });
  assert.equal(resolveOnboardingMode(admin), 'complete');
  assert.deepEqual(resolveGuardedRoute('/admin', admin), {
    kind: 'app',
    tab: 'admin',
    canonicalPath: '/admin',
  });
});

test('verification URL builder and pathname parser handle canonical paths cleanly', () => {
  assert.equal(
    buildMemberVerificationUrl('dcn-new408', 'https://synergy.dcn.org/'),
    'https://synergy.dcn.org/verify/DCN-NEW408',
  );
  assert.equal(tabToPath('library'), '/library');
  assert.deepEqual(parsePathname('/profile/'), { kind: 'app', tab: 'account' });
});
