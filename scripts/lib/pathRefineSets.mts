/** The sets of numbers tried on park 5 (`scripts/refine-paths.mts`). */
import type { Params } from './pathRefine.mts';

export const SETS: Readonly<Record<string, Params>> = {
  '1-lift-only-the-unused': { grass: 3.2, m: 4, n: 1, rounds: 10, shape: 'streets' },
  '2-pave-every-walk': { grass: 3.2, m: 1, n: 1, rounds: 10, shape: 'streets' },
  '3-busy-paths': { grass: 3.2, m: 4, n: 8, rounds: 10, shape: 'streets' },
  '4-busy-paths-one-round': { grass: 3.2, m: 4, n: 8, rounds: 1, shape: 'streets' },
  '5-busy-paths-as-walked': { grass: 3.2, m: 4, n: 8, rounds: 10, shape: 'feet' },
  '6-more-short-cuts': { grass: 1.8, m: 10, n: 12, rounds: 10, shape: 'streets' },
};
