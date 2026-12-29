# Paths to nothing (branch fix/dead-paths, on fix/ferris-booth-2)

Jim, 29 Dec 2026: look for other pointless paths, and make the procgen stop making them.

- `src/world/pathPurpose.ts` owns the two rules; `procgen/world/planSolver.ts` and `desirePaths.ts` ask them.
- `everyPathLeadsToSomething`, `everyPathEarnsItsPaving` (test/procgen/invariants.ts, `pavingPurpose.ts`) measure the paint. Both red on main b0fe337d9.
- Park 5 was refitted, not solved: `scripts/refit-dead-paths.mts` lifts five desire streets (not desire-9: without it `check:path-preference` fails at 30.4% against 30%). If parks/5.json changes under this branch, take theirs, then run that, `scripts/refit-lawn-scraps.mts`, `save:park-answers`, `validate:parks`.
- Left for Jim: `spur-exit-ginormousSlide` round the back of the castle to the ball pit's far side.
- **The three path rules are no proof of the generator.** They hold the checked-in park (`validate:parks`, `test:procgen`). A park being solved is only told what it breaks (`REPORTED_WHEN_SOLVED` in invariants.ts, printed by `park-attempt.mts`): solving seed 5 again gave ten attempts, and all six that finished building still had pointless paths, from the plan's own network. The next branch lifts those before anything is planted; only then take the names off that list.
- `procgen/world/lawnScraps.ts` paves over grass a child cannot stand on (one patch, the arcade corner), saved as `built.desirePaths.fills`; `noScrapOfLawnInThePaving` measures it.

Merged with the ferris booth's branch at 674643a3c; the park validates (170 measures). `check:path-passing` put its children on the ground under a railway bridge at two of the ten places the lifted paths brought into its sample; #1265 is merged in and puts them on the path's own floor.
