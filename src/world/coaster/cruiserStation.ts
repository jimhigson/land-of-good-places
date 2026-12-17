import {
  STATION_ARRIVAL_POST_Z,
  STATION_CART_GAP,
  STATION_FLIGHT_WIDTH,
  STATION_FOOT_APPROACH,
  STATION_HEIGHT,
  STATION_LANDING_DEPTH,
  STATION_PLATFORM_HALF_LENGTH,
  STATION_PLATFORM_INNER_X,
  STATION_PLATFORM_OUTER_X,
  STATION_POST_INSET,
  STATION_POST_RADIUS,
  STATION_RAIL_HEIGHT,
  STATION_ROOF_CLEARANCE,
  STATION_STAIR_RISERS,
  STATION_STAIR_TREAD,
} from './cruiserStationDimensions';
import { BUILDING_STEP_UP } from '../../core/constants';

/**
 * **Where the Sky Cruiser's station stands, and the shapes everything about it
 * is derived from** — pure, so the planner (`procgen/world/coaster/station.ts`),
 * the drawn station (`CruiserStation.ts`) and the boarding walk read one
 * geometry. The numbers are `cruiserStationDimensions.ts`'s; the station's own
 * frame is described there.
 */

/** A decided station: a built decision (`built.cruiserStation`) in a park file. */
export interface CruiserStationPose {
  /** Metres along the route where the cart stops, under the deck's middle. */
  readonly at: number;
  /** The station's origin, flat frame: on the ground beside the track at `at`, pushed clear of any bend. */
  readonly x: number;
  readonly z: number;
  /** Turn about +Y taking the station's +Z onto the world, as three.js's `rotation.y`. */
  readonly yaw: number;
  /**
   * Drawn mirrored in its own x. A turn alone cannot put the staircase at
   * either end on either side of the track — the layout is handed — so half the
   * poses mirror the model rather than the station having two designs.
   */
  readonly mirrored: boolean;
}

/** One riser: the deck's height shared evenly by every step. */
export const STATION_RISER = STATION_HEIGHT / STATION_STAIR_RISERS;
/** Risers in each of the two flights. */
export const FLIGHT_RISERS = STATION_STAIR_RISERS / 2;
/** How far one flight runs along the track: its treads, the last riser landing on what it climbs to. */
export const FLIGHT_RUN = (FLIGHT_RISERS - 1) * STATION_STAIR_TREAD;
/** The upper flight's inner edge (it runs beside the lower flight, under the deck's far half). */
export const UPPER_FLIGHT_X0 = STATION_PLATFORM_OUTER_X - STATION_FLIGHT_WIDTH;
/** The lower flight's outer edge. */
export const LOWER_FLIGHT_X1 = STATION_PLATFORM_OUTER_X + STATION_FLIGHT_WIDTH;
/** Where both flights start along the track: the deck's end. */
export const FLIGHTS_Z0 = STATION_PLATFORM_HALF_LENGTH;
/** Where both flights meet the landing. */
export const FLIGHTS_Z1 = FLIGHTS_Z0 + FLIGHT_RUN;
/** The landing's far edge. */
export const LANDING_Z1 = FLIGHTS_Z1 + STATION_LANDING_DEPTH;
/** The landing's height: half way up. */
export const LANDING_Y = FLIGHT_RISERS * STATION_RISER;

/** The middle of each flight across. */
const LOWER_MID_X = STATION_PLATFORM_OUTER_X + STATION_FLIGHT_WIDTH / 2;
const UPPER_MID_X = STATION_PLATFORM_OUTER_X - STATION_FLIGHT_WIDTH / 2;

/**
 * **What she stands on at a point of the station's own frame**: the deck, a
 * step, the landing, or the ground (0). The one owner of the staircase's shape
 * for anything walking it; the drawn steps are built from the same numbers.
 */
export function stationFloorAt(x: number, z: number): number {
  if (x >= STATION_PLATFORM_INNER_X && x <= STATION_PLATFORM_OUTER_X && Math.abs(z) <= STATION_PLATFORM_HALF_LENGTH) {
    return STATION_HEIGHT;
  }
  if (z >= FLIGHTS_Z1 && z <= LANDING_Z1 && x >= UPPER_FLIGHT_X0 && x <= LOWER_FLIGHT_X1) return LANDING_Y;
  if (z >= FLIGHTS_Z0 && z < FLIGHTS_Z1) {
    if (x >= STATION_PLATFORM_OUTER_X && x <= LOWER_FLIGHT_X1) {
      // Lower flight, climbing +Z: step k covers ((k−1)·tread, k·tread] past its foot.
      const k = Math.min(FLIGHT_RISERS - 1, Math.ceil((z - FLIGHTS_Z0) / STATION_STAIR_TREAD - 1e-9));
      return Math.max(1, k) * STATION_RISER;
    }
    if (x >= UPPER_FLIGHT_X0 && x < STATION_PLATFORM_OUTER_X) {
      // Upper flight, climbing −Z from the landing.
      const k = Math.min(FLIGHT_RISERS - 1, Math.ceil((FLIGHTS_Z1 - z) / STATION_STAIR_TREAD - 1e-9));
      return LANDING_Y + Math.max(1, k) * STATION_RISER;
    }
  }
  return 0;
}

