# Handoff: garden-wall wedge (issue #816)

Branch `fix/garden-wall-wedge`, worktree `.claude/worktrees/garden-wall-wedge`.
Baseline worktree (detached, at 77a31e4d = invariant + sweep hook, NO engine change):
`.claude/worktrees/garden-wall-wedge-base` — remove when done.
Scratch: `$SCRATCH/garden-wall-wedge/` — probe.mts (sim replay), walkoff.mjs (real browser, fake gamepad,
full Chromium channel), outcomes.sh/outcomes.mts/diff.py/classify.mts (before/after per-walk diff),
probevsreal.mts (probe vs real fall).
Dev server: port 5895, vite PID in `$SCRATCH/garden-wall-wedge/vite.pid` (the node child listens) — kill by PID.

## Decision (Overseer): option B — fix the engine, no park changes
Invariant first (done, committed a9fc7994), then engine fix in Player + playerSim kept in step.
Coordinate: a029698ced061c369 (train-ride physics) not touching my spots; a949256f305b678e5 (#807)
edits `walkingOntoStep` + adds `refusesStepDown` in standing.ts — do NOT route Player:1805 through it.

## Diagnosis (real, measured in a real browser)
- Seed 9 wooden wall / seed 11 stone wall: walking off diagonally; step-off column clear (dropWedges false);
  she walks on while falling; once her feet are a step (0.62) below the wall top the wall holds and
  resolve shoves her off its face into a pocket (wall + 2 bushes, slot ~0.86-0.91 m < 1.24 m).
- Browser (real Player): seed 9 lands (-9.39,-4.87,45.65) wedged 0.106, seed 11 (25.73,-9.06,55.90) 0.285,
  at 20/30/56/~110 fps, walk+sprint, 3 bearings; every run held ~0.49 s then wedgeRescues=1, snapped 2.3-3.2 m.
  Control: off the south face lands clean.

## Invariant (test/procgen/invariants.ts `walkingOffAnythingLowNeverWedgesHer`)
- `scripts/lib/walkOffSweep.mts` walks her (SimPlayer) off every low solid of the garden (top within
  jump+grace of ground), outline 0.8 m, census walk-off; fails on any wedge rescue (WEDGE_DEPTH held
  WEDGE_SECONDS on feet) or wedged landing. WEDGE_SECONDS moved to standing.ts.
- Proved at main: seed 9 RED (1 rescue + 1 wedged, 0.106 m), seed 11 RED (0.285 m), seed 6 GREEN (control).
  ~20-40 s per seed on this loaded Mac.

## Engine fix (committed dfdc67ff, refined 8d4388fb)
`standing.ts` `fallCarriesIntoCrack`: at a walk-off edge (drop > FALL_THRESHOLD, stick pushed), carry her body
down the fall she would take (accel to the stick, resolveMovement at the falling height, carryReference over the
planet, slowed when blocked, landed by crackFloor / liftOutOfSqueeze) and ask settlesWedged where she lands.
If wedged, the edge holds her (same branch as dropWedges in Player:~1790 / playerSim fallIfOff).
`EdgeFallJudge` (one per Player / SimPlayer) remembers a refusal 8 frames at the same step-off+push (cost).
Stickiness, walk for walk vs base on seeds 6/9/11 (13,978 walk-offs): only the 2 rescue cases + 1 seed-9 bush
walk (4 cm wedged landing, still comes down) change; seed 6 identical. Trials: no crackFloor/lift -> 23 extra
holds (all were crack falls popped onto a neighbouring top); nearestFit in air changed nothing -> dropped.
Per-frame cost pressing at the seed-9 pocket (load avg ~20): base 372 us mean (she is wedged, backstops run),
fix 480 us mean / 56 us p50 / 1.65 ms p95 (recompute every 9th frame). Clean edge p50 unchanged (30 us).
Sweep start filter: skip outline points she is wedged standing on (booth counters between their panels, seeds
0/4/7/8 had 0.8-1.0 m "rescues" from frame 0 — not walk-offs; reachability is the census's question).

## Still to do
- 16-seed before/after diff (running), jump-off sweep (scratch jumpSweep-*.mts), browser after-runs + screenshots,
  check / test:procgen / build, PR with /spawn link, report.
