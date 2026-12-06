# Handoff: #871, one catch saved two Keeb-Kerbs

Branch `fix/keeb-kerb-pet-double-save`, worktree `.claude/worktrees/kk-pet-double-save`, off 4be0c05d.
My dev server: port 5863 (pnpm 57456, vite 57471). Kill by PID when done.

## Root cause (found, forced red in the real game)

A game bug. `WildPets.catchOne` granted the pet without asking whether the creature was still out,
and the selection can press its "Catch it!" again for one frame after a catch:

- When the catch runs as she arrives (`Selection.advancePending`), `advancePending` reads
  `deps.zones()` first, which fills Game's per-frame zone cache (`currentZones`, keyed on the frame
  number) *before* the catch. The rest of `Selection.update` then reads the same cached list, so the
  selection keeps the caught creature's zone and ActionChips keeps "Catch it!" drawn for the rest of
  that frame. A press landing before the next frame commits the stale action, which is still in
  reach, so `catchOne` runs again and `catchWildPet` adds a second pet.
- The same happens with two presses inside one frame gap (in-reach chip press, then a second).
- On CI frames are slow, so the window is wider; the check presses "Catch it!" every lunge.

Forced in the browser (`scratchpad/kk-pet/force.mts`): press in the frame after an arrival catch,
3 of 3 runs saved two; two presses in one gap 3 of 3; control (same press 2 frames later) 0 of 3.

## Fix

`WildPets.catchable(one)` (out, not emerging or diving) is the one owner of "may this be caught",
used by `interactZones` and as a guard at the top of `catchOne`, the way `Flowers.tryInteract`
guards picking. Test: `test/arcade/wildKeebKerb.test.ts` "one catch is one Keeb-Kerb" — red on
main (expected 2 to be 1), green with the fix.

## Not fixed here (filed as #874)

Selection serving a stale zone for one frame after an arrival action (the zone cache filled before
the action ran). Owners that guard their own action (Flowers, now WildPets) are safe.

## State: RESUMED, urgent (main red on this exact bug)

Main 5f9a416b went red in run 47707561295, shard 12: "the save holds 2 pet.keebKerb" after
1 walk towards it and 3 "Catch it!" presses, which is the arrival path above. The coordinator
asked me to merge main 5f9a416b into #873 (rerere off). The merge was clean, and the three-dot diff
is still only the three files. On the merge: test:procgen exit 0 (2348 tests), and
check:served-keeb-kerb-pet exit 0. The coordinator said to skip the full check locally
because CI covers it. Next: CI green on the pushed head, report the sha, and remove the worktree
once the coordinator confirms the merge.

## Earlier state, at the pause

- PR #873 is open at 1ce9373d, rebased on main 4be0c05d. Issue #874 is filed for the stale-selection frame.
- Local results:
  - typecheck exit 0; typecheck:test exit 0.
  - The new vitest test fails on main (expected 2 to be 1) and passes with the fix.
  - check:served-keeb-kerb-pet exit 0.
  - test:procgen exit 0 (64 files, 2346 tests).
  - Full `pnpm run check` was stopped part way by the pause (about 42 of its steps had run with no FAIL). Re-run it.
- Forced runs, using the script at `<scratchpad>/kk-pet/force.mts`:
  - Before the fix: arrival window 3 of 3 saved two; double press 3 of 3; control (2 frames late) 0 of 3.
  - After the fix: 0 of 5 for each.
- Natural CI rate: in shard 12 jobs since 4 Dec, 1 double save in about 83 finished runs. The other 3 shard 12 failures were the old chase timeouts.
- CI at pause: 48 pass, 1 skipping (Deploy, normal for a PR). Shards 9 and 12 were still pending.
- The preview comment names https://pr-873-1ce9373-land-of-good-places.blockstack.workers.dev, and `/arcade` returns 200.
- No dev server or browser of mine is running. Port 5863 is free.

## To resume

1. Check that shards 9 and 12 went green. Re-run `pnpm run check` locally (`nice -n 15`, Node 26).
2. If main has moved, rebase. Then re-pull the preview URL from the newest comment.
3. Report to the coordinator: PR #873, the sha, the rates above, and the preview `/arcade` with the "you will see" sentence from the PR body.
4. Remove the worktree.
