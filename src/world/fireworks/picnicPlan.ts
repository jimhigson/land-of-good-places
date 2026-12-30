import { KID_HIP_HEIGHT } from '../../art/models/kid';

/**
 * **The sizes of the picnic area's furniture and where each piece goes** — the
 * one owner. `scripts/sculpt-picnic-area.mts` hands the sizes to Sculta, the
 * game stands the pieces at these places, seats children by them and searches
 * for lawn wide enough for them (`site.ts`).
 *
 * Local metres, origin at the middle of the area, `+z` towards the fireworks:
 * every table lies across that line, so whoever sits on either of its benches
 * faces them.
 */

/** Half a table's length, metres: two children to a bench, elbow to elbow. */
export const TABLE_HALF_LENGTH = 1.25;
export const TABLE_HALF_DEPTH = 0.42;
export const TABLE_TOP = 0.7;
/** From a table's middle line to the middle of either bench, metres. */
export const BENCH_OFFSET = 1.05;
export const BENCH_HALF_DEPTH = 0.2;
/** The bench's top: a child's own hip, the one height at which her feet reach the ground (`castleFurniture.ts`). */
export const BENCH_TOP = KID_HIP_HEIGHT;
/** How far along a bench each of its two children sits from its middle, metres. */
export const SEAT_ALONG = 0.6;
/** How far a table reaches front and back of its middle line, benches and all. */
export const TABLE_REACH = BENCH_OFFSET + BENCH_HALF_DEPTH;

/** The middle of the sky the fireworks fill, in the picnic area's own frame (`PicnicArea.frame`). */
export const SKY_MIDDLE = { x: 0, y: 35, z: 62 } as const;

export interface Spot {
  readonly x: number;
  readonly z: number;
}

export interface PicnicLayout {
  /** The lawn it needs clear round its middle, metres. */
  readonly radius: number;
  readonly tables: readonly Spot[];
  readonly lanterns: readonly Spot[];
  readonly sign: Spot;
  /** The crate of toy rockets. */
  readonly rockets: Spot;
  readonly rugs: readonly Spot[];
  /** Where children stand to watch, wheelchairs on the first few (level, with a way in). */
  readonly standing: readonly Spot[];
}

/**
 * The layouts, best first: five tables, or three where a park has only a
 * smaller lawn. Between any two pieces a child can pass there is more than
 * her own width twice the clearance the park's paths keep.
 */
export const PICNIC_LAYOUTS: readonly PicnicLayout[] = [
  {
    radius: 7,
    tables: [
      { x: -4.05, z: 0.2 },
      { x: 0, z: 0.2 },
      { x: 4.05, z: 0.2 },
      { x: -2.05, z: -4.05 },
      { x: 2.05, z: -4.05 },
    ],
    lanterns: [
      // Clear of the end seats: a globe hangs at the height of a standing child's head.
      { x: -5.75, z: -2.8 },
      { x: 5.75, z: -2.8 },
      { x: -4.6, z: 4.4 },
      { x: 4.6, z: 4.4 },
    ],
    sign: { x: 0, z: -6.1 },
    rockets: { x: 6.05, z: 2.0 },
    rugs: [
      { x: -1.6, z: 3.1 },
      { x: 1.6, z: 3.1 },
    ],
    standing: [
      { x: -2.02, z: 0.3 },
      { x: 2.02, z: 0.3 },
      { x: 0, z: -3.9 },
      { x: -4.3, z: -3.5 },
      { x: 4.3, z: -3.5 },
      { x: -5.0, z: -1.95 },
      { x: -3.0, z: -1.75 },
      { x: -1.0, z: -1.85 },
      { x: 1.0, z: -1.7 },
      { x: 3.0, z: -1.9 },
      { x: 5.0, z: -1.75 },
      { x: -6.0, z: 0.3 },
      { x: 6.0, z: 0.1 },
      { x: -4.4, z: 2.6 },
      { x: -2.2, z: 2.7 },
      { x: -1.0, z: 3.3 },
      { x: 1.0, z: 3.4 },
      { x: 2.2, z: 2.8 },
      { x: 3.7, z: 2.6 },
      { x: -1.7, z: -6.15 },
      { x: 1.7, z: -6.15 },
    ],
  },
  {
    radius: 5.5,
    tables: [
      { x: -2.15, z: 0.85 },
      { x: 2.15, z: 0.85 },
      { x: 0, z: -3.3 },
    ],
    lanterns: [
      { x: -4.1, z: -2.4 },
      { x: 4.1, z: -2.4 },
    ],
    sign: { x: 2.2, z: -4.55 },
    rockets: { x: 4.6, z: 1.9 },
    rugs: [{ x: 0, z: 3.0 }],
    standing: [
      { x: 0, z: 0.4 },
      { x: -2.2, z: -3.0 },
      { x: 2.4, z: -3.0 },
      { x: -4.3, z: 0.2 },
      { x: 4.3, z: 0.2 },
      { x: -2.6, z: 2.6 },
      { x: -0.7, z: 3.1 },
      { x: 0.7, z: 2.9 },
      { x: 2.2, z: 2.7 },
      { x: -3.4, z: -1.35 },
      { x: 3.2, z: -1.35 },
      { x: -1.3, z: -5.1 },
    ],
  },
];

export interface Seat extends Spot {
  /** Which table, and whether its front bench (nearest the fireworks). */
  readonly table: number;
  readonly front: boolean;
}

/** Every seat of a layout: two to a bench, both benches, each facing the fireworks. */
export function seatsOf(layout: PicnicLayout): readonly Seat[] {
  return layout.tables.flatMap((table, index) =>
    [true, false].flatMap((front) =>
      [-SEAT_ALONG, SEAT_ALONG].map((along) => ({
        x: table.x + along,
        z: table.z + (front ? BENCH_OFFSET : -BENCH_OFFSET),
        table: index,
        front,
      })),
    ),
  );
}
