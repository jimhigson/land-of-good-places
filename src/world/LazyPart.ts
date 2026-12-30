/**
 * **A part of the game that is fetched when she goes into it, not at boot.**
 *
 * Every interior's furnishings and every heavy kit it is drawn from is a lazy
 * chunk of its own (Jim, 12 Nov 2026: *"all interiors should be loaded
 * on-demand on entering that room"*). One of these wraps the dynamic `import()`
 * of such a chunk, so that every road in — a door, a deep link, a save that
 * restores inside the room, a Node check — asks the same object, and the module
 * is fetched once however many ask.
 *
 * Three ways it gets loaded, one per kind of caller:
 *
 * - **A door**, at play: `load()` behind the closing iris
 *   (`SpaceManager.changeTo`'s `ready`), which holds shut until it lands.
 * - **The boot**, for a save that restores inside a room or a deep link that
 *   starts in one: `main.ts` awaits `load()` before `new Game`, so the building
 *   finds it {@link loaded} and furnishes the room in its constructor, exactly
 *   as it always did.
 * - **Node**, where every check builds the whole park: `provide()` hands over a
 *   statically imported module (`scripts/lib/eagerInteriors.mts`), so a
 *   headless build is furnished synchronously and measures what it always
 *   measured.
 */
/**
 * How long a fetch may take before it counts as failed, in milliseconds.
 *
 * Every chunk is precached, so a real load is a disk read; this is not a
 * budget for slow networks. It exists so that a fetch which **hangs** — never
 * resolving and never rejecting — turns into the failure path every caller
 * already has (the iris opens on her where she was, the curtain opens on the
 * park, the held park is let go) rather than a door, a curtain or a book that
 * waits for ever with nothing she can press.
 */
export const LAZY_PART_TIMEOUT_MS = 20_000;

/**
 * **The dev server has no hang guard** — `null`, never a deadline.
 *
 * Vite's dev server compiles a module graph the first time it is asked for, so
 * a lazy chunk's first load there is not a disk read: the book reader's graph
 * (a hundred-odd modules, the 600 KB story-props kit among them) measured 14 s
 * to arrive and 24 s to build on a cold server under SwiftShader, either side
 * of the 20 s deadline. That race was #752's flaky `check:book-reader`: on a
 * slow runner the reader was given up on five seconds before it arrived, the
 * book never opened, and the check timed out two minutes later; re-run on a
 * warm cache, it passed. Every served check runs on the dev server, so a
 * deadline there makes them all depend on how fast the runner compiles. The
 * built game keeps the guard: its chunks are precached files.
 */
function defaultTimeoutMs(): number | null {
  const env = (import.meta as { env?: { DEV?: boolean } }).env;
  return env?.DEV ? null : LAZY_PART_TIMEOUT_MS;
}

/**
 * After a failed fetch, how long before another `load()` may try again, in
 * milliseconds. Until then `load()` answers with the same failure at once.
 *
 * Callers ask freely — the Reptile House asks every frame she is near its
 * door — so without this a failed room would refetch sixty times a second.
 */
export const LAZY_PART_RETRY_AFTER_MS = 4_000;

/**
 * **Quick second and third tries inside one `load()`**, in milliseconds before
 * each: a fetch that fails is tried again under a fresh URL ({@link
 * LazyPartOptions.refetch}) after each of these pauses before the caller hears
 * of it.
 *
 * Jim, 19 Dec 2026, underground on a dropped connection: *"in case of failure
 * to dynamically load a ride or view etc, it should just exit that space, not
 * crash"*. Every caller already has its way out (the iris opens on her where
 * she was, the curtain opens on the park); what a flaky connection needed as
 * well was not to take that way out on the first dropped request. A blip that
 * clears within two seconds now costs her a short wait, not a refused door —
 * and at boot, where five model chunks are awaited before the park can open
 * (`main.ts`'s `loadGame`), not the "could not open" card.
 *
 * Only a part that can fetch afresh retries: the browser answers a second
 * `import()` of a URL that failed with the same failure, without a request, so
 * a part with no `refetch` would only be waiting to fail again. Every lazy
 * chunk has one (`lazyChunks.ts`'s `chunkPart`); a part built from other parts
 * (`KEEB_KERB_PET_BODY`) is retried by them.
 */
export const LAZY_PART_QUICK_RETRY_MS: readonly number[] = [500, 1_500];

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Fetches started by any part and not yet settled — see {@link lazyPartsFetching}. */
let fetching = 0;

/**
 * **How many lazy parts are on their way right now**, across every part.
 *
 * `?clock=` (`core/checkClock.ts`) does not step the world while this is
 * non-zero: a part lands when the disk says, and a world that ran on
 * underneath would be at a different moment on every machine when it did.
 * Counted from the start of a fetch to its settling, success or failure, so a
 * part that fails cannot hold the clock for ever.
 */
export function lazyPartsFetching(): number {
  return fetching;
}

