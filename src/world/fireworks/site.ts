import type { GroundClaims } from '../../boot/groundClaims';
import { PLAYER_RADIUS } from '../../core/constants';
import type { Physics } from '../../physics/Physics';
import type { ObstacleTops } from '../balloon/flight';
import { edgeRadiusAt, PARK_BOUNDARY } from '../boundary';
import { distanceToPath } from '../pathGraph';
import { groundRadiusAt } from '../terrain';
import { PICNIC_LAYOUTS, type PicnicLayout } from './picnicPlan';

/**
 * **Where the fireworks' picnic area goes** — the balloon deck's way
 * (`balloon/site.ts`): no solve and no checked-in park changed. Every point of
 * a metre grid is tried against the park as built, and the best open lawn wins,
 * so the same park always has its tables in the same place.
 *
 * Measured over the sixteen checked-in parks, a clear round of lawn 7 m across
 * its radius stands on every one (31 spots on the tightest), so every park gets
 * five tables; the three-table layout is there for a park that has only 5.5 m.
 */

export const PICNIC_FEATURE = 'fireworksPicnic';

const GRID = 1;
/** How far inside the wall the area's edge stays, metres. */
const INSIDE_THE_WALL = 2.5;
/** How clear of a path's edge the area's edge stays, metres. */
const OFF_THE_PATH = 0.4;
/** How far its edge stays from another tap target's reach, metres. */
const FROM_OTHER_TARGETS = 1;
/** What must be clear over it, metres: a lantern, and a camera over the children's heads. */
const COLUMN = 4;
/** What is only drawn must be higher than this over the lawn, metres: a string of lights over a child on somebody's shoulders. */
const OVER_HEADS = 4;
/** The most the lawn may rise or fall from its middle to its edge, metres. */
const MOST_UNEVEN = 0.55;
/** How far the walk in from a path may be, metres, and the gap it needs: her, with room for a wheelchair. */
const LONGEST_WALK_IN = 26;
const WALK_IN_HALF_WIDTH = PLAYER_RADIUS + 0.15;
/** The share of the way out to the wall it likes best: out from the middle, so the park lies in front of the tables. */
const BEST_SHARE = 0.68;
/** Seen from a bench, anything standing higher than this in front hides the fireworks, radians. */
const CLEAR_ABOVE = 0.2;

export interface PicnicSite {
  readonly x: number;
  readonly z: number;
  /** The way the benches face, radians as `Player.facing`: in over the park, where the fireworks are. */
  readonly facing: number;
  readonly layout: PicnicLayout;
}

export interface PicnicAsk {
  readonly physics: Physics;
  readonly claims: GroundClaims | null;
  readonly drawn: ObstacleTops;
  readonly targets: readonly { readonly x: number; readonly z: number; readonly pickRadius: number }[];
  /** Points along rails that run overhead (the Skyride's), to keep from under. */
  readonly rails: readonly { readonly x: number; readonly z: number }[];
}

export interface PicnicSearch {
  readonly site: PicnicSite | null;
  readonly refusals: Readonly<Record<string, number>>;
}

/** The last search, for an instrument to report: where the area went and why the other spots were not taken. */
export let lastPicnicSearch: PicnicSearch | null = null;

export function findPicnicSite(ask: PicnicAsk): PicnicSearch {
  return (lastPicnicSearch = search(ask));
}

function search(ask: PicnicAsk): PicnicSearch {
  const refusals: Record<string, number> = {};
  const extent = PARK_BOUNDARY.extent;
  for (const layout of PICNIC_LAYOUTS) {
    let best: PicnicSite | null = null;
    let bestScore = Number.POSITIVE_INFINITY;
    for (let x = Math.ceil(extent.minX / GRID) * GRID; x <= extent.maxX; x += GRID) {
      for (let z = Math.ceil(extent.minZ / GRID) * GRID; z <= extent.maxZ; z += GRID) {
        if (!PARK_BOUNDARY.contains(x, z)) continue;
        const share = Math.hypot(x, z) / Math.max(1, edgeRadiusAt(PARK_BOUNDARY, Math.atan2(z, x)));
        const far = Math.abs(share - BEST_SHARE) * 14;
        if (far >= bestScore) continue;
        const why = refusalAt(ask, layout, x, z);
        if (why !== null) {
          refusals[why] = (refusals[why] ?? 0) + 1;
          continue;
        }
        const walk = walkIn(ask, layout, x, z);
        if (walk === null) {
          refusals['no way in from a path'] = (refusals['no way in from a path'] ?? 0) + 1;
          continue;
        }
        const facing = Math.atan2(-x, -z);
        const score = far + walk * 0.35 + hidden(ask, layout, x, z, facing) * 1.5;
        if (score < bestScore) {
          bestScore = score;
          best = { x, z, facing, layout };
        }
      }
    }
    if (best) return { site: best, refusals };
  }
  return { site: null, refusals };
}

