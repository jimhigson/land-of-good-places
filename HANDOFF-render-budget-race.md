# Handoff: check:render-budget park race (branch `fix/render-budget-race`)

## The failure

Checks shard 10, job 143415853053 (run 46868420240, on #802), park seed 5:
`park: 3762 draw calls a frame, ceiling 437` and `5969174 triangles`, row
`draws 3762 (min 0)`. Other five spaces normal.

## Root cause (found)

`/spawn` boots behind `Game.holdFirstFrames()` → `RevealHold.request('boot')`,
which carries the park's whole shader warm-up. The `?perf=1` probe counts
held frames too: `collect`/`wait` frames draw **0**, and the `behind` frame
runs `ShaderWarmup.drawEverything()` (the whole park unculled, under each
lighting) plus the real draw → ~3,800 draws. The check's settle was "probe
says space=garden, then 20 frames" — true from the first held frame, because
she is in the garden from boot. When the cover outlasts ~20 frames after the
check first sees the probe, the 20-frame sample takes it in → max 3762, min 0.
Interiors/ride don't hit it: their condition (in the room / riding) only
comes true after the boot cover.

The warm-up runs at `HELD_WARMUP_BUDGET_MS` (30 ms) a frame, so held frames
≈ warm-up ms / 30: a slower main thread → more held frames → the race.

## Fix

- `core/perfProbe.ts`: `PerfFrame.held` — the probe already got `held` in
  `end(space, held)`; now each frame record carries it.
- `scripts/check-render-budget.mts`: settle waits until the last
  `SETTLE_FRAMES` frame records are all un-held (and she is in the space);
  a sample containing any held frame fails by name, never as a count;
  `heldBefore`/`heldInSample` printed every run. `CPU_THROTTLE=N` knob
  (Chrome CPU throttling) to reproduce; `MUTATE=hold` control (a cover put
  up mid-sample must go red).

## Proof (in progress)

Baseline = worktree `.claude/worktrees/render-budget-before` at origin/main
plus only the `CPU_THROTTLE` knob. Loop: `scratchpad/render-budget-race/loop.sh`.
Results go here as they come in.
