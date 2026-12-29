import { FLAT } from '../art/models/shirtCut';

/** Room round the shirt, in its own units: half the line round it, and a little air. */
const AIR = 10;

/** The whole shirt as large as fits in this much room, never stretched, in CSS pixels: what is left over is round it. */
export function fitShirt(wide: number, high: number): { readonly wide: number; readonly high: number } {
  const unit = Math.min(wide / (FLAT.wide + AIR * 2), high / (FLAT.high + AIR * 2));
  return { wide: FLAT.wide * unit, high: FLAT.high * unit };
}
