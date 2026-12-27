import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { cacheNames, clientsClaim } from 'workbox-core';
import { ExpirationPlugin } from 'workbox-expiration';
import {
  cleanupOutdatedCaches,
  matchPrecache,
  precacheAndRoute,
  type PrecacheEntry,
} from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkFirst, NetworkOnly, StaleWhileRevalidate } from 'workbox-strategies';

/**
 * Eduquench Service Worker (Workbox injectManifest)
 *
 * Strategy:
 *  - Prioritize fresh code & live data when online:
 *      • NetworkOnly for mutable real-time tables (device_change_requests,
 *        notifications, user_preferences, memberships, profiles,
 *        attendance_events) and all Supabase RPCs so stale approvals or
 *        roles are NEVER served from cache.
 *      • NetworkFirst (5s timeout, 24h maxAge) for offline-readable schedules,
 *        attendance history, and payment receipts.
 *  - Prompt-safe updates: bumping SW_VERSION forces deleteOutdatedCaches() to
 *    purge previous API/page caches when the new worker activates.
 */

export const SW_VERSION = 'eduquench-sw-v3';

const CACHE_NAMES = {
  pages: `eduquench-pages-${SW_VERSION}`,
  schedule: `eduquench-api-schedule-${SW_VERSION}`,
  attendance: `eduquench-api-attendance-${SW_VERSION}`,
  payments: `eduquench-api-payments-${SW_VERSION}`,
  fontsCss: `eduquench-google-fonts-css-${SW_VERSION}`,
  fontsFiles: `eduquench-google-fonts-files-${SW_VERSION}`,
  images: `eduquench-images-${SW_VERSION}`,
} as const;

const ACTIVE_CUSTOM_CACHES = new Set<string>(Object.values(CACHE_NAMES));

// Lightweight local worker typing so tsconfig.json can keep DOM libs without conflict
interface SwManifestEntry {
  url: string;
  revision: string | null;
}

interface SwClient {
  postMessage: (message: unknown) => void;
}

interface SwExtendableEvent extends Event {
  waitUntil: (promise: Promise<unknown>) => void;
}

interface SwMessageEvent extends Event {
  data?: { type?: string };
  ports?: ReadonlyArray<{ postMessage: (message: unknown) => void }>;
  waitUntil?: (promise: Promise<unknown>) => void;
}

interface SwGlobalScope {
  __WB_MANIFEST: Array<SwManifestEntry | string>;
  registration: ServiceWorkerRegistration;
  clients: {
    claim: () => Promise<void>;
    matchAll: (options?: { type?: string; includeUncontrolled?: boolean }) => Promise<SwClient[]>;
  };
  skipWaiting: () => Promise<void>;
  addEventListener: {
    (type: 'install', listener: (event: SwExtendableEvent) => void): void;
    (type: 'activate', listener: (event: SwExtendableEvent) => void): void;
    (type: 'message', listener: (event: SwMessageEvent) => void): void;
  };
}

declare global {
  interface Window {
    __WB_MANIFEST?: Array<PrecacheEntry | string>;
  }
}

const sw = self as unknown as SwGlobalScope;

// 1. Precache build assets injected by vite-plugin-pwa and prune outdated precaches
// Note: keep `self.__WB_MANIFEST` verbatim so Workbox injectManifest locates the injection point.
precacheAndRoute(self.__WB_MANIFEST || []);
cleanupOutdatedCaches();
clientsClaim();

// 2. HTML Navigation requests: NetworkFirst so online users always load the newest app shell
registerRoute(
  ({ request, url }) =>
    request.mode === 'navigate' &&
    !url.pathname.startsWith('/api/') &&
    url.pathname !== '/version.json' &&
    url.pathname !== '/offline.html',
  async ({ event, request }) => {
    const strategy = new NetworkFirst({
      cacheName: CACHE_NAMES.pages,
      networkTimeoutSeconds: 4,
      plugins: [
        new CacheableResponsePlugin({ statuses: [0, 200] }),
        new ExpirationPlugin({ maxEntries: 12, maxAgeSeconds: 60 * 60 * 24 }),
      ],
    });
    try {
      return await strategy.handle({ event, request });
    } catch {
      const precachedShell = await matchPrecache('/index.html');
      if (precachedShell) return precachedShell;
      const offlineFallback = await matchPrecache('/offline.html');
      if (offlineFallback) return offlineFallback;
      return new Response('Offline — please reconnect to load Eduquench.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
  }
);

// 2b. Live mutable status, approval, role, notification & RPC routes: NEVER cache
registerRoute(
  ({ url }) =>
    url.pathname.startsWith('/api/') ||
    url.pathname === '/version.json' ||
    /\/rest\/v1\/(device_change_requests|notifications|user_preferences|memberships|profiles|attendance_events|rpc\/)/i.test(
      url.pathname
    ),
  new NetworkOnly()
);

// 3. Supabase REST reads: Offline-resilient schedule, classes, enrollments & organizations
registerRoute(
  ({ url, request }) =>
    request.method === 'GET' &&
    /\/rest\/v1\/(sessions|classes|enrollments|organizations)/i.test(url.pathname),
  new NetworkFirst({
    cacheName: CACHE_NAMES.schedule,
    networkTimeoutSeconds: 5,
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 }),
    ],
  })
);

