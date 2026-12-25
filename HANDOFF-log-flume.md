# Log flume (#1073) — handoff

Branch `feat/log-flume`, worktree `.claude/worktrees/log-flume`, merges into `feat/new-rides`. All of it is in `src/world/flume/`.

- `circuit.ts` shape and speeds (159 m, 62 s, never crosses itself); `course.ts` how a log rides it (bob, swing, tilt); `pool.ts` the pool's outline.
- `channel.ts` everything that stands still, one painted mesh, one trimesh solid. `water.ts` two opaque painted waters. `splash.ts` waves, drops, rings, drops on the picture. `sound.ts`.
- `LogFlume.ts` puts it together: three logs by `carAlong` (`FLUME_LAGS`), the duck alone in the second, logs held while she paddles (`hold`).
- Models: `art/sculta/log_flume.sculta`, `pnpm run sculpt:log-flume`, sizes from `dimensions.ts`, colours in `kitStyles.ts`.
- Plot stays 19.5 m and stairs reach 14: no new solve needed.
- Look at it: `/log-flume?seed=5`.
