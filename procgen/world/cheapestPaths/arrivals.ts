/**
 * **Everywhere there is to walk to, and the last steps there.** She comes up to
 * a door or a counter head on, and on to a platform by its open end, so each
 * place's last few metres are laid as they always are, and the rest of its path
 * is whatever costs least to where they begin.
 */
import { DOORMAT_LEAD, EXIT_SPUR_WIDTH, WIDEST_SPUR_WIDTH } from '../../../src/core/constants';
import { FERRIS_APPROACH_WIDTH, ferrisApproach } from '../../../src/minigames/ferrisWheel/approach';
import { FERRIS_WHEEL_EXIT } from '../../../src/minigames/ferrisWheel/exit';
import { STALL_PLACEMENTS, STALL_STANDS } from '../../../src/minigames/stallPlacement';
import { ANCHORS, ANCHORS_BY_ID } from '../../../src/world/anchors';
import { SKYRIDE_WAY_OUT } from '../../../src/world/coaster/stationWalks';
import { COASTER_PLANS } from '../../../src/world/coaster/plan';
import { PARK_LAYOUT, entranceFacing, hasOwnDoor } from '../../../src/world/parkLayout';
import { GATE_CORRIDOR_START_Z, PLAZA, type PathEdge, type PathNode } from '../../../src/world/paths';
import { RAIL_RACE_PLAN } from '../../../src/world/railRace/plan';
import { SLIDE_PLAN } from '../../../src/world/slide/plan';
import { BOOTH_PATH_WIDTH, BOOTH_RIDES, boothApproach, hasTicketBooth } from '../../../src/world/ticketBooth/spots';
import { TRAIN_PLAN, platformsOf } from '../../../src/world/train/plan';
import { edgeDistanceAlong } from '../parkLayout';
import { skyrideWayOut } from '../coaster/wayOut';
import { PATH_WIDTH } from './ground';
import type { Lawn } from './lawns';
import { far, pathOf, type Place, type Spot } from './lines';

export const GATE_APPROACH_WIDTH = 3.2;
/** Nothing branches off within this of the gate, metres. */
const GATE_WALK = 6;
/** How far past a doormat the paving runs, and how far short of the wall it stops. */
const PAST = 2;
const PAST_CLEARANCE = 1;

export interface Arrivals {
  readonly nodes: readonly PathNode[];
  /** Where the search begins and ends its walks. */
  readonly places: readonly Place[];
  /** The last steps, laid whatever is chosen. */
  readonly fixed: readonly PathEdge[];
}

/** From a path's middle to the edge of a lawn it leads to, metres: its lamps stand between. */
const OFF_A_LAWN = 4;

