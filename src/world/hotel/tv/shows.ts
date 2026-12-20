import type { WebGLRenderer, WebGLRenderTarget } from 'three';

/**
 * **What is on the suite's telly** (Jim, 20 Dec 2026): *"a documentary about
 * axolotls, a show featuring all the things in the park, showing previews and
 * hints of secrets, a keeb-kirb adventure show."*
 *
 * A show is a little film drawn live into the telly's picture: it keeps its
 * own clock ({@link TvShow.advance}), and draws whatever that moment looks
 * like into the target it is handed ({@link TvShow.draw}). Every show loops
 * gently, so she can sit and watch for as long as she likes.
 *
 * Shows are built the first time they are switched to and kept while the
 * hotel is; `SuiteTv` owns them.
 */
export type TvShowId = 'axolotls' | 'parkTour' | 'keebKerb';

export interface TvShow {
  readonly id: TvShowId;
  /** On by `dt` seconds. */
  advance(dt: number): void;
  /** This moment, into `target` — which the caller has sized; restore anything changed on the renderer. */
  draw(renderer: WebGLRenderer, target: WebGLRenderTarget): void;
  /**
   * Gets every shader program the show will draw with ready, without drawing
   * — so switching it on links nothing in the middle of a frame. Resolves
   * when it is ready to {@link draw}.
   */
  warm(renderer: WebGLRenderer, target: WebGLRenderTarget): Promise<void>;
  /** Back to the opening shot. */
  rewind(): void;
  dispose(): void;
}