/** A point of the walk up, in the station's own frame (feet). */
export interface StationWaypoint {
  readonly x: number;
  readonly z: number;
}

/**
 * **The way up**, in the station's own frame: from the foot of the lower
 * flight, up it, across the landing, up the upper flight and along the deck to
 * the cart's door. Heights come from {@link stationFloorAt} as she goes, so she
 * rises step by step rather than up a slope.
 */
export const STATION_WAY_UP: readonly StationWaypoint[] = [
  { x: LOWER_MID_X, z: FLIGHTS_Z0 - STATION_FOOT_APPROACH },
  { x: LOWER_MID_X, z: FLIGHTS_Z0 },
  { x: LOWER_MID_X, z: FLIGHTS_Z1 + STATION_LANDING_DEPTH / 2 },
  { x: UPPER_MID_X, z: FLIGHTS_Z1 + STATION_LANDING_DEPTH / 2 },
  { x: UPPER_MID_X, z: FLIGHTS_Z0 - 0.5 },
  // The cart's door: the middle of the deck, across it. She is put down here
  // off every ride, so her put-down body (`PLAYER_RADIUS`, 0.62 m) must stand
  // clear of the railing on both sides — 0.75 m in from the track-side edge it
  // stood 0.56 m from that closed rail, and the put-down rule shoved her 1.49 m
  // along the deck at the end of every ride (seed 5, 17 Dec).
  { x: (STATION_PLATFORM_INNER_X + STATION_PLATFORM_OUTER_X) / 2, z: 0 },
];

/** Where she stands to begin the climb, in the station's own frame: the first of {@link STATION_WAY_UP}. */
export const STATION_FOOT = STATION_WAY_UP[0]!;

/**
 * **The cart's door, on the deck** — the last of {@link STATION_WAY_UP}: where
 * she is offered the ride (`Coaster.interactZones`) and put down after it.
 */
export const STATION_DOOR = STATION_WAY_UP[STATION_WAY_UP.length - 1]!;

/** The top of the upper flight, on the deck: the way she faces when she gets off, so the stairs are ahead of her. */
export const STATION_STAIRS_TOP = STATION_WAY_UP[STATION_WAY_UP.length - 2]!;

/** Is `(x, z)`, in the station's own frame, over the deck? */
export function overTheDeck(x: number, z: number): boolean {
  return x >= STATION_PLATFORM_INNER_X && x <= STATION_PLATFORM_OUTER_X && Math.abs(z) <= STATION_PLATFORM_HALF_LENGTH;
}

/**
 * **How far the ground at the stairs' foot may stand below the station's
 * base** (the rail's height less the deck's, as the station draws it there —
 * `stationFrame.ts`'s `stairFootRefusal`): her first step is one riser plus
 * that drop, and must stay inside her step (`BUILDING_STEP_UP`), with a few
 * centimetres to spare.
 */
export const STATION_FOOT_BELOW = BUILDING_STEP_UP - STATION_RISER - 0.05;
/**
 * …and above it: higher ground buries the first steps, which the model's
 * steps reach a metre under the base to allow; half a metre keeps the bottom
 * flight from reading as sunk into a bank.
 */
export const STATION_FOOT_ABOVE = 0.5;

/** An axis-aligned box of the station's own frame: x, z extents and how tall a column it needs clear. */
export interface StationArea {
  readonly x0: number;
  readonly x1: number;
  readonly z0: number;
  readonly z1: number;
  readonly height: number;
  /** Whether a path may run under it (the deck, high overhead) or not (steps standing on the ground). */
  readonly overPaths: boolean;
}

/**
 * **The ground the station needs**: the deck and its roof (which a path may
 * run under — 2.7 m of headroom), the staircase and landing (which stand on
 * the ground), and the patch at the foot where she stands to start the climb.
 */
