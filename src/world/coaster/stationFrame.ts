import { Quaternion, Vector3 } from 'three';
import { tiltToSphere } from '../terrain';
import { unwarpFromSphere, warpToSphere } from '../geo/warp';
import {
  FLIGHTS_Z0,
  STATION_EXIT_FOOT,
  STATION_FOOT,
  STATION_FOOT_ABOVE,
  STATION_FOOT_BELOW,
  stationToWorld,
  type CruiserStationPose,
} from './cruiserStation';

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
  return null;
}

/** Where, in front of the first tread's edge, she steps up from: a stride's toe. */
export const FIRST_STEP_FROM = 0.1;
