# Rail Race lane swaps (feat/race-lanes)

- `src/world/railRace/laneSwaps.ts` owns where each lane is; `route.ts` is the only reader for geometry.
- After any change to the lanes or the bar rule: `LGP_SEED=5 pnpm run refit:race-bars`, commit `parks/` alone, then `pnpm run validate:parks`.
- `check:rail-race` fails on the length of the worst run (#1190), on main too.
- The far flat sleeper strip is another engineer's (`perf/race-far-strip`).
