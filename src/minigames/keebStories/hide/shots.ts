import type { Shot, View } from '../shots';
import { AT, FINDS } from './script';

/** Where he falls asleep, and from which side that is seen. */
export const NAP = [0.5, -0.32] as const;
export const NAP_ROUND = -1.1;
/** To the right on the screen from there, as (x, z). */
export const NAP_RIGHT = [Math.cos(NAP_ROUND), Math.sin(NAP_ROUND)] as const;

const both: View = { at: [0.1, 1.3, 0.2], wide: 5.2, tall: 3.6, round: 0, up: 0.2 };
const tall: View = { at: [0.1, 1.75, 0.2], wide: 3.45, tall: 3.3, round: 0, up: 0.13 };
const at = (view: View, x: number, wide = 0): View => ({ ...view, at: [x, view.at[1], view.at[2]], wide: view.wide + wide });
const nap = (right: number, high: number, wide: number, up: number, tall = 2.6): View => ({ at: [NAP[0] + NAP_RIGHT[0] * right, high, NAP[1] + NAP_RIGHT[1] * right], wide, tall, round: NAP_ROUND, up });

const pie = (x: number, wide: number, tall: number, up: number, high = 1.05): View => ({ at: [x, high, 0.3], wide, tall, round: 0, up });

/** First only where he hides, and then as she comes. */
const find = (from: number): readonly Shot[] => [
  { from, start: at(both, 0.5), end: at(both, 0.2), tallStart: at(tall, 0.75, -0.3), tallEnd: at(tall, 0.1) },
  { from: from + FINDS + 0.8, start: at(both, 0.1), end: at(both, 0.1, -0.2), tallStart: at(tall, 0.1), tallEnd: at(tall, 0.1, -0.1) },
];

export const HIDE_SHOTS: readonly Shot[] = [
  { from: 0, start: at(both, 0, 0.6), end: both, tallStart: at(tall, 0.05, 0.3), tallEnd: tall },
  ...find(AT.book),
  ...find(AT.cushion),
  // From its side it is only a big pie; and then, from over it, there is a face in it.
  { from: AT.pie, start: pie(0.75, 3.2, 2.7, 0.08, 0.95), end: pie(0.1, 4.6, 3.1, 0.8), tallStart: pie(0.85, 2.9, 4, 0.08, 1.05), tallEnd: pie(0.2, 4, 4, 0.8) },
  { from: AT.pie + FINDS + 0.6, start: pie(0.1, 4.6, 3.4, 0.5), end: pie(0.1, 4.4, 3.4, 0.4), tallStart: pie(0.2, 4, 4, 0.52), tallEnd: pie(0.22, 3.9, 4, 0.42) },
  { from: AT.lost, start: { ...both, at: [-0.15, 1.3, 0.2], up: 0.1 }, end: { ...both, at: [0, 1.25, 0.2], wide: 4.9, up: 0.1 }, tallStart: { ...tall, at: [-0.1, 1.75, 0.2], up: 0.1 }, tallEnd: { ...tall, at: [0, 1.75, 0.2], wide: 3.5, up: 0.1 } },
  { from: AT.asleep, start: nap(-0.15, 0.85, 2.7, 0.42), end: nap(-0.05, 0.85, 2.5, 0.4) },
  { from: AT.blanket, start: nap(0.47, 1.35, 3.3, 0.4, 3.3), end: nap(0.56, 1.2, 3.05, 0.4, 2.9) },
];
