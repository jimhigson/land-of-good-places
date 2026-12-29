import { PATH_KERB_OVERHANG } from '../core/constants';

/**
 * **What a path is for: it leads to something, or it saves a walk.**
 *
 * Jim, 29 Dec 2026: *"get an agent looking for other pointless paths and make
 * sure the procgen doesn't make them any more"*. Two kinds were found in the
 * park: **a path to nothing**, to a spot where a ride used to put her down, and
 * **the same way twice**, beside paving that already went there. The generator
 * lifts the first and the plan's own second (`procgen/world/needlessPaths.ts`),
 * lays no street that would be the second (`procgen/world/desirePaths.ts`), and
 * `test/procgen/invariants.ts` asks both of the painted ground.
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

/**
 * What a path that saves no one walk much must save on the average one,
 * metres, over the walks from every spot the paths join to every other. A
 * corner the whole park turns earns its cutting by the number who turn it: in
 * park 5 the loop south of the arcade saves 2.4 m at most, but on more than a
 * quarter of all walks, 0.68 m on the average, and with it lifted the park's
 * walks grew past what Jim accepted (`check:path-preference`). The paths that
 * serve nobody much saved 0.04 to 0.32 m.
 */
export const SAVES_EVERYBODY = 0.5;

/** The mean of what is saved over all pairs of `count` spots, metres; a pair that cannot be walked is left out. */
export function meanSaving(count: number, round: (i: number, j: number) => number, by: (i: number, j: number) => number): number {
  let [sum, walks] = [0, 0];
  for (let i = 0; i < count; i += 1) {
    for (let j = i + 1; j < count; j += 1) {
      const saved = round(i, j) - by(i, j);
      if (!Number.isFinite(saved)) continue;
      sum += Math.max(0, saved);
      walks += 1;
    }
  }
  return walks === 0 ? 0 : sum / walks;
}
