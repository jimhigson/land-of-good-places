# New rides (#1073) — handoff

Branch `feat/new-rides`, worktree `.claude/worktrees/new-rides`, PR #1083. Jim has approved both rides' look. Log flume: `feat/log-flume` (#1091), merged here when its engineer says so.

- **Park size**: `src/world/parkSize.ts` from `plotRadii.ts`. A new ride = one row in `PLOT_RADII` + manifest + anchor.
- **Shared by both rides**: `src/world/thrillRide/` (`ThrillRide`, `shots.ts`, `station.ts`, `riders.ts`, `mood.ts`, `frame.ts`). `World.thrillRides`; each ride is a lazy chunk. Their ground is claimed (`thrillRides`) before anything is placed.
- **Coaster**: `src/world/fastCoaster/`, train from `art/sculta/fast_car.sculta`, `check:fast-coaster`.
- **One park, 5** (Jim, 25 Dec 2026: "Ok launch with just one park then. We will restore to multiple later."). 0, 1, 6, 10, 11, 13 and 15 come back when solved at the new size, never renumbered: the list, `parks/`, the matrix in `parks.yml`, their `seed-N.test.ts`, `scatterDecoupling-seed15`, the shard map, `check:tap-open-ground`'s shares, and the `every-seed-builds` baseline (all in the "One park for now" commit).
- **parks/5.json is provisional and rejected** until the solve below replaces it.

Seed 5's solve: `LGP_SEEDS=5 LGP_LANES=1 LGP_RESTART_LANES=8 lockf <park-solve.lock> pnpm run build:parks -- --force`, in worktree `new-rides-solve` (a scratch merge with the flume).
Rejections seen before the fixes: welcome sign in the gateway; ties/rails and library columns/plinth coplanar (every restart); fairy lights on the coaster's ground. Bridge and paving clauses on restarts 1 and 2: cause not looked for.
