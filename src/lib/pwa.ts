import type { FormattedPushPayload } from '../domain/pwaNotifications';

type UpdateListener = (waitingWorker: ServiceWorker | null) => void;
type NavigateListener = (url: string) => void;

let swRegistrationPromise: Promise<ServiceWorkerRegistration | null> | null = null;
let waitingSw: ServiceWorker | null = null;
let refreshingOnControllerChange = false;
const updateListeners = new Set<UpdateListener>();
const navigateListeners = new Set<NavigateListener>();

function emitUpdateStatus(worker: ServiceWorker | null): void {
  waitingSw = worker;
  for (const listener of updateListeners) {
    listener(worker);
  }
}

export function subscribeToSwUpdate(listener: UpdateListener): () => void {
  updateListeners.add(listener);
  if (waitingSw) {
    listener(waitingSw);
  }
  return () => {
    updateListeners.delete(listener);
  };
}

export function subscribeToSwNavigate(listener: NavigateListener): () => void {
  navigateListeners.add(listener);
  return () => {
    navigateListeners.delete(listener);
  };
}

export function registerSynergyServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return Promise.resolve(null);
  }

  if (swRegistrationPromise) {
    return swRegistrationPromise;
  }

  navigator.serviceWorker.addEventListener('message', (event) => {
    const data = event.data as { type?: string; url?: string } | null;
    if (data?.type === 'SYNERGY_NAVIGATE' && typeof data.url === 'string') {
      for (const listener of navigateListeners) {
        listener(data.url);
      }
    }
  });

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshingOnControllerChange) return;
    // Reload only when the user explicitly accepted a waiting update
    if (waitingSw === null) return;
    refreshingOnControllerChange = true;
    window.location.reload();
  });

  swRegistrationPromise = navigator.serviceWorker
    .register('/sw.js', { scope: '/' })
    .then((registration) => {
      if (registration.waiting && navigator.serviceWorker.controller) {
        emitUpdateStatus(registration.waiting);
      }

      registration.addEventListener('updatefound', () => {
        const installing = registration.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (
            installing.state === 'installed' &&
            navigator.serviceWorker.controller
          ) {
            emitUpdateStatus(registration.waiting ?? installing);
          }
        });
      });

      // Check for updates periodically while app stays open
      window.setInterval(() => {
        registration.update().catch(() => {});
      }, 30 * 60 * 1000);

      return registration;
    })
    .catch((err) => {
      console.warn('[PWA] Service worker registration skipped:', err);
      return null;
    });

  return swRegistrationPromise;
}

export function applyServiceWorkerUpdate(): void {
  if (waitingSw) {
    refreshingOnControllerChange = false;
    waitingSw.postMessage({ type: 'SKIP_WAITING' });
    return;
  }
  if (typeof window !== 'undefined') {
    window.location.reload();
  }
}

export async function clearServiceWorkerSessionCaches(): Promise<void> {
  if (typeof window === 'undefined') return;

  // 1. Ask active SW to purge session caches
  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration('/');
      const target = reg?.active || navigator.serviceWorker.controller;
      if (target) {
        await new Promise<void>((resolve) => {
          const channel = new MessageChannel();
          const timer = window.setTimeout(resolve, 600);
          channel.port1.onmessage = () => {
            window.clearTimeout(timer);
            resolve();
          };
          target.postMessage({ type: 'CLEAR_SESSION_CACHES' }, [channel.port2]);
        });
      }
    } catch {
      // Fall through to direct Cache Storage purge
    }
  }

  // 2. Direct Cache Storage safeguard for session caches
  if ('caches' in window) {
    try {
      const keys = await window.caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith('synergy-session-'))
          .map((key) => window.caches.delete(key)),
      );
    } catch {
      // Ignore if Cache API unavailable
    }
  }
}

/**
 * Displays a notification using the active Service Worker registration (so tapping
 * triggers the real SW `notificationclick` deep-link handler), falling back cleanly
 * to the Window Notification API when needed.
 */
export async function showSynergyDeviceNotification(
  payload: FormattedPushPayload,
): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (window.Notification.permission !== 'granted') {
    return false;
  }

  try {
    if ('serviceWorker' in navigator) {
      const reg =
        (await navigator.serviceWorker.getRegistration('/')) ||
        (await registerSynergyServiceWorker());
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(payload.title, {
          body: payload.body,
          icon: payload.icon,
          badge: payload.badge,
          tag: payload.tag,
          data: {
            url: payload.url,
            category: payload.category,
          },
        });
        return true;
      }
    }
  } catch {
    // Fall back to direct Notification constructor below
  }

  try {
    const notif = new window.Notification(payload.title, {
      body: payload.body,
      icon: payload.icon,
      badge: payload.badge,
      tag: payload.tag,
      data: { url: payload.url, category: payload.category },
    });
    notif.onclick = () => {
      window.focus();
      if (payload.url && window.location.pathname !== payload.url) {
        window.history.pushState({}, '', payload.url);
        window.dispatchEvent(new PopStateEvent('popstate'));
      }
      notif.close();
    };
    return true;
  } catch {
    return false;
  }
}