// 4. Supabase REST reads: Attendance history & teacher overrides
registerRoute(
  ({ url, request }) =>
    request.method === 'GET' &&
    /\/rest\/v1\/(attendance_records|attendance_overrides|overrides)/i.test(url.pathname),
  new NetworkFirst({
    cacheName: CACHE_NAMES.attendance,
    networkTimeoutSeconds: 5,
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 }),
    ],
  })
);

// 5. Supabase REST reads: Payment & receipt status
registerRoute(
  ({ url, request }) => request.method === 'GET' && /\/rest\/v1\/payments/i.test(url.pathname),
  new NetworkFirst({
    cacheName: CACHE_NAMES.payments,
    networkTimeoutSeconds: 5,
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 40, maxAgeSeconds: 60 * 60 * 24 }),
    ],
  })
);

// 6. Google Fonts CSS (serve cached fast, refresh in background)
registerRoute(
  ({ url }) => /^https:\/\/fonts\.googleapis\.com$/i.test(url.origin),
  new StaleWhileRevalidate({
    cacheName: CACHE_NAMES.fontsCss,
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }),
    ],
  })
);

// 7. Google Fonts font binaries (immutable, CacheFirst)
registerRoute(
  ({ url }) => /^https:\/\/fonts\.gstatic\.com$/i.test(url.origin),
  new CacheFirst({
    cacheName: CACHE_NAMES.fontsFiles,
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 24, maxAgeSeconds: 60 * 60 * 24 * 365 }),
    ],
  })
);

// 8. Static images and icons
registerRoute(
  ({ url, request }) =>
    request.method === 'GET' &&
    /\.(?:png|jpg|jpeg|svg|webp|ico)$/i.test(url.pathname) &&
    !url.pathname.startsWith('/api/'),
  new StaleWhileRevalidate({
    cacheName: CACHE_NAMES.images,
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 30 }),
    ],
  })
);

/**
 * Deletes stale app caches (any older `eduquench-*` cache not matching SW_VERSION)
 * so installed PWAs never serve outdated assets or API cache schemas.
 */
async function deleteOutdatedCaches(): Promise<string[]> {
  const keys = await caches.keys();
  const activeWorkboxCaches = new Set([cacheNames.precache, cacheNames.runtime]);
  const deleted: string[] = [];

  await Promise.all(
    keys.map(async (key) => {
      const isEduquenchCache = key.startsWith('eduquench-');
      const keep = ACTIVE_CUSTOM_CACHES.has(key) || activeWorkboxCaches.has(key);
      if (isEduquenchCache && !keep) {
        const removed = await caches.delete(key);
        if (removed) deleted.push(key);
      }
    })
  );

  return deleted;
}

// Install lifecycle: activate immediately only on first install;
// otherwise wait until the user taps "Update Now" (sends SKIP_WAITING).
sw.addEventListener('install', (event) => {
  if (!sw.registration.active) {
    event.waitUntil(sw.skipWaiting());
  }
});

// Activate lifecycle: delete old caches, claim all open clients, and notify UI
sw.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      await deleteOutdatedCaches();
      await sw.clients.claim();
      const allClients = await sw.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      allClients.forEach((client) => {
        client.postMessage({ type: 'SW_ACTIVATED', version: SW_VERSION });
      });
    })()
  );
});

// Message lifecycle: handle explicit "Update Now" skipWaiting, cache cleanup, and version queries
sw.addEventListener('message', (event) => {
  const type = event.data?.type;
  if (type === 'SKIP_WAITING') {
    const promise = sw.skipWaiting();
    if (event.waitUntil) event.waitUntil(promise);
    return;
  }

  if (type === 'CLEAR_OLD_CACHES') {
    const promise = deleteOutdatedCaches();
    if (event.waitUntil) event.waitUntil(promise);
    return;
  }

  if (type === 'GET_VERSION' && event.ports?.[0]) {
    event.ports[0].postMessage({ type: 'VERSION', version: SW_VERSION });
  }
});
