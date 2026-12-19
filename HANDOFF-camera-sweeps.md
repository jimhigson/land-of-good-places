# HANDOFF — camera sweeps (first person + doors)

Branch `feat/camera-sweeps`. Ticket: Jim, 19 Dec 2026 — every switch into or
out of first person glides (as the Skyride, #958), and every door sweeps in
close on her walking through it, and out again on the far side.

## Findings
- First-person rides wired in `Game.ts` (`rideCamera`, iris wipe): train,
  ferris wheel, Skyride's no-boarding-shot path. Rail Race and the slide are
  chase cams (not first person); the slide's boarding is itself a change of
  space behind an iris. Tortoise ride never changes camera.
- `RideGlide` (`core/rideGlide.ts`) is the one glide. `Game.glideHome` was a
  second hand-written copy of it; folded into the shared sweep.
- Doors: `world/SpaceManager.ts` is the one owner of changing space. Every
  building calls `changeTo` / `changeToFurnished`. Door walks now go through
  `SpaceManager.throughDoor` / `changeToFurnished(..., 'door')`, which ask
  `InteriorControls.throughDoor` (Game) — optional, falls back to the iris.
- Spooky House is a curtain mini-game (`MiniGameHost`), not a space. Shops
  are inside the castle (panels), so the castle door covers them.

## Plan / state
1. Shared sweep in Game built on RideGlide — first-person rides in/out.
2. Door sweep: camera eases in (IsoCamera shot override + zoom) while she
   walks on into the door; the iris closes late over the close-up, opens on
   the close-up the other side with her walking in; camera eases back.

## Done (pushed)
- `Game.sweepView` / `advanceSweep`: one clocked RideGlide move; train, ferris
  (in; out when the car is at the foot), Skyride's no-shot boarding, and the
  slide's `glideHome` all use it. Pauses while `revealHold` holds (ferris car
  warm-up). Rail Race, slide boarding, let-go, ferris quit-in-the-sky: wipe.
- `SpaceManager.throughDoor` + `changeToFurnished(..., 'door')`; door bands of
  castle, hotel (front, suite/corridor doors), library, reptile house, arcade.
- `Game.throughDoor`: IsoCamera shot override + zoom (`doorPose`), walk on via
  `TapNavigator.walkFor(..., quiet)`, iris starts DOOR_IN - IRIS_CLOSE later,
  `irisWipe`'s new `onOpening` starts the walk in + ease out.
- `Game.intoBooth`: curtain booths (Spooky House etc.) close in first; out on
  `miniGames.frozen` falling edge, she turns and walks out.
- check:camera-framing door rise now measured against `cameraFocusLift(zoom)`.
- tsc 0, typecheck:test 0, check:flat-primitives 0, vite build 0 (run niced:
  the shared lock was held 40+ min by someone's check:hotel).

## Next
- Headless captures (preview :5876, scripts in scratchpad/cs/door.mjs).
- Targeted checks: exits, hotel, camera-framing, map-indoors. Then PR.
