import { MathUtils } from 'three';

/**
 * **The shape of a selfie**, the one owner: of the photo, of the lens it is taken through, and of what is
 * left between the black bands on a screen of any other shape — Jim, 28 Dec 2026, on his upright phone: *"the
 * wide angle of the camera makes her arm look crazy long as it approaches. It might make sense to limit the
 * aspect ratio of selfies, with black bands coming in from top and bottom as the camera approaches"*, and *"in landscape the black bars when taking the selfie should
 * come in from the left and right"*.
 */

/** The photo, pixels: four by three whatever the screen, so it always has room for everybody. */
export const PHOTO_WIDTH = 2048;
export const PHOTO_HEIGHT = 1536;
export const PHOTO_ASPECT = PHOTO_WIDTH / PHOTO_HEIGHT;

/** The shares of a screen's width and height left between the bands, `closed` (0 to 1) of the way in: a taller one closes up and down, a wider one from the sides. */
export function betweenBands(screenAspect: number, closed = 1): { readonly wide: number; readonly tall: number } {
  return {
    wide: MathUtils.lerp(1, Math.min(1, PHOTO_ASPECT / screenAspect), closed),
    tall: MathUtils.lerp(1, Math.min(1, screenAspect / PHOTO_ASPECT), closed),
  };
}

/** Half the picture's height at her face, metres. */
export const HALF_FRAME = 1.36;
