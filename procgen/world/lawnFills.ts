/**
 * **The scraps of lawn between the paths, paved over** (`lawnScraps.ts`), as the
 * last thing done to the paving: after the plan has chosen every path
 * (`cheapestPaths/index.ts`) and before a wall, a tree, a bush or a lamp stands.
 */
import { layDesireStreets } from '../../src/world/pathGraph';
import type { DesireStreets } from '../../src/world/pathGraph';
import { latticeStateSnapshot } from '../../src/world/paths';
import { recordBuilt } from './builtLog';
import { lawnScraps } from './lawnScraps';

export function layLawnFills(relay: () => void): DesireStreets {
  const { fills } = lawnScraps();
  layDesireStreets([], fills);
  relay();
  return recordBuilt('desirePaths', { edges: [], lattice: latticeStateSnapshot(), fills });
}
