/**
 * **Fetching a lazy chunk again, under a URL the browser has not seen.**
 *
 * The other half of `LazyPart`'s retry. A browser keeps a failed `import()`
 * for the life of the page and answers every later `import()` of the same URL
 * with that failure, without a request — so a room whose chunk failed to load
 * once (offline before the service worker had cached it, a dropped connection)
 * could never load again until a reload. QA measured it on #749 in Chromium
 * 151 and WebKit 26.5: three imports, one request.
 *
 * So a retry imports the chunk under a fresh query string. That only recovers
 * the room if the chunk's *own* imports cannot have failed too — the browser
 * would refuse those just the same, and they are named inside the chunk where
 * no query can reach them. `check:boot-chunk` holds that: every lazy chunk
 * imports nothing but the boot's chunks, which are loaded before anything can
 * be entered.
 *
 * The chunk's file name is not known until the bundle is written, so the build
 * writes `lazy-chunks-<version>.json` beside it (`vite.config.ts`'s
 * `lazyChunksPlugin`): every lazy chunk's source path to its file. It is
 * fetched only on a retry — which happens only when the network failed once,
 * and only succeeds once it is back. Named by version, so a page can only ever
 * read the map of its own build.
 */

import { LazyPart } from './LazyPart';

/** The map's file name for this build — one owner for the writer (`vite.config.ts`) and the reader below. */
export function lazyChunkMapFile(version: string): string {
  return `lazy-chunks-${version}.json`;
}

/** Source path (repo-relative, e.g. `src/world/reptileHouse/hall.ts`) → the chunk's file, e.g. `assets/hall-D-qwotGp.js`. */
export type LazyChunkMap = Readonly<Record<string, string>>;

let map: Promise<LazyChunkMap> | null = null;

/**
 * The one `import()` of a URL known only at run time, handed in by `main.ts`
 * ({@link installChunkImporter}) rather than written here. This module is in
 * the park's source closure (the rooms list imports it), and
 * `park-source-hash` refuses a computed `import()` anywhere in that closure,
 * because it could not follow one. This one only ever re-imports a chunk the
 * closure already follows by its literal `import()`; keeping it in `main.ts`
 * keeps the rule exceptionless. Node never refetches, so never installs one.
 */
let importUrl: ((url: string) => Promise<unknown>) | null = null;

/** `main.ts`'s run-time `import()`, for {@link refetchChunk}. */
export function installChunkImporter(importer: (url: string) => Promise<unknown>): void {
  importUrl = importer;
}

function chunkMap(quiet = false): Promise<LazyChunkMap> {
  if (!map) {
    const loading = fetch(`/${lazyChunkMapFile(__APP_VERSION__)}`, { cache: 'no-store', priority: quiet ? 'low' : 'auto' }).then((response) => {
      if (!response.ok) throw new Error(`lazy chunk map: HTTP ${response.status}`);
      if (!response.headers.get('content-type')?.includes('json')) throw new Error('lazy chunk map: not JSON');
      return response.json() as Promise<LazyChunkMap>;
    });
    // A failed fetch of the map is forgotten, so the next retry asks again.
    loading.catch(() => {
      if (map === loading) map = null;
    });
    map = loading;
  }
  return map;
}

/**
 * Imports `source`'s chunk again under `?retry=<attempt>-<now>` — a URL the
 * browser has never failed on. In the dev server there is no bundle and every
 * module is served at its source path, so that is the URL.
 */
export async function refetchChunk<T>(source: string, attempt: number): Promise<T> {
  const file = import.meta.env.DEV ? source : (await chunkMap())[source];
  if (!file) throw new Error(`lazy chunk map: no chunk for ${source}`);
  const url = new URL(`/${file}?retry=${attempt}-${Date.now()}`, location.href).href;
  if (!importUrl) throw new Error('lazy chunk retry: no importer installed — main.ts installs it at boot');
  return (await importUrl(url)) as T;
}

/**
 * Has the browser fetch `source`'s chunk after everything else it is fetching:
 * an `import()` cannot say so, and then finds it here. Without the map or the
 * file it is the `import()` that fetches it, and that tells what went wrong.
 */
async function fetchQuietly(source: string): Promise<void> {
  if (import.meta.env.DEV) return;
  try {
    const file = (await chunkMap(true))[source];
    if (file) await (await fetch(`/${file}`, { priority: 'low' })).arrayBuffer();
  } catch {
    // The import() that follows asks for it itself.
  }
}

/**
 * A `LazyPart` for a lazy chunk, retried under a fresh URL after a failure.
 *
 * `source` must be the repo-relative path of the very module `loader`
 * imports — the build's map is keyed by it. `check:boot-chunk` reads every
 * call of this in `src/` and fails if the two disagree, or if the build wrote
 * no chunk for `source`.
 */
export function chunkPart<T>(name: string, source: string, loader: () => Promise<T>, ...needs: readonly LazyPart<unknown>[]): LazyPart<T> {
  const whole = async (module: Promise<T>, quiet: boolean): Promise<T> => (await Promise.all([module, ...needs.map((part) => part.load(quiet))]))[0];
  return new LazyPart(name, (quiet) => whole(quiet ? fetchQuietly(source).then(loader) : loader(), quiet), {
    refetch: (attempt, quiet) => whole(refetchChunk<T>(source, attempt), quiet),
    files: [source, ...needs.flatMap((part) => part.files)],
  });
}
