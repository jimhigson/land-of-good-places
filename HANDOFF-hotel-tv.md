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
- [x] preview for 7355bac checked at /hotel-tv (HTTP 200, sat at the telly)
- [ ] CI green. Run on 7355bac (50657436302), mine vs main's:
  - MINE, fixed in 2fcef93: check:flat-primitives, 7 sites in tv/ (flat-ok: the
    shows are their own flat scenes; the hotel is its own flat space).
  - MINE, fixed in d73be14: check:coplanar NEW bigTv|hotel.wall (bench ink hull
    in the partition's face: 0.02 whisker = 0.02 outline) and WORSE sofa|sofa
    (arms ran through the backrest; now stop at its face — every hotel sofa,
    so their sofa|sofa baseline entries go LOOSE: delete what the check names).
    sweepCoplanar on one sofa: 4 pairs -> 0; old TV z reproduces CI's 1.05 m².
  - MINE (coverage), d73be14: check:exits enumerates every teleportTo;
    arriveAndSit's is now driven (the /hotel-tv block after /hotel-cafe).
  - check:exits ran out of shard 3's clock (23m29s in it) — it runs ~20 min on
    every branch; watch whether mine is slower.
  - MAIN's, on every branch's run today, not this PR: shard 2 ball-pit kick,
    shard 4 check:hotel (kitten 0.63 m frame; #605 toy.star#3 across a suite
    partition), shard 6 check:nav-frame, shard 17 map-indoors Reptile House,
    shard 19 walk/dash times, coplanar castle.mall stickerPet NEW + suite
    artwork|sconce LOOSE. A main-reds agent is on them (scratchpad/main-reds).
- Pushes after 7355bac got NO CI at all: the PR conflicted with main in
  Game.ts (#994's claimTap beside my TV stand-up tap). Rebased onto main
  608b960 (kept both: TV stand-up first, then claimTap); CI run 50665647798.
  A PR whose pushes show no runs: check `gh pr view --json mergeable` first.
- check:exits once ran ~7 min slower than other branches between the castle
  lift and the Rail Race; measured per zone (a local timing hack, since
  reverted): the telly sofa is 2.1 s, so that was runner noise. Shard 3 runs
  check:exits near its 26 min budget on every branch.
- NO FORCE-PUSH on this project (coordinator, 20 Dec): bring main in with
  `git merge origin/main`, never rebase a pushed branch. (Two force-pushes were
  made before this was known: 9ca0004->d653f15, ce470ad->a5f57c6.)
- Locked runs on ce470ad (== a5f57c6 minus #999/#1000 pet models):
  flat-primitives OK; coplanar OK (deleted the 10 sofa LOOSE entries it named);
  check:exits: every SuiteTv placement driven (beginRide x2, teleportTo x1,
  endRide x2), /hotel-tv link sat + let go + walked out; the telly sofa costs
  2.1 s of check:exits, the suite 18 s (the park is 857 s) — its only reds are
  the hot air balloon companion clause (main's). check:hotel: only the 16
  wardrobe pillars (main's, #989).
- CI on a5f57c6 (run 50672827531): coplanar, procgen, walk reach, swept bus,
  parks green. Red, all main's (seen on other branches on the same main):
  shard 1 typecheck:test (test/library/faces-on-heads.test.ts:103, #999),
  2 pet-slide (art/pet-clothes too), 3 balloon companion, 4 wardrobe pillars,
  6 nav-frame castle mall, 11 claw-machine wild pet, 16 camera-framing,
  17 map-indoors Reptile House, 19 walk/dash times.
- Preview a5f57c6 /hotel-tv: 200, sat + stood up, shots 07/08 on qa-screenshots.
- [ ] when main is green: `git merge origin/main`, push, CI, fresh preview.

## Round 3 — 3D remote + pets watching (branch feat/hotel-tv-shows, PR #1006) — resumed 21 Dec

Jim's asks (via coordinator): (1) the channel interface is a **3D remote in her
hand**, three picture buttons (+ a red off button), tapped in the world, keys
1/2/3, HIGHLIGHT rainbow; (2) **her pets sit in front of the telly, in view
below the screen, hop on punchlines, not obscuring it too much**.

### Done and pushed
- `src/art/models/tvRemote.ts`: chunky remote; pictures painted into each
  button's own top-face UV texture (axolotl, ferris wheel, Keeb-Kerb face,
  power symbol — the round button's texture turned -90° for the cylinder cap);
  big invisible hit boxes per slot (`HIT_REACH` 7 cm past the edges).
- `SuiteTv.ts` rewritten round it: remote parented to `player.model.leftArm`
  (appears on the view's right), placed each frame on her fist (`holdRemote`),
  face tipped `tilt` toward the view; taps raycast `TvWatch.tap` (Game routes
  taps there while watching; a miss does nothing); hover via `TvWatch.hover`
  + `Selection.deps.pointsAtOther` for the pointer cursor; press = dip +
  rainbow swell (`animateButtons`); red button stands her up after 0.22 s;
  `InputSystem.keyJustPressed('Digit1'..)`. Rainbow shells
  (`buildHighlightShell`, scale 2) on current/hovered/pressed buttons.
- HTML remote gone: `src/ui/TvRemote.ts` → `src/ui/TvSubtitles.ts`
  (subtitles only; under the framed content if room, else on the picture's
  bottom); its CSS removed from `style.css`.
- `ModelFade` `keep` option + `WatchFade` roots `{root, keep}`: she and her
  balloons dissolve, **her left hand ('hand-l') and the remote stay whole**;
  pets are no longer faded (parade.group dropped from the fade).
- Cue marks: `TvShow.takeCue()` + `CueMarks` (shows.ts); axolotls
  `LINE_CUES`, tour `BIG_LINES`/"!" lines, Keeb-Kerb `BEAT_CUES` (at a fraction
  through each gag beat). `Parade.cheerPetsAtPlaces(kind)`: staggered hops
  (`CHEER_STAGGER` 0.14 + jitter) on 'big', `rejoice()` on 'small'.
- Pets sent with `sendPetsToTable(places)` (places now take `bowl: false` →
  no eating head-dip), re-sent every frame after `PETS_COME_AFTER` 0.3 s;
  called back in `leave()`. Holder companion is `'not a ride'`.
- Parade fix: a pet waiting in her backpack that is sent to a place now pops
  out at the place (`Parade.ts`, the `place` branch) — the /hotel-tv deep link
  left the pet in the backpack forever.
- `posterAt` and all poster code removed.

### The finding that blocks the literal brief
**Pets are as tall as her eyes.** RiPika in the line: skull top 1.41 m, ear
tips 1.69 m (scale ~1.0); her eye on the sofa is 1.44 m; the screen's bottom
is 0.43 m (TV top 2.15 m is capped by the 2.2 m partition behind it). So a pet
sat anywhere between her and the telly has its head at the horizon of her
view, i.e. over the lower half of the picture, unless the view is >3.9 m up
or the pet is within ~1 m of her (then it fills the frame). Tried and seen
(scratch shots): pet in front of the bench → covers the middle third
(c-land); bench raised to 0.72 → still ~45% and the TV pokes 0.37 m over the
partition (reverted); pets close + raised view → pet dominates the frame and
the remote drops out of view (v2).

### Round 3b — Jim's two answers (21 Dec), RESUMED
1. **Pets in front of the telly, real size, ≤ ~10% of the picture sitting and
   ≤ ~20% at the top of a hop**, measured on screen.
2. **"old tv: yes, remove it"** — done (3c18caba8): the cabinet set, the sofa
   turned to face it, their solids/keep-outs, `createHotelTv` and
   `paintTvScreen`. Rug, Game Boy table and planters stay. Nothing else was
   placed relative to them (grep: pet beds are in the bedrooms; no sconce or
   probe references; coplanar baseline has no `hotel.tv`/sofa entries).

### Layout now (folded into named constants in `SuiteTv.ts`)
- View: her eyes + `VIEW_RISE` (1.1 m), set back `viewBack(aspect)` — 0.6 m on a
  window ≤ 0.5 wide-over-tall, 2.2 m on one ≥ 1.6, lerp between. The fit's
  lens is clamped to 6°..100° (`MIN/MAX_TAN_HALF`); without it a frame point
  far to the side flung portrait to fov 140°+.
- Row: `PET_ROW_AHEAD` 2.0 m in front of her eyes, centre-out in line order,
  spaced by each pet's **solid radius** (`Parade.petBodyRadii`) + `PET_GAP`
  0.1 (`petRowOffsets`); laid out again only when the line changes.
  A fixed 0.95 m spacing let RiPika walk up onto the teddy (radii are
  0.54–0.86 m) and stand 0.56 m up over a third of the picture.
- Cheer hop `CHEER_HOP` 0.22 m (her copycat hop stays 0.42): `hop(delay,
  height)` + `cheerPetsAtPlaces(kind, hopHeight)`.
- Remote `REMOTE_SCALE` 1.5, `REMOTE_GRIP` 0.12, arm `WATCH_REMOTE_ARM_Z` 0.2
  (was 0.4; 0.4 put it square over a small middle pet, ≤ 0 broke portrait).
- Framing: glass + remote + the floor under each pet, clamped to the telly's
  width (so a long row never shrinks the telly; on a phone upright the outer
  pets run off the sides).

### Instrument (scratch, `live21/cover.mjs`)
Renders the scene through the telly camera twice with an override white
material and a private layer: the glass alone, then the parade members at
their places alone; coverage = glass∩pets / glass, in drawing-buffer pixels.
Control printed first: glass area > 0 and a pet-free pass covers 0. Hop: wraps
`parade.cheerPetsAtPlaces`, waits for the **show's own** next 'big' cue, and
samples every frame for 90 frames (max). `?pets=N` grants N companions.

### Measured (a8ef81b43, VIEW_RISE 1.1, FIT_ROUNDS 40) — sit max / hop peak, % of the picture
| Window | 1 pet | 2 | 3 | 5 |
|---|---|---|---|---|
| 1280×720 | 3.2 / 11.4 | 3.2 / 15.1 | 1.7 / 8.5 | 3.9 / 12.3 |
| 844×390 | 3.2 / 11.3 | 3.2 / 12.7 | 1.7 / 7.1 | 3.9 / 12.1 |
| 390×844 | 0 / 2.8 | 0 / 2.4 | 0 / 0.4 | 0 / 2.7 |
Jim's limits 10 / 20. Controls: glass 208259 / 61027 / 64469 px, pet-free 0.
Remote driven (`live21/interact.mjs`): hover, tap, keys, miss, off, pets
back — all ok at 1280×720 (3 pets), 844×390 (5), 390×844 (3).

### Round 3c — Jim on the preview (21 Dec): "make it black pls, and in portrait mode"
- Remote rebuilt (`art/models/tvRemote.ts`, 5d787ee58): black
  (`PALETTE.remoteBlack`), upright, held by its bottom end and tipped up at
  the telly; red power at the top, then axolotls / park tour / Keeb-Kerb
  stacked (channels 1-3), bare grip below. `SuiteTv.holdRemote` places it
  from `REMOTE_HAND` (her fist in the remote's own frame).
- Buttons on screen: ~45 px upright phone, ~35 px sideways; tap bands run
  well past the remote's sides.
- Coverage re-measured, all within 10/20: worst 3.9 sit / 13.0 hop
  (table in the PR body). Remote drive all ok at three sizes.
- Main merged (5ec853446: #1013, #1014, #1011, #1020).
- check:update-keeps-place was red on main since #1013 (its B patch looked
  for `at: 10.8`; the partition now reads `SUITE_MIDDLE_EAST_PARTITION_X`).
  Fixed here (a0fc19a3e): the patch names the new line, moves only the wall.

### Next step
1. Locked check:hotel + check:update-keeps-place (`live21/locked-r6.log`,
   `r6-*.log`) — expect the wardrobe pillars gone (#1004 via #1013).
2. Preview `/hotel-tv?pets=3` → shots (`live21/preview-shots.mjs`) →
   qa-screenshots 34-37 → PR body → coordinator.
3. Kill dev server (pid in `live21/vite.pid`).
