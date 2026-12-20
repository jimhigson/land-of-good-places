import {
  STATION_LIFT_X,
  STATION_ARRIVAL_POST_Z,
  STATION_CART_GAP,
  STATION_FLIGHT_WIDTH,
  STATION_FOOT_APPROACH,
  STATION_GATE_GAP,
  STATION_GATE_HINGE_IN,
  STATION_GATE_SET_BACK,
  STATION_HEIGHT,
  STATION_LANDING_DEPTH,
  STATION_PLATFORM_HALF_LENGTH,
  STATION_PLATFORM_INNER_X,
  STATION_PLATFORM_OUTER_X,
  STATION_POST_INSET,
  STATION_POST_RADIUS,
  STATION_HEADROOM,
  STATION_RAIL_HEIGHT,
  STATION_SIGN_POST_IN,
  STATION_SIGN_Z_IN,
  STATION_SOFFIT_RISERS,
  STATION_STAIR_RISERS,
  STATION_STAIR_TREAD,
} from './cruiserStationDimensions';
import type { Vector3 } from 'three';
import { BUILDING_STEP_UP } from '../../core/constants';
import { RIDE_LIFT_CAR_HEIGHT, RIDE_LIFT_HALF_DEPTH, RIDE_LIFT_HALF_WIDTH, RIDE_LIFT_STAND_OUT } from '../lift/rideLiftDimensions';
import type { StationWalks } from './stationWalks';

/**
 * **Where the Sky Cruiser's station stands, and the shapes everything about it
 * is derived from** — pure, so the planner (`procgen/world/coaster/station.ts`),
 * the drawn station (`CruiserStation.ts`) and the boarding walk read one
 * geometry. The numbers are `cruiserStationDimensions.ts`'s; the station's own
 * frame is described there.
 *
 * Two platforms, one each side of the track (Jim, 17 Dec 2026): the **entry**
 * on +X, where she and the crowd climb up and board, and the **exit** on −X,
 * where every ride ends and a one-way gate lets riders out to its own stairs.
 * Both staircases are the same switchback, off the +Z end of their platform;
 * a platform's shape is its side and its far edge ({@link PLATFORM_OUTER_X}),
 * and everything here is written once for a side and mirrored for the other.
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
  /**
   * Her paved walks between the end of the path and each staircase's foot
   * (`stationWalks.ts`), decided with the pose. Absent on a park decided
   * before the station had two staircases: no approach is paved there.
   */
  readonly walks?: StationWalks;
}

/** The two platforms: where she gets on, and where she gets off. */
export type StationSide = 'entry' | 'exit';
export const STATION_SIDES: readonly StationSide[] = ['entry', 'exit'];
/** Which way across the track a side is: the entry on +X, the exit on −X. */
export const SIDE_SIGN: Readonly<Record<StationSide, 1 | -1>> = { entry: 1, exit: -1 };

/** One riser: the deck's height shared evenly by every step. */
export const STATION_RISER = STATION_HEIGHT / STATION_STAIR_RISERS;
/** Risers in each of the two flights. */
export const FLIGHT_RISERS = STATION_STAIR_RISERS / 2;
/** How far one flight runs along the track: its treads, the last riser landing on what it climbs to. */
export const FLIGHT_RUN = (FLIGHT_RISERS - 1) * STATION_STAIR_TREAD;
/** Where both flights start along the track: the platform's end. */
export const FLIGHTS_Z0 = STATION_PLATFORM_HALF_LENGTH;
/**
 * **One tread out in front of the lower flight's first riser**, along the
 * track: the ground her walks to the stairs keep off and turn before
 * (`stationWalks.ts`). Her lower flight's ramp once started here, on the
 * ground; it starts at the first riser now ({@link LOWER_FLIGHT_RAMP}), and
 * the walks keep the margin they were planned with.
 */
export const FLIGHTS_FOOT_Z = FLIGHTS_Z0 - STATION_STAIR_TREAD;
/** Where both flights meet the landing. */
export const FLIGHTS_Z1 = FLIGHTS_Z0 + FLIGHT_RUN;
/** The landing's far edge. */
export const LANDING_Z1 = FLIGHTS_Z1 + STATION_LANDING_DEPTH;
/** The landing's height: half way up. */
export const LANDING_Y = FLIGHT_RISERS * STATION_RISER;

