import { FLAT, FLAT_DRAWN } from '../art/models/shirts';

/** Room round the shirt, in its own units (`FLAT`): the line round it, and a little air. */
const AIR = 10;

export interface FittedShirt {
  /** CSS pixels to one of the shirt's own units, the same across as down. */
  readonly unit: number;
  readonly wide: number;
  readonly high: number;
  /** Where on it she draws. */
  readonly area: { readonly x: number; readonly y: number; readonly wide: number; readonly high: number };
}

/** The whole shirt as large as fits in this much room, never stretched: what is left over is round it. */
export function fitShirt(wide: number, high: number): FittedShirt {
  const unit = Math.min(wide / (FLAT.wide + AIR * 2), high / (FLAT.high + AIR * 2));
  const { x, y } = FLAT_DRAWN;
  return { unit, wide: FLAT.wide * unit, high: FLAT.high * unit, area: { x: x * unit, y: y * unit, wide: FLAT_DRAWN.wide * unit, high: FLAT_DRAWN.high * unit } };
}