/** Of those, the ones somebody is waiting for: asked for at least once without `quiet`. */
let wanted = 0;

/** How many lazy parts on their way somebody is waiting for: what nobody has asked for yet stands back for these (`laterParts.ts`). */
export function lazyPartsWanted(): number {
  return wanted;
}

type Values<Parts extends readonly LazyPart<unknown>[]> = { readonly [I in keyof Parts]: Parts[I] extends LazyPart<infer T> ? T : never };

/**
 * **Several parts that are only any use together** — a room and the models it
 * is built with. One list to fetch and to be handed, so that a room cannot be
 * built with something nobody has waited for.
 */
export function allOf<const Parts extends readonly LazyPart<unknown>[]>(...parts: Parts): { readonly loaded: Values<Parts> | null; load(): Promise<Values<Parts>> } {
  return {
    get loaded() {
      const values = parts.map((part) => part.loaded);
      return values.includes(null) ? null : (values as unknown as Values<Parts>);
    },
    load: () => Promise.all(parts.map((part) => part.load())) as unknown as Promise<Values<Parts>>,
  };
}

/** What a {@link LazyPart} tells a watcher: a fetch started, landed, or failed. */
export type LazyPartEvent = 'started' | 'loaded' | 'failed';

/**
 * `?perf=1` only (`core/perfAttribution.ts`): told of every fetch that starts
 * and settles, so a slow frame can say a part landed in it. `null` — one null
 * check a fetch — without the flag.
 */
let watcher: ((name: string, event: LazyPartEvent) => void) | null = null;

export function watchLazyParts(listener: ((name: string, event: LazyPartEvent) => void) | null): void {
  watcher = listener;
}

/** How a `LazyPart` is built. */
export interface LazyPartOptions<T> {
  /**
   * {@link LAZY_PART_TIMEOUT_MS} in a built game, none on the dev server
   * (`defaultTimeoutMs`); `null` for none at all.
   */
  readonly timeoutMs?: number | null;
  /** {@link LAZY_PART_RETRY_AFTER_MS} unless a test needs it shorter. */
  readonly retryAfterMs?: number;
  /**
   * **How to fetch it again after a failure, so the fetch really happens.**
   *
   * A browser remembers a failed `import()` for the life of the page and
   * answers every later `import()` of that URL with the same failure, without
   * a request (QA on #749: Chromium 151 and WebKit 26.5 both, three imports and
   * one request). So retrying the same `loader` can never recover — a room
   * that failed once was gone until a reload. This is called instead for every
   * attempt after a real failure, with the attempt number, and must fetch the
   * module under a URL the browser has not seen: `lazyChunks.ts`'s
   * `refetchChunk` does, from the module's source path.
   */
  readonly refetch?: (attempt: number, quiet: boolean) => Promise<T>;
  /** What it is fetched from: a chunk's source (repo-relative) or a model's URL, its needs' included. For `check:boot-chunk`. */
  readonly files?: readonly string[];
  /** {@link LAZY_PART_QUICK_RETRY_MS} unless a test needs it shorter. */
  readonly quickRetryMs?: readonly number[];
}

export class LazyPart<T> {
  readonly name: string;
  /** {@link LazyPartOptions.files}. */
  readonly files: readonly string[];
  private readonly loader: (quiet: boolean) => Promise<T>;
  private readonly timeoutMs: number | null;
  private readonly retryAfterMs: number;
  private readonly refetch: ((attempt: number, quiet: boolean) => Promise<T>) | null;
  private readonly quickRetryMs: readonly number[];
  private value: T | null = null;
  /** {@link whenHere}. */
  private readonly waiting: (() => void)[] = [];
  private pending: Promise<T> | null = null;
  /**
   * The fetch itself, without the deadline — **kept when the deadline gives up
   * on it**. A fetch that is slow rather than hung still lands, into
   * {@link loaded}, and the next `load()` joins it instead of starting another.
   * Dropping it was half of #752's flake: the reader arrived five seconds after
   * it had been given up on, and was thrown away.
   */
  private inflight: Promise<T> | null = null;
  /** Fetches that have failed so far; the next attempt after one goes through {@link refetch}. */
  private failures = 0;
  /** The last failure, and when another attempt may be made. */
  private lastError: unknown = null;
  /** The last failure was of a fetch nobody was waiting for, and so is not her answer. */
  private failedQuietly = false;
  /** Somebody is waiting for the fetch on its way. */
  private isWanted = false;
  private retryAt = 0;

  constructor(name: string, loader: (quiet: boolean) => Promise<T>, options: LazyPartOptions<T> = {}) {
    this.name = name;
    this.files = options.files ?? [];
    this.loader = loader;
    this.timeoutMs = options.timeoutMs === undefined ? defaultTimeoutMs() : options.timeoutMs;
    this.retryAfterMs = options.retryAfterMs ?? LAZY_PART_RETRY_AFTER_MS;
    this.refetch = options.refetch ?? null;
    this.quickRetryMs = options.quickRetryMs ?? LAZY_PART_QUICK_RETRY_MS;
  }

