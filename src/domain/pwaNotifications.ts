import { getUnitName } from './permissions.ts';
import { computeDutyTimeLeftMs, formatTime12Hour } from './schedule.ts';
import type {
  NavTabId,
  NotificationCategory,
  RosterEntry,
  UnitSlug,
} from '../types/synergy.ts';

export const PWA_INSTALL_BANNER_COPY =
  'Install Synergy Hub for quick access on your phone';
export const PWA_IOS_INSTALL_COPY =
  'Tap Share, then Add to Home Screen to install Synergy Hub.';
export const PWA_OFFLINE_BANNER_COPY =
  "You're offline. Showing your last saved info";
export const PWA_UPDATE_TOAST_COPY = 'Update available. Refresh';

export const SYNERGY_PUSH_ICON_PATH = '/pwa-192x192.png';
export const MAX_FCM_TOKENS_PER_USER = 10;

export type PushEventKind =
  | 'duty_assigned'
  | 'setup_reminder_24h'
  | 'setup_reminder_2h'
  | 'announcement'
  | 'unit_confirmed'
  | 'test';

export interface FormattedPushPayload {
  title: string;
  body: string;
  icon: string;
  badge: string;
  url: string;
  category: NotificationCategory;
  tag: string;
}

export function isIosSafariUserAgent(userAgent: string): boolean {
  if (!userAgent) return false;
  const isIosDevice = /iPhone|iPad|iPod/i.test(userAgent);
  if (!isIosDevice) return false;
  // Exclude Chrome/Firefox/Edge wrappers on iOS? Note: all iOS browsers use WebKit and Share -> Add to Home Screen,
  // but Safari is the primary target; returning true on iOS devices covers iPhone/iPad Safari cleanly.
  return true;
}

export function isStandaloneDisplayMode(
  matchMediaStandalone: boolean,
  navigatorStandalone?: boolean,
): boolean {
  return Boolean(matchMediaStandalone || navigatorStandalone);
}

export function resolveInstallPromptMode(params: {
  isAuthenticated: boolean;
  onboardingComplete: boolean;
  isStandalone: boolean;
  dismissed: boolean;
  hasNativePrompt: boolean;
  isIos: boolean;
}): 'native' | 'ios' | 'none' {
  if (!params.isAuthenticated || !params.onboardingComplete) return 'none';
  if (params.isStandalone || params.dismissed) return 'none';
  if (params.hasNativePrompt) return 'native';
  if (params.isIos) return 'ios';
  return 'none';
}

export function shouldShowPostOnboardingPushPrompt(params: {
  isAuthenticated: boolean;
  onboardingComplete: boolean;
  tourOpen: boolean;
  notificationSupported: boolean;
  permission: NotificationPermission | 'unsupported';
  dismissed: boolean;
}): boolean {
  if (!params.isAuthenticated || !params.onboardingComplete) return false;
  if (params.tourOpen) return false;
  if (!params.notificationSupported) return false;
  if (params.permission !== 'default') return false;
  if (params.dismissed) return false;
  return true;
}

export function mapPushEventToCategory(kind: PushEventKind): NotificationCategory {
  switch (kind) {
    case 'duty_assigned':
      return 'duty_assigned';
    case 'setup_reminder_24h':
    case 'setup_reminder_2h':
    case 'test':
      return 'duty_reminder';
    case 'announcement':
      return 'announcement';
    case 'unit_confirmed':
      return 'unit_confirmed';
  }
}

export function isPushEventMuted(
  kind: PushEventKind,
  mutedCategories: readonly NotificationCategory[] | undefined,
): boolean {
  if (!Array.isArray(mutedCategories) || mutedCategories.length === 0) return false;
  return mutedCategories.includes(mapPushEventToCategory(kind));
}

export function linkTabToRoutePath(tab?: NavTabId): string {
  switch (tab) {
    case 'actions':
      return '/actions';
    case 'rosters':
      return '/rosters';
    case 'library':
      return '/library';
    case 'units':
      return '/units';
    case 'kpis':
      return '/kpis';
    case 'admin':
      return '/admin';
    case 'settings':
      return '/settings';
    case 'team':
      return '/team';
    case 'account':
      return '/account';
    case 'dashboard':
    default:
      return '/dashboard';
  }
}

