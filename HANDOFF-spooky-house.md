# HANDOFF — spooky house modelled in Blender

Branch `feat/spooky-house-model`, worktree `.claude/worktrees/spooky-house`.

Jim, 16 Dec 2026: *"the spooky house should look like it looks on the map,
currently it looks again like a stall, nothing like what it is - model in
blender please"*

## Reference
`drawSpookyHouse` in `src/ui/parkMapArt.ts`: purple body (#4e4480), darker
right wall (#3b3364), steep front-gabled roof (#6a5da0 / deep), two mustard
glowing windows, brown boarded door, white ghost with ink eyes.

## Plan
1. `art/blend/spooky_house_build.py` -> `spooky_house.blend` ->
   `spooky_house_export.py` -> `src/art/assets/spookyHouse.glb` ->
   `scripts/pack-spooky-house-asset.mts` -> `spookyHouseGlb.ts`
   (`pnpm run blend:spooky-house`). Gate-arch pipeline is the precedent.
2. Game: the `spookyHouse` stall builds the house instead of `createStallProp`;
   solids from its drawn meshes; own `BoothBox` in `boothFootprint.ts`; own
   `standDistance`; manifest footprint/boundingRadius grown.
3. Bigger footprint => layout changes => all 16 checked-in parks re-solved
   (`LGP_SOLVE_ALL=1 pnpm run build:parks`). The file stores footprint, so a
   hydrated old park would keep the stall's 2.6 m plot.
4. One invariant in `test/procgen/invariants.ts`.

## State
- PR #930 (draft). Model built, exported, packed (`pnpm run blend:spooky-house`),
  coloured (`art/models/spookyHouse.ts`), wired in `minigames/stalls.ts`.
- Sizes: walls 7 x 6 m, wall top 5.2, ridge 10, plan reach 5.18 (one owner:
  `src/world/spookyHouse/dimensions.ts`; derived plot/doormat in `layout.ts`).
  Footprint 5.03, bounding 5.3, door reach 5.375 (= stand distance), paving to
  the door (`door: { reach, pavedTo: 3.3, apronWalked }`).
- Invariant `boothsFitTheirPlots` added (test/procgen/invariants.ts). Control
  DONE: on the old checked-in seed 1 park it goes red — "drawn reaching
  5.181 m ... the layout made room for 3.400 m (plot 'stall.spookyHouse')".
- check:coplanar is an acceptance measure: the first seed-0 solve was
  rejected by it. Fixed (layer depths, see FRAME_OUT etc. in the build script);
  seed 1 garden sweep child now reports 0 findings on the house.
- Solidity/reachability instrument (scratch, `.claude/spooky-probe.mts`, not
  committed; copy in the agent scratchpad): control first (house middle and
  just behind the door read NOT standable), then a 0.25 m grid over the walls'
  rectangle, 48 bearings marched in, and the stand point. Old seed-4 park:
  control ok, 0/725 inside standable, first block >= 0.77 m outside the walls
  on every bearing, stand standable + reachable from the gate. PASS.
- Parks (coordinator ruling, 17 Dec): solve ONE seed only, for the preview,
  under the shared lock: `lockf /private/tmp/claude-501/s/721454580087/scratchpad/park-solve.lock
  env LGP_SEEDS=4 LGP_RESTART_LANES=2 LGP_PARK_TIMEOUT_MS=5400000 pnpm run
  build:parks -- --force`. Seed 4 chosen (its old park took restart 0; seed 0
  restarts 0-2 are known rejected). Preview link pinned with `&seed=4`. CI red
  on the other 15 seeds is EXPECTED: all 16 get re-solved once on a combined
  branch after Jim approves the layout changes. Do not re-solve them here.
- No Cloudflare preview while parks are stale (the preview job needs all 16).
  Report a localhost link instead: own vite port, `/spawn?pos=..&facing=..&seed=4`,
  screenshots; LEAVE that server running and report its PID.
- Full `pnpm run check` and `test:procgen` run only under
  `lockf /private/tmp/claude-501/s/721454580087/scratchpad/check.lock ...`.
  An unlocked check (killed 08:36, 17 Dec) passed its first 36 steps, no failures.
- DONE 17 Dec: seed 4 solved (restart 16, 143 measures), committed. House at
  (-42.00, 0.45), signYaw 45 deg, doormat (-38.20, 4.25). Probe on the new
  seed 4: PASS (control ok; 0/725; margin 0.77 m; stand standable+reachable).
  Link: `http://127.0.0.1:7517/spawn?pos=-34.22,8.22&facing=225&seed=4`
  (my vite on 7517, left running for Jim). Screenshots in the agent scratchpad
  `spooky-shots/` (s4-game, s4-map, s4-view, s4-top, house-vs-map-icon).
- Gate (coordinator, 17 Dec): targeted local checks only, CI is the full gate.
  All exit 0: tsc --noEmit, typecheck:test, check:assets, check:stall-shape,
  check:boot-chunk, check:park-map, vitest seed-4 (133 tests). Reported.
- Path to the door (coordinator follow-up, 17 Dec): `doorAprons()` in
  `src/world/pathGraph.ts` now draws aprons for stalls with a manifest `door`
  (only this house). First validation REJECTED it: apron under the hood and
  ghost outside the door allowance. Fix: `SPOOKY_HOUSE_PORCH_FRONT` (4.1) is
  `pavedTo`; hood placed from it; ghost scale 1.2, moved to x 2.75 (build
  asserts it stays SPUR_PAVED_REACH + 0.15 off the door's axis; proved red).
  Seed 4 re-validated under park-solve.lock: ACCEPTED as checked in (restart
  16, 143 measures), nothing to commit. Targeted checks all exit 0, seed-4
  vitest 133 passed (door-stall.spookyHouse allowance 3.35 m2 counted).
  Top-down: spooky-shots/s4-top-apron.png; spawn: spooky-shots/s4b-game.png.
- Scratch render of the model: workbench render script in the agent scratchpad
  (not committed).
- Walk-in door (Jim via coordinator, 17 Dec: "need to be able to enter it by
  waking into the door"): DONE. `spookyHouseDoorBand` in
  src/world/spookyHouse/layout.ts (inner = HALF_DEPTH, outer = FRONT_Z +
  PLAYER_RADIUS + 0.4, halfAcross = SPOOKY_HOUSE_DOOR_HALF_WIDTH 0.8, now the
  one owner the Blender build reads). `MiniGameStalls.attachPlayer`/`doorBands`/
  `checkDoors` (src/minigames/stalls.ts), wired in `World.attachPlayer`; fires
  `onEnter(id)` via `bandWalkedThrough`; disarmed until she is >1 m clear of
  the band (starts disarmed). check:tap-spacing includes the band (seed 4: OK).
  Headless (.claude/walk-door.mjs, .claude/walk-door-return.mjs, on 7517):
  walk-in enters; walk-past along 4.4-4.6 m does not; after quitting
  (Backspace = cancel; Escape is the park menu), standing/pushing at the door
  does not re-enter; stepping back to 6.1 m and walking in again enters.
  Shots: spooky-shots/walk-in-at-door.png, walk-in-game.png.
  Targeted: tsc, typecheck:test, check:tap-spacing, check:boot-chunk,
  check:stall-shape all exit 0. Seed 4 not re-solved (no layout change).
- Door only, no chip (Jim via coordinator, 17 Dec: "should be only the door to
  use this ride"): DONE. `MiniGameStalls.interactZones` gives a booth with a
  `doorBand` a zone with NO actions (the frontDoor pattern): no chip, no E, no
  rainbow; map/3D tap still walks her to its stand (the doormat, unchanged, so
  procgen's `entrances`/stall facts read the same point). The stand was NOT moved
  into the band, because parkFacts reads stall doormats off the zone.
  Headless (.claude/map-door.mjs): map tap -> walks to along 5.47, no chips,
  E does nothing, walking on enters. Shot: spooky-shots/map-walk-arrived.png.
  Targeted seed 4: tsc, typecheck:test, check:tap-spacing, check:park exit 0.
