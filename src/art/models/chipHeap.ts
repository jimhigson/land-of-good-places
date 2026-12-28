/**
 * **The giant chips in the stall's carton, one by one**: cut by hand, so no two
 * alike (Jim, 28 December 2026: *"sometimes be cut at an angle, be different
 * thicknesses etc"*, and *"not always a rectangle"*), all in one even fan. Read by `scripts/sculpt-chip-stall.mts` alone; the game
 * has the shapes. After a change: `pnpm run sculpt:chip-stall`.
 */
/** All corners sharp; one or two rounded; all four; one side narrower; one side round, from the outside of the potato; nearly oval. */
export type ChipSection = 'crisp' | 'oneRound' | 'twoRound' | 'soft' | 'wedge' | 'skin' | 'oval';
export interface HeapChip {
  readonly colour: 'gold' | 'pale' | 'brown';
  /** Its foot on the lid, from the middle: to the right and to the back, metres. */
  readonly at: readonly [number, number];
  /** How far it leans that way, degrees. */
  readonly lean: readonly [number, number];
  /** Turned on itself, degrees. */
  readonly turn: number;
  readonly wide: number;
  readonly deep: number;
  readonly long: number;
  /** Its end: how far off straight it is cut, and which way round, degrees. */
  readonly cut: readonly [number, number];
  /** What it looks like sawn through (`scripts/lib/chipSection.mts`). */
  readonly section: ChipSection;
  /** How wide it still is at its end, of what it is at its foot. */
  readonly taper?: number;
  /** How far aside its end is bent, metres. */
  readonly bend?: number;
  /** A corner of its end is missing. */
  readonly nick?: true;
}

