import { canAccessNavTab } from './permissions.ts';
import { resolveOnboardingMode, type OnboardingMode } from './onboarding.ts';
import type { NavTabId, UserProfile } from '../types/synergy.ts';

export type ParsedRoute =
  | { kind: 'landing' }
  | { kind: 'signin' }
  | { kind: 'onboarding' }
  | { kind: 'verify'; memberCode: string }
  | { kind: 'app'; tab: NavTabId };

export type GuardedRoute =
  | { kind: 'landing'; canonicalPath: '/' }
  | { kind: 'signin'; canonicalPath: '/signin' }
  | { kind: 'onboarding'; mode: Exclude<OnboardingMode, 'complete'>; canonicalPath: '/onboarding' }
  | { kind: 'verify'; memberCode: string; canonicalPath: string }
  | { kind: 'app'; tab: NavTabId; canonicalPath: string };

const PATH_TO_TAB: Record<string, NavTabId> = {
  '/dashboard': 'dashboard',
  '/home': 'dashboard',
  '/actions': 'actions',
  '/review': 'actions',
  '/weekly-review': 'actions',
  '/admin': 'admin',
  '/rosters': 'rosters',
  '/roster': 'rosters',
  '/library': 'library',
  '/sops': 'library',
  '/units': 'units',
  '/kpis': 'kpis',
  '/settings': 'settings',
  '/team': 'team',
  '/account': 'account',
  '/profile': 'account',
};

const TAB_TO_PATH: Record<NavTabId, string> = {
  dashboard: '/dashboard',
  actions: '/actions',
  admin: '/admin',
  rosters: '/rosters',
  library: '/library',
  units: '/units',
  kpis: '/kpis',
  settings: '/settings',
  team: '/team',
  account: '/account',
};

export function tabToPath(tab: NavTabId): string {
  return TAB_TO_PATH[tab] ?? '/dashboard';
}

export function normalizePathname(pathname: string): string {
  const cleaned = pathname.split('?')[0].split('#')[0].trim();
  if (!cleaned || cleaned === '/') return '/';
  const collapsed = cleaned.replace(/\/+/g, '/');
  return collapsed.endsWith('/') && collapsed.length > 1
    ? collapsed.slice(0, -1)
    : collapsed;
}

export function parsePathname(pathname: string): ParsedRoute {
  const normalized = normalizePathname(pathname);

  // Public QR verification route: /verify/DCN-CON101
  const verifyMatch = normalized.match(/^\/verify\/([a-zA-Z0-9_-]+)$/i);
  if (verifyMatch) {
    return {
      kind: 'verify',
      memberCode: decodeURIComponent(verifyMatch[1]).toUpperCase(),
    };
  }

  const lower = normalized.toLowerCase();
  if (lower === '/') return { kind: 'landing' };
  if (lower === '/signin' || lower === '/sign-in' || lower === '/login' || lower === '/signup' || lower === '/sign-up') {
    return { kind: 'signin' };
  }
  if (lower === '/onboarding') {
    return { kind: 'onboarding' };
  }

  const matchedTab = PATH_TO_TAB[lower];
  if (matchedTab) {
    return { kind: 'app', tab: matchedTab };
  }

  // Unknown path: treat as protected app root so signed-out users land cleanly or signed-in users get guarded
  return { kind: 'app', tab: 'dashboard' };
}

/**
 * Guaranteed route guard for Synergy Hub.
 * - /verify/:memberCode is always accessible (public, zero PII).
 * - Unauthenticated users may view `/` (Landing) or `/signin`; any app route redirects to `/signin`.
 * - Any signed-in user whose onboarding is incomplete (or existing member missing details/rules)
 *   is ALWAYS locked to `/onboarding` from ANY URL until onboarding finishes.
 * - Authenticated onboarded users are routed to allowed app tabs based on RBAC.
 */
export function resolveGuardedRoute(
  pathname: string,
  profile: UserProfile | null,
): GuardedRoute {
  const parsed = parsePathname(pathname);

  // Verification QR page works whether signed out or signed in
  if (parsed.kind === 'verify') {
    return {
      kind: 'verify',
      memberCode: parsed.memberCode,
      canonicalPath: `/verify/${encodeURIComponent(parsed.memberCode)}`,
    };
  }

  // Signed out
  if (!profile) {
    if (parsed.kind === 'landing') {
      return { kind: 'landing', canonicalPath: '/' };
    }
    return { kind: 'signin', canonicalPath: '/signin' };
  }

  // Signed in: strict non-bypassable onboarding route guard
  const onboardingMode = resolveOnboardingMode(profile);
  if (onboardingMode !== 'complete') {
    return {
      kind: 'onboarding',
      mode: onboardingMode,
      canonicalPath: '/onboarding',
    };
  }

  // Onboarded & signed in
  if (parsed.kind === 'app') {
    const allowedTab: NavTabId = canAccessNavTab(profile.role, parsed.tab)
      ? parsed.tab
      : 'dashboard';
    return {
      kind: 'app',
      tab: allowedTab,
      canonicalPath: tabToPath(allowedTab),
    };
  }

  return {
    kind: 'app',
    tab: 'dashboard',
    canonicalPath: '/dashboard',
  };
}
