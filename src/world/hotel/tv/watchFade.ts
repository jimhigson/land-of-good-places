import type { Object3D } from 'three';
import { ModelFade } from '../../../art/style/modelFade';
import { smoothstep } from '../../../core/mathUtils';
import type { WarmVariant } from '../../../boot/shaderWarmup';

/**
 * **Out of her own way while she watches** — Jim, 20 Dec 2026, trying the
 * telly with balloons: the strings covered the screen. Her (hat, held things
 * and all) and the balloons floating over her dissolve as the view sweeps
 * into her eyes on the sofa, and come back as she gets up and the view sweeps
 * out again — all but **the arm holding the remote**, which stays whole, the
 * remote in its hand (a root's `keep`). Her pets are not faded: they sit in
 * front of the telly, in view, watching with her (Jim, the same day).
 *
 * Her balloons are not hers in the scene graph: they float in the world on
 * their strings (`HeldBalloons`), so hiding her model, as every first-person
 * way in does, left them hanging in front of her eyes. A fade over both
 * roots is the one owner of whether either of them is drawn while it runs: it
 * sets each root's `visible` every frame, after the view's own move has had
 * its say (`Game.advanceSweep`), so the two cannot disagree.
 *
 * Dissolved rather than switched off (`ModelFade`), as the claw machine's
 * close-up does: a hat a metre across that is there one frame and gone the
 * next reads as a glitch.
 */

/** How far into the view's move in she is gone: from {@link FADE_OUT_FROM} to here, 0..1 of the move. */
const FADE_OUT_FROM = 0.1;
const FADE_OUT_BY = 0.6;
/** And going out again: back from here, whole by here. */
const FADE_IN_FROM = 0.35;
const FADE_IN_BY = 0.9;

/** Where the view's move is, as `Game` sees it. */
export type WatchMove =
  /** Going in to the telly: 0..1 through the move. */
  | { readonly kind: 'in'; readonly k: number }
  /** In her eyes, watching. */
  | { readonly kind: 'watching' }
  /** Coming back out to her: 0..1 through the move. */
  | { readonly kind: 'out'; readonly k: number }
  /** Nothing to do with the telly. */
  | { readonly kind: 'none' };

/** How much of her things are drawn at this point of the move: 1 all, 0 none. */
export function watchShown(move: WatchMove): number {
  switch (move.kind) {
    case 'in':
      return 1 - smoothstep(FADE_OUT_FROM, FADE_OUT_BY, move.k);
    case 'watching':
      return 0;
    case 'out':
      return smoothstep(FADE_IN_FROM, FADE_IN_BY, move.k);
    case 'none':
      return 1;
  }
}

/** One root to fade, and the parts of it kept whole (`ModelFade`'s `keep`). */
export interface WatchFadeRoot {
  readonly root: Object3D;
  readonly keep?: () => readonly Object3D[];
}

export class WatchFade {
  private readonly roots: readonly Object3D[];
  private readonly fades: readonly ModelFade[];
  /** It has hold of the roots' visibility: from the first frame she is less than whole until she is whole again. */
  private holding = false;

  constructor(roots: readonly WatchFadeRoot[]) {
    this.roots = roots.map(({ root }) => root);
    this.fades = roots.map(({ root, keep }) => new ModelFade(root, keep));
  }

  /** True while any of them is dissolved. */
  get active(): boolean {
    return this.holding;
  }

  /** This frame: `shown` of each of them, 0 none to 1 all. Whole again lets go of them. */
  set(shown: number): void {
    if (shown >= 1 && !this.holding) return;
    this.holding = shown < 1;
    for (const fade of this.fades) fade.set(shown);
    // The one word on whether they are drawn while this holds (see the header).
    if (this.holding) {
      this.roots.forEach((root, i) => {
        root.visible = shown > 0 || this.fades[i]?.hidesAll === false;
      });
    }
  }

  /** The dissolve's programs, for a warm-up under the cover into the hotel (`game/render/warmPasses.ts`). */
  variant(): WarmVariant {
    return {
      name: 'hotel-tv-watch-fade',
      roots: this.roots,
      during: (fn) => {
        const run = this.fades.reduceRight<() => void>((next, fade) => () => fade.during(next), fn);
        run();
      },
    };
  }

  dispose(): void {
    for (const fade of this.fades) fade.dispose();
    this.holding = false;
  }
}
