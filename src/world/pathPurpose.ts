import { PATH_KERB_OVERHANG } from '../core/constants';

/**
 * **What a path is for: it leads to something, or it saves a walk.**
 *
 * Jim, 29 Dec 2026: *"get an agent looking for other pointless paths and make
 * sure the procgen doesn't make them any more"*. Two kinds were found in the
 * park, and each has its rule here, asked by the generator as it decides and by
 * `test/procgen/invariants.ts` of the painted ground:
 *
 * - **a path to nothing**: a spur to a spot where a ride used to put her down
 *   (`procgen/world/planSolver.ts` refuses the plan, {@link pathToNothing});
 * - **the same way twice**: a desire street beside paving that already went
 *   there (`procgen/world/desirePaths.ts` lays none, {@link savesAWalk}).
 *
 * Pure: it reads no park state, so the invariants may import it statically.
 */

type Spot = { readonly x: number; readonly z: number };

/** How far from the end of a path what it leads to may stand, metres. */
export const LEADS_TO = 5;

/** A path's breadth on the ground, its kerbs and all. */
export const pathBreadth = (width: number): number => width + 2 * PATH_KERB_OVERHANG;

/**
 * Is a street of this length worth laying between two spots, where the walk
 * round by the paving there already is `round` metres? Only if it saves more
 * than a path's own breadth: she saves that much by crossing from one side of
 * a path to the other.
 */
export const savesAWalk = (round: number, length: number, width: number): boolean => round - length > pathBreadth(width);

/** The first spot where a path ends with nothing a child can use within {@link LEADS_TO}, or null. `reach`: how far a thing goes out from its middle. */
export function pathToNothing<End extends Spot>(ends: readonly End[], uses: readonly (Spot & { readonly reach?: number })[]): End | null {
  return ends.find((end) => uses.every((use) => Math.hypot(use.x - end.x, use.z - end.z) - (use.reach ?? 0) > LEADS_TO)) ?? null; // flat-ok: a few metres of lawn
}
