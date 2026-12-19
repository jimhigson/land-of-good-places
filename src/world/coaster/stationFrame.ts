import { Quaternion, Vector3 } from 'three';
import { BUILDING_STEP_UP } from '../../core/constants';
import { tiltToSphere } from '../terrain';
import { upFor } from '../up';
import { unwarpFromSphere, warpToSphere } from '../geo/warp';
import {
  FLIGHTS_Z0,
  LOWER_FLIGHT_X1,
  SIDE_SIGN,
  STATION_EXIT_FOOT,
  STATION_FOOT,
  STATION_FOOT_ABOVE,
  STATION_FOOT_BELOW,
  STATION_RISER,
  STATION_SIDES,
  STATION_WAY_UP,
  lowerRampAt,
  stationToWorld,
  type CruiserStationPose,
  type StationSide,
} from './cruiserStation';
import { STATION_PLATFORM_OUTER_X, STATION_STAIR_TREAD } from './cruiserStationDimensions';

/**
 * **Where the Sky Cruiser's station draws a point, and back** — the one map
 * between the station's flat placement and the station as it stands.
 *
 * `stationBuild.ts` puts the model's origin at `(pose.x, base, pose.z)`,
 * yawed, and stands it on the planet (`terrain.ts`'s `standOnSphere`): the
 * whole thing leans to the local up at its origin, and every vertex is bent
 * about that origin onto the sphere (`geo/warp.ts`'s `warpToSphere`). So a step
 * authored a riser above the base is drawn — and is solid — not at `base +
 * riser` over its own (x, z), but where the bend puts it: on a station 35 m
 * from the park's middle, the first tread stands 0.86 m above that
 * (seed 5 restart 6, measured on its solid). Anything that has to agree with
 * the drawn station — her walk up the stairs, the planner asking whether the
 * first tread is a step from the ground — asks here, and gets the drawing.
 *
 * The warp is symmetric about the origin's own vertical, so the yaw drops out:
 * drawn = origin + tilt · warp(flat − origin).
 */
export class StationFrame {
  private readonly origin: Vector3;
  private readonly tilt: Quaternion;
  private readonly untilt: Quaternion;
  private readonly scratch = new Vector3();

  /** For a station whose model origin is at `(x, base, z)` — the stop's spot, the deck's height less the deck. */
  constructor(x: number, base: number, z: number) {
    this.origin = new Vector3(x, base, z);
    this.tilt = tiltToSphere(x, base, z, new Quaternion());
    this.untilt = this.tilt.clone().invert();
  }

  /** Where a point authored in the flat placement is drawn. */
  drawn(flat: { readonly x: number; readonly y: number; readonly z: number }, into: Vector3): Vector3 {
    // flat-ok: an offset in the station's own flat frame, which warpToSphere then bends onto the planet
    this.scratch.set(flat.x - this.origin.x, flat.y - this.origin.y, flat.z - this.origin.z);
    warpToSphere(this.scratch, into);
    return into.applyQuaternion(this.tilt).add(this.origin);
  }

  /** The flat placement's point that is drawn at `drawn` — the exact inverse of {@link drawn}. */
  flat(drawn: { readonly x: number; readonly y: number; readonly z: number }, into: Vector3): Vector3 {
    // flat-ok: the drawn offset from the origin, untilted and unwarped on the next line
    this.scratch.set(drawn.x - this.origin.x, drawn.y - this.origin.y, drawn.z - this.origin.z).applyQuaternion(this.untilt);
    return unwarpFromSphere(this.scratch, into).add(this.origin);
  }
}

