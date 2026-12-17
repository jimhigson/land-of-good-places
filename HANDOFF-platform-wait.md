# Handoff: platform wait + End ride on the train (PR #939)

Jim, 17 Dec 2026: walking onto a platform waits; the vehicle arriving boards
her; walking off cancels; no ride button. Then: "the same for the train (train
goes instantly to the next station)" as the Sky Cruiser's Esc / End ride (#938).

- Owner: `src/world/platformWait.ts` (`PlatformWait`, `PlatformWaitRide`).
  Arms on the step onto the platform only (a ride's own put-down never arms),
  boards via `tryBoard()`, cancels on leaving. "Waiting for the train…" is a
  SpeechBubble, kind `speech`, item `player` (replaces her name pill),
  `overScenery` (the canopy cut it). LABELS.md has both rows.
- Train: `ParkTrain.platformWait` (built in `World`), `requestBoard(): boolean`,
  `standsOn`. "Get on" removed; "Get off" kept. `endRide()` →
  `arriveAtNextStop()` (shared with `drive`) + `alight`. `isRiding` getter.
- Game: `endableRide()` (coaster or train) for the Esc/Start/B/Backspace press
  and the End ride pill's visibility. Pill + Coaster.endRide cherry-picked from
  #938 (99c66fb36, 602fa9741): rebase drops them once #938 is on main.
- Checks: check:exits, check:solids board by standing on platform 0;
  check:labels lists the bubble (control: unregistered → exit 1).

Verified (headless Chromium, dev server 7611, scratch probes `_wait.mts`,
`_end.mts`, `_cmp.mts`, `_link.mts`, untracked):
- walk on → waiting + bubble; walk off → cancelled; train came → aboard.
- Esc (desktop) and the pill (touch) → train in at next stop, she on its deck
  ≤0.11 m from the stand, never re-boarded or waiting, train pulls out.
- The purple frame ~0.6 s after any ride exit is swiftshader; an ordinary
  "Get off" shows the same.

Next: seed-5 /spawn link at the station entrance; preview URL from the PR's
"Deploy PR preview" comment once CI runs; SendMessage the coordinator.
