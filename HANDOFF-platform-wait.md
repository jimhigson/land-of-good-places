# Handoff: platform wait (train; sky ride uses the same owner)

Jim, 17 Dec 2026: walking onto a platform waits; the vehicle arriving boards
her; walking off cancels; no ride button. The Rail Race keeps its chip.

- Owner: `src/world/platformWait.ts` (`PlatformWait`, `PlatformWaitRide`).
  Arms on the step onto the platform only (a ride's own put-down never arms),
  boards via `tryBoard()`, cancels on leaving. "Waiting for the train…" is a
  SpeechBubble, `actionFeedback` over her (replaces her name pill).
- Train: `ParkTrain.platformWait` (built in `World`), `platformRide`,
  `requestBoard(): boolean`, `standsOn` (covers + within 0.5 m of deck).
  "Get on" removed; "Get off" kept.
- Checks switched to standing on platform 0: check:exits (two blocks),
  check:solids (the ride).
- The Sky Cruiser agent (#933) merges this branch and uses the helper.

State: pushed through the train wiring. Next: browser probe
(`_wait.mts`, untracked, port 7611), PR, preview link to the coordinator.