export function formatWarmPushPayload(input: {
  kind: PushEventKind;
  unitId?: UnitSlug | '' | null;
  unitName?: string;
  dutyRole?: string;
  serviceName?: string;
  setupTime?: string;
  title?: string;
  body?: string;
  linkTab?: NavTabId;
}): FormattedPushPayload {
  const resolvedUnit =
    input.unitName?.trim() ||
    (input.unitId ? getUnitName(input.unitId) : 'Technical Team');

  switch (input.kind) {
    case 'setup_reminder_2h': {
      const setupLabel = input.setupTime ? ` (${formatTime12Hour(input.setupTime)})` : '';
      return {
        title: `Setup starts in 2 hours${setupLabel}`,
        body: `Setup starts in 2 hours. You're on ${resolvedUnit}. Tap to see your checklist.`,
        icon: SYNERGY_PUSH_ICON_PATH,
        badge: SYNERGY_PUSH_ICON_PATH,
        url: linkTabToRoutePath(input.linkTab ?? 'dashboard'),
        category: 'duty_reminder',
        tag: `setup-2h-${input.unitId || 'team'}`,
      };
    }

    case 'setup_reminder_24h': {
      const serviceLabel = input.serviceName?.trim() || 'the next service';
      const setupLabel = input.setupTime ? ` at ${formatTime12Hour(input.setupTime)}` : '';
      return {
        title: `Setup is tomorrow · ${serviceLabel}`,
        body: `Setup is in 24 hours${setupLabel}. You're on ${resolvedUnit}. Tap to check your roster and checklist.`,
        icon: SYNERGY_PUSH_ICON_PATH,
        badge: SYNERGY_PUSH_ICON_PATH,
        url: linkTabToRoutePath(input.linkTab ?? 'rosters'),
        category: 'duty_reminder',
        tag: `setup-24h-${input.unitId || 'team'}`,
      };
    }

    case 'duty_assigned': {
      const rolePart = input.dutyRole?.trim() ? ` as ${input.dutyRole.trim()}` : '';
      const servicePart = input.serviceName?.trim() ? ` for ${input.serviceName.trim()}` : '';
      return {
        title: input.title?.trim() || 'New duty assigned',
        body:
          input.body?.trim() ||
          `You're on ${resolvedUnit}${rolePart}${servicePart}. Tap to see your roster and packing list.`,
        icon: SYNERGY_PUSH_ICON_PATH,
        badge: SYNERGY_PUSH_ICON_PATH,
        url: linkTabToRoutePath(input.linkTab ?? 'rosters'),
        category: 'duty_assigned',
        tag: `duty-assigned-${input.unitId || 'team'}`,
      };
    }

    case 'announcement': {
      return {
        title: input.title?.trim() || 'Team announcement',
        body:
          input.body?.trim() ||
          `There's a new update for ${resolvedUnit}. Tap to read it on Synergy Hub.`,
        icon: SYNERGY_PUSH_ICON_PATH,
        badge: SYNERGY_PUSH_ICON_PATH,
        url: linkTabToRoutePath(input.linkTab ?? 'dashboard'),
        category: 'announcement',
        tag: `announcement-${input.unitId || 'all'}`,
      };
    }

    case 'unit_confirmed': {
      return {
        title: input.title?.trim() || `Confirmed on ${resolvedUnit}`,
        body:
          input.body?.trim() ||
          `Welcome to ${resolvedUnit}! Your roster, duties, and checklist are now ready.`,
        icon: SYNERGY_PUSH_ICON_PATH,
        badge: SYNERGY_PUSH_ICON_PATH,
        url: linkTabToRoutePath(input.linkTab ?? 'dashboard'),
        category: 'unit_confirmed',
        tag: `unit-confirmed-${input.unitId || 'team'}`,
      };
    }

    case 'test':
    default: {
      return {
        title: input.title?.trim() || 'Synergy Hub',
        body:
          input.body?.trim() ||
          `Setup starts in 2 hours. You're on ${resolvedUnit}. Tap to see your checklist.`,
        icon: SYNERGY_PUSH_ICON_PATH,
        badge: SYNERGY_PUSH_ICON_PATH,
        url: linkTabToRoutePath(input.linkTab ?? 'dashboard'),
        category: 'duty_reminder',
        tag: 'synergy-test-notification',
      };
    }
  }
}

