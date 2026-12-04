# HANDOFF — Arcade placement + keychain (#791)

## RESUMED 4 Dec — state (READ FIRST)

Coordinator's orders (4 Dec): merge main (rerere off, rebuild package.json and
compare step sets), finish the suite wedge, fix tap-dash's cause without
raising the limit (stop before any engine work), leave the bench (#807/#826)
and the bridge (#820) to their owners and merge them in when they land, get
CI green apart from those, then send the head sha and a loaded `/arcade`
preview. Run everything at nice 15, one heavy job at a time.

Done:
- 8c25a28e merge origin/main (#794, #806, #798). package.json is main's 108
  steps plus mine (check:keeb-kerb, check:served-keeb-kerb): 110, compared as
  parsed sets. The arcade joins #794's map-indoors: Arcade.wayOut/leaveNow,
  World.buildingOf/leavableBuildings/openAreaOf, and the way-out invariant
  (front mesh 'ext-door-frame'). The browser check check:map-indoors has no
  arcade case yet (it enumerates its spaces by hand).
- 54ad4795 suite wedge (superseded spot, see 2fb9c69c): the west crystal cluster moves to (-11.6, -7.1) local,
  SUITE_CRYSTAL_SPOTS lives in layout.ts, petBedSlots keeps slots clear of
  the crystals, and check:hotel 3c (proven red) is added. check:hotel is OK.
  `SOLIDS_SPACES=suite` census: no wedge in 230 jumps.
- b3a4f4b5 tap-dash: the ferris deck is navStamped (an addBox flag; NavGrid
  skips walksOnto for a stamped box), so routes go round it. Control with
  the deck unstamped: seed 0 red (273.1 m in 4.42 s). Stamped: all four seeds
  green (seed 0's slowest is 4.17 s).
- 1e275092 cull-audit re-baseline (see the PR body's table). The PR body is
  updated.

- 2fb9c69c suite, second fix: CI on b3a4f4b5 was red only on shard 3,
  check:exits "off the lattice" in the suite (an exit she walks 1.48 m from
  at most, local (-10.02, -7.07)). The cluster at (-11.6, -7.1) shut the west
  end of the strip behind the bed's head (the bedside table shuts the east
  end). Reproduced locally (scratchpad exits-red-b3a4.log). The NE corner
  (-8.85, -7) was tried next and failed check:hotel probe 33 (a hop from the
  bed holds her on the bedside table's edge against the cluster and the
  partition). Final spot is the SW corner (-13.8, -2.7): check:hotel OK,
  check:exits OK (10023 exits), suite census clean (228 jumps).
  The cluster is visible: it needs a fresh screenshot.

CI on 745c46e4 (pushed 4 Dec): shard 3's check:exits is OK and the suite
census is clean; its one failure is the station bench march (0.31 m), which
the coordinator now assigns to #832 (whole-park collider and mesh fix,
replacing #807), along with the station canopy (2.74 m against 2.97 m).
Coordinator, 4 Dec: run check:solids and check:solids-park locally, since
shard 3 never reaches solids-park. A run-and-jump from (22.18, -3.34, -31.97)
leaves her wedged at /spawn?pos=23.6,-3.44,-31.7. Check main; if main is
clean, it's mine. Send the head sha once shard 3 is green apart from #832.
RESOLVED 4 Dec: CI on 745c46e4 finished. The only red is shard 3 (the
station bench march, #832) plus the Checks gate. check:solids-park locally:
- branch 745c46e4: the census wedge plus the two #832 station clauses (3 red);
- main 893e23ca: green (its seed-5 bridge is elsewhere, at (-18, 46));
- branch with #820 merged (scratch, uncommitted): the wedge clause is green
  ("no jump or walk-off of 36147"); only the two #832 clauses remain.
So the wedge is #820's (its own HANDOFF names this exact spot as its fixture).
#820 merges before #792. Scratch worktrees are removed.
Preview 745c46e: /arcade and /keeb-kerb load (headless). Screenshots are on
qa-screenshots/arcade-791/*-745c46e.png. The suite's west cluster in the SW
corner is mostly hidden behind the hall partition from the default camera
(one tip shows): a visible change for Jim's call.

CI on b3a4f4b5: shard 3 is the only red; every other shard and all 16 parks
passed (shard 4 tap-dash and the cull audit included). Shard 3 stops at
check:exits, so check:solids (the bench, #807/#826) and check:solids-park
(the bridge, #820) have not run there yet. Owned reds: the station bench
(#807/#826) and the bridge slot (check:solids-park, #820). All three PRs are
still OPEN (checked 4 Dec).

## 4 Dec, later — crystals back NW, map-indoors arcade case
- ebd8d208: the suite's west cluster is at 0.45 scale (0.87 m tall) in the
  NW corner (-14.175, -7.375), radius 0.32 (its drawn reach). Each crystal
  spot carries its own scale and radius (layout.ts SUITE_CRYSTAL_SPOTS); the
  petBedSlots clearance and check:hotel 3c read them. check:hotel passes
  (probe 33: 0 trapped, same ~ notes as before), check:exits passes (10022
  exits), and the suite census is clean (228 jumps). At 0.48 the radius
  reaches into the walls; at 0.52 the crystals go through the pet bed.
  Visibility: from the default camera the first pet bed stands in front of
  it, and two tips show through its canopy (qa-screenshots
  suite-nw-cluster-*-ebd8d208.png). That's no better than the SW corner's
  one tip; it's the coordinator's/Jim's call.
- 2c22c2fa + 546e231d: check:map-indoors has an arcade case (part rest,
  entry Game.enterArcadeSpawn). Buildings come from World.leavableBuildings.
  Proved red twice (buildingOf without the arcade; Arcade.leaveNow refusing)
  and green (rest: 7 of 7). Local run commands:
  `SERVED_CHECKS_PORT=5831 MAP_INDOORS_PART=rest pnpm run check:served-map-indoors`.
- wip/suite-crystals-791 is deleted (its tip was 51ebca54, superseded).
- #792 waits on #820 (the park wedge) and #832 slice 2 (the station items).

## 4 Dec, latest — west cluster moved to the middle bedroom, in view
- 48e4d2ed: the west cluster is full size (scale 1, radius 0.69, its drawn
  plan reach) in the MIDDLE bedroom's NW corner (-6.95, -6.95), against the
  x=-8 partition. The west bedroom has no cluster now. Nothing stands between
  it and the camera, and it's in the arrival frame (she lands at (-13.2, 0)).
  - Pet-bed slots are identical in all three bedrooms (petBedSlots(400, i));
    the nearest pet bed (-5.15, -6.81) is 0.27 m off.
  - check:hotel passes (suite probe 33: 0 trapped; ~ notes identical).
    check:exits passes (suite 623 exits, 1 with nowhere in reach, same as
    before). The suite census is clean; the only reds are the #832 bench and
    the "0 walks" filter artefact, as before. tsc and typecheck:test pass.
  - Shots: qa-screenshots arcade-791/suite-arrival-48e4d2ed.png, the -crop-
    version, and suite-middle-bedroom-48e4d2ed.png.
  - Instruments in the scratchpad: suite-vis.mjs (marker visibility map) and
    suite-cand.mjs (draws candidate clusters live, shoots the arrival frame).
- Other candidates from the vis map: the hall's north side (-5.2, -0.83) is
  visible but sits in the corridor. The lounge's north wall is visible but
  wasn't tried.

## 4 Dec — check:exits "1 with nowhere within reach" in the suite (coordinator ask)
- The one suite exit is the sweep point at local (-15.25, -7.75), world
  (-615.25, 0, 1372.25). It is 0.15 m outside the suite's west outer wall at
  its north-west corner, so it is the void beyond the wall. The put-down rule
  finds no spot within 4 m and leaves her at the point itself.
- The router's flood from her arrival doesn't reach it (nearest floor cell
  1.80 m away, inside the wall). The census shows she can't get beyond the
  walls. It was 1 before the crystal move too, so the move didn't cause it.
- All 42 such exits on seed 5 are off her floor: castle roof 7, hotel garden
  1, suite 1, Reptile House 33.
- 9c1a96a4 turns the exemption into an assertion: one on her floor fails as a
  trap. The stderr line now says all are off her floor and not walked from.
  Proved red: asking the flood at her arrival fails all 42.

## Milestones (mine)
1. [x] Draft PR #792
2. [x] Save fields: `saveFlags.keebKerbReached` (flags.ts/save.ts, only grows); keychain
   charm `keebKerbKeyring` from `KEEB_KERB_LOOK` (art/models/keychains.ts,
   `EXCLUSIVE_KEYCHAIN_KINDS`); catalogue entry `keychain.keebKerb` with `shopId: 'arcade'`.
   Charm NOT yet looked at in a browser.
3. [~] Arcade in the park: manifest entry `arcade`, anchor copy, router keep-off, cruiser
   tall obstacle, `SPACE_ARCADE` at (0,-900) r70. **Parks not yet re-solved** (see Solving).
   Invariant `aChildWalksIntoTheArcadeAndNowhereElse` written, proved red (see below).
4. [x] Exterior = Artist's arcade.glb (merged c1a693d8), baked via art/style/bake.ts
   (moved out of libraryRoomAssets) + art/models/arcadeParts.ts; door frame unbaked (paving
   invariant finds `ext-door-frame`); bulbs a/b chase (userData handle keeps them out of
   static batching). Upper colliders' heights from `arcadeExteriorExtent()` off the glb.
   Inner doors use the PLAIN outline hull (welded one fought the jamb, check:coplanar).
5. [x] Room = arcadeRoom.glb: shell baked (s/e walls collided, not drawn), 6 generic
   cabinets one bake + merged painted screens/marquees ("Soon!"/"Coming soon!"), Keeb cabinet
   own group (attract screen draws Keeb-Kerb from KEEB_KERB_LOOK, marquee = KEEB_KERB_TITLE).
   Room door-frame posts are colliders. **Room centre kept free** (Overseer: claw machine /
   prize counter may come). LAZY_MODULES has room.ts, arcadeRoomAssets.ts, arcadeRoomGlb.ts,
   minigames/keebKerb/KeebKerb.ts — proved red (static import → FAIL naming both modules).
6. [x] Award + celebration: keebKerbKeychain.ts; Game.openKeebKerbAtCabinet via
   `miniGames.openGame`; CuteODex.celebrate(KEEB_KERB_PRIZE_COPY) after curtain closes.
   test/store/keeb-kerb-keychain.test.ts proved red M1–M5. Not yet seen in a browser.
7. [x] `/arcade`, `/arcade?at=x,z&facing=`, `/arcade-door`, `/keeb-kerb` (enter at stand,
   open game after the iris).
8. [~] Checks: test/arcade/arcadeRoom.test.ts (flood + wall-across CONTROL, cabinets from 16
   bearings x2 strides) proved red M1 no keeb collider / M2 stand-out 0 / M3 no doorway; green
   19757 cells, 224/224 probes. TODO: render-budget/cull-audit rows for 'arcade'; full
   `pnpm run check`; `test:procgen` on solved parks.

## Invariant red proof (seed 5 restart 12 attempt file, layout 618f9a9f32601014)
- body east of x 0 un-collided (east wing removed, back box to x 0) → "her centre went
  3.800 m inside its solid body" at 112.5°. Green: deepest 0.000, 96/96 reached face,
  62 from beside/behind, straight-on in.
- First version was wrong: assumed front-slant walks never slide into the door; they do
  (to 52.5°). Rule now: only walks starting in front of the frame may cross.

## Solving
- Solves run in a **snapshot worktree** `.claude/worktrees/arcade-solve` (detached at the
  commit being solved). Copy `parks/<n>.json` + `parks/manifest.json` back, then validate here.
- Re-measure a rejected attempt with full first-complaints:
  `LGP_SEED=5 LGP_PARK_RESTART=12 LGP_PARK_FILE=<attempt.json> node --no-warnings --import
  ./scripts/ts-extension-resolver-register.mjs scripts/park-attempt.mts` (attempt files live in
  `.cache/lgp-parks/attempts/<pid>/` of the solve worktree while it runs).
- At ae2efb51 every restart of seed 5 failed on 3 source bugs (fixed in 342b59c4): arcade
  room counted as park (ground sphere 907 m) → parkFacts now uses
  `DrawnSpaces.interiorRoots()`; placeholder/inner-door coplanar seams; my invariant's
  head-on rule. Re-solving seed 5 at 342b59c4 (log scratchpad/arcade/solve-5c.log).

## Seed-5 restarts at 342b59c4 (arcade a tall obstacle) — config A
- 0..19 all rejected: 12 by the BUILD (0,1,2,3,5,7,8,9,11,13,16,17), the rest by seed-specific
  measures (lattice, climbable trees 20/24 vs >24, detour, bridge paving, slide legs, pegs seam).
- CORRECTION: the "~80%" below was a selected sample; the honest figure is A 12/20 = 60% build
  failure (pooled A+B 18/29 vs C 3/13). Tell the Overseer if not yet done.
- Overseer (2 Dec) asked: is the arcade's HEIGHT what fails the Sky Cruiser? Rule: a plot is a
  tall obstacle when it tops the car's underside at cruise, 6.04 m (`CRUISE_FLOOR` 6.2, #709);
  so 8–9 m would still count — only < ~6 m drops out. Measuring with one-lane probe solves
  (scratchpad/arcade/probe-restarts.sh, logs probe-{A,B,C}.log):
  A = 342b59c4 failed restarts (causes); B = 342b59c4 with `arcadeTallObstacle()` dropped
  (worktree arcade-noh, uncommitted patch); C = origin/main 951a453d (no arcade).
  Worktrees arcade-noh and arcade-main are throwaway — remove when done.
- RESULT (sent to Overseer): height is NOT the cause. A fails 0,1,2,3,5,7,8; B (no height) builds
  r0 only, fails 1–6; C (main) builds 10/12. Causes A/B: castle-crossing 2/1, 40M-step plan budget
  4/4, paving under booth 1/0, railway dead-end 0/1. The arcade's PLOT presence drives ~80% build
  failure vs ~17% on main. No height change requested.
- Seed-5 solve resumed from restart 20 in arcade-solve with an UNCOMMITTED scratch patch to
  scripts/lib/parkFiles.mts (`ARCADE_RESTART_FROM` → acceptParkInRange). Log solve-5d.log. The
  written park's acceptance log covers restarts 20+ only (0–19 rejected in solve-5c.log).

## Keeb-Kerb charm
- a6087f97: charm = `createKeebKerbFigure({ size: KEEB_KERB_CHARM_WIDTH, detail: 'low' })` from
  `minigames/keebKerb/figure.ts` (game branch). Do NOT edit `art/style/checkerSphere.ts` (the game
  branch owns a byte-for-byte copy; ask the Overseer for changes). Screenshots on qa-screenshots
  arcade-791/keeb-kerb-charm-{close,turnaround}.png. Attract screen still drawn in 2D by
  `arcadeRoomAssets.ts` drawKeebKerb from look.ts.

## Done: Keeb-Kerb restyle (Jim, 2 Dec) — see "Keeb-Kerb charm" below
- Keeb-Kerb is now a round puffy ball in yellow-and-pink checks (keeps ears, sprout, boots).
  The game engineer adds the checks to `look.ts` (two colours + a check size). When it lands on
  feat/keeb-kerb-791: merge, then make the keychain charm (`art/models/keychains.ts`
  keebKerbKeyring) AND the attract screen (`arcadeRoomAssets.ts` drawKeebKerb) draw the checks
  and the ball shape from `look.ts` — no colours of their own. Keeb-Kerb-as-a-pet is NOT mine.

## Seed 5 accepted r20 (2a066847), then the cruiser defect (2 Dec)
- r20 accepted (placement 20d8a5ce5a6adbaf; arcade (34.61, 6.9), doormat (38.19, 10.49)).
- Its boot warning "station platform is 0.0 m of track from the castle's level run" is a DEFECT:
  loop leaves the station straight into the castle; the castle run (carved after the station)
  lifts the stop: car boards 6.69 m over the ground above a deck built for 1.10 m. Screenshot
  qa-screenshots arcade-791/cruiser/seed5-r20-station-lifted-side.png. Not on main's seed 5.
- 661e4c22 invariant `skyCruiserStopsAtItsPlatform` (fact `cruiserStationBoarding`), red on
  r20: "6.69 m … platform built for 1.10 m — 5.59 m above" (1 failed | 118 passed).
- dd47c7fa solver: `boardsAtItsPlatform` added to the cruiser brief's `satisfies` (route.ts);
  `castleCarved` + `stationAlong` are the single owners shared with the profile carve.
- Re-solve: scratch worktree `arcade-solve2` (65d8b61d + ARCADE_RESTART_FROM patch),
  `ARCADE_RESTART_FROM=20 LGP_SEEDS=5`, log scratchpad/arcade/solve-5e.log. Copy parks/5.json +
  manifest back, validate here, run seed-5 invariants green, commit.
- Seed 0 solved r3 in arcade-solve at 342b59c4 (old cruiser rule) — must be validated under
  the new code before copying in.

## Screens UV (Artist fix merged 65d8b61d)
- art/arcade-building 587a7d5d merged; every screen/marquee upright, headless room shots on
  qa-screenshots arcade-791/room-uvfix/. Sent to the Overseer.

## Pet (#799 / PR #801) — NO HOOK HERE (superseded 2 Dec ~17:10)
- Jim ruled that the pet is caught wandering inside the arcade room (#801 builds it in
  src/world/arcade/wildKeebKerb.ts). Finishing the game awards the keychain ONLY, and
  `awardKeebKerbPet()` is deleted on #801. Never call it, and never merge the pet branch here.
- #801 reads these from the arcade, read-only: Arcade.roomRoot, Arcade.playerIsInside,
  layout.ts ARCADE_ORIGIN_X/Z, ARCADE_FLOOR_Y, ARCADE_ROOM_INNER_X/Z, ARCADE_CABINET_HALF_X/Z,
  slotYaw, arcadeStandSpots(); dimensions.ts ARCADE_CABINET_SLOTS, ARCADE_DOOR_HALF; shell.ts
  arcadeExitBand(); and the room's CollisionWorld. Don't rename them. arcadeStandSpots() stays the
  ONE owner of stand spots. #801 ADDED `arcadeFloorKeepOuts()` / `arcadeFloorClear()` to layout.ts on its own branch.
  It adds no solids; only the source hash moves.

## Scratch dir moved (fleet rule): scratchpad/arcade-792/ (scratchpad/arcade is a symlink to it)

## Cruiser station defect → issue #804 (Overseer chose (b))
- Main-wide: 9/16 main parks board the car in the air. Invariant 661e4c22 + predicate dd47c7fa
  REVERTED here (a6860617, f2257f21); #804's engineer takes them from history — never delete.
- PR body says seed 5 r20 boards in the air like 9 main parks; fix is #804. Whichever PR merges
  second re-solves the parks.

## Station bench / leaned platform defect → another engineer's PR (Overseer chose (b))
- check:solids is RED on #792 seed 5 r20: "station bench at (40.6, -44.4), 68° at 0.05 m: 0.31 m
  into it". Cause: Station.asPlatform walk surface is flat (surfaceY) while the deck + bench
  collider lean (solidInFrame); seat-over-walk 0.08 m here (main 0.27-0.84). Main seeds 0,3,5,10,13
  pass. Tool scratchpad/arcade-792/bench-lift.mts (copy into scripts/ to run, then delete).
- WHEN THE OVERSEER SAYS IT LANDED: merge origin/main into feat/arcade-791, re-validate parks.

## CI reds on #792 at a9372d3 (main green) — Overseer: take 1-5 (2 Dec ~19:30)
1. check:flat-primitives (shard 1): arcade lines marked flat-ok in 90d53cc5. The game's four were fixed on
   its branch (83226728), merged in 4db0bcb7.
2. check:exits (shard 3): the arcade is now driven (SPACES, release, bands, /arcade-door). DONE, green
   locally on Node 26.
3. check:library (shard 4) on seed 5 r20: 116 marches at the plinth's sides; the worst is 0.599 m into the
   stone below its top (west side, -6.6 along), against an allowance of 0.071. Find the CAUSE in the seed-5
   layout. Never touch the allowance.
   DIAGNOSED (plinth-diag.mts, walkin-diag.mts): this is not the arcade. The library's side ledge is
   plinthHalfX 9 - cellaHalfX 8.4 = 0.6 m, narrower than her 0.62 m radius, so nobody can ever stand on it.
   On #792's seed 5 the west side stands only 0.17-0.2 m proud of the ground, which is a step. So
   walkingOntoStep says 'step'. The resolver then lets her body into the thin edge capsule ('library plinth
   edge', halfWidth 0.1), but the cella wall stops her centre 0.02 m short of the plinth, so she is never
   raised. The real player rig slides along the side sunk 0.595 m into the stone, at 60 and 30 fps, walking
   and sprinting: /spawn?pos=41.5,-21.45&seed=5. It is latent on every park; main's seed-5 library
   happens to have no step-high side. Fix options sent to the Overseer: (A) the engine, where
   walkingOntoStep refuses a top with no room for her body (generic, big); or (B) library-local, where a
   step-high edge along a ledge narrower than a body is a wall to her.
   FIXED fafd69d0 (library-local): it was the 'cleared' branch (feet within JUMP_CLEARANCE_GRACE of the
   edge top let her into it; then the ground fell and she was deep, escorted slower than she walked).
   A toppedNarrow-only fix changed nothing (measured). The fix: the edge beside the cella (sides z<cellaFrontZ,
   and the back) now stands to the ring's top (plan.height) with toppedNarrow(0); the portico's edges are unchanged.
   Replays: march -0.022 m at both steps (was 0.599); real rig overlap 0.000 every frame (was 0.595-0.601).
   Second half: the residual 0.296 m at the PORTICO's west side (3.8 along) was the check's long-stride march
   sampling feet once per 0.925 m stride (stale, downhill -> 'cleared' into a 0.3 m riser). The real rig climbs that
   riser onto the portico (it is a legit step on this seed). Fixed the instrument f1ec99d1: the march passes onStep
   (feet per sub-step, as Player.update does). check:library seed 5 rc=0 (0.037 m, back east corner); armed:
   LIBRARY_CHECK_OPEN_EDGE=1 -> rc=1, 0.528 m. GAP (tell Overseer, not fixing): the march never steps up, so it
   cannot see a stepping fault like the one fafd69d0 fixed; that was proved with scratchpad rig-plinth.mts instead.
4 (cull-audit) PARTLY DONE 6d2b190e: culled the park ferris wheel (fixed hub sphere / static), ponytails
   (rigid capsules, opt-out was wrong), rail race spark pool + train smoke (LiveInstanceBounds, exact-zero
   dead, invisible when none alive). Local audit (M4, seed 5) before -> after: rail race draws 7 -> 5 (ceil 6) OK,
   sky cruiser 17 -> 15 (16) OK, park 38 -> 23, ferris 17? -> 7, slide 47 -> 32 (ceil 25) STILL RED, rail race tris
   73,554 -> 71,186 (ceil 44,146) STILL RED. No stale bounds. What is left is structural: slide = lamp posts (10 draws,
   one InstancedMesh per part spanning the park, r 91 m) + 8 static batches + ~12 partly-visible tiles; rail race
   tris = race sleepers 13.4k (frustumCulled=false; tiling breaks invariants.ts + check:tie-frame getObjectByName)
   + oversized static scatter ~19k + bush tiles. ASKED OVERSEER how to progress (ceilings are pinned to main's
   seed-5 park, which #792 replaces).
Merged origin/main (#793) 10054045: chain rebuilt from main + check:keeb-kerb, step sets compared, none missing.
   Task 5 DONE bb4742cc (railRaceRoadBounded/refusals -> 10r4, scatter control -> 10r4 / 0r3).
4. check:cull-audit (shard 11), seed 5: off-screen draws over the ceiling. rail race 7/6 draws and
   73554/44146 tris, cruiser 17/16, slide 47/25. Reduce them with REAL culling, never by raising the ceilings.
5. Live-solve tests over the 40M pieces budget: scatterDecoupling-seed12 (scatter-digest solves seed 10),
   railRaceRefusals, railRaceRoadBounded. Re-pin each the way its own comment says (measure the candidates'
   mutated solves; take the one with the fewest decision-zero redraws), and record why in each test.
6. keeb-kerb-browser's leave button: fixed on feat/keeb-kerb-791, whose head 63fff181 is merged as 4db0bcb7.
   That merge brought main's perfProbe.ts in, so the park source hash is now c7d48d6f. CI re-validates the
   parks; no re-solve is needed.
- Claw machine in the middle of the arcade room (#825): a NEW engineer and the Artist build it, on a branch
  off this one. When they ask, tell them the room's free floor and keep-outs; don't build it yourself.
  arcadeFloorKeepOuts() is on #801.
- ONE HEAVY JOB AT A TIME: the Mac is overloaded. Run local checks on Node 26:
  PATH=/Users/jim/.local/share/fnm/node-versions/v26.5.0/installation/bin:$PATH (check:node needs >= 26).

## REFOCUS (Overseer, 2 Dec ~16:40) — READ FIRST
Target: #792 green on ITS OWN CI. That means the seed-5 check:solids-park plus the 'Park n still accepted'
jobs, with the arcade working and looking right. STOP sweeping main's or other parks for bugs. A newly found
pre-existing bug gets one line here and one to the Overseer, and is not investigated. Merge these in when they
land: the bridge wedge via #814 then #820, and the station clauses via #807. Send the Overseer the preview link
with a deep link as soon as every park is solved.

## 16-park solve (running)
- Snapshot worktree `arcade-solve2` detached at f2257f21 (source hash e4fea0ed9efb; this branch
  differs from it only in parks/ and this file). Accepted and committed here so far:
  0 r3, 2 r3, 3 r0, 4 r3, 5 r20, 6 r1, 7 r1, 8 r1, 9 r8, 10 r4, 12 r5, 14 r4, 15 r0 (6974c5ef), 1 r5 (4c8ce91b), 13 r16 (513b10a2), 11 r44 (d9c1a894).
  ALL 16 SOLVED. Source hash e4fea0ed9efb (same in this worktree and arcade-solve2). Gate running:
  scratchpad/arcade-792/gate/run.sh, results in gate/summary.txt. Next: CI preview, then send it. CI reds until then are all "no entry 'arcade' in the manifest" on
  unsolved seeds; the PR preview is gated on every park accepted (ci.yml `preview` needs parks).
  NOTE for merging main: src/core/perfProbe.ts (changed by #809/#811) is IN the park source closure,
  so a merge re-validates all 16 parks in CI (validate, not re-solve).
- First run (solve-all.log) died at 12:46: seed 8 restart 0's solve probe passed the 30-min
  probe cap with the machine at load ~77 on 14 cores, and a hung probe is fatal to the whole run
  by design (parkFiles.mts fileAttempt). Seed 1 had r0-r4 rejected; r5 was in flight.
- Second run, log scratchpad/arcade-792/solve-rest.log:
  `LGP_SOLVE_ALL=1 LGP_SEEDS=7,8,9,10,11,12,13,14,15,1 LGP_LANES=3 LGP_PARK_TIMEOUT_MS=5400000`
  (LGP_SOLVE_ALL because every asked seed is rejected; timeout is in build:parks' HARMLESS list).
  Reniced to +15 on the Overseer's order; START ANY FUTURE SOLVE WITH `nice -n 15`.
- Per finished seed: `python3 scratchpad/arcade-792/sync-parks.py`, commit parks/<n>.json +
  parks/manifest.json, push, relaunch scratchpad/arcade-792/wait-next.sh (watches solve-rest.log).

## check:solids-park seed-5 reds (Overseer ask, 2 Dec 13:10) — DECIDED 13:47
Decisions: (1) the bridge wedge is split out to another engineer. Leave it alone, and do not excuse it
in the check; #792 merges main after that fix. (2) Census fix at the recorded point: DONE in
e757c3d8 (solidReach.mts step stage: solidStepCeiling + wedgeDepth at ix,iz). (3a) Clause 9's
no-room probe at the first standable point: DONE in ea44a984. (3b) is filed for later by the
Overseer. Proofs: SOLIDS_PROVE=drawn-step with SOLIDS_SKIP_CENSUS=1 on seed 5 is RED (3 stopped
dead, 3 no-room), log prove-drawn-step-5.log. Still to run: SOLIDS_PROVE=no-headroom must be red,
and the unproved seed-5 run must show only the bridge wedge red.
Before the fixes, seed 5: 766 tops, 1 cramped; 236 faces, 1 stopped, 0 no-room.
Fix commits: census e757c3d8 + 2a82f5a0 (second look every 0.15 m, up to 0.35 m in, for a top refused
only on room: the library plinth piece at (59.02, -28.42)); clause 9 ea44a984 + e670e3d8 (first
standable point; STAND_CONTACT 1 mm beyond the face). Clause 9 on seed 5 after the fix: 0 stopped,
1 no-room (-25.5, 60.7). drawn-step proof: RED, 3 stopped. Full seed-5 run after both fixes
(solids-park-5-v3.log): 766 tops, 0 cramped, 0 stopped. The reds left are the bridge wedge (split out)
and two station clauses (#807). SOLIDS_PROVE=no-headroom: RED, 1 cramped, the canopy over the dodgems
tree at (-56.9, 40.6) (prove-no-headroom-5.log).
main's check:solids-park is red on seeds 0, 1, 2, 3, 4, 7 and 8 in its station and train clauses. #807
(the station engineer) owns that on all 16 seeds and is also making CI run check:solids-park on every
park. Send #807 nothing. main's results for seeds 9-15 went to the Overseer at 14:3x. Seeds 9 and 11 also
have a garden-wall walk-off wedge (not station or train, not diagnosed, nobody owns it yet). Only main's seed 6 is green.
Three reds, with or without #805; none of them from the arcade (it sits at (34.6, 6.9) r 8.4):
1. Wedge at /spawn?pos=23.6,-3.44,-31.7: the slot between the railway fence and a bridge abutment
   (1.0 m wide) is open overhead. Measured on ALL 32 bridges of main's 16 parks: 3.3-4.0 m of
   headroom against KID_HEIGHT 2.12, which contradicts the ARCH_SPAN_HALF doc in bridges.ts. Generic
   and big (geometry); proposed for splitting out. Tool: scratchpad/arcade-792/slot-diag.mts.
2. Headroom at (52.9, 59.8): a census artifact. solidReach.mts's step stage asks solidStepCeiling
   at the outline point `o`, then records the stand 5 cm in (ix, iz), which here is inside an
   L-corner post. 384 SimPlayer walks at the post: her centre was never closer than 0.837 m with her
   feet under its band. Tools: post-walk.mts, and spot-diag.mts (solids near a point).
3. Stopped dead at (-25.5, 60.7): a bush 0.18 m past the far face of a 0.53 m wall. The game stands
   her only once her middle is over the lean-shifted top, 0.1 m in, where the bush overlaps her by
   0.085 m. The check's no-room probe asks at the footprint face instead. Options: (a) probe where
   she would stand; (b) bushes keep a body's room behind step- and hop-height walls, plus an invariant.
   Tool: walkin-diag.mts (WALK='[x,z,dx,dz]').
Copy any of these tools into scripts/ to run them (the imports are relative), then delete the copy.
main's check:solids-park sweep: scratchpad/arcade-792/main-sp/ (lanes.sh, LANES=2, nice 15).

## #792's own parks under check:solids-park (main-sp/branch-<seed>.log)
Seeds 0,2,3,4,6,7,8,9,10,12 all red (exit 1), ONLY on station/train clauses (#807's) and the fence slot below.
Seed 10 is NOT green (an earlier note said it was): station bench at (-83.8,14.0) landing sunk 0.16 m, and
bench walk-up at (-35.9,21.0) -> #807. Seed 12: train standing + canopy (#807) and a census wedge at
/spawn?pos=88.0,-24.18,49.1&seed=12, which sits in a fence-to-boundary slot 1.07-1.13 m wide (fwg-branch-12.log). NEW generic class, reported to the Overseer
and NOT started: a slot between the railway's outer fence and the boundary wall. Census wedges on
seed 2 at /spawn?pos=42.4,-13.83,62.6 (slot 0.93 m) and seed 9 at /spawn?pos=77.3,-17.46,36.7. The
route keeps its centre only CORRIDOR_RADIUS 1.8 m inside the boundary, with the fence at FENCE_OFFSET 2.0.
All 16 of main's parks have such slots (fwg-main.log; tool fence-wall-gap.mts). SPLIT OUT: a new engineer owns it
(prefers a local fix that does not move the railway). Leave it alone.
When everything else on #792 is green, tell the Overseer which reds are left and who owns each
(bridge slot: split-out engineer; fence-boundary slot: split-out engineer; station/train: #807).

## Branch sweep, seeds 14 and 15
- 15: station canopy only (#807).
- 14: station bench (#807), plus clause 9 'hopped her over instead of stepping up' at the wooden
  wall (22.4, 62.6). Diagnosed (walkin-hop.mts): she DID step up onto wall A (centre 25.08,62.64);
  then her lookahead at (22.864, 62.475) met the L's other arm (centre 22.09,59.95), 0.599 m over her
  feet, so the engine hopped (line BUILDING_STEP_UP-STEP_MARGIN = 0.59). The check's L-corner
  exemption asked > BUILDING_STEP_UP (0.62) instead: a check bug. Dropping the corner post changed
  nothing (control). Fix 397be393 REVERTED (5f0d5c1a) on the Overseer's order; filed as issue #823.
  So #792's seed 14 stays red on clause 9 here. That is not in #792's CI, which runs seed 5 only.

## Plan-budget investigation (Overseer ask) — ANSWERED: not the arcade
- Main shares every big plot with the branch at the same restart (only arcade + stalls after it
  differ), so draws pair. Control: warped start (LGP_WARP={"layoutRestart":k}) reproduces main r23
  draws 3-4 and layouts. Tools: outcomes.py, pairs.py, continue-lane.sh (scratchpad/arcade-792).
- 31 paired draws seed 5 r21-30: both fail 28 (20 same feature), arcade-only success 1, main-only 1;
  main also fails r24 outright. No arcade-plot fix warranted. 60% (not 80%) corrected to Overseer.
- Ghost lane (G) was an INVALID instrument (building still drawn at full size → paving under it).

- Plan-only lanes (scratchpad/arcade/plan-lane.sh, plan-only.mts, draws.py): A = 342b59c4 in
  arcade-solve, G = arcade-ghost (arcade plot shrunk to r0.5 via ARCADE_GHOST=1 patch in
  procgen/world/parkLayout.ts), C = origin/main in arcade-main (queued after A). Early: per-draw
  success 3/32; G r21 failed where A r21 built → looks like chaos, not physical blocking.
  Mechanism + procgen fix + before/after on the same restarts still TODO.

## Preview URLs
- (per milestone)
