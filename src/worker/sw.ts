/// <reference lib="webworker" />
/**
 * **The service worker**: the whole game, stored on the device, so that it
 * opens offline and at once. `vite.config.ts` puts the list of files where
 * `self.__WB_MANIFEST` stands, each with its digest
 * (`scripts/lib/precacheIntegrity.mjs`), and builds this into `sw.js`.
 *
 * Workbox does the storing, answering and tidying. Two things are ours:
 *
 * - **A new build's files come several at a time.** Workbox asks for one,
 *   waits, and asks for the next. A release changes some eighty small files,
 *   so on a phone the wait was eighty round trips: at 400 ms each, longer than
 *   the gate waits, and she got the old game (29 Dec 2026).
 * - **It says how far it is** ({@link UpdateProgress}), so the gate can tell a
 *   slow network from a stopped one.
 *
 * It never takes over by itself: a new worker waits until the page asks it to
 * (`SKIP_WAITING`, `src/updateGateSetup.ts`), and it does not claim open pages.
 * Taking over under a page that is playing would sweep away the files that
 * page still has to load. `scripts/check-update-adoption.mts` fails if it does,
 * and as loudly if the page stops adopting a waiting build on a reload.
 */
import { PrecacheController, PrecacheRoute, cleanupOutdatedCaches } from 'workbox-precaching';
import type { PrecacheEntry } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import type { UpdateProgress } from '../updateProgress';

declare const self: ServiceWorkerGlobalScope;

/**
 * As many as a browser opens to one host over HTTP/1. Only for an update: on a
 * first visit she is playing meanwhile, and what a door or a ride wants comes
 * over the same line, so the worker takes a few, and asks for each quietly.
 */
const FILES_AT_ONCE = 6;
const FILES_AT_ONCE_AT_FIRST = 2;

const files = self.__WB_MANIFEST as PrecacheEntry[];
const precache = new PrecacheController();
precache.addToCacheList(files);

async function say(arrived: number, of: number): Promise<void> {
  const progress: UpdateProgress = { type: 'lgp-update-progress', arrived, of };
  for (const page of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) page.postMessage(progress);
}

/**
 * Stores every file not stored yet, then fails if any was wrong or did not
 * come. The rest are kept, so the next try asks only for those.
 */
async function store(event: ExtendableEvent): Promise<void> {
  const cache = await self.caches.open(precache.strategy.cacheName);
  const stored = new Set((await cache.keys()).map((request) => request.url));
  const missing = files.filter(({ url }) => !stored.has(precache.getCacheKeyForURL(url) ?? ''));
  const wrong: unknown[] = [];
  let arrived = 0;
  void say(arrived, missing.length);
  const next = missing.values();
  const first = !self.registration.active;
  const fetchInTurn = async (): Promise<void> => {
    for (const { url, revision, integrity } of next) {
      // Always there: `addToCacheList` made one for each.
      const cacheKey = precache.getCacheKeyForURL(url) ?? url;
      const request = new Request(url, {
        cache: revision ? 'reload' : 'default',
        credentials: 'same-origin',
        ...(first ? { priority: 'low' } : {}),
        ...(integrity ? { integrity } : {}),
      });
      try {
        await Promise.all(precache.strategy.handleAll({ params: { cacheKey }, request, event }));
        arrived += 1;
        void say(arrived, missing.length);
      } catch (error) {
        wrong.push(error);
      }
    }
  };
  await Promise.all(Array.from({ length: first ? FILES_AT_ONCE_AT_FIRST : FILES_AT_ONCE }, fetchInTurn));
  if (wrong.length > 0) throw wrong[0];
}

self.addEventListener('install', (event) => event.waitUntil(store(event)));
self.addEventListener('activate', (event) => void precache.activate(event));
self.addEventListener('message', (event) => {
  if ((event.data as { type?: unknown } | null)?.type === 'SKIP_WAITING') void self.skipWaiting();
});
cleanupOutdatedCaches();
registerRoute(new PrecacheRoute(precache));
registerRoute(new NavigationRoute(precache.createHandlerBoundToURL('index.html')));
