# HANDOFF — #891 step 4/7 phase 1, the park outside

Branch `feat/physics-891-park` (reset onto `feat/physics-891-step4` bad89ebe;
the old step-2 `park` branch was already merged into it), worktree
`.claude/worktrees/physics-891-park`. Spec: the coordinator's brief (phase 1:
every old-engine call gone from the park's files) and `HANDOFF-physics-891.md`.
Coordinator merges; no PR from here. Do NOT run `build:parks` or edit `parks/`.

## Plan

1. Baseline: every probe + control on the untouched branch (the per-site proof
   that a physics solid covers what each old registration covered).
2. Builders: drop every old registration (`kinded`/`add*`/`toppedNarrow`/
   moving boxes), keep the physics solid; fix comments.
3. Queries: `isClearCircle`/`clearOfBoundary`/`playBounds`/`forEach*`/
   `resolve` → `physics.standsClear` / `groundBelow` / the boundary itself.
4. Probes that picked targets from `forEachSolid` march at physics solids.
5. test/procgen + check scripts in this area on physics.
6. tsc, typecheck:test, test:procgen, validate:parks (report per seed).

## Findings

- **Baseline, untouched branch (bad89ebe), seed 5** — the per-site proof that
  each old registration's place is covered by a physics solid. Logs in the
  agent's scratchpad; numbers here.
  - `open-park.mts --owner=` (old footprints, thin-solid march): stopped 716,
    onto 212, under 39, through 45, no clear start 84; control through 947.
    The 45 throughs are the step-2 handoffs' known artefacts: plumb footprints
    vs leant posts (trestle 7, canopy post 5, wooden post 1, ferris leg 13,
    dodgems post 10 — her middle taken plumb out at 17-22° lean), dodgems pad
    lower than the old ring top (barrier 3), the parapet kerb at a ramp foot
    (5), the shelter roof walked onto from the wall (1).
  - slide leg (`--kind='slide leg'`): 31 stopped, 4 onto, 0 through.
  - `marches.mts` booth: 104 stopped, 0 through. `open-park-drawn`: 0 through
    on all 5 kinds, control 1298 through. `open-park-ways` 17/17, control 0/17.
    `stalls` 0 failing, control 698. `train` 0 sections failing, control sees
    it. `fountain` jump out 24/24, in 6/24, walking 0/0; control 24/24.
- **`ball-pit.mts` was red on step4** (out again 22/24): the slide's chute
  (solid since step 6) lies in the pit; two straight walks out meet it. Fixed
  in the probe: a stopped walk goes round (±45°). Red-run: a post ring raised
  round the middle while she is in → out 0/24, exit 1.
- **test:procgen on step4 baseline: 7 failed** — `nothingStandsInTheSlide` on
  seeds 0 4 10 11 12 13 15: lamps/fairy poles through the chute; needs the
  coordinator's re-solve (`HANDOFF-physics-891.md`), not this branch.
- `Fountain.groundLevel` and `World.attachPlayer`'s `player.groundSampler`
  composition are the player's old ground sampler (the old invisible 0.70 m
  wading floor); left for the player agent / phase 2 (fountainHop.ts calls it).
