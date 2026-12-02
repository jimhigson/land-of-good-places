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

## Still to do

- CI green on the head; preview URL from the "Deploy PR preview" comment,
  `/spawn?pos=-20,15&facing=90&seed=5` (worst red tap on park 5).
- main CI run 46855528322 red: procgen shard 3 pnpm install
  ERR_PNPM_META_FETCH_FAIL (registry flake) — reported to Overseer, not mine.
- remove `.claude/worktrees/facepaint-pick-main` when done.
