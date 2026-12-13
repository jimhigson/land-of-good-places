# Handoff: WebKit adoption flake (check:update-adoption, phase 4)

Branch `fix/webkit-adoption`, worktree `.claude/worktrees/webkit-adopt`.

## Task
CI "A reload gets the new build in WebKit" failed once (run 49142810539, job
151171426176): phase 4, reload mid-download — after the download was released
the page sat on the old build with `waiting=true gate=down`. Root-cause and fix
the app; no retries/longer waits.

## Cause (established)
- `gate=down` + `waiting=true` 25 s after release = `adopt()`'s
  `within(whenDownloaded, 20 s)` timed out and stood the gate down:
  **`onNeedRefresh` never fired** in the reloaded page.
- `onNeedRefresh` = workbox-window's `waiting` event. workbox-window 7.4.1
  `register()` reports a worker already *waiting* at registration and follows
  a later `updatefound` — **a worker still *installing* when `register()`
  resolves is never followed** (its updatefound fired for the old page).
- Normally hidden: a `register()` made mid-download queues behind the install
  job and resolves only after it (probe: 0 of ~230 local runs resolved early).
  Only consistent explanation of CI's final reading (installing=false,
  waiting=true, gate down): `register()` resolved while it was still installing.
- Forced in the harness (`FORCE_EARLY_REGISTER=1` in the scratch probe: the
  reloaded page's `register()` resolves with the real registration while its
  worker is installing): fails exactly like CI, both engines, before the fix.

## Fix (commit 24e5b1de2, src/updateGateSetup.ts)
- `watchForArrival(registration, arrived)`: one owner of "a newer build has
  arrived" — follows waiting, installing, and every updatefound; reports a
  worker reaching `installed` on a controlled page. Fed from `onRegisteredSW`.
  `onNeedRefresh` no longer used.
- Our own `controllerchange` → `reloadIntoNewBuild` armed in `adopt()`
  (plugin's `controlling` listener only exists when workbox saw the waiting
  worker); `onNeedReload: reloadIntoNewBuild` so both go through one reload.
- Forced ordering after the fix: passes in WebKit and Chromium.

## State / next
- TEMPORARY commit aca0e13b8 adds `.github/workflows/update-adoption-repro.yml`
  + `scripts/probe-update-adoption.mts` (CI loop on macos-latest, run
  49147269851, unfixed code). **Revert both before the PR goes to review.**
- Fix pushed to `origin/fix/webkit-adoption-wip` only (pushing the main branch
  would cancel the repro run). Push to `fix/webkit-adoption` once it is done.
- Then: repeated unforced runs (counts), revert temp files, `pnpm run check`,
  `pnpm run test:procgen`, open PR.

Scratch (not in repo): /private/tmp/claude-501/s/721454580087/scratchpad —
`probe.mts` (instrumented check), `loop.sh`, `runs/`, `forced/`.
