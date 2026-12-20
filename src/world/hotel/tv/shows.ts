import type { PerspectiveCamera, WebGLRenderer, WebGLRenderTarget } from 'three';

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
  /**
   * Seconds into the film to take the remote's picture of it, when its very
   * first frame will not do (the park tour's opens out of a dip to plum).
   * Omitted: whatever is on the screen when the picture is taken.
   */
  readonly posterAt?: number;
  dispose(): void;
}

/**
 * **The real park, drawn on the telly** — handed in by `Game`, which alone has
 * the park's sky and the camera-dependent culling (the crowd, the bridges).
 * The park tour (`parkTourShow.ts`) draws through it.
 *
 * The park is only in the scene graph while it is wanted (`DrawnSpaces`), so
 * `SuiteTv` says when it is ({@link SuiteTv.showsPark}) and `World` keeps the
 * garden attached for those frames.
 */
export interface ParkView {
  /** True while the park is in the scene graph, so there is something to draw or warm. */
  available(): boolean;
  /** The sky, then the world, through `camera` into `target`. Leaves the game's own view exactly as it found it. */
  draw(renderer: WebGLRenderer, camera: PerspectiveCamera, target: WebGLRenderTarget): void;
  /** Compiles what {@link draw} will draw, off the frame. */
  warm(renderer: WebGLRenderer, camera: PerspectiveCamera, target: WebGLRenderTarget): Promise<void>;
}
