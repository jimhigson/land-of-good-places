# HANDOFF: /balloon from a returning Safari (then the balloon camera)

Branch `fix/balloon-ride-camera`. Scratch folder: /private/tmp/claude-501/s/721454580087/scratchpad/balloon-cam/

## Root cause (reproduced in WebKit, 21 Dec)

Jim was on Mac Safari with an older build cached by the service worker, and his game was not in slot 1. Opening /balloon:
1. The old build's boot asked version.txt, found a newer build and put the gate up ("Getting it…").
2. The download took longer than FETCH_NEW_BUILD_WITHIN_MS (20 s), so the gate stood down.
3. The old build did not know /balloon, so it took the no-link path. It saw no save in slot 1, forgot the remembered seed and reloaded (#426); that waited another 20 s.
4. Then it opened the **character creator**, the exact screen in his screenshot.

Repro: `oldsw2.mjs` in the scratch folder, run as `ENGINE=webkit STORAGE=slot2 HOLD=1`. Builds:
- `build-old` = 66e89d8b1, pre-balloon
- `build-new` = main c87167278

Screenshot: `wkB-dl8.png`.

## Fix (this branch)

- `src/deepLinkPaths.ts` is a leaf module and the one list of paths a build answers. RIDE_DEEP_LINKS and SLOTS_PATH moved here from main.ts. main.ts's OTHER_DEEP_LINKS table is type-held to exactly OTHER_DEEP_LINK_PATHS.
- In `bootstrap.ts`, a path this build does not answer means a newer build's link. `setupUpdateGate(…, { linkUnanswered })` then waits 10 s for the server and 120 s for the download, where it normally waits 2 s and 20 s.
- In `main.ts`, any path but `/` and `/slots` is a deep link. An unknown path becomes `{ kind: 'unanswered' }`, which goes straight into her game where she was and logs a warning. It never opens the picker, the welcome-back screen or the creator. If the last-played slot is empty but another slot has a game, that game is played, by a reload into the slot.

## Still to do

- Unit test for deepLinkPaths.
- check:update-adoption phase 6 (a link the old build does not answer, download held > 20 s), in WebKit too.
- Before/after WebKit screenshots for the coordinator.
- PR. Then part 2, the camera: first person, eye above the rim, pitched down (coordinator, 21 Dec: keep first person).
