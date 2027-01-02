import { Object3D, Vector3 } from 'three';
import type { Claim, GroundClaims } from '../../boot/groundClaims';
import { BALLOON_BASKET_HALF_WIDTH, BALLOON_ENVELOPE_RADIUS, BALLOON_HEIGHT } from '../../art/models/hotAirBalloon';
import { KID_HEIGHT } from '../../art/models/kidHeight';
import { CAMERA_DISTANCE, CAMERA_PITCH_DEGREES, PLAYER_RADIUS, WALKABLE_GAP } from '../../core/constants';
import type { Physics } from '../../physics/Physics';
import { edgeRadiusAt, PARK_BOUNDARY } from '../boundary';
import { distanceToPath } from '../pathGraph';
import { distanceToBuiltSolids } from '../paths';
import { clearOfPicnicLawn } from '../fireworks/site';
import { groundRadiusAt, terrainHeight } from '../terrain';
import { faceOnGround } from '../up';
import { RIDE_SIGN_HEIGHT, RIDE_SIGN_LIFT, RIDE_SIGN_WIDTH, TICKET_BOOTH_AWNING, TICKET_BOOTH_DEPTH, TICKET_BOOTH_LEDGE, TICKET_BOOTH_PLINTH_PROUD, TICKET_BOOTH_SILL, TICKET_BOOTH_STAND, TICKET_BOOTH_WALL_TOP, TICKET_BOOTH_WIDTH, TICKET_BOOTH_WINDOW_TOP } from '../ticketBooth/dimensions';
import { BOOTH_FACING, boothOpenGround, boothStand, boothView, distanceToBooth } from '../ticketBooth/spots';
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
/** How far round the deck's middle nothing tall may be drawn, metres. */
const ENVELOPE_ROOM = BALLOON_ENVELOPE_RADIUS + 1.5;
/** The most the lawn may rise or fall across the deck, metres. */
const MOST_UNEVEN = 0.3;
/** The share of the way out to the wall the best spot stands at: out towards the edge, with room round it. */
export const BEST_SHARE = 0.78;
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
  /** Of that, only what can hang over ground no one else may stand on: garlands and rails. Asked on the ground kept for it. */
  readonly overhead?: ObstacleTops;
  /** Every other tap target in the park, to keep off. */
  readonly targets: readonly { readonly x: number; readonly z: number; readonly pickRadius: number }[];
  /** Where its lawn was chosen, before the paths. */
  readonly near?: { readonly x: number; readonly z: number };
  /** Points along rails that run overhead (the Skyride's), to keep from under. */
  readonly rails: readonly { readonly x: number; readonly z: number }[];
}

/** Why each spot was turned down, counted — for an instrument to report. */
export interface SiteSearch {
  readonly site: BalloonSite | null;
  readonly tried: number;
  readonly refusals: Readonly<Record<string, number>>;
}

