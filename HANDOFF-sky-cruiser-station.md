# HANDOFF — Sky Cruiser station (raised platform, switchback stairs, booth)

Branch `feat/sky-cruiser-station`, worktree `.claude/worktrees/sky-cruiser-station`.
Engineer, reports to "main". Dev server: my own vite on port 6731 (`--strictPort`);
kill by PID (see scratchpad `vite.pid`). Headless playwright-core + swiftshader only.

## Ask (Jim, 16 Dec 2026)
Real coaster station modelled in Blender: raised platform, back-and-forth staircase,
booth at the bottom; she walks up the stairs to board; NPCs ride when she isn't;
everything solid.

## Findings
- The kid is 2.12 m tall (KID_HEIGHT), radius 0.62, step-up 0.62. The station track
  sat at 1.1 m (STATION_HEIGHT) — her hip. A switchback for 1.1 m is two of her
  steps, so the station track is RAISED (to 3.0 m) rather than building at 1.1 m.
- Raising without re-solving: precedent `scripts/recarve-cruiser-window.mts` edits
  stored profiles + pylons and restamps the manifest. Station carve is
  `h = S(1-e) + raw*e`, so a new S shifts each control by dS*(1-e_station)*e_castle.
- Station poses: candidates side x shift x end, chosen clear of solids and paths.
  Recorded as built decision `cruiserStation`; for checked-in parks the choice is
  made against the finished hydrated world by a one-off script.
- Lap is 52-110 s, so idle NPC laps must not make her wait a whole lap.

## Decisions from main (17 Dec)
- Place the station as an ordinary manifest PLOT pinned near the stall (Rail Race
  precedent: `railRaceStation` plot, booth `near` it, on feat/rail-race-station).
  Layout solver backtracks on plots; paths/scenery keep off plots. Castle-carve
  refusal only if the plot cannot express it.
- Full re-solve LAST: after model + boarding + NPCs; fetch+merge origin/main first.
- Send the first-slice preview as soon as the station stands on seed 5 or 8.

## Plan / state
1. [x] dimensions leaf `src/world/coaster/cruiserStationDimensions.ts` (owns STATION_HEIGHT)
2. [x] station planner `procgen/world/coaster/station.ts`, geometry `cruiserStation.ts`,
   adapter `stationWorld.ts`, built decision `cruiserStation`.
3. [x] Blender build/export/pack (`art/blend/cruiser_station_*.py`, GLB 161.5 KB)
4. [x] in game: `stationBuild.ts` builds + solids it; cart stops at the deck. NB the
   file is NOT `CruiserStation.ts` — macOS is case-insensitive and that name
   clobbers `cruiserStation.ts`.
5. [x] boarding walk `stationWalk.ts` (up from booth, down to foot), NPC idle laps
   (2 kids, 7 s dwell, cart hurries home at 20 m/s when she asks).
6. [x] PLOT (commit 05dd82195): manifest plot `cruiserStation` near castle 24-32, booth
   near plot, LAYOUT_VERSION 7; start poses = station frame turned about the plot
   (`stationSpots`), filtered by the foot-ground rule; castle level run kept
   `STATION_CLEAR_OF_CASTLE` from the stop (`satisfies`); invariant
   `skyCruiserBoardsFromItsStation`. ALL CHECKED-IN PARKS ARE STALE until re-solve.
   - Why not seeds 5/8 on the old parks: the stairs' foot is 0.38-0.6 m below the
     base there (over her 0.62 step with a 0.25 riser), so no old park fits.
   - The one-off raise/place scripts are deleted (superseded by the re-solve).
7. [ ] fresh-solve seed 8 ONLY, under the shared lock (main, 17 Dec: load 59, four agents
   solving): `LGP_SEEDS=8 lockf /private/tmp/claude-501/s/721454580087/scratchpad/park-solve.lock pnpm run build:parks -- --force`.
   Diagnose one attempt with `LGP_SEED=8 LGP_PARK_RESTART=0 lockf <lock> node ... scripts/park-attempt.mts`.
   First unlocked try: restart 0 "rejected by build" (crash) in 339 s — suspected the
   planner refusing a stop whose stairs faced away from the booth; fixed by
   `walkToTheStairsRefusal` in the start-pose filter (9416f4efa). Then test
   boarding/NPC (`scratch/ride-harness.mts`, `scratch/climb.mts` with control), push,
   preview `/spawn?pos=..&facing=..&seed=8`, screenshot -> main.
   - 17 Dec 01:40: queued as `scratchpad/cruiser-seed8.sh` under the lock (lockf PID 77607,
     log `scratchpad/solve8.log`). Kill by PID if restarts keep refusing for a cruiser reason.
   - SWITCHED TO SEED 5 before it started (same script, same log name): 5 is
     `CANONICAL_PARK_SEED`, so `pnpm run check` (which runs on the canonical park) and a
     localhost root with no `?seed=` both exercise the station. Pin links `&seed=5`.
   - The booth is now the modelled ticket kiosk (`cruiserTicketBoothProp` in
     `minigames/stalls.ts`), and her pets ride up the stairs in her backpack.
