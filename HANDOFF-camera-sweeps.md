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
