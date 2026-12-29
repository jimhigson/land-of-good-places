import type { Flight, Line } from '../timetable';

/**
 * **Tidy up!** His room is all over toys. She puts one away; he knows a faster
 * way, and breathes in the lot, toy box and all. Then a feather tickles him.
 */

/** When each part starts, seconds. */
export const AT = {
  help: 0.5,
  pick: 3.6,
  carry: 4.4,
  drop: 5.4,
  faster: 6.5,
  breathe: 9.2,
  box: 13.7,
  tidy: 15.4,
  tickle: 18.6,
  nose: 20.4,
  choo: 22.4,
  sock: 24.7,
  oops: 27.2,
  end: 31.5,
} as const;

export const LINES: readonly Line[] = [
  { from: AT.help, to: AT.pick - 0.2, says: 'Help me tidy up!' },
  { from: AT.faster, to: AT.breathe - 0.2, says: 'I know a faster way!' },
  { from: AT.tidy + 0.3, to: AT.tickle - 0.3, says: 'All tidy!' },
  { from: AT.nose, to: AT.choo - 0.1, says: 'Ah... ah...', still: true },
  { from: AT.choo, to: AT.sock - 0.3, says: 'ACHOO!', still: true },
  { from: AT.oops + 0.2, to: AT.end - 0.6, says: "Let's do it together!" },
];

/** The mess: what it is, where it lies, and where the sneeze puts it: [x, y, z], turned [about x, y, z]. */
export interface Toy {
  readonly name: string;
  readonly lies: readonly [x: number, y: number, z: number, yaw: number];
  readonly lands: readonly [x: number, y: number, z: number, rx: number, ry: number, rz: number];
}

/** In the order they go in, the block on the top before the two under it: hers, out of the toy box, last but the box itself. */
export const TOYS: readonly Toy[] = [
  { name: 'duck', lies: [-0.2, 0, 0.75, 0.5], lands: [-2.15, 0, 1.55, 0, 0.6, 0] },
  { name: 'socka', lies: [-0.55, 0, 1.95, 0.4], lands: [0, 0, 0, 0, 0, 0] },
  { name: 'blockc', lies: [0.33, 0.38, 1.66, 0.1], lands: [0.02, 0.38, 1.85, 0, -0.5, 0] },
  { name: 'blocka', lies: [0.15, 0, 1.55, 0.5], lands: [-0.35, 0, 1.75, 0, 0.9, 0] },
  { name: 'hoop', lies: [-2.95, 0, 0.55, 0], lands: [0, 0, 0, 0, 0, 0] },
  { name: 'book', lies: [1.45, 0.02, 1.6, 0.5], lands: [-0.1, 0.74, -1.1, 0, 0.7, 0] },
  { name: 'sockb', lies: [2.3, 0, -0.35, 1.2], lands: [-1.05, 4.84, -1.2, 0, 0.2, 0] },
  { name: 'blockb', lies: [0.62, 0, 1.75, -0.4], lands: [0.3, 0, 1.95, 0, 0.3, 0] },
  { name: 'ball', lies: [2.15, 0, 0.95, 0], lands: [2.35, 0, 1.15, 0, 0.4, 0] },
  { name: 'cushiona', lies: [-1.55, 0, 1.75, 0.3], lands: [1.15, 0, 2.25, 0, 0.2, 0] },
  { name: 'cushionb', lies: [1.2, 0, 2.35, 0.9], lands: [0.14, 3.5, -1.2, 0.1, 0.4, 0.22] },
  { name: 'teddy', lies: [-0.7, 0, 1.3, 0.3], lands: [0, 0, 0, 0, 0, 0] },
  { name: 'toybox', lies: [0.25, 0, -1.05, 0.1], lands: [-0.1, 0.71, -1.1, Math.PI, 0.35, 0] },
];

/** Where hers sits once she has put it away, and over the open top of the box: it goes in, and is breathed out, by way of there. */
export const IN_THE_BOX = [0.25, 0.12, -1.02] as const;
export const OVER_THE_BOX = [0.25, 0.8, -1.02] as const;

/** When each goes in: faster and faster, and the box on its own. */
export function flights(count: number): readonly Flight[] {
  const breath = AT.box - AT.breathe - 0.9;
  return Array.from({ length: count }, (_, k): Flight => {
    if (k === count - 1) return { from: AT.box, to: AT.box + 0.95 };
    const u = k / (count - 1);
    const from = AT.breathe + 0.5 + breath * (1 - (1 - u) * (1 - u));
    return { from, to: from + 1 - 0.35 * u };
  });
}

/** When each flies out again and lands. */
export function sneezed(k: number): Flight {
  const from = AT.choo + 0.12 + k * 0.045;
  return { from, to: from + 0.85 + (k % 3) * 0.16 };
}
