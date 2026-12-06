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

## ROOT CAUSE (6 Dec, 00:10)
- `pmset -g log`: 5 Dec 20:53:29 the Mac went onto battery (unplugged), 20:54:38 "Display is turned off" (lid closed;
  it woke at 21:15:53 "due to ... lid"). The iphone page's context was destroyed in that same second (Chrome for Testing
  died 20:54:39 = the check's browser.close() after the throw). None of my 22 loop runs crossed a display-off (on AC,
  display on), which is why the loop never reproduced it. `pmset displaysleepnow` alone did NOT reproduce it (probe:
  display off 00:04:39 to 00:05:03, page untouched), so the lid/clamshell event is what dropped the socket.
- By elimination the reload is vite's client: on any close of its HMR socket it pings and calls location.reload()
  (logging only to the page console); every server-sent reload is logged server-side and none was; the game cannot
  navigate in dev without a press; PWA registerSW is a no-op stub in dev; three/workbox-window never reload.
- Deterministic red on the unfixed check (CHECK_CAMERA_FRAMING_PARTS=drag, iphone), scratch cf-touch.sh:
  * touch vite.config.ts as "drag down" ends: trail "[vite] server connection lost. Polling for restart..." ->
    websocket closed -> "navigation requested: reload" -> "Execution context was destroyed" (same spot as 5 Dec).
  * touch index.html: vite "page reload index.html" -> reload -> same throw.
- Fix: scripts/lib/devServerSocket.mts holdDevServerSocket(context): Playwright routeWebSocket mocks vite's HMR socket
  (pathname '/', has token), sends {type:'connected'}, never connects to the server. boot() calls it before newPage and
  throws unless exactly 1 socket was held for the page. Page warnings/errors now go to stderr (vite used to forward
  them over the socket).
- Green with the fix: both touches -> all four drags pass, check rc 0. Guard red: matcher '/moved' -> "0 dev-server
  sockets were held for this page, not 1 ...".
- The same exposure exists in every check run under with-dev-server (20 package scripts, 23 browser scripts, no shared
  launcher). 5 Dec 19:05 another session's check-keeb-kerb-browser died the same way from a file change. Follow-up.

## 6 Dec: coordinator — fix all served checks in this PR, not as a follow-up
- scripts/lib/devServerSocket.mts now exports launchServedBrowser(type, launchOptions): wraps browser.newContext
  (browser.newPage goes through it) and context.newPage, so every page gets page.routeWebSocket on vite's HMR socket
  (pathname '/', has token), answered {type:'connected'}, never joined to the server. Forwarded console
  (vite:forward-console over the socket) is printed to stderr as vite would have.
- Guard lives in with-dev-server: per command it sets SERVED_SOCKET_LEDGER; the lib writes `client <page>` per
  /@vite/client request and `held <page>` per held socket; socketLedgerComplaints fails the command unless every
  page held exactly one per document, and fails a command that opened no page through the launcher. Prints
  "vite's socket held in all N page(s), one for each of their M document(s)" on every run.
- All 15 served scripts converted (chromium/webkit.launch -> launchServedBrowser); camera-framing's own guard removed.
- Finding: touching vite.config.ts mid map-indoors, WITH the hold, still failed: the restart window broke a lazy
  import in flight ("a room failed to load ... Failed to fetch dynamically imported module castleInterior.ts"),
  then a 180 s timeout. Next: serve without watching under the harness (server.watch null), so no edit can restart
  the server or swap modules mid-check. Red worktree for proofs: .claude/worktrees/camframe-red at main 068cb0d0.
- 5e93e0e8 pushed (hold + guard). Proofs, touch vite.config.ts mid-run (scratch served-touch.sh; logs served-touch-*.log):
  * keeb-kerb, after "level 1: finished by keyboard": main 068cb0d0 rc 1 "Execution context was destroyed";
    5e93e0e8 rc 0, server restarted, 6 pages / 6 documents held.
  * claw-machine, after its first "ok": main rc 1 "no game.world.arcade.clawMachine" (fresh boot after reload);
    5e93e0e8 rc 0, 2 pages / 4 documents held.
  * walking could not show red: main passed the same touch (it survives a reload at that moment).
  * Guard red on menu-reach: matcher '/moved' -> 4 pages "1 document(s) but 0 socket(s) were held"; menu-reach
    launching with chromium.launch -> "no page of the dev server was opened through launchServedBrowser".
- No-watch: with-dev-server spawns vite with SERVED_CHECKS_NO_WATCH=1; vite.config.ts sets server.watch null then.
  map-indoors touched at room load: 5e93e0e8 rc 1 (restart window, "a room failed to load", 180 s timeout);
  with no-watch rc 0, no restart at all.
