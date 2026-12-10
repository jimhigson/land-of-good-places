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
import type { Physics } from '../../src/physics/Physics';
import { groundNear } from '../../src/world/building/ground';
import { terrainHeight } from '../../src/world/terrain';

/**
 * What a floor question needs of a park: its physics world and its railway
 * bridges. Narrow on purpose, so the solver can ask it of a `World` still
 * being built (`desirePaths.ts`, before the world phase) and the measures of
 * a finished one — the same function both times.
 */
export interface FloorView {
  readonly physics: Physics;
  readonly bridges: readonly { covers(x: number, z: number): boolean; heightAt(x: number, z: number): number }[];
}

/** How high the ray starts: far over anything built. */
const ASK_FROM = 1000;
const NUDGES = [0, 1e-4] as const;
/** The solids a child stands on the way she stands on the park: not a building's own floors, which are not under open sky. */
const FLOORS: ReadonlySet<string> = new Set(['ground', 'ball pit floor']);

export function floorUnderfoot(view: FloorView, x: number, z: number): number | null {
  const bridge = view.bridges.find((candidate) => candidate.covers(x, z));
  if (bridge) return bridge.heightAt(x, z);
  const physics = view.physics;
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

/**
 * **The surface she stands on at `(x, z)`, out in the park** — the game's own
 * sampler (`groundNear`, the highest solid within a step of her feet) asked
 * with her feet on {@link floorUnderfoot}'s floor: a platform or a doormat a
 * step up, a bridge's deck, the ground.
 *
 * Never asked from `y = 0`. On the planet the ground is metres below 0 over
 * most of the park, so "within a step of 0" reaches down to whatever roof
 * happens to sit under 0.62 m: seed 0's second station stands on its platform
 * at -5.13 m, and asked from 0 the sampler answered -1.24 — the top of its
 * canopy, solid since #891. `check:path-preference` routed to and from the
 * roof, and all 18 probes to that station "never arrived".
 */
export function standingLevel(view: FloorView, x: number, z: number): number {
  return groundNear(view.physics, x, z, floorUnderfoot(view, x, z) ?? terrainHeight(x, z));
}
