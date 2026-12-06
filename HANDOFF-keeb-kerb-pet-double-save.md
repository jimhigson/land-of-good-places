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

## Not fixed here (to file)

Selection serving a stale zone for one frame after an arrival action (the zone cache filled before
the action ran). Owners that guard their own action (Flowers, now WildPets) are safe.