/**
 * **The lower flight as her body climbs it**, in the station's own frame: one
 * slope over every tread's nose, from the first riser's nose to the landing's
 * edge (`physics/stairRamp.ts`). `stationBuild.ts` builds the ramp from these;
 * the planner asks {@link lowerRampAt} of the same slope before it is built.
 *
 * **Its foot is where the drawing starts: on the first riser**, one riser up —
 * the one step she takes onto the stairs (her first step, `stationFrame.ts`'s
 * `firstStepOnto`, is asked of this slope). Not one tread out on the ground,
 * as a ramp indoors starts (`stairRamp.ts`): out in the park the ground in
 * front of the stairs is the terrain, which nothing of the stairs draws and
 * which falls away from the station's base, so the ramp's foot there stood
 * over nothing drawn, 0.19 m above the grass on seed 5's station
 * (`check:solids` clause 2: "she stands at y -10.95 with nothing drawn under
 * her", /spawn?pos=-66.0,-10.95,-17.2&seed=5). The collider follows the mesh.
 */
export const LOWER_FLIGHT_RAMP = { footZ: FLIGHTS_Z0, footY: STATION_RISER, topZ: FLIGHTS_Z1, topY: LANDING_Y } as const;

/** The top of the lower flight's ramp over `z` along the track, in the station's own frame: {@link LOWER_FLIGHT_RAMP}'s slope. */
export function lowerRampAt(z: number): number {
  const { footZ, footY, topZ, topY } = LOWER_FLIGHT_RAMP;
  return footY + ((topY - footY) * (z - footZ)) / (topZ - footZ);
}

/** A staircase across the track, unsigned — the same on both sides: its upper flight under the platform's outer half, its lower beside it. */
export interface Flights {
  /** The upper flight's inner edge (the landing's too). */
  readonly upperX0: number;
  /** Between the two flights: the platform's outer edge. */
  readonly between: number;
  /** The lower flight's outer edge (the landing's too). */
  readonly lowerX1: number;
  /** The middle of each flight across: where a walk up or down it runs. */
  readonly upperMid: number;
  readonly lowerMid: number;
}

/** Each side's staircase, unsigned. */
export const FLIGHTS: Flights = {
  upperX0: STATION_PLATFORM_OUTER_X - STATION_FLIGHT_WIDTH,
  between: STATION_PLATFORM_OUTER_X,
  lowerX1: STATION_PLATFORM_OUTER_X + STATION_FLIGHT_WIDTH,
  upperMid: STATION_PLATFORM_OUTER_X - STATION_FLIGHT_WIDTH / 2,
  lowerMid: STATION_PLATFORM_OUTER_X + STATION_FLIGHT_WIDTH / 2,
};
/** The upper flight's inner edge (it runs beside the lower flight, under the platform's far half). */
export const UPPER_FLIGHT_X0 = FLIGHTS.upperX0;
/** The lower flight's outer edge. */
export const LOWER_FLIGHT_X1 = FLIGHTS.lowerX1;

/** Which side's ground a point of the station's frame is on, by which side of the track it is. */
export function sideOf(x: number): StationSide {
  return x >= 0 ? 'entry' : 'exit';
}

/**
 * **What she stands on at a point of the station's own frame**: a platform, a
 * step, a landing, or the ground (0). The one owner of the staircases' shape
 * for anything walking them; the drawn steps are built from the same numbers.
 */
