/**
 * **How a star is packed**: eight bytes, so the file is the graphics card's own
 * buffer and nothing is worked out in the game. Written by
 * `scripts/build-stars.mts`, brightest first; read by `catalogue.ts`.
 *
 * - bytes 0-5: where it is, a unit vector (`starTime.ts`'s `equatorial`) as three signed 16-bit parts of 32767
 * - byte 6: its magnitude, {@link MAG_FROM} (brightest) at 0 to {@link MAG_TO} at 255
 * - byte 7: its colour, the astronomers' B-V: {@link BV_FROM} (blue) at 0 to {@link BV_TO} (red) at 255
 */
export const STAR_BYTES = 8;
export const MAG_FROM = -1.5;
export const MAG_TO = 6.5;
export const BV_FROM = -0.4;
export const BV_TO = 2;