/** Why `layout` may not stand at (x, z), or null if it may. */
function refusalAt(ask: PicnicAsk, layout: PicnicLayout, x: number, z: number): string | null {
  const radius = layout.radius;
  if (PARK_BOUNDARY.distanceToEdge(x, z) < radius + INSIDE_THE_WALL) return 'too near the wall';
  if (distanceToPath(x, z) < radius + OFF_THE_PATH) return 'on a path';
  if (ask.claims && !ask.claims.allows(PICNIC_FEATURE, { kind: 'footprint', shape: { shape: 'disc', x, z, radius } })) return 'on claimed ground';
  for (const target of ask.targets) {
    if (Math.hypot(target.x - x, target.z - z) < target.pickRadius + radius + FROM_OTHER_TARGETS) return 'by another tap target';
  }
  for (const rail of ask.rails) {
    if (Math.hypot(rail.x - x, rail.z - z) < radius + 1) return 'under the Skyride';
  }
  const middle = groundRadiusAt(x, z);
  for (let k = 0; k < 12; k += 1) {
    const a = (k / 12) * Math.PI * 2;
    if (Math.abs(groundRadiusAt(x + Math.sin(a) * radius, z + Math.cos(a) * radius) - middle) > MOST_UNEVEN) return 'not level';
  }
  if (!ask.physics.groundClear(x, z, radius, COLUMN)) return 'something solid on it';
  // Drawn but not solid — a string of lights — may hang over the tables, as
  // long as it is over everybody's head and the cameras'.
  for (const spot of across(layout.radius)) {
    const top = ask.drawn.topNear(x + spot.x, z + spot.z, 0.5) - middle;
    if (top > 1.2 && top < OVER_HEADS) return 'something drawn low over it';
  }
  return null;
}

/** A spread of points over a disc of lawn, 2 m apart: the grid what is drawn is read on. */
function across(radius: number): readonly { readonly x: number; readonly z: number }[] {
  const points: { x: number; z: number }[] = [];
  for (let x = -radius; x <= radius; x += 2) for (let z = -radius; z <= radius; z += 2) if (Math.hypot(x, z) < radius) points.push({ x, z });
  return points;
}

/** How long the straight walk in from the nearest path is, metres past the area's edge, or null if there is none she fits down. */
function walkIn(ask: PicnicAsk, layout: PicnicLayout, x: number, z: number): number | null {
  let shortest: number | null = null;
  for (let k = 0; k < 32; k += 1) {
    const a = (k / 32) * Math.PI * 2;
    for (let out = 0; out <= (shortest ?? LONGEST_WALK_IN); out += 0.5) {
      const px = x + Math.sin(a) * (layout.radius + out);
      const pz = z + Math.cos(a) * (layout.radius + out);
      if (!PARK_BOUNDARY.contains(px, pz) || !ask.physics.groundClear(px, pz, WALK_IN_HALF_WIDTH, 2)) break;
      if (distanceToPath(px, pz) <= 0) {
        shortest = out;
        break;
      }
    }
  }
  return shortest;
}

/** How much of the sky the fireworks fill is hidden from the benches by what stands in front of them, 0..~6. */
function hidden(ask: PicnicAsk, layout: PicnicLayout, x: number, z: number, facing: number): number {
  const eye = groundRadiusAt(x, z) + 1.4;
  let total = 0;
  for (const across of [-4, 0, 4]) {
    let steepest = 0;
    for (let ahead = layout.radius + 2; ahead < 34; ahead += 3) {
      const px = x + Math.sin(facing) * ahead + Math.cos(facing) * across;
      const pz = z + Math.cos(facing) * ahead - Math.sin(facing) * across;
      steepest = Math.max(steepest, Math.atan2(ask.drawn.topNear(px, pz, 1) - eye, ahead));
    }
    total += Math.max(0, steepest - CLEAR_ABOVE) * 8;
  }
  return total;
}
