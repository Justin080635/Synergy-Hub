import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  CloudUpload,
  Download,
  PlusSquare,
  RefreshCw,
  Share,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import {
  PWA_INSTALL_BANNER_COPY,
  PWA_IOS_INSTALL_COPY,
  PWA_OFFLINE_BANNER_COPY,
  PWA_UPDATE_TOAST_COPY,
  shouldShowPostOnboardingPushPrompt,
} from '../domain/pwaNotifications';
import { OFFLINE_SAVED_INDICATOR_COPY } from '../domain/offlineQueue';
import { useAuth } from '../context/AuthContext';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useServiceWorkerStatus } from '../hooks/useServiceWorkerStatus';
import { BrandMark } from './BrandMark';
import { ShoutOutCelebrationBanner } from './shoutouts/ShoutOutCelebrationBanner';
import { Button } from './ui';

const PUSH_PROMPT_DISMISSED_PREFIX = 'synergy_pwa_push_prompted_';

function readPushPromptDismissed(uid: string | undefined): boolean {
  if (typeof window === 'undefined' || !uid) return false;
  try {
    return window.localStorage.getItem(`${PUSH_PROMPT_DISMISSED_PREFIX}${uid}`) === '1';
  } catch {
    return false;
  }
}

function writePushPromptDismissed(uid: string | undefined): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.setItem(`${PUSH_PROMPT_DISMISSED_PREFIX}${uid}`, '1');
  } catch {
    // Non-fatal
  }
}

/**
 * Renders the PWA & Offline experience chrome inside the authenticated AppShell:
 * 1. Unobtrusive offline status banner + queued-changes indicator ("Saved on your phone. Will sync when you're online")
 * 2. Reconnect auto-sync confirmation pill + leader roster conflict warning alerts
 * 3. Friendly glass install banner shown once after first login (Android/Desktop native CTA or iOS Share guide)
 * 4. Post-onboarding push notification permission prompt (never shown on first load / landing)
 * 5. Floating "Update available. Refresh" toast + Shout-Out celebration banner
 */