export function arrivals(lawns: readonly Lawn[]): Arrivals {
  const nodes: PathNode[] = [];
  const places: Place[] = [];
  const fixed: PathEdge[] = [];
  /** A place reached from the first of these spots, by way of the rest. */
  const reach = (id: string, kind: PathNode['kind'], node: Spot, way: readonly Spot[], width: number, name = `spur-${id}`): void => {
    nodes.push({ id, kind, x: node[0], z: node[1] });
    const on = way[1];
    const d = on ? far(way[0]!, on) : 0;
    places.push({ id, x: way[0]![0], z: way[0]![1], ...(on && d > 1e-6 ? { onTo: [(on[0] - way[0]![0]) / d, (on[1] - way[0]![1]) / d] as const } : {}) });
    if (way.length > 1) fixed.push(pathOf(name, way, width, 'ring', id));
  };

  const gate: Spot = [0, GATE_CORRIDOR_START_Z];
  nodes.push({ id: 'gate', kind: 'gate', x: gate[0], z: gate[1] });
  places.push({ id: 'gate', x: gate[0], z: gate[1] - GATE_WALK, onTo: [0, 1] });
  fixed.push(pathOf('gate-approach', [gate, [gate[0], gate[1] - GATE_WALK]], GATE_APPROACH_WIDTH, 'gate', 'ring'));
  // Nobody stands in the middle of the fountain: on the paving round it, on the gate's side.
  nodes.push({ id: 'plaza', kind: 'plaza', x: PLAZA.x, z: PLAZA.z });
  places.push({ id: 'plaza', x: PLAZA.x, z: PLAZA.z + PLAZA.radius - 1 });

  for (const { id, entrance: [x, z], position: [mx, mz] } of ANCHORS) {
    const plot = PARK_LAYOUT.entries.get(id)!;
    const [outX, outZ] = entranceFacing(plot);
    const way: Spot[] = [[x + outX * DOORMAT_LEAD, z + outZ * DOORMAT_LEAD], [x, z]];
    const off = far([x, z], [mx, mz]);
    if (!hasOwnDoor(id) && off > 1e-6) {
      const edge = edgeDistanceAlong(plot.footprint, (x - mx) / off, (z - mz) / off);
      const past = Math.max(0, Math.min(PAST, off - edge - PAST_CLEARANCE));
      if (past > 1e-6) way.push([x + ((mx - x) / off) * past, z + ((mz - z) / off) * past]);
    }
    reach(id, 'anchor', [x, z], way, id === 'building' ? WIDEST_SPUR_WIDTH : PATH_WIDTH);
  }
  const wheel = ANCHORS_BY_ID.ferrisWheel;
  // On from the wheel's doormat right up to its gate, and its booth at one end of it.
  fixed.push(pathOf('approach-ferrisWheel', [wheel.entrance, ...ferrisApproach(wheel.position, wheel.entrance).route].map(([x, z]): Spot => [x!, z!]), FERRIS_APPROACH_WIDTH, 'ferrisWheel', 'stall.spaceFerrisWheel'));

  for (const { id: stall, x, z } of STALL_STANDS) {
    const id = `stall.${stall}`;
    if (hasTicketBooth(stall)) {
      // Beside its ride, where the ride's own path ends: that path runs on to it.
      const ride = ANCHORS_BY_ID[stall];
      nodes.push({ id, kind: 'stall', x, z });
      fixed.push(pathOf(`approach-${id}`, boothApproach(BOOTH_RIDES[stall], ride.position, ride.entrance, STALL_PLACEMENTS[stall].position), BOOTH_PATH_WIDTH, ride.id, id));
      continue;
    }
    if (stall === 'spaceFerrisWheel') { nodes.push({ id, kind: 'stall', x, z }); continue; }
    const plot = PARK_LAYOUT.entries.get(id);
    const facing = (STALL_PLACEMENTS as Readonly<Record<string, { readonly facing: number }>>)[stall]!.facing;
    const [outX, outZ] = plot ? entranceFacing(plot) : [Math.sin(facing), Math.cos(facing)];
    reach(id, 'stall', [x, z], [[x + outX * DOORMAT_LEAD, z + outZ * DOORMAT_LEAD], [x, z]], PATH_WIDTH);
  }
  for (const { id, standX, standZ, approachX, approachZ, leadX, leadZ } of TRAIN_PLAN.stations.flatMap(platformsOf)) {
    reach(id, 'station', [standX, standZ], [[leadX, leadZ], [approachX, approachZ], [standX, standZ]], PATH_WIDTH);
  }
  // Where a ride puts her down is somewhere to walk away from.
  for (const { name, exitX, exitZ } of [COASTER_PLANS.cruiser, RAIL_RACE_PLAN, SLIDE_PLAN]) reach(`exit-${name}`, 'exit', [exitX, exitZ], [[exitX, exitZ]], EXIT_SPUR_WIDTH);
  // The Skyride is walked to at its way in and away from at its way out.
  const wayOut = skyrideWayOut(COASTER_PLANS.cruiser);
  if (wayOut) {
    places[places.findIndex(({ id }) => id === 'exit-skyCruiser')] = { id: 'exit-skyCruiser', x: COASTER_PLANS.cruiser.exitX, z: COASTER_PLANS.cruiser.exitZ, halfOf: 'skyCruiser' };
    const [x, z] = wayOut;
    nodes.push({ id: SKYRIDE_WAY_OUT, kind: 'exit', x, z });
    places.push({ id: SKYRIDE_WAY_OUT, x, z, halfOf: 'skyCruiser' });
  }
  // The balloon's lawn and the picnic's, as far as their edge, on the fountain's side.
  for (const { id, x, z, radius } of lawns) {
    const [dx, dz] = [PLAZA.x - x, PLAZA.z - z];
    const k = (radius + OFF_A_LAWN) / Math.hypot(dx, dz);
    const at: Spot = [x + dx * k, z + dz * k];
    reach(id, 'lawn', at, [at], PATH_WIDTH);
  }
  // The wheel does on its own approach.
  nodes.push({ id: 'exit-ferrisWheel', kind: 'exit', x: FERRIS_WHEEL_EXIT.x, z: FERRIS_WHEEL_EXIT.z });
  fixed.push({ ...pathOf('spur-exit-ferrisWheel', [[wheel.entrance[0], wheel.entrance[1]], [FERRIS_WHEEL_EXIT.x, FERRIS_WHEEL_EXIT.z]], EXIT_SPUR_WIDTH, 'ferrisWheel', 'exit-ferrisWheel'), paved: false });
  return { nodes, places, fixed };
}
