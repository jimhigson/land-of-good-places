/// <reference lib="webworker" />
/**
 * **The service worker, and the only thing that downloads the game.**
 * `vite.config.ts` puts the list of the game's files where `self.__WB_MANIFEST`
 * stands, each with its digest, and the page itself
 * (`scripts/lib/precacheIntegrity.mjs`), and builds this into `sw.js`.
 *
 * - **A first visit.** The page waits for this worker (`boot/startPage.ts`) and
 *   then asks for the game through it. Each file is fetched here, checked, handed
 *   over and stored, once; two asks for one file share it. What the page has not
 *   asked for comes afterwards, a file at a time, whenever the page wants
 *   nothing. Once all is stored it opens offline.
 * - **A release.** The new build is stored whole beside the old one before it
 *   may take over, several files at a time: a release changes some eighty small
 *   ones, and one after another that was eighty round trips, longer than the
 *   gate waits (29 Dec 2026). If any is wrong or missing the install fails, what
 *   came is kept, and the next try asks only for the rest.
 *
 * **It never takes over by itself.** A new worker waits until the page asks
 * (`SKIP_WAITING`, `updateGateSetup.ts`), and takes a page that has none only
 * when that page asks and is of this very build: taking over under a page that
 * is playing would sweep away the files it still has to load.
 * `scripts/check-update-adoption.mts` fails if it does, and as loudly if the
 * page stops adopting a waiting build on a reload.
 */
import type { PrecacheFile } from '../../scripts/lib/precacheIntegrity.mjs';
import type { UpdateProgress } from '../updateProgress';
import { ALL_STORED, OTHER_BUILD, STORE_THE_REST, TAKE_THIS_PAGE } from './messages';

declare const self: ServiceWorkerGlobalScope & { readonly __WB_MANIFEST: readonly PrecacheFile[] };

/** As many as a browser opens to one host over HTTP/1. */
const FILES_AT_ONCE = 6;
/** One lost answer does not cost her the park: asked again after these, then the page is told. */
const AGAIN_AFTER_MS = [300, 1000] as const;
/** The page has everything it wants once it has asked for nothing for so long. */
const QUIET_FOR_MS = 1000;
const LOOK_AGAIN_MS = 200;

/** One of the game's files, and the name it is stored under. */
interface GameFile {
  readonly key: string;
  readonly path: string;
  readonly integrity: string;
}

const manifest = self.__WB_MANIFEST;
const files: readonly GameFile[] = manifest
  .filter(({ page }) => page === undefined)
  .map(({ url, revision, integrity = '' }) => {
    const at = new URL(url, self.location.href);
    const path = at.pathname;
    // Workbox stored them until 30 Dec 2026: the same names in the same store,
    // so that nobody downloads the game again.
    if (revision) at.searchParams.set('__WB_REVISION__', revision);
    return { key: at.href, path, integrity };
  });
const byPath = new Map(files.map((file) => [file.path, file]));
const pageText = manifest.find(({ page }) => page !== undefined)?.page ?? '';

const store = self.caches.open(`workbox-precache-v2-${self.registration.scope}`);
const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

/** On their way, or being stored. */
const coming = new Map<string, { readonly whole: Promise<Response>; readonly stored: Promise<void> }>();

async function download({ path, integrity }: GameFile, priority: RequestPriority): Promise<Response> {
  for (let tries = 0; ; tries += 1) {
    try {
      // Kept here, and nowhere else: `no-store`, or the browser keeps a second
      // copy, and a wrong answer with it.
      const response = await fetch(path, { cache: 'no-store', credentials: 'same-origin', integrity, priority });
      if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
      return response;
    } catch (error) {
      const after = AGAIN_AFTER_MS[tries];
      if (after === undefined || !self.navigator.onLine) throw error;
      await wait(after);
    }
  }
}

