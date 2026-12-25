import type { GroundClaims } from '../../boot/groundClaims';
import { BALLOON_BASKET_HALF_WIDTH, BALLOON_ENVELOPE_RADIUS, BALLOON_HEIGHT } from '../../art/models/hotAirBalloon';
import { PLAYER_RADIUS } from '../../core/constants';
import type { Physics } from '../../physics/Physics';
import { edgeRadiusAt, PARK_BOUNDARY } from '../boundary';
import { distanceToPath } from '../pathGraph';
import { groundRadiusAt } from '../terrain';
import { SETS_OFF_AT } from './flight';
import type { ObstacleTops } from './flight';

/**
 * **Where the balloon's launch deck goes** — the placement, kept apart from
 * the ride so the park's combined re-solve can take it as one piece.
 *
 * Decided at build, against the park as it stands once the world phase has
 * planted it (the welcome sign's way, `Entrance.findWelcomeSignSpot`): no
 * solve, no change to any checked-in park. Every point of a metre grid over
 * the park is a spot, tried best first — nearest {@link BEST_SHARE} of the way
 * out to the wall, so the flight starts out towards the edge — and the first
 * that is open lawn wins, so a park always gets the same spot.
 *
 * Open lawn wide enough for the deck is rare in a finished park (seed 5's
 * default park: 4 points of a 2 m grid, all on its east side), so the grid is
 * fine: a coarser list of bearings and shares missed every one of them.
 *
 * "Open lawn" means: inside the park with room to walk round the deck; on no
 * one's claimed ground (paths, plots' own footprints, a ride's walks) — the
 * claims, not a plot's bounding circle, which on seed 5 shuts all the open
 * lawn round the park's buildings along with the buildings; nothing
 * solid in the column the balloon rises through; nothing drawn over the deck
 * or in the envelope's way (a garland between two trees has no collider); the
 * Skyride's rails nowhere over it; no other tap target nearby; and level.
 */

/** The deck's radius, metres: the basket and room for her to walk all round it. */
export const DECK_RADIUS = BALLOON_BASKET_HALF_WIDTH + 2 * PLAYER_RADIUS + 0.9;
/** The deck's height over the lawn, metres — one easy step up. */
export const DECK_HEIGHT = 0.24;
/** The feature name the deck's ground is asked under. */
export const BALLOON_FEATURE = 'hotAirBalloon';

/** How far inside the wall the deck's edge stays, metres. */
const INSIDE_THE_WALL = 4;
/** How clear of a path's edge the deck's edge stays, metres. */
const OFF_THE_PATH = 0.6;
/** How far the deck's edge stays from another tap target's reach, metres. */
const FROM_OTHER_TARGETS = 3;
/** How far the rails of anything overhead stay from the balloon's middle, metres. */
const FROM_RAILS = BALLOON_ENVELOPE_RADIUS + 3;
/** The column over the deck that must be clear, metres: the balloon, risen to where it sets off along its loop (`flight.ts`, which clears everything from there on). */
const COLUMN = BALLOON_HEIGHT + SETS_OFF_AT;
/** Room to walk round the deck's edge with nothing solid in it, metres: her width and a little. */
const ROOM_ROUND_IT = 2 * PLAYER_RADIUS + 0.2;
/** The most the lawn may rise or fall across the deck, metres. */
const MOST_UNEVEN = 0.3;
/** The share of the way out to the wall the best spot stands at: out towards the edge, with room round it. */
const BEST_SHARE = 0.78;
/** The grid the spots are tried on, metres. */
const GRID = 1;

export interface BalloonSite {
  readonly x: number;
  readonly z: number;
  /** Which way the parked basket faces, radians as `Player.facing`: towards the park's middle. */
  readonly facing: number;
}

