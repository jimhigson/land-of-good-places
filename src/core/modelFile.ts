import { LazyPart } from '../world/LazyPart';

/**
 * **The one owner of a model file's bytes** — every `.glb` in
 * `src/art/assets/`, fetched as the binary it is and let go of once read.
 *
 * A model used to ship as a base64 string inside a script: a third bigger to
 * download, and held by the browser as program text for the life of the page.
 * Now a module that reads a model imports its URL and asks for its bytes:
 *
 * ```ts
 * import petsUrl from '../assets/pets.glb?url';
 * const parts = readGlbParts(modelBytes(petsUrl));
 * ```
 *
 * **It asks synchronously, as its module evaluates**, so the bytes must be here
 * by then. Nobody lists them by hand: `modelFilesPlugin` (`vite.config.ts`)
 * walks what each `import()` in the game reaches, and has it fetch those
 * modules' models first ({@link loadModels}). Models the boot reaches are also
 * preloaded by the page itself. A model that is not here throws, naming itself.
 *
 * A model fetched on its own, at a moment the game chooses, is a
 * {@link modelPart}: its URL is imported as `?later&url`, which the plugin
 * leaves alone.
 *
 * **Node** — every check and script — has no `fetch` of these: the hook every
 * script runs under (`scripts/lib/modelReader.mjs`), and the test suite's
 * setup, hand over a reader instead, and every part is here from the start.
 */

/** Node's reader, installed before anything of the game is imported. */
const reader = (): ((url: string) => ArrayBuffer) | undefined =>
  (globalThis as { __LGP_READ_MODEL__?: (url: string) => ArrayBuffer }).__LGP_READ_MODEL__;

/** Arrived, and not yet read. */
const arrived = new Map<string, ArrayBuffer>();
/** On their way. */
const coming = new Map<string, Promise<void>>();
/** Read, and let go of: never fetched again. */
const read = new Set<string>();

/** One dropped request does not cost her the room: it is asked for again after this pause. */
const RETRY_AFTER_MS = 500;

/**
 * The one way of asking that both WebKit and Chrome answer with what the page
 * has already asked for by `<link rel="preload" as="fetch">` (without
 * `crossorigin`): asked any other way, WebKit downloads every file twice. The
 * files are the game's own, so nothing is hidden from it.
 * `vite.config.ts` asks for the physics engine the same way.
 */
const AS_PRELOADED: RequestInit = { mode: 'no-cors', credentials: 'include' };

async function fetchModel(url: string, quiet: boolean): Promise<ArrayBuffer> {
  // Without the `?later` its import carries: the worker keeps the file under
  // its plain name, so asked for with a query it is not there offline.
  const response = await fetch(url.replace(/\?.*$/, ''), quiet ? { ...AS_PRELOADED, priority: 'low' } : AS_PRELOADED);
  if (!response.ok) throw new Error(`model ${url}: HTTP ${response.status}`);
  const bytes = await response.arrayBuffer();
  // A server that answers a missing file with the page itself says 200.
  if (bytes.byteLength < 12 || new DataView(bytes).getUint32(0, true) !== 0x46546c67) throw new Error(`model ${url}: not a .glb`);
  return bytes;
}

function loadModel(url: string, quiet: boolean): Promise<void> {
  if (read.has(url) || arrived.has(url)) return Promise.resolve();
  let loading = coming.get(url);
  if (!loading) {
    loading = fetchModel(url, quiet)
      .catch(async () => {
        await new Promise((resolve) => setTimeout(resolve, RETRY_AFTER_MS));
        return fetchModel(url, quiet);
      })
      .then((bytes) => {
        arrived.set(url, bytes);
      })
      .finally(() => coming.delete(url));
    coming.set(url, loading);
  }
  return loading;
}

/** Fetches every one of `urls` not here already, `quiet`ly after everything else the page is fetching. Rejects if one cannot be had; asking again tries it again. */
export async function loadModels(urls: readonly string[], quiet = false): Promise<void> {
  if (reader()) return;
  await Promise.all(urls.map((url) => loadModel(url, quiet)));
}

/** A model's bytes, **handed over**: this lets go of them, so whoever asks keeps them or drops them. */
export function modelBytes(url: string): ArrayBuffer {
  const fromDisk = reader();
  if (fromDisk) return fromDisk(url);
  const bytes = arrived.get(url);
  if (!bytes) {
    throw new Error(
      read.has(url)
        ? `model ${url} was read already, and its bytes let go of: keep what was made from them`
        : `model ${url} is not here yet: the import() that reached this module did not fetch it first (vite.config.ts's modelFilesPlugin)`,
    );
  }
  arrived.delete(url);
  read.add(url);
  return bytes;
}

/**
 * A model a {@link modelPart} fetched, and the proof that it is here: what
 * draws with a model that comes late asks for this, and only the part itself
 * can give it (`await part.load()`, or `part.loaded` when that is not `null`).
 * `Name` keeps one model's from being taken for another's.
 */
export interface ModelFile<Name extends string = string> {
  readonly name: Name;
  /** {@link modelBytes}: once. */
  readonly bytes: () => ArrayBuffer;
}

/** A `LazyPart` that is one model file, imported as `./x.glb?later&url`. In Node it is always here. */
export function modelPart<const Name extends string>(name: Name, url: string): LazyPart<ModelFile<Name>> {
  const file: ModelFile<Name> = { name, bytes: () => modelBytes(url) };
  const part = new LazyPart<ModelFile<Name>>(name, (quiet) => loadModels([url], quiet).then(() => file), {
    refetch: (_attempt, quiet) => loadModels([url], quiet).then(() => file),
    files: [url],
  });
  if (reader()) part.provide(file);
  return part;
}