export const STATION_AREAS: readonly StationArea[] = [
  {
    x0: STATION_PLATFORM_INNER_X,
    x1: STATION_PLATFORM_OUTER_X,
    z0: -STATION_PLATFORM_HALF_LENGTH,
    z1: STATION_PLATFORM_HALF_LENGTH,
    height: STATION_HEIGHT + STATION_ROOF_CLEARANCE + 0.6,
    overPaths: true,
  },
  {
    x0: UPPER_FLIGHT_X0,
    x1: LOWER_FLIGHT_X1,
    z0: FLIGHTS_Z0,
    z1: LANDING_Z1,
    height: STATION_HEIGHT + STATION_RAIL_HEIGHT,
    overPaths: false,
  },
  {
    x0: STATION_PLATFORM_OUTER_X,
    x1: LOWER_FLIGHT_X1,
    z0: FLIGHTS_Z0 - STATION_FOOT_APPROACH - 0.5,
    z1: FLIGHTS_Z0,
    height: STATION_HEIGHT,
    overPaths: false,
  },
];

/**
 * The deck's posts, station frame: its corners, inset, the outer one at the
 * staircase's end pulled back along the edge ({@link STATION_ARRIVAL_POST_Z})
 * out of the way of her stepping off the upper flight. They stand on the
 * ground under the deck. `cruiser_station_build.py` builds the same four.
 */
export const STATION_POSTS: readonly StationWaypoint[] = [
  { x: STATION_PLATFORM_INNER_X + STATION_POST_INSET, z: -(STATION_PLATFORM_HALF_LENGTH - STATION_POST_INSET) },
  { x: STATION_PLATFORM_OUTER_X - STATION_POST_INSET, z: -(STATION_PLATFORM_HALF_LENGTH - STATION_POST_INSET) },
  { x: STATION_PLATFORM_INNER_X + STATION_POST_INSET, z: STATION_PLATFORM_HALF_LENGTH - STATION_POST_INSET },
  { x: STATION_PLATFORM_OUTER_X - STATION_POST_INSET, z: STATION_ARRIVAL_POST_Z },
];

/** A station-frame point in the flat world, `x`/`z` written into `into`. */
export function stationToWorld(
  pose: CruiserStationPose,
  x: number,
  z: number,
  into: { x: number; z: number },
): { x: number; z: number } {
  const mx = pose.mirrored ? -x : x;
  const c = Math.cos(pose.yaw);
  const s = Math.sin(pose.yaw);
  into.x = pose.x + mx * c + z * s;
  into.z = pose.z - mx * s + z * c;
  return into;
}

/** A flat-world point in the station's own frame — {@link stationToWorld}'s inverse. */
export function stationFromWorld(
  pose: CruiserStationPose,
  x: number,
  z: number,
  into: { x: number; z: number },
): { x: number; z: number } {
  const dx = x - pose.x;
  const dz = z - pose.z;
  const c = Math.cos(pose.yaw);
  const s = Math.sin(pose.yaw);
  const lx = dx * c - dz * s;
  into.x = pose.mirrored ? -lx : lx;
  into.z = dx * s + dz * c;
  return into;
}

/**
 * **A pose for the station beside the track at `at`**, its staircase towards
 * `end` (+1 the way the cart travels, −1 back) on `side` (+1 the track's left
 * as it travels, −1 its right), pushed out from the centre line until no part
 * of the deck or the flights comes within {@link STATION_CART_GAP} of the cart
 * however the track bends under it.
 *
 * `pointAt` and `tangentAt` are the route's own (flat frame).
 */
export function stationPoseAt(
  at: number,
  side: 1 | -1,
  end: 1 | -1,
  cartHalfWidth: number,
  pointAt: (distance: number) => { readonly x: number; readonly z: number },
  tangentAt: (distance: number) => { readonly x: number; readonly z: number },
): CruiserStationPose {
  const p = pointAt(at);
  const px = p.x;
  const pz = p.z;
  const t = tangentAt(at);
  const flat = Math.hypot(t.x, t.z) || 1;
  // +Z along the track towards the stairs; +X to the chosen side.
  const zx = (t.x / flat) * end;
  const zz = (t.z / flat) * end;
  // The track's left as it travels is (tz, −tx) rotated… written out: left of
  // (tx, tz) is (tz, −tx) in three.js's x-right, z-towards-viewer frame.
  const xx = (t.z / flat) * side;
  const xz = (-t.x / flat) * side;
  // How far the track strays towards the station anywhere under it.
  let push = 0;
  for (let along = -STATION_PLATFORM_HALF_LENGTH; along <= LANDING_Z1; along += 0.25) {
    const q = pointAt(at + along * end);
    const lateral = (q.x - px) * xx + (q.z - pz) * xz;
    const edge = along <= STATION_PLATFORM_HALF_LENGTH ? STATION_PLATFORM_INNER_X : UPPER_FLIGHT_X0;
    push = Math.max(push, lateral + cartHalfWidth + STATION_CART_GAP - edge);
  }
  // A turn takes local +Z to (sin yaw, cos yaw) and local +X to (cos yaw, −sin yaw).
  const yaw = Math.atan2(zx, zz);
  const mirrored = Math.cos(yaw) * xx - Math.sin(yaw) * xz < 0;
  return { at, x: px + xx * push, z: pz + xz * push, yaw, mirrored };
}