  /** The module, once it is here; `null` until then. */
  get loaded(): T | null {
    return this.value;
  }

  /**
   * Calls `then` once it is here, at once if it is, and does not ask
   * for it: for what is fetched after the start in its own turn
   * (`laterParts.ts`).
   */
  whenHere(then: (value: T) => void): void {
    if (this.value) then(this.value);
    else
      this.waiting.push(() => {
        if (this.value) then(this.value);
      });
  }

  private here(value: T): void {
    if (this.value) return;
    this.value = value;
    for (const then of this.waiting.splice(0)) then();
  }

  /** Is it on its way, or lately failed and not to be asked for again yet? For a caller that asks every frame. */
  get fetching(): boolean {
    return this.pending !== null || (this.failures > 0 && Date.now() < this.retryAt);
  }

  /**
   * Fetches the module, once: every caller while it is on its way gets the
   * same promise. A failed fetch is first tried again a couple of times, at
   * once ({@link LAZY_PART_QUICK_RETRY_MS}). It rejects on a fetch that fails
   * all of those, or one still not here after
   * {@link LAZY_PART_TIMEOUT_MS}. A later call tries again — but not until
   * {@link LAZY_PART_RETRY_AFTER_MS} has passed (before that it rejects at
   * once with the same failure), and then under a fresh URL ({@link
   * LazyPartOptions.refetch}), because the browser will not fetch the old one
   * again. `quiet`: nobody is waiting for it, so the browser is told to put
   * every other request first (`laterParts.ts`).
   */
  load(quiet = false): Promise<T> {
    if (this.value) return Promise.resolve(this.value);
    if (this.pending) {
      // Given up on for whoever was not waiting is not given up on for her: it is asked for again.
      const joined = this.pending;
      if (quiet || this.isWanted) return joined;
      this.want();
      return joined.catch(() => this.load());
    }
    if (this.failures > 0 && Date.now() < this.retryAt && (quiet || !this.failedQuietly)) return Promise.reject(this.lastError);
    if (!quiet) this.want();
    const attempt = this.failures;
    let fetch = this.inflight;
    if (!fetch) {
      // A failed fetch is tried again at once, a few times, under fresh URLs
      // ({@link LAZY_PART_QUICK_RETRY_MS}) before anyone hears of it.
      const fetchIt = async (): Promise<T> => {
        try {
          return await this.fetchOnce(attempt, quiet);
        } catch (error) {
          if (!this.refetch) throw error;
          let last: unknown = error;
          for (const [index, ms] of this.quickRetryMs.entries()) {
            await pause(ms);
            try {
              return await this.fetchOnce(attempt + index + 1, quiet);
            } catch (again) {
              last = again;
            }
          }
          throw last;
        }
      };
      const started: Promise<T> = Promise.resolve().then(fetchIt);
      fetch = started;
      this.inflight = started;
      fetching += 1;
      watcher?.(this.name, 'started');
      started.then(
        (value) => {
          fetching -= 1;
          this.here(value);
          if (this.inflight === started) this.inflight = null;
          watcher?.(this.name, 'loaded');
        },
        () => {
          fetching -= 1;
          if (this.inflight === started) this.inflight = null;
          watcher?.(this.name, 'failed');
        },
      );
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const raced =
      this.timeoutMs === null
        ? fetch
        : Promise.race([
            fetch,
            new Promise<never>((_, reject) => {
              timer = setTimeout(() => reject(new Error(`${this.name} did not arrive within ${this.timeoutMs} ms`)), this.timeoutMs ?? 0);
            }),
          ]);
    const pending = raced
      .finally(() => {
        clearTimeout(timer);
        if (this.isWanted) wanted -= 1;
        this.isWanted = false;
      })
      .then(
        (value) => {
          this.here(value);
          this.pending = null;
          return value;
        },
        (error: unknown) => {
          this.pending = null;
          this.failedQuietly = quiet;
          this.failures += 1;
          this.lastError = error;
          this.retryAt = Date.now() + this.retryAfterMs;
          throw error;
        },
      );
    this.pending = pending;
    return pending;
  }

  private want(): void {
    if (this.isWanted) return;
    this.isWanted = true;
    wanted += 1;
  }

  /**
   * One fetch. The first ever is the plain `import()`; any after a failure
   * goes through {@link refetch}, because the plain loader rejects at once
   * once the browser has seen it fail.
   */
  private fetchOnce(attempt: number, quiet: boolean): Promise<T> {
    if (attempt === 0 || !this.refetch) return this.loader(quiet);
    const refetch = this.refetch;
    return this.loader(quiet).catch(() => refetch(attempt, quiet));
  }

  /** Hands over a module imported statically — Node's checks, which build every room up front. */
  provide(value: T): void {
    this.here(value);
  }
}
