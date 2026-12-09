/**
 * **The height she stands at, at `(x, z)`** — asked of the physics world, the
 * game's floor now (#891). One owner, because two probes (`parkFacts`'s
 * `isStandable` and `parkFindings`'s) each had their own and the second one's
 * trap was found only by the first:
 *
 * - **A railway bridge is a solid, not a walk surface.** A plumb ray over its
 *   ramp finds the terrain *under* the deck, and a body stood at that height
 *   starts inside the ramp and fits nowhere. So a bridge's own `heightAt` is
 *   asked first, wherever one `covers` the point.
 * - **Otherwise the first of the park's own floors a plumb ray meets from far
 *   above**: the terrain (`'ground'`), or the ball pit's floor where the
 *   terrain is scooped away. A ray straight down an edge of the ground's
 *   triangles misses them, so a miss is asked again a tenth of a millimetre
 *   over (the trap `Physics.groundClear` documents).
 *
 * `null` where nothing is under the point (outside the ground): the caller
 * decides what that means.
 */
import type { World } from '../../src/world/World.ts';

/** How high the ray starts: far over anything built. */
const ASK_FROM = 1000;
const NUDGES = [0, 1e-4] as const;
/** The solids a child stands on the way she stands on the park: not a building's own floors, which are not under open sky. */
const FLOORS: ReadonlySet<string> = new Set(['ground', 'ball pit floor']);

export function floorUnderfoot(world: World, x: number, z: number): number | null {
  const bridge = world.train.bridges.find((candidate) => candidate.covers(x, z));
  if (bridge) return bridge.heightAt(x, z);
  const physics = world.physics;
  physics.flush();
  for (const nudge of NUDGES) {
    const hit = physics.world.castRay(
      new physics.R.Ray({ x: x + nudge, y: ASK_FROM, z: z + nudge }, { x: 0, y: -1, z: 0 }),
      2 * ASK_FROM,
      true,
      physics.R.QueryFilterFlags.EXCLUDE_SENSORS,
      undefined,
      undefined,
      undefined,
      (collider) => FLOORS.has(physics.infoOf(collider)?.what ?? ''),
    );
    if (hit) return ASK_FROM - hit.timeOfImpact;
  }
  return null;
}
