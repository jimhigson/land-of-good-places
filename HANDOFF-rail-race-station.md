# Handoff — Rail Race station (platform + back-and-forth stairs over the wall)

Branch `feat/rail-race-station`, worktree `.claude/worktrees/rail-race-station`.
Engineer, Opus. Jim, 16 Dec 2026: *"like the sky cruiser, the rail race needs a
platform and stairs leading up to it (over the park wall) modelled in blender,
probably with 50% or 100% more stairs this time, and with the entrance stall at
the bottom of the stairs."*

## Findings (measured, seed 0 unless said)

- The race ring's centre line is 6.5 m outside the edge; the race ring's inner
  cart edge is ~1 m outside it, at rail height. So anything at platform height
  must stay **inside the edge line**. The park-edge leash (`Garden.ts`
  `parkEdgeLeash`, 30 m tall, inner face on the edge line) already stops her
  ever leaving the park — the stairs cannot be a way out.
- Rails stand 4.3–10.8 m over the ground at the edge, across all 16 parks.
- No room in today's parks: within ±20 m of the booth on seed 0 the strip
  inside the wall carries a path (2–4 m in) and the railway (1–8 m in). So the
  station needs its own plot in the layout, and **all 16 parks re-solve**.
- A seed-0 solve on main (park-file-probe `write`, restart 4) took 3 min 42 s.
- Sky Cruiser branch (#933) has no boarding walk yet, and plans to edit
  `parks/*.json` by script (raise its station) — conflict with this branch's
  re-solve: whichever merges second re-solves/re-runs. Boarding here stays
  the booth's own (no walk up the stairs to board).

- **Lean**: a point h up at plan radius r leans ~h·r/R out in plan (R 220),
  so a 9 m-high platform at r 50 reads ~2 m past the edge in world (x, z).
  Measure "inside the park" at a point's foot down its own up (ground ray).
  The first seed-0 accept rejected restart 2 on this (instrument bug, fixed).
- **Plan shortfall**: the drawing's metres run along the planet; 9 m of
  station covers up to 1.3 m less plan at r 110. The placer now solves the
  tower so the platform end's foot is on the edge line; the plot allows the
  slide (`STATION_PLAN_SHORTFALL`, `STATION_SLIDE`); bridge reach now 9.0 m.
- Machine load ~55 on 14 cores: a seed-0 accept attempt took 52 min and one
  speculative restart hit the 1800 s probe timeout and killed build:parks.
  Use LGP_RESTART_LANES=1 (default) and/or LGP_PARK_TIMEOUT_MS.

## Plan

1. `src/world/railRace/stationDimensions.ts` — one owner of the station's
   numbers; the Blender script reads them with `ts_const`.
2. `art/blend/rail_race_station_build.py` + `_export.py` →
   `src/art/assets/railRaceStation.glb` → `pack:rail-race-station`.
3. Layout: new plot `railRaceStation` (nearEdge), booth `near` it, on its park
   side. Arch station anchored on the station's bearing. LAYOUT_VERSION bump.
4. World: build the station on its plot, tower centre a fixed distance from the
   edge, bridge from the tower top over the wall to the edge line; mirrored so
   the first flight's foot is on the booth's side. Solids from the drawing.
5. Invariant in `test/procgen/invariants.ts`.
6. `LGP_SOLVE_ALL=1 pnpm run build:parks`, commit `parks/`.

## State (17 Dec, after main's two follow-ups)

- **Booth squarely in front of the first step** (75f5da140). Not one constant:
  an edge-distance band cannot say "in front" (the station's own edge distance
  varies 0.5 m and the ring 1 m), so `ManifestEntry.near` gained
  `inwardWithin` (degrees round the target's inward normal; drawn inside the
  arc, validated). Booth uses 10 degrees (`BOOTH_INWARD_WITHIN_DEGREES`). The
  inward normal's one owner is `edgeInwardAt` in `boundary.ts` (solver and
  station placer both ask it). Invariant clause 4: the line straight out from
  the first step crosses the booth's drawn footprint, and the whole booth is
  in front of the foot. Control: on the old restart-4 park it went red
  ("5.2 m to one side … reaches 4.2 m back past the foot").
