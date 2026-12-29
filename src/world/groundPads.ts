import type { ParkLayout } from './parkLayout';
import type { GroundBed, GroundPad } from './hills';
import type { ParkFile } from './prebuilt/parkFile';
import type { TrainRoute } from './train/route';
import { curvePoints, routeCurve, type RouteDefinition } from './paths';
import { ENTRANCE_GATE_X, ENTRANCE_GATE_Z } from './entrance/layout';

/**
 * **What the ground is levelled and graded for**, read off a park's decisions:
 * the one list of pads and beds `hills.ts` shapes the hills round.
 */

/** Ground past a thing's footprint that is level too, metres: room to walk round it before the bank starts, and one cell of the ground's lattice at least, or a triangle half under it would tilt. */
const APRON = 2;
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
  for (const { id, x, z, footprint, entranceX, entranceZ } of layout.entries.values()) {
    const more = id === 'fountain' ? SQUARE_PAST_FOUNTAIN : APRON;
    pads.push({
      id,
      x,
      z,
      shape:
        footprint.kind === 'circle'
          ? { kind: 'circle', radius: footprint.radius + more }
          : { kind: 'rect', halfX: footprint.halfX + more, halfZ: footprint.halfZ + more },
      with: [{ x: entranceX, z: entranceZ, radius: DOORMAT_LEVEL }],
    });
  }
  pads.push({
    id: 'gate',
    x: ENTRANCE_GATE_X,
    z: ENTRANCE_GATE_Z + GATE_LEVEL_OUTSIDE,
    shape: { kind: 'circle', radius: GATE_LEVEL_RADIUS },
  });
  return pads;
}

/** A platform's pad: where she stands on it, and where its path arrives. */
export function padsOfStations(
  stations: readonly { readonly index: number; readonly standX: number; readonly standZ: number; readonly approachX: number; readonly approachZ: number }[],
): GroundPad[] {
  return stations.map(({ index, standX, standZ, approachX, approachZ }) => ({
    id: `station-${index}`,
    x: standX,
    z: standZ,
    shape: { kind: 'circle', radius: 6.5 },
    with: [{ x: approachX, z: approachZ, radius: DOORMAT_LEVEL }],
  }));
}

/** The small level places a finished park file's answers name besides: the balloon's deck and the picnic. */
export function padsOfAnswers(file: ParkFile): GroundPad[] {
  const pads: GroundPad[] = [];
  const balloon = file.answers?.['balloonSite'] as unknown as { x: number; z: number; booth: readonly [number, number] } | null | undefined;
  if (balloon) pads.push({ id: 'balloon', x: balloon.x, z: balloon.z, shape: { kind: 'circle', radius: 5 }, with: [{ x: balloon.booth[0], z: balloon.booth[1], radius: 2.2 }] });
  const picnic = file.answers?.['picnicSite'] as unknown as { x: number; z: number } | null | undefined;
  if (picnic) pads.push({ id: 'picnic', x: picnic.x, z: picnic.z, shape: { kind: 'circle', radius: 6 } });
  return pads;
}

/** Metres between a bed's points. */
const BED_STEP = 2;

/** The railway's bed: what its trains climb without anybody seeing them struggle. */
export function railwayBed(route: TrainRoute): GroundBed {
  const n = Math.max(8, Math.round(route.length / BED_STEP));
  const points = Array.from({ length: n }, (_, i) => ({ ...route.flatPointAt((i / n) * route.length, { x: 0, z: 0 }) }));
  return { id: 'railway', points, closed: true, halfWidth: 2.2, bank: 4, grade: 0.06, firm: true };
}

/** A path's bed, along the line it is drawn on. */
export function pathBed(route: RouteDefinition): GroundBed {
  const curve = routeCurve(route);
  const points = curvePoints(curve, Math.max(2, Math.ceil(curve.getLength() / BED_STEP))).map(({ x, z }) => ({ x, z }));
  // A closed curve's last point is its first again.
  if (route.closed) points.pop();
  return { id: route.name, points, closed: route.closed, halfWidth: route.width / 2 + 0.4, bank: 4, grade: 0.085 };
}