7b. [ ] PREVIEW IS GATED: ci.yml's PR preview `needs: [parks]` (every park accepted), so
   no Cloudflare preview until the combined re-solve. Main (17 Dec): send a LOCALHOST link
   on my own port pinned `&seed=8` with screenshots of station, walk up and NPC laps;
   leave that server running and report its PID. Do NOT touch the CI preview gating.
7c. Main (17 Dec): every full `pnpm run check` and `pnpm run test:procgen` runs under
   `lockf /private/tmp/claude-501/s/721454580087/scratchpad/check.lock <cmd>` (one at a time
   on the machine); park solves stay on park-solve.lock.
   - 08:50: chained `scratchpad/cruiser-after-solve.sh` (PID 96341): waits for solve lockf
     77607, then if `seed 5 exit 0` runs `scratchpad/cruiser-checks.sh` under check.lock
     (check -> `cruiser-check.log`, test:procgen -> `cruiser-procgen.log`, verdicts in
     `cruiser-gate.log`). Queue at 08:47: seed-4 solve holds park-solve.lock (90-min cap),
     five checks queued on check.lock.
   - 09:20-09:35, seed 5 restart 0 diagnosed under the lock (`scratchpad/cruiser-attempt5.sh`):
     (a) planner refused every pose — her walk from the booth's stand to the stairs went
     THROUGH THE BOOTH (counters face the camera). Fix: `boothDetour.ts` `roundTheBooth` —
     corners she rounds the booth by; one owner for stationSpots, the planner (samples every
     leg vs real solids, names the blocker) and Coaster's walk (`wayUp(..., via)`).
     (b) then built, rejected by check:coplanar (8 new pairs in my model) — fixed in the
     build script (RAIL_IN 0.09, stair posts mid-tread, booth walls uncapped); instrument:
     `scratch/coplanar-station.mts` (sweepCoplanar on the two models alone: 8 -> 0).
     (c) and "the ball pit's floor stays under the lawn" on restart 0 — left to the accept
     loop (restart 1, 2, ...); watch whether it repeats.
   - 09:36: build:parks seed 5 queued again (lockf 14216, log solve8.log), gate chain
     re-armed (PID 14256, cruiser-gate.log).
   - 09:50-10:10: plot slack 1.5 m + 9 offsets (7e29b4b18); posts sunk 10 cm (coplanar pair
     only visible once the station is turned/leant — `scratch/coplanar-posed.mts`,
     `coplanar-poses.mts`: 0 pairs over 40 poses); her walk legs committed as `walkable`
     claims before the world phase (e72d368da) — a fairy-light pole stood on the detour.
   - Verified on a hydrated seed 5 r0 file (`scratchpad/seed5-r0.json`, via
     `--import ./scratch/offer-park.mts` + `LGP_OFFER_FILE`): `scratch/ride-harness.mts` —
     NPC lap after 7 s idle, she walks round the booth and up (3.09 m), waits for the cart,
     rides, walks down to the foot (0.01 above ground). Control (booth middle) blocked.
   - The cruiser solve is the bottleneck: loops from the plot often miss the castle
     (decision-zero redraws). 10:12: build:parks seed 5 queued (lockf 33445), gate chain 33472.
   - 10:15 plot band 24-32 → 32-48 m from the castle (7cba7269e): from 24-32 almost no loop
     left the castle's level run 25 m of track short of the deck.
   - 10:45 (61d6c953a): walk legs keep r + booth wall + 5 cm off the booth (the walk claim met
     the booth's footprint claim → stalls refused skyCruiser, "decision zero exhausted");
     planner samples the walk at full PLAYER_RADIUS; cruiser booth pinned (boothPlacement
     null, check:stall-accommodate FIXED list); invariant measures the built walk at r.
   - scratch/climb.mts was measuring the cat bus: the arrival holds her (ride 'the cat bus')
     and re-poses her at the gate every frame — `if (player.riding) player.letGo()` after
     attachPlayer. Fixed: on seed5-r1 she climbs to 3.05 m on her own stick; control from the
     deck's open side peaks 0.01 m (kept off).
   - 10:46 build:parks seed 5 (3 restart lanes) queued, lockf 50013; gate chain 50038.
   - 11:15 (20cd422d7) **the station is drawn leaned + bent onto the planet** (standOnSphere
     about its origin); `stationFrame.ts` `StationFrame.drawn/flat` is the one map (matches
     the solid to 1 cm). The walk puppet now draws through it (was sinking 0.42 m into the
     bottom treads 35 m out); route.ts filter + station.ts planner share `stairFootRefusal`
     (they disagreed → restart 4 NoRoomForCruiserStation at build); the invariant finds the
     first tread where it is drawn (flat xz read the next tread up: 0.64 m for a 0.25 m step).
   - Known approximation, NOT fixed: the planner's STATION_AREAS clear-ground samples are at
     flat xz; the drawn deck leans ≤ ~0.5 m at 3 m up. The plot keeps scenery off.
   - Instruments (scratch/, hydrate with `--import ./scratch/offer-park.mts` +
     `LGP_OFFER_FILE=<scratchpad>/seed5-rN.json`): ride-harness.mts (walk legs at 0.37/0.62,
     feet vs the solid under them — worst -0.27 m = riser easing lag), climb.mts (needs
     `player.letGo()` off the cat bus), accept-on-file.mts (`ONLY=<name>` PARK_ACCEPTANCE
     on a file), foot-probe.mts.
   - 11:17 build:parks seed 5 queued again (lockf 59092), gate 59173.
   - Red proof of the walk clause (`MUTATE=walk-through-booth ONLY=boards` accept-on-file.mts
     on seed5-r6.json: booth (-15.7,-39.4), station middle (-17.1,-28.0)): BLOCKED at
     (-14.4,-38.1) (stall booth), 137 samples; unmutated: clear, 86 samples, first step 0.25 m.
   - 10:59 **seed 5 accepted at restart 2** (143 measures), committed 4a0e24b59. On it: station
     (-1.96,-30.96) mirrored, booth (7.6,-22.6), stand (9.8,-20.4), foot (2.84,-32.04).
     ride-harness: walk legs 0/65 blocked at 0.37 and 0.62, NPC lap after idle, she climbs
     to 3.01, rides, walks down to the foot. climb.mts: ON THE DECK 3.01 m; control 0.01.
   - Dev server: vite on 127.0.0.1:7843 (--strictPort), listener PID 68137 — LEFT RUNNING
     for Jim per the coordinator. Shots in scratchpad/shots/: foot-0 (station), board-2 /
     climb-0 / climb-1 / climb-2 (round the booth, up the stairs, first-person ride),
     follow-1 (NPC cart with riders leaving the deck).
   - Gate (check, then test:procgen) queued on check.lock: lockf PID 62654 → scratchpad
     cruiser-check.log / cruiser-procgen.log, exits in cruiser-gate.log.
8. [ ] NO full re-solve on this branch (main, 17 Dec): all 16 get re-solved once on a
   combined branch after Jim approves the layout changes. CI red on other seeds is expected.
9. [ ] final report

## 17 Dec, new ask: NO ticket booth (Jim, quoted on PR #933)

"I don't think the sky cruiser needs a separate tickets booth actually - just walking up the
steps and onto the platform should provide a 'ride it' option."

Plan (coordinator): remove booth model + stall + `stall.skyCruiser` plot; she climbs the stairs
herself; a "Ride!" zone on the deck beside the cart seats her and starts; `/sky-cruiser` puts her
on the platform (seated if the cart is in, else seated when it comes back); getting off leaves her
on the platform. Re-solve seed 5 under park-solve.lock. Then SendMessage main: localhost links,
screenshot of the prompt on the platform, check + test:procgen exit codes.

Design: the cruiser's exit (`exit-skyCruiser`, the path spur) becomes the station's doormat,
decided from the station plot alone (`procgen/world/coaster/stationExit.ts`) so the start-pose
filter, the planner and the paths share it; her walk from it to the stairs' foot replaces the
booth walk (claimed walkable, planner-checked, invariant-measured). StationWalk/boothDetour go.
The old gate (62654) was cancelled before it ran.

### 17 Dec progress (no-booth)
- cd5692122: booth gone (Blender nodes rebuilt headless, stall/placement/box/plot removed);
  `procgen/world/coaster/stationExit.ts` = path's end, from the plot alone (towards the
  castle, fanned); stationSpots/planner/invariant use it; `Coaster.interactZones` = "Ride!"
  on the deck (actions only while `herOnTheDeck`); press seats her (cart out: hurry+queued);
  arrive/letGo put her on the deck at STATION_DOOR facing STATION_STAIRS_TOP; NPC laps wait
  while she is on the deck; `/sky-cruiser` teleports her to the door and seats her.
  StationWalk/boothDetour deleted. Map: new `ride` kind at `coaster.stationAt()`.
