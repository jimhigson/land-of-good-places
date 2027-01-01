# HANDOFF: two-player, each half draws and lights its own child's space

Branch `mp/s1-views`, from `origin/mp/s1-seam` at `513d16b67`. The brief is the
`mp/s1-views` track of
`/private/tmp/claude-501/s/436451223254/scratchpad/plan2b.json` (and its
`sequencing`). The model is the session's own, chosen by the workflow that
started it: ask the session, it is not written here. No pull request: the
integrator merges.

## Step 0: one player on the base commit (513d16b67), before any change

Headless Chromium on the Mac's GPU (Metal, Apple M4 Pro), built preview,
1280x720 at pixel ratio 2, 5 s standing after a 4 s settle, `?perf=1`.

| | draws p50 | triangles p50 | frame p50 / p99 | main thread p50 / p99 | programs |
|---|---|---|---|---|---|
| `/spawn?pos=0,0`, one player | 331 | 312,293 | 8.4 / 10.6 ms | 7.3 / 10.3 ms | 154 |
| `/hotel` (lobby), one player | 356 | 65,421 | 8.3 / 9.3 ms | 4.2 / 5.1 ms | 155 |
| `/spawn?pos=0,0&players=2&p2=keyboard` | 581 (273 + 250) | 507,294 | 11.6 / 14.9 ms | 11.0 / 14.3 ms | 154 |

The frame interval is capped by the 120 Hz vsync; the main thread's time is
the number to compare.

## State

- [x] Step 0 measured (above).
- [x] Step 1: `src/world/occupied.ts` (`occupiedSpaces`, `spaceStem`,
  `stemIn`); `World.isOccupied`, `World.stemOccupied`; the garden test in
  `World.update` asks the set with two players and is the old expression
  with one.
