/** The sets of numbers tried on park 5 (`scripts/refine-paths.mts`). */
import type { Params } from './pathRefine.mts';

export const SETS: Readonly<Record<string, Params>> = {
  'A-tidy': { grass: 3.2, m: 4, n: 1, rounds: 8, shape: 'streets' },
  'B-every-walk': { grass: 3.2, m: 1, n: 1, rounds: 10, shape: 'streets' },
  'C-busy-only': { grass: 3.2, m: 4, n: 8, rounds: 10, shape: 'streets' },
  'D-short-cuts': { grass: 1.6, m: 8, n: 4, rounds: 10, shape: 'streets' },
  'E-feet': { grass: 1.6, m: 8, n: 4, rounds: 10, shape: 'feet' },
  'F-feet-busy': { grass: 2.2, m: 6, n: 8, rounds: 10, shape: 'feet' },
};
