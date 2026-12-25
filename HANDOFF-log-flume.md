# Log flume (#1073) — handoff

Branch `feat/log-flume`, worktree `.claude/worktrees/log-flume`, merges into `feat/new-rides`. All of it is in `src/world/flume/`.

- `circuit.ts` shape and speeds (159 m, 62 s, never crosses itself); `course.ts` how a log rides it (bob, swing, tilt); `pool.ts` the pool's outline.
- `channel.ts` everything that stands still, one painted mesh, one trimesh solid. `water.ts` two opaque painted waters. `splash.ts` waves, drops, rings, drops on the picture. `sound.ts`.
- `LogFlume.ts` puts it together: three logs by `carAlong` (`FLUME_LAGS`), the duck alone in the second, logs held while she paddles (`hold`).
- Models: `art/sculta/log_flume.sculta`, `pnpm run sculpt:log-flume`, sizes from `dimensions.ts`, colours in `kitStyles.ts`.
- Plot stays 19.5 m and stairs reach 14: no new solve needed.
- The landing: 100 white drops (`splash.ts`), 84 at the hit and 16 flung back past her; large ones see-through, none large for more than 0.4 s.
- `faceLight.ts` turns the park's own sky light up while her face falls; no light is added.
- Check: `pnpm run check:log-flume` (seed 5), in `check:shard-19`. Proved red on nine breaks: swing 0.3, lags 2 s, a log left on the drop, an outside eye in the trestles, her eye in the wall, `hold` never, trestle avoidance off, pool rim 1.9 m, top 8 m.
- Look at it: `/log-flume?seed=5`.
