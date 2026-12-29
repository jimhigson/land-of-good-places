import type { Shot, View } from '../shots';
import { AT, VISITS } from './script';

/** The same picture each time, as in a comic, so what is different is the joke. */
const both: View = { at: [0.16, 1.3, 0.2], wide: 5.6, tall: 3.6, round: 0, up: 0.2 };
const tall: View = { at: [0.15, 1.75, 0.2], wide: 3.85, tall: 3.4, round: 0, up: 0.13 };
const his: View = { at: [1.12, 0.95, 0.2], wide: 2.5, tall: 2.4, round: 0.1, up: 0.14 };
const wider = (view: View, by: number): View => ({ ...view, wide: view.wide + by });

const visit = (k: 0 | 1 | 2): readonly Shot[] => [
  { from: VISITS[k].from, start: both, tallStart: tall },
  { from: VISITS[k].here - 0.1, start: his, end: wider(his, -0.2) },
  { from: VISITS[k].away - 0.05, start: both, tallStart: tall },
];

export const CAKE_SHOTS: readonly Shot[] = [
  { from: 0, start: wider(both, 0.8), end: both, tallStart: wider(tall, 0.35), tallEnd: tall },
  ...visit(0),
  ...visit(1),
  ...visit(2),
  { from: AT.gone, start: { at: [-0.75, 1.05, 0.3], wide: 2.7, tall: 2.6, round: 0, up: 0.3 }, end: { at: [-0.75, 1, 0.3], wide: 2.4, tall: 2.4, round: 0, up: 0.32 } },
  { from: AT.burp - 0.1, start: both, tallStart: tall },
  { from: AT.me, start: { at: [1.35, 0.95, 0.2], wide: 2.4, tall: 2.2, round: 0.1, up: 0.12 } },
  { from: AT.saved, start: both, end: wider(both, -0.5), tallStart: tall, tallEnd: wider(tall, -0.15) },
];