export interface SiteAsk {
  readonly physics: Physics;
  /** The park's claims registry, or null where none is kept. */
  readonly claims: GroundClaims | null;
  /** What is drawn, and how tall (`obstacles.ts`). */
  readonly drawn: ObstacleTops;
  /** Every other tap target in the park, to keep off. */
  readonly targets: readonly { readonly x: number; readonly z: number; readonly pickRadius: number }[];
  /** Points along rails that run overhead (the Skyride's), to keep from under. */
  readonly rails: readonly { readonly x: number; readonly z: number }[];
}

/** Why each spot was turned down, counted — for an instrument to report. */
export interface SiteSearch {
  readonly site: BalloonSite | null;
  readonly tried: number;
  readonly refusals: Readonly<Record<string, number>>;
}

export function findBalloonSite(ask: SiteAsk): SiteSearch {
  const refusals: Record<string, number> = {};
  const extent = PARK_BOUNDARY.extent;
  // Every grid point in the park, best first; ties settled by the grid's own
  // order, so the same park always gives the same list.
  const spots: { x: number; z: number; score: number }[] = [];
  for (let x = Math.ceil(extent.minX / GRID) * GRID; x <= extent.maxX; x += GRID) {
    for (let z = Math.ceil(extent.minZ / GRID) * GRID; z <= extent.maxZ; z += GRID) {
      if (!PARK_BOUNDARY.contains(x, z)) continue;
      // The wall's reach on this point's bearing — `edgeRadiusAt` reads bearings as `atan2(z, x)`.
      const share = Math.hypot(x, z) / Math.max(1, edgeRadiusAt(PARK_BOUNDARY, Math.atan2(z, x)));
      spots.push({ x, z, score: Math.abs(share - BEST_SHARE) });
    }
  }
  spots.sort((a, b) => a.score - b.score);
  let tried = 0;
  for (const spot of spots) {
    tried += 1;
    const why = refusalAt(ask, spot.x, spot.z);
    if (why === null) return { site: { x: spot.x, z: spot.z, facing: Math.atan2(-spot.x, -spot.z) }, tried, refusals };
    refusals[why] = (refusals[why] ?? 0) + 1;
  }
  return { site: null, tried, refusals };
}

/** Why the deck may not stand at (x, z), or null if it may. */
function refusalAt(ask: SiteAsk, x: number, z: number): string | null {
  if (PARK_BOUNDARY.distanceToEdge(x, z) < DECK_RADIUS + INSIDE_THE_WALL) return 'too near the wall';
  if (distanceToPath(x, z) < DECK_RADIUS + OFF_THE_PATH) return 'on a path';
  if (ask.claims && !ask.claims.allows(BALLOON_FEATURE, { kind: 'footprint', shape: { shape: 'disc', x, z, radius: DECK_RADIUS + 0.5 } })) {
    return 'on claimed ground';
  }
  for (const target of ask.targets) {
    if (Math.hypot(target.x - x, target.z - z) < target.pickRadius + DECK_RADIUS + FROM_OTHER_TARGETS) return 'by another tap target';
  }
  for (const rail of ask.rails) {
    if (Math.hypot(rail.x - x, rail.z - z) < FROM_RAILS) return 'under the Skyride';
  }
  // Level as the lawn is, not as world y is: each point's ground radius from
  // the planet's centre, so the sphere's own lean across the deck reads zero.
  const middle = groundRadiusAt(x, z);
  for (let k = 0; k < 8; k += 1) {
    const a = (k / 8) * Math.PI * 2;
    if (Math.abs(groundRadiusAt(x + Math.sin(a) * DECK_RADIUS, z + Math.cos(a) * DECK_RADIUS) - middle) > MOST_UNEVEN) return 'not level';
  }
  // Nothing drawn over the deck taller than a tuft, nor anything in the envelope's way.
  if (ask.drawn.topNear(x, z, DECK_RADIUS + 0.5) > middle + 1) return 'something drawn on it';
  if (ask.drawn.topNear(x, z, BALLOON_ENVELOPE_RADIUS + 1.5) > middle + 2.5) return 'something drawn over it';
  if (!ask.physics.groundClear(x, z, DECK_RADIUS + ROOM_ROUND_IT, COLUMN)) return 'something solid round it';
  return null;
}
