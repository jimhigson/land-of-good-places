import { Quaternion, Vector3, type Group } from 'three';
import { CAMERA_FACING_YAW, GROUND_SPHERE_RADIUS } from '../../core/constants';
import { warpToSphere } from '../geo/warp';
import { RAIL_RACE_STATION_FOOT, RAIL_RACE_STATION_PLATFORM, createRailRaceStation } from '../../art/models/railRaceStation';
import type { Physics } from '../../physics/Physics';
import { PARK_BOUNDARY, edgeInwardAt } from '../boundary';
import { placedEntry } from '../parkLayout';
import { standOnSphere, terrainHeight, tiltToSphere } from '../terrain';
import { STATION_EDGE_REACH } from './stationDimensions';
import { RAIL_RACE_STATION_PLOT_ID } from './stationPlot';

/**
 * **Where the Rail Race station stands, and which way round** — the one owner,
 * asked by the builder below and by the invariants.
 *
 * The tower's middle goes {@link STATION_EDGE_REACH} in from the park's edge,
 * on the edge's own inward normal through the plot the layout solved
 * (`railRace/stationPlot.ts` sizes the plot so this is always inside it), and
 * the station faces along that normal: stairs open to the park, bridge to the
 * wall, platform end on the edge line. It is mirrored so the first flight
 * climbs on the side the camera looks from: the camera never turns, and three
 * of the five flights are on the first flight's side, so that is the side she
 * is seen climbing.
 */
export interface StationPlacement {
  /** The tower's middle, on the ground. */
  readonly x: number;
  readonly z: number;
  /** Turn about the up so the station's `+Z` points into the park. */
  readonly yaw: number;
  /** First flight on the station's `-X` rather than `+X`. */
  readonly mirror: boolean;
  /** The station's `+X` (after any mirror, the side the first flight is on) and `+Z`, in plan. */
  readonly firstFlightSide: readonly [number, number];
  readonly inward: readonly [number, number];
}

/** The edge's inward normal at (x, z) — `boundary.ts` owns the question. */
const inwardAt = (x: number, z: number): [number, number] => edgeInwardAt(PARK_BOUNDARY, x, z);

const _turn = new Quaternion();
const _end = new Vector3();

/**
 * **How far inside the edge the platform's far end comes down**, for a tower
 * at (x, z) facing `yaw`: the end of the platform as the game draws it —
 * {@link STATION_EDGE_REACH} along the planet from the tower, the station
 * tilted to the tower's up — taken down its own up to the ground. That is the
 * point the park's edge decides about: the leash there stands on the edge
 * line along the local up, so a point is in the park when its foot is.
 *
 * Not simply `distanceToEdge(x, z) - STATION_EDGE_REACH`: the drawing's metres
 * run along the planet, and the park's (x, z) are the ground's own plan, so
 * 8.2 m of station covers less plan the further from the park's middle it
 * stands — half a metre less at 75 m out.
 */
function platformEndInside(x: number, z: number, yaw: number): number {
  const y = terrainHeight(x, z);
  warpToSphere({ x: 0, y: 0, z: -STATION_EDGE_REACH }, _end)
    .applyAxisAngle(_yAxis, yaw)
    .applyQuaternion(tiltToSphere(x, y, z, _turn))
    .add(_at.set(x, y, z));
  // Down its own up (towards the planet's middle) to the lawn: two rounds of
  // "scale to the ground's height there" settle it to well under a millimetre.
  let footX = _end.x;
  let footZ = _end.z;
  for (let round = 0; round < 2; round += 1) {
    const scale = (GROUND_SPHERE_RADIUS + terrainHeight(footX, footZ)) / (GROUND_SPHERE_RADIUS + _end.y);
    footX = _end.x * scale;
    footZ = _end.z * scale;
  }
  return PARK_BOUNDARY.distanceToEdge(footX, footZ);
}
const _yAxis = new Vector3(0, 1, 0); // flat-ok: the station's own local up, turned about before tiltToSphere stands it on the planet
const _at = new Vector3();