- **parks/0.json = seed 0 restart 0** (02527fa94), solved at 75f5da140 in the
  snapshot worktree `.claude/worktrees/rail-race-station-solve` under
  park-solve.lock. All 18 Rail Race invariants pass on it (camera framing too).
  Station on the east edge, tower (68.84, -9.36), booth (63.3, -3.4).
- **Tower fade**: #934 (fix/building-occlusion-fade) not merged, so its 5 code
  commits are cherry-picked as ONE commit 7345ceb8b (src diff identical to
  #934's; its handoff left out) — **drop that commit in the rebase once #934
  lands**. ff268a2f9: `RailRace.station` + one registration in `Game.ts`
  (`buildingOccluder(this.world.railRace.station)`). Works at the stair foot
  (opacity 0.35). Finding for #934: the capsule is as wide as the station
  across the picture (radius 5.02 m on the old seed 0, bridge + lean), so it
  also fades with her 10 m from the tower in plain view (-30, 50) — a
  property of `buildingOccluder`'s round capsule, not of the registration.
- Gate (check + test:procgen) queued on check.lock; `gate.sh` now checks the
  PUSHED branch head in `.claude/worktrees/rail-race-station-gate`.
- Local server: vite 127.0.0.1:7493, node PID 93898, left running.
  Foot: http://127.0.0.1:7493/spawn?pos=66.43,-5.8&facing=146&seed=0
  Platform: http://127.0.0.1:7493/spawn?pos=76.45,-5.2,-14.36&facing=133&seed=0
- Cleanup at the end: remove worktrees `-solve` and `-gate`; delete `_*.mts`.

## State (17 Dec, booth removed — supersedes the booth notes above)

Jim, 17 Dec: *"just walking up the steps and onto the platform should provide
a 'ride it' option. Same for rail race if it has one."* (posted on #932)

- 9a0232be0: booth gone — `stall.railRacer` manifest entry, `inwardWithin`
  (parkLayout.ts back to main's), booth constants in stationPlot.ts, stall
  tables (stallPlacement, boothFootprint, stalls, interact DEFAULT_VERBS).
  Exit node `exit-railRace` = lawn 1.5 m in front of the first flight
  (`railRaceStationArrival`), planned by `planExit` in procgen plan.ts.
- 827d39a7f: `RailRace.interactZones()` — one `pressZone` 'railRace:platform'
  at `railRaceStationPlatform()` (deck height), standRadius 2, only while
  phase 'waiting' and not riding. Game wires `onPlatformPress` →
  `miniGames.enter('railRacer')`. `arrive()` → `endRide(platform)`; exit
  crowd at RAIL_RACE_PLAN.exitX/Z. `/rail-race` unchanged (boardRide by id).
- a031c4c06: invariants — `railRacePromptIsOnThePlatform` (new),
  `railRaceExitFitsTheParty` (rivals only, at the stair foot),
  `railRaceStationStairsMeetThePath` (booth clauses → exit node on the line
  out from the first step, 0–2.5 m in front). Spur-stretch hook defaults to
  `exit-railRace`.
- Full gate cancelled (coordinator: check.lock queue 8 h; CI is the gate).
  Targeted only: tsc 0, tsc:test 0, check:flat-primitives 0.
- Seed 0 re-solve queued: `seed0c-chain.sh` under park-solve.lock, solve
  worktree detached at a031c4c06, log `chain0c.log`, park `seed0c-r$r.json`.
  Then: install parks/0.json + manifest line, run the rail-race invariants
  on seed 0, check:exits, browser climb + prompt screenshot.
- Left alone: `src/ui/parkMapArt.ts` `railRacer: drawCoaster` (map is off
  limits — the icon simply has no stall to draw now); `parkWarp.ts` 225.

### Seed 0 re-solve, 17 Dec afternoon

- Restart 4 (67460e544, still in parks/0.json) fails ONE invariant: "the Rail
  Race camera frames the ride as its rig promises" (17.8 m ahead vs 20.25;
  portrait 23.3 vs 26.9). The arch is at the station's bearing and landed on
  a hairpin. Park acceptance does not ask this (#895); main's precedent (#909)
  is to re-solve the park. Worth a planner refusal later (station plot on a
  hairpin) — not done.
- Restart 5 failed the station's no-intruders clause: a fairy pole inside the
  tower. Cause: the path now runs into the station plot (to the stair foot),
  and poles had no plot rule. Fixed in 1c87682da (poles keep out of the
  station plot). Chain restarted at that sha: `seed0e-chain.sh`, log
  `chain0e.log`, gate = all 18 Rail Race invariants via `rrs-probe.mts`.
- check:exits on restart 4: exit 0; Rail Race ridden to its end (189 s game)
  and set down on the platform cleanly.
- Browser (restart 4, 127.0.0.1:7493): foot shows no chip and E does nothing;
  real-physics climb reaches the platform (8.39 m); chip "The Rail Race!" in
  reach; E → riding, level select. Race-to-end not seen in the browser:
  swiftshader frames are capped (MAX_FRAME_DELTA), game time runs slow.
- **Parks 1–15 are all rejected by CI** ("no entry 'railRaceStation' in the
  manifest"): every park must re-solve for this branch's new plot. Not done —
  the Sky Cruiser booth removal will change the layout again, so one re-solve
  of all 16 after both is cheaper. **Coordinator, 17 Dec: do NOT re-solve
  1–15 here; all 16 re-solve once on a combined branch after Jim approves
  the layout PRs (ferris booth, spooky house, both stations). Red parks on
  #932 are expected until then.**
- **parks/0.json = seed 0 restart 5 at 1c87682da** (87ec75b79): all 18 Rail
  Race invariants pass. Station tower (19.86, 52.01), stair-foot exit
  (21.24, 47.37), platform (19.85, -1.20, 61.94), facing 3.06 rad.

### Final state, 17 Dec evening

- 122b5058c: `InteractZone.standY` (+ `standYOf`) — the prompt's stand is the
  stair foot on the lawn (exit node), reach (`reachX/reachZ`, `y`) on the
  platform. Found by check:park on seed 0: the walk lattice (one floor a cell)
  cannot climb the switchback, so a tap/map walk to the platform stopped
  2.3 m short. Now a tap on the prompt walks her to the foot; she climbs.
- Seed 0 restart 5: vitest seed-0 133/133 (exit 0); check:park 0 (26/26);
  check:tap-spacing (LGP_SEED=0) 0 — its default seed 5 is a rejected park
  here, like 1–15; check:flat-primitives 0; check:cycle-tdz 0; tsc 0;
  typecheck:test 0.
- Browser (headless swiftshader, `_prompt.mts`, all on restart 5): foot no
  chip / E nothing; tap from 8 m walks to the foot (0.41 m); climb to 8.39 m;
  chip + E → level select; race ends at 189 s game, she is back on the
  platform 0.00 m with the chip offered again; /rail-race boards.
- Links (dev server 127.0.0.1:7493, node PID 93898):
  platform http://127.0.0.1:7493/spawn?pos=19.85,-1.20,61.94&facing=175&seed=0
  foot     http://127.0.0.1:7493/spawn?pos=21.24,47.37&facing=343&seed=0
  race     http://127.0.0.1:7493/rail-race?seed=0


## Jim's feedback, 17 Dec night: outline, platform to the track, prompt at the top

*"model is ok but the whole thing getting outlines is too much, when climbing
the stairs need to lead to a platform that actually joins onto the track with
no gap, like the sky ride, and this needs to be able to join the ride only
when at the top of the stairs, without the whole thing getting outlined."*

- 6f39bf5d3 **outline**: the zone has no `highlight`; the fallback rainbow ring
  (`PLATFORM_RING_RADIUS` 1.2) on the deck is the HIGHLIGHT RULE's answer.
- 92a26e91e **platform to the track**: Blender bridge ends on the edge line
  (9.0 m), platform from there out over the wall (`STATION_TRACK_REACH`), open
  at the track; 9 nodes. `railRaceStationPier` (station.ts, the one owner) fits
  it per park — stretched to `STATION_CART_GAP` 0.2 m from a cart on walk-past
  lane 0, lifted level with its rail, bridge ramped (`stationFitMatrix`).
  Seed 0: reach 4.46, lift 0.64. Leash moved to `parkEdgeLeash.ts`;
  `openParkEdge` cuts it to the deck's slab across the platform; undrawn
  `PARK_EDGE_SOLID` pen walls (sides + far end). Platform nodes hidden while
  the race ring is active (`shownAlone` declared). No footprint change: the
  plot is sized off the tower only, so no re-solve.
- 92e068ae7 **planner**: `railRaceBars` refuses a pier the platform cannot
  stretch/ramp to (re-chooses the station plot) and a platform inside the duck
  bars' window (`OPENING_RUN`/`CLOSING_RUN`, next arch station).
- Invariant `railRaceStationStairsMeetThePath`: bridge foot within the edge;
  platform end 0.20 m from a cart on lane 0, rail 0.00 m over the deck; her
  body held 32 of 32 pushes (walk + jump). **Control**: end wall removed → 14
  of 32 escape; side walls removed → 10 of 32 (jumping) — `rrs-control.mts`.
- Browser (headless, 7493, seed 0): scripted straight walks up all five
  flights, bridge, platform, end — prompt first offered at the edge line
  (bridge's last stride), never on the stairs or below; no highlight shells.
  Shots: scratchpad `rrs-platform-end.png`, `rrs-side-a.png`, `rrs-side-b.png`.
- ba1243a28 **check:solids clause 7**: a push at 73°, 10 m up ends on the
  platform, past the edge; `onRailRaceStationPlatform` (station.ts) exempts
  it and says so on stderr. Control (end wall removed, scratch worktree):
  red, "73° at 10 m up: her middle -9.03 m from the edge".
- Seed 0, after the change: tsc 0, typecheck:test 0, check:park 0,
  check:exits 0, check:tap-spacing 0, check:solids 0, check:boundary-wall
  `--one` 0 (the all-parks run dies on stale seed 2, expected), vitest
  seed-0 133/133. Rebased onto main b64475b7c (script set unchanged + 2 ours).
- Links: foot http://127.0.0.1:7493/spawn?pos=21.24,47.37&facing=343&seed=0
  platform http://127.0.0.1:7493/spawn?pos=19.57,-1.47,65.43&facing=355&seed=0

## Jim's feedback, 17 Dec late: no fade underfoot, stairs ×2 wide, ramps

*"the stairs go transparent even when the player is climbing them ... too
narrow ... make wider by double ... model them for physics as slopes instead,
and just render stairs"*. Worktree `rail-race-station-wide`.

- **Fade**: the station fades per part — a level each (flight + landing +
  railings), bridge, platform, frame — and `railRaceStationCarries`
  (station.ts) keeps the part she stands on from fading
  (`SightlineOccluder.carries`, FoliageFade.ts; Game.ts registers
  `railRace.stationFadeParts()`).
- **Width**: `STATION_LANE_WIDTH` 1.8 → 3.6. The doubled tower's plot could
  not be placed at a 9 m bridge (nearEdge band 1.48–1.98 m < the 2.5 m
  clearance), so `STATION_EDGE_REACH` 9.0 → 10.5 (band 2.74–3.24).
- **Ramps**: `src/physics/stairRamp.ts`, `stairRampCollider(R, {drawn, foot,
  top})` → a convex hull over the drawn flight plus its foot line (one tread
  out, floor height) and top nose line; `worldVerticesOf(object)`. The flights
  are `RAIL_RACE_STATION_FLIGHTS` (measured off the meshes). Railings, landings
  etc. stay solid as drawn.
- **Coplanar** (56a399b1d): the node split let `check:coplanar` compare faces
  that used to share a mesh: 24 NEW station keys rejected every restart.
  Remember the ink outlines are back-faced shells 1.2–2 cm out, so two faces
  facing each other across a ~0.2–3 cm gap also read as coplanar. Fixed in
  the build script (no doubled uprights, rails stop against uprights, posts
  4 cm proud and a bar above the top rail, legs wholly under the platform 10 cm
  back from the edge line). Seed 0 sweep: 0 station seams. Instrument:
  scratchpad `rrs_seams.py` (Blender, authored frame).
- Before-walk: 7.12 s game time foot → top landing; station faded in 33 of 88
  climbing samples.
- Seed 0 re-solved: accepted at restart 37 (546844743), all 18 Rail Race
  invariants pass. Rebased onto main 4448be245 (d48e8115e): FoliageFade now
  has main's `hides` (drawn-triangle test) AND our `carries`; #934's occluder
  taken from main; check chain identical to main's, plus our two blend/pack
  scripts. Seed 0 still accepted as checked in after the rebase.
- 7493 worktree reset to the pushed branch; Jim's server (PID 93898) serves it
  (the walk sees the doubled stairs and `carries`).
- Walk (headless, 7493, seed 0, foot link
  `/spawn?pos=22.71,52.62&facing=323&seed=0`), scratchpad `rrs-walk.mjs`:
  same route as before (LANE_X 0.9) foot → top landing **7.29 s** vs **7.12 s**
  before — within one sample (0.42 s game time; headless runs at the 1/12 s
  frame clamp, so a 120 fps step stutter cannot show here). Fade: part under
  her faded in **0 of 87** climbing samples; control: some part carried her in
  87 of 87; parts above her still fade (level 5 in 15 samples).
- Ramp probe (`rrs-ramp-probe.mjs`): mid-tread ground on flight 1 is
  +0.098 m over each authored tread top (design +0.085), smooth over all 9.
  Control: landing 1 middle reads 1.667 vs 1.70 — its flat top is a chord
  under the 220 m sphere (predicted 0.032 m). So the ramp is within ~2 cm of
  the drawn nose line.
- Screenshot: scratchpad `after-mid-climb.png`.

## Round 3 — deeper landings, smooth soffit (17 Dec)

Jim: *"the small landings between flights need to be about twice as deep
too"* and *"the bottom of stairs being step-shaped is wasteful - they can be
smooth"*. The nav-link idea was dropped (another engineer is making the walk
planner handle multi-height generically). Leave tap-to-walk alone and keep
`stairRampCollider`.

- `STATION_LANDING_DEPTH` 1.9 → 3.8 (stationDimensions.ts, the one owner).
  Tower 10.56 m deep. The plot then failed at a 10.5 m bridge (band 1.30–1.80),
  so `STATION_EDGE_REACH` 10.5 → 12.3 (band 2.81–3.31; scratchpad
  `rrs-plot.mts` prints it). Commit 8f21ba1e9.
- Soffit (4ba86c582): each flight is one closed solid, `flight_profile()`.
  Treads go on top. Flights 1–2 go down to FOOTING; flights 3–5 have one flat
  sloped underside `soffit_at()` that runs parallel to the nose line,
  STEP_UNDER below it. Headroom check: 3.050 m. 22 nodes, 2 844 triangles,
  143 KB. Manifold, and no new coplanar seams (`rrs_seams.py`).
- Seed 0 re-solved under park-solve.lock: accepted at restart 14. No station
  node appears in any rejected restart's log. Commit a43243266.
- Work was on `wip/rail-race-station-deep-landings` (worktree
  `rail-race-station-deep`) and then fast-forwarded onto feat/rail-race-station.
- Walk (7493, seed 0, foot `/spawn?pos=-25.16,50.55&facing=1&seed=0`): climb
  8.78 s; faded under her 0 of 112. Screenshot: scratchpad `deep-mid-climb.png`.
- **Fade fix** (0d5f1a1c1, c5284ce46). Coordinator: on landing 3 the level above
  was drawn solid across her head. Cause: `buildingOccluder`'s capsule axis is
  set back from the front wall (it was meant to keep the castle solid while she
  is on its doormat) and FoliageFade asked the capsule *before* `hides`. With
  her under level 5, the capsule said no (axis 4.5 m behind her) while `hides`
  said yes. Now `hides`, when given, decides instead of the capsule; the
  set-back is gone; `hides` rejects on a segment-vs-box test first (worst case
  0.16 ms for 18 k triangles). That exposed the level she climbs onto easing
  back from 0.48 under her feet, so a part that `carries` her now snaps solid.
  Re-walk: level 5 at 0.27 at the spot; faded under her 0 of 146 (control 146
  of 146). Screenshot: scratchpad `fade2-mid-climb.png`. Instruments: scratchpad
  `rrs-hide-probe.mjs` and `rrs-capsule-probe.mjs`.
- check:flat-primitives was red in CI (shard 1) on round 1's station code:
  three authored-frame y reads, now marked flat-ok (552a8cfac).
- PR CI is otherwise red because parks 1–15 have no `railRaceStation` manifest
  entry. They are left for the combined re-solve, as instructed.

## Round 4 — the Rail Race button walks her up (18 Dec)

Jim: *"clicking the rail race button no longer works - the player runs down
the stairs and doesn't enter the race. they should run up to the top of the
stairs and enter the race."* The zone's stand was the stair foot, which is
outside the prompt's reach, so the walked press never landed.

- Merged `feat/multilevel-paths` (PR #944, 106c3cc; not on main yet) at
  5e75b227a. Clean merge.
- 8b552c4e4: the stand is now the platform (`standX/Y/Z` = `this.platform`).
  Selection's `COMMIT_TIMEOUT` 12 → 60 s; it's only a backstop, since the
  navigator owns stuck walks. check:park routes a zone with a `standY` to that
  floor and needs the route to end there (it prints "N of them on a raised
  floor"). The prompt invariant now asks for a platform stand within reach.
- Harness traps (scratchpad `rrs-press.mjs`):
  - Game time stalls about 14 s after load (warm-up), so wait for elapsed > 3.
  - A Cute-o-dex reveal ("New! Dust cloud") pauses the park as she sets off;
    click it away. Before I found this it looked like the walk stalled at the
    flight-1 foot.
  - From the stair foot the platform is off screen (at 640x400), so the
    script presses through `selection.commitZone`, the same call the map's tap
    makes.
- Proved on 7493 (seed 0, headless, until the race started): from the stair
  foot (map-style `commitZone`) the race started 3.7 s after the press; from
  the top landing (on-screen tap, then the chip) 3.8 s; from the platform
  1.6 s. Shot: scratchpad `press-foot-arriving.png`.
- Checks (LGP_SEED=0) all pass: tsc, typecheck:test, check:park, check:exits,
  check:tap-spacing, check:walk-reach, check:nav-frame, seed-0 vitest 133/133.
  check:park control: stand +3 m over the deck → "ends 3.0 m off the floor".
- check:nav-frame was red before the merge too (restart 14's layout): the
  "far, 80 m" tap landed inside the arcade's wall, its route ended in the
  coin-door band, and the next tap was taken in. 47fe312de re-aims a tap whose
  route ends in a garden door band (turned 45°) and says so on stderr.
- Not fixed (finding): a Cute-o-dex reveal mid-walk drops the walked press
  (Selection clears `pending` while blocked), so she arrives and doesn't board.
- Fixed (276f810c3): Selection no longer drops a walked press while something
  has the screen (Cute-o-dex, shop, book, pause…); it resolves when the
  screen is hers again. Fresh profile, stair foot, no warm-up (WARM=0 in
  `rrs-press.mjs`), with the "Dust cloud" reveal mid-walk: old code arrived
  and didn't ride (control); fixed code started the race 4.5 s after the
  press. tsc, check:tap-spacing, check:labels, check:exits and check:library
  all pass.
- Pending: re-merge feat/multilevel-paths when the coordinator gives its new
  head (taps on roofs reach the deck below).

## 18 Dec: coplanar seam + junction check at placement

- **Seam (5bf582146).** check:coplanar's NEW `posts | railings-5`, A 0.0273 m²
  at 7.3 mm on combined seeds 0/2/3: the top drop rail
  (`rail_across(part, inner - RAIL_IN, -edge, -POST/2, ...)`) had its corner
  upright 15 mm proud of the corner post's back face (z -1.565 vs -1.55), so
  the ink shells (0.02 / 0.012) were 7 mm apart. It only counts where that
  face meets the eye, so it showed at some station yaws and not on this
  branch's seed 0. Rail now centred on the posts' back faces (`inner - POST/2`).
  Proof: scratchpad `zz-rrs-cop.mts` (seed 0, station turned 0/90/180/270
  about its own up, `sweepCoplanar` at the default band): old model 7.31 mm
  A 0.0273 at 180 and 270 (control); new model 0 pairs at every yaw.
  Blender `rrs_seams.py` now takes SHELLS=1 (simulated ink shells).
- **Junction (45adaeab9).** `railRaceStationSiteRefusal(x, z)` in station.ts
  (the pier on an arch-less walk-past ring); the layout's `validate` asks it
  of every candidate station plot, so "track runs N m over the top landing"
  no longer costs a restart. Solve-rate seeds 0-3 before/after: see below.
- Solve-rate, seeds 0-3, `build:parks --force`, 4 lanes, 20 min cap
  (scratchpad `rrs-solve-capped.mjs`, logs `solve-before.log`, `solve-after.log`):
  - before (5bf582146): seed 0 none in r0-7, seed 1 none in r0-5, seed 2 none
    in r0-8, seed 3 accepted r0. The junction refusal led 16 of 20 build
    rejections and was listed in 17.
  - after (45adaeab9): seed 0 accepted r3, seed 1 none in r0-4, seed 2 none in
    r0-5, seed 3 none in r0-5. The junction refusal: in 0 rejections. Now
    leading: railRaceBars "no lane rotation leaves every duck bar a legal
    slot" and "platform meets the track N m past the arch … among the duck
    bars", the train route, and "entry railRaceStation drew no legal candidate"
    (108 of 180 mid-band sites round seed 0's edge fail the junction).
  - So 1 of 4 within the cap either way; the refusal is gone, the solve-rate
    is not better on this sample. Seed 0's r3 park is `seed0-after-r3.json`
    in the scratchpad, NOT installed (parks/0.json stays restart 14).

## 18 Dec pm: site, arch and duck bars decided at placement (303284962, ecd5908e2)

- Coordinator: combined has multilevel; do NOT re-merge it.
- The "no lane rotation" / "platform among the duck bars" refusals came in
  runs of 121 (every arch station), then an unwind into the layout that
  replayed cruiser + train. Bar legality is a pure function of where the arch
  stands on the ring (hills are phased by absolute arc length), ~0.7 s each.
- `procgen/world/railRace/plan.ts`: arch stations on one 0.75 m grid
  (`archAtIndex`); `archBarsAt` memoises bar legality per grid station;
  `platformAmongBars` is the one owner of the platform's clear-run rule (the
  plan's refusal asks it); `archFeetRefusedBy` the one owner of the feet
  keep-offs; the arch search counts a station clear only if its feet are clear
  AND it serves (platform out of the bars, bars legal); `railRaceSiteRefusal`
  (pier + a serving, feet-clear station from that bearing, with the plots
  placed so far and the candidate's own plot) is asked by the layout's
  `validate`.
- `drawCandidate`: a nearEdge plot (only the Rail Race station, here and on
  combined) is drawn in its edge band by bisection on the bearing.
- Smoke (seed 1, 60 mid-band sites): 23 serve, the rest refused by the
  junction; ~1 s a site with the memo. check:cycle-tdz 0, tsc 0.
- Measuring seeds 1-3, 2 lanes, 20 min caps, `park-solve-rr.lock`
  (scratchpad `rr-measure.sh`, logs `rr-before-*.log`, `rr-after-*.log`).
- Result, seeds 1/2/3, 2 lanes, 20 min each, machine loaded (combined's
  4-lane solve alongside):
  - before (ae97e9ee9): 0/3 accepted; 6 restarts finished, all rejected;
    the top refusal in 5 of 6 was the station's own ("no lane rotation"
    18-92x, "platform among the duck bars" 29-32x, "railRaceStation drew no
    legal candidate" 7x).
  - after (ecd5908e2): 0/3 accepted; 2 restarts finished. Seed 1 r0 ran out
    of steps on cruiser + train (14x each, no station refusal in the top);
    seed 3 r0 solved through and was rejected only by checks (railway-fence
    paving invariant + check:castle-towers); seed 2 none finished.
  - Restarts were slower (991 s vs 189-792 s) but not from this code: the
    whole-ring site sweep (240 bearings, cold memo) costs 38.6 s; every site
    past the junction check serves (94/94).
