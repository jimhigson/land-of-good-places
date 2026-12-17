import { Quaternion, Vector3, type Group } from 'three';
import { GROUND_SPHERE_RADIUS } from '../../core/constants';
import { warpToSphere } from '../geo/warp';
import { createRailRaceStation } from '../../art/models/railRaceStation';
import { STALL_PLACEMENTS } from '../../minigames/stallPlacement';
import type { Physics } from '../../physics/Physics';
import { PARK_BOUNDARY } from '../boundary';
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
 * wall, platform end on the edge line. It is mirrored when the booth stands on
 * the tower's `-X` side, so the first step is always on the booth's side.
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

/** The edge's inward normal at (x, z): the gradient of the distance to it. */
function inwardAt(x: number, z: number): [number, number] {
  const h = 0.25;
  const gx = PARK_BOUNDARY.distanceToEdge(x + h, z) - PARK_BOUNDARY.distanceToEdge(x - h, z);
  const gz = PARK_BOUNDARY.distanceToEdge(x, z + h) - PARK_BOUNDARY.distanceToEdge(x, z - h);
  const length = Math.hypot(gx, gz) || 1;
  return [gx / length, gz / length];
}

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
const _yAxis = new Vector3(0, 1, 0);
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
  const [bx, bz] = STALL_PLACEMENTS.railRacer.position;
  const mirror = (bx - x) * sideX + (bz - z) * sideZ < 0;
  const sign = mirror ? -1 : 1;
  return { x, z, yaw, mirror, firstFlightSide: [sideX * sign, sideZ * sign], inward: [nx, nz] };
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
