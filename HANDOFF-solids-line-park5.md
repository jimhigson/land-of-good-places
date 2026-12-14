# Handoff: check:solids-line red on new park 5 (#909)

Branch `fix/solids-line-park5`, from `feat/bigger-ballpit` 7b76120e0.
Worktree `.claude/worktrees/bigger-ballpit-solids`. No PR; the caller
cherry-picks. Do not touch `parks/*.json`.

Two clauses red on new park 5 (deterministic), both INSTRUMENT faults:

1. Clause 8, "her line on the line": no walk start found.
2. Clause 13, "standing on it": carriage 2's 1.55 m top at Bluebell Halt,
   she could not step off onto the platform.

## Root causes (measured)

- Clause 8: the train is STANDING at Bluebell Halt (nose 178.9 of 226.05 m),
  not between stations. Stations at 170.35 (Bluebell) and 190.65 (Sunny
  Side), bridge 213.0-215.25. Swept every nose position: walks exist for
  noses 0-170, NONE for 172-224 — and both station stops (178.9, ~199.2) are
  in the dead zone. The case waited for "a station" so could never ask.
  Fix: pick the nose place with the shortest walk (worst within +-2 m),
  run the train there, hold it with a check-owned body via `keepClearOf`
  (`lineHold`, off under `SOLIDS_PROVE=no-hold`), release once she is over
  the fence; asserts the hold held (stood within 2 m, moved < 5 cm).
- Clause 13: 1.55 m is the carriage lantern's 0.1 m ball top (collider is
  the drawn triangles, `movingSolid(..., 'mesh')` — matches the mesh).
  `floorBelow` stood her 9.41 mm off the ball's apex, 0.59 mm INSIDE the
  10 mm skin; from there Rapier's KCC refuses every level walk closing on the
  apex normal (moved 0 of 1.3 cm and of 5 cm; lifted 2 mm it moves). Dropped
  onto the same spot by her own body (2 cm, 20 cm) she rests 10.005 mm off
  and walks straight off (8.5 m, 7.3 m). Fix: put her a skin over the spot
  and let her land. "its top there 2.92 m over them" was the canopy, not the
  carriage: `inHerWay` now measures the top of the thing met only.

## Status

- Fixed run: check:solids-line EXIT 0 (scratch `sl/fix1.txt`).
- Baseline (7b76120e0) EXIT 1, both clauses red (`sl/baseline.txt`).
- Next: proofs (train-ignores-pets, no-hold, train-ignores-on-top), then
  check:solids, check:solids-park.

## Side findings (not fixed, report only)

- Walking along carriage 2 from its backrest towards its back end she can
  end perched on the back of the lantern ball over the car gap (feet
  car(0.717, 1.520, -1.420), gap 10.1 mm) and a straight-out walk moves her
  4 cm only. Reachable in play; other directions untested.
- "riders are solid" reports NOT MEASURED for every walk (baseline too):
  `nearestRider` finds no enabled rider body — may assert nothing.

## Scratch

`/private/tmp/claude-501/s/721454580087/scratchpad/sl/`. Untracked probes:
`scripts/tmp-sl-probe13e.mts`, `scripts/physics/tmp-lantern-lab.mts` (delete).
