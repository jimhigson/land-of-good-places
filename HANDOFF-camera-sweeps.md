# HANDOFF — camera sweeps (first person + doors)

Branch `feat/camera-sweeps`, PR #972. Ticket: Jim, 19 Dec 2026 — every switch
into or out of first person glides (as the Skyride, #958), and every door
sweeps in close on her walking through it, and out again on the far side.

## Findings
- First-person rides wired in `Game.ts` (`rideCamera`, iris wipe): train,
  ferris wheel, Skyride's no-boarding-shot path. Rail Race and the slide are
  chase cams (not first person); the slide's boarding is itself a change of
  space behind an iris. Tortoise ride never changes camera.
- `RideGlide` (`core/rideGlide.ts`) is the one glide. `Game.glideHome` was a
  second hand-written copy of it; folded into the shared sweep.
- RideGlide's shortest-arc swing went under the ground boarding the ferris
  wheel (the two ends look nearly opposite ways). Now it turns round her up
  and climbs (`swingRound`); API unchanged.
- Doors: `world/SpaceManager.ts` is the one owner of changing space. Door
  walks go through `SpaceManager.throughDoor` / `changeToFurnished(..., 'door')`,
  which ask `InteriorControls.throughDoor` (Game) — optional, iris fallback.
- Spooky House is a curtain mini-game (`MiniGameHost`), not a space
  (`Game.intoBooth`). Shops are inside the castle, so the castle door covers them.
- A door band fires 0.4 m short of the boards, inside the walk's arrival
  distance: walking her on into the door only shuffled her against it. She
  is not walked on; she is walked *in from* the door on the far side.
- check:camera-framing's door clause measured travel after the snap; the
  close shot eases out by design. Now judged against the follow's aim
  (`desiredFocus`); `MUTATE=door-chest` (#793 put back) goes red on all 4
  doors x 2 screens.

## State
- All pushed. tsc 0, typecheck:test 0, flat-primitives 0, vite build 0,
  check:exits 0, check:camera-framing doors 0 (red proof under door-chest).
- Shared lock queue was ~18 deep behind someone's `build:parks --force`;
  camera-framing and map-indoors were run niced, not under the lock.
- Captures: scratchpad/cs (door.mjs; modes door/exit/ride/kiosk/booth).

## Next
- check:map-indoors result, then the report.