- 44b58cf6a: deck's track-side railing closed (the boarding gap was a 3 m drop with no cart).
- 11:44 seed 5 solve queued under park-solve.lock (`scratchpad/cruiser-seed9.sh`, log
  `solve9.log`). Then: `scratch/deck-prompt.mts` on the new park (has controls), targeted
  checks (check:exits, check:park-map, check:stall-accommodate), screenshot of "Ride!" on the
  deck via `scratch/station-shots.mjs` on :7843 (vite PID 68137), SendMessage main.
- Coordinator 17 Dec: NO local full check/test:procgen (queue ~8 h); targeted checks only.
- 12:15 solve9: restart 2 built but was rejected by skyCruiserBoardsFromItsStation: her walk
  (path's end, local (12.2, 6.9)) slanted 0.5 m past the lower flight's outer newel. The
  filter was 0.6 r every 0.5 m with no pad on the flights' near end. Fixed (dace01a3c): full r
  every 0.1 m, skip her last r onto the tread. Pylons now keep off her walk (181f93905).
  Restart files survive in `.cache/lgp-parks/attempts/<pid>/` (copied to scratchpad
  `seed5-nb-r{2,8,9}.json`); `ONLY=boards accept-on-file.mts` reads why one failed.
- `scratch/deck-prompt.mts` on seed5-nb-r2.json: ALL OK, controls included (prompt
  only on the deck, not at the foot or on the ground under the door; press seats her; letGo
  puts her on the deck, 2.99 m; cart waits while she is on the deck; NPC lap after she
  leaves; deep link with the cart out → on the deck, seated after 18 s; with it in → at
  once; climb control from the open side peak 0.01 m).
- 12:3x solve10 queued (`cruiser-seed10.sh`, `solve10.log`). PR body/title updated.
- 12:35 solve10: seed 5 accepted at restart 2 (143 measures) → 9e0e0b356. deck-prompt.mts on
  it: ALL OK. Red proofs (accept-on-file `ONLY=boards`, on parks/5.json @ 9e0e0b356, station
  pose (-2.53, -28.86) yaw -2.52 mirrored, path's end (9.11, -36.54)): MUTATE=walk-through-station
  → BLOCKED by "sky cruiser pylon" at (-2.4, -29.0); MUTATE=ride-off-deck (zone +1 m) → "not on
  its deck: nothing under it"; unmutated: clear, "Ride!" spot -0.015 m off the deck.
- Screenshot of "Ride!" on the deck: scratchpad `shots/prompt-1.png`
  (`/spawn?pos=-1.12,1.09,-30.27&facing=14&seed=5` on :7843).
- **TODO when PR #938 (Sculta car) lands**: it adds `CART_ROWS` {front 0, back -0.7} and moves
  `cartMount` to `CART_ROWS.front`; our `NPC_RIDERS` z 0.35/-0.45 (on `cartMount`) must then
  read `CART_ROWS` (z = row − CART_ROWS.front) or they sit off the cushions. Not merged in now:
  it conflicts in Coaster.ts and ASSET_MANIFEST.md and would change seed 5's solve closure.
- Targeted checks (coordinator: no local full gate, CI is the gate) — two reds, both fixed:
  check:ground-claims did not declare `cruiserStationWalk` (added after ROAD_FEATURE, before
  `stalls` — World commits it right after the coaster); check:exits boarded the cruiser with
  0.5 s grace, but "Ride!" with the cart out queues her on the deck — it now waits for the seat
  (≤ RIDE_TO_END_SECONDS, noted every run) and counts put-downs from the seat; the no-station
  `endRide` at plan.exit is named in NOT_DRIVEN.
- check:exits then showed the cruiser's put-down moved 1.49 m (and was the park's slowest, 35 ms):
  the door (INNER_X+0.75) stood 0.56 m from the closed track-side rail, inside her 0.62 m
  put-down body. Door → middle of the deck (`STATION_WAY_UP`'s last point); moved 0.00 m, deck
  instrument ALL OK, seed 5 suite 133/133. (scratch/door-probe.mts replays the rule at the door.)
- That shifted check:exits' later state and exposed a check bug: Next day from the Rail Race
  (mid-ride) was judged by 4c as a companion step-off from "a hotel bed" (her line going to bed,
  4.16 m). Fixed in nextDayFrom (no 4c window for Next day; stderr note every run).
- New prompt shot at the door: scratchpad shots/prompt-door-1.png,
  `/spawn?pos=-0.66,1.05,-30.59&facing=14&seed=5`.

## 17 Dec, Jim's multi-car ruling (supersedes "Ride!" + one cart)
Spec, from the coordinator: CAR_COUNT=4 (one constant) on the one loop, block sections; whoever
waits on the deck (her or NPCs) gets the next car; no "Ride!" chip; NPCs (park crowd children)
walk up the stairs, wait on the deck, hop in, ride, hop out, walk down. Waiting mode + "Waiting
for the next car…" chip come from feat/platform-wait (another agent) — merge when told.
Design:
- Coaster: `cars[]` built by one `buildCar()`; per-car distance/speed/phase; motion a function of
  distance (chain const, coast by height) so a dispatch headway is kept round the loop; every move
  capped by the car ahead (`gap - CAR_SPACING`), which is the queue before the station; station
  car: arrive → unload → load (her first, if she stepped onto the deck) → dispatch after dwell when
  the car ahead is clear. letGo puts her on the deck; her car runs on empty (no snap).
- Crowd: `CruiserTrip` activity (like `TrainTrip`) + `world/coaster/service.ts` singleton;
  `Coaster.carryRiders(characters)` (like `ParkTrain.carryPassengers`) poses riders via
  NpcCharacter scripted pose (+ posture 'seated' + cart turn).

### Multi-car state (17 Dec, evening) — BUILT, pushed through 2365828f0
- Cars: f13f4eb8a (block motion, buildCar), 27f547963 (headway = lap/CAR_COUNT,
  16 s on seed 5 — they spread to 3/58/133/235 m of 271). Never two in the
  station, never nearer than 4.54 m centre to centre.
- Boarding: merged feat/platform-wait (1f9fcd571); `Coaster.platformWait` like
  `ParkTrain`'s; tryBoard wants EVERY seat 'empty' (an 'off' seat once sat her
  on a child climbing out). NPCs never claim while she waits (`mayClaim`).
  She + companion fill a car (2 seats, CART_ROWS front/back), so no NPC rides
  with her.
- Crowd: `CruiserTrip` (entities/npc/activities, budget 6, only children within
  45 m of the foot ever draw from the rng) walks to the foot; `cruiserRiders.ts`
  scripts the rest (stairs a tread at a time, 2 deck waiting spots, one child
  at a time to the car, hop over the closed rail, seated with the car's turn via
  `NpcCharacter.setScriptedSeat`, hop out, back down). One child on the stairs
  at a time; she on the flights/foot closes them; on the deck a child kept
  waiting 2 s squeezes past her.
- Instrument: scratch/cars.mts (headless, LGP_SEED=5): ALL OK — 3 whole goes,
  she seated ~11 s after reaching the deck, never 2 on the stairs, standing
  children >= 1.01 m apart, no rider in a seat not marked hers.
- check:exits waits on the deck for her seat (`waitForTheSeat`); invariant's
  "Ride!" clause is now the door-on-the-deck clause (`Coaster.doorSpot`).
- Verified at ae3694c4c: check:exits, check:crowd, check:npc-sim-lod,
  check:hud-during-rides, check:solids, check:ground-claims,
  check:cruiser-clearance all exit 0; seed-5 vitest 133/133; instrument ALL OK
  (deck hold max 2.0 s). Door clause: control green (door 0.014 m off the
  deck), MUTATE=ride-off-deck red ("door ... is not on its deck: nothing under it").
- Screenshots (headless, dev server 7843) in
  /private/tmp/claude-501/s/721454580087/scratchpad/shots/cars/ — sent to main.
- Open: PlatformWait's bubble is cut by the station roof (needs
  `{ overScenery: true }` in platformWait.ts — routed via main to its owner).
  #938 car swap when it lands (buildCar + CART_ROWS for SEAT_Z).

