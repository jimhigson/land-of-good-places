import type { GroundClaims } from '../../boot/groundClaims';
import { BALLOON_BASKET_HALF_WIDTH, BALLOON_ENVELOPE_RADIUS, BALLOON_HEIGHT } from '../../art/models/hotAirBalloon';
import { PLAYER_RADIUS } from '../../core/constants';
import type { Physics } from '../../physics/Physics';
import { PARK_BOUNDARY } from '../boundary';
import { ENTRANCE_ANGLE } from '../entrance/layout';
import { clearOfPlots } from '../parkLayout';
import { distanceToPath } from '../pathGraph';
import { terrainHeight } from '../terrain';
import { CRUISE_HEIGHT } from './flight';
import type { ObstacleTops } from './flight';

/**
 * **Where the balloon's launch deck goes** — the placement, kept apart from
 * the ride so the park's combined re-solve can take it as one piece.
 *
 * Decided at build, against the park as it stands once the world phase has
 * planted it (the welcome sign's way, `Entrance.findWelcomeSignSpot`): no
 * solve, no change to any checked-in park. A fixed, ordered list of spots is
 * tried — bearings round the park, at a share of the way out to its wall —
 * and the first that is open lawn wins, so a park always gets the same spot.
 *
 * "Open lawn" means: inside the park with room to walk round the deck; on no
 * one's claimed ground (paths, plots, a ride's walks) and on no plot; nothing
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
/** The column over the deck that must be clear, metres: the balloon, risen to its cruise height. */
const COLUMN = BALLOON_HEIGHT + CRUISE_HEIGHT;
/** The most the lawn may rise or fall across the deck, metres. */
const MOST_UNEVEN = 0.3;
/** Shares of the way out to the wall, tried in this order: near the edge first. */
const OUT_SHARES = [0.78, 0.72, 0.84, 0.66, 0.6, 0.54, 0.48, 0.42] as const;
/** Bearings tried, degrees apart. */
const BEARING_STEP = 5;
/** The first bearing tried, from the gate's: round to one side of it, in sight of the way in. */
const FIRST_BEARING_FROM_THE_GATE = 75;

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
  const refuse = (why: string): void => {
    refusals[why] = (refusals[why] ?? 0) + 1;
  };
  let tried = 0;
  // The gate's bearing in the game's heading convention (x = sin, z = cos):
  // `ENTRANCE_ANGLE` is measured as `(cos, sin)` round the park.
  const gate = Math.atan2(Math.cos(ENTRANCE_ANGLE), Math.sin(ENTRANCE_ANGLE));
  const first = gate + (FIRST_BEARING_FROM_THE_GATE * Math.PI) / 180;
  for (const share of OUT_SHARES) {
    for (let step = 0; step * BEARING_STEP < 360; step += 1) {
      tried += 1;
      const bearing = first + (step * BEARING_STEP * Math.PI) / 180;
      const why = refusalAt(ask, bearing, share);
      if (why === null) {
        const x = Math.sin(bearing) * edgeAlong(bearing) * share;
        const z = Math.cos(bearing) * edgeAlong(bearing) * share;
        return { site: { x, z, facing: Math.atan2(-x, -z) }, tried, refusals };
      }
      refuse(why);
    }
  }
  return { site: null, tried, refusals };
}

/** The wall's distance from the middle on a heading, metres. */
function edgeAlong(bearing: number): number {
  const dx = Math.sin(bearing);
  const dz = Math.cos(bearing);
  let low = 0;
  let high = PARK_BOUNDARY.maxRadius + 1;
  for (let i = 0; i < 24; i += 1) {
    const middle = (low + high) / 2;
    if (PARK_BOUNDARY.contains(dx * middle, dz * middle)) low = middle;
    else high = middle;
  }
  return low;
}

/** Why the deck may not stand at this share of the way out on this bearing, or null if it may. */
function refusalAt(ask: SiteAsk, bearing: number, share: number): string | null {
  const reach = edgeAlong(bearing) * share;
  const x = Math.sin(bearing) * reach;
  const z = Math.cos(bearing) * reach;
  if (PARK_BOUNDARY.distanceToEdge(x, z) < DECK_RADIUS + INSIDE_THE_WALL) return 'too near the wall';
  if (!clearOfPlots(x, z, DECK_RADIUS + 1)) return 'on a plot';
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
  const ground = terrainHeight(x, z);
  for (let k = 0; k < 8; k += 1) {
    const a = (k / 8) * Math.PI * 2;
    // flat-ok: the lawn's waves across the deck, 3.3 m — the planet's own curve over that is 2.5 cm
    if (Math.abs(terrainHeight(x + Math.sin(a) * DECK_RADIUS, z + Math.cos(a) * DECK_RADIUS) - ground) > MOST_UNEVEN) return 'not level';
  }
  // Nothing drawn over the deck taller than a tuft, nor anything in the envelope's way.
  if (ask.drawn.topNear(x, z, DECK_RADIUS + 0.5) > ground + 1) return 'something drawn on it';
  if (ask.drawn.topNear(x, z, BALLOON_ENVELOPE_RADIUS + 1.5) > ground + 2.5) return 'something drawn over it';
  if (!ask.physics.groundClear(x, z, DECK_RADIUS + 0.5, COLUMN)) return 'something solid over it';
  return null;
}
