/**
 * **The giant chips in the stall's carton, one by one**: cut by hand, so no two
 * alike (Jim, 28 December 2026: *"sometimes be cut at an angle, be different
 * thicknesses etc"*). Read by `scripts/sculpt-chip-stall.mts` alone; the game
 * has the shapes. After a change: `pnpm run sculpt:chip-stall`.
 */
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
  /** How wide it still is at its end, of what it is at its foot. */
  readonly taper?: number;
  /** How far aside its end is bent, metres. */
  readonly bend?: number;
  /** A corner of its end is missing. */
  readonly nick?: true;
}

export const HEAP: readonly HeapChip[] = [
  { colour: 'gold', at: [-1.22, -0.69], lean: [-27, 25], turn: 72, wide: 0.48, deep: 0.48, long: 2.1, cut: [1, 354], taper: 0.66, bend: -0.11 },
  { colour: 'brown', at: [0.24, -0.92], lean: [4, 21], turn: 157, wide: 0.39, deep: 0.35, long: 2.52, cut: [32, 131], taper: 0.58 },
  { colour: 'gold', at: [-1.05, -0.11], lean: [-36, 0], turn: 18, wide: 0.66, deep: 0.62, long: 2.37, cut: [28, 8], taper: 0.79 },
  { colour: 'gold', at: [0.15, -0.42], lean: [-5, 11], turn: 176, wide: 0.39, deep: 0.37, long: 3.39, cut: [2, 60], bend: 0.15 },
  { colour: 'gold', at: [1.17, -0.16], lean: [41, 0], turn: 43, wide: 0.45, deep: 0.3, long: 2.26, cut: [36, 263], nick: true },
  { colour: 'gold', at: [-0.06, 0.13], lean: [-7, -2], turn: 62, wide: 0.63, deep: 0.59, long: 3.3, cut: [5, 29], bend: 0.11 },
  { colour: 'gold', at: [1.26, 0.43], lean: [33, -18], turn: 164, wide: 0.43, deep: 0.43, long: 2.42, cut: [27, 140], taper: 0.73 },
  { colour: 'gold', at: [0.39, 0.75], lean: [1, -18], turn: 130, wide: 0.59, deep: 0.37, long: 2.73, cut: [28, 358] },
  { colour: 'brown', at: [-0.81, -0.83], lean: [-21, 32], turn: 176, wide: 0.65, deep: 0.43, long: 2.32, cut: [1, 5], nick: true },
  { colour: 'pale', at: [0.72, -0.76], lean: [24, 23], turn: 157, wide: 0.61, deep: 0.58, long: 2.73, cut: [31, 87] },
  { colour: 'pale', at: [-0.94, -0.29], lean: [-26, 15], turn: 64, wide: 0.4, deep: 0.24, long: 3.09, cut: [2, 330] },
  { colour: 'pale', at: [0.65, -0.45], lean: [5, 8], turn: 33, wide: 0.6, deep: 0.36, long: 2.84, cut: [35, 261] },
  { colour: 'pale', at: [-1.24, 0.26], lean: [-26, -4], turn: 19, wide: 0.41, deep: 0.39, long: 2.86, cut: [43, 183], bend: -0.14 },
  { colour: 'pale', at: [0.42, 0.27], lean: [9, -2], turn: 81, wide: 0.61, deep: 0.57, long: 3.33, cut: [3, 316] },
  { colour: 'pale', at: [-0.96, 0.73], lean: [-13, -20], turn: 25, wide: 0.26, deep: 0.25, long: 2.16, cut: [30, 26], bend: -0.15 },
  { colour: 'pale', at: [0.91, 0.87], lean: [24, -28], turn: 159, wide: 0.39, deep: 0.25, long: 2.57, cut: [2, 175], taper: 0.8 },
  { colour: 'brown', at: [-0.21, -0.93], lean: [-5, 20], turn: 35, wide: 0.39, deep: 0.23, long: 2.76, cut: [37, 159] },
  { colour: 'pale', at: [1.11, -0.6], lean: [39, 15], turn: 165, wide: 0.6, deep: 0.33, long: 2.04, cut: [1, 326] },
  { colour: 'gold', at: [-0.4, -0.4], lean: [-6, 16], turn: 73, wide: 0.64, deep: 0.43, long: 3.23, cut: [32, 100] },
  { colour: 'brown', at: [1.07, -0.34], lean: [19, 0], turn: 16, wide: 0.39, deep: 0.39, long: 2.7, cut: [30, 44], taper: 0.55 },
  { colour: 'brown', at: [-0.57, 0.16], lean: [-11, -10], turn: 128, wide: 0.27, deep: 0.27, long: 3.36, cut: [28, 336], taper: 0.71 },
  { colour: 'brown', at: [0.88, 0.17], lean: [23, -10], turn: 145, wide: 0.56, deep: 0.52, long: 3.54, cut: [3, 352], taper: 0.68 },
  { colour: 'pale', at: [-0.3, 0.83], lean: [-7, -22], turn: 150, wide: 0.25, deep: 0.24, long: 2.82, cut: [5, 123], taper: 0.76, nick: true },
  { colour: 'pale', at: [-0.61, -1.02], lean: [24, 20], turn: 63, wide: 0.29, deep: 0.27, long: 2.11, cut: [42, 92] },
  { colour: 'gold', at: [0.77, -0.52], lean: [-22, 14], turn: 91, wide: 0.29, deep: 0.27, long: 3.51, cut: [25, 67], nick: true },
  { colour: 'gold', at: [0.51, 0.52], lean: [-26, 4], turn: 175, wide: 0.26, deep: 0.26, long: 3.23, cut: [31, 128] },
  { colour: 'pale', at: [1.01, -0.99], lean: [2, 30], turn: 118, wide: 0.25, deep: 0.23, long: 1.52, cut: [4, 52] },
  { colour: 'brown', at: [-0.98, -0.84], lean: [-6, 33], turn: 113, wide: 0.27, deep: 0.25, long: 1.48, cut: [1, 321] },
];
