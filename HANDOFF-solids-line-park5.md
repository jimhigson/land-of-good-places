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

- Fix commit 5326c1036 (on 7b76120e0). Park 5 was re-solved (restart 7,
  df39b5188): merged df39b5188 in as 934fd7cc8 (force-push was refused, so a
  merge, not a rebase; 5326c1036 cherry-picks cleanly onto df39b5188).
- Old park 5 = `LGP_PARK_FILE=.../scratchpad/bp/5-new.json`.
- Fixed run on old park: check:solids-line EXIT 0 (`sl/fix1.txt`).
- Baseline (7b76120e0) EXIT 1, both clauses red (`sl/baseline.txt`).
- check:solids-line, exit codes (`sl/<name>.txt`):
  new park 5 (r7): fixed 0; pre-fix 0 (neither case arises there).
  old park 5 (r4): fixed 0; pre-fix 1 (both red); placement-only revert 1
  (standing on it red, message now "its top there -0.01 m").
- Proofs, all EXIT 1 on both parks: train-ignores-pets (her line: stops
  -8.66 / -0.12 m short), no-hold (her line: "did not stand where the check
  held it"), train-ignores-on-top (standing on it: moved 76.02 / 37.12 m).
- check:flat-primitives 0 (after deleting my untracked lab).
- In flight: check:solids, check:solids-park on 934fd7cc8 (new park).

## Side findings (not fixed, report only)

- Old park 5: walking along carriage 2 from its backrest (car-local
  (0.70, -0.78)) towards its back end she ends perched on the back of the
  lantern ball over the car gap (feet car(0.717, 1.520, -1.420), gap
  10.1 mm); straight out towards the platform moves her 4 cm only. Every
  other way (out+forward 8.2 m, out+back 6.0 m, forward, back, in) and a jump
  straight out (8.6 m) take her off. A quirk, not a trap.
- "riders are solid" reports NOT MEASURED for every walk (baseline too):
  `nearestRider` finds no enabled rider body — may assert nothing.

## Scratch

`/private/tmp/claude-501/s/721454580087/scratchpad/sl/`. Untracked probes:
`scripts/tmp-sl-probe13e.mts`, `scripts/physics/tmp-lantern-lab.mts` (delete).
