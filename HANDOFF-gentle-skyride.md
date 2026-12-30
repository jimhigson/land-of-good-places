# HANDOFF: a gentle Skyride (feat/gentle-skyride)

Jim, 30 Dec 2026: "look into why the skyride ... has such sudden up/down ramps - it should be quite a gentle ride."

- Cause: the generator's own heights. Clipped waves with corners, a station drop of fixed length, and a repair that
  lifted single 2 m points up to ten times over where the castle's windows hold the track under the 6.2 m floor.
- Now: `src/world/coaster/comfort.ts` owns the limits and the measure; `procgen/world/coaster/gentleLine.ts` fits one
  smooth line within them; `gentleProfile.ts` says what it must keep over and gives it long waves. A route with no such
  line is turned down as it is chosen (`hasAGentleLine`, `route.ts`), and the built track is asked again (`planSolver.ts`).
- Park 5 needs no new layout: `scripts/refit-skyride.mts` redraws the heights over its own route (and leg lengths), keeping
  over the railway, trees, lamps and light poles that stand already. If the hills' park changes: take their `parks/`, run
  it, `pnpm run save:park-answers`, `pnpm run validate:parks`.
- See it: `scripts/measure-skyride-comfort.mts [park file]`. Invariant: "the Skyride climbs and dips gently, and floats".
- Goes on top of the hills (PR #1297), merged in here; nothing is pushed to that branch.
- OPEN: `check:prebuilt-park` and `check:swept-bus` solve park 5 afresh at the restart in the manifest (2). With this
  rule that restart runs out of steps (Library path, railway on the hills), so both are red until a park is laid out by
  this generator: `LGP_SEEDS=5 pnpm run solve:parks -- --force`. Restarts 0 to 13 tried 30 Dec: 4, 11 and 13 made whole
  parks, none accepted. Only 4 had a Skyride fault: it flew into the Spooky House's roof (10 m), which `tallObstacles`
  has never listed.