## Stairs as ramps (Jim, 17 Dec: "walking up stairs is slow and awkward")
- `src/physics/stairRamp.ts` brought in UNCHANGED from feat/rail-race-station (owner: Rail
  Race agent; route changes via main). `stationBuild.ts`: `cs-stairs` left out of the mesh
  solid; one `stairRampCollider` hull per flight (treads from `stationFloorAt`, down to the
  drawn stairs' buried bottom, -1 m), the landing a flat hull; `{ warped: true }` when bent.
  Upper ramp's top is the deck's DRAWN nose (`deckNose`, unwarped cs-deck vertices, +8 cm
  over the top step) — ending at FLIGHTS_Z0 left a 3 cm lip (probed).
- Instrument `scratch/climb-time.mts` (LGP_SEED=5; PROBE=1 surface under the walk lines,
  TRACE=1 per frame). MUST work in the station's own frame (`c.stationFrame.flat` +
  `stationFromWorld`): raw world y is skewed by the station's lean (~7°), it read the foot
  0.37 m under the base when it is +0.03. MUST stub `c.tryBoard = () => false`: a car in
  the station seats her at z~3.4 mid-stairs and the clock stops on the teleport.
- First "before" run was invalid: it queued on the lock and loaded the ramp code.
  Honest numbers (pre-ramp worktree at ec1cd9718 vs ramps): before 1.28 s, after 1.33 s.
  Treads were bumpy not slow: the step-up pops her ~5 cm forward every tread (10.5 m/s
  frames vs 7.35 walk, rise 3.3/5.6/6.1 jitter). Ramp: constant 7.37 m/s, rise 4.38 m/s.
