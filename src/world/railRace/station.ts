import type { Group } from 'three';
import { createRailRaceStation } from '../../art/models/railRaceStation';
import { STALL_PLACEMENTS } from '../../minigames/stallPlacement';
import type { Physics } from '../../physics/Physics';
import { PARK_BOUNDARY } from '../boundary';
import { placedEntry } from '../parkLayout';
import { standOnSphere, terrainHeight } from '../terrain';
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

export function railRaceStationPlacement(): StationPlacement {
  const plot = placedEntry(RAIL_RACE_STATION_PLOT_ID);
  let x = plot.x;
  let z = plot.z;
  // Two steps along the normal: the edge is a gentle spline, so the second
  // lands within millimetres of the reach.
  for (let step = 0; step < 2; step += 1) {
    const [nx, nz] = inwardAt(x, z);
    const off = STATION_EDGE_REACH - PARK_BOUNDARY.distanceToEdge(x, z);
    x += nx * off;
    z += nz * off;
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