export function PwaChrome() {
  const {
    profile,
    tourOpen,
    browserPushEnabled,
    requestBrowserPushPermission,
    isOnline: authIsOnline,
    offlineQueue,
    isSyncingOfflineQueue,
    lastSyncedOfflineCount,
    offlineConflicts,
    dismissOfflineConflict,
    syncOfflineQueueNow,
  } = useAuth();

  const { isOnline: swIsOnline, updateAvailable, applyUpdate, dismissUpdate } =
    useServiceWorkerStatus();
  const isOnline = authIsOnline && swIsOnline;

  const {
    promptMode,
    isIos,
    installing,
    triggerInstall,
    dismissBanner,
  } = usePWAInstall({
    uid: profile?.uid,
    isAuthenticated: Boolean(profile),
    onboardingComplete: Boolean(profile?.onboardingComplete),
  });

  const [pushDismissed, setPushDismissed] = useState<boolean>(() =>
    readPushPromptDismissed(profile?.uid),
  );
  const [enablingPush, setEnablingPush] = useState(false);

  useEffect(() => {
    setPushDismissed(readPushPromptDismissed(profile?.uid));
  }, [profile?.uid]);

  if (!profile) return null;

  const notificationSupported =
    typeof window !== 'undefined' && 'Notification' in window;
  const notificationPermission: NotificationPermission | 'unsupported' =
    notificationSupported ? window.Notification.permission : 'unsupported';

  // Never show push prompt simultaneously with the install banner or guided tour
  const showInstallBanner = promptMode !== 'none' && !tourOpen;
  const showPushPrompt =
    !showInstallBanner &&
    !browserPushEnabled &&
    shouldShowPostOnboardingPushPrompt({
      isAuthenticated: Boolean(profile),
      onboardingComplete: Boolean(profile.onboardingComplete),
      tourOpen,
      notificationSupported,
      permission: notificationPermission,
      dismissed: pushDismissed,
    });

  const handleDismissPush = () => {
    setPushDismissed(true);
    writePushPromptDismissed(profile.uid);
  };

  const handleEnablePush = async () => {
    setEnablingPush(true);
    try {
      await requestBrowserPushPermission();
    } finally {
      setEnablingPush(false);
      setPushDismissed(true);
      writePushPromptDismissed(profile.uid);
    }
  };

  return (
    <>
      <div className="space-y-3 mb-5 empty:mb-0">
        {/* 1. Unobtrusive Offline Status Banner */}
        <AnimatePresence initial={false}>
          {!isOnline && (
            <motion.div
              key="pwa-offline-banner"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              role="status"
              aria-live="polite"
              data-testid="pwa-offline-banner"
              className="rounded-2xl bg-[#0A0A0A] text-white border border-[#FFC20E]/45 px-3.5 py-2.5 flex items-center gap-2.5 shadow-[0_8px_22px_rgba(10,10,10,0.14)]"
            >
              <span className="w-7 h-7 rounded-full bg-[#FFC20E] text-[#0A0A0A] flex items-center justify-center shrink-0">
                <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs sm:text-sm font-bold text-white leading-snug">
                  {PWA_OFFLINE_BANNER_COPY}
                </p>
                <p className="text-[11px] sm:text-xs text-white/75 mt-0.5 leading-snug">
                  Dashboard, roster, SOPs, checklist, ID card &amp; availability stay ready. Only Sync needs a connection.
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* 1b. Queued Offline Changes Indicator */}
        <AnimatePresence initial={false}>
          {offlineQueue.length > 0 && (
            <motion.div
              key="offline-queue-indicator"
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              role="status"
              aria-live="polite"
              data-testid="offline-queue-indicator"
              className="sticky top-[68px] lg:top-4 z-30 rounded-2xl bg-[#FFF4CC] text-[#0A0A0A] border border-[#FFC20E] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shadow-[0_8px_22px_rgba(10,10,10,0.09)]"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-7 h-7 rounded-full bg-[#0A0A0A] text-[#FFC20E] flex items-center justify-center shrink-0">
                  <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-extrabold text-[#0A0A0A] leading-snug">
                    {OFFLINE_SAVED_INDICATOR_COPY}
                  </p>
                  <p className="text-[11px] font-bold text-[#0A0A0A]/75 tabular-nums">
                    {offlineQueue.length}{' '}
                    {offlineQueue.length === 1 ? 'change' : 'changes'} waiting to sync
                    {isSyncingOfflineQueue ? ' · Syncing now...' : ''}
                  </p>
                </div>
              </div>
              {isOnline && (
                <button
                  type="button"
                  disabled={isSyncingOfflineQueue}
                  onClick={() => void syncOfflineQueueNow()}
                  className="min-h-[32px] px-3 rounded-full bg-[#0A0A0A] text-[#FFC20E] text-xs font-extrabold hover:bg-[#0A0A0A]/85 transition-colors disabled:opacity-50"
                >
                  {isSyncingOfflineQueue ? 'Syncing...' : 'Sync now'}
                </button>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* 1c. Reconnected Auto-Sync Confirmation */}
        <AnimatePresence initial={false}>
          {isOnline && offlineQueue.length === 0 && lastSyncedOfflineCount > 0 && (
            <motion.div
              key="offline-synced-banner"
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
              role="status"
              aria-live="polite"
              data-testid="offline-synced-banner"
              className="rounded-2xl bg-[#DCFCE7] text-[#14532D] border border-[#86EFAC] px-4 py-2.5 flex items-center gap-2.5"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <p className="text-xs sm:text-sm font-extrabold">
                Back online · Synced {lastSyncedOfflineCount} saved{' '}
                {lastSyncedOfflineCount === 1 ? 'change' : 'changes'}.
              </p>
            </motion.div>
          )}
        </AnimatePresence>

        {/* 1d. Leader Roster Conflict Warnings */}
        <AnimatePresence initial={false}>
          {offlineConflicts.map((conflict) => (
            <motion.div
              key={conflict.id}
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              role="alert"
              data-testid="offline-conflict-banner"
              className="rounded-2xl bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA] px-4 py-3 flex items-start justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0 space-y-1">
                  <p className="text-xs sm:text-sm font-extrabold text-[#991B1B]">
                    {conflict.summary}
                  </p>
                  <p className="text-[11px] font-semibold text-[#7F1D1D]">
                    Your offline edit: {conflict.localSummary} · Current server roster:{' '}
                    {conflict.remoteSummary}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => dismissOfflineConflict(conflict.id)}
                aria-label="Dismiss roster conflict warning"
                className="w-7 h-7 rounded-full flex items-center justify-center text-[#991B1B] hover:bg-[#FEE2E2] shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>

        {/* 2. Friendly Glass Install Banner (once after first login) */}
        <AnimatePresence initial={false}>
          {showInstallBanner && (
            <motion.div
              key="pwa-install-banner"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              role="region"
              aria-label="Install Synergy Hub"
              data-testid="pwa-install-banner"
              className="glass-surface rounded-2xl border border-[#FFC20E]/55 bg-white/85 px-4 py-3.5 shadow-[0_12px_32px_rgba(10,10,10,0.08)]"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start sm:items-center gap-3 min-w-0">
                  <BrandMark size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-[#0A0A0A] leading-snug">
                      {PWA_INSTALL_BANNER_COPY}
                    </p>
                    {promptMode === 'ios' || isIos ? (
                      <p
                        data-testid="pwa-ios-instructions"
                        className="text-xs text-[#5C5C5C] mt-1 flex flex-wrap items-center gap-1.5"
                      >
                        <span>{PWA_IOS_INSTALL_COPY}</span>
                        <span className="inline-flex items-center gap-1 font-bold text-[#0A0A0A]">
                          <Share className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Share</span>
                        </span>
                        <span aria-hidden="true">→</span>
                        <span className="inline-flex items-center gap-1 font-bold text-[#0A0A0A]">
                          <PlusSquare className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Add to Home Screen</span>
                        </span>
                      </p>
                    ) : (
                      <p className="text-xs text-[#5C5C5C] mt-0.5">
                        One tap from your home screen — fast loads, offline SOPs, and service alerts.
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  {promptMode === 'native' && (
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      data-testid="pwa-install-cta"
                      loading={installing}
                      loadingLabel="Installing..."
                      onClick={() => void triggerInstall()}
                      leftIcon={<Download className="w-3.5 h-3.5" aria-hidden="true" />}
                    >
                      Install
                    </Button>
                  )}
                  <button
                    type="button"
                    data-testid="pwa-install-dismiss"
                    onClick={dismissBanner}
                    aria-label="Dismiss install banner"
                    className="min-h-[36px] min-w-[36px] px-2.5 rounded-full text-xs font-bold text-[#5C5C5C] hover:text-[#0A0A0A] hover:bg-[#0A0A0A]/6 inline-flex items-center justify-center transition-colors"
                  >
                    {promptMode === 'ios' ? 'Got it' : <X className="w-4 h-4" aria-hidden="true" />}
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* 3. Post-Onboarding Push Notification Prompt (never on first load) */}
        <AnimatePresence initial={false}>
          {showPushPrompt && (
            <motion.div
              key="pwa-push-prompt"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              role="region"
              aria-label="Enable push notifications"
              data-testid="pwa-push-prompt"
              className="glass-surface rounded-2xl border border-[#0A0A0A]/10 bg-white/85 px-4 py-3.5 shadow-[0_10px_28px_rgba(10,10,10,0.06)]"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start sm:items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-full bg-[#0A0A0A] text-[#FFC20E] flex items-center justify-center shrink-0">
                    <Bell className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-[#0A0A0A] leading-snug">
                      Stay in sync before every service
                    </p>
                    <p className="text-xs text-[#5C5C5C] mt-0.5">
                      Get warm reminders 24 hours and 2 hours before setup, plus new duties and unit announcements. You can mute any type in Profile.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    data-testid="pwa-push-enable-btn"
                    loading={enablingPush}
                    loadingLabel="Enabling..."
                    onClick={() => void handleEnablePush()}
                    leftIcon={<Bell className="w-3.5 h-3.5" aria-hidden="true" />}
                  >
                    Turn on alerts
                  </Button>
                  <button
                    type="button"
                    data-testid="pwa-push-dismiss-btn"
                    onClick={handleDismissPush}
                    className="min-h-[36px] px-3 rounded-full text-xs font-bold text-[#5C5C5C] hover:text-[#0A0A0A] hover:bg-[#0A0A0A]/6 transition-colors"
                  >
                    Not now
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* 4. Floating "Update available. Refresh" Toast */}
      <AnimatePresence>
        {updateAvailable && (
          <motion.div
            key="pwa-update-toast"
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            role="status"
            aria-live="polite"
            data-testid="pwa-update-toast"
            className="fixed bottom-24 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 w-[min(420px,calc(100vw-32px))] rounded-full bg-[#0A0A0A] text-white border border-[#FFC20E]/50 px-4 py-2.5 shadow-[0_18px_44px_rgba(10,10,10,0.34)] flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Smartphone className="w-4 h-4 text-[#FFC20E] shrink-0" aria-hidden="true" />
              <span className="text-xs sm:text-sm font-bold truncate">
                {PWA_UPDATE_TOAST_COPY}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-testid="pwa-update-refresh-btn"
                onClick={applyUpdate}
                className="min-h-[34px] px-3.5 rounded-full bg-[#FFC20E] text-[#0A0A0A] text-xs font-extrabold inline-flex items-center gap-1.5 hover:bg-[#F2B500] active:scale-95 transition-all"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                onClick={dismissUpdate}
                aria-label="Dismiss update notification"
                className="w-7 h-7 rounded-full flex items-center justify-center text-white/65 hover:text-white hover:bg-white/10"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 5. Unit-Themed Shout-Out Celebration Banner */}
      <ShoutOutCelebrationBanner />
    </>
  );
}