export const HEAP: readonly HeapChip[] = [
  { colour: 'gold', at: [-1.35, -0.75], lean: [-30, 24], turn: 24, wide: 0.29, deep: 0.19, long: 2.08, cut: [38, 134], section: 'skin', taper: 0.85 },
  { colour: 'gold', at: [0.3, -0.88], lean: [7, 25], turn: 56, wide: 0.23, deep: 0.2, long: 2.55, cut: [2, 313], section: 'oneRound' },
  { colour: 'gold', at: [-1.3, -0.19], lean: [-33, 5], turn: 42, wide: 0.39, deep: 0.3, long: 2.12, cut: [3, 112], section: 'wedge' },
  { colour: 'gold', at: [0.12, -0.38], lean: [5, 11], turn: 82, wide: 0.38, deep: 0.38, long: 3.25, cut: [34, 175], section: 'crisp', taper: 0.85 },
  { colour: 'gold', at: [1.26, -0.13], lean: [34, 5], turn: 32, wide: 0.4, deep: 0.38, long: 2.26, cut: [35, 82], section: 'soft', taper: 0.88 },
  { colour: 'gold', at: [-0.1, 0.15], lean: [-2, -1], turn: 34, wide: 0.37, deep: 0.24, long: 3.24, cut: [36, 220], section: 'wedge' },
  { colour: 'gold', at: [1.3, 0.4], lean: [32, -11], turn: 47, wide: 0.31, deep: 0.22, long: 2.47, cut: [22, 142], section: 'crisp', taper: 0.82 },
  { colour: 'gold', at: [0.35, 0.82], lean: [8, -25], turn: 16, wide: 0.28, deep: 0.19, long: 2.69, cut: [2, 39], section: 'wedge' },
  { colour: 'pale', at: [-0.8, -0.85], lean: [-17, 26], turn: 46, wide: 0.37, deep: 0.31, long: 2.24, cut: [28, 264], section: 'crisp', taper: 0.89 },
  { colour: 'pale', at: [0.85, -0.8], lean: [19, 24], turn: 31, wide: 0.28, deep: 0.2, long: 2.53, cut: [25, 337], section: 'skin' },
  { colour: 'pale', at: [-0.95, -0.35], lean: [-21, 9], turn: 9, wide: 0.37, deep: 0.3, long: 2.66, cut: [23, 36], section: 'wedge', bend: 0.06 },
  { colour: 'pale', at: [0.6, -0.4], lean: [16, 10], turn: 25, wide: 0.37, deep: 0.28, long: 2.95, cut: [32, 251], section: 'wedge' },
  { colour: 'pale', at: [-1.2, 0.3], lean: [-28, -7], turn: 64, wide: 0.25, deep: 0.19, long: 2.84, cut: [25, 308], section: 'wedge' },
  { colour: 'pale', at: [0.42, 0.2], lean: [9, -6], turn: 64, wide: 0.29, deep: 0.19, long: 3.41, cut: [2, 154], section: 'wedge' },
  { colour: 'pale', at: [-0.95, 0.8], lean: [-23, -24], turn: 34, wide: 0.3, deep: 0.25, long: 2.12, cut: [1, 219], section: 'wedge' },
  { colour: 'pale', at: [0.95, 0.8], lean: [20, -24], turn: 45, wide: 0.29, deep: 0.26, long: 2.27, cut: [5, 345], section: 'soft', taper: 0.79 },
  { colour: 'brown', at: [-0.25, -0.85], lean: [-8, 23], turn: 11, wide: 0.36, deep: 0.36, long: 2.86, cut: [30, 228], section: 'soft' },
  { colour: 'brown', at: [1.35, -0.7], lean: [35, 22], turn: 10, wide: 0.24, deep: 0.19, long: 2.11, cut: [5, 319], section: 'twoRound', taper: 0.78, nick: true },
  { colour: 'brown', at: [-0.4, -0.4], lean: [-11, 12], turn: 33, wide: 0.3, deep: 0.22, long: 3.48, cut: [1, 229], section: 'wedge', taper: 0.83 },
  { colour: 'brown', at: [1.05, -0.3], lean: [26, 8], turn: 56, wide: 0.37, deep: 0.27, long: 2.6, cut: [24, 78], section: 'skin', nick: true },
  { colour: 'brown', at: [-0.65, 0.2], lean: [-13, -5], turn: 14, wide: 0.28, deep: 0.21, long: 3.19, cut: [28, 275], section: 'crisp' },
  { colour: 'brown', at: [0.95, 0.25], lean: [22, -5], turn: 20, wide: 0.36, deep: 0.25, long: 3.06, cut: [1, 325], section: 'wedge', taper: 0.83 },
  { colour: 'brown', at: [-0.3, 0.8], lean: [-5, -24], turn: 68, wide: 0.22, deep: 0.19, long: 2.68, cut: [3, 244], section: 'oval' },
  { colour: 'gold', at: [1.16, 0.85], lean: [30, -25], turn: 77, wide: 0.4, deep: 0.26, long: 1.71, cut: [4, 191], section: 'skin', taper: 0.88 },
  { colour: 'pale', at: [-1.17, 0.87], lean: [-29, -24], turn: 79, wide: 0.39, deep: 0.31, long: 1.92, cut: [3, 322], section: 'twoRound', taper: 0.79 },
  { colour: 'brown', at: [1.22, -0.96], lean: [29, 30], turn: 55, wide: 0.22, deep: 0.21, long: 1.73, cut: [1, 8], section: 'crisp', taper: 0.79 },
  { colour: 'gold', at: [-1.23, -0.91], lean: [-31, 25], turn: 81, wide: 0.24, deep: 0.23, long: 1.63, cut: [1, 20], section: 'oneRound' },
  { colour: 'pale', at: [-1.35, 0.59], lean: [-35, -15], turn: 41, wide: 0.28, deep: 0.21, long: 2.1, cut: [1, 154], section: 'skin' },
  { colour: 'brown', at: [0.01, 1.0], lean: [-2, -30], turn: 61, wide: 0.23, deep: 0.19, long: 2.17, cut: [34, 84], section: 'oval' },
  { colour: 'gold', at: [1.39, 0.65], lean: [35, -17], turn: 66, wide: 0.31, deep: 0.2, long: 2.22, cut: [30, 166], section: 'skin' },
  { colour: 'pale', at: [-0.53, 0.94], lean: [-14, -27], turn: 71, wide: 0.32, deep: 0.3, long: 2.43, cut: [24, 180], section: 'oneRound' },
  { colour: 'brown', at: [0.79, 0.98], lean: [21, -28], turn: 26, wide: 0.24, deep: 0.19, long: 2.32, cut: [27, 143], section: 'wedge', taper: 0.82 },
  { colour: 'gold', at: [-0.43, -0.98], lean: [-12, 28], turn: 93, wide: 0.3, deep: 0.3, long: 2.35, cut: [1, 82], section: 'soft' },
  { colour: 'pale', at: [0.54, -0.95], lean: [13, 26], turn: 29, wide: 0.4, deep: 0.29, long: 2.43, cut: [4, 239], section: 'oval' },
  { colour: 'brown', at: [0.1, 0.47], lean: [1, -14], turn: 20, wide: 0.3, deep: 0.21, long: 2.76, cut: [3, 68], section: 'wedge' },
  { colour: 'gold', at: [0.01, -1.03], lean: [2, 30], turn: 9, wide: 0.23, deep: 0.19, long: 2.12, cut: [36, 262], section: 'wedge' },
  { colour: 'pale', at: [-0.88, -0.91], lean: [-21, 24], turn: 45, wide: 0.42, deep: 0.34, long: 2.27, cut: [28, 277], section: 'soft' },
  { colour: 'brown', at: [0.39, 0.95], lean: [10, -27], turn: 75, wide: 0.38, deep: 0.35, long: 2.33, cut: [27, 76], section: 'oneRound' },
  { colour: 'gold', at: [0.62, 0.5], lean: [14, -16], turn: 82, wide: 0.29, deep: 0.19, long: 2.6, cut: [1, 337], section: 'wedge' },
  { colour: 'pale', at: [-1.37, 0.12], lean: [-35, -2], turn: 74, wide: 0.31, deep: 0.24, long: 2.11, cut: [33, 53], section: 'wedge', nick: true },
  { colour: 'brown', at: [-0.95, 0.99], lean: [-25, -29], turn: 24, wide: 0.31, deep: 0.24, long: 2.22, cut: [3, 261], section: 'wedge' },
  { colour: 'gold', at: [-1.06, -0.01], lean: [-26, 1], turn: 86, wide: 0.31, deep: 0.24, long: 2.66, cut: [1, 6], section: 'oneRound' },
  { colour: 'pale', at: [0.7, -0.08], lean: [19, 3], turn: 78, wide: 0.24, deep: 0.19, long: 2.85, cut: [3, 21], section: 'oneRound', taper: 0.9 },
  { colour: 'brown', at: [-0.62, 0.59], lean: [-17, -15], turn: 50, wide: 0.3, deep: 0.25, long: 3.18, cut: [23, 109], section: 'crisp', bend: 0.06 },
  { colour: 'gold', at: [1.04, -0.97], lean: [25, 26], turn: 84, wide: 0.31, deep: 0.24, long: 2.21, cut: [28, 171], section: 'twoRound' },
  { colour: 'pale', at: [1.21, 0.88], lean: [31, -26], turn: 60, wide: 0.3, deep: 0.26, long: 2.12, cut: [4, 314], section: 'twoRound', taper: 0.87 },
  { colour: 'brown', at: [0.25, -0.09], lean: [6, 1], turn: 58, wide: 0.32, deep: 0.23, long: 3.28, cut: [30, 272], section: 'crisp' },
  { colour: 'gold', at: [-0.55, -0.11], lean: [-15, 1], turn: 13, wide: 0.29, deep: 0.2, long: 3.19, cut: [37, 104], section: 'crisp', bend: -0.06 },
  { colour: 'pale', at: [-1.22, 0.6], lean: [-30, -20], turn: 2, wide: 0.24, deep: 0.2, long: 2.17, cut: [37, 22], section: 'oneRound' },
  { colour: 'brown', at: [-0.3, 0.39], lean: [-7, -10], turn: 11, wide: 0.3, deep: 0.21, long: 3.07, cut: [30, 126], section: 'oneRound' },
  { colour: 'gold', at: [-1.28, -0.4], lean: [-32, 13], turn: 22, wide: 0.41, deep: 0.38, long: 2.15, cut: [3, 244], section: 'oneRound', taper: 0.86 },
  { colour: 'pale', at: [1.4, -0.38], lean: [37, 9], turn: 0, wide: 0.24, deep: 0.2, long: 2.25, cut: [4, 78], section: 'wedge', taper: 0.84 },
  { colour: 'brown', at: [1.33, 0.09], lean: [35, -1], turn: 43, wide: 0.29, deep: 0.28, long: 2.52, cut: [1, 229], section: 'twoRound' },
  { colour: 'gold', at: [0.37, -0.6], lean: [8, 20], turn: 20, wide: 0.31, deep: 0.22, long: 2.85, cut: [1, 31], section: 'wedge', taper: 0.8, bend: -0.06 },
];
