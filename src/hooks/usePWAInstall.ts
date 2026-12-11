import { useCallback, useEffect, useState } from 'react';
import {
  isIosSafariUserAgent,
  isStandaloneDisplayMode,
  resolveInstallPromptMode,
} from '../domain/pwaNotifications';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const DISMISS_KEY_PREFIX = 'synergy_pwa_install_dismissed_';

function readDismissed(uid: string | undefined): boolean {
  if (typeof window === 'undefined' || !uid) return false;
  try {
    return window.localStorage.getItem(`${DISMISS_KEY_PREFIX}${uid}`) === '1';
  } catch {
    return false;
  }
}

function writeDismissed(uid: string | undefined): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.setItem(`${DISMISS_KEY_PREFIX}${uid}`, '1');
  } catch {
    // Non-fatal
  }
}

// Keep a module-level reference in case `beforeinstallprompt` fires before sign-in
let globalDeferredPrompt: BeforeInstallPromptEvent | null = null;
const deferredListeners = new Set<(ev: BeforeInstallPromptEvent | null) => void>();

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    globalDeferredPrompt = event as BeforeInstallPromptEvent;
    for (const cb of deferredListeners) {
      cb(globalDeferredPrompt);
    }
  });

  window.addEventListener('appinstalled', () => {
    globalDeferredPrompt = null;
    for (const cb of deferredListeners) {
      cb(null);
    }
  });
}

export function usePWAInstall(options?: {
  uid?: string;
  isAuthenticated?: boolean;
  onboardingComplete?: boolean;
}) {
  const uid = options?.uid;
  const isAuthenticated = options?.isAuthenticated ?? false;
  const onboardingComplete = options?.onboardingComplete ?? false;

  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => globalDeferredPrompt,
  );
  const [isStandalone, setIsStandalone] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const mq = window.matchMedia?.('(display-mode: standalone)')?.matches ?? false;
    const navStandalone = (navigator as Navigator & { standalone?: boolean }).standalone;
    return isStandaloneDisplayMode(mq, navStandalone);
  });
  const [isIos, setIsIos] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? isIosSafariUserAgent(navigator.userAgent) : false,
  );
  const [dismissed, setDismissed] = useState<boolean>(() => readDismissed(uid));
  const [iosModalOpen, setIosModalOpen] = useState(false);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    setDismissed(readDismissed(uid));
  }, [uid]);

  useEffect(() => {
    if (typeof navigator !== 'undefined') {
      setIsIos(isIosSafariUserAgent(navigator.userAgent));
    }

    const listener = (ev: BeforeInstallPromptEvent | null) => {
      setDeferredPrompt(ev);
    };
    deferredListeners.add(listener);

    const mediaQuery = window.matchMedia?.('(display-mode: standalone)');
    const handleDisplayModeChange = (e: MediaQueryListEvent) => {
      const navStandalone = (navigator as Navigator & { standalone?: boolean }).standalone;
      setIsStandalone(isStandaloneDisplayMode(e.matches, navStandalone));
    };
    mediaQuery?.addEventListener?.('change', handleDisplayModeChange);

    const handleInstalled = () => {
      setIsStandalone(true);
      setDeferredPrompt(null);
    };
    window.addEventListener('appinstalled', handleInstalled);

    return () => {
      deferredListeners.delete(listener);
      mediaQuery?.removeEventListener?.('change', handleDisplayModeChange);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  const promptMode = resolveInstallPromptMode({
    isAuthenticated,
    onboardingComplete,
    isStandalone,
    dismissed,
    hasNativePrompt: Boolean(deferredPrompt),
    isIos,
  });

  const dismissBanner = useCallback(() => {
    setDismissed(true);
    writeDismissed(uid);
  }, [uid]);

  const triggerInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | 'ios' | 'unavailable'> => {
    if (isStandalone) return 'accepted';
    if (deferredPrompt) {
      setInstalling(true);
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice.outcome === 'accepted') {
          globalDeferredPrompt = null;
          setDeferredPrompt(null);
          setDismissed(true);
          writeDismissed(uid);
          return 'accepted';
        }
        return 'dismissed';
      } catch {
        return 'unavailable';
      } finally {
        setInstalling(false);
      }
    }
    if (isIos) {
      setIosModalOpen(true);
      return 'ios';
    }
    setIosModalOpen(true);
    return 'unavailable';
  }, [deferredPrompt, isIos, isStandalone, uid]);

  return {
    promptMode,
    canPromptNative: Boolean(deferredPrompt),
    isIos,
    isStandalone,
    installing,
    iosModalOpen,
    openInstallInstructions: () => setIosModalOpen(true),
    closeInstallInstructions: () => setIosModalOpen(false),
    dismissBanner,
    triggerInstall,
  };
}
