import type { Shot, View } from '../shots';
import { AT } from './script';

/** Where his house stands, seen from outside: far enough off that neither set is in the other's picture. */
export const OUTSIDE_X = 60;
/** How much bigger it is than in the park: the two of them come out of its door with room for ears and a hat. */
export const HOUSE_SIZE = 1.3;

const both: View = { at: [0, 1.6, 0], wide: 5.4, tall: 4, round: 0, up: 0.18 };
const tall: View = { at: [0.05, 1.85, 0], wide: 3.95, tall: 3.6, round: 0, up: 0.13 };
const his: View = { at: [1.1, 1.45, 0], wide: 2.6, tall: 2.5, round: 0.15, up: 0.1 };
const house: View = { at: [OUTSIDE_X, 3 * HOUSE_SIZE, 0], wide: 11.5 * HOUSE_SIZE, tall: 11 * HOUSE_SIZE, round: 0.3, up: 0.16 };
const more = (view: View, wide: number): View => ({ ...view, wide: view.wide + wide });

export const HICCUPS_SHOTS: readonly Shot[] = [
  { from: 0, start: more(both, 0.6), end: both, tallStart: more(tall, 0.3), tallEnd: tall },
  { from: AT.table, start: both, tallStart: tall },
  { from: AT.hold - 0.1, start: his, end: more(his, -0.3) },
  { from: AT.outside, start: house, end: more(house, -0.6 * HOUSE_SIZE) },
  { from: AT.stop - 0.1, start: both, tallStart: tall },
  { from: AT.hide + 0.9, start: { at: [1.05, 1.5, 0], wide: 3.4, tall: 3, round: 0, up: 0.36 }, end: { at: [0.95, 1.5, 0], wide: 3.3, tall: 3, round: 0, up: 0.36 }, tallStart: { at: [0.9, 1.5, 0], wide: 2.9, tall: 3, round: 0, up: 0.36 } },
  { from: AT.gone - 0.1, start: { at: [0.75, 1.5, -0.2], wide: 3.8, tall: 3.2, round: 0, up: 0.36 }, tallStart: { at: [0.7, 1.5, -0.2], wide: 3.1, tall: 3.2, round: 0, up: 0.38 } },
  { from: AT.quiet, start: house },
  { from: AT.door + 0.3, start: { at: [OUTSIDE_X, 1.7, 7.5], wide: 5.5, tall: 4.6, round: 0.12, up: 0.1 }, end: { at: [OUTSIDE_X, 1.55, 7.5], wide: 5, tall: 4.1, round: 0.12, up: 0.1 }, tallStart: { at: [OUTSIDE_X, 1.9, 5.5], wide: 4.5, tall: 4.6, round: 0.12, up: 0.12 }, tallEnd: { at: [OUTSIDE_X, 1.8, 5.5], wide: 4, tall: 4.2, round: 0.12, up: 0.12 } },
];
