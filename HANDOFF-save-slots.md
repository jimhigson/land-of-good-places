# HANDOFF — save slots (five saved games + picker)

Branch `feat/save-slots`, worktree `.claude/worktrees/save-slots`.

## Decisions
- Keys live in `src/state/slots.ts` (one owner). **Slot 1 = the old keys**
  (`lgp:save`, `lgp:parkSeed`); slots 2-5 are `lgp:save:N`, `lgp:parkSeed:N`.
  So migrating an existing player into slot 1 is the identity — nothing is
  copied, nothing can be lost, and a revert/older bundle still finds slot 1.
- `lgp:slot` = last-played slot. `activeSlot()` is read once per page and
  cached (a second tab must not redirect this tab's autosave).
- Each slot has its own park seed. Choosing a slot whose park is not the
  page's park reloads (`reloadIntoSlot`) with a one-shot sessionStorage intent
  (`lgp:slotIntent`) so the reloaded page resumes / starts creation directly.
- Deep links play the last-played slot. `/slots` opens the picker.

## State
- [x] slots.ts, save.ts per slot, parkSeedPool per slot
- [ ] main.ts boot + picker UI + portrait icon + delete hold-confirm
- [ ] unit test on a real captured pre-slots save (captured from live site,
      scratchpad real-save.json — copy into the test as a literal)
- [ ] screenshots, PR