export function stationFloorAt(x: number, z: number): number {
  const a = Math.abs(x);
  const flights = FLIGHTS;
  if (a >= STATION_PLATFORM_INNER_X && a <= flights.between && Math.abs(z) <= STATION_PLATFORM_HALF_LENGTH) {
    return STATION_HEIGHT;
  }
  if (z >= FLIGHTS_Z1 && z <= LANDING_Z1 && a >= flights.upperX0 && a <= flights.lowerX1) return LANDING_Y;
  if (z >= FLIGHTS_Z0 && z < FLIGHTS_Z1) {
    if (a >= flights.between && a <= flights.lowerX1) {
      // Lower flight, climbing +Z: step k covers ((k−1)·tread, k·tread] past its foot.
      const k = Math.min(FLIGHT_RISERS - 1, Math.ceil((z - FLIGHTS_Z0) / STATION_STAIR_TREAD - 1e-9));
      return Math.max(1, k) * STATION_RISER;
    }
    if (a >= flights.upperX0 && a < flights.between) {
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
 * **The underside of a staircase's flight**, station frame: one smooth slope
 * {@link STATION_SOFFIT_RISERS} risers under the line of its treads' noses —
 * the lower flight's rising from under its foot to under the landing, the
 * upper's from under the platform down to the landing. Null where (x, z) is
 * not over a flight. `cruiser_station_build.py` draws the same slope from the
 * same numbers; the stairs' ramps (`stationBuild.ts`) are solid down to it,
 * and open under it, as drawn.
 */
export function stationSoffitAt(x: number, z: number): number | null {
  if (z < FLIGHTS_Z0 || z > FLIGHTS_Z1) return null;
  const a = Math.abs(x);
  const along = ((z - FLIGHTS_Z0) * STATION_RISER) / STATION_STAIR_TREAD;
  const drop = STATION_SOFFIT_RISERS * STATION_RISER;
  if (a >= STATION_PLATFORM_OUTER_X && a <= FLIGHTS.lowerX1) return STATION_RISER + along - drop;
  if (a >= FLIGHTS.upperX0 && a < STATION_PLATFORM_OUTER_X) return STATION_HEIGHT - along - drop;
  return null;
}

/** Mirrors a side's own (unsigned) points onto it. */
function onSide(side: StationSide, points: readonly StationWaypoint[]): readonly StationWaypoint[] {
  return points.map(({ x, z }) => ({ x: x * SIDE_SIGN[side], z }));
}

/**
 * **A staircase, from its foot to its head**, in the station's own frame: from
 * the patch before the lower flight, up it, across the landing, and up the
 * upper flight to the head of the stairs on the platform. Heights come from
 * {@link stationFloorAt} as she goes, so she rises step by step rather than up
 * a slope. Walked down, it is the same points the other way.
 */
function stairsOf(side: StationSide): readonly StationWaypoint[] {
  const { upperMid, lowerMid } = FLIGHTS;
  return onSide(side, [
    { x: lowerMid, z: FLIGHTS_Z0 - STATION_FOOT_APPROACH },
    { x: lowerMid, z: FLIGHTS_Z0 },
    { x: lowerMid, z: FLIGHTS_Z1 + STATION_LANDING_DEPTH / 2 },
    { x: upperMid, z: FLIGHTS_Z1 + STATION_LANDING_DEPTH / 2 },
    { x: upperMid, z: FLIGHTS_Z0 - 0.5 },
  ]);
}

/**
 * **Where she is stood to wait on the entry platform** (`Coaster.requestBoard`,
 * the `/sky-cruiser` link) — a step off the head of its stairs, towards the
 * track, clear of the crowd's lane and its two places to wait
 * (`cruiserRiders.ts`).
 */
export const STATION_ENTRY_SPOT: StationWaypoint = { x: 3.8, z: 1.4 };

/**
 * **The way up**, in the station's own frame: the entry staircase from its
 * foot to its head, and on to {@link STATION_ENTRY_SPOT}.
 */
export const STATION_WAY_UP: readonly StationWaypoint[] = [...stairsOf('entry'), STATION_ENTRY_SPOT];

/** Where she stands to begin the climb, in the station's own frame: the first of {@link STATION_WAY_UP}. */
export const STATION_FOOT = STATION_WAY_UP[0]!;

/**
 * **The cars' door on the exit platform** — where she is put down off every
 * ride, and lands when she hops out: the middle of the platform across, beside
 * the car. Her put-down body (`PLAYER_RADIUS`, 0.62 m) stands clear of the
 * railing either side (it stood 0.56 m from the track-side rail once, and the
 * put-down rule shoved her 1.49 m along the deck at the end of every ride —
 * seed 5, 17 Dec).
 */
export const STATION_DOOR: StationWaypoint = { x: -(STATION_PLATFORM_INNER_X + STATION_PLATFORM_OUTER_X) / 2, z: 0 };

/** The exit staircase, foot to head. */
const EXIT_STAIRS = stairsOf('exit');

/** The head of the exit's stairs, just inside its gate: the way she faces when she gets off, so the gate is ahead of her. */
export const STATION_STAIRS_TOP: StationWaypoint = { x: EXIT_STAIRS[4]!.x, z: FLIGHTS_Z0 - 0.6 };

/**
 * **The way out**, from just inside the exit's gate: through it, down the exit
 * stairs, and a step off their bottom tread onto the ground — where the
 * stairs leave her.
 */
export const STATION_WAY_OUT: readonly StationWaypoint[] = [
  STATION_STAIRS_TOP,
  { x: EXIT_STAIRS[4]!.x, z: FLIGHTS_Z0 + 0.4 },
  ...[...EXIT_STAIRS.slice(1, 4)].reverse(),
  { x: EXIT_STAIRS[0]!.x, z: FLIGHTS_Z0 - 0.4 },
];

/** Where the exit stairs leave her, on the ground: the last of {@link STATION_WAY_OUT}. */
export const STATION_EXIT_FOOT = STATION_WAY_OUT[STATION_WAY_OUT.length - 1]!;

/** Is `(x, z)`, in the station's own frame, over a side's platform? */
export function overThePlatform(side: StationSide, x: number, z: number): boolean {
  if (sideOf(x) !== side) return false;
  const a = Math.abs(x);
  return a >= STATION_PLATFORM_INNER_X && a <= STATION_PLATFORM_OUTER_X && Math.abs(z) <= STATION_PLATFORM_HALF_LENGTH;
}

/** Over the entry platform — where she waits and boards. */
export function overTheDeck(x: number, z: number): boolean {
  return overThePlatform('entry', x, z);
}

/**
 * **The exit's one-way gate**: its two leaves' hinges across the exit
 * platform's stairs end, in the station's own frame, each with the way along
 * x its leaf reaches from the hinge when shut. A leaf swings out over the
 * stairs — towards +Z, the way she leaves — and never in.
 */
export interface GateHinge {
  readonly x: number;
  readonly z: number;
  /** Along x from the hinge to the leaf's tip, shut: +1 or −1. */
  readonly reach: 1 | -1;
}

/** A leaf's length, hinge to tip. */
export const STATION_GATE_LEAF = (STATION_FLIGHT_WIDTH - 2 * STATION_GATE_HINGE_IN - STATION_GATE_GAP) / 2;

/** The hinge line along the track: on the deck, just short of its end. */
const GATE_Z = FLIGHTS_Z0 - STATION_GATE_SET_BACK;

export const STATION_GATE_HINGES: readonly GateHinge[] = (() => {
  const { upperX0, between } = FLIGHTS;
  const sign = SIDE_SIGN.exit;
  return [
    { x: sign * (upperX0 + STATION_GATE_HINGE_IN), z: GATE_Z, reach: sign },
    { x: sign * (between - STATION_GATE_HINGE_IN), z: GATE_Z, reach: (-sign) as 1 | -1 },
  ];
})();

/**
 * **Is a body `radius` round, at (x, z) of the station's frame, where a leaf of
 * the exit's gate could swing into it?** Within a leaf's length of a hinge, and
 * the body's radius and a little: the gate opens for a leaver here and stays
 * open until she is past this, so it never closes on her.
 */
export function nearTheGate(x: number, z: number, radius: number): boolean {
  return STATION_GATE_HINGES.some((hinge) => Math.hypot(x - hinge.x, z - hinge.z) < STATION_GATE_LEAF + radius + 0.15);
}

/** The middle of the gate's opening, shut: where a rider walking out passes through it. */
export const STATION_GATE_MIDDLE: StationWaypoint = { x: SIDE_SIGN.exit * FLIGHTS.upperMid, z: GATE_Z };

/**
 * **Each platform's lift** (`lift/RideLift.ts`), unsigned, in the station's
 * own frame: the shaft's middle across the track ({@link STATION_LIFT_X}) and
 * along it, off the platform's far end — its face 6 cm short of the deck's
 * drawn end (the deck runs 4 cm past {@link STATION_PLATFORM_HALF_LENGTH},
 * `cruiser_station_build.py`), so no face of the two shares a plane and its
 * top door opens straight onto the deck through the railing's gap.
 */
export const STATION_LIFT = {
  x: STATION_LIFT_X,
  z: -(STATION_PLATFORM_HALF_LENGTH + 0.1 + RIDE_LIFT_HALF_DEPTH),
} as const;

/**
 * **The ground the lift's shaft stands on**, unsigned, station frame: its
 * plinth and roof (8 cm past its walls) and a little, from its far face to
 * the platform's end.
 */
export const STATION_LIFT_SHAFT = {
  x0: STATION_LIFT.x - RIDE_LIFT_HALF_WIDTH - 0.1,
  x1: STATION_LIFT.x + RIDE_LIFT_HALF_WIDTH + 0.1,
  z0: STATION_LIFT.z - RIDE_LIFT_HALF_DEPTH - 0.1,
  z1: -STATION_PLATFORM_HALF_LENGTH,
} as const;

/**
 * **The ENTRANCE or EXIT arch over each staircase's foot**
 * (`cruiserStationDimensions.ts`), unsigned: its two posts' middles across
 * the lower flight, and where along the track it stands — over the first
 * tread. `cruiser_station_build.py` derives the same from the same numbers;
 * each side's board stands on its beam at `middleX`, turned to the camera
 * (`stationBuild.ts`).
 */
export const STATION_SIGN_ARCH = {
  postX0: FLIGHTS.between + STATION_SIGN_POST_IN,
  postX1: FLIGHTS.lowerX1 - STATION_SIGN_POST_IN,
  middleX: FLIGHTS.lowerMid,
  z: FLIGHTS_Z0 + STATION_SIGN_Z_IN,
} as const;

/**
 * **How far the ground at the stairs' foot may stand below the station's
 * base** (the rail's height less the deck's, as the station draws it there —
 * `stationFrame.ts`'s `stairFootRefusal`). Two limits, the lower wins:
 *
 * - **Her first step.** What her feet stand on over the first tread is the
 *   flight's ramp (`stationBuild.ts`), one slope over the treads' noses from a
 *   foot one tread out — over the tread's middle, a riser and a half above the
 *   base. From the ground in front that is a riser and a half plus the drop,
 *   and it must stay inside her step (`BUILDING_STEP_UP`), a few centimetres
 *   to spare: what `skyCruiserBoardsFromItsStation` measures on the built
 *   park. Bounded at one riser, seed 5 restart 1 (17 Dec 2026) passed here
 *   with a 0.245 m drop at the exit stairs and measured 0.62 m there.
 * - **The flight's underside.** The lower flight's smooth soffit
 *   ({@link stationSoffitAt}) reaches `STATION_SOFFIT_RISERS − 1` risers under
 *   the base at its foot; ground lower than that would show a gap under the
 *   first step.
 */
export const STATION_FOOT_BELOW = Math.min(
  BUILDING_STEP_UP - 1.5 * STATION_RISER - 0.05,
  (STATION_SOFFIT_RISERS - 1) * STATION_RISER,
);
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
  /** Whether a path may run under it (a platform, high overhead) or not (steps standing on the ground). */
  readonly overPaths: boolean;
}

/** A side's own (unsigned) box, put on its side. */
function areaOn(side: StationSide, area: StationArea): StationArea {
  if (side === 'entry') return area;
  return { ...area, x0: -area.x1, x1: -area.x0 };
}

/**
 * **The ground the station needs**, each side: the platform and the air over
 * it (which a path may run under — 2.7 m of headroom), the staircase and landing
 * (which stand on the ground), and the patch at the foot where she starts to
 * climb, or steps off.
 */
export const STATION_AREAS: readonly StationArea[] = STATION_SIDES.flatMap((side) => {
  const flights = FLIGHTS;
  return [
    {
      x0: STATION_PLATFORM_INNER_X,
      x1: STATION_PLATFORM_OUTER_X,
      z0: -STATION_PLATFORM_HALF_LENGTH,
      z1: STATION_PLATFORM_HALF_LENGTH,
      // Her on the deck, and the 0.6 m the roof stood on top of that: kept when the roof went (19 Dec 2026), so no accepted layout moved.
      height: STATION_HEIGHT + STATION_HEADROOM + 0.6,
      overPaths: true,
    },
    {
      x0: flights.upperX0,
      x1: flights.lowerX1,
      z0: FLIGHTS_Z0,
      z1: LANDING_Z1,
      height: STATION_HEIGHT + STATION_RAIL_HEIGHT,
      overPaths: false,
    },
    {
      x0: flights.between,
      x1: flights.lowerX1,
      z0: FLIGHTS_Z0 - STATION_FOOT_APPROACH - 0.5,
      z1: FLIGHTS_Z0,
      height: STATION_HEIGHT,
      overPaths: false,
    },
    // The lift's shaft (Jim, 19 Dec 2026: a lift where there are stairs), as
    // tall as it is drawn: the deck's height, a car over it, and its roof.
    { ...STATION_LIFT_SHAFT, height: STATION_HEIGHT + RIDE_LIFT_CAR_HEIGHT + 1.1, overPaths: false },
    // The patch at its bottom door where she calls it, and is stepped out to:
    // her height, and on a path as happily as off one.
    {
      x0: STATION_LIFT.x - RIDE_LIFT_HALF_WIDTH,
      x1: STATION_LIFT.x + RIDE_LIFT_HALF_WIDTH,
      z0: STATION_LIFT_SHAFT.z0 - RIDE_LIFT_STAND_OUT - 0.6,
      z1: STATION_LIFT_SHAFT.z0,
      height: STATION_HEIGHT,
      overPaths: true,
    },
  ].map((area) => areaOn(side, area));
});

/**
 * Each platform's posts, station frame: its corners, inset, and at the stairs'
 * end any that would stand where the upper flight meets it pulled back along
 * the edge ({@link STATION_ARRIVAL_POST_Z}) out of the way of her stepping on
 * or off it — on the exit platform, both, out of the gate's way. They stand on
 * the ground under the platform. `cruiser_station_build.py` builds the same.
 */
export const STATION_POSTS: readonly StationWaypoint[] = STATION_SIDES.flatMap((side) => {
  const inner = STATION_PLATFORM_INNER_X + STATION_POST_INSET;
  const outer = STATION_PLATFORM_OUTER_X - STATION_POST_INSET;
  const corner = STATION_PLATFORM_HALF_LENGTH - STATION_POST_INSET;
  const inTheWay = (a: number): boolean => a > FLIGHTS.upperX0 - STATION_POST_RADIUS;
  return onSide(side, [
    { x: inner, z: -corner },
    { x: outer, z: -corner },
    { x: inner, z: inTheWay(inner) ? STATION_ARRIVAL_POST_Z : corner },
    { x: outer, z: inTheWay(outer) ? STATION_ARRIVAL_POST_Z : corner },
  ]);
});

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
 * **A pose for the station beside the track at `at`**, its staircases towards
 * `end` (+1 the way the cart travels, −1 back) and its entry platform on
 * `side` (+1 the track's left as it travels, −1 its right) — or null where the
 * track bends too much under it for both platforms to stand clear of the cart.
 *
 * The track runs between the two platforms, so the station is centred across
 * it: no part of either platform or either upper flight comes within
 * {@link STATION_CART_GAP} of the cart however the track bends under it, and
 * whatever room is left over is shared out between the two sides. A bend too
 * sharp for both is a refusal the planner backtracks from.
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
): CruiserStationPose | null {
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
  // The track's sideways stray anywhere along the station, and how far across
  // the station must go for each side: the entry's inner edge at least the
  // cart's half and the gap beyond the track, the exit's at most.
  const clear = cartHalfWidth + STATION_CART_GAP;
  let least = -Infinity;
  let most = Infinity;
  for (let along = STATION_LIFT_SHAFT.z0; along <= LANDING_Z1; along += 0.25) {
    const q = pointAt(at + along * end);
    const lateral = (q.x - px) * xx + (q.z - pz) * xz;
    const onPlatforms = along <= STATION_PLATFORM_HALF_LENGTH;
    // Off the platforms' far end, the lifts' shafts stand beside the track.
    const edge = along < -STATION_PLATFORM_HALF_LENGTH ? STATION_LIFT_SHAFT.x0 : onPlatforms ? STATION_PLATFORM_INNER_X : FLIGHTS.upperX0;
    least = Math.max(least, lateral + clear - edge);
    most = Math.min(most, lateral - clear + edge);
  }
  if (least > most + 1e-9) return null;
  // Midway: the bend's slack shared out between the two sides.
  const push = (least + most) / 2;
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
  /**
   * The gap between the car's envelope, swept round the whole loop, and
   * these drawn points `radius` round, metres (`clearance.ts`'s
   * `cruiserClearanceForPoints`, which the built park is held to): negative
   * where the car would go through them.
   */
  envelopeGap(points: readonly Vector3[], radius: number): number;
}

export interface StationWorld {
  /** A column `radius` round and `height` tall, clear of every solid built so far. */
  isClear(x: number, z: number, radius: number, height: number): boolean;
  /** What {@link isClear} found in that column, named, for a refusal that has to say what stopped it. */
  blockerAt(x: number, z: number, radius: number, height: number): string;
  /**
   * The first solid standing in a column `radius` round and `height` tall,
   * named, or null — what paving laid there would lie under. Only solids: a
   * sensor is ground the routes keep off, not something stood on it.
   */
  solidUnder(x: number, z: number, radius: number, height: number): string | null;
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


