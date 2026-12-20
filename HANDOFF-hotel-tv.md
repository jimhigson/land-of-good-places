# HANDOFF — hotel TV (feat/hotel-tv)

Jim, 20 Dec 2026: sit on a sofa in the suite and watch a large TV; three shows
(axolotl documentary, park tour with secret teasers, Keeb-Kerb adventure);
`/hotel-tv` deep link lands her sitting.

## Decisions
- TV corner in the lounge's **east half** (empty since the 19 Dec 1.5x growth):
  big TV on a low bench against the hall partition's south face (z = 1.7, face
  1.9, 2.2 m tall — TV must stay under 2.2), sofa facing it (spin PI).
  The kid is 2.12 m tall (KID_HEIGHT), so the TV is ~3.3 m wide.
- The old little cabinet telly + sofa at the west end are left alone (raise in PR).
- Sitting: `beginRide(holder)` + `setRidePose` + `ridePosture = 'listening'`
  (library cushion precedent), root at SOFA_SEAT_TOP - KID_HIP_HEIGHT so feet dangle.
- Camera: `Game.sweepView(tvCamera, null, RIDE_SWEEP_SECONDS)` (RideGlide), back
  with `sweepView(null, null, …)`.
- Shows render into a WebGLRenderTarget on the game renderer from `Game.draw`
  (hook `hotel.renderTv(renderer)`), throttled; screen = MeshBasicMaterial(map=rt).
- TV code lives in `src/world/hotel/tv/` (hotel lazy chunk; may only import boot
  modules — `check:boot-chunk`). Keep interior.ts edits tiny: the wardrobe agent
  is editing that file too.
- Keeb-Kerb's body is a lazy part: `KEEB_KERB_PET_BODY` in art/models/pets.ts.

## State
- [ ] slice 1: TV, sofa, sit, axolotl show, /hotel-tv, PR
- [ ] park tour
- [ ] Keeb-Kerb show
