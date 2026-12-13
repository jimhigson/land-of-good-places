# Handoff: WebKit adoption flake (check:update-adoption, phase 4)

Branch `fix/webkit-adoption`, worktree `.claude/worktrees/webkit-adopt`.

## Task
CI "A reload gets the new build in WebKit" failed once (run 49142810539, job
151171426176): phase 4, reload mid-download — after the download was released
the page sat on the old build with `waiting=true gate=down`. Root-cause and fix
the app; no retries/longer waits.

## Cause
- `gate=down` + `waiting=true` 25 s after release = `adopt()`'s
  `within(whenDownloaded, 20 s)` timed out and stood the gate down:
  **`onNeedRefresh` never fired** in the reloaded page (the page's own console
  line, seen when forced: "a newer build is on the server but had not
  downloaded after 20s").
- `onNeedRefresh` = workbox-window's `waiting` event. workbox-window 7.4.1
  `register()` reports a worker already *waiting* at registration and follows
  a later `updatefound` — **a worker still *installing* when `register()`
  resolves is never followed** (its updatefound fired for the old page).
- Normally hidden: a `register()` made mid-download queues behind the install
  and resolves after it. Instrumented: 288 of 288 local WebKit runs resolved
  after the install; 84 CI macOS runs (repro run 49147269851) all passed too.
  CI's last reading (installing=false, waiting=true, gate down) is what an
  early resolution leaves behind.
- Forced (scratch probe, `FORCE_EARLY_REGISTER=1`: the reloaded page's
  `register()` resolves with the real registration while its worker is still
  installing): fails exactly like CI — 6/6 WebKit, 6/6 Chromium — before the fix.

## Fix (src/updateGateSetup.ts)
- `watchForArrival(registration, arrived)`: one owner of "a newer build has
  arrived" — follows waiting, installing, and every updatefound; reports a
  worker reaching `installed` while the registration has an active worker.
  Fed from `onRegisteredSW`. `onNeedRefresh` no longer used.
  (Not `controller`: a first-visit page is never controlled; checked with a
  first-session-deploy scenario — controller variant failed it, final passes,
  same 4-5 s path as before.)
- Own `controllerchange` → `reloadIntoNewBuild` armed in `adopt()`;
  `onNeedReload: reloadIntoNewBuild` so the plugin's listener shares one reload.
- Forced ordering after the fix: 6/6 WebKit, 6/6 Chromium pass.

## State
- Temporary repro workflow + probe were added and removed on this branch
  (net zero in the three-dot diff).
- Remaining: final unforced loop counts, `pnpm run check`, `pnpm run
  test:procgen`, push, PR.

Scratch (not in repo): /private/tmp/claude-501/s/721454580087/scratchpad —
`probe.mts` (instrumented check), `loop.sh`, `runs/`, `forced/`, `fv/`.
