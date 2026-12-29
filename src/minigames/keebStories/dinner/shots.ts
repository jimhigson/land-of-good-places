import type { Shot, View } from '../shots';
import { AT } from './script';

const both: View = { at: [0, 1.35, 0], wide: 6, tall: 3.7, round: 0, up: 0.24 };
export const DINNER_SHOTS: readonly Shot[] = [
  { from: 0, start: { ...both, wide: 7.2, up: 0.34 }, end: { ...both, wide: 6.4 }, upright: 1.15 },
  { from: AT.feast, start: { at: [-0.1, 1.05, 0], wide: 3.3, tall: 2.7, round: 0.35, up: 0.72 }, end: { at: [0.1, 1.05, 0], wide: 3, tall: 2.5, round: -0.3, up: 0.6 } },
  { from: AT.hungry, start: { at: [-2.05, 1.75, 0], wide: 2.1, tall: 2.8, round: -0.75, up: 0.1 }, end: { at: [-2.05, 1.75, 0], wide: 1.9, tall: 2.6, round: -0.7, up: 0.1 } },
  { from: AT.eyeing, start: { at: [1.9, 1.5, 0], wide: 2.3, tall: 2.1, round: 0.7, up: 0.12 }, end: { at: [1.8, 1.5, 0], wide: 2.1, tall: 2, round: 0.62, up: 0.12 } },
  { from: AT.breathe, start: { ...both, at: [0.1, 1.4, 0], wide: 6.6, up: 0.3 }, end: { ...both, at: [0.2, 1.45, 0], wide: 6, up: 0.26 }, upright: 1.15 },
  { from: AT.breathe + 2.4, start: { at: [0.95, 1.5, 0], wide: 4, tall: 3.2, round: 0.3, up: 0.16 }, end: { at: [1.05, 1.6, 0], wide: 3.9, tall: 3.3, round: 0.42, up: 0.1 } },
  { from: AT.full, start: { at: [1.95, 1.65, 0], wide: 3.4, tall: 3.2, round: 0.5, up: 0.06 }, end: { at: [1.95, 1.65, 0], wide: 3.1, tall: 3, round: 0.45, up: 0.06 } },
  { from: AT.plate, start: { at: [-1.7, 1.5, 0], wide: 2.3, tall: 2.7, round: -0.62, up: 0.42 }, end: { at: [-1.6, 1.4, 0], wide: 2, tall: 2.4, round: -0.55, up: 0.46 } },
  { from: AT.oops, start: { at: [1.75, 1.6, 0.1], wide: 3.1, tall: 2.9, round: 0.5, up: 0.12 } },
  { from: AT.share, start: { ...both, wide: 6.9 }, end: { ...both, wide: 6.6 }, upright: 1.15 },
  { from: AT.caught, start: { at: [-1.95, 1.5, 0.1], wide: 1.9, tall: 2.3, round: -0.95, up: 0.16 }, end: { at: [-1.95, 1.55, 0.1], wide: 1.8, tall: 2.1, round: -0.9, up: 0.1 } },
  { from: AT.cheer - 0.6, start: { ...both, wide: 6.6 }, end: { ...both, wide: 6.3 }, upright: 1.15 },
];
