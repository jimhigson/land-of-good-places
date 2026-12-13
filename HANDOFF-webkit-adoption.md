# Handoff: WebKit adoption flake (check:update-adoption, phase 4)

Branch `fix/webkit-adoption`, worktree `.claude/worktrees/webkit-adopt`.

## Task
CI "A reload gets the new build in WebKit" failed once (run 49142810539, job
151171426176): phase 4, reload mid-download — after the download was released
the page sat on the old build with `waiting=true gate=down`. Root-cause and fix
the app; no retries/longer waits.

## Findings so far
- The other recent failure (run 49061173114) is unrelated: a park-manifest
  build error on that PR.
- `gate=down` + `waiting=true` 25 s after release = the adopt's
  `within(whenDownloaded, 20 s)` timed out and stood the gate down, i.e.
  **`onNeedRefresh` never fired** in the reloaded page.
- `onNeedRefresh` comes only from workbox-window's `waiting` event.
  workbox-window 7.4.1 `register()` handles a worker that is already
  *waiting* at registration (`wasWaitingBeforeRegister`), and an `updatefound`
  after registration — but **not a worker that is already *installing***.
  In phase 4 the poll (old page) starts the install; the reload's page
  registers while it is still installing. It normally works only because
  `navigator.serviceWorker.register()` queues behind the install job, so it
  resolves after `waiting` is set. Hypothesis: in WebKit it sometimes resolves
  with `waiting` still null (or before the job ends) -> nothing ever fires.

## Next
Instrument (init script wrapping `register`) to confirm the ordering; force it;
fix in `src/updateGateSetup.ts` by watching the registration ourselves.

Local runs: `PORT=5947 KEEP_BUILDS=<scratch>/builds-before UPDATE_ADOPTION_BROWSERS=webkit pnpm run check:update-adoption`
(builds take ~30 s; one webkit run ~1 min).