/**
 * **The ground at the foot of both staircases, against the base the station
 * draws there** — at each foot (where she starts the climb up the entry
 * stairs, and comes off the exit stairs), and just in front of each first
 * tread — each `ground − drawn base`, as
 * {@link STATION_FOOT_BELOW}/{@link STATION_FOOT_ABOVE} bound it. Asked of the
 * drawing ({@link StationFrame}), not of `base` over the foot's own (x, z):
 * the station leans with the planet and the ground falls away with it, so the
 * flat question is wrong by the planet's slope across the 5 m from the stop to
 * the stairs (0.86 m on seed 5 restart 6, which put the first tread 0.64 m
 * over a foot the flat question called fine).
 *
 * Then her first step onto each staircase ({@link firstStepOnto}), asked of
 * the ramp as the station will draw it ({@link drawnRampBelow}), within her
 * step (`BUILDING_STEP_UP`): the bound above models the first tread flat over
 * the toe, and a station leaning with the planet reads more than that — seed 5
 * restart 0 (combined pass 7) passed the bound with the ground 0.17 m under
 * the base and measured 0.67 m.
 *
 * One owner, asked by the start-pose search (`procgen/world/coaster/route.ts`)
 * and the station's planner (`procgen/world/coaster/station.ts`).
 */
export function stairFootRefusal(
  pose: CruiserStationPose,
  base: number,
  groundAt: (x: number, z: number) => number,
): string | null {
  const frame = new StationFrame(pose.x, base, pose.z);
  const flat = { x: 0, z: 0 };
  const drawn = new Vector3();
  for (const [what, x, z] of [
    ['the foot of the entry stairs', STATION_FOOT.x, STATION_FOOT.z],
    ['the first step of the entry stairs', STATION_FOOT.x, FLIGHTS_Z0 - FIRST_STEP_FROM],
    ['the foot of the exit stairs', STATION_EXIT_FOOT.x, STATION_EXIT_FOOT.z],
    ['the first step of the exit stairs', STATION_EXIT_FOOT.x, FLIGHTS_Z0 - FIRST_STEP_FROM],
  ] as const) {
    stationToWorld(pose, x, z, flat);
    frame.drawn({ x: flat.x, y: base, z: flat.z }, drawn);
    const ground = groundAt(drawn.x, drawn.z) - drawn.y;
    if (ground < -STATION_FOOT_BELOW || ground > STATION_FOOT_ABOVE) {
      return `the ground at ${what} is ${ground.toFixed(2)} m from the station's base there`;
    }
  }
  for (const side of STATION_SIDES) {
    const first = firstStepOnto(pose, frame, base, side, groundAt, drawnRampBelow(pose, frame, base, side));
    if (first.step === null) return `nothing to stand on at the ${side} stairs' first treads`;
    if (first.step > BUILDING_STEP_UP) {
      return `her first step onto the ${side} stairs would be ${first.step.toFixed(2)} m, over her ${BUILDING_STEP_UP} m step`;
    }
  }
  return null;
}

/** Where, in front of the first tread's edge, she steps up from: a stride's toe. */
export const FIRST_STEP_FROM = 0.1;

/** How far over where a tread is drawn (world y) its top is looked for… */
const TREAD_LOOK_ABOVE = 0.5;
/** …and how far down the local up from there. */
const TREAD_LOOK_REACH = 1;
/** How far a tread's top must stand over the ground at her toe to be one she steps onto: lower, a bank has buried it. */
const TREAD_CLEAR_OF_GROUND = 0.02;
/** How many treads up the first she steps onto is looked for. */
const TREADS_LOOKED_AT = 4;

/** Her first step onto a staircase ({@link firstStepOnto}). */
export interface FirstStep {
  /** Where she steps up from, as drawn: a stride's toe ({@link FIRST_STEP_FROM}) in front of the first tread. */
  readonly toe: Vector3;
  /** Where the tread she steps onto is drawn — the first whose top stands clear of the ground — or null when none does. */
  readonly tread: Vector3 | null;
  /** That tread's top less the ground at her toe, or null. */
  readonly step: number | null;
}

