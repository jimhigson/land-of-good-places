# Handoff: face-paint stall eats taps on open ground (#797)

Branch `fix/facepaint-pick-797`, worktree `.claude/worktrees/facepaint-pick`.
Dev server: port 5851 (`--strictPort`), killed by PID when done.

## Root cause (measured, seed 5, headless Chromium, `/spawn?seed=5&clock=N`)

`stall:facePaint`'s pick box (`Selection.boundsFor` -> `boxWithoutBatches(group)`):
- at 1 s: 3.8 x 3.0 x 3.8 m, reaches 2.9 m from the zone anchor (16.8, 20.2)
- at 90 s: 63 x 7.4 x 60 m, min (-33.2, -9) max (29.8, 51), reaches 58.9 m;
  furthest mesh under the group is a `facePaintOverlay` 57 m from the booth.

The four NPC face decals (`addNpcDecalPoolInto`) were children of the booth's
group and ride painted children's heads all over the park.

## Fix (done, on branch)

- `FacePaintStall.npcDecalRoot`: decals under their own identity-transform root,
  registered beside the booth in `World.parkGroups`. Positions are now world
  positions straight from `placeOnSphere` (no inverse of the booth matrix).
- `src/world/pickBox.ts`: the one owner of what a pick box covers
  (`measurePickBox`, `PickBoxes`). Selection asks it. Re-measures when the
  target's root moved (wild pets, tortoise, snake heads, lagoon turtle moved
  0.2-2.3 m in 90 s and the old cache froze their boxes at first pick).

## Audit (seed 5, every object-target selectable, 1 s vs 90 s)

Park: 6 mini-game booths, keychain cart, welcome sign, reptile tail: boxes
unchanged, furthest part <= 3.2 m from root. Only facePaint grew.
Library (owl, 18 books, secret book, cat, 2 cushions), reptile house (16
exhibits, 3 babies, stall, meter, tortoise ride), castle deck 2 (3 wild pets):
no part far from its root; several ROOTS move (see above).
Hotel, castle decks 0/1, keychain locked view: no object-target zones listed
in `world.interactZones()` there.

## Still to do

- check `check:tap-open-ground` (scripts/check-tap-open-ground.mts): every
  checked-in seed, clock=90, grid of open-ground taps, assert walk or a select
  within a few metres of the thing's own solid parts. Prove red on main
  (worktree `.claude/worktrees/facepaint-pick-main`), then green.
- unit test for PickBoxes (test/pickBox.test.ts).
- add to check chain (new shard?), parse scripts to verify; workflow matrix.
- #793 workaround: remove if merged first, else note on #793.
