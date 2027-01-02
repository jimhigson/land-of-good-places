import { platformsOf, type PlannedStation } from './train/plan';
import type { ParkLayout } from './parkLayout';
import type { GroundBed, GroundPad } from './hills';
import type { TrainRoute } from './train/route';
import { GROUND_SPHERE_RADIUS } from './parkSize';
import { curvePoints, routeCurve, type RouteDefinition } from './paths';
import { CRUISER_STATION_PLOT_ID } from './coaster/stationPlot';
import { ENTRANCE_GATE_X, ENTRANCE_GATE_Z } from './entrance/layout';

/**
 * **What the ground is levelled and graded for**, read off a park's decisions:
 * the one list of pads and beds `hills.ts` shapes the hills round.
 */

/** Ground past a thing's footprint that is level too, metres: room to walk round it before the bank starts, and one cell of the ground's lattice at least, or a triangle half under it would tilt. */
const APRON = 2;
/** …and round the Sky Cruiser's station, whose two staircases she walks round it to. */
const STAIRS_WALK = 2;
/** Level round a doormat, metres. */
const DOORMAT_LEVEL = 1.8;
/** The fountain square is level right out past the paved ring round it: how far past the fountain's own rim. */
const SQUARE_PAST_FOUNTAIN = 7.8;
/** The gate, the kerb the cat bus stops at and the walk between them, metres round a point just outside the arch. */
const GATE_LEVEL_RADIUS = 13;
const GATE_LEVEL_OUTSIDE = 4;

/** Every placed plot's own pad, its doormat with it, and the gate's. */
export function padsOfLayout(layout: ParkLayout): GroundPad[] {
  const pads: GroundPad[] = [];
  for (const { id, x, z, footprint, boundingRadius, entranceX, entranceZ } of layout.entries.values()) {
    // A footprint is in plan metres, and out towards the wall the ground leans
    // away under it: there is more of it than there is of its plan.
    const furthest = (Math.sqrt(x * x + z * z) + boundingRadius) / GROUND_SPHERE_RADIUS;
    const lean = 1 / Math.sqrt(1 - furthest * furthest);
    const more = id === 'fountain' ? SQUARE_PAST_FOUNTAIN : id === CRUISER_STATION_PLOT_ID ? APRON + STAIRS_WALK : APRON;
    pads.push({
      id,
      turn: 0,
      x,
      z,
      shape:
        footprint.kind === 'circle'
          ? { kind: 'circle', radius: footprint.radius * lean + more }
          : { kind: 'rect', halfX: footprint.halfX * lean + more, halfZ: footprint.halfZ * lean + more },
      with: [{ x: entranceX, z: entranceZ, radius: DOORMAT_LEVEL }],
    });
  }
  pads.push({
    id: 'gate',
    turn: 0,
    x: ENTRANCE_GATE_X,
    z: ENTRANCE_GATE_Z + GATE_LEVEL_OUTSIDE,
    shape: { kind: 'circle', radius: GATE_LEVEL_RADIUS },
  });
  return pads;
}

/** A platform's pad: where she stands on it, and where its path arrives. */
export function padsOfStations(stations: readonly PlannedStation[]): GroundPad[] {
  return stations.map((station) => {
    const [near, far] = platformsOf(station);
    return {
      id: near.id,
      turn: 1,
      x: near.standX,
      z: near.standZ,
      // Level under both platforms: the far one is 4.3 m over the track from here.
      shape: { kind: 'circle', radius: 6.5 },
      with: [near, far].map(({ approachX, approachZ }) => ({ x: approachX, z: approachZ, radius: DOORMAT_LEVEL })),
    };
  });
}

/** Metres between a bed's points. */
const BED_STEP = 2;

/** The railway's bed: what its trains climb without anybody seeing them struggle. */
export function railwayBed(route: TrainRoute): GroundBed {
  const n = Math.max(8, Math.round(route.length / BED_STEP));
  const points = Array.from({ length: n }, (_, i) => ({ ...route.flatPointAt((i / n) * route.length, { x: 0, z: 0 }) }));
  return { id: 'railway', points, closed: true, halfWidth: 2.2, bank: 4, grade: 0.06, firm: true, turn: 1 };
}

/**
 * The least a path's bed is level each side of its middle, metres: a slanting path's must take in the ground's lattice
 * corners either side of its line (`LATTICE_PITCH` over root two apart), or none of the corners under it is beside
 * another and nothing levels it. A 2 m path climbed 24% where a 2.6 m one climbed 8%.
 */
const BED_HALF_LEAST = 1.7;

/** A path's bed, along the line it is drawn on. */
export function pathBed(route: RouteDefinition): GroundBed {
  const curve = routeCurve(route);
  const points = curvePoints(curve, Math.max(2, Math.ceil(curve.getLength() / BED_STEP))).map(({ x, z }) => ({ x, z }));
  // A closed curve's last point is its first again.
  if (route.closed) points.pop();
  return { id: route.name, points, closed: route.closed, halfWidth: Math.max(BED_HALF_LEAST, route.width / 2 + 0.4), bank: 4, grade: 0.085, turn: 2 };
}