/** `file`, fetched once however many ask, and stored. Each who asks gets a copy of their own. */
async function bring(event: ExtendableEvent, file: GameFile, priority: RequestPriority): Promise<Response> {
  let on = coming.get(file.key);
  if (!on) {
    const whole = download(file, priority);
    const stored = whole.then(async (response) => (await store).put(file.key, response.clone()));
    on = { whole, stored };
    coming.set(file.key, on);
    event.waitUntil(stored.catch(() => undefined).finally(() => coming.delete(file.key)));
  }
  return (await on.whole).clone();
}

const isStored = async (): Promise<ReadonlySet<string>> => new Set((await (await store).keys()).map((request) => request.url));

// ------------------------------------------------------------ a release

async function say(message: unknown): Promise<void> {
  for (const page of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) page.postMessage(message);
}

async function storeAll(): Promise<void> {
  const stored = await isStored();
  const missing = files.filter(({ key }) => !stored.has(key));
  const wrong: unknown[] = [];
  let arrived = 0;
  const tell = (): void => void say({ type: 'lgp-update-progress', arrived, of: missing.length } satisfies UpdateProgress);
  tell();
  const next = missing.values();
  const inTurn = async (): Promise<void> => {
    for (const file of next) {
      try {
        const response = await download(file, 'auto');
        await (await store).put(file.key, response);
        arrived += 1;
        tell();
      } catch (error) {
        wrong.push(error);
      }
    }
  };
  await Promise.all(Array.from({ length: FILES_AT_ONCE }, inTurn));
  if (wrong.length > 0) throw wrong[0];
}

/** What only the build before this one had. */
async function sweep(): Promise<void> {
  const ours = new Set(files.map(({ key }) => key));
  const cache = await store;
  for (const request of await cache.keys()) if (!ours.has(request.url)) await cache.delete(request);
}

// ------------------------------------------------------- a first visit

let askedAt = 0;
let asking = 0;

async function answer(event: FetchEvent, file: GameFile): Promise<Response> {
  const kept = await (await store).match(file.key, { ignoreVary: true });
  if (kept) return kept;
  asking += 1;
  try {
    return await bring(event, file, 'high');
  } finally {
    asking -= 1;
    askedAt = performance.now();
  }
}

/** Under way already, if it is: every page asks, and goes on asking until all is stored. */
let storing: Promise<void> | null = null;

async function storeTheRest(event: ExtendableEvent): Promise<void> {
  const stored = await isStored();
  let failed = false;
  for (const file of files) {
    if (stored.has(file.key)) continue;
    while (asking > 0 || performance.now() - askedAt < QUIET_FOR_MS) await wait(LOOK_AGAIN_MS);
    // A newer build is coming, whole: it brings all of its own.
    if (self.registration.installing) return;
    const cache = await store;
    if (await cache.match(file.key, { ignoreVary: true })) continue;
    try {
      await bring(event, file, 'low');
      await coming.get(file.key)?.stored;
    } catch {
      failed = true;
    }
  }
  if (!failed && (await isStored()).size >= files.length) await say({ type: ALL_STORED });
}

// ------------------------------------------------------------- the events

self.addEventListener('install', (event) => {
  if (self.registration.active) event.waitUntil(storeAll());
});
self.addEventListener('activate', (event) => event.waitUntil(sweep()));
self.addEventListener('message', (event) => {
  const { type, entry } = (event.data ?? {}) as { type?: unknown; entry?: string };
  if (type === 'SKIP_WAITING') void self.skipWaiting();
  if (type === TAKE_THIS_PAGE) {
    if (entry !== undefined && byPath.has(entry)) event.waitUntil(self.clients.claim());
    else event.source?.postMessage({ type: OTHER_BUILD });
  }
  if (type === STORE_THE_REST) {
    event.waitUntil(
      (storing ??= storeTheRest(event).finally(() => {
        storing = null;
      })),
    );
  }
});
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(new Response(pageText, { headers: { 'content-type': 'text/html; charset=utf-8' } }));
    return;
  }
  // Whatever follows the `?`: a script the browser was once refused is asked for by a new name (`lazyChunks.ts`).
  const file = byPath.get(url.pathname);
  if (file) event.respondWith(answer(event, file));
});