/** The middle of a round piece of claimed ground. */
export function middleOf(claim: Claim | undefined): { readonly x: number; readonly z: number } | null {
  return claim?.shape.shape === 'disc' ? claim.shape : null;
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
  // Where ground is kept for it already, there or as near as will do: a path leads there.
  const keptFor = ask.near ?? middleOf(ask.claims?.claimsOf(BALLOON_FEATURE)[0]);
  if (keptFor) for (const spot of spots) spot.score = Math.hypot(spot.x - keptFor.x, spot.z - keptFor.z);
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

/**
 * The ground a site found before the park is planted needs kept free, for the
 * generator to claim (`procgen/world/keptLawns.ts`): the round the deck and the
 * envelope over it need, the booth's and the way to it, and the stones.
 */
export function balloonGround(site: BalloonSite): readonly Claim[] {
  const round = (x: number, z: number, radius: number): Claim => ({ kind: 'footprint', shape: { shape: 'disc', x, z, radius } });
  return [
    round(site.x, site.z, Math.max(DECK_RADIUS + ROOM_ROUND_IT, ENVELOPE_ROOM) + 0.1),
    round(site.booth[0], site.booth[1], BOOTH_REACH + ROOM_ROUND_IT),
    ...boothOpenGround(site.booth, []),
    ...site.stones.map(([x, z]) => round(x, z, PLAYER_RADIUS)),
  ];
}

const CAMERA_PITCH = (CAMERA_PITCH_DEGREES * Math.PI) / 180;

/** Clear walking between the deck and the booth, metres. */
const DECK_TO_BOOTH = WALKABLE_GAP + 0.1;
/** The bearings round the deck the booth is tried at. */
const BOOTH_BEARINGS = 64;
/**
 * How far the envelope overlaps the booth's board on screen, metres; 0 clear.
 * The camera is so far off (`CAMERA_DISTANCE`) that a thing's place on screen
 * is its way across, and its height less its way out towards the camera.
 */
function hiddenByEnvelope(dx: number, dz: number): number {
  const across = Math.abs(dx * Math.cos(BOOTH_FACING) - dz * Math.sin(BOOTH_FACING)) - RIDE_SIGN_WIDTH / 2;
  const out = dx * Math.sin(BOOTH_FACING) + dz * Math.cos(BOOTH_FACING);
  const board = (BOOTH_TOP - RIDE_SIGN_HEIGHT / 2) * Math.cos(CAMERA_PITCH) - out * Math.sin(CAMERA_PITCH);
  const envelope = (DECK_HEIGHT + BALLOON_HEIGHT - BALLOON_ENVELOPE_RADIUS) * Math.cos(CAMERA_PITCH);
  const up = Math.abs(board - envelope) - (RIDE_SIGN_HEIGHT / 2) * Math.cos(CAMERA_PITCH);
  return Math.max(0, BALLOON_ENVELOPE_RADIUS + 0.3 - Math.hypot(Math.max(across, 0), Math.max(up, 0)));
}

/** How much farther out than it need be the booth may stand, metres. */
const BOOTH_SLACK = 3;

const _booth = new Object3D();
const _from = new Vector3();
const _sight = new Vector3();

/**
 * Where the balloon's ticket booth stands: a walk's width off the deck, on
 * open lawn, never behind the balloon as the camera sees it, and with its
 * window as near the path and the deck as the lawn allows. Null if there is no such spot.
 */
function boothBeside(ask: SiteAsk, x: number, z: number): readonly [number, number] | null {
  const spots: { at: readonly [number, number]; walk: number }[] = [];
  for (let k = 0; k < BOOTH_BEARINGS; k += 1) {
    const a = (k / BOOTH_BEARINGS) * Math.PI * 2;
    // Out along the bearing from where the whole of it is clear of the deck.
    let nearest = Infinity;
    for (let out = DECK_RADIUS + DECK_TO_BOOTH; out < Math.min(nearest + BOOTH_SLACK, DECK_RADIUS + DECK_TO_BOOTH + 2.5 + BOOTH_SLACK); out += 0.25) {
      const at = [x + Math.sin(a) * out, z + Math.cos(a) * out] as const;
      if (distanceToBooth(at, [x, z]) < DECK_RADIUS + DECK_TO_BOOTH) continue;
      nearest = Math.min(nearest, out);
      const stand = boothStand(at);
      // On the way she comes, off the path and on to the deck; and out from
      // behind the envelope as the camera sees it, before either.
      const behind = hiddenByEnvelope(at[0] - x, at[1] - z);
      spots.push({ at, walk: 4 * behind + distanceToPath(stand[0], stand[1]) + Math.hypot(stand[0] - x, stand[1] - z) });
    }
  }
  spots.sort((a, b) => a.walk - b.walk);
  return spots.find(({ at }) => boothMayStand(ask, at, [x, z]))?.at ?? null;
}

function boothMayStand(ask: SiteAsk, at: readonly [number, number], deck: readonly [number, number]): boolean {
  if (PARK_BOUNDARY.distanceToEdge(at[0], at[1]) < BOOTH_REACH + ROOM_ROUND_IT) return false;
  if (distanceToPath(at[0], at[1]) < BOOTH_REACH || distanceToBuiltSolids(at[0], at[1]) < BOOTH_REACH + ROOM_ROUND_IT) return false;
  const [body, ...open] = [{ kind: 'footprint', shape: { shape: 'disc', x: at[0], z: at[1], radius: BOOTH_REACH } } as const, ...boothOpenGround(at, [])];
  if (ask.claims && ![body, ...open].every((claim) => claim && ask.claims?.allows(BALLOON_FEATURE, claim))) return false;
  if (ask.claims && !clearOfPicnicLawn(ask.claims, at[0], at[1], TICKET_BOOTH_STAND)) return false;
  if (!ask.physics.groundClear(at[0], at[1], BOOTH_REACH + ROOM_ROUND_IT, BOOTH_TOP)) return false;
  if (ask.drawn.topNear(at[0], at[1], BOOTH_REACH) > groundRadiusAt(at[0], at[1]) + 1) return false;
  // Where she stands at its window.
  const stand = boothStand(at);
  if (!ask.physics.groundClear(stand[0], stand[1], ROOM_ROUND_IT / 2, KID_HEIGHT)) return false;
  // The balloon itself never stands between the booth and the camera.
  const view = boothView(at);
  for (const [x, z] of [view.from, view.to]) if (Math.hypot(x - deck[0], z - deck[1]) < DECK_RADIUS + view.half) return false;
  // Nor does anything else that stands: a line of sight to the camera from
  // each corner and the middle of its window and its board.
  // Asked in the booth's own frame, which leans with the planet as the camera does.
  _booth.position.set(at[0], terrainHeight(at[0], at[1]), at[1]);
  faceOnGround(_booth, BOOTH_FACING);
  _booth.updateMatrixWorld(true);
  _sight.set(0, Math.sin(CAMERA_PITCH), Math.cos(CAMERA_PITCH)).transformDirection(_booth.matrixWorld);
  for (const [half, heights] of [
    [TICKET_BOOTH_WIDTH / 2, [TICKET_BOOTH_SILL, TICKET_BOOTH_WINDOW_TOP]],
    [view.half, [BOOTH_TOP - RIDE_SIGN_HEIGHT, BOOTH_TOP]],
  ] as const) {
    for (const across of [-half, 0, half]) {
      for (const height of heights) {
        _from.set(across, height, TICKET_BOOTH_DEPTH / 2 + TICKET_BOOTH_AWNING + 0.1).applyMatrix4(_booth.matrixWorld);
        if (ask.physics.stillBelow(_from.x, _from.y, _from.z, _sight.x, _sight.y, _sight.z, CAMERA_DISTANCE) !== null) return false;
      }
    }
  }
  return true;
}

function stoneMayLie(ask: SiteAsk, booth: readonly [number, number], at: readonly [number, number]): boolean {
  return (
    distanceToBooth(booth, at) > STONE_RADIUS &&
    ask.physics.groundClear(at[0], at[1], PLAYER_RADIUS, KID_HEIGHT) &&
    distanceToBuiltSolids(at[0], at[1]) >= PLAYER_RADIUS &&
    (!ask.claims || (clearOfPicnicLawn(ask.claims, at[0], at[1], STONE_RADIUS) && ask.claims.allows(BALLOON_FEATURE, { kind: 'footprint', shape: { shape: 'disc', x: at[0], z: at[1], radius: STONE_RADIUS } })))
  );
}

/** The booth's reach from its middle on the ground (its awning is over her head), and its top, metres. */
const BOOTH_REACH = Math.hypot(TICKET_BOOTH_DEPTH / 2 + TICKET_BOOTH_LEDGE, TICKET_BOOTH_WIDTH / 2 + TICKET_BOOTH_PLINTH_PROUD);
const BOOTH_TOP = TICKET_BOOTH_WALL_TOP + RIDE_SIGN_LIFT + RIDE_SIGN_HEIGHT;

/** Why the deck may not stand at (x, z), or null if it may. */
function refusalAt(ask: SiteAsk, x: number, z: number): string | null {
  if (PARK_BOUNDARY.distanceToEdge(x, z) < DECK_RADIUS + INSIDE_THE_WALL) return 'too near the wall';
  if (distanceToPath(x, z) < DECK_RADIUS + OFF_THE_PATH) return 'on a path';
  if (ask.claims && !clearOfPicnicLawn(ask.claims, x, z, DECK_RADIUS)) return "by the picnic's lawn";
  // Where a building is still to be built, nothing solid says so yet.
  if (distanceToBuiltSolids(x, z) < DECK_RADIUS + ROOM_ROUND_IT) return 'by a building';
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
  // Nothing drawn over the deck taller than a tuft, nor anything in the envelope's way. The reading is by 2 m cells, and
  // takes in what stands up to 3 m outside the round asked about: where the ground was kept for it before anything was
  // planted, the claims have kept it clear to the centimetre, so only what hangs over it is left to ask.
  const kept = middleOf(ask.claims?.claimsOf(BALLOON_FEATURE)[0]);
  const drawn = ask.overhead && kept?.x === x && kept.z === z ? ask.overhead : ask.drawn;
  if (drawn.topNear(x, z, DECK_RADIUS + 0.5) > middle + 1) return 'something drawn on it';
  if (drawn.topNear(x, z, ENVELOPE_ROOM) > middle + 2.5) return 'something drawn over it';
  if (!ask.physics.groundClear(x, z, DECK_RADIUS + ROOM_ROUND_IT, COLUMN)) return 'something solid round it';
  return null;
}
