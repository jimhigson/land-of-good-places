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

- Park tour (`tv/parkTourShow.ts`): Game's `ParkView` (sky + cull for the tour
  camera, render, restore). The garden is detached from the graph while she
  is indoors (`DrawnSpaces`), so `World.update` shows it while
  `SuiteTv.showsPark` (park tour on, or its poster not yet drawn). Lit by the
  hotel's own rig (directional + hemisphere), so no light-state churn.
  Teasers per place with an unfound `SECRETS` entry (map in the file).
- Keeb-Kerb (`tv/keebKerbShow.ts`): `createPet('keebKerb')` — the hotel loads
  `LAZY_BODIES` before furnishing, so the body is there. Never import the
  arcade minigame modules from the hotel chunk.
- `TvShow.posterAt`: the moment the remote's picture is taken.

## Verify recipe
- Dev server `vite --port 5894 --strictPort`; scripts in the agent scratchpad
  `hotel-tv-agent/` (`probe.mjs`, `film.mjs <port> /hotel-tv <prefix> w h <show> <times>`,
  `sitstand.mjs`, `tour3.mjs`). The shared scratchpad `shots/` gets wiped by
  other agents — use `hotel-tv-agent/`. Preview build takes ~19 s to sit her
  at /hotel-tv — wait for `.tv-remote[data-shown=true]`, not the splash.
- Screenshots published on `qa-screenshots` under `hotel-tv/`.

## State
- [x] slice 1: TV, sofa, sit, axolotl show, /hotel-tv
- [x] park tour
- [x] Keeb-Kerb show
- [x] PR #997 opened (body: scratchpad `hotel-tv-agent/pr-body.md`)
- [x] remote fits phones both ways (390x844, 844x390)
- [ ] preview URL from the PR comment; full check:hotel result; CI green
