# HANDOFF — hotel TV (feat/hotel-tv)

Jim, 20 Dec 2026: sit on a sofa in the suite and watch a large TV; three shows
(axolotl documentary, park tour with secret teasers, Keeb-Kerb adventure);
`/hotel-tv` deep link lands her sitting.

## Decisions
- TV corner in the lounge's **east half** (empty since the 19 Dec 1.5x growth):
  TV (2.9 m screen, top 2.15 m, under the 2.2 m partition) on a 0.3 m bench
  against the hall partition's lounge face; 3.2 m sofa 4.4 m away facing it
  (spin PI); a mint rug under both. Constants: `tv/SuiteTv.ts` top.
- Placed with `HotelProps.place` (`drawn: tv.solids` = bench + bezel; sofa via
  `sofaPlan`), which enforces doorway clearance at build time.
- The old little cabinet telly + sofa at the west end are left alone (raise in PR).
- Sitting: `beginRide(holder)` + `setRidePose` + `ridePosture = 'listening'`
  (library cushion precedent), root at SOFA_SEAT_TOP - KID_HIP_HEIGHT.
  Companion `beside` on the next cushion (a free pet stood in front of her eyes).
- Camera = **her eyes** (over-the-shoulder tried: hat took a third of the
  frame, name label sat on the picture). `sweepView(cam, 'to')` in,
  `sweepView(null, 'from')` out; deep link cuts and hides her.
- Picture: one RT flagged `isXRRenderTarget` + sRGB + RGBA8 so three tone-maps
  and encodes exactly as for the screen; screen is a raw ShaderMaterial passing
  bytes through. Drawn at 24 fps from `Game.draw` via `hotel.renderTv`.
  Shows warm with `compileAsync` before first draw. Posters read back to dataURL.
- Get up: remote x, tap anywhere (Game onTap), move, jump.
- `/hotel-tv` -> `Hotel.requestEnterTv` -> `HotelInterior.enterTv`.
- TV code in `src/world/hotel/tv/` (hotel lazy chunk; boot modules only).
  interior.ts edits are tiny (wardrobe agent edits it too).
- Keeb-Kerb's body is a lazy part: `KEEB_KERB_PET_BODY` in art/models/pets.ts.

## Verify recipe
- Dev server `vite --port 5894 --strictPort`; scripts in the agent scratchpad
  (`probe.mjs`, `film.mjs`, `sitstand.mjs`). Preview build takes ~19 s to sit
  her at /hotel-tv — screenshot after that, not after the splash.

## State
- [x] slice 1: TV, sofa, sit, axolotl show, /hotel-tv (pushed; check:hotel run)
- [ ] PR opened
- [ ] park tour
- [ ] Keeb-Kerb show
