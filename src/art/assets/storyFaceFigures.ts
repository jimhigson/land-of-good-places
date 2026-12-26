/**
 * The figures a face painter needs, per faced node — measured off the geometry
 * by `art/blend/story_props_build.py` and copied verbatim out of the `.glb`'s
 * node `extras` by `pnpm run models`. Never typed; `check:story-props-glb`
 * asserts they still equal the file's. The same shape as `LIBRARY_FACES`.
 */
export interface StoryFaceFigures {
  /** The two eye centres `[uL, vL, uR, vR]` as canvas fractions from the top-left; `L` is the creature's own left (+X). */
  readonly face_eyes_uv: readonly [number, number, number, number];
  /** The canvas's `[width, height]` in metres — to paint a round eye round. */
  readonly face_window_m: readonly [number, number];
  /** A rim the eyes must sit inside, as `[fraction of width, fraction of height]` — none of these faces has one. */
  readonly face_rim_uv?: readonly [number, number];
}

export const STORY_FACES: Readonly<Record<'rubber-duck-head' | 'storm-cloud-face', StoryFaceFigures>> = {
  'rubber-duck-head': { face_eyes_uv: [0.7, 0.5, 0.3, 0.5], face_window_m: [0.25, 0.253] },
  'storm-cloud-face': { face_eyes_uv: [0.69, 0.5, 0.31, 0.5], face_window_m: [1, 0.9375] },
};
