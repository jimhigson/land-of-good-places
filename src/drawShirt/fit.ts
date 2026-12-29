import { WHOLE } from '../art/models/drawnShirt';

/** Room round the shirt, in squares: half the line round it, and a little air. */
const AIR = 8;

/** The whole shirt as large as fits in this much room, never stretched, in CSS pixels: what is left over is round it. */
export function fitShirt(wide: number, high: number): { readonly wide: number; readonly high: number } {
  const square = Math.min(wide / (WHOLE.w + AIR * 2), high / (WHOLE.h + AIR * 2));
  return { wide: WHOLE.w * square, high: WHOLE.h * square };
}