/**
 * **Her first step onto a staircase**: from the ground at her toe, in front
 * of the lower flight's first tread down its middle, up onto the first tread
 * whose top stands clear of that ground (the lowest may be buried in a bank) —
 * each found where the station **draws** it ({@link StationFrame}): it leans
 * with the planet, so a tread's flat (x, z) is over the next one up on a
 * station far enough out (seed 5 restart 6: 0.64 m read there, 0.35 m the
 * real step). A tread's top is `surfaceBelow`'s, looked for down the local up
 * from over where it is drawn.
 *
 * One owner of the question: `skyCruiserBoardsFromItsStation` asks it of the
 * built park (`surfaceBelow` the physics world's `groundBelow`), and
 * {@link stairFootRefusal} of the ramp before it is built ({@link drawnRampBelow}).
 */
export function firstStepOnto(
  pose: CruiserStationPose,
  frame: StationFrame,
  base: number,
  side: StationSide,
  groundAt: (x: number, z: number) => number,
  surfaceBelow: (x: number, y: number, z: number, reach: number) => number | null,
): FirstStep {
  const flat = { x: 0, z: 0 };
  const drawnAt = (x: number, y: number, z: number): Vector3 => {
    stationToWorld(pose, x, z, flat);
    return frame.drawn({ x: flat.x, y, z: flat.z }, new Vector3());
  };
  const footX = STATION_WAY_UP[1]!.x * SIDE_SIGN[side];
  const toe = drawnAt(footX, base, FLIGHTS_Z0 - FIRST_STEP_FROM);
  const ground = groundAt(toe.x, toe.z);
  for (let n = 1; n <= TREADS_LOOKED_AT; n += 1) {
    const tread = drawnAt(footX, base + STATION_RISER * n, FLIGHTS_Z0 + STATION_STAIR_TREAD * (n - 0.5));
    const top = surfaceBelow(tread.x, tread.y + TREAD_LOOK_ABOVE, tread.z, TREAD_LOOK_REACH);
    if (top !== null && top > ground + TREAD_CLEAR_OF_GROUND) return { toe, tread, step: top - ground };
  }
  return { toe, tread: null, step: null };
}

/**
 * **The lower flight's ramp under a point, before it is built**: down the
 * local up from `(x, y, z)`, at most `reach`, onto the ramp's top face as the
 * station will draw it — {@link lowerRampAt}'s slope, through three of its
 * points across the treads {@link firstStepOnto} looks at, bent onto the
 * planet with the station. What `groundBelow` finds on the built ramp
 * (`stationBuild.ts`'s `stairRamps`, the convex hull of the same slope's
 * drawn points), or null where the ray does not reach it.
 */
export function drawnRampBelow(
  pose: CruiserStationPose,
  frame: StationFrame,
  base: number,
  side: StationSide,
): (x: number, y: number, z: number, reach: number) => number | null {
  const flat = { x: 0, z: 0 };
  const onRamp = (x: number, z: number): Vector3 => {
    stationToWorld(pose, x * SIDE_SIGN[side], z, flat);
    return frame.drawn({ x: flat.x, y: base + lowerRampAt(z), z: flat.z }, new Vector3());
  };
  const near = FLIGHTS_Z0;
  const far = FLIGHTS_Z0 + STATION_STAIR_TREAD * TREADS_LOOKED_AT;
  const a = onRamp(STATION_PLATFORM_OUTER_X, near);
  const b = onRamp(STATION_PLATFORM_OUTER_X, far);
  const c = onRamp(LOWER_FLIGHT_X1, (near + far) / 2);
  const normal = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a));
  const down = new Vector3();
  const toA = new Vector3();
  return (x, y, z, reach) => {
    upFor(x, y, z, down).negate();
    const facing = normal.dot(down);
    if (Math.abs(facing) < 1e-9) return null;
    const t = normal.dot(toA.set(a.x - x, a.y - y, a.z - z)) / facing;
    return t >= 0 && t <= reach ? y + down.y * t : null;
  };
}