- `procgen/world/parkLayout.ts` floods a `NavGrid` (crowd's) over a planning
  `CollisionWorld` of plot footprints. Depends on what the crowd agent does to
  NavGrid's constructor — coordinate at merge.

## State (8 Dec, 20:10 — handed over; branch pushed at the commit that adds this)

Done and pushed (each with its own commit message saying what and how proved):
- Builders: FairyLights, LampPosts, Fountain, Garden (boundary chain), Scenery,
  booths (`boothFootprint.ts`, `stalls.ts`, `FacePaintStall.ts`,
  `KeychainShop.ts`) — old registrations gone, physics solids only.
- Procgen placement asks `physics.groundClear(x, z, r, KID_HEIGHT)`
  (trestleSearch, sceneryBuilders, stallBuilder, lampBuilder, bridgeSearch).
- **New Physics questions, at the END of the questions section of
  `Physics.ts`: `groundClear` / `groundBlockers`** (plumb ray from y=1000 to
  the `'ground'` solid, retried with `GROUND_RAY_NUDGES [0, 1e-4]` because a
  ray straight down a triangle edge misses; then a cylinder stood on it;
  sensors (closures) count, people do not; no ground (ball pit) → false/null).
- `World.ts`: `physics.ownedBy` for castle/hotel/reptile/library/arcade.
- Probes on physics solids: `scripts/physics/lib/physicsSolids.mts`,
  `lib/march.mts`, `marches.mts`, `open-park.mts`, `stalls.mts` (thin solids).
  Seed 5: marches 3797 solids 0 through (control 2257); open-park 2891 solids
  0 through (control 777; red run trees off → 48, exit 1); stalls 0 failing
  (control 768).
- `check-gateway.mts` (sweep:gateway 17/17 PASS, three red runs),
  `lib/parkFindings.mts`, `lib/stallAccommodate.mts` (PASS; red run 12),
  `measure-collider-fit.mts` + baseline (111 loose park entries gone; OK;
  `MUTATE=shift` exit 1).
- `test/procgen/standingCars.ts`: Rapier CharacterBody, ~23 s/seed unloaded.
  Seed 5: wedged 1 (0.054 m), trapped 0, put out 5, thrown 2, shoved 25;
  control ring/open/shove all correct. Still REPORTED, NOT HELD.
- `invariants.ts`: `everyPostIsSolidAllTheWayUpAChild`, rail race trestle
  clause, `everyBridgeIsWalkableAndReachable`,
  `bridgesMatchTheirPathAndKeepTheRailClear` on physics. Helpers added:
  `isPerson`, `solidGapAt`, `standableOn`, `groundHeightAt`.
- `parkFacts.ts`: `boundary` = `PARK_BOUNDARY` (dynamic import).
- tsc -p . and typecheck:test exit 0 at handover. test:procgen, validate:parks
  NOT run on this state (coordinator runs the full gate; Jim's new rule).
- NOT merged: `origin/feat/physics-891-step4` (now e4a514c2). `git merge` it.

## What is LEFT, file by file

`test/procgen/invariants.ts` (line numbers approximate):
- ~1813 `noDrawnPavingUnderASolid`: `collision.solidDepthAt(x, z, BUILT_SOLIDS)`
  ×3 → physics. **Trap:** 19 of the buildings' solids are `'mesh'` = hollow
  triangle shells; a column/needle inside a mesh wall reads clear and
  `projectPoint().isInside` is not reliable on a trimesh. Suggest: a plumb
  ray from above each cell with predicate `owner ∈ BUILT_SOLIDS`
  (`physics.infoOf(c).owner`), "under" if hit; depth by stepping outward
  until rays miss. `otherSolids` = same with any non-ground fixed solid
  whose hit is within KID_HEIGHT of the ground.
- ~2048 `stationPlatformsAreWalkedWhereTheyAreDrawn`: `forEachSolid` +
  `facts.headless.sample` → plumb rays (EXCLUDE_SENSORS, no people) for the
  deck/edge floor and `'station bench'` tops; a hit on a mover
  (`physics.moverOf(c)`) counts as `trainCovered`.
- ~1060-1100 gate pier clause in `theParkGateArchStandsOverItsGateway`:
  uses `facts.pushedTo`/`isStandable` and the old `GATE_POST_COLLIDER_RADIUS`
  reach. The pier is now a `'mesh'` solid `'park gate pier'`
  (`Entrance.ts:357`), so that reach model is dead. Suggest: a body column at
  the post (`groundBlockers(post.x, post.z, PLAYER_RADIUS, KID_HEIGHT)`)
  must include a `'park gate pier'` collider; control: 3 m inward must not.
  Masking becomes moot (named filter). Then delete `pushedTo` from ParkFacts.
- ~10055 `theWallClosesOntoTheGate`: `playBounds` → `facts.boundary`;
  `forEachCircle`/`forEachWall` (non-hoppable, base 0) → a solid mask from
  `groundBlockers(x, z, BODY, KID_HEIGHT)` excluding sensors, people, the
  leash `PARK_EDGE_SOLID` ('park edge (not drawn)' — it is the old soft play
  boundary, which the flood must leave out) and knee-high things. Build the
  mask ONCE and apply the plug geometrically, or it is 2×358k columns.
- ~10213 `nothingStandsInTheGateArchSpan`: same, over the span grid — copy
  `scripts/check-gateway.mts`'s masonry clause (columns r 0.15, GRID 0.2).
- ~12973 `castleTurretsAreSolid`: `isClearCircle`, `surfaces.sample`,
  `resolveMovement` → `physics.standsClear`/`standingSpot` + a
  CharacterBody walk.
- ~13393-13516 `stallsAreDrawnClaimedAndSolidTogether`: `forEachWall` →
  physics colliders owned `'booth'`; `isClearCircle` → `groundClear` /
  `standingSpot`. Copy `scripts/lib/stallAccommodate.mts`.
- ~13718 `aChildWalksUpTheLibraryStepsAndIn`, ~13900
  `aChildWalksIntoTheArcadeAndNowhereElse`: `resolveMovement` +
  `surfaces.sample` → CharacterBody walk (see `standingCars.ts` `walk`:
  set `body.velocity`, `body.move(DT)`; no world step needed when nothing
  moves).
- line ~93 `import type { SolidView }`: delete when `forEachSolid` is gone.
- `everyStandingCarIsWalkedAbout` doc: says falls follow world y (#621); the
  Rapier body falls along local up now — reword, keep it reported-not-held.

`test/procgen/parkFacts.ts`:
- ~2863 slide landing `groundY`: `surfaces.sample` → `groundHeightAt`-style
  ray at the `'ground'` solid (or `physics.groundBelow`).
- ~3064 `groundY`/`isStandable`/`pushedTo`: → `physics.standingSpot`. **Trap:**
  bridges are solids, not walk surfaces, so `surfaces.sample`/`park.sample`
  now return the TERRAIN under a deck; a standingSpot asked at terrain height
  under a deck starts inside the deck → null. Ask at the deck top where a
  bridge covers the point (`bridge.heightAt`). **The same latent trap is in
  `scripts/lib/parkFindings.mts` `isStandable` (mine), which asks at
  `park.sample` — fix it the same way.**
- 1864 `measureFountainHop(world.fountain, world.collision, sample)`:
  `src/world/fountainHop.ts` part 1 counts rim walls with
  `collision.forEachWall`, but the fountain only registers physics solids
  now (`'fountain rim'`, mesh) → 0 segments → that clause FAILS. Convert
  part 1 to the physics rim (its top over the plaza within the jump apex);
  parts 2-4 are NavGrid (coordinator).
- 3089 `new NavGrid(world.collision…)`: coordinator's (do not touch).
- 4203 `putDownSpot(world.collision…)`, invariants ~2384
  `resolveDismountGroup(collision…)`: player's `dismount*.ts`; phase 2.

Elsewhere:
- `scripts/park-harness.mts` `sample` is still `building.surfaces.sample`
  (shared harness; phase 2).
- `src/world/fountainHop.ts` imports `autoHopClears`/`MAX_AUTO_HOP_HEIGHT`
  from Collision.ts (see above).

## Procgen that still needs the old engine (for the coordinator)
- `procgen/world/parkLayout.ts` ~424/~530: NavGrid over a planning
  CollisionWorld of plot footprints (coordinator porting NavGrid).
- `parkFacts.ts` 3089 NavGrid; `fountainHop.ts` NavGrid; `putDownSpot`,
  `resolveDismountGroup` take CollisionWorld.
- **check:park is red on this branch** (route.crossesRail 4, rail.walkable
  123): bisected — the crowd's NavGrid still stamps CollisionWorld, which
  lost the parked train's cars (c555bb5b) and the fence walls + closures
  (b22f3577). NavGrid must stamp physics solids AND sensors (closures).

## Traps
- A plumb ray straight down a triangle edge of the ground mesh misses
  (`groundBelow` shares it) → nudge and retry.
- A removed collider leaves queries at once; an added one is seen only after
  `flush`/a step.
- Query groups are ignored unless the query passes groups: for red runs use
  `collider.setEnabled(false)`.
- A control that disables all targets also removes their floors → disable
  one solid at a time (`march()`'s control does).
- Stepping the whole park's world costs 1.3 ms; `CharacterBody.move` ~0.9 ms.
  Do not step per frame in a measure where nothing moves.
- Never import `boundary.ts` statically into test/ — it pins the seed.
- The machine runs many agents: at most two heavy headless runs at once.

## Findings to report (not fixed; others' areas)
- `scripts/check-solids.mts` (player's) imports the removed `RIDER_KIND`.
- NpcSystem still samples `building.surfaces`.
- Looks solid but never was: the welcome sign board, the dodgems rail ring.
- `sweep:gateway` lists seed 1912463866 twice (likely pre-existing).

## Behaviour changes
Wading floor gone (fountain); the chute blocks ball-pit walk-outs (probe goes
round); placement sees bridges and platforms; dodgems barrier solid to the
pad top; tops and leans follow the drawings; flowers nearer the cart; ferris
deck closed to routes; booths solid only as drawn; closures are sensors;
standing cars walked by the real controller, wedged has no put-down rescue.