- `scratch/under-flight.mts`: marches from every side + under the deck; CONTROL removes the
  ramp/landing colliders and must get under.
- Lock: checks and probes go under scratchpad `check.lock`; `park-solve.lock` is only for
  build:parks solves (main, 17 Dec). zsh does not word-split `$R`: write node out in full.
- Results on 107015e7b (seed 5): after 1.33 s (unchanged by the nose fix), probe shows the
  ramp rising into the deck top with no lip; under-flight RAMPS 0/13 under, CONTROL 4/13
  under (2.5-2.7 m below the treads); cars.mts ALL OK, numbers identical to pre-ramp;
  check:exits, check:solids, check:crowd OK; seed-5 vitest 133/133.
- Side find, filed #941 (not worked): her tap-to-walk lattice never routes onto these
  stairs, identical before and after the ramps (`scratch/nav-route.mts`, with a ground control).
- Mid-climb shot (7843): `shots/stairs/climb-1-mid-lower-flight.png` (`scratch/climb-shot.mjs`
  steers by stick in the tap-navigator's input slot; on the upper flight the roof hides her).

## Merge of main with #938's Sculta car (17 Dec, 0d1b944ee) and the deck fix (437d35d97)
- Merged origin/main (no rebase). Coaster.ts: `buildCar()` draws `createCruiserCar()` per car,
  mount at `CART_ROWS.front`; SEAT_Z = CART_ROWS; feet `CART_RIDER_DROP` under the mount (hips
  on the 0.41 cushion); her companion on her car's back cushion (`COMPANION_SEAT`); End ride
  still `letHerOff()`. Dead `toonBox` removed. wanderDriver: ball pit then cruiser (cruiser asks
  othersBusy). ASSET_MANIFEST: car 49, welcome sign 50, station 51. Check step sets compared.
- Measured (cars.mts): drawn car 2.23 m (2.2 + outline); queue never under 4.54 m centre to
  centre = 2.25 m bumper to bumper; drawn cushions 0.410 both rows; riders' hips 0.410.
- The merge shifted crowd timing and exposed a deck bug: patience let a child walk through
  ANY child, one stride at a time (hold clock resets per step) — 0.39 m overlap. Fixed in
  cruiserRiders.ts: patience for HER only and sticky per walk (`pastHer`); children wait for
  children unless mutually held. After: closest 1.01 m, ALL OK.
- Shots: shots/merge/sculta-cars-four.png (four cars queued, /view frozen), sculta-car-riders.png.

## 17 Dec, later asks (in order received) — STATUS
1. Car colours pink/yellow/green/red — DONE 8e20b8728 (CAR_PAINT list beside CAR_COUNT = its length;
   createCruiserCar(paint); yellow car sky trim, green car = PALETTE.leafDeep with pink seats, red = ART.jumperRed).
2. Roof-only fade when she is on the deck — use FoliageFade.addOccluder + GlassFade (main #934);
   register only the roof mesh; `hides` = her on that platform. NOT DONE YET (do with the rework).
3. BIG REWORK (Jim): entry platform ~2x area (PlatformWait only there, existing stairs up to it);
   exit platform other side of track with its own stairs (shared stairRampCollider); every ride
   ends on the exit side; one-way gate at the exit's way out that swings visibly; Blender build
   headless with sizes in cruiserStationDimensions.ts; NPC flow up entry, off on exit, through gate.
   Re-solve seed 5 only under park-solve.lock; checks under check.lock.
   Screenshots wanted: both platforms with cars between; her coming out through the gate; 7843 link.
4. Stairs twice as wide (flight 1.7 -> 3.4) for entry AND exit, landings to match.

5. Paths right up to both stair feet (ferris precedent) — DONE in code (cb80f6144), see below.
6. Smooth soffit under every flight (Jim: "bottom of stairs being step-shaped is wasteful") — DONE 5d070f5a1.
   (Tap-to-walk on the stairs: NOT mine, a separate multi-level planner fixes #941.)

### Rework as built (17 Dec evening)
- f1fe8ccd9 geometry: symmetric platforms x 1.2..6.4 each side (inner 1.2 because seed 5's
  track sways 0.35 m across them), flights 3.4 wide; pose CENTRED across the track
  (least/most window, push = midpoint), null pose = refusal in the planner.
- cb80f6144: Blender builds ONE side + sign + gate leaf (`cs-gate`, about its hinge); the loader
  draws the side twice (exit mirrored), roofs in their own material (GlassFade fades materials).
  stationBuild: ramps for both staircases, gate = 2 keepRigidOnSphere pivots + movingSolid
  leaves, `CruiserGate.swing`. Coaster: herOnPlatform(side), entry spot for requestBoard,
  door (put-down) on the exit platform, `swingGate` (her: herLeaving set on the exit platform
  / letHerOff, cleared once off the platform and out of `nearTheGate`; riders: `leavingAtTheGate`
  = 'descend' near it), `roofOccluders()` registered in Game.ts. Riders: board from entry,
  hop out to exit (`besideTheSeat(…, side)`), toTop by the exit lane, atTop inside the gate,
  descend = STATION_WAY_OUT; stairsBusy per side.
- Walks: `src/world/coaster/stationWalks.ts` = one owner. Grid-axis ways (straight / L / Z swung
  up to 14 m) arrive->each foot, off the station (`walkOffTheStation`), planner adds world
  checks (inPark, isClear, HEADROOM 2.4 under the track). Stored in the pose (`pose.walks`,
  built decision). route.ts stationSpots asks the geometry-only version.
- Paving: `Coaster.stationApproaches()` -> nodes `stairs-<name>-entry|exit` (kind 'exit', at
  the feet) + edges `approach-<name>-entry|exit` (flight width 3.4, last 2 points via
  StationFrame.drawn) -> `pathGraph.layStationApproaches` in World after the coaster, redraw.
  Invariant skyCruiserBoardsFromItsStation: both first steps, both walks, paving ends <=0.1 m
  from each drawn riser and >= flight width; complains if pose.walks absent (old park files).
- 5d070f5a1 soffit: `staircase()` in the build (closed surface asserted, 108 tris vs 110),
  `stationSoffitAt` in TS, ramps hull down to the soffit (open under the flights).
- dc429e3ed stairFootRefusal asks both staircases' feet (exit foot was unchecked).
- ddacdfc31 **seed 5 re-solved**, accepted restart 3 (143 measures): station (11.24,-46.53) yaw 1.855
  not mirrored; entry walk 17.4 m, exit walk 32.4 m (round the platforms' -Z end, under the track).
  Restart 0/2 died in train/slide/cruiser search budgets; restart 1 REJECTED by
  skyCruiserBoardsFromItsStation — its file kept at scratchpad/seed5-two-r1.json; probe of why
  (`ONLY=boards accept-on-file.mts`) queued under check.lock, log scratchpad/boards-r1.log.
- Known look issue: approach paving is 3.4 m wide its whole length (one edge = one width) and
  the planner checks the walk at her radius only — booths/buildings under the wider paving are
  caught only by acceptance (noDrawnPavingUnderASolid), at the cost of a restart.
- Shots DONE and sent to main (shots/rework/: 2, 3, 5, 5b, 6, 7, 7b, 8; 3b blank, camera inside
  something). scratch/rework-shots.mjs + scratch/gate-shots.mjs. Link sent:
  http://127.0.0.1:7843/spawn?pos=-2.07,-51.44&facing=70&seed=5 (end of the ride's path).
- NOW: checks; was scratch/rework-shots.mjs on 7843 -> shots/rework/ (log scratchpad/rework-shots.log);
  scratch/cars.mts updated for two platforms + gate; check chain
  scratchpad/cruiser-checks.sh (cars, exits, cruiser-clearance, solids, coplanar, collider-fit,
  ride-camera, crowd, vitest seed-5) queued under check.lock -> scratchpad/cruiser-checks/summary.txt.
- 18 Dec, checks on seed 5 (chain scratchpad/cruiser-checks/): cars ALL OK (gate opens for her,
  shuts, keeps her out going up; 5 children whole goes), cruiser-clearance, solids, coplanar,
  ride-camera, crowd, vitest seed-5 133/133 all rc=0.
  - Restart 1's rejection: exit first step 0.62 m (planner bound counted 1 riser; the ramp is 1.5
    risers over mid-first-tread) -> df0ae83ce STATION_FOOT_BELOW = min(0.62-1.5R-0.05, soffit) = 0.195.
  - check:exits RED: both cruiser put-downs "trapped" — walk-outs step only her parade, so the exit
    gate stayed shut (router never routes these stairs: #941). 77c535452: Coaster.swingGate public,
    stepped in check-exits alongside(). Re-run GREEN (exits2.log): from the exit-platform put-down
    her body reaches the way out to 0.58 / 0.38 m (was 93.6 m with the gate frozen — the control).
  - check:collider-fit RED, exposed by seed 5's new layout, NOT the station (cruiser kinds are
    warped, unmeasured): (1) stall awning box = cloth + valance, hangs up to 0.35 m under the cloth
    across its depth; measured only on the water fight booth at the rim (tilt 21deg, -73.4,32.2):
    shift 0.273. (2) train engine top -0.76 m (n=3, moving body mid-frame, side shift 0.08).
    (3) BASELINE LOOSE railway bridge 0.42 -> 0.14. Reported to main, not fixed (layout-dependent;
    the combined re-solve reshuffles every park). Probe: scratch/fit-probe.sh -> scratchpad/fit-seed5.json.


## 18 Dec, Jim's feedback: signs + voluntary boarding
Ask: ENTRANCE/EXIT signs seen from the paving at each stair foot (solid, clear of stairs/paths/gate);
NO auto-boarding — on the entry platform next to an empty car in the station, a "Ride Skyride" chip
(E + touch) and the car rainbow-highlighted; pressing boards; the offered car is held (no dispatch, no
NPC claim); NPCs still board themselves; Esc/End ride unchanged; train's PlatformWait unchanged.
Seed 5 only, no re-solve unless a sign forces one; 7843 link at the entry stair foot + screenshots.
- 18cc85661 arches: `cs-arch` (SIDE node, both sides, mirrored) = 2 posts on the lower flight's
  first tread (STATION_SIGN_POST_IN 0.3 in from each edge, STATION_SIGN_Z_IN 0.17 up the flight) +
  board y 3.6..4.2 (asserted over ramp + TALLEST_CHILD_HEIGHT in art/models/cruiserStation.ts).
  Words `cs-entrance-letters` (leafDeep) / `cs-exit-letters` (flowerRed), both built over the entry
  flight facing -Z; the exit's is SLID by -2*STATION_SIGN_ARCH.middleX (never mirrored). Inside the
  stairs' footprint => no re-solve. GLB 189.9 KB / 200.
- 11b2e8511 boarding: Coaster.interactZones (offered car: zone `skyCruiser-car`, highlight car.body,
  pressAction 'Ride Skyride'), offeredCar(), boardOffered(); mayLeave false for the offered car;
  mayClaim false while she is on the entry platform; platformRide.onPlatform = on entry && no offer,
  tryBoard = false (bubble only); requestBoard sets boardWhenIn (deep link / check:exits take the next
  car). World.interactZones includes the coaster's.
- scratch/cars.mts: offered-not-auto, rainbow+chip, held 15 s, press -> seated, bubble scenario. First
  run ALL OK (car was already in, so bubble scenario added after).
- scratch/sign-shots.mjs -> shots/signs/ (entry/exit foot via /spawn link, both arches, offer, E, Esc,
  chip click). Checks: scratchpad/cruiser-checks.sh -> scratchpad/cruiser-checks/summary.txt.
- FIRST SHOTS showed the fixed arch board edge-on/from behind on seed 5 (camera is one fixed yaw,
  CAMERA_YAW_DEGREES 45, pitch 38; station yaw varies per park). 8b910c30b: arch = posts + beam
  (cs-arch, 3.6 m); `cs-arch-board` (board 2.8 x 0.7 at 4.3 m on an 8-sided stub) + word, built about
  the arch upright, stood per side in stationBuild on a keepRigidOnSphere group turned to
  CAMERA_FACING_YAW - pose.yaw; board solid ('mesh'). Head clearance asserted over the whole turning
  disc (art/models/cruiserStation.ts). Station solids are not BUILT_SOLIDS (paving invariant ignores
  them) and walks are probed at KID_HEIGHT, so no re-solve.
- Offer shot showed the car hidden under the EXIT roof (camera looks over it on seed 5). 3c commit:
  roofOccluders capsule = both platforms; hides = on its platform || between camera and offered car
  (Coaster.overTheOffer, Ray vs roof AABB).
- Coordinator: merge origin/main (#942 lazy car chunk). b8c8e7cd0 merged; Coaster buildCar uses
  CRUISER_CAR_MODEL.loaded (type-only import of cruiserCar); ASSET_MANIFEST: main's railway = 51,
  station = 52 (refreshed). check step sets identical (167) before/after. check:boot-chunk added to
  the targeted chain.
- cars.mts on the boarding: ALL OK incl. bubble scenario (waiting true, chip 0 -> car 1.7 s later,
  offered, bubble off). sign-shots (pre-turn) verified E boards, Esc off, chip click boards.
- Shots after the turn + roof fade (shots/signs/): ENTRANCE/EXIT read from the game camera at both
  feet (ENTRANCE's E clipped by the entry roof eave from the foot); offer shot shows the rainbow on the
  car with the exit roof faded. E boards, Esc off, chip click boards (sign-shots log).
- Coordinator: merge feat/multilevel-paths (#944, 106c3cc) -> 4e5e1bf18 (clean). Tap test
  scratch/tap-stairs.mjs (real touch taps, 7843, seed 5) -> shots/tap/:
  A: tap a VISIBLE point of the entry deck from the foot -> up lower flight, landing, upper flight,
  on the entry platform in 6 s. B: from the exit platform tap the paving -> gate opens (1.0), down,
  ground in 5.75 s. FINDING: from the foot 154/238 on-screen deck points pick the ROOF (roof top is a
  floor for pickWalkablePoint via navGrid.floorBelow); a roof tap walks her to the ground under it
  (local 2.15,3.71), not up. Not fixed (tap-to-walk is #944's).
- Chain re-running on the merged head: scratchpad/cruiser-checks/summary.txt.
- Chain on merged head 3375817d5: all green except collider-fit (the same 3 known non-cruiser
  reds: stall awning seed 5 (-73.4,32.2), train engine top, railway-bridge baseline loose) and
  boot-chunk (5308 KB > 5120: the station .glb base64 ~257 KB in the boot set, new on this branch).
- 23c7c8f2d: station model is now a chunkPart (src/world/coaster/cruiserStationModel.ts), loaded
  in main.ts loadGame() with the car; eagerInteriors provides it; check-boot-chunk LAZY_MODULES
  lists it. boot-chunk ok: 5050 KB, 17 chunkParts matched. Re-run of cars/exits/clearance/
  typecheck:test/vitest seed 5/tap test: scratchpad/cruiser-checks2/summary.txt.
- Side-found: #945 (boot-chunk regex skips the car's double-quoted chunkPart name). Not worked on.

## 18 Dec, Jim: "yes, always call it Skyride"
- de47c5cb8: map label, zone label, loading line -> Skyride; '/skyride' added beside '/sky-cruiser'
  in RIDE_DEEP_LINKS; ruling in GAME_DESIGN.md (TWO coasters, item 1). docs/design/LABELS.md does
  not name the ride (untouched). Code identifiers / file names / dev-only messages unchanged.
- 9c91c9958: roof sign text SKYRIDE, rebuilt headless (blend:cruiser-station): 3928 tris,
  173.1 KB (was 4380 / 192.2 KB). Manifest updated.
- Eave vs ENTRANCE (seed 5, entry foot; scratch/eave-probe.mjs, shots/eave/): NOT a small change.
  Raising the board hides more (+0.5 m hides "EN"); 0.2 m out along the beam (its span's limit)
  barely moves it (camera looks nearly along the beam); lowering is blocked by the tallest child's
  head clearance (4.3 m is the floor). Left as is.
- Re-check: scratch/skyride-shots.mjs (/skyride boards; roof sign + prompt shots in shots/skyride/);
  targeted checks in scratchpad/skyride-checks/summary.txt.
- Stale (not in CI, not changed): scripts/check-first-entry.mts 'ride-sky-cruiser' spawns at the
  old booth (35.69,-26.62) and presses E.
