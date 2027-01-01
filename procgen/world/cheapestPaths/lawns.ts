/**
 * **The lawns for the balloon and the fireworks' picnic, chosen before the
 * paths** so that paths lead to them like anywhere else: left till after, each
 * took what the paths had gone past. Here it is only which open, level lawn;
 * `keptLawns.ts` claims it, and each ride's own search stands it there.
 */
import { MAIN_LOOP_WIDTH } from '../../../src/core/constants';
import { PARK_BOUNDARY, edgeRadiusAt } from '../../../src/world/boundary';
import { BEST_SHARE as BALLOON_SHARE, DECK_RADIUS } from '../../../src/world/balloon/site';
import { PICNIC_LAYOUTS } from '../../../src/world/fireworks/picnicPlan';
import { BEST_SHARE as PICNIC_SHARE } from '../../../src/world/fireworks/site';
import { PARK_LAYOUT, RING_RADIUS } from '../../../src/world/parkLayout';
import { PLAZA, distanceToBuiltSolids } from '../../../src/world/paths';
import { planPart } from '../../../src/world/parkPlan';
import { CROSSING_SITES } from '../../../src/world/train/crossingPlan';
import { groundRadiusAt } from '../../../src/world/terrain';
import { Vector3 } from 'three';
import { distanceToPlotEdge, railCorridorAt } from '../pathGround';

export interface Lawn { readonly id: 'lawn-balloon' | 'lawn-picnic'; readonly x: number; readonly z: number; readonly radius: number }

/** What a path keeps off: the balloon's deck and a little lawn. Its booth goes to whichever side is open ({@link ROOM}). */
export const BALLOON_RADIUS = DECK_RADIUS + 0.8;
const WANTED = [
  { id: 'lawn-balloon', share: BALLOON_SHARE, radii: [BALLOON_RADIUS] },
  { id: 'lawn-picnic', share: PICNIC_SHARE, radii: PICNIC_LAYOUTS.map(({ radius }) => radius) },
] as const;
/** Lawn between one of these and anything else, metres: room for a path to go by. */
const ROOM = 4;
/** Two lawns are this far apart, metres, so that each is somewhere to go. */
const APART = 30;
const MOST_UNEVEN = 0.3;
/** A point this often over the park, metres. */
const GRID = 2;

/** Where a park that keeps its places has them already (`scripts/lib/replayedPlan.mts`). */
let kept: readonly Lawn[] | null = null;
export function keepLawns(lawns: readonly Lawn[] | null): void {
  kept = lawns;
}

/** The lawns; one a park has no room for is left out. */
export function chooseLawns(): readonly Lawn[] {
  if (kept) return kept;
  const plots = [...PARK_LAYOUT.entries.values()];
  const route = planPart('cruiser').route;
  const rails: Vector3[] = [];
  for (let along = 0; along < route.length; along += 2) rails.push(route.pointAt(along, new Vector3()));
  const { minX, maxX, minZ, maxZ } = PARK_BOUNDARY.extent;
  const chosen: Lawn[] = [];
  const clear = (x: number, z: number, radius: number): boolean => {
    const reach = radius + ROOM;
    if (PARK_BOUNDARY.distanceToEdge(x, z) < radius + ROOM || distanceToBuiltSolids(x, z) < reach) return false;
    if (Math.hypot(x - PLAZA.x, z - PLAZA.z) < RING_RADIUS + MAIN_LOOP_WIDTH + reach) return false;
    if (plots.some((plot) => distanceToPlotEdge(plot, x, z) < reach)) return false;
    if (chosen.some((lawn) => Math.hypot(lawn.x - x, lawn.z - z) < Math.max(APART, lawn.radius + reach))) return false;
    if (CROSSING_SITES.some((site) => Math.hypot(site.x - x, site.z - z) < radius + Math.max(site.rampReachPos, site.rampReachNeg) + ROOM)) return false;
    if (rails.some((rail) => Math.hypot(rail.x - x, rail.z - z) < radius)) return false;
    const middle = groundRadiusAt(x, z);
    for (let k = 0; k < 12; k += 1) {
      const [dx, dz] = [Math.sin((k * Math.PI) / 6), Math.cos((k * Math.PI) / 6)];
      if (railCorridorAt(x + dx * reach, z + dz * reach) !== 'clear' || railCorridorAt(x + dx * radius * 0.5, z + dz * radius * 0.5) !== 'clear') return false;
      if (Math.abs(groundRadiusAt(x + dx * radius, z + dz * radius) - middle) > MOST_UNEVEN) return false;
    }
    return true;
  };
  for (const { id, share, radii } of WANTED) {
    const spots: { x: number; z: number; off: number }[] = [];
    for (let x = Math.ceil(minX / GRID) * GRID; x <= maxX; x += GRID) for (let z = Math.ceil(minZ / GRID) * GRID; z <= maxZ; z += GRID) {
      if (PARK_BOUNDARY.contains(x, z)) spots.push({ x, z, off: Math.abs(Math.hypot(x, z) / Math.max(1, edgeRadiusAt(PARK_BOUNDARY, Math.atan2(z, x))) - share) });
    }
    spots.sort((a, b) => a.off - b.off || a.x - b.x || a.z - b.z);
    for (const radius of radii) {
      const spot = spots.find(({ x, z }) => clear(x, z, radius));
      if (!spot) continue;
      chosen.push({ id, x: spot.x, z: spot.z, radius });
      break;
    }
  }
  return chosen;
}