export function railRaceStationPlacement(): StationPlacement {
  const plot = placedEntry(RAIL_RACE_STATION_PLOT_ID);
  let x = plot.x;
  let z = plot.z;
  // Onto the normal at the plan's reach first (the edge is a gentle spline:
  // two steps land within millimetres), then out or in along it until the
  // platform's far end comes down on the edge line itself.
  for (let step = 0; step < 2; step += 1) {
    const [nx, nz] = inwardAt(x, z);
    const off = STATION_EDGE_REACH - PARK_BOUNDARY.distanceToEdge(x, z);
    x += nx * off;
    z += nz * off;
  }
  for (let step = 0; step < 4; step += 1) {
    const [nx, nz] = inwardAt(x, z);
    const short = platformEndInside(x, z, Math.atan2(nx, nz));
    x -= nx * short;
    z -= nz * short;
  }
  const [nx, nz] = inwardAt(x, z);
  const yaw = Math.atan2(nx, nz);
  // A turn of `yaw` about +Y takes local +X to (cos yaw, -sin yaw) in plan.
  const sideX = Math.cos(yaw);
  const sideZ = -Math.sin(yaw);
  // The camera stands off along CAMERA_FACING_YAW (`IsoCamera`), the way a
  // counter turns to face it.
  const mirror = sideX * Math.sin(CAMERA_FACING_YAW) + sideZ * Math.cos(CAMERA_FACING_YAW) < 0;
  const sign = mirror ? -1 : 1;
  return { x, z, yaw, mirror, firstFlightSide: [sideX * sign, sideZ * sign], inward: [nx, nz] };
}

/**
 * A point given in the station's own unmirrored frame (as the art module
 * measures it), placed exactly as the builder below places the drawing:
 * mirrored, bent onto the planet, turned to the station's yaw, tilted to the
 * tower's up and stood at the tower's middle.
 */
function placed(placement: StationPlacement, local: { readonly x: number; readonly y: number; readonly z: number }, out: Vector3): Vector3 {
  const y = terrainHeight(placement.x, placement.z);
  return warpToSphere({ x: placement.mirror ? -local.x : local.x, y: local.y, z: local.z }, out)
    .applyAxisAngle(_yAxis, placement.yaw)
    .applyQuaternion(tiltToSphere(placement.x, y, placement.z, _turn))
    .add(_at.set(placement.x, y, placement.z));
}

/** How far in front of the station's front the path ends: a stride clear of the front landings' posts. */
const ARRIVAL_AHEAD = 1.5;

/**
 * **Where the path arrives at the station** — on the lawn {@link ARRIVAL_AHEAD}
 * in front of the station, straight out from the first flight. The Rail Race
 * has no booth (Jim, 17 Dec 2026: *"just walking up the steps and onto the
 * platform should provide a 'ride it' option"*), so this is the ride's one
 * node in the walk network: where she walks to, to climb up, and where she
 * comes back to the ground after a race (`procgen/world/railRace/plan.ts`'s
 * exit).
 */
export function railRaceStationArrival(placement: StationPlacement = railRaceStationPlacement()): { x: number; z: number } {
  const at = placed(placement, { x: RAIL_RACE_STATION_FOOT.x, y: 0, z: RAIL_RACE_STATION_FOOT.z + ARRIVAL_AHEAD }, new Vector3());
  return { x: at.x, z: at.z };
}

/**
 * **Where she stands on the platform over the wall**, on its deck, and the way
 * back to the stairs she faces there (`Player.facing`'s convention: `0` looks
 * along `+Z`). The ride prompt is here, and a race sets her back down here.
 */
export function railRaceStationPlatform(placement: StationPlacement = railRaceStationPlacement()): {
  x: number;
  y: number;
  z: number;
  facing: number;
} {
  const at = placed(placement, RAIL_RACE_STATION_PLATFORM, new Vector3());
  return { x: at.x, y: at.y, z: at.z, facing: placement.yaw };
}

/**
 * Builds the station where {@link railRaceStationPlacement} says, stood on the
 * planet, and makes everything drawn solid: her own drawing's triangles, so
 * every tread, landing, rail and post is solid exactly where it is drawn. She
 * can climb it; the park's edge (`Garden.ts`'s leash, its inner face on the
 * edge line the platform ends on) still holds her in, however high she is.
 */
export function buildRailRaceStation(physics: Physics): Group {
  const placement = railRaceStationPlacement();
  const group = createRailRaceStation(placement.mirror);
  group.position.set(placement.x, terrainHeight(placement.x, placement.z), placement.z);
  group.rotation.y = placement.yaw;
  standOnSphere(group);
  physics.solid(group, 'mesh', 'rail race station');
  return group;
}
