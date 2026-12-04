# Handoff: face-paint stall eats taps on open ground (#797)

Branch `fix/facepaint-pick-797`, worktree `.claude/worktrees/facepaint-pick`,
draft PR #798. A detached `origin/main` (951a453d) worktree for red runs:
`.claude/worktrees/facepaint-pick-main` (remove when done).
Dev server: port 5851 only (`--strictPort`, or `SERVED_CHECKS_PORT=5851` for
the served scripts), killed by PID.

## Root cause (measured, seed 5, headless Chromium, `/spawn?seed=5&clock=N`)

`stall:facePaint`'s pick box (`Selection.boundsFor` -> `boxWithoutBatches(group)`):
- at 1 s: 3.8 x 3.0 x 3.8 m, reaches 2.9 m from the zone anchor (16.8, 20.2)
- at 90 s: 63 x 7.4 x 60 m, min (-33.2, -9) max (29.8, 51), reaches 58.9 m;
  furthest mesh under the group is a `facePaintOverlay` 57 m from the booth.

## Fix (done, pushed)

- `FacePaintStall.npcDecalRoot`: decals under their own identity-transform root,
  registered beside the booth in `World.parkGroups`.
- `src/world/pickBox.ts`: the one owner of what a pick box covers
  (`measurePickBox`, `PickBoxes`). Selection asks it. Re-measures when the
  target's root moved (wild pets, tortoise, snake heads, lagoon turtle moved
  0.2-2.3 m in 90 s; the old cache froze their boxes at first pick).
- `test/pickBox.test.ts` (in procgen shard 6), proved red on the old cache.

## Check (done, pushed)

`scripts/check-tap-open-ground.mts`; `check:served-tap-open-ground` (share 1/2,
shard 10) and `-2` (share 2/2, shard 12). Chain verified by parsing scripts:
100 steps before, 102 after, none removed. chain-coverage OK.
- FEW_METRES = 4: honest worst is reptile-tail 3.4 m (park 4).
- main 951a453d: 15/16 parks red, stall:facePaint selected from up to 92 m.
- fix: 16/16 green. ~45 s/park under SWIFTSHADER=1 locally.

## Evidence (done)

- red on main 951a453d with the final instrument: 15/16 parks (park 10 clean),
  park 5 136 taps, worst (-20, 15) 37.2 m from anchor; park 14 202 taps, 57 m.
  Transcript in the check's header and the PR body.
- green on branch: 16/16, every open tap walked; furthest allowed 1.07-2.80 m,
  3.42 m park 4 reptile-tail.
- local: tsc, typecheck:test, vitest pickBox, served static-freeze /
  render-budget / cull-audit, undrawn-still, coplanar all exit 0.
- local Node is 25.6.1; use fnm's v26.5.0 for `check:node`
  (`/Users/jim/.local/share/fnm/node-versions/v26.5.0/installation/bin`).
- #793 still open: note left on it (whichever merges second drops the workaround).

- CI all green on 2b144a39 (run 46865979238); the check ran on CI with the
  same numbers as locally: shard 10 part 9.3 min, shard 12 part 10.8 min.
- preview checked headless at `/spawn?pos=15,-10&facing=0&seed=5` (inside
  main's red cluster on seed 5, ~30 m south of the stall): 4 taps, 4 walks.
- scratch files: `scratchpad/facepaint-797/` only (fleet rule).

## Review round 1 (changes requested, done)

- four-way split: `check:served-tap-open-ground-1..4` in shards 12, 8, 10, 2
  (lightest on main runs 46855528322/46866889167/46874922681). Chain parsed
  against main: all 100 steps kept, 4 added; chain-coverage OK.
- CI per-park cost 70-107 s (runs 46865979238, 46872873872); comments + PR
  body corrected.
- check imports `Selection.MAX_PICK_DISTANCE`, `TapNavigator.MAX_TARGET_DISTANCE`.
- 4 m doc says bounding spheres; `parkStatics.ts` decal note fixed.
- main merged (8d60b834). Heavy local checks under `nice -n 15`.
- main's shard 10 `check:render-budget` flake is someone else's.

## Still to do

- CI green on the head, then tell the coordinator the head sha.
- remove `.claude/worktrees/facepaint-pick` when done.
