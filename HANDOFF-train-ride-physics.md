# HANDOFF: train ride physics (#817, #818) and the train pinch rule

**Scope narrowed 2 Dec by the coordinator.** Only the rider fix ships, as **PR #826** on
`fix/riders-walled-off` (head 3de4e28e), off main. `fix/train-ride-physics` on origin is a
stale, narrower guard; ignore it. Everything else is parked on this branch,
`wip/train-pinch-placement`: #818, the fairy poles, the pylons and the pinch invariant. No solves
were ever started.

PR #826 carries four things:

1. `NpcSystem.walledOff`: a rider never pushes her, whether she is up on the carriage or beside it.
2. Clause 13's "standing on it" asks every car, checking riders live.
3. Clause 13's holder is re-picked when it boards, using `onTheTrain`, now exported.
4. `Player.nudge` resolves as her walk does:
   - with the step ceiling while `walkStepping`;
   - with `feetY` while she is on her feet.
   On the default park, Rumi's 0.04 m shove threw her 0.6–0.8 m off the Sunny Side bench; the
   bench clause now shoves her mid-step and just up, and the proof is
   `SOLIDS_PROVE=shove-walls-steps`.

At 3de4e28e only the census-free park part was run locally. CI does the full sweep, because the
Mac was at load 250.

The scratch worktree `train-ride-physics-cov` has been removed. To re-measure against #807,
cherry-pick the PR's commits onto origin/park/station-train-coverage (9bb64de2) in a fresh
scratch worktree, and never ship that.

Dev-server port 5897 (`--strictPort`). Scratch lives in the session scratchpad,
`scratchpad/train-ride-physics/`.

Scratch worktree `.claude/worktrees/train-ride-physics-cov` is on branch
`scratch/train-ride-physics-cov`: origin/main with #807's coverage commits 544f2d6a and 36e08fbc
cherry-picked. **Never ship those.**

Run the check:

```
PATH=~/.local/share/fnm/node-versions/v26.5.0/installation/bin:$PATH LGP_SEED=n nice -n 15 node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/check-solids.mts --part=train
```

## Shipped (PR on fix/riders-walled-off)

`NpcSystem.separateFromPlayer` skips a child riding the train altogether (`walledOff`).

- **On the carriage (#817, seed 6).** A rider sat in the carriage she stood on was furniture, so
  she took the whole push at 0.02–0.045 m a frame along the top. A backrest then turned the push
  sideways and off the side.
- **Beside it (#807, seeds 5, 6 and 12).** A rider on the near side shoved her back out of the tub
  through `Player.nudge`, which resolves with no step ceiling. She shuttled up to 0.37 m inside the
  carriage side.
- **Clause 13's rider list is now live.** "Standing on it" used to skip cars with riders using a
  list taken before she stood anywhere, so it was stale. It now asks every car and reports how many
  places had a rider in that car at the moment she stood there.
- **Proofs.** `riders-push-her` is new. `riders-sit-on-her` now also reverts `walledOff`.
- **`Player.nudge` was left as it is.** Her own walk only takes a step ceiling while she walks into
  a step (`walkingOntoStep`). A shove is not her walking, so it should not climb her onto anything.

## Parked (wip/train-pinch-placement): #818 and the coordinator's third item

**Root cause.** Nothing keeps solids a body's width (2×PLAYER_RADIUS = 1.24 m) away from the
train's swept path.

**Measure.** `scripts/trp-envelope.mts` in the scratch worktree. It sweeps placeCars round the
loop at 0.1 m and counts the static solids she can't hop (top more than 1.0 m over the ground)
whose gap to the moving train pieces is under 1.24 m. Results at main:

- **Fairy poles.** Pinch on seeds 0,1,3,4,5,6,8,9,11,12,13. On 8 of them a pole stands *inside*
  the path, worst -1.07 m (seed 13). Seed 12 has the pole at (0.29, 42.85) by Bluebell Halt.
  Seed 0 has (-32.25, 1.31), which is the wedge between the engine and carriage 1, and
  (-30.69, 10.02).
- **Sky Cruiser pylons.** Seed 10 at -1.39 m and seed 11 at -1.01 m, both inside the path. Seed
  11's is at (11.97, -35.86) at Sunny Side and shows in a screenshot. Seed 8 has a 1.08 m gap.
- **Boundary wall.** 13 seeds, 0.36–1.2 m slots. That is #821's job (ad6caaf72691f4d51,
  `fix/fence-boundary-slot`), so the invariant is to exclude it, link #821, and print the per-seed
  count on stderr.

**What is written so far (uncommitted, then committed on the wip branch):**

- `CollisionWorld.addSweep` / `clearOfSweeps` / `solidFitsAt`: a separate list of moving bodies'
  swept paths, built lazily on the first question. NavGrid never stamps it and nothing ever meets
  it.
- `ParkTrain.sweepRound(step, visit)` and `sweptPath()`: capsules every 1 m, half-width = the
  widest reach of any piece's outline. Registered with clearance `TRAIN_PINCH_CLEARANCE` (2×PR)
  plus a 0.05 margin.
- These placers now call `solidFitsAt`: pylons (Coaster.ts), slide legs (Building.ts), stall
  booth walls, tree trunks, bush colliders and rail-race trestles.

**Still to do:**

- **Fairy poles.** `fairyPoleBuilder` takes no collision. Add the param (worldPhaseSolver.ts:190),
  then `if (!collision.solidFitsAt(x, z, POLE_RADIUS)) continue;` in `chooseSpot`.
- **Invariant in test/procgen/invariants.ts.** Compute the measure in parkFacts using
  `train.sweepRound` (a dynamic import, not a static one). Skip hoppable solids by *altitude*
  (`altitudeAt`); world y over terrainHeight reads fence posts as 1.00 instead of 0.955. Prove it
  red at main on seeds 0, 10, 11 and 12.
- **Re-solve only rejected seeds** (`pnpm run build:parks`, nice -n 15). Expect about 12. Agree the
  order with a6339b8fac9e19957 (#804, re-solving 0,3,4,7,10,11,13,14,15): whoever merges second
  re-solves.
- **Seed 9 has a separate failure.** "Standing on it" fails at carriage 3, Bluebell Halt: the
  train is already moving (3.2 m/s) when she is put on, so `hold()` failed to hold it after the
  carriage-2 walk-off. That looks like the instrument (the check's holder), not the game. Look at
  it with `scripts/check-solids-debug.mts` (TRACE lines).
