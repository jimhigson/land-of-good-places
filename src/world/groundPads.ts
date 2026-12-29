import type { ParkLayout } from './parkLayout';
import type { GroundBed, GroundPad } from './hills';
import type { ParkFile } from './prebuilt/parkFile';
import type { SolvedRailRoute } from './rail/generate';
import { ENTRANCE_GATE_X, ENTRANCE_GATE_Z } from './entrance/layout';

/**
 * **What the ground is levelled and graded for**, read off a park's decisions:
 * the one list of pads and beds `hills.ts` shapes the hills round.
 */

/** Ground past a thing's footprint that is level too, metres: room to walk round it before the bank starts. */
const APRON = 0.8;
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

/** The small level places a finished park file names besides: the platforms, the balloon's deck and the picnic. */
export function padsOfFile(file: ParkFile): GroundPad[] {
  const pads: GroundPad[] = [];
  for (const { index, standX, standZ, approachX, approachZ } of file.features.train.stations as unknown as readonly {
    index: number;
    standX: number;
    standZ: number;
    approachX: number;
    approachZ: number;
  }[]) {
    pads.push({ id: `station-${index}`, x: standX, z: standZ, shape: { kind: 'circle', radius: 6.5 }, with: [{ x: approachX, z: approachZ, radius: DOORMAT_LEVEL }] });
  }
  const balloon = file.answers?.['balloonSite'] as unknown as { x: number; z: number; booth: readonly [number, number] } | null | undefined;
  if (balloon) pads.push({ id: 'balloon', x: balloon.x, z: balloon.z, shape: { kind: 'circle', radius: 5 }, with: [{ x: balloon.booth[0], z: balloon.booth[1], radius: 2.2 }] });
  const picnic = file.answers?.['picnicSite'] as unknown as { x: number; z: number } | null | undefined;
  if (picnic) pads.push({ id: 'picnic', x: picnic.x, z: picnic.z, shape: { kind: 'circle', radius: 6 } });
  return pads;
}

/** Metres between a bed's points. */
const BED_STEP = 2;

/** The railway's bed: what its trains climb without anybody seeing them struggle. */
export function railwayBed(route: SolvedRailRoute): GroundBed {
  const n = Math.max(8, Math.round(route.length / BED_STEP));
  const points = Array.from({ length: n }, (_, i) => ({ ...route.pointAt((i / n) * route.length, { x: 0, z: 0 }) }));
  return { id: 'railway', points, closed: true, halfWidth: 2.2, bank: 4, grade: 0.06 };
}

/** A path's bed. `points` as the path graph keeps them. */
export function pathBed(id: string, points: readonly (readonly [number, number])[], width: number, closed: boolean): GroundBed {
  const line: { x: number; z: number }[] = [];
  for (let i = 0; i + 1 < points.length; i += 1) {
    const [ax, az] = points[i] as readonly [number, number];
    const [bx, bz] = points[i + 1] as readonly [number, number];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / BED_STEP));
    for (let k = 0; k < n; k += 1) line.push({ x: ax + ((bx - ax) * k) / n, z: az + ((bz - az) * k) / n });
  }
  const last = points[points.length - 1] as readonly [number, number];
  if (!closed) line.push({ x: last[0], z: last[1] });
  return { id, points: line, closed, halfWidth: width / 2 + 0.4, bank: 4, grade: 0.1 };
}
