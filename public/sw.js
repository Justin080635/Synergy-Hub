/* eslint-disable no-restricted-globals */
// Synergy Hub Unified Service Worker
// - App Shell & Static Assets: Stale-While-Revalidate for instant loads + offline viewing
// - Update Flow: Prompts user with "Update available. Refresh" before activating
// - Privacy: Never caches sensitive API or Firestore responses; clears session caches on logout
// - Push Notifications: Displays warm Synergy Hub alerts with icon and opens the target screen on tap

const SW_VERSION = 'v2';
const SHELL_CACHE = `synergy-shell-${SW_VERSION}`;
const STATIC_CACHE = `synergy-static-${SW_VERSION}`;
const SESSION_CACHE = `synergy-session-${SW_VERSION}`;

const APP_SHELL_URLS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
];

const SENSITIVE_HOSTS = [
  'firestore.googleapis.com',
  'identitytoolkit.googleapis.com',
  'securetoken.googleapis.com',
  'fcm.googleapis.com',
  'fcmregistrations.googleapis.com',
  'firebaseinstallations.googleapis.com',
];

function isSensitiveRequest(url) {
  if (url.pathname.startsWith('/api/')) return true;
  return SENSITIVE_HOSTS.some((host) => url.hostname.endsWith(host));
}

function isCacheableStaticAsset(url, request) {
  if (url.origin === self.location.origin) {
    const dest = request.destination;
    if (dest === 'script' || dest === 'style' || dest === 'font' || dest === 'image' || dest === 'manifest') {
      return true;
    }
    if (
      url.pathname.startsWith('/assets/') ||
      url.pathname.startsWith('/src/') ||
      url.pathname.startsWith('/node_modules/.vite/') ||
      url.pathname.startsWith('/@')
    ) {
      return true;
    }
  }
  if (
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com'
  ) {
    return true;
  }
  return false;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) =>
      Promise.allSettled(
        APP_SHELL_URLS.map((assetUrl) =>
          fetch(new Request(assetUrl, { cache: 'reload' }))
            .then((response) => {
              if (response && response.ok) {
                return cache.put(assetUrl, response);
              }
              return undefined;
            })
            .catch(() => undefined),
        ),
      ),
    ),
  );
});

self.addEventListener('activate', (event) => {
  const allowed = new Set([SHELL_CACHE, STATIC_CACHE, SESSION_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.map((key) => (!allowed.has(key) ? caches.delete(key) : Promise.resolve(false))),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (data.type === 'CLEAR_SESSION_CACHES') {
    const port = event.ports && event.ports[0];
    event.waitUntil(
      caches
        .delete(SESSION_CACHE)
        .then(async () => {
          // Also purge any non-shell cache entries carrying user query params
          const keys = await caches.keys();
          await Promise.all(
            keys
              .filter((k) => k.startsWith('synergy-session-'))
              .map((k) => caches.delete(k)),
          );
          if (port) {
            port.postMessage({ cleared: true });
          }
        })
        .catch(() => {
          if (port) {
            port.postMessage({ cleared: false });
          }
        }),
    );
  }
});

// Stale-While-Revalidate helper for static assets & SPA shell
async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);

  const networkPromise = fetch(request)
    .then((response) => {
      if (response && (response.ok || response.type === 'opaque')) {
        cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    })
    .catch(() => null);

  if (cached) {
    return cached;
  }

  const networkResponse = await networkPromise;
  if (networkResponse) return networkResponse;

  return new Response('Offline', { status: 503, statusText: 'Offline' });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Never intercept chrome-extension or sensitive API / Firebase auth/db calls
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (isSensitiveRequest(url)) return;

  // Navigation requests (SPA pages like /dashboard, /rosters, /library, /account):
  // Serve cached app shell immediately when available while revalidating in background,
  // with clean offline fallback to /index.html so saved dashboard/roster/SOP data stays viewable.
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const shellCache = await caches.open(SHELL_CACHE);
        const sessionCache = await caches.open(SESSION_CACHE);
        const cachedPage =
          (await sessionCache.match(request)) ||
          (await shellCache.match('/')) ||
          (await shellCache.match('/index.html'));

        const networkUpdate = fetch(request)
          .then((response) => {
            if (response && response.ok) {
              sessionCache.put(request, response.clone()).catch(() => {});
              shellCache.put('/', response.clone()).catch(() => {});
            }
            return response;
          })
          .catch(() => null);

        if (cachedPage) {
          event.waitUntil(networkUpdate);
          return cachedPage;
        }

        const fresh = await networkUpdate;
        if (fresh) return fresh;

        return new Response(
          '<!doctype html><html lang="en"><body style="background:#0A0A0A;color:#FFF;font-family:sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;text-align:center;padding:24px;"><div><h1 style="color:#FFC20E;">Synergy Hub</h1><p>You are offline. Reconnect briefly to load Synergy Hub, then it will stay available offline.</p></div></body></html>',
          { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
        );
      })(),
    );
    return;
  }

  // App shell & static assets: Stale-While-Revalidate
  if (isCacheableStaticAsset(url, request)) {
    event.respondWith(staleWhileRevalidate(request, STATIC_CACHE));
  }
});

// ---------------------------------------------------------------------------
// Firebase Cloud Messaging / Web Push Delivery & Deep-Link Click Handling
// ---------------------------------------------------------------------------
function resolveSafeInternalUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return '/dashboard';
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed, self.location.origin);
    if (parsed.origin === self.location.origin) {
      return `${parsed.pathname}${parsed.search}`;
    }
  } catch {
    // Fallback to dashboard
  }
  return '/dashboard';
}

self.addEventListener('push', (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      payload = {
        notification: {
          title: 'Synergy Hub',
          body: event.data.text(),
        },
      };
    }
  }

  const notificationObj = payload.notification || {};
  const dataObj = payload.data || {};
  const title = notificationObj.title || dataObj.title || 'Synergy Hub';
  const body =
    notificationObj.body ||
    dataObj.body ||
    'You have a new update from the Technical Team.';
  const targetUrl = resolveSafeInternalUrl(dataObj.url || dataObj.click_action || '/dashboard');
  const tag = dataObj.tag || dataObj.category || 'synergy-update';

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag,
      renotify: true,
      data: {
        url: targetUrl,
        category: dataObj.category || 'general',
      },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const notifData = event.notification.data || {};
  const targetPath = resolveSafeInternalUrl(notifData.url || '/dashboard');
  const targetFullUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(async (clientList) => {
        for (const client of clientList) {
          if (client.url.startsWith(self.location.origin)) {
            try {
              client.postMessage({ type: 'SYNERGY_NAVIGATE', url: targetPath });
            } catch {
              // Ignore postMessage failures
            }
            if ('focus' in client) {
              await client.focus();
            }
            if ('navigate' in client && !client.url.endsWith(targetPath)) {
              try {
                await client.navigate(targetFullUrl);
              } catch {
                // Client postMessage will handle SPA routing cleanly
              }
            }
            return;
          }
        }
        if (self.clients.openWindow) {
          await self.clients.openWindow(targetFullUrl);
        }
      }),
  );
});
