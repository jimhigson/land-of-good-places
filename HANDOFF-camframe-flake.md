# HANDOFF: #852, check:served-camera-framing-iphone "Execution context was destroyed"

Branch fix/camera-framing-navigation off main c5fffc36. Worktree .claude/worktrees/camframe-flake.
Rule: root-cause and remove, no retry (flake = failure).

## Facts so far
- Seen once in ~9 local full checks (#820 at 2af80503); CI never. The iphone run printed only "drag down, then
  walk", and the drags go down, up, left, right, so it threw in the "drag up" iteration. #852's text says reframe(),
  which is wrong.
- Not a vite file-change reload: vite logs "page reload <file>" for those (seen in another session's log), and the
  failing log has none. No optimizer "reloading" line either.
- The game cannot navigate in dev on its own: version poll gated to PROD, SW off in dev, start-again reload only for a
  remembered seed (check pins ?seed=), ParkUnavailableScreen is boot-only, no anchors or forms on the play screen.
- Pull-to-refresh is ruled out: body has touch-action: none and overscroll-behavior: none, and headless Mac has no PTR.
- Silent path left: vite's client reloads on ANY close of its HMR websocket (ping, then location.reload(), logging
  "[vite] server connection lost" only to the page console, which the check never captured).
- Instrumentation commit: pageTrail in check-camera-framing.mts (console, framenavigated, CDP
  Page.frameRequestedNavigation/frameStartedNavigating, Network.webSocket*), dumped on a screen's throw.

## Next
- Reproduce with the trail on: loop CHECK_CAMERA_FRAMING_ONLY=iphone (parts drag first, then full), stop at first
  throw, read the trail.

## Control on the trail (passed)
- A temporary `location.reload()` after "drag down" (CF_CONTROL_RELOAD, never committed): the throw printed the trail
  with the HMR websocket opening and "[vite] connected." at boot, every drag step, then "navigation requested:
  reload, currentTab" and "navigation started: reload". So a script reload is named. Log: scratch cf-control.log.
- Reproduction loop: scratch bridge-slot/cf-loop.sh <runs> <parts|all> <tag> (iphone, stops at first throw).
- #820 was handed to the coordinator at dde33bff (CI green) before this started.
