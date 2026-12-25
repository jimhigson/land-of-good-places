# HANDOFF: /balloon from a returning Safari (then the balloon camera)

Branch `fix/balloon-ride-camera`. Scratch folder: /private/tmp/claude-501/s/721454580087/scratchpad/balloon-cam/

## NOT a found cause: the WebKit repro below needed an ARTIFICIAL hold (coordinator, 21 Dec)

Jim's fibre fetches the whole precache (5.7 MB compressed, 124 files) in about 1 s, so a download over 20 s is not what happened to him. **#1014 is on HOLD, unmerged**, until a cause reproduces at real speed.

Merge order: gate #788 on 17 Nov, balloon #985 on 20 Dec 15:29, slots #1005 on 20 Dec 21:53. A pre-balloon build is therefore pre-slots: on such a device only `lgp:save` exists, and the slot-2 layout is impossible there.

From the code: on main, /balloon never reaches CharacterCreation, because startFresh with a deep link launches straight away. His creator screen was therefore drawn by an old build's own UI.

Real-speed WebKit matrix: `scratch/timeline.mjs` and `scratch/tl/run.sh`.
- Old builds: O1 66e89d8b1 (20 Dec, post-gate), O2 d7c69130d (15 Nov, pre-gate), O3 ee1ad33ac (24 Oct).
- Each against new main c87167278, in three layouts: save, nosave, indoor.
- Controls: ctlA (new to new, must reach RIDE) and ctlB (O1 to O1, must reach WELCOME-BACK).

## The artificial repro (WebKit, held download)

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

## Proved

- `test/deepLinkPaths.test.ts`: 2 tests pass.
- check:update-adoption phase 6 (`UPDATE_ADOPTION_PHASES=6`), in Chromium and WebKit:
  - **Red** on main c87167278 built twice (KEEP_BUILDS=scratch/adopt-main). At 25 s the gate is "down", one park has booted and the picker shows.
  - **Green** on this branch.
- WebKit, against /balloon:
  - **Before**, `wkB-dl8.png`: the creator.
  - **After**: the old build is this branch minus the `/balloon` route (`build-fixed-noballoon`) and the new one is this branch. The download was held 35 s and the gate showed "Getting it…" throughout (`wkFix-dl4.png`). Once released, it adopted in 0.2 s and boarded (`wkFix-dl7.png`, End ride). Log in `wkFix.log`.
- Limitation: the build already cached on a device is unchanged. It only gets the new behaviour once it has updated.

## Still to do

- PR. Then part 2, the camera: first person, eye above the rim, pitched down (coordinator, 21 Dec: keep first person).
- CLAUDE.md still says RIDE_DEEP_LINKS lives in main.ts. It now lives in src/deepLinkPaths.ts. CLAUDE.md goes straight to main and only on Jim's ask, so this is noted in the PR.
