/**
 * **A carton of chips, in numbers**: how big it is, and where each chip stands
 * in it. `scripts/sculpt-chip-stall.mts` hands the sizes to Sculta,
 * `chipStall.ts` stands the chips, and `entities/chipsPose.ts` has her take
 * them out. Metres, on its own foot, +Z its front.
 */
import type { Vec3 } from './foodPlan';

/** **How big the carton, its chips and its ketchup are in her hands.** Change it, and run `pnpm run sculpt:chip-stall`. */
export const CARTON_SIZE = 1;
const sized = (metres: number): number => metres * CARTON_SIZE;

export const CARTON = { foot: { x: sized(0.075), z: sized(0.045) }, rim: { x: sized(0.105), z: sized(0.065) }, high: sized(0.2) } as const;
/** Held by one end, which is its origin, and as long as this up +Y. */
export const CHIP = { long: sized(0.3), thick: sized(0.038) } as const;
/** What a first bite leaves of one. */
export const CHIP_HALF = sized(0.2);
/** A little pot of ketchup on the carton's rim, by the hand that takes the chips. */
export const POT = { at: [sized(-0.1), sized(0.165), sized(0.08)] as Vec3, r: sized(0.042), high: sized(0.05) } as const;

export interface ChipPlace {
  /** Its upper end, the one she takes hold of. */
  readonly at: Vec3;
  /** Its other end, down in the carton. */
  readonly to: Vec3;
}
const stood = (x: number, z: number, high: number, leanX: number, leanZ: number): ChipPlace => {
  const long = Math.hypot(leanX, 1, leanZ);
  const at: Vec3 = [sized(x + leanX * 0.24), sized(high), sized(z + leanZ * 0.24)];
  return { at, to: [at[0] - (leanX / long) * CHIP.long, at[1] - CHIP.long / long, at[2] - (leanZ / long) * CHIP.long] };
};
/** In the order she takes them: the nearest to her hand first. */
export const CHIPS: readonly ChipPlace[] = [
  stood(-0.045, 0.022, 0.322, -0.3, 0.12),
  stood(-0.04, -0.024, 0.335, -0.18, -0.1),
  stood(0.004, 0.026, 0.33, 0.02, 0.2),
  stood(0, -0.022, 0.345, -0.04, -0.12),
  stood(0.044, 0.02, 0.325, 0.28, 0.1),
  stood(0.042, -0.026, 0.332, 0.2, -0.14),
];
