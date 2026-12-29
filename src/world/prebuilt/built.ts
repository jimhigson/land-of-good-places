import { liftedPosts } from './ontoTheHills';
import { PARK_RESTART, PARK_SEED_ASKED } from '../parkManifest';
import type { BuiltDecision } from './parkFileName';
import { unplain, parkFileProblem } from './plainData';
import { offeredParkFile, parkFileMissingReason } from './parkFileStore';
import { ParkUnavailable } from './parkUnavailable';
import { parkSolver, type ParkSolver } from './solverPort';

/**
 * **One decision the park makes while it builds, read or searched** — the
 * cruiser's pylons, the slide's legs, the rail race's exit and arch, the ferris
 * wheel's exit, the boundary (`docs/design/PREBUILT-PARKS.md`).
 *
 * With a park file: its recorded value, as plain data. Without one: the
 * installed solver's search — build tooling only (`procgen/`), which also
 * records what it decided for `build:parks` to write. The game as delivered
 * has no solver, so there it is the file or {@link ParkUnavailable}.
 */
export function decideBuilt<T>(key: BuiltDecision, search: (solver: ParkSolver) => T, absent?: { readonly value: T }): T {
  const file = offeredParkFile();
  if (file) {
    const problem = parkFileProblem(file, PARK_SEED_ASKED, PARK_RESTART);
    if (problem) throw new ParkUnavailable(PARK_SEED_ASKED, problem);
    const recorded = (file.features.built as Readonly<Record<string, unknown>>)[key];
    // A later decision (`LATER_BUILT_DECISIONS`) a file solved before it
    // existed does not carry: that park was accepted without it.
    if (recorded === undefined && absent) return absent.value;
    return liftedPosts(key, unplain(recorded as never, `built.${key}`)) as T;
  }
  const solver = parkSolver();
  if (!solver) throw new ParkUnavailable(PARK_SEED_ASKED, parkFileMissingReason() ?? 'no park file was loaded');
  return search(solver);
}
