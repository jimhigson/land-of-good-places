import { modelPart } from '../../core/modelFile';
import { PALETTE } from '../../core/palette';
import { chunkPart } from '../../world/lazyChunks';
import type { MiniGame } from '../types';
import keebKerbUrl from '../../art/assets/keebKerb.glb?later&url';
import type * as KeebKerbModule from './KeebKerb';
import { lipsAt, MOUTH, MOUTH_MORPH, mouthOf, outInMouth } from './mouth';

/**
 * **The Adventures of Keeb-Kerb — the contract the park uses** (issue #791).
 *
 * The arcade cabinet, the save and the keychain are the park's; the game is
 * this folder's. Everything they say to each other goes through this file, and
 * this file is deliberately light: it pulls in no game code, so importing it
 * from the park's boot path costs a few constants and one lazy loader. The game
 * itself is its own chunk, fetched behind the curtain on the visit that needs
 * it (`check:boot-chunk`).
 *
 * The whole recipe, for whoever owns the cabinet:
 *
 * ```ts
 * {
 *   id: KEEB_KERB_ID,
 *   title: KEEB_KERB_TITLE,
 *   accent: KEEB_KERB_ACCENT,
 *   // Called on every visit, so the progress is read fresh each time.
 *   create: () => loadKeebKerb({
 *     reachedLevel: save.keebKerb.reachedLevel,
 *     finished: save.keebKerb.finished,
 *     onProgress: (reachedLevel) => save.keebKerb.reachedLevel = reachedLevel,
 *     onComplete: () => awardKeebKerbKeychain(),
 *   }),
 * }
 * ```
 *
 * **The game saves nothing and awards nothing.** It is told where she got to,
 * and it says when she gets further and when she finishes. Persisting that and
 * handing over the keychain are the host's job.
 */

/**
 * The shape of his mouth, a kilobyte, kept in the boot: a chunk shared by his
 * figure's and his dinner's could never be fetched again if it once failed
 * (`check:boot-chunk`). Used here, or the bundler takes it for unwanted.
 */
Object.freeze([lipsAt, MOUTH, MOUTH_MORPH, mouthOf, outInMouth]);

/** The game's id: `MiniGame.id`, `MiniGameResult.id`, and the stall id the host opens it by. */
export const KEEB_KERB_ID = 'keebKerb';

/** The game's name, as the cabinet and the curtain show it. */
export const KEEB_KERB_TITLE = 'The Adventures of Keeb-Kerb';

/** The curtain colour on the way in and out. */
export const KEEB_KERB_ACCENT = PALETTE.markerLemon;

/**
 * The levels, in play order. **The one owner of how many there are**: the
 * level data in `levels.ts` is a `Record` keyed by these ids, so a level with
 * no data, or data with no level, does not compile.
 */
export const KEEB_KERB_LEVELS = ['meadow', 'clouds', 'candy', 'night'] as const;
export type KeebKerbLevelId = (typeof KEEB_KERB_LEVELS)[number];

/** How many levels there are. Derived, never typed in. */
export const KEEB_KERB_LEVEL_COUNT: number = KEEB_KERB_LEVELS.length;

/**
 * What the host knows about her progress. **Level numbers are 0-based
 * indices into {@link KEEB_KERB_LEVELS}** everywhere in this contract; only the
 * `/keeb-kerb?level=N` URL and the words on screen count from 1.
 */
export interface KeebKerbProgress {
  /**
   * The furthest level she may play: 0 on a fresh save, and the index of the
   * level after the last one she finished otherwise. Clamped by the game to
   * `0 .. KEEB_KERB_LEVEL_COUNT - 1`, so a stale or hand-edited save cannot
   * break it. She may replay any level up to this one.
   */
  readonly reachedLevel: number;
  /** True once she has finished the final level at least once. Every level is then open. */
  readonly finished: boolean;
}

export interface KeebKerbOptions extends KeebKerbProgress {
  /**
   * She finished a level and a further one is now open. Called with the new
   * {@link KeebKerbProgress.reachedLevel} — **only ever larger than the one
   * passed in or last reported**, so the host may simply store it. Not called
   * for finishing the final level (there is no level after it): that is
   * {@link onComplete}.
   */
  readonly onProgress?: (reachedLevel: number) => void;
  /**
   * She finished the final level. Fired **at most once per visit** (one call
   * of {@link loadKeebKerb}), on the frame she reaches the last goal, and never
   * for any other level — whether or not {@link KeebKerbProgress.finished} was
   * already true. The host decides what that is worth: the keychain award
   * should be idempotent, because a girl who has already won it can play the
   * last level again.
   */
  readonly onComplete?: () => void;
  /**
   * **Developer use** (`/keeb-kerb?level=N`): start playing this level (0-based)
   * at once, skipping the title card. Clamped like `reachedLevel`, and allowed
   * to be beyond it — a developer link is not a save.
   */
  readonly startLevel?: number;
}

/**
 * The game's chunk, fetched behind the curtain and retried under a fresh URL
 * if a fetch fails — the same `LazyPart` the stall games use (`stalls.ts`).
 */
const KEEB_KERB_CHUNK = chunkPart<typeof KeebKerbModule>(
  'the adventures of keeb-kerb',
  'src/minigames/keebKerb/KeebKerb.ts',
  () => import('./KeebKerb'),
);

/**
 * The Artist's hero (1.4 MB, the bigger download), started with the game's
 * chunk rather than after it: the game reads it from the same module
 * (`glbAsset.ts`), which the browser fetches once, so a first visit on a
 * phone network waits for the slower of the two, not both end to end.
 */
const HERO_GLB_CHUNK = modelPart('keeb-kerb, the hero, early', keebKerbUrl);

/**
 * Builds a fresh game for one visit — a `MiniGameFactory` body. Call it from
 * the stall definition's `create`, on every visit, with the progress as it
 * stands now.
 *
 * When she leaves, the game ends with `context.finish({ id: KEEB_KERB_ID,
 * outcome })`: `'finished'` after the celebration of the final level, `'quit'`
 * if she backed out (✕ or Backspace) at any other time. `onProgress` and
 * `onComplete` have always fired before that, on the frames they happened.
 */
export function loadKeebKerb(options: KeebKerbOptions): Promise<MiniGame> {
  // Only a head start: if it fails, the game's own read of the file reports
  // it and retries under a fresh URL.
  HERO_GLB_CHUNK.load().catch(() => undefined);
  return KEEB_KERB_CHUNK.load().then((module) => module.createKeebKerb(options));
}

/** Clamps a level index from a save or a URL into range. Shared so the game and its host agree. */
export function clampKeebKerbLevel(level: number): number {
  if (!Number.isFinite(level)) return 0;
  return Math.min(KEEB_KERB_LEVEL_COUNT - 1, Math.max(0, Math.floor(level)));
}
