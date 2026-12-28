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
  { colour: 'gold', at: [-1.35, -0.75], lean: [-32, 25], turn: 29, wide: 0.33, deep: 0.26, long: 2.03, cut: [0, 155], section: 'oneRound' },
  { colour: 'gold', at: [0.28, -0.83], lean: [6, 24], turn: 57, wide: 0.53, deep: 0.46, long: 2.33, cut: [2, 341], section: 'oneRound' },
  { colour: 'gold', at: [-1.34, -0.19], lean: [-33, 6], turn: 37, wide: 0.35, deep: 0.23, long: 2.27, cut: [35, 25], section: 'crisp' },
  { colour: 'gold', at: [0.12, -0.38], lean: [2, 11], turn: 78, wide: 0.47, deep: 0.42, long: 3.34, cut: [5, 232], section: 'soft', taper: 0.83 },
  { colour: 'gold', at: [1.28, -0.13], lean: [34, 4], turn: 18, wide: 0.41, deep: 0.3, long: 2.17, cut: [28, 319], section: 'skin' },
  { colour: 'gold', at: [-0.1, 0.15], lean: [0, -3], turn: 38, wide: 0.44, deep: 0.31, long: 3.28, cut: [22, 165], section: 'oneRound' },
  { colour: 'gold', at: [1.19, 0.37], lean: [31, -11], turn: 50, wide: 0.59, deep: 0.46, long: 2.64, cut: [27, 113], section: 'twoRound', taper: 0.75, bend: -0.06 },
  { colour: 'gold', at: [0.35, 0.82], lean: [11, -25], turn: 15, wide: 0.58, deep: 0.4, long: 2.66, cut: [5, 177], section: 'oval', taper: 0.88 },
  { colour: 'pale', at: [-0.79, -0.84], lean: [-16, 24], turn: 60, wide: 0.58, deep: 0.37, long: 2.47, cut: [1, 346], section: 'skin', taper: 0.77 },
  { colour: 'pale', at: [0.85, -0.8], lean: [20, 21], turn: 27, wide: 0.56, deep: 0.42, long: 2.44, cut: [4, 0], section: 'crisp' },
  { colour: 'pale', at: [-0.95, -0.35], lean: [-22, 10], turn: 19, wide: 0.46, deep: 0.31, long: 2.75, cut: [26, 43], section: 'wedge' },
  { colour: 'pale', at: [0.6, -0.4], lean: [12, 10], turn: 22, wide: 0.36, deep: 0.23, long: 3.36, cut: [23, 84], section: 'wedge', taper: 0.75 },
  { colour: 'pale', at: [-1.2, 0.3], lean: [-29, -6], turn: 73, wide: 0.46, deep: 0.36, long: 2.93, cut: [37, 97], section: 'crisp' },
  { colour: 'pale', at: [0.42, 0.2], lean: [8, -3], turn: 52, wide: 0.61, deep: 0.47, long: 2.98, cut: [1, 104], section: 'crisp' },
  { colour: 'pale', at: [-0.95, 0.8], lean: [-23, -24], turn: 37, wide: 0.49, deep: 0.47, long: 2.52, cut: [32, 185], section: 'soft' },
  { colour: 'pale', at: [0.95, 0.8], lean: [23, -23], turn: 56, wide: 0.42, deep: 0.3, long: 2.51, cut: [37, 69], section: 'twoRound', taper: 0.73 },
  { colour: 'brown', at: [-0.25, -0.85], lean: [-7, 24], turn: 5, wide: 0.6, deep: 0.52, long: 2.63, cut: [28, 189], section: 'oneRound' },
  { colour: 'brown', at: [1.35, -0.7], lean: [34, 21], turn: 4, wide: 0.34, deep: 0.22, long: 2.23, cut: [35, 3], section: 'crisp', bend: -0.08 },
  { colour: 'brown', at: [-0.4, -0.4], lean: [-7, 13], turn: 32, wide: 0.45, deep: 0.31, long: 3.43, cut: [3, 144], section: 'wedge' },
  { colour: 'brown', at: [1.05, -0.3], lean: [24, 9], turn: 53, wide: 0.54, deep: 0.41, long: 2.8, cut: [28, 359], section: 'skin', bend: 0.09, nick: true },
  { colour: 'brown', at: [-0.65, 0.2], lean: [-13, -4], turn: 8, wide: 0.42, deep: 0.32, long: 3.29, cut: [29, 120], section: 'oval' },
  { colour: 'brown', at: [0.95, 0.25], lean: [23, -8], turn: 16, wide: 0.34, deep: 0.25, long: 3.15, cut: [3, 281], section: 'twoRound', taper: 0.78 },
  { colour: 'brown', at: [-0.3, 0.8], lean: [-8, -22], turn: 59, wide: 0.32, deep: 0.27, long: 2.64, cut: [31, 277], section: 'crisp', nick: true },
  { colour: 'gold', at: [0.09, 0.56], lean: [3, -18], turn: 65, wide: 0.44, deep: 0.43, long: 2.92, cut: [3, 276], section: 'soft', taper: 0.73 },
  { colour: 'pale', at: [-1.0, 0.0], lean: [-26, 0], turn: -8, wide: 0.48, deep: 0.36, long: 2.78, cut: [4, 31], section: 'wedge', taper: 0.76 },
  { colour: 'brown', at: [1.24, 0.75], lean: [33, -21], turn: 18, wide: 0.42, deep: 0.35, long: 1.58, cut: [0, 32], section: 'soft' },
  { colour: 'pale', at: [-1.18, 0.85], lean: [-32, -25], turn: 67, wide: 0.43, deep: 0.34, long: 1.82, cut: [4, 120], section: 'twoRound' },
  { colour: 'gold', at: [0.72, -0.06], lean: [17, 0], turn: 58, wide: 0.6, deep: 0.44, long: 3.09, cut: [1, 313], section: 'crisp' },
];