/** What the planner asks of the route (flat frame). */
export interface StationRoute {
  readonly stationDistance: number;
  pointAt(distance: number): { readonly x: number; readonly y: number; readonly z: number };
  tangentAt(distance: number): { readonly x: number; readonly z: number };
  /** Height of the track above the ground under it. */
  clearanceAt(distance: number): number;
}

export interface StationWorld {
  /** A column `radius` round and `height` tall, clear of every solid built so far. */
  isClear(x: number, z: number, radius: number, height: number): boolean;
  /** What {@link isClear} found in that column, named, for a refusal that has to say what stopped it. */
  blockerAt(x: number, z: number, radius: number, height: number): string;
  /** On the paved network within `margin`. */
  onPath(x: number, z: number, margin: number): boolean;
  /** Inside the walkable park with room to stand. */
  inPark(x: number, z: number): boolean;
  /** The ground's height (flat frame). */
  groundAt(x: number, z: number): number;
  /** Her height, for the column her walk needs. */
  readonly kidHeight: number;
  /** Her radius. */
  readonly kidRadius: number;
}


/**
 * **Is the end of the path that brings her here clear of the station, and her
 * straight walk from it to the foot of the stairs off the station itself?**
 * `stand` (the ride's `exit` node, `coaster/stationExit.ts`) in the station's
 * own frame; null when it is, else why not.
 *
 * The one owner of the question, asked of the plan by the cruiser's start-pose
 * search (`procgen/world/coaster/route.ts`'s `stationSpots`, before any loop is
 * grown from a stop whose stairs face away from the path) and of the built
 * world by the station's planner (`procgen/world/coaster/station.ts`, which
 * also asks the physics world about everything else on the way).
 *
 * **Her whole width, every 10 cm** — what `skyCruiserBoardsFromItsStation`
 * measures on the built park, so the two cannot disagree: her body may not
 * come within her radius of the staircase (its flights and landing, newels and
 * all), of the deck's footprint, or of a post, except over the last radius of
 * the walk, where she is stepping onto the bottom tread. It was 0.6 of her
 * radius, with nothing kept off the flights' near end: seed 5 (17 Dec, no
 * booth) walked her in on a slant past the lower flight's outer newel, 0.5 m
 * from it — passed here, refused by the invariant on the finished park.
 */
export function walkToTheStairsRefusal(stand: { readonly x: number; readonly z: number }, kidRadius: number): string | null {
  const margin = kidRadius + 0.3;
  for (const area of STATION_AREAS) {
    if (stand.x > area.x0 - margin && stand.x < area.x1 + margin && stand.z > area.z0 - margin && stand.z < area.z1 + margin) {
      return 'covers the end of the path that brings her here';
    }
  }
  const pad = kidRadius;
  const legs = [stand, STATION_FOOT];
  for (let leg = 1; leg < legs.length; leg += 1) {
    const a = legs[leg - 1]!;
    const b = legs[leg]!;
    const samples = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.1));
    for (let i = 0; i <= samples; i += 1) {
      const x = a.x + ((b.x - a.x) * i) / samples;
      const z = a.z + ((b.z - a.z) * i) / samples;
      // Stepping onto the bottom tread: the stairs' own.
      if (Math.hypot(x - STATION_FOOT.x, z - STATION_FOOT.z) < kidRadius) continue;
      if (x > UPPER_FLIGHT_X0 - pad && x < LOWER_FLIGHT_X1 + pad && z > FLIGHTS_Z0 - pad && z < LANDING_Z1 + pad) {
        return 'her walk to the stairs goes through the staircase';
      }
      // Under the deck is no way to the stairs either: its posts, and the track beside it.
      if (x > -kidRadius && x < STATION_PLATFORM_OUTER_X + pad && z > -STATION_PLATFORM_HALF_LENGTH - pad && z < FLIGHTS_Z0) {
        return 'her walk to the stairs goes under the deck';
      }
      for (const post of STATION_POSTS) {
        if (Math.hypot(x - post.x, z - post.z) < STATION_POST_RADIUS + pad) return 'her walk to the stairs goes through a post';
      }
    }
  }
  return null;
}
