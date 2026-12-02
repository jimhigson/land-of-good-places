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

## Still to do

- final red transcript on main with the final instrument -> header + PR.
- note on #793 (still open) about its workaround.
- PR body, preview link (`/spawn?pos=..&seed=5`), CI watch.
- main CI run 46855528322 red: procgen shard 3 pnpm install
  ERR_PNPM_META_FETCH_FAIL (registry flake) — reported to Overseer, not mine.
