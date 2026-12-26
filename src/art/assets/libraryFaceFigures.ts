/**
 * The figures a face painter needs, per faced head — measured off the geometry
 * by `art/blend/library_build.py` and copied verbatim out of the `.glb`'s node
 * `extras` by `pnpm run models`. Never typed; `check:library-glb` asserts they
 * still equal the file's.
 */
export interface LibraryFaceFigures {
  /** The two eye centres `[uL, vL, uR, vR]` as canvas fractions from the top-left; `L` is the creature's own left (+X). */
  readonly face_eyes_uv: readonly [number, number, number, number];
  /** The canvas's `[width, height]` in metres — to paint a round eye round. */
  readonly face_window_m: readonly [number, number];
  /** The owl only: her glasses rims' inner radius as `[fraction of width, fraction of height]` — her eyes go inside it. */
  readonly face_rim_uv?: readonly [number, number];
}

export const LIBRARY_FACES: Readonly<Record<'cat-head' | 'dragon-head' | 'owl-head', LibraryFaceFigures>> = {
  'cat-head': { face_eyes_uv: [0.7031, 0.4423, 0.2969, 0.4423], face_window_m: [0.3835, 0.3055] },
  'dragon-head': { face_eyes_uv: [0.6974, 0.5, 0.3026, 0.5], face_window_m: [0.7579, 0.5125] },
  'owl-head': { face_eyes_uv: [0.6827, 0.5494, 0.3173, 0.5494], face_window_m: [1.2272, 0.9873], face_rim_uv: [0.1073, 0.1296] },
};