export interface DueSetupReminder {
  dedupeKey: string;
  windowType: '24h' | '2h';
  entryId: string;
  recipientUserId: string;
  unitId: UnitSlug;
  payload: FormattedPushPayload;
}

/**
 * Evaluates upcoming roster entries in Africa/Lagos timezone for server-side
 * 24-hour and 2-hour setup reminders.
 * - 24h window: 23h 00m .. 24h 30m before setupTime
 * - 2h window:  1h 30m .. 2h 15m before setupTime
 */
export function evaluateDueSetupReminders(
  entries: readonly RosterEntry[],
  now: Date,
  alreadySentKeys: ReadonlySet<string> = new Set(),
): DueSetupReminder[] {
  const due: DueSetupReminder[] = [];

  for (const entry of entries) {
    const uid = (entry.assignedUserId ?? '').trim();
    if (!uid) continue;

    const msLeft = computeDutyTimeLeftMs(entry.date, entry.setupTime, now);
    if (msLeft === null || msLeft <= 0) continue;

    const hoursLeft = msLeft / (60 * 60 * 1000);

    if (hoursLeft <= 2.25 && hoursLeft >= 0.5) {
      const dedupeKey = `2h::${entry.id}::${entry.date}::${uid}`;
      if (!alreadySentKeys.has(dedupeKey)) {
        due.push({
          dedupeKey,
          windowType: '2h',
          entryId: entry.id,
          recipientUserId: uid,
          unitId: entry.unitId,
          payload: formatWarmPushPayload({
            kind: 'setup_reminder_2h',
            unitId: entry.unitId,
            dutyRole: entry.dutyRole,
            serviceName: entry.serviceName,
            setupTime: entry.setupTime,
            linkTab: 'dashboard',
          }),
        });
      }
    } else if (hoursLeft <= 24.5 && hoursLeft >= 22.5) {
      const dedupeKey = `24h::${entry.id}::${entry.date}::${uid}`;
      if (!alreadySentKeys.has(dedupeKey)) {
        due.push({
          dedupeKey,
          windowType: '24h',
          entryId: entry.id,
          recipientUserId: uid,
          unitId: entry.unitId,
          payload: formatWarmPushPayload({
            kind: 'setup_reminder_24h',
            unitId: entry.unitId,
            dutyRole: entry.dutyRole,
            serviceName: entry.serviceName,
            setupTime: entry.setupTime,
            linkTab: 'rosters',
          }),
        });
      }
    }
  }

  return due;
}

export function mergeFcmDeviceTokens(
  existingTokens: readonly string[] | undefined,
  nextToken: string,
  maxTokens: number = MAX_FCM_TOKENS_PER_USER,
): string[] {
  const clean = nextToken.trim();
  if (!clean || clean.length > 512) {
    return Array.isArray(existingTokens) ? [...existingTokens] : [];
  }
  const base = Array.isArray(existingTokens)
    ? existingTokens.filter((t) => typeof t === 'string' && t.trim().length > 0 && t !== clean)
    : [];
  // Keep newest tokens at the end, bounded strictly to maxTokens
  return [...base, clean].slice(-maxTokens);
}

export function removeFcmDeviceToken(
  existingTokens: readonly string[] | undefined,
  tokenToRemove: string,
): string[] {
  if (!Array.isArray(existingTokens)) return [];
  const clean = tokenToRemove.trim();
  return existingTokens.filter((t) => typeof t === 'string' && t.trim() !== clean);
}
