import type { Shot, View } from '../shots';
import { AT } from './script';

const both: View = { at: [0.05, 1.15, 0.2], wide: 5.6, tall: 3.9, round: 0, up: 0.42 };
const tall: View = { at: [-0.02, 1.6, 0.2], wide: 4, tall: 3.9, round: 0.2, up: 0.44 };

export const TIDY_SHOTS: readonly Shot[] = [
  { from: 0, start: { ...both, wide: 6.2 }, end: both, tallStart: { ...tall, wide: 4.3 }, tallEnd: tall },
  { from: AT.pick, start: { at: [-0.6, 1.1, 0.2], wide: 3.4, tall: 2.9, round: 0, up: 0.3 }, end: { at: [-0.65, 1.05, -0.2], wide: 3.3, tall: 2.7, round: -0.1, up: 0.3 }, tallStart: { at: [-0.85, 1.2, 0.2], wide: 2.5, tall: 2.9, round: 0, up: 0.3 }, tallEnd: { at: [-0.75, 1.15, -0.2], wide: 2.75, tall: 2.7, round: -0.1, up: 0.3 } },
  { from: AT.faster - 0.1, start: { at: [1.25, 0.95, 0.2], wide: 2.8, tall: 2.3, round: 0.12, up: 0.14 }, end: { at: [1.25, 0.95, 0.2], wide: 2.6, tall: 2.1, round: 0.1, up: 0.14 } },
  { from: AT.breathe, start: both, end: { ...both, wide: 5.2 }, tallStart: tall, tallEnd: { ...tall, wide: 3.9 } },
  { from: AT.breathe + 2.6, start: { at: [0.75, 1.15, 0.1], wide: 3.9, tall: 3.2, round: 0.3, up: 0.16 }, end: { at: [0.85, 1.35, 0.1], wide: 4.1, tall: 3.5, round: 0.35, up: 0.12 } },
  { from: AT.tidy, start: { ...both, at: [0.1, 1.3, 0], up: 0.3 }, end: { ...both, at: [0.1, 1.3, 0], wide: 5.3, up: 0.28 }, tallStart: { ...tall, at: [0.2, 1.7, 0], wide: 4.5 }, tallEnd: { ...tall, at: [0.2, 1.7, 0], wide: 4.3 } },
  { from: AT.tickle, start: { at: [1.35, 1.7, 0.2], wide: 3, tall: 3.2, round: 0.15, up: 0.06 }, end: { at: [1.35, 1.6, 0.2], wide: 2.6, tall: 2.7, round: 0.1, up: 0.06 } },
  { from: AT.choo, start: { ...both, at: [0.1, 1.5, 0], wide: 6.6, tall: 4.6 }, end: { ...both, at: [0.1, 1.5, 0], wide: 6.2, tall: 4.4 }, tallStart: { ...tall, wide: 4.5 }, tallEnd: tall },
  { from: AT.sock, start: { at: [-1.2, 1.85, 0.3], wide: 2.3, tall: 3.1, round: -0.1, up: 0.08 }, end: { at: [-1.2, 1.85, 0.3], wide: 2.1, tall: 2.9, round: -0.05, up: 0.08 } },
  { from: AT.oops, start: { ...both, at: [0.05, 1.5, 0], wide: 6.2, tall: 4.4 }, end: { ...both, at: [0.05, 1.45, 0], wide: 5.6, tall: 4.2 }, tallStart: { ...tall, wide: 4.3 }, tallEnd: tall },
];
