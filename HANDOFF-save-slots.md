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

## State (PR #1005, draft)
- [x] slots.ts, save.ts per slot, parkSeedPool per slot
- [x] main.ts boot + `ui/SlotPicker.ts` (replaces ContinueOrRestart; the
      last-played card's button keeps class `welcome-keep` so the browser
      checks that click it still work) + `kid` picture in thingIcon +
      `entities/kidLook.ts` (moved from library reader) + `stateFromSave`
- [x] test/store/save-slots.test.ts (13 tests, real save captured from live
      site; proved red by changing slot 1's key)
- [x] screenshots via a scratch playwright script against `vite preview`
- [x] flows D/E/F pass headless (resume other slot reloads into it; + goes to
      creator; /spawn plays last slot). Screenshots on qa-screenshots branch
      `1005-save-slots/`, posted on the PR.
- [x] `lgp:slot` written by every autosave too, so ▶ = newest save always.
- PR #1005 marked ready. Waiting on CI + preview comment.
- Scratch harness (not committed): scratchpad/slots-shots.mjs drives
  `vite preview`; production builds have no `window.game`, so "game running"
  is detected by the slot's save `at` changing.
- Not done on purpose: wheelchair in the card portrait (needs the async
  wheelchair glb); no in-game "switch game" menu entry (not asked).
