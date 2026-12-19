# Handoff: Skyride boarding and alighting camera (feat/skyride-camera)

Jim, 19 Dec 2026: zoom in on her getting on, move into first person; on
getting off, zoom in on her again and auto-walk her down the exit stairs.

## Where it lives
- `Coaster.ts`: `HerMove` ('in': walk to the deck edge beside her seat, then
  the crowd's hop in; 'out': sit 0.3 s, hop out onto the exit platform, land).
  Car held by `mayLeave` while `move.car === car`. `boardingShot` exposes
  climb/intoEyes progress for the camera; `INTO_HER_EYES_SECONDS` is the car's
  wait for the view. `onRideChange(riding, home)`; `onOut(foot | null)`.
- `core/rideGlide.ts`: glide between two cameras round her, carrying the
  framing (log-lerp of distance and frame height), not lens and distance apart.
- `Game.advanceCruiserShot`: phase A eases her own zoom in close; phase B
  glides into the ride eye; home glides out of the eye to her own camera.
  `walkOffTheCruiser` uses `TapNavigator.walkFor` (routed, no dash, hands held
  via `InputSystem.holdMovement`), restores her zoom when done.
- Let-go mid-ride still irises (no glide, no walk).

## Verify
Local only (runners swamped): `NODE_ENV=development vite build --outDir
dist-dev` so `window.game` exists, `vite preview --outDir dist-dev`, then
`scratchpad/skyride-cam/capture.mjs <url>/skyride <outprefix>` with GL=metal.
