import type { GroundClaims } from '../../boot/groundClaims';
import { BALLOON_BASKET_HALF_WIDTH, BALLOON_ENVELOPE_RADIUS, BALLOON_HEIGHT } from '../../art/models/hotAirBalloon';
import { KID_HEIGHT } from '../../art/models/kidHeight';
import { PLAYER_RADIUS, WALKABLE_GAP } from '../../core/constants';
import type { Physics } from '../../physics/Physics';
import { edgeRadiusAt, PARK_BOUNDARY } from '../boundary';
import { distanceToPath } from '../pathGraph';
import { groundRadiusAt } from '../terrain';
import { RIDE_SIGN_HEIGHT, RIDE_SIGN_LIFT, TICKET_BOOTH_AWNING, TICKET_BOOTH_DEPTH, TICKET_BOOTH_WALL_TOP, TICKET_BOOTH_WIDTH } from '../ticketBooth/dimensions';
import { boothOpenGround, boothStand, boothView, distanceToBooth } from '../ticketBooth/spots';
import { STONE_RADIUS, stonesFor } from './steppingStones';
import { SETS_OFF_AT, type ObstacleTops } from './route';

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
  /** Its ticket booth's middle, beside the deck. */
  readonly booth: readonly [number, number];
  /** The stepping stones from the path to it. */
  readonly stones: readonly (readonly [number, number])[];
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
    const booth = why === null ? boothBeside(ask, spot.x, spot.z) : null;
    if (booth) return { site: { x: spot.x, z: spot.z, facing: Math.atan2(-spot.x, -spot.z), booth, stones: stonesFor(boothStand(booth), [spot.x, spot.z], DECK_RADIUS, (at) => stoneMayLie(ask, booth, at)) }, tried, refusals };
    const said = why ?? 'no room for its booth';
    refusals[said] = (refusals[said] ?? 0) + 1;
  }
  return { site: null, tried, refusals };
}

/** Clear walking between the deck and the booth, metres. */
const DECK_TO_BOOTH = WALKABLE_GAP + 0.1;
/** The bearings round the deck the booth is tried at. */
const BOOTH_BEARINGS = 32;

/**
 * Where the balloon's ticket booth stands: a walk's width off the deck, on
 * open lawn, never behind the balloon as the camera sees it, and with its
 * window as near the path and the deck as the lawn allows. Null if there is no such spot.
 */
function boothBeside(ask: SiteAsk, x: number, z: number): readonly [number, number] | null {
  const spots: { at: readonly [number, number]; walk: number }[] = [];
  for (let k = 0; k < BOOTH_BEARINGS; k += 1) {
    const a = (k / BOOTH_BEARINGS) * Math.PI * 2;
    // Out along the bearing until the whole of it is clear of the deck.
    for (let out = DECK_RADIUS + DECK_TO_BOOTH; out < DECK_RADIUS + DECK_TO_BOOTH + 2.5; out += 0.1) {
      const at = [x + Math.sin(a) * out, z + Math.cos(a) * out] as const;
      if (distanceToBooth(at, [x, z]) < DECK_RADIUS + DECK_TO_BOOTH) continue;
      const stand = boothStand(at);
      // On the way she comes: off the path, and on to the deck.
      spots.push({ at, walk: distanceToPath(stand[0], stand[1]) + Math.hypot(stand[0] - x, stand[1] - z) });
      break;
    }
  }
  spots.sort((a, b) => a.walk - b.walk);
  return spots.find(({ at }) => boothMayStand(ask, at, [x, z]))?.at ?? null;
}

function boothMayStand(ask: SiteAsk, at: readonly [number, number], deck: readonly [number, number]): boolean {
  if (PARK_BOUNDARY.distanceToEdge(at[0], at[1]) < BOOTH_REACH + ROOM_ROUND_IT) return false;
  if (distanceToPath(at[0], at[1]) < BOOTH_REACH) return false;
  const [body, ...open] = [{ kind: 'footprint', shape: { shape: 'disc', x: at[0], z: at[1], radius: BOOTH_REACH } } as const, ...boothOpenGround(at, [])];
  if (ask.claims && ![body, ...open].every((claim) => claim && ask.claims?.allows(BALLOON_FEATURE, claim))) return false;
  if (!ask.physics.groundClear(at[0], at[1], BOOTH_REACH + ROOM_ROUND_IT, BOOTH_TOP)) return false;
  if (ask.drawn.topNear(at[0], at[1], BOOTH_REACH) > groundRadiusAt(at[0], at[1]) + 1) return false;
  const view = boothView(at);
  // The balloon itself never stands between the booth and the camera.
  for (let i = 0; i <= 6; i += 1) {
    const x = view.from[0] + ((view.to[0] - view.from[0]) * i) / 6;
    const z = view.from[1] + ((view.to[1] - view.from[1]) * i) / 6;
    if (Math.hypot(x - deck[0], z - deck[1]) < DECK_RADIUS + view.half) return false;
    if (ask.drawn.topNear(x, z, view.half) > groundRadiusAt(x, z) + 1) return false;
    if (!ask.physics.groundClear(x, z, view.half, BOOTH_TOP)) return false;
  }
  return true;
}

function stoneMayLie(ask: SiteAsk, booth: readonly [number, number], at: readonly [number, number]): boolean {
  return (
    distanceToBooth(booth, at) > STONE_RADIUS &&
    ask.physics.groundClear(at[0], at[1], PLAYER_RADIUS, KID_HEIGHT) &&
    (!ask.claims || ask.claims.allows(BALLOON_FEATURE, { kind: 'footprint', shape: { shape: 'disc', x: at[0], z: at[1], radius: STONE_RADIUS } }))
  );
}

/** The booth's reach from its middle, awning and all, and its top, metres. */
const BOOTH_REACH = Math.hypot(TICKET_BOOTH_DEPTH / 2 + TICKET_BOOTH_AWNING, TICKET_BOOTH_WIDTH / 2);
const BOOTH_TOP = TICKET_BOOTH_WALL_TOP + RIDE_SIGN_LIFT + RIDE_SIGN_HEIGHT;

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
