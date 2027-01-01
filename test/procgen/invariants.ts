/**
 * **The invariants themselves. This list is meant to grow.**
 *
 * Adding one is a small function taking {@link ParkFacts} plus one line in
 * {@link INVARIANTS}. It then runs against every seed automatically, because
 * each seed file just calls {@link registerParkInvariants}.
 *
 * Three rules for anything added here:
 *
 * 1. **Measure the built park, never the rules that built it.** `ParkFacts`
 *    reads everything back off a real `World`. An invariant that re-derives a
 *    placement rule and checks the placement agrees with it has proved
 *    nothing — see the header of `parkFacts.ts`.
 * 2. **Thresholds come from the game, not from the generator.** Prefer
 *    `PLAYER_RADIUS`, `TRACK_CLEARANCE`, `SHORTFALL_TOLERANCE` — numbers that
 *    already mean something — over the constant the generator happens to aim
 *    for. Asserting the generator's own target only proves it can do
 *    arithmetic, and it turns every future tuning change into a test failure.
 * 3. **Return your complaints; do not assert them.** {@link Invariant} is
 *    `=> readonly string[]` and {@link registerParkInvariants} does the
 *    asserting. See that type's own comment for why it is not `=> void`:
 *    briefly, a hollow invariant that passed unconditionally shipped into this
 *    suite, and the return type is what makes writing another one a compile
 *    error rather than a thing you have to remember.
 *
 * **Whichever you write, prove it can fail.** Break the thing it guards, watch
 * it go red, put it back. An invariant nobody has ever seen fail is a claim
 * about the park, not a check on it.
 *
 * ## Which seeds run this suite, and the rule that governs the list
 *
 * Jim's ruling, 2 Sep 2026, revising the older "swap the seed and write down
 * why": **the bar is sixteen good seeds** (`parkSeedPool.ts`) **that pass
 * every invariant — including quality, like not bunching the park up —
 * and beyond those sixteen, not every seed the generator can produce needs
 * to pass. The invariants themselves are never weakened; a seed that cannot
 * satisfy them is simply not in the pool.**
 *
 * That ruling retired **seed 18** from this suite (its file registered
 * `registerParkInvariants(18)` since the #374 gradient work): seed 18's
 * loop pins the entrance walk to ground where only a *level* crossing ever
 * fit, and since every crossing must be a bridge (2 Sep 2026 — the level
 * tier is deleted), a park like seed 18 cannot exist under the rules. It
 * was never in the sixteen-seed pool (b2617949 records why); it stops
 * being a sweep seed rather than the invariants learning to excuse it.
 * Nothing about the deletion was assumed: emptying the tier was measured
 * across all sixteen pool seeds first (branch feat/park-warp-solver,
 * measurements/ — no attraction lost anywhere; only seed 18, not in the
 * pool, went red).
 */
import { describe, it, beforeAll, expect } from 'vitest';
import { Box3, Color, DataUtils, InstancedMesh, Matrix4, Mesh, Quaternion, Raycaster, Vector3, type BufferAttribute, type BufferGeometry, type Material, type Object3D } from 'three';
// Data only, no imports: safe to import statically.
import { FERRIS_BASE_RECT, FERRIS_DECK_RECT, FERRIS_PIER_X } from '../../src/minigames/ferrisWheel/wheelPlan.ts';
import { Walker as BodyWalker } from '../../scripts/lib/bodyProbe.mts';
import { TICKET_BOOTH_WIDTH } from '../../src/world/ticketBooth/dimensions.ts';
import type { RidePlace } from '../../src/world/thrillRide/frame.ts';
import type { StationSpots } from '../../src/world/thrillRide/station.ts';
import { WIDEST_FLOWER } from '../../src/world/flowerDimensions.ts';
import { describeDetour, disproportionateDetours, sideOfRailway, straightLinePassesRide } from '../../src/world/pathDetour.ts';
import { describeStrayJoin, spursOffTheDrawnCentreLine } from '../../src/world/spurJoins.ts';
import {
  buildParkFacts,
  segmentDistance,
  pointToSegment,
  alongRun,
  pairKey,
  type ParkFacts,
} from './parkFacts.ts';
import { offAxisGround, recutCarriers, type OffAxisGround } from '../../src/world/gridAxes.ts';
import {
  describeStep,
  needlessSteps,
  longDiagonals,
  offLatticeStreetRuns,
  railwayGeometryTest,
  type PavingGround,
} from '../../src/world/pavingLegibility.ts';
// A leaf module: `Geo.ts` imports `three` and `core/constants` and nothing
// else, so a static import here cannot load a seeded module early — the hazard
// this file's header warns about. It is imported rather than restated because
// `Geo.radius()` is the one owner of "how far is this from the planet's
// centre", and a hand-written `Math.hypot(x, y + R, z)` beside it would be the
// second definition CLAUDE.md's "two definitions of one thing" names.
import { Geo } from '../../src/world/geo/Geo.ts';
import { altitude } from '../../src/world/geo/ground.ts';
import {
  DrawnSurface,
  drawnFarTrees,
  drawnTreelineParts,
  farRoadMesh,
  groundUnder,
  kerbMesh,
  radiusOf,
  roadLoopShape,
  toSegment,
  upAt as planetUpAt,
} from './farSceneryFacts.ts';
import { STATION_PLATFORM_WIDTH, STATION_RISER as RAIL_RACE_STATION_RISER } from '../../src/world/railRace/stationDimensions.ts';
import { CART_WIDTH_AT_PARK_SCALE, RIDE_SCALE } from '../../src/world/railRace/dimensions.ts';
import { RIDER_HEAD_TOP_AT_PARK_SCALE } from '../../src/world/railRace/hazards.ts';
// A leaf module too (`three` and `core/constants`): the warp's own tolerance.
import {
  SPHERE_WARP_CHORD_TOLERANCE,
  SPHERE_WARP_MAX_SEGMENT,
  SPHERE_WARP_MIN_REACH,
  SPHERE_WARP_MIN_SAG,
  unwarpFromSphere,
  warpToSphere,
} from '../../src/world/geo/warp.ts';
// Leaf module, safe to import statically: `dismountGroup.ts`'s only import is a
// type. The put-down rule itself (`world/dismount.ts`) reaches `NavGrid` and the
// park manifest, so it is asked through `facts.putDownPlayer` instead.
import { resolveDismountGroup } from '../../src/world/dismountGroup.ts';
// Leaf module: `interact.ts`'s only import is a type.
import { defaultVerb, reachDistance, standRadiusOf, standYOf, ZONE_HEIGHT_TOLERANCE } from '../../src/world/interact.ts';
// Leaf module, safe to import statically: `bridgeSpine.ts`'s ONLY import is
// a type-only one (from `world/train/crossings`), which erases — no seeded
// module loads, so this cannot pin the park's seed the way this file's own
// header warns about. It is imported (rather than restated) because the
// frame it builds from a crossing's recorded spine is pure geometry, and a
// second hand-written arc-walk here would be exactly the "two definitions
// of one thing" disease CLAUDE.md names.
import { frameFor } from '../../src/world/train/bridgeSpine.ts';
// The tag a station's drawn deck and seat carry. `station.ts` reaches the
// terrain, the art palette and materials and the kid model's sizes — nothing
// seeded (its route is a type-only import), so a static import cannot pin
// every seed to the default park (checked: seed 13 runs as seed 13, no skips).
import { STATION_PART } from '../../src/world/train/station.ts';
import { ASK, PEOPLE_GROUPS, type SolidInfo } from '../../src/physics/Physics.ts';
import { CharacterBody } from '../../src/physics/CharacterBody.ts';
import { rapier } from '../../src/physics/rapier.ts';
import { TiledInstances } from '../../src/core/tiledInstances.ts';
import type { StandingCarCase } from './standingCars.ts';
import type { Collider } from '@dimforge/rapier3d-compat';
// A constant, no imports: safe to import statically.
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';
import { isOutlineMesh } from '../../src/art/style/materials.ts';
// Leaf module: reaches only core/constants, core/uiScale and (type-only)
// world/interact — nothing seeded, so a static import cannot fix the park.
import {
  type PortalBand,
  bandCrossed,
  differentActions,
  sameStorey,
  TAP_FINGER_METRES,
  zoneBandClearance,
  zoneSeparation,
} from '../../src/world/tapSpacing.ts';
import {
  BUILDING_STEP_UP,
  CAMERA_FACING_YAW,
  CAMERA_PITCH_DEGREES,
  CLIMBABLE_TREE_FLOOR,
  COPLANAR_SEAM_BAND,
  FALL_THRESHOLD,
  MAX_FRAME_DELTA,
  DOOR_PAVING_OVERLAP,
  PATH_KERB_LIFT,
  PATH_SURFACE_LIFT,
  PLAYER_LONGEST_STEP,
  SPRINT_LOCAL_GRADE_CEILING,
  PLAYER_MAX_SPEED,
  PLAYER_RADIUS,
  WALKABLE_GAP,
  RIM_OUTSET_START,
  BUS_MAX_GRADE,
  BALL_PIT_COUNT,
  JUMP_SPEED,
} from '../../src/core/constants.ts';
import { GROUND_SPHERE_RADIUS, gradientAtParkRadius, parkRadiusForGradient } from '../../src/world/parkSize.ts';
import {
  ENTRANCE_GATE_HALF_WIDTH,
  ENTRANCE_GATE_X,
  ENTRANCE_GATE_Z,
  ENTRANCE_PLAYER_X,
  ENTRANCE_PLAYER_Z,
  ENTRANCE_WALK_DEPTH,
  ENTRANCE_GATE_OPENING_REACH,
  entranceGateFrame,
  isInEntranceGateway,
} from '../../src/world/entrance/layout.ts';
// A leaf module: pure geometry over a `standable` predicate, no three.js and
// nothing seed-dependent, so importing it here cannot fix the park's seed early.
import { GATE_PROBE_INSET, measureGatewayWalk } from '../../src/world/entrance/gatewayWalk.ts';
// Leaf module: the arcade's own numbers, from the Artist's `dimensions.ts` and
// `core/constants` only — nothing seeded.
import { ARCADE_BODY, ARCADE_FRAME_POST, ARCADE_VESTIBULE } from '../../src/world/arcade/layout.ts';
import { ROAD_TILE_METRES } from '../../src/world/entrance/road.ts';
import {
  GATE_ARCH_SPAN_REACH,
  GATE_POST_COLLIDER_RADIUS,
  isInGateArchSpan,
  parkGateFeet,
} from '../../src/world/entrance/gateArch.ts';
import { STATION_LANDING_DEPTH } from '../../src/world/railRace/stationDimensions.ts';
import { altitudeAt, liftFromGround, terrainHeight, unplaceFromSphere, upAt } from '../../src/world/terrain.ts';
import { HILL_MAX } from '../../src/world/hills.ts';
import {
  LAWN_GRADE_MOST,
  PATH_GRADE_MOST,
  RAIL_GRADE_MOST,
  gradeBetween,
  groundPointAt,
  overBall,
  steepestAlong,
  steepestGround,
} from '../../src/world/gentleGround.ts';
// Leaf module (three types and `terrain.ts` only) — see its own header.
import { offUse, PURPOSE_CELL, type PathUse } from '../../procgen/world/needlessRibbons.ts';
import { enclosedLawns, needlessRibbons, pavingTips } from './pavingPurpose.ts';
import { LEADS_TO } from '../../src/world/pathPurpose.ts';
import { cellCentre, cellOf, distanceToCell, floodPaving, isPaved, rasterisePaving, PAVING_CELL, type PavingRaster } from './pavingReach.ts';
// The road corridor's measurement, shared with `check:ground-claims` so the two
// sites that ask "is the claim the road?" cannot answer it differently. Pure
// geometry over what it is handed — nothing seed-dependent is imported here.
import { collectRoadRibbons, measureRoadRibbons } from '../../scripts/road-ribbon-measure.mts';
import { visibleTop } from '../../src/art/style/measure.ts';
import { bridgeShellModel } from '../../src/art/models/bridgeShell.ts';
// Pure geometry over what it is handed (three's `Vector3` only), shared with
// `check:bridge-shell` so the two cannot measure a bent bridge differently.
import { DrawnGround, areaUnder, planArea, worldTriangles } from '../../scripts/lib/groundGap.mts';
import { noInkOf } from '../../src/core/inkLook.ts';
import { controlTheShellInstrument, measureBentShell } from '../../scripts/lib/bridge-shell-measure.mts';
import {
  CHILD_FOOTPRINT,
  createKid,
  TALLEST_CHILD_HEIGHT,
  TALLEST_CHILD_SEATED_HEIGHT,
} from '../../src/art/models/kid.ts';
// A leaf module — see its own header — so importing it here cannot fix the
// park's seed early the way a `trainModel.ts`/`route.ts` import would.
import { applyRidePose } from '../../src/entities/ridePose.ts';
import { HAIR_STYLES } from '../../src/art/models/hair.ts';
import { HAT_KINDS } from '../../src/art/models/hats.ts';
import { anyHat, stones } from '../../scripts/lib/lateModels.mts';
// `train/trainDimensions.ts` and `train/clearance.ts` rather than
// `train/trainModel.ts` — issue #226: the numbers belong somewhere a test can
// read them without loading three.js and the track builder. Checked rather than
// assumed (5 August 2026): `trainModel.ts` does **not** reach `parkManifest` at
// runtime — `track.ts` imports `TrainRoute` with `import type`, which is erased
// — so importing it here would not actually fix the seed early, and review
// proved that by pointing this import back at it and watching 132 still pass.
// The leaf module is defence against that chain becoming real, not a fix for a
// live bug. `railRaceFliesClear`'s "reached through the built world, never
// imported" note below is about `railRace/plan.ts`, which genuinely does.
import {
  CAR_FLOOR_Y,
  CARRIAGE_BODY_HALF_WIDTH,
  LOCO_BODY_TOP_Y,
} from '../../src/world/train/trainDimensions.ts';
import {
  FENCE_OFFSET,
  RIDER_HEADROOM,
  STATION_GAP,
  TRAIN_CLEARANCE_Y,
  stationSpread,
} from '../../src/world/train/clearance.ts';
// A leaf module (imports nothing), so it cannot pin the park's seed the way a
// static import of `train/route.ts` would — see that constant's own note.
import { TRAIN_MIN_TURN_RADIUS } from '../../src/world/train/turning.ts';
// Safe to import statically: `slide/landing.ts` deliberately reaches nothing
// seeded — see the note on `PitCircle`. It takes the pit as an argument for
// exactly this reason, so importing it here cannot fix the park's seed before
// the harness sets `LGP_SEED`.
import { LANDING_DROP, SLIDE_LANDING_RUN, riderClearanceFromChute } from '../../src/world/slide/landing.ts';
import { BALL_PIT_DEPTH, BALL_PIT_WALL_FOOT_RADIUS, ballPitInsideAt } from '../../src/world/building/ballPitSize.ts';
// `railRace/trestleGeometry.ts` rather than `railRace/track.ts`, for the reason
// the train imports give above: `track.ts` reaches `parkLayout.ts`, and a static
// import of that into `test/` fixes the park's seed before the harness sets
// `LGP_SEED`. The leaf module imports nothing at all.
import { SUPPORT_REACH_TOLERANCE as CRUISER_SUPPORT_REACH_TOLERANCE } from '../../src/world/coaster/cruiserDimensions.ts';
import { CRUISER_MAX_UNSUPPORTED_SPAN } from '../../src/world/coaster/pylons.ts';
import { FLIGHTS_Z0, SIDE_SIGN, STATION_RISER, STATION_SIDES, STATION_WAY_UP, stationToWorld } from '../../src/world/coaster/cruiserStation.ts';
import { CRUISER_COMFORT, rideComfort, roughPlaces } from '../../src/world/coaster/comfort.ts';
import { cruiserClearanceForPoints } from '../../src/world/coaster/clearance.ts';
import { RIDE_LIFT_HALF_DEPTH, RIDE_LIFT_HALF_WIDTH } from '../../src/world/lift/rideLiftDimensions.ts';
import { StationFrame, firstStepOnto } from '../../src/world/coaster/stationFrame.ts';
import { STATION_CART_GAP, STATION_HEIGHT as CRUISER_STATION_HEIGHT, STATION_FLIGHT_WIDTH, STATION_PLATFORM_HALF_LENGTH } from '../../src/world/coaster/cruiserStationDimensions.ts';
import { CRUISER_STATION_PLOT_ID, STATION_EXTENT_RADIUS, STATION_PLOT_CENTRE } from '../../src/world/coaster/stationPlot.ts';
import {
  BAR_HALF_SPAN_AT_PARK_SCALE,
  BEAM_DROP,
  forkPlan,
  maxTrunkLean,
  LEGACY_LEG_FOOT_RADIUS,
  RAIL_GAUGE_AT_PARK_SCALE,
  RAIL_RADIUS_AT_PARK_SCALE,
  SLEEPER_THICKNESS,
  POST_FOOT_RADIUS,
} from '../../src/world/railRace/trestleGeometry.ts';
import { CLAIM_COMPATIBILITY, distanceOutside, shapesOverlap, type Claim } from '../../src/boot/groundClaims.ts';
import { RAIL_RACE_FEATURE } from '../../src/world/railRace/feature.ts';
// Space ids and `spaceAt` only — `spaces.ts` imports the constants, the castle's
// floor table and two leaf layouts, nothing that reads the park's seed.
import { HOTEL_ROOM_Z, SPACE_ARCADE, SPACE_GARDEN, SPACE_LIBRARY, SPACE_PENGUIN_HOUSE, SPACE_PLANETARIUM, SPACE_REPTILE_HOUSE, spaceAt } from '../../src/world/spaces.ts';
import {
  PENGUIN_BASE_RADIUS,
  PENGUIN_DOME_RADIUS,
  PENGUIN_DOME_Z,
  PENGUIN_DOOR_HALF,
  PENGUIN_LEAVES_Z,
  PENGUIN_PORCH_FRONT_Z,
  PENGUIN_PORCH_HALF_X,
} from '../../src/world/penguinHouse/dimensions.ts';
import {
  PLANETARIUM_BASE_RADIUS,
  PLANETARIUM_DOOR_HALF,
  PLANETARIUM_DRUM_RADIUS,
  PLANETARIUM_DRUM_Z,
  PLANETARIUM_LEAVES_Z,
  PLANETARIUM_PORCH_FRONT_Z,
  PLANETARIUM_PORCH_HALF_X,
} from '../../src/world/planetarium/dimensions.ts';
import type { BulbPicture } from '../../src/world/BulbLight.ts';
import type { DrawnPaths } from '../../src/world/pathGraph.ts';
import { KERB_WIDTH } from '../../src/world/kerbSize.ts';
import type { BuildingFrame } from '../../src/world/buildingFrame.ts';
import { CASTLE_FLOORS } from '../../src/world/building/floors.ts';
import type { LeavableBuilding, WayOut } from '../../src/world/wayOut.ts';

/** The drawn layers a path is made of: its paving, the flat border and the bar its kerb stones stand on. */
const PATH_LAYERS: readonly string[] = ['path-surface', 'path-kerb', 'kerb-strip'];
const isPathLayer = (name: string): boolean => PATH_LAYERS.includes(name);

/**
 * Half the track's width plus a little — `train/route.ts`'s own number.
 *
 * Anything closer than this to the centre line is inside the train.
 */
const TRACK_CLEARANCE = 1.3;

/**
 * How long a child may spend getting to a tree she can climb.
 *
 * Nine seconds at her own flat-out {@link PLAYER_MAX_SPEED} — a duration, not a
 * distance, because Jim's complaint was a duration: *"it takes a long time to
 * find one"*. Converting through the game's own speed is what stops this being
 * a number somebody liked the look of.
 *
 * **It was seven, and raising it deserves an explanation rather than a quiet
 * edit**, because "loosen the threshold until the seed passes" is the exact
 * move this repo forbids.
 *
 * Seven was calibrated against a park with 8 climbable trees, where the worst
 * paved point was 41.9 m. Then #216 landed, `isPlantable` stopped capping at
 * 55 m, and the park went to 72 trees with **40–49** of them climbable. The
 * worst paved point got *worse* — 55.4 m on seed 2 — because the new ground
 * opened up is the **outer** park, so the trees moved away from the middle even
 * as their number quintupled.
 *
 * That is the tell that this metric is not measuring what its name says. Every
 * worst point on every seed sits in the plaza — (9,-7), (-0,-6), (-9,10),
 * (-9,10), (-9,6) — ground owned by the plots, the stalls and the paving, where
 * no tree of any kind can be planted. A max over path points therefore reports
 * the distance from the middle of a paved square to the lawn, on a park that
 * has never had a findability problem at 40+ climbable trees.
 *
 * So this becomes what it can honestly be: **a backstop against gross
 * clustering**, wide enough not to be a report on the plaza. The tight guard on
 * the thing Jim actually complained about is now the count floor below, which
 * moved the other way — from 6 to 25 — and is what would catch a regression to
 * the park he could not find a tree in. Nine seconds still fails the park as it
 * was when he complained (96.9 m worst).
 */
const SEARCH_SECONDS = 9;
const MAX_CLIMB_SEARCH = PLAYER_MAX_SPEED * SEARCH_SECONDS;

/**
 * How far off a doormat the game itself considers "arrived" — imported in
 * spirit from `entities/TapNavigator.ts`, which `check:park` also uses for
 * exactly this. An entrance is usable if there is standable ground this close
 * to it; demanding the doormat's exact centre be standable is stricter than
 * the game has ever been, and would fail on every seed for the building, whose
 * entrance sits in its doorway.
 */
const SHORTFALL_TOLERANCE = 1.6;

/**
 * How far a lamp usefully lights. Deliberately well inside the ~20.5 m ground
 * pool documented in `LampPosts.ts`, so this measures *coverage*, not the
 * outer edge of the falloff curve.
 */
const LAMP_REACH = 15;

/**
 * Rail-over-rail air where one ride passes over another — Decision 4's number,
 * not the Rail Race's own target, so this keeps meaning something if the ring's
 * cruise height is ever retuned.
 */
const RAIL_OVER_RAIL = 5.5;

/**
 * Longest stretch of path allowed with no lamp within {@link LAMP_REACH}.
 *
 * 2.5x the 10 m the placer aims for: two lamps in a row may legitimately be
 * skipped where a path squeezes past a plot, three in a row is a dark park.
 */
const MAX_DARK_RUN = 25;

/**
 * Longest stretch of the Rail Race ring allowed to stand with no trestle leg
 * at all.
 *
 * `track.ts`'s `trestleSpots` aims for a leg every 12 m and searches a small
 * neighbourhood before giving one up as genuinely un-standable ground (over
 * the railway, a path, a plot gap). One skipped slot (~12-24 m, generously
 * ~36 m allowing for the search's own few metres of nudge either side) is the
 * track shrugging off a single bad spot, exactly as intended. This is not
 * that number, doubled to a clean 40 m on purpose — it is independently how
 * long an elevated ride can go with *no visible means of support* before it
 * reads as floating rather than built, which is the actual thing a family
 * would notice from the ground. (Measured before `trestleSpots` gained its
 * search, 1 August 2026: the canonical seed's single surviving leg left a
 * ~330 m gap — this would have failed loudly, which is the point.)
 */
const TRESTLE_GAP_TOLERANCE = 40;

/**
/**
 * How close a ribbon has to come to count as having arrived somewhere.
 *
 * A child's full width — `2 x PLAYER_RADIUS`, the same derivation
 * {@link WALKABLE_GAP} is built from — so "the paving reaches the counter"
 * means a child standing at the counter is standing on the paving rather than
 * out on the grass beside it. Not `paths.ts`'s own numbers: neither the 4 m it
 * uses to decide a node is already served, nor any route width it happens to
 * draw with.
 *
 * There is one deliberate overshoot in the generator and this clears it
 * comfortably. A spur is carried a little *past* a doormat into the plot mouth,
 * but that extension is structurally capped at 0.4 m: it is
 * `min(2, l - edge - PAST_CLEARANCE)` where `l = edge + standOff`, which
 * collapses to `min(2, 1.4 - 1)` for anything with a footprint. Meanwhile the
 * bug this was written for — every stall's ribbon stopping short of its own
 * counter, issue #114 — missed by 3.4 to 6.9 m on all five seeds, so there is
 * no risk of the tolerance swallowing the thing it exists to catch.
 */
const ARRIVAL = 2 * PLAYER_RADIUS;

/**
 * How much of the chute is allowed to be inside the castle's footprint.
 *
 * The slide leaves through a gap in the roof parapet, so its first stretch is
 * *in* the doorway by design. Long enough to cover the mouth and the wall it
 * comes through, short enough that the return leg of #118's curve — which came
 * back and stopped dead in the middle of the tower — could never hide in it.
 */
const DOORWAY_GRACE = 6;

/**
 * The ginormous slide's legs, as built: `supports.ts`'s foot radius, and how
 * far from the chute one may stand and still be holding it up.
 *
 * The reach is the arc nudge the placer is allowed (8.5 m) plus a little — a
 * leg further from the chute than the placer could possibly have moved it is a
 * leg attached to nothing.
 */
const SLIDE_LEG_RADIUS = 0.52;
const SLIDE_LEG_REACH = 10;

// ------------------------------------------------------------------ the list

/**
 * An invariant **returns** what it found wrong. It does not assert.
 *
 * One string per complaint, empty for a healthy park;
 * {@link registerParkInvariants} is the only thing here that calls `expect`.
 *
 * This return type is load-bearing, not a style choice. These functions all
 * have the same shape — walk the built park, push a sentence into an array for
 * anything wrong — and while the type was `=> void` it was possible to build
 * that array and simply forget to assert it. The result compiled, ran on every
 * seed, and passed unconditionally: a test that could never fail, sitting in
 * the suite that CI blocks merges on. That happened (5 August 2026, caught only
 * because the author reverted their own fix to check the new invariant went
 * red, and it did not).
 *
 * With a return type, forgetting is a compile error — `strict` rejects a
 * function that declares an array and falls off the end. The runner cannot be
 * bypassed by accident, so the mistake is unavailable rather than merely
 * discouraged. That matters here more than in most files, because CLAUDE.md
 * *requires* a new invariant with every procgen change: this is a mandated
 * path, walked by people who have never opened this file before.
 */
export type Invariant = (facts: ParkFacts) => readonly string[];


/**
 * Every wall run keeps clear of every other one.
 *
 * Arms of a single L-shaped maze piece are exempt: they meet at a shared
 * corner on purpose, which is what makes it an L rather than two walls.
 */
const wallsDoNotClash: Invariant = (facts) => {
  const clashes: string[] = [];
  for (let i = 0; i < facts.walls.length; i += 1) {
    for (let j = i + 1; j < facts.walls.length; j += 1) {
      const a = facts.walls[i]!;
      const b = facts.walls[j]!;
      if (a.piece === b.piece) continue;
      const gap = segmentDistance(a.from, a.to, b.from, b.to) - a.halfWidth - b.halfWidth;
      if (gap < WALKABLE_GAP) {
        clashes.push(
          `${a.kind} run (${fmt(a.from)}->${fmt(a.to)}) and ${b.kind} run ` +
            `(${fmt(b.from)}->${fmt(b.to)}) leave ${gap.toFixed(2)} m between their faces`,
        );
      }
    }
  }
  return clashes;
};

/** No wall stands on the railway. Measured against the *solved* centre line. */
const wallsClearTheRailway: Invariant = (facts) => {
  const fouls: string[] = [];
  for (const wall of facts.walls) {
    let worst = Infinity;
    for (const [x, z] of alongRun(wall.from, wall.to)) {
      worst = Math.min(worst, facts.distanceToRail(x, z) - wall.halfWidth);
    }
    if (worst < TRACK_CLEARANCE) {
      fouls.push(
        `${wall.kind} run (${fmt(wall.from)}->${fmt(wall.to)}) comes within ` +
          `${worst.toFixed(2)} m of the rail centre line`,
      );
    }
  }
  return fouls;
};

/**
 * **Every decorative wall run actually borders something, on its own grid
 * axis.** Issue #300, Jim, playing, on `grid-aligned-park`'s own preview:
 * *"here we see 3 walls placed at nonsensical locations that make no sense.
 * On the grid layout, the walls should be at the same orthogonal axes as the
 * path and also be around the edges of the path where there is nothing else
 * they would collide with — the point of walls isn't to scatter them at
 * random!"*
 *
 * Before the fix, both `Scenery.ts` wall generators drew a candidate's centre
 * from the whole lawn disc — `(angle, radius)`, fully free — and only
 * afterwards asked whether the result was *clear* of everything nearby.
 * "Clear of everything" and "next to something" are different claims, and a
 * candidate could satisfy the first while utterly failing the second: nothing
 * ever measured how far a wall ended up from the path or plot it was
 * supposedly decorating. The lawn benches additionally rolled a fully free
 * yaw (`rng.range(0, Math.PI)`), so half the time they landed further off a
 * grid axis than on one.
 *
 * Two real, measured claims, neither taken from the generator's own intent —
 * `ParkFacts.walls` reads `from`/`to` off the built runs, `ParkFacts.pathEdges`
 * and `ParkFacts.plots` off the built network and layout:
 *
 * 1. **Angle.** The path network is itself locked to the global X/Z axes —
 *    {@link pathsRunOnGridAxes} above proves exactly that of the drawn curve,
 *    with the closed ring the one deliberate exception, excluded here for the
 *    same reason it is excluded there ({@link ringIsATrueCircleRoundTheStatue}).
 *    So "the same orthogonal axis as the nearest path edge" and "a global
 *    grid axis" are the same claim wherever a wall sits close enough to a
 *    spur or interconnect to be called bordering it. Measuring against the
 *    fixed global axis directly — rather than hunting for the one nearby
 *    curve sample and trusting its local tangent — means a momentary wobble
 *    in one Catmull-Rom sample near a corner can never be mistaken for the
 *    thing a wall is meant to match.
 * 2. **Proximity.** Every point along a wall run ({@link alongRun}, sampled
 *    every metre) is within reach of the nearest thing it could plausibly be
 *    bordering — a paved edge's own surface, or a plot's own bounding circle
 *    — so a whole run stays near what it borders rather than just touching it
 *    at one lucky corner and trailing off into open lawn.
 *
 * `WALL_BORDER_PROXIMITY_TOLERANCE` carries real headroom above the measured
 * worst case: built and measured across all five CI seeds after the fix, the
 * furthest any sampled wall point ever sits from the nearest path edge or
 * plot boundary is 10.96 m (wood, seed 20260728) — comfortably inside the
 * 14 m here, while still nowhere near what an unconstrained scatter across
 * the ~90 m-wide lawn disc could produce. `WALL_AXIS_TOLERANCE_DEG` is looser
 * than the generator's own worst rounding (the tightest `pathBorderSegments`
 * stretch can be ~2.9 deg off true axis) but far tighter than a genuine
 * diagonal, which the old bench yaw could put anywhere up to 45 deg off.
 */
const WALL_AXIS_TOLERANCE_DEG = 8;
const WALL_BORDER_PROXIMITY_TOLERANCE = 14;

const wallsBorderTheGridSensibly: Invariant = (facts) => {
  const problems: string[] = [];
  // The ring is a deliberate true circle, never a grid edge — see this
  // invariant's own comment and `pathsRunOnGridAxes` above.
  const borderEdges = facts.pathEdges.filter((edge) => !edge.backbone);

  const nearestBorderDistance = (point: readonly [number, number]): number => {
    let nearest = Infinity;
    for (const edge of borderEdges) {
      for (let i = 1; i < edge.points.length; i += 1) {
        const d = pointToSegment(point, edge.points[i - 1]!, edge.points[i]!) - edge.halfWidth;
        if (d < nearest) nearest = d;
      }
    }
    for (const plot of facts.plots) {
      const d = Math.hypot(point[0] - plot.x, point[1] - plot.z) - plot.boundingRadius;
      if (d < nearest) nearest = d;
    }
    return nearest;
  };

  for (const wall of facts.walls) {
    const dx = wall.to[0] - wall.from[0];
    const dz = wall.to[1] - wall.from[1];
    if (Math.hypot(dx, dz) < 1e-6) continue;

    const angleDeg = (Math.atan2(dz, dx) * 180) / Math.PI;
    const mod90 = ((angleDeg % 90) + 90) % 90;
    const offAxis = Math.min(mod90, 90 - mod90);
    if (offAxis > WALL_AXIS_TOLERANCE_DEG) {
      problems.push(
        `${wall.kind} run (${fmt(wall.from)}->${fmt(wall.to)}) sits ${offAxis.toFixed(1)} deg off ` +
          `the park's grid axes — the path network itself runs orthogonal, this wall does not`,
      );
    }

    let worstProximity = 0;
    for (const point of alongRun(wall.from, wall.to, 1)) {
      worstProximity = Math.max(worstProximity, nearestBorderDistance(point));
    }
    if (worstProximity > WALL_BORDER_PROXIMITY_TOLERANCE) {
      problems.push(
        `${wall.kind} run (${fmt(wall.from)}->${fmt(wall.to)}) strays ${worstProximity.toFixed(1)} m ` +
          `from the nearest path edge or plot boundary at its furthest point — bordering nothing`,
      );
    }
  }

  return problems;
};

/**
 * **Every wall run goes alongside a path, and a good few stand flush against
 * one.** Issue #417, Jim, playing: *"outside, the walls are placed seemingly at
 * random. They should be alongside the paths and flush with it at various
 * places. Same number of walls, but no wall in the middle of a patch of grass
 * for no reason."*
 *
 * ### Why {@link wallsBorderTheGridSensibly} above did not already catch this
 *
 * It is not a weaker version of this check; it answers a different question,
 * and answers it correctly. Two gaps let Jim's walls through it:
 *
 * 1. **It counts a plot as a thing worth bordering.** A wall placed 6 m outside
 *    a building's bounding circle passes it — even when that building sits out
 *    near the park edge with lawn all round it and the nearest paving is 37 m
 *    away. Measured on the built park before this change: seed 11 stood a run
 *    at (-89.7, 41.5), **37.5 m** from any paving; seed 2 one at 34.8 m; seed 5
 *    one at 27.4 m. All three were comfortably legal.
 * 2. **Its 14 m tolerance is far too generous to see a verge.** Across the five
 *    CI seeds, **116 of 155 runs** stood more than 4 m from any paved surface,
 *    and the closest any wall in any park ever came to paving was **3.34 m**.
 *    Nothing was ever flush, because nothing *could* be: the placer asked
 *    `isPlantable(x, z, 3.2)`, so the gap it kept from a path was the same one
 *    it kept from a plot.
 *
 * So this one measures the single thing that complaint is about — **distance
 * from the wall to real paving** — and it does it on the built park:
 * `ParkFacts.walls` is read off the runs that stand, and the paving is the
 * *drawn* ribbon (`pathEdges[].points`) plus the plaza's own disc, not the
 * control polygon the placer positioned against.
 *
 * ### The two claims, and where their numbers come from
 *
 * 1. **Alongside.** Every run's closest approach to paving is within
 *    `widest path half-width x 2 + PLAYER_RADIUS`. Both terms are read rather
 *    than typed: the half-width comes from `pathEdges` on this very park, and
 *    the reasoning is that a strip of grass as wide as the path beside it still
 *    reads as that path's verge, while twice the path's width reads as a field
 *    with a wall in it. `PLAYER_RADIUS` is the slack, and it buys something
 *    specific — the placer works against a route's control polygon, while the
 *    paving drawn is the Catmull-Rom curve through those points, which bows
 *    away from it in between.
 *
 *    That comes to 3.82 m on every CI seed (widest non-ring path is 3.2 m
 *    wide). Measured worst case after the fix: **3.16 m** (seed 5), with
 *    2.50 / 2.83 / 2.91 / 2.97 on the others — 0.66 m of headroom on the worst
 *    seed. Before the fix, the same measurement was 3.34 m at *best* and ran
 *    to 37.5 m, so this invariant would have been red on all five.
 *
 * 2. **Flush in places.** A run counts as flush when its own face — its centre
 *    line less its `halfWidth` — comes within `PLAYER_RADIUS` of the paving:
 *    the child cannot fit between the wall and the path, so there is no verge
 *    there at all, which is what "flush" means to someone looking at it. At
 *    least {@link FLUSH_RUNS_FLOOR} of them must be. This is the half of the
 *    ask a proximity bound alone cannot express — walls uniformly 3 m off would
 *    satisfy claim 1 completely and still be exactly what Jim complained about.
 *    Measured after the fix: 9 / 9 / 8 / 9 / 11 flush runs across the five
 *    seeds. Before it: **zero, on every seed, necessarily.**
 */
const FLUSH_RUNS_FLOOR = 4;

const wallsRunAlongsideAPath: Invariant = (facts) => {
  const problems: string[] = [];

  // Real paving: every drawn ribbon, and the plaza, which is a paved disc
  // rather than a ribbon (`PathNodeFact.reach`) and which the four garden beds
  // border rather than bordering any path.
  const pavedDiscs = facts.pathNodes.filter((node) => node.reach > 0);
  const distanceToPaving = (point: readonly [number, number]): number => {
    let nearest = Infinity;
    for (const edge of facts.pathEdges) {
      for (let i = 1; i < edge.points.length; i += 1) {
        const d = pointToSegment(point, edge.points[i - 1]!, edge.points[i]!) - edge.halfWidth;
        if (d < nearest) nearest = d;
      }
    }
    for (const disc of pavedDiscs) {
      const d = Math.hypot(point[0] - disc.x, point[1] - disc.z) - disc.reach;
      if (d < nearest) nearest = d;
    }
    return nearest;
  };

  // The widest verge that can still read as a verge, off this park's own
  // network. The ring is excluded for the same reason it is excluded from
  // `wallsBorderTheGridSensibly` — it is a true circle, not a grid edge, and
  // no wall is ever anchored to it.
  let widestHalfWidth = 0;
  for (const edge of facts.pathEdges) {
    if (edge.backbone) continue;
    widestHalfWidth = Math.max(widestHalfWidth, edge.halfWidth);
  }
  const alongsideMax = widestHalfWidth * 2 + PLAYER_RADIUS;

  let flushRuns = 0;
  for (const wall of facts.walls) {
    let closest = Infinity;
    for (const point of alongRun(wall.from, wall.to, 1)) {
      closest = Math.min(closest, distanceToPaving(point));
    }
    if (closest > alongsideMax) {
      problems.push(
        `${wall.kind} run (${fmt(wall.from)}->${fmt(wall.to)}) never comes closer than ` +
          `${closest.toFixed(2)} m to any paving — more than ${alongsideMax.toFixed(2)} m, so it ` +
          `stands in open grass rather than alongside a path`,
      );
    }
    if (closest - wall.halfWidth <= PLAYER_RADIUS) flushRuns += 1;
  }

  if (facts.walls.length > 0 && flushRuns < FLUSH_RUNS_FLOOR) {
    problems.push(
      `only ${flushRuns} of ${facts.walls.length} wall runs stand flush against paving ` +
        `(face within ${PLAYER_RADIUS} m of it); at least ${FLUSH_RUNS_FLOOR} should. Walls all ` +
        `holding the same polite distance off the kerb is the arrangement #417 asked to end`,
    );
  }

  return problems;
};

/**
 * **The lawns are open: no more loose fence and stone wall than this for every
 * 100 m of path.** Jim, 29 Dec 2026: *"there are too many walls and fences in
 * the park, we could reduce both by 50%"*.
 *
 * Measured on the runs that stand, against the paths they stand beside. The
 * park he said it of had 16.1 m of fence and 8.1 m of stone wall to every 100 m of
 * path; with half of each lifted it has 8.0 and 4.1. Each limit is midway, so
 * a park may have a few more or fewer than another and none may fill up again.
 */
const FENCE_PER_100M_OF_PATH = 12;
const STONE_PER_100M_OF_PATH = 6;

const wallsLeaveTheLawnsOpen: Invariant = (facts) => {
  let path = 0;
  for (const edge of facts.pathEdges) {
    for (let i = 1; i < edge.points.length; i += 1) {
      path += Math.hypot(edge.points[i]![0] - edge.points[i - 1]![0], edge.points[i]![1] - edge.points[i - 1]![1]);
    }
  }
  if (!(path > 0)) return ['no path was found to measure the walls against'];
  const problems: string[] = [];
  for (const [kind, most] of [['wood', FENCE_PER_100M_OF_PATH], ['stone', STONE_PER_100M_OF_PATH]] as const) {
    const runs = facts.walls.filter((wall) => wall.kind === kind);
    const metres = runs.reduce((sum, { from, to }) => sum + Math.hypot(to[0] - from[0], to[1] - from[1]), 0);
    const per = (100 * metres) / path;
    process.stderr.write(`wallsLeaveTheLawnsOpen: ${runs.length} ${kind} runs, ${metres.toFixed(1)} m beside ${path.toFixed(0)} m of path: ${per.toFixed(1)} m per 100 m, at most ${most}\n`);
    if (per > most) {
      problems.push(`${runs.length} ${kind} runs, ${metres.toFixed(1)} m of them beside ${path.toFixed(0)} m of path: ${per.toFixed(1)} m per 100 m, more than ${most}`);
    }
  }
  return problems;
};

/**
 * **No tree stands on the railway.** Issue #235.
 *
 * The twin of {@link wallsClearTheRailway}, and it did not exist because it
 * used to be unnecessary: `Scenery.isPlantable` refused anything beyond 55 m of
 * centre, which kept every tree well inside the outer railway by construction.
 * PR #216 retires that cap in favour of a distance-to-boundary test, which
 * opens the outer reaches — exactly where the railway runs — for planting, and
 * leaves the whole guarantee resting on `onRailway`'s 2.6 m fence with nothing
 * measuring the result.
 *
 * Written here **ahead of** that PR, deliberately. The gap is not reachable on
 * `main` today — trees still stop at 54.0 m — so this costs nothing now and
 * means #216 cannot land the problem silently. That is the same lesson as the
 * Sky Cruiser striking the fairy lights (#210): an obstacle class nobody
 * measured, because a since-retired assumption had made it unnecessary.
 *
 * The margin it is guarding is **not** generous. Measured on the canonical
 * seed, the closest tree's canopy reaches to **3.11 m** of the rail centre line
 * (then 3.26, then 3.58) against a `TRACK_CLEARANCE` of 1.3 — so 1.81 m of
 * slack on the worst tree in the park, today, before anything is widened.
 *
 * `TRACK_CLEARANCE` is the game's own half-width, and `footprint` is the tree's
 * real reach, so this asks the question in the units a collision would happen
 * in rather than in the scatter's own target.
 */
const treesClearTheRailway: Invariant = (facts) => {
  const fouls: string[] = [];
  for (const tree of facts.trees) {
    const gap = facts.distanceToRail(tree.x, tree.z) - tree.footprint;
    if (gap < TRACK_CLEARANCE) {
      fouls.push(
        `tree at ${fmt([tree.x, tree.z])} reaches to ${gap.toFixed(2)} m of the rail centre ` +
          `line (needs ${TRACK_CLEARANCE} m)`,
      );
    }
  }
  return fouls;
};

/**
 * How close any part of an entrance prop may come to the train's centre line
 * before it is standing where the carriage's own body actually passes.
 *
 * `TRACK_CLEARANCE` is the half-width anything counts as "inside the train"
 * within — the same number {@link wallsClearTheRailway} and
 * {@link treesClearTheRailway} hold walls and trees to. `CARRIAGE_BODY_HALF_WIDTH`
 * (`train/trainDimensions.ts`) is what the carriage is actually built to, so a
 * prop closer than their sum is inside the carriage's real geometry, not just
 * inside a safety margin around it. This is the hard minimum the game itself
 * would be broken by crossing — not `Entrance.WELCOME_SIGN_MIN_TRACK_CLEARANCE`,
 * which is the *placer's own target* (this minimum plus a metre of slack it
 * aims for); asserting the placer's target here would only prove the placer
 * agrees with itself, which is the mistake this file's own header warns against.
 */
const ENTRANCE_PROP_MIN_TRACK_CLEARANCE = TRACK_CLEARANCE + CARRIAGE_BODY_HALF_WIDTH;

/**
 * **Named entrance props whose built geometry must clear the railway.**
 *
 * One line per prop — the same shape as {@link INVARIANTS} itself — so a
 * future prop standing near the gate gets this check for free by giving its
 * `Group` a name and adding it here, rather than by writing a new invariant.
 */
const ENTRANCE_PROP_NAMES = ['welcome-sign'] as const;

/**
 * **No entrance prop stands on the railway.** Issue #303 (PR #303 QA).
 *
 * The welcome sign moved to just inside the gate (#298) and landed 0.63 m
 * from the train's *solved* centre line on the canonical seed — inside both
 * `TRACK_CLEARANCE` and the carriage's own body half-width at once. The cause
 * was structural, not a bad coordinate: `train/route.ts` solves the train's
 * loop from `PARK_LAYOUT` alone, **before** `Entrance` is built (see that
 * module's own doc), so nothing the solver avoided knew the sign would stand
 * there. `wallsClearTheRailway` and `treesClearTheRailway` above ask this
 * question of every wall and every tree; nothing before this asked it of a
 * prop, which is exactly the gap that let it through five seeds of CI.
 *
 * **Measured off the built mesh geometry** — every vertex of every prop in
 * {@link ENTRANCE_PROP_NAMES}, in world space, against `facts.distanceToRail`
 * (the same solved centre line the train itself runs on) — not off the
 * placement logic that positions the prop. `Entrance.findWelcomeSignSpot`
 * already asks a version of this question in order to *place* the sign;
 * re-deriving that same answer here would only prove the placer agrees with
 * itself, the exact failure mode this file's header warns against. This
 * walks the real triangles a player would actually see clip the train.
 *
 * Proven red on the bug it fixes: reverting `Entrance.ts`'s placement search
 * back to the fixed `(7, 56)` coordinate and re-running `test:procgen`
 * reports `entrance prop 'welcome-sign' comes within 0.63 m of the train's
 * centre line ... (needs 2.10 m)` on the canonical seed — the exact QA
 * measurement — before going green again once the search is restored.
 */
const entrancePropsClearTheRailway: Invariant = (facts) => {
  const fouls: string[] = [];
  const at = new Vector3();

  for (const propName of ENTRANCE_PROP_NAMES) {
    const prop = facts.world.entrance.group.getObjectByName(propName);
    if (!prop) {
      fouls.push(`entrance prop '${propName}' was not found anywhere in the built scene to measure`);
      continue;
    }
    prop.updateWorldMatrix(true, false);

    let worst = Infinity;
    let worstAt: readonly [number, number] = [0, 0];
    prop.traverse((child) => {
      if (!(child instanceof Mesh)) return;
      const position = child.geometry.getAttribute('position');
      if (!position) return;
      for (let i = 0; i < position.count; i += 1) {
        at.set(position.getX(i), position.getY(i), position.getZ(i)).applyMatrix4(child.matrixWorld);
        const gap = facts.distanceToRail(at.x, at.z);
        if (gap < worst) {
          worst = gap;
          worstAt = [at.x, at.z];
        }
      }
    });

    if (!Number.isFinite(worst)) {
      fouls.push(`entrance prop '${propName}' has no mesh geometry in the built scene to measure`);
      continue;
    }
    if (worst < ENTRANCE_PROP_MIN_TRACK_CLEARANCE) {
      fouls.push(
        `entrance prop '${propName}' comes within ${worst.toFixed(2)} m of the train's centre ` +
          `line at ${fmt(worstAt)} (needs ${ENTRANCE_PROP_MIN_TRACK_CLEARANCE.toFixed(2)} m: ` +
          `${TRACK_CLEARANCE} m TRACK_CLEARANCE + ${CARRIAGE_BODY_HALF_WIDTH} m carriage half-width)`,
      );
    }
  }

  return fouls;
};

/**
 * No two plots overlap.
 *
 * Pairs the manifest deliberately relates with `near` are exempt — that field
 * exists precisely to put two things close together (the ginormous slide flies
 * over the ground between the building and the ball pit), and the manifest's
 * own `min` is the whole rule for such a pair.
 */
const plotsDoNotOverlap: Invariant = (facts) => {
  const overlaps: string[] = [];
  for (let i = 0; i < facts.plots.length; i += 1) {
    for (let j = i + 1; j < facts.plots.length; j += 1) {
      const a = facts.plots[i]!;
      const b = facts.plots[j]!;
      if (facts.nearPairs.has(pairKey(a.id, b.id))) continue;
      const gap = Math.hypot(a.x - b.x, a.z - b.z) - a.boundingRadius - b.boundingRadius;
      if (gap < 0) overlaps.push(`${a.id} and ${b.id} overlap by ${(-gap).toFixed(2)} m`);
    }
  }
  return overlaps;
};

/** Every doormat and stall counter has ground a visitor can stand on. */
/**
 * **The park gate's arch stands over its own posts, and the way in stays
 * open.** Issue #480 — Jim, playing: *"There's a weird segment of a taurus
 * near the park edge."*
 *
 * The crossbar carried two rotations too many. `rotation.z = Math.PI` turned
 * the upper half of the torus — the arch shape — into the lower half, so it
 * hung down from the tops of the posts and drove its apex 1.34 m under the
 * paving; `rotation.y = Math.PI / 2` laid it *along* the path instead of
 * across it. What stood at the park's front door was two curved prongs coming
 * out of the ground either side of the way in, with nothing solid about them.
 *
 * Every number involved was right. The gate was the right width, the posts
 * stood in the right places, the arch was centred on the opening, and both
 * rotations read like framing. **Only the mesh's own world box says which way
 * it points**, which is why this is measured off the built scene.
 *
 * Three clauses:
 *
 * 1. **The arch's two ends come down on its two posts** — the meshes named
 *    beside it by `src/world/entrance/gateArch.ts`, found in the scene, not
 *    asked of the builder. A crossbar turned out of the gate plane takes its
 *    ends with it and lands nowhere near them.
 * 2. **The gate is solid where a child walks into it** — a stride in front of
 *    each post, inside the reach that post has over her. This is what fails
 *    if the gate loses its colliders, and it is the control on the probe:
 *    it has to be able to answer "no".
 *
 *    **Where that probe may not be pointed:** the gate line itself is
 *    blocked from wall to wall, because the park boundary keeps a child
 *    *inside* the park and a `PLAYER_RADIUS` body standing on the line
 *    overlaps the outside — 33 of 33 probes across the gate at z = 60 on the
 *    canonical seed, whatever the gate is doing. A clause probing there is
 *    green for a reason that has nothing to do with the gate, which is
 *    exactly how the first draft of this invariant passed the *broken*
 *    arch's own geometry.
 * 3. **Nothing hangs into that gap.** The lowest thing *over the opening*
 *    clears {@link TALLEST_CHILD_HEIGHT} — the park's tallest possible child,
 *    party hat and all, taken from the game rather than from the gate's own
 *    design. The broken arch reached below ground and failed this by 4.31 m.
 *
 *    **Measured by raycasting up through the opening, not off the bounding
 *    box**, and that is not a refinement — it is the difference between the
 *    clause working and the clause lying. `arch.minY - groundY` was right only
 *    while the gate was a half-torus crossbar held up by two *separate* post
 *    meshes, so the box's floor really was the underside of the span. The
 *    authored arch is one asset whose piers come down to the paving: the same
 *    expression reports **0.00 m of headroom** under a gate a child walks
 *    through on every arrival. It would have failed loudly for a correct arch
 *    having passed quietly for a broken one, which is this repo's own
 *    definition of a check that is not describing what it claims.
 *    See `scripts/gate-arch-measure.mts`.
 *
 * The arch itself is deliberately **not** solid: its feet are the piers,
 * which are, and the span is headroom over a child walking under it.
 */
/**
 * How far off its own pier an arch end may land and still be standing on it.
 *
 * **Derived from the asset, not chosen.** The gate's bounding box overshoots
 * each pier's centre by exactly that pier's own keep-out radius, by
 * construction — the widest thing on the pier is what
 * {@link GATE_POST_COLLIDER_RADIUS} is measured from — so the tolerance is
 * that plus a hand's width. It moved from 0.6 to 1.1 when the authored arch
 * replaced the half-torus, because the piers are wider than the old 0.28 m
 * tube, and it will move again by itself if the asset changes.
 *
 * Nothing about it is delicately chosen: the arch turned a quarter-turn out of
 * the gate plane put its ends **6.11 m** from the nearest post.
 */
const GATE_FOOT_TOLERANCE = GATE_POST_COLLIDER_RADIUS + 0.3;

/**
 * How far off square to the way out the gate may sit, as |cos| of the angle
 * between its long axis and the outward radial.
 *
 * 0.2 is about 11.5 degrees of lean, which is far more than a correctly built
 * gate ever has (it measures 0.00 on the canonical seed) and far less than the
 * 1.00 a gate laid flat along the path measures.
 */
const GATE_SQUARENESS_TOLERANCE = 0.2;

/**
 * How nearly the lettered face must point out of the park, as the cosine of
 * the angle between them. 0.8 is about 37 degrees of slop — generous, because
 * the failure this exists for is a **180 degree** one, which measures -1.00.
 */
const GATE_FACING_TOLERANCE = 0.8;

/**
 * How far inside the park the gate probe stands, in metres.
 *
 * Derived from the reach a gate post has over a child — `PLAYER_RADIUS` (0.62)
 * + {@link GATE_POST_COLLIDER_RADIUS} (0.55) = 1.17 m. `solid` is **inside**
 * that reach, so a body there must meet the pier (`'park gate pier'`, asked of
 * the physics world by name), which is what proves the posts carry colliders
 * at all.
 *
 * It must not be pointed at the gate line itself: the park boundary keeps a
 * child *inside* the park, so a `PLAYER_RADIUS` body standing on the line
 * overlaps the outside and every probe along it comes back blocked — 33 of 33
 * across the gate on the canonical seed, whatever the gate is doing.
 *
 * `open` (1.5 m, outside the posts' reach and clear of the boundary) is the
 * control: a body there must meet no pier, or the clause cannot say no. It is
 * also what the withheld walkability clause used, kept for whoever lands it
 * with issue #481's fix.
 */
const GATE_POST_PROBE_INSET = { solid: 1.0, open: 1.5 } as const;

const theParkGateArchStandsOverItsGateway: Invariant = (facts) => {
  const arch = facts.parkGateArch;
  if (!arch) {
    return [
      'NO SCENE OBJECT "park-gate-arch": the park has no front gate to measure. ' +
        'Either the entrance stopped building one or the crossbar lost its name, ' +
        'and either way every clause below would have passed vacuously.',
    ];
  }
  if (arch.posts.length !== 2) {
    return [
      `the park gate has ${arch.posts.length} named posts in the built scene, not 2 — ` +
        'clause 1 below has nothing to measure the arch against',
    ];
  }

  const fouls: string[] = [];

  // The axis the arch lies along, taken from the arch rather than from the
  // gate's design: the longer of its two horizontal extents. A crossbar turned
  // out of the gate plane takes this with it.
  const spanX = arch.maxX - arch.minX;
  const spanZ = arch.maxZ - arch.minZ;
  const alongX = spanX >= spanZ;
  const span = Math.max(spanX, spanZ);
  const half = span / 2;
  const along = (t: number): readonly [number, number] =>
    alongX ? [arch.centreX + t * half, arch.centreZ] : [arch.centreX, arch.centreZ + t * half];

  // 1. Each end of the arch comes down on a post. `GATE_FOOT_TOLERANCE` is
  // the arch's own tube plus a hand's width — a foot further off its post
  // than that is not standing on it.
  for (const t of [-1, 1] as const) {
    const [x, z] = along(t);
    let nearest = Infinity;
    for (const post of arch.posts) {
      nearest = Math.min(nearest, Math.hypot(x - post.x, z - post.z));
    }
    if (nearest > GATE_FOOT_TOLERANCE) {
      fouls.push(
        `the gate arch's ${t < 0 ? 'first' : 'second'} end at (${x.toFixed(2)}, ${z.toFixed(2)}) is ` +
          `${nearest.toFixed(2)} m from the nearest post — it is not standing on the gate, so it is ` +
          `pointing somewhere the gate does not go (it spans ${span.toFixed(2)} m along ` +
          `${alongX ? 'X' : 'Z'}, posts at ` +
          arch.posts.map((post) => `(${post.x.toFixed(2)}, ${post.z.toFixed(2)})`).join(' and '),
      );
    }
  }

  // 1b. **The gate spans its own gateway, and faces out of the park.**
  //
  // Clause 1 above can no longer see either of these, and that is worth
  // stating plainly rather than leaving as cover it does not give. It caught
  // #480 because the crossbar carried a rotation its posts did not — a
  // *disagreement* between two meshes. The authored arch is one asset, and
  // `gateArch.ts` derives the pier markers from the very rotation it turns
  // that asset by, so mesh and markers now turn together by construction:
  // clause 1 is green for a gate laid flat along the path, which was proved by
  // turning `outward` 90 degrees and watching it stay green.
  //
  // So these two ask the questions that survived. Both are measured against
  // the arch's own world position on the boundary rather than against
  // `ENTRANCE_ANGLE`, which is the constant the builder already used.
  const outwardLength = Math.hypot(arch.centreX, arch.centreZ);
  if (outwardLength < 1e-6) {
    fouls.push('the park gate stands at the middle of the park, so there is no outward direction to check it against');
  } else {
    const outX = arch.centreX / outwardLength;
    const outZ = arch.centreZ / outwardLength;

    // The gate must span *across* the way out, not along it: its long
    // horizontal axis is perpendicular to the outward radial.
    const alongX2 = arch.maxX - arch.minX >= arch.maxZ - arch.minZ;
    const spanDotOut = Math.abs(alongX2 ? outX : outZ);
    if (spanDotOut > GATE_SQUARENESS_TOLERANCE) {
      fouls.push(
        `the gate arch's long axis runs along ${alongX2 ? 'X' : 'Z'}, which is ${spanDotOut.toFixed(2)} of the ` +
          `way parallel to the outward direction (${outX.toFixed(2)}, ${outZ.toFixed(2)}) out of the park — ` +
          'the gate is lying along the path rather than spanning it, so there is nothing to walk under',
      );
    }

    // ...and the lettering faces the child arriving, not the fountain. The
    // *only* clause that can see a gate installed 180 degrees out: the box,
    // the piers, the headroom and the colliders are all identical either way.
    const facingOut = arch.forwardX * outX + arch.forwardZ * outZ;
    if (facingOut < GATE_FACING_TOLERANCE) {
      fouls.push(
        `the gate arch's lettered face points (${arch.forwardX.toFixed(2)}, ${arch.forwardZ.toFixed(2)}), only ` +
          `${facingOut.toFixed(2)} of the way towards the outward direction (${outX.toFixed(2)}, ` +
          `${outZ.toFixed(2)}) — LAND OF GOOD PLACES and the ferris-wheel roundel are turned in at the park ` +
          'instead of out at the child getting off the bus. Nothing about the arch\'s shape can catch this: ' +
          'an arch 180 degrees out has an identical bounding box.',
      );
    }
  }

  // 2. The gate is solid where a child bumps into it: a stride in front of
  // each post, inside the reach the post is supposed to have over her. This
  // is the clause that fails if the gate loses its colliders, and it is also
  // this probe's control — it must be able to answer "no" before an answer of
  // "yes" anywhere else is worth anything.
  //
  // **Asked of the pier by name.** A body stood in front of a post would also
  // be stopped by the boundary wall where the wall runs in alongside it
  // (-4.30, 59.00 on the canonical seed: pushed to z 58.47 whatever the pier
  // does), so "can she stand there?" cannot tell the pier from the wall — it
  // stayed green with the left pier's collider deleted. The physics world can
  // say *what* is in the way (`Physics.groundBlockers`, the column she would
  // occupy), so the question is whether the solid called `'park gate pier'` is
  // among them: decisive for each pier, with nothing left to mask.
  const toMiddle = Math.hypot(arch.centreX, arch.centreZ);
  const inward: readonly [number, number] =
    toMiddle > 1e-6 ? [-arch.centreX / toMiddle, -arch.centreZ / toMiddle] : [0, 0];
  const physics = facts.world.physics;
  physics.flush();
  const piersIn = (x: number, z: number): number | null => {
    const blockers = physics.groundBlockers(x, z, PLAYER_RADIUS, KID_HEIGHT);
    if (blockers === null) return null;
    return blockers.filter((c) => physics.infoOf(c)?.what === 'park gate pier').length;
  };
  const pierReach = PLAYER_RADIUS + GATE_POST_COLLIDER_RADIUS;
  let measured = 0;
  let controls = 0;
  for (const post of arch.posts) {
    const x = post.x + inward[0] * GATE_POST_PROBE_INSET.solid;
    const z = post.z + inward[1] * GATE_POST_PROBE_INSET.solid;
    const piers = piersIn(x, z);
    if (piers === null) {
      fouls.push(
        `no ground under (${x.toFixed(2)}, ${z.toFixed(2)}), ${GATE_POST_PROBE_INSET.solid} m in front of the gate pier ` +
          `at (${post.x.toFixed(2)}, ${post.z.toFixed(2)}) — there is nothing for the solidity clause to stand a body on`,
      );
      continue;
    }
    measured += 1;
    if (piers === 0) {
      fouls.push(
        `a child can stand at (${x.toFixed(2)}, ${z.toFixed(2)}), ${GATE_POST_PROBE_INSET.solid} m in front of ` +
          `the gate pier at (${post.x.toFixed(2)}, ${post.z.toFixed(2)}) — inside the ` +
          `${pierReach.toFixed(2)} m the pier is supposed to hold her off, and no solid called 'park gate pier' ` +
          'is in her way there, so the gate is not solid',
      );
    }
    // **The control: the same question, asked clear of the pier, must say no.**
    // A column that finds a pier everywhere (a pier solid grown to swallow the
    // gateway, a filter matching the whole world) would pass the clause above
    // for no reason that is the gate. Out beyond the pier's reach, a body must
    // touch no pier at all.
    const openX = post.x + inward[0] * GATE_POST_PROBE_INSET.open;
    const openZ = post.z + inward[1] * GATE_POST_PROBE_INSET.open;
    const openPiers = piersIn(openX, openZ);
    if (openPiers === null) continue;
    controls += 1;
    if (openPiers > 0) {
      fouls.push(
        `CONTROL: a body standing at (${openX.toFixed(2)}, ${openZ.toFixed(2)}), ${GATE_POST_PROBE_INSET.open} m in front of ` +
          `the gate pier at (${post.x.toFixed(2)}, ${post.z.toFixed(2)}) — outside the pier's ${pierReach.toFixed(2)} m ` +
          'reach — still meets the pier, so the solidity clause above cannot say no and proves nothing',
      );
    }
  }
  process.stderr.write(
    `the park gate's solidity clause measured ${measured} of ${arch.posts.length} piers by name ` +
      `('park gate pier', ${GATE_POST_PROBE_INSET.solid} m in front), with ${controls} controls ` +
      `(${GATE_POST_PROBE_INSET.open} m in front, which must meet none)\n`,
  );
  // A clause that measured neither pier is not a passing clause.
  if (measured === 0) {
    fouls.push(
      'neither gate pier could be measured for solidity: there is no ground in front of either, so this ' +
        'clause established nothing at all about whether the gate is solid. It must not report success ' +
        'about something it is not describing.',
    );
  }

  // **What this invariant deliberately does NOT assert, and why.** There is no
  // clause here that the gateway is *walkable* — that a child can actually get
  // from outside the gate to inside it — and that gap is real cover this check
  // does not give.
  //
  // It was written, it worked, and it found a defect that is not this one: the
  // park boundary is a seed-dependent spline while the gate is a fixed
  // constant at (0, 60), so on some seeds the boundary wall runs *across* the
  // opening. Measured 1.5 m inside the gate, the middle of the way in is
  // blocked on pool seed 288 (a chain of 0.18 m walls through (0.01, 57.76))
  // and on sweep seed 18 (through (-1.13, 59.87), the opening shut but for a
  // 1 m slot at x = 3.5). That is the two-definitions disease and it predates
  // this file's interest in the gate; it is issue #481, and the walkability
  // clause lands with its fix rather than being weakened to go green here.
  //
  // Announced on stderr on every run, passing or failing, because a green line
  // that implies cover it does not give is how the next agent inherits a false
  // belief — and Vitest only shows `console.log` from *failing* tests.
  process.stderr.write(
    'the park gate arch invariant asserts nothing about whether a child can walk through the gateway ' +
      '— the boundary crosses it on some seeds (#481); it covers only the arch spanning and facing its ' +
      'gateway, the piers being solid, and the headroom.\n' +
      'Its foot clause no longer covers a whole-gate rotation: mesh and pier markers are derived from one ' +
      'rotation in gateArch.ts, so they turn together and the clause stays green for a gate laid along the ' +
      'path. That case is covered by the squareness and facing clauses instead; the foot clause now only ' +
      'proves the markers the colliders use agree with the mesh that is drawn.\n',
  );

  // 3. Nothing of it hangs into that gap. Raycast up through the opening —
  // see the note on clause 3 above for why the bounding box cannot answer this.
  if (!(arch.headroom < Infinity)) {
    fouls.push(
      'nothing at all overhangs the park gateway: rays cast up through the opening hit no part of the ' +
        'arch, so there is no arch over the way in — and every headroom number below would have been ' +
        'vacuously generous',
    );
  } else if (arch.headroom < TALLEST_CHILD_HEIGHT) {
    const where = arch.lowestOverheadAt;
    fouls.push(
      `the gate arch comes down to ${arch.headroom.toFixed(2)} m over the opening` +
        (where ? ` at (${where.x.toFixed(2)}, ${where.z.toFixed(2)})` : '') +
        ` — less than the ${TALLEST_CHILD_HEIGHT} m of the tallest child the park can make, so she ` +
        'walks through it',
    );
  }

  return fouls;
};

const entrancesAreUsable: Invariant = (facts) => {
  const blocked: string[] = [];
  for (const entrance of facts.entrances) {
    if (standableNear(facts, entrance.x, entrance.z)) continue;
    blocked.push(
      `${entrance.id} at (${entrance.x.toFixed(1)}, ${entrance.z.toFixed(1)}) has no standable ` +
        `ground within ${SHORTFALL_TOLERANCE} m`,
    );
  }
  return blocked;
};

/**
 * No bush clump stands on the paving, or inside a plot.
 *
 * A bush slows whoever walks into it and is walked round by everybody else, so
 * one sitting on a path narrows it, and one inside a booth's plot is furniture
 * in a room it does not belong to. Held to the clump's **own ground** (its
 * planned 0.85 m, not the thin stem that is all of it that is solid since 26
 * December 2026: what is solid is `check:soft-bushes`' to measure) against the paved *surface*, not the centre line,
 * so the number comes from the built park rather than from the generator's
 * `isPlantable` clearance. Re-deriving that clearance here would only prove the
 * scatter agrees with itself.
 *
 * There was no bush invariant before this one, and nothing to write it against:
 * bushes had no observable output at all until {@link BushFact}. That is the
 * gap that let a fill-to-108 loop quietly re-roll every clump in the park each
 * time a path moved — see `Scenery.ts`'s `BUSH_BUDGET`.
 */
const bushesStandOnOpenGround: Invariant = (facts) => {
  const fouls: string[] = [];
  for (const bush of facts.bushes) {
    const where = `bush at (${bush.x.toFixed(1)}, ${bush.z.toFixed(1)})`;
    const paving = distanceToOtherPaving(facts, '', [bush.x, bush.z]);
    if (paving < bush.radius) {
      fouls.push(
        `${where} overlaps the paving by ${(bush.radius - paving).toFixed(2)} m ` +
          `— a child walking the path has to go round it`,
      );
    }
    for (const plot of facts.plots) {
      const gap = Math.hypot(bush.x - plot.x, bush.z - plot.z) - plot.boundingRadius - bush.radius;
      if (gap < 0) fouls.push(`${where} stands ${(-gap).toFixed(2)} m inside ${plot.id}'s plot`);
    }
  }
  return fouls;
};

/** No two trees grow through each other. */
const treesDoNotInterpenetrate: Invariant = (facts) => {
  const overlaps: string[] = [];
  for (let i = 0; i < facts.trees.length; i += 1) {
    for (let j = i + 1; j < facts.trees.length; j += 1) {
      const a = facts.trees[i]!;
      const b = facts.trees[j]!;
      const gap = Math.hypot(a.x - b.x, a.z - b.z) - a.footprint - b.footprint;
      if (gap < 0) {
        overlaps.push(
          `trees at (${a.x.toFixed(1)}, ${a.z.toFixed(1)}) and ` +
            `(${b.x.toFixed(1)}, ${b.z.toFixed(1)}) interpenetrate by ${(-gap).toFixed(2)} m`,
        );
      }
    }
  }
  return overlaps;
};

/**
 * No tree grows into a wall.
 *
 * Measured canopy edge to wall face: `TreeFact.footprint` is the furthest any
 * part the tree is actually built from reaches away from its trunk, and
 * `halfWidth` is the widest part of the wall (a stone wall's coping stone
 * overhangs its own courses), so this is the gap between the two things a
 * child can see and walk between.
 *
 * Held to {@link WALKABLE_GAP} for the same reason `wallsDoNotClash` is. Every
 * tree gets a collider of its own, so a tree beside a wall is two solid
 * obstacles: a slot between them narrower than two player radii is not a way
 * through, it is a dead end that looks like a way through — and the six-year-
 * old this park is for will try to run down it. Requiring the clearance at the
 * canopy edge rather than at the trunk is also what keeps a wall from
 * vanishing into a bush of leaves, which is the visible half of the same bug.
 */
const treesKeepOffWalls: Invariant = (facts) => {
  const fouls: string[] = [];
  for (const tree of facts.trees) {
    for (const wall of facts.walls) {
      const gap =
        segmentDistance([tree.x, tree.z], [tree.x, tree.z], wall.from, wall.to) -
        wall.halfWidth -
        tree.footprint;
      if (gap < WALKABLE_GAP) {
        fouls.push(
          `tree at (${tree.x.toFixed(1)}, ${tree.z.toFixed(1)}) reaching ` +
            `${tree.footprint.toFixed(2)} m leaves ${gap.toFixed(2)} m to the ${wall.kind} run ` +
            `(${fmt(wall.from)}->${fmt(wall.to)})`,
        );
      }
    }
  }
  return fouls;
};

/**
 * **No bush grows through a wall or out of a tree.**
 *
 * Issue #500, and it had been true since walls and trees both existed: the
 * bush scatter's whole idea of an obstacle was `isPlantable` — paving, plots,
 * the railway, ride exits, the plaza — so nothing else could refuse it a spot.
 * Measured on the built park across these five seeds before the fix: **64
 * clumps standing inside a wall run** (worst 1.17 m, through a wooden fence a
 * child can see straight through) and **653 inside a tree's own footprint**
 * (worst 3.89 m, a clump growing out of a trunk).
 *
 * About eighty invariants missed it for one reason: **every one of them names
 * the pair it checks**, and nobody had written `bushesKeepOffWalls`. This one
 * names two more pairs and is therefore the same shape of thing — it is here
 * to hold the fix on `main` until the universal deny-by-default sweep
 * (`feat/universal-overlap-invariant`, blocked on this issue and #501) lands
 * and subsumes it. **When that merges, delete this**; a narrower check kept
 * beside a wider one is two definitions of one rule, which is this repo's
 * most-repeated bug.
 *
 * Measured off the built park, in the game's own published numbers: a clump's
 * `radius` is the collider a walking child actually meets, a wall's
 * `halfWidth` is what it is drawn at, and a tree's `footprint` is derived from
 * the parts it is really built from. Nothing here re-derives the scatter's own
 * clearances, which would only prove the generator agrees with itself.
 *
 * Threshold zero: touching is legal and a bush against a fence is a good look.
 * It is *sharing ground* that a player sees as a bush sprouting through rails.
 */
const bushesGrowThroughNothing: Invariant = (facts) => {
  const fouls: string[] = [];
  for (const bush of facts.bushes) {
    const where = `bush at (${bush.x.toFixed(1)}, ${bush.z.toFixed(1)})`;
    for (const wall of facts.walls) {
      const overlap =
        wall.halfWidth +
        bush.radius -
        segmentDistance([bush.x, bush.z], [bush.x, bush.z], wall.from, wall.to);
      if (overlap > 0) {
        fouls.push(
          `${where} stands ${overlap.toFixed(2)} m inside the ${wall.kind} run ` +
            `(${fmt(wall.from)}->${fmt(wall.to)}) — it grows through the rails`,
        );
      }
    }
    for (const tree of facts.trees) {
      const overlap =
        tree.footprint + bush.radius - Math.hypot(bush.x - tree.x, bush.z - tree.z);
      if (overlap > 0) {
        fouls.push(
          `${where} stands ${overlap.toFixed(2)} m inside the footprint of the tree at ` +
            `(${tree.x.toFixed(1)}, ${tree.z.toFixed(1)}) reaching ${tree.footprint.toFixed(2)} m`,
        );
      }
    }
  }
  // What this ran against, on every run including a green one — a count of
  // zero fouls means nothing unless you know how many pairs produced it.
  process.stderr.write(
    `[bushes grow through nothing] swept ${facts.bushes.length} clumps x ` +
      `${facts.walls.length} wall runs and ${facts.trees.length} trees; ` +
      `NOT covered: a clump's drawn blobs, which reach up to 2.15 m while ` +
      `PlacedBush.radius publishes 0.85 m, so a leaf overhanging a wall it ` +
      `does not stand in is invisible here\n`,
  );
  return fouls;
};

/** No lamp stands in anything: another lamp, a wall, a plot, or the railway. */
const lampsTouchNothing: Invariant = (facts) => {
  const fouls: string[] = [];
  for (let i = 0; i < facts.lamps.length; i += 1) {
    const [x, z] = facts.lamps[i]!;
    const where = `lamp at (${x.toFixed(1)}, ${z.toFixed(1)})`;

    for (let j = i + 1; j < facts.lamps.length; j += 1) {
      const [ox, oz] = facts.lamps[j]!;
      const gap = Math.hypot(x - ox, z - oz);
      if (gap < WALKABLE_GAP) fouls.push(`${where} is ${gap.toFixed(2)} m from another lamp`);
    }
    for (const wall of facts.walls) {
      const gap = segmentDistance([x, z], [x, z], wall.from, wall.to) - wall.halfWidth;
      if (gap < 0) fouls.push(`${where} stands in a ${wall.kind} wall`);
    }
    for (const plot of facts.plots) {
      const gap = Math.hypot(x - plot.x, z - plot.z) - plot.boundingRadius;
      if (gap < 0) fouls.push(`${where} stands inside plot ${plot.id}`);
    }
    const rail = facts.distanceToRail(x, z);
    if (rail < TRACK_CLEARANCE) {
      fouls.push(`${where} is ${rail.toFixed(2)} m from the rail centre line`);
    }
  }
  return fouls;
};

/**
 * Every ride's exit (GAME_DESIGN.md's EXIT rule, 28 July 2026) is clear
 * ground a rider of the player's own radius can actually stand on, and the
 * real nav lattice can actually route a child there from the entrance —
 * proving `paths.ts`'s exit nodes are not just present in the graph but
 * genuinely usable, the same "measure the built park" standard every other
 * invariant here holds to.
 */
const rideExitsAreUsable: Invariant = (facts) => {
  const problems: string[] = [];
  for (const exit of facts.exits) {
    const at = `${exit.id} at (${exit.x.toFixed(1)}, ${exit.z.toFixed(1)})`;
    if (!facts.isStandable(exit.x, exit.z)) problems.push(`${at} is not clear ground`);
    if (!facts.reachableFromEntrance(exit.x, exit.z)) {
      problems.push(`${at} is not reachable from the entrance`);
    }
  }
  return problems;
};

/**
 * **Every doormat in the park can be walked to from the gate** — every anchor
 * entrance and every stall's stand point, routed on the real nav lattice.
 *
 * The railway fences the park into pieces a child can only cross by bridge,
 * and a loop that pinches back on itself can fence a doormat into a pocket no
 * bridge reaches. Seed 24 on eng/sphere-six-reds did exactly that to
 * `stall.spookyHouse` (a 528 m2 lobe behind a 4.0 m neck, both bridge sites
 * on the far side), and seed 451 did it to the Rail Race stall. Neither was
 * caught here only because `crossings.ts` refused the illegal path first; this
 * asks the question of the built park directly, so a pocket whose path was
 * simply never drawn is caught too. `train/route.ts`'s
 * `loopLeavesEveryDestinationOnTheCrossing` is what keeps it green.
 */
const everyDoormatIsReachableFromTheGate: Invariant = (facts) => {
  const complaints: string[] = [];
  for (const entrance of facts.entrances) {
    if (!facts.reachableFromEntrance(entrance.x, entrance.z)) {
      complaints.push(
        `${entrance.id} at ${fmt([entrance.x, entrance.z])} cannot be walked to from the park entrance`,
      );
    }
  }
  process.stderr.write(
    `everyDoormatIsReachableFromTheGate: routed to ${facts.entrances.length} doormat(s) on seed ${facts.seed}\n`,
  );
  if (facts.entrances.length === 0) complaints.push('the built park has no doormats — this asserted nothing');
  return complaints;
};

/**
 * **Where a door is drawn, on the lawn a path should arrive at**: on the door
 * trigger's own outward axis, at the furthest reach along it of the mesh that
 * *is* the door's front — the castle's `entrance-steps` (so, the foot of its
 * steps) and the hotel tower's `tower-door-glow` (the recess panel its sliding
 * leaves stand in front of). Read off the built scene, so a door that moves in
 * the art moves this with it. `null` when the mesh is not in the scene, which
 * is reported, never skipped.
 */
function drawnDoorstep(facts: ParkFacts, band: PortalBand, meshName: string): readonly [number, number] | null {
  let root: Object3D = facts.world.garden.group;
  while (root.parent) root = root.parent;
  const mesh = root.getObjectByName(meshName);
  if (!mesh) return null;
  mesh.updateWorldMatrix(true, true);
  const outX = Math.sin(band.yaw);
  const outZ = Math.cos(band.yaw);
  // Every drawn vertex, through every instance — not a bounding box, whose
  // corners overreach the panel's own face once the door is turned off-axis.
  let reach = -Infinity;
  const vertex = new Vector3();
  const instance = new Matrix4();
  const world = new Matrix4();
  mesh.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const position = object.geometry.getAttribute('position');
    const count = object instanceof InstancedMesh ? object.count : 1;
    for (let i = 0; i < count; i += 1) {
      if (object instanceof InstancedMesh) {
        object.getMatrixAt(i, instance);
        world.multiplyMatrices(object.matrixWorld, instance);
      } else {
        world.copy(object.matrixWorld);
      }
      for (let v = 0; v < position.count; v += 1) {
        vertex.fromBufferAttribute(position, v).applyMatrix4(world);
        reach = Math.max(reach, (vertex.x - band.centreX) * outX + (vertex.z - band.centreZ) * outZ);
      }
    }
  });
  if (!Number.isFinite(reach)) return null;
  return [band.centreX + outX * reach, band.centreZ + outZ * reach];
}

/**
 * **The drawn paving goes all the way to every door — continuous from the
 * gate, and touching the doormat itself.**
 *
 * Jim, 1 October 2026: *"will this work finally give us paths that actually go
 * to the attractions like up to the doors of the hotel?"*
 * {@link everyDoormatIsReachableFromTheGate} could not answer that: it asks
 * whether a child can *walk* to each doormat on the nav lattice, and lawn is
 * walkable, so a path that stops three metres short of the hotel's door — or
 * runs down the castle's side wall and never reaches its front door at all —
 * passes it. Measured on the canonical seed before this existed: the castle's
 * path ended 12 m from its front door, round the corner, and the hotel's 3.4 m
 * short across the lawn.
 *
 * So this asks the drawn paving itself. Every triangle of `path-surface` and
 * `path-kerb`, as built and draped, is rasterised in plan
 * ({@link rasterisePaving}) and flooded from the paving at the gate; two cells
 * join only where their paving is within a child's step-up of each other, so a
 * deck does not join the lawn under it, and only through paving a child can
 * stand on ({@link walkablePaving}) — a ribbon that reaches the castle's steps
 * by running under the castle is continuous in plan and no path on the ground
 * (seed 5, 2 Oct 2026: 24 m of it, passed by the plan-only flood). Then every destination must have that
 * gate-joined paving within her own radius ({@link PLAYER_RADIUS}) — she can
 * stand on the doormat with a foot on the path:
 *
 * - **every exterior door** — the hotel tower's and the castle's front door —
 *   where its front is *drawn* ({@link drawnDoorstep}: the hotel's sliding
 *   doors at the back of their recess, the foot of the castle's steps), read
 *   off the built scene, not off the layout's `entrance` the router aims at;
 * - **every other anchor's entrance** (the rides whose fence gap is built
 *   facing it), **every stall's stand point**, **every station's** and **every
 *   ride exit**.
 */
/** The castle's front door — the one of its door bands that opens onto the park. */
function castleFrontDoorBand(facts: ParkFacts): PortalBand | null {
  return facts.world.building.doorBands().find((band) => facts.boundary.distanceToEdge(band.centreX, band.centreZ) > 0) ?? null;
}

const drawnPavingReachesEveryDoor: Invariant = (facts) => {
  const meshes: Mesh[] = [];
  facts.world.garden.group.traverse((object) => {
    if (object instanceof Mesh && isPathLayer(object.name)) meshes.push(object);
  });
  if (meshes.length !== PATH_LAYERS.length) {
    return [`expected every drawn path layer, found ${meshes.length} — this invariant is measuring nothing`];
  }
  const raster = rasterisePaving(meshes);
  const gate = facts.pathNodes.find((node) => node.kind === 'gate');
  if (!gate) return ['the path graph has no gate node to flood the paving from'];
  const atGate = distanceToCell(raster, gate.x, gate.z, PLAYER_RADIUS, (k) => isPaved(raster, k));
  if (!atGate.at) return [`no drawn paving within ${PLAYER_RADIUS} m of the gate at ${fmt([gate.x, gate.z])}`];
  // Joined only through paving a child can stand on: a path that reaches a
  // door by running under the castle (seed 5, 2 Oct 2026, 24 m of it) is a
  // continuous ribbon in plan and no path at all on the ground.
  const walkable = walkablePaving(facts, meshes, raster);
  if (typeof walkable === 'string') return [walkable];
  const joined = floodPaving(raster, cellOf(raster, atGate.at[0], atGate.at[1]), BUILDING_STEP_UP, walkable.allowed);

  const doors: { id: string; at: readonly [number, number] | null }[] = [];
  const complaints: string[] = [];
  // The doors that open onto the park, each with the mesh that is its
  // front. The Reptile House's door is Sunny's mouth, so its front is the
  // mouth's pink lining (`rh-mouth`), the lips.
  const bands = [
    { band: facts.world.hotel.towerDoorBand(), front: 'tower-door-glow' },
    { band: castleFrontDoorBand(facts), front: 'entrance-steps' },
    { band: facts.world.reptileHouse.doorBands()[0] ?? null, front: 'rh-mouth' },
    // The Library's door (#716) is reached up its steps, so its front — where
    // the paving arrives and runs in under — is the steps' (`library.glb`'s
    // `shell-steps`).
    { band: facts.world.library.doorBands()[0] ?? null, front: 'shell-steps' },
    // The arcade's coin-door (#791): its front is the door frame, the only
    // thing at child height proud of the facade (`ARCADE_CONTRACT.md`).
    { band: facts.world.arcade.doorBands()[0] ?? null, front: 'ext-door-frame' },
    { band: facts.world.planetarium.doorBands()[0] ?? null, front: 'planetarium-body' },
    { band: facts.world.penguinHouse.doorBands()[0] ?? null, front: 'penguin-house-outside' },
  ];
  let overlapsMeasured = 0;
  for (const { band, front } of bands) {
    const at = band ? drawnDoorstep(facts, band, front) : null;
    doors.push({ id: band ? band.what : `the door '${front}' stands in`, at });
    if (!band || !at) continue;
    // **And on in under it.** The paving overlaps the door by
    // {@link DOOR_PAVING_OVERLAP} — Jim, 3 Oct 2026: "like 1 m under, so that
    // there is overlap and zero gap" — so a gap at a door cannot come back.
    // Asked of any drawn paving, square in along the door's own axis.
    overlapsMeasured += 1;
    const inX = -Math.sin(band.yaw);
    const inZ = -Math.cos(band.yaw);
    for (let d = 0; d <= DOOR_PAVING_OVERLAP - PAVING_CELL + 1e-9; d += 0.1) {
      if (isPaved(raster, cellOf(raster, at[0] + inX * d, at[1] + inZ * d))) continue;
      complaints.push(
        `${band.what}: the paving stops ${d.toFixed(2)} m in under the door's drawn front at ${fmt(at)}, short of the ` +
          `${DOOR_PAVING_OVERLAP} m overlap — a gap can show between the path and the door`,
      );
      break;
    }
  }
  const doored = new Set(['anchor:hotel', 'anchor:building']);
  for (const entrance of facts.entrances) {
    if (!doored.has(entrance.id)) doors.push({ id: entrance.id, at: [entrance.x, entrance.z] });
  }
  for (const zone of facts.world.interactZones()) {
    if (zone.id.startsWith('train-station-')) doors.push({ id: zone.id, at: [zone.standX, zone.standZ] });
  }
  for (const exit of facts.exits) doors.push({ id: exit.id, at: [exit.x, exit.z] });

  let worst = 0;
  for (const door of doors) {
    if (!door.at) {
      complaints.push(`${door.id}: its drawn front was not found in the built scene — nothing to measure`);
      continue;
    }
    const [x, z] = door.at;
    const reach = distanceToCell(raster, x, z, 30, (k) => joined[k] === 1);
    worst = Math.max(worst, reach.distance);
    if (reach.distance <= PLAYER_RADIUS) continue;
    const any = distanceToCell(raster, x, z, 30, (k) => isPaved(raster, k));
    complaints.push(
      `${door.id}'s doormat at ${fmt(door.at)} is ${Number.isFinite(reach.distance) ? reach.distance.toFixed(2) : 'over 30'} m ` +
        `from the paving that joins the gate${reach.at ? ` (nearest at ${fmt(reach.at)})` : ''}` +
        (any.distance + PAVING_CELL < reach.distance
          ? ` — there is paving ${any.distance.toFixed(2)} m away, but it does not join up with the gate's`
          : ' — lawn between the path and the door') +
        ` (a child's radius is ${PLAYER_RADIUS} m)`,
    );
  }
  process.stderr.write(
    `  drawnPavingReachesEveryDoor: ${doors.length} doormats (${bands.length} built doors) against ` +
      `${raster.triangles} paving triangles on seed ${facts.seed}, joined only through ground a child can reach ` +
      `(${walkable.decorativeTriangles} triangle(s) of declared-unwalked door apron allowed); worst ${worst.toFixed(2)} m; ` +
      `${overlapsMeasured} door overlap(s) of ${DOOR_PAVING_OVERLAP} m asserted\n`,
  );
  if (doors.length === 0) complaints.push('no doormat was measured — this asserted nothing');
  return complaints;
};

/**
 * How far a stretch of drawn paving may stand from the nearest nav-lattice cell
 * a child can reach and still be "walkable": her own radius plus one lattice
 * cell — the lattice is {@link NAV_CELL}-coarse and keeps her centre a radius
 * off every collider, so paving lapping up to a wall or a door's steps is
 * within this of a cell she reaches; paving under a building is not.
 */
const WALKABLE_PAVING_REACH = PLAYER_RADIUS + 0.5;

/**
 * **Which paved cells a child can actually stand on**: within
 * {@link WALKABLE_PAVING_REACH} of a nav-lattice cell the entrance's flood
 * reaches ({@link ParkFacts.reachableGroundCells}) — or paving the generator
 * draws but declares unwalked (a door apron behind its trigger, the hotel's
 * recess: `pathGraph.ts`'s `decorativeOwners`). Paving under a building, inside
 * a solid or in a sealed pocket is neither.
 */
function walkablePaving(facts: ParkFacts, meshes: readonly Mesh[], raster: PavingRaster): { readonly allowed: (k: number) => boolean; readonly decorativeTriangles: number } | string {
  const decorative = new Map<Mesh, Set<number>>();
  for (const mesh of meshes) {
    // The kerb stones' bar is no route's, and nothing of it is declared unwalked.
    const owners = mesh.name === 'kerb-strip' ? new Int32Array(0) : mesh.userData['vertexOwners'];
    const unwalked = mesh.name === 'kerb-strip' ? new Int32Array(0) : mesh.userData['decorativeOwners'];
    if (!(owners instanceof Int32Array) || !(unwalked instanceof Int32Array)) {
      return `the drawn ${mesh.name} carries no route owners — pathGraph.ts has changed and nothing can be attributed`;
    }
    decorative.set(mesh, new Set(unwalked));
  }
  let decorativeTriangles = 0;
  const declared = rasterisePaving(meshes, raster.cell, (mesh, vertex) => {
    const keep = decorative.get(mesh)!.has((mesh.userData['vertexOwners'] as Int32Array | undefined)?.[vertex] ?? NaN);
    if (keep) decorativeTriangles += 1;
    return !keep;
  });
  const cells = facts.reachableGroundCells();
  if (cells.length === 0) return 'the entrance reaches no nav-lattice cell at all — this measured nothing';
  const bucket = WALKABLE_PAVING_REACH;
  const buckets = new Map<string, number[]>();
  for (let i = 0; i < cells.length; i += 2) {
    const key = `${Math.floor(cells[i]! / bucket)},${Math.floor(cells[i + 1]! / bucket)}`;
    const list = buckets.get(key);
    if (list) list.push(cells[i]!, cells[i + 1]!);
    else buckets.set(key, [cells[i]!, cells[i + 1]!]);
  }
  const nearReached = (x: number, z: number): boolean => {
    const bx = Math.floor(x / bucket);
    const bz = Math.floor(z / bucket);
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        const list = buckets.get(`${bx + dx},${bz + dz}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i += 2) {
          if (Math.hypot(list[i]! - x, list[i + 1]! - z) <= WALKABLE_PAVING_REACH) return true;
        }
      }
    }
    return false;
  };
  const allowed = (k: number): boolean => {
    const [x, z] = cellCentre(raster, k);
    if (isPaved(declared, cellOf(declared, x, z))) return true;
    return nearReached(x, z);
  };
  return { allowed, decorativeTriangles };
}

/** The drawn path layers, or a complaint that they are missing. */
function drawnPathLayers(facts: ParkFacts): Mesh[] | string {
  const meshes: Mesh[] = [];
  facts.world.garden.group.traverse((object) => {
    if (object instanceof Mesh && isPathLayer(object.name)) meshes.push(object);
  });
  return meshes.length === PATH_LAYERS.length ? meshes : `expected every drawn path layer, found ${meshes.length} — this measured nothing`;
}

/** Gathers flagged raster cells into places a few metres across, for one complaint each. */
function gatherPlaces<T>(
  raster: PavingRaster,
  flagged: readonly { k: number; detail: T }[],
  /** True when `a` is worse than `b`. */
  worse: (a: T, b: T) => boolean,
): { at: readonly [number, number]; cells: number; worst: T }[] {
  const places: { at: readonly [number, number]; cells: number; worst: T }[] = [];
  for (const { k, detail } of flagged) {
    const at = cellCentre(raster, k);
    const near = places.find((place) => Math.hypot(place.at[0] - at[0], place.at[1] - at[1]) < 6);
    if (near) {
      near.cells += 1;
      if (worse(detail, near.worst)) near.worst = detail;
    } else places.push({ at, cells: 1, worst: detail });
  }
  return places;
}

/**
 * How far a paving cell's centre may stand inside a solid before it counts:
 * half a raster cell, so the rasterising cannot itself be the finding — a kerb
 * laid flush against a garden wall, its edge on the wall's face, is not paving
 * under the wall.
 */
const UNDER_A_SOLID_TOLERANCE = PAVING_CELL / 2;

/**
 * The solids paving may not lie under: buildings, booths and the boundary wall
 * — every solid their builders file under these owners (`Physics.ownedBy`),
 * less what a path runs under or over by design ({@link isABodyOver}). Garden walls stand flush along paths by design
 * (`wallsRunAlongsideAPath`), the fountain's rim stands on the plaza, and a
 * lamp may stand at a path's edge; those are counted on every run, not judged.
 */
const BUILT_SOLIDS: ReadonlySet<string> = new Set(['castle', 'hotel', 'reptile house', 'library', 'arcade', 'planetarium', 'penguin house', 'booth', 'boundary wall']);

/**
 * **No drawn paving lies under a building, a booth or the boundary wall.**
 *
 * Found on 2 October 2026 by a walkability probe over the accepted parks:
 * paving drawn under the back of stall booths (seed 11 near (-41, 29.6)),
 * along and under the boundary wall (seed 3), under the castle's corners
 * (seed 13). Every one of those is a ribbon a child can see and cannot walk.
 *
 * Measured off the drawn `path-surface` and `path-kerb`, rasterised in plan,
 * against the **physics world** — the one owner of every footprint: a paved
 * cell whose centre stands more than {@link UNDER_A_SOLID_TOLERANCE} inside a
 * solid filed under a building, a booth or the boundary wall
 * ({@link BUILT_SOLIDS}), found by a ray up from the ground at the cell along
 * her up ({@link solidAbove}) and how far in by marching out to its edge
 * ({@link depthInto}). A ribbon into a booth's
 * hollow middle crosses its walls, so it is caught here too. Paving shut in
 * where nobody can reach, under none of these, is counted on every run but not
 * judged.
 *
 * Two kinds of paving are let through, and counted on every run: what a
 * bridge carries (its kerb runs under its own parapets by design; the bridge
 * invariants own it), and the door allowances `pathGraph.ts` builds the door
 * aprons with — every door's overlap, {@link DOOR_PAVING_OVERLAP} in under the
 * door so path and door meet with no gap (Jim, 3 Oct 2026), and the hotel's
 * recess behind its trigger. Each is a rectangle the apron's own width; paving
 * anywhere else under a building is judged.
 */
/**
 * **A booth's hollow middle is part of the booth.** Its colliders are four
 * walls round a hollow (`boothFootprint.ts`), so a paving patch that stops
 * inside the hollow, touching no wall, is under no collider at all. QA found
 * exactly that on #705's preview, seed 5 restart 2: ten paving triangles inside
 * the Sky Cruiser booth, up to 0.8 m behind its centre, with this measure
 * unable to see them. So the booth's whole body is asked as well, off
 * `StallFact.footprint` (the drawn spot and yaw, through the colliders' own
 * `boothCorners`). Returns how far inside the body the point is, or null.
 */
function boothHollowAt(facts: ParkFacts, x: number, z: number): { id: string; depth: number } | null {
  for (const stall of facts.stalls) {
    const quad = stall.footprint;
    let inside = true;
    let depth = Infinity;
    for (let i = 0; i < quad.length && inside; i += 1) {
      const [ax, az] = quad[i]!;
      const [bx, bz] = quad[(i + 1) % quad.length]!;
      const length = Math.hypot(bx - ax, bz - az) || 1;
      // Signed distance to this edge, positive towards the quad's centre.
      const cross = ((bx - ax) * (z - az) - (bz - az) * (x - ax)) / length;
      const [cx, cz] = [stall.drawnX, stall.drawnZ];
      const centreSide = Math.sign((bx - ax) * (cz - az) - (bz - az) * (cx - ax)) || 1;
      const d = cross * centreSide;
      if (d <= UNDER_A_SOLID_TOLERANCE) inside = false;
      depth = Math.min(depth, d);
    }
    const { round } = stall.box;
    if (round !== undefined) depth = Math.min(depth, round - Math.hypot(x - stall.drawnX, z - stall.drawnZ));
    if (inside && depth > UNDER_A_SOLID_TOLERANCE) return { id: stall.id, depth };
  }
  return null;
}

/**
 * **The Library's plinth and steps are part of its body.** She walks up onto
 * them, and the cella's ring is a hollow, so a ray from the ground up through
 * the hollow middle of an 18 x 14 m slab meets none of its stone. So the body
 * is asked as well, off the measured plan in the building's own frame at the
 * ground's height. Returns how far
 * inside the plinth's footprint the point is, or null. The door's own overlap
 * in under the steps is a door allowance, let through before this is asked.
 */
function libraryBodyAt(facts: ParkFacts, x: number, z: number): number | null {
  const { frame, plan } = facts.world.library;
  const local = frame.toLocal(x, terrainHeight(x, z), z, libraryScratch);
  const depth = Math.min(plan.plinthHalfX - Math.abs(local.x), local.z - plan.plinthBackZ, plan.stepFrontZ - local.z);
  return depth > UNDER_A_SOLID_TOLERANCE ? depth : null;
}
const libraryScratch = new Vector3();

/** One stretch of door apron paving may lie under a building — see `pathGraph.ts`'s `doorAllowances`. */
interface DoorAllowance {
  readonly what: string;
  readonly from: readonly [number, number];
  readonly to: readonly [number, number];
  readonly halfReach: number;
}

/** The door allowances the drawn paving was built with, or a complaint that there are none to read. */
function doorAllowancesOf(meshes: readonly Mesh[]): readonly DoorAllowance[] | string {
  const surface = meshes.find((mesh) => mesh.name === 'path-surface');
  const allowances = surface?.userData['doorAllowances'];
  return Array.isArray(allowances)
    ? (allowances as DoorAllowance[])
    : 'the drawn path-surface carries no door allowances — pathGraph.ts has changed and the door overlap cannot be told apart';
}

/** Does (x, z) lie in the allowance's rectangle — from its start to its end, `halfReach` either side? */
function inAllowance(allowance: DoorAllowance, x: number, z: number): boolean {
  const [ax, az] = allowance.from;
  const [bx, bz] = allowance.to;
  const length = Math.hypot(bx - ax, bz - az);
  if (length < 1e-9) return false;
  const ux = (bx - ax) / length;
  const uz = (bz - az) / length;
  const along = (x - ax) * ux + (z - az) * uz;
  const across = Math.abs(-(x - ax) * uz + (z - az) * ux);
  return along >= 0 && along <= length && across <= allowance.halfReach;
}

/**
 * **A body a path may not run under** — a solid of {@link BUILT_SOLIDS}'
 * owners that is not one of the things a path runs under or over by design:
 * the slide's chute (a ride, overhead for most of its run), a floor she walks
 * on rather than a thing in her way (the ball pit's floor, the castle's plaza,
 * the Library's ramp — laid on its door's own paving and rolled up from it),
 * the ball pit's wall and rim (a kerb she steps onto, its top under her step:
 * a path runs up to the pit and the rim stands on its last half metre, as the
 * fountain's rim stands on the plaza),
 * a booth's awning or parasol (a stall's customers stand under them), and the
 * undrawn leash at the park's edge (not masonry, and paving *outside* the park
 * is {@link noDrawnPavingOutsideThePark}'s). A name is the whole of what the
 * physics world says about what a solid is; each is a measured case, listed
 * with its count on every run by the invariant that asks.
 */
function isABodyOver(facts: ParkFacts, info: SolidInfo): boolean {
  if (!BUILT_SOLIDS.has(info.owner)) return false;
  if (info.what === facts.parkEdgeSolid || info.what === 'the ginormous slide') return false;
  return !/ floor$|^castle plaza$|^library ramp$|^stall (awning|parasol)$|^ball pit wall$/.test(info.what);
}

/**
 * **The first solid straight down from `(x, fromY, z)`** — world-plumb, down
 * the world's y — that `accept` takes: where it is and what it is, or `null`.
 * Not a sensor (a closure is for routes) and not the crowd. World-plumb and
 * not `Physics.groundBelow`'s ray along the local up: a measure that compares
 * a column against a drawn mesh read down the same world column (a station's
 * deck, a bench's seat) must ask the physics world in that column too, and on
 * the sphere the two differ by 0.8 m over a 3 m ray 60 m out. The ray starts a
 * few tenths of a millimetre off the axis: a raster's cell centres sit on a
 * regular grid, and a ray straight down a triangle edge of a `'mesh'` solid
 * misses both of its triangles (`Physics.groundClear` documents the same trap).
 */
/** How far {@link plumbDown} stands off the axis it is asked on, metres — and what a drawn ray read in the same column must stand off by too. */
const PLUMB_NUDGE_X = 3.7e-4;
const PLUMB_NUDGE_Z = 1.9e-4;
function plumbDown(
  facts: ParkFacts,
  x: number,
  fromY: number,
  z: number,
  accept: (collider: Collider, info: SolidInfo) => boolean,
): { readonly y: number; readonly collider: Collider; readonly info: SolidInfo } | null {
  const physics = facts.world.physics;
  physics.flush();
  const hit = physics.world.castRay(
    new physics.R.Ray({ x: x + PLUMB_NUDGE_X, y: fromY, z: z + PLUMB_NUDGE_Z }, { x: 0, y: -1, z: 0 }),
    fromY + 1000,
    true,
    physics.R.QueryFilterFlags.EXCLUDE_SENSORS,
    // Asked as the game asks (`Physics.ASK`): not the ball pit's loose balls, nor its wall that only keeps them in.
    ASK,
    undefined,
    undefined,
    (c) => {
      const info = physics.infoOf(c);
      return info !== undefined && !isPerson(facts, c) && accept(c, info);
    },
  );
  if (!hit) return null;
  const info = physics.infoOf(hit.collider);
  return info ? { y: fromY - hit.timeOfImpact, collider: hit.collider, info } : null;
}

const _upHere = new Vector3();

/**
 * **What is built over the ground at `(x, z)`**: the first solid `accept` takes
 * along her up from a hand over the ground there, or `null`. Not the ground,
 * a sensor or the crowd. Along her *up*, not the world's y: the park is a cap
 * of a sphere, and a post or a wall of a building leans with the planet — a
 * plumb ray from above a leaning post's top meets it a metre from its foot
 * (seed 5, a booth's post at (72.1, 50.5): 2.8 m tall, 1.2 m of lean) and
 * reports paving under a solid the post is nowhere near. Up from the ground, a
 * point is under a solid only if the solid is over it along the way things
 * stand. And a ray, not a column: most of a building's solids are `'mesh'`,
 * hollow shells of triangles, which a column inside the wall's thickness
 * reads straight through (`Physics.groundClear` documents it).
 */
function solidAbove(facts: ParkFacts, x: number, z: number, accept: (info: SolidInfo) => boolean): SolidInfo | null {
  const physics = facts.world.physics;
  physics.flush();
  const y = groundHeightAt(facts, x, z);
  const up = upAt(x, y, z, _upHere);
  const hit = physics.world.castRay(
    new physics.R.Ray(
      // A few tenths of a millimetre off the axis: see {@link plumbDown}.
      { x: x + 3.7e-4 + up.x * UP_START, y: y + up.y * UP_START, z: z + 1.9e-4 + up.z * UP_START },
      { x: up.x, y: up.y, z: up.z },
    ),
    UP_REACH,
    true,
    physics.R.QueryFilterFlags.EXCLUDE_SENSORS,
    // Asked as the game asks (`Physics.ASK`): not the ball pit's loose balls, nor its wall that only keeps them in.
    ASK,
    undefined,
    undefined,
    (c) => {
      const info = physics.infoOf(c);
      return info !== undefined && info.what !== 'ground' && !isPerson(facts, c) && accept(info);
    },
  );
  return hit ? (physics.infoOf(hit.collider) ?? null) : null;
}
/** How far a wall's ball may stand off the wall's middle line, or off its collar's, metres: float32 instances 150 m out, and no more. */
const WALL_BALL_OFF_CENTRE = 0.005;
/** The most stone that may show past a ball's collar at the coping's end, metres. */
const WALL_BALL_FROM_END = 0.03;
/** How much of a wall ball, of its own height, may be seated in the coping. */
const WALL_BALL_SEATED = 0.2;

/**
 * **Every pink ball sits on the end of its stone wall**: one at each end,
 * upright on the coping's middle line, touching its top without sinking into
 * it, its collar wholly on the stone and right up to its end — and run into by
 * nothing else solid. All read off the drawn meshes, in the coping's
 * own frame. Balls were once placed from the ground at the wall's end, not
 * from the wall: 23 of 50 floated, by up to 80 cm.
 */
const wallBallsSitOnTheirWalls: Invariant = (facts) => {
  const complaints: string[] = [];
  const group = facts.world.scenery.group.getObjectByName('stone-walls');
  if (!group) return ['the park has no stone-walls group, so no wall ball was measured'];
  group.updateWorldMatrix(true, true);
  const meshes: Mesh[] = [];
  group.traverse((object) => {
    if (object instanceof Mesh) meshes.push(object);
  });
  const boxOf = (mesh: Mesh): Box3 => new Box3().setFromBufferAttribute(mesh.geometry.getAttribute('position') as BufferAttribute);
  const walls = meshes.filter((mesh) => mesh.name === 'stone-wall');
  const copings = meshes.filter((mesh) => mesh.name === 'stone-wall-coping');
  const instances = (name: string): { mesh: InstancedMesh; index: number; matrix: Matrix4; centre: Vector3 }[] =>
    meshes
      .filter((mesh): mesh is InstancedMesh => mesh instanceof InstancedMesh && mesh.name === name)
      .flatMap((mesh) =>
        Array.from({ length: mesh.count }, (_, index) => {
          const matrix = new Matrix4();
          mesh.getMatrixAt(index, matrix);
          matrix.premultiply(mesh.matrixWorld);
          return { mesh, index, matrix, centre: new Vector3().setFromMatrixPosition(matrix) };
        }),
      );
  const balls = instances('wall-finials');
  const collars = instances('wall-collars');
  const runs = facts.walls.filter((wall) => wall.kind === 'stone').length;
  if (runs === 0 || walls.length !== runs || copings.length !== runs || balls.length !== 2 * runs || collars.length !== 2 * runs) {
    complaints.push(`${runs} stone walls are drawn as ${walls.length} walls, ${copings.length} copings, ${balls.length} balls and ${collars.length} collars`);
    return complaints;
  }

  const physics = facts.world.physics;
  physics.flush();
  const ballSolids: Collider[] = [];
  physics.world.forEachCollider((c) => {
    if (physics.infoOf(c)?.what === 'stone garden wall finial') ballSolids.push(c);
  });

  const vertex = new Vector3();
  const drawnBox = (mesh: Mesh, toCoping: Matrix4): Box3 => {
    const position = mesh.geometry.getAttribute('position');
    const box = new Box3();
    for (let v = 0; v < position.count; v += 1) box.expandByPoint(vertex.fromBufferAttribute(position, v).applyMatrix4(toCoping));
    return box;
  };
  const used = new Set<number>();
  walls.forEach((wall, i) => {
    const coping = copings[i]!;
    const stone = boxOf(coping);
    // flat-ok: the coping's own geometry, in its own frame
    const top = stone.max.y;
    const toCoping = coping.matrixWorld.clone().invert();
    for (const side of [-1, 1]) {
      const seat = new Vector3(side < 0 ? stone.min.x : stone.max.x, top, 0).applyMatrix4(coping.matrixWorld);
      const where = `the ball at the wall's end (${seat.x.toFixed(1)}, ${seat.z.toFixed(1)})`;
      let nearest = 0;
      balls.forEach((ball, b) => {
        if (ball.centre.distanceTo(seat) < balls[nearest]!.centre.distanceTo(seat)) nearest = b;
      });
      if (used.has(nearest)) complaints.push(`${where} is another end's ball too`);
      used.add(nearest);
      const ball = balls[nearest]!;
      const collar = collars.reduce((a, b) => (b.centre.distanceTo(seat) < a.centre.distanceTo(seat) ? b : a));
      for (const [what, piece] of [['', ball], ["'s collar", collar]] as const) {
        const frame = toCoping.clone().multiply(piece.matrix);
        const centre = new Vector3().setFromMatrixPosition(frame);
        const drawn = drawnBox(piece.mesh, frame);
        // flat-ok: in the coping's own frame
        const low = drawn.min.y - top;
        // flat-ok: in the coping's own frame
        const height = 2 * (centre.y - top - low);
        // `NaN` fails every one of these.
        if (!(Math.abs(centre.z) <= WALL_BALL_OFF_CENTRE)) complaints.push(`${where}${what} is ${(centre.z * 100).toFixed(1)} cm off the wall's middle line`);
        if (what === '') {
          const apart = Math.abs(centre.x - new Vector3().setFromMatrixPosition(toCoping.clone().multiply(collar.matrix)).x);
          if (!(apart <= WALL_BALL_OFF_CENTRE)) complaints.push(`${where} is ${(apart * 100).toFixed(1)} cm off its collar's middle`);
        } else {
          const edge = side < 0 ? drawn.min.x - stone.min.x : stone.max.x - drawn.max.x;
          if (!(edge >= 0)) complaints.push(`${where}${what} hangs ${(-edge * 100).toFixed(1)} cm past the end of the coping`);
          if (!(edge <= WALL_BALL_FROM_END)) complaints.push(`${where}${what} is ${(edge * 100).toFixed(1)} cm in from the end of the coping`);
          if (!(drawn.min.z >= stone.min.z && drawn.max.z <= stone.max.z)) complaints.push(`${where}${what} hangs over the side of the coping`);
        }
        if (!(low <= 0)) complaints.push(`${where}${what} floats ${(low * 100).toFixed(1)} cm over the coping`);
        if (what === '' && !(-low <= height * WALL_BALL_SEATED)) complaints.push(`${where} is sunk ${(-low * 100).toFixed(1)} cm into the coping`);
        const lean = new Vector3().setFromMatrixColumn(frame, 1).normalize().y;
        // flat-ok: a lean measured in the coping's own frame
        if (!(lean > 0.99999)) complaints.push(`${where}${what} leans ${((Math.acos(Math.min(1, lean)) * 180) / Math.PI).toFixed(1)} degrees from the wall`);
      }

      const buried = groundHeightAt(facts, ball.centre.x, ball.centre.z) - ball.centre.y;
      if (!(buried <= 0)) complaints.push(`${where} has its middle ${(buried * 100).toFixed(1)} cm under the ground`);

      const solid = ballSolids.find((c) => physics.infoOf(c)?.drawn?.some((d) => d.object === ball.mesh && d.instance === ball.index));
      if (!solid) {
        complaints.push(`${where} is not solid`);
        continue;
      }
      physics.world.intersectionsWithShape(
        solid.translation(),
        solid.rotation(),
        solid.shape,
        (c) => {
          const info = physics.infoOf(c);
          const own = info?.drawn?.some((d) => d.object === wall || d.object === coping) ?? false;
          // The ground is held below instead: a wall stands level, so its uphill end may be banked up to its coping.
          if (!own && info?.what !== 'ground') complaints.push(`${where} runs into ${info?.what ?? 'an unnamed solid'}`);
          return true;
        },
        physics.R.QueryFilterFlags.EXCLUDE_SENSORS,
        ASK,
        solid,
        undefined,
        (c) => !isPerson(facts, c),
      );
    }
  });
  process.stderr.write(`[wall balls] seed ${facts.seed}: ${balls.length} balls measured on ${walls.length} stone walls\n`);
  return complaints;
};

/** How far over the ground the up ray starts, and how far it looks: a hand's width, and past the castle's tallest tower. */
const UP_START = 0.02;
const UP_REACH = 60;

/** Bearings {@link depthInto} marches out along, and how it steps. */
const DEPTH_BEARINGS = 16;
const DEPTH_MARCH = 0.05;
const DEPTH_CAP = 4;
const DEPTH_BISECTIONS = 6;

/**
 * How far inside a solid `(x, z)` stands, in plan: the least, over
 * {@link DEPTH_BEARINGS} bearings, of the distance marched out from the point
 * before {@link solidAbove} no longer finds one `accept` takes (to within
 * a millimetre, by bisection; {@link DEPTH_CAP} where it never leaves). Asked
 * of a point already found inside one. Stops marching the moment the least is
 * within `enough` — a caller that only asks whether the point is deeper than
 * that has its answer, and pays for 16 rays rather than hundreds.
 */
function depthInto(facts: ParkFacts, x: number, z: number, accept: (info: SolidInfo) => boolean, enough: number): number {
  let least = Infinity;
  for (let b = 0; b < DEPTH_BEARINGS; b += 1) {
    const angle = (b / DEPTH_BEARINGS) * Math.PI * 2;
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    let inside = 0;
    let out = -1;
    for (let d = DEPTH_MARCH; d <= DEPTH_CAP + 1e-9; d += DEPTH_MARCH) {
      if (solidAbove(facts, x + dx * d, z + dz * d, accept) === null) {
        out = d;
        break;
      }
      inside = d;
    }
    let depth = DEPTH_CAP;
    if (out >= 0) {
      let lo = inside;
      let hi = out;
      for (let i = 0; i < DEPTH_BISECTIONS; i += 1) {
        const mid = (lo + hi) / 2;
        if (solidAbove(facts, x + dx * mid, z + dz * mid, accept) === null) hi = mid;
        else lo = mid;
      }
      depth = (lo + hi) / 2;
    }
    least = Math.min(least, depth);
    if (least <= enough) return least;
  }
  return least;
}

const noDrawnPavingUnderASolid: Invariant = (facts) => {
  const meshes = drawnPathLayers(facts);
  if (typeof meshes === 'string') return [meshes];
  const allowances = doorAllowancesOf(meshes);
  if (typeof allowances === 'string') return [allowances];
  const allowed = new Map<string, number>();
  const raster = rasterisePaving(meshes, PAVING_CELL);
  const walkable = walkablePaving(facts, meshes, raster);
  if (typeof walkable === 'string') return [walkable];
  const bridges = facts.world.train.bridges;
  const aBody = (info: SolidInfo): boolean => isABodyOver(facts, info);
  const anything = (info: SolidInfo): boolean => info.what !== facts.parkEdgeSolid && !/ floor$/.test(info.what);
  const under: { k: number; detail: { depth: number; what: string; owner: string } }[] = [];
  const shut: { k: number; detail: { depth: number; what: string; owner: string } }[] = [];
  let paved = 0;
  let carried = 0;
  let otherSolids = 0;
  let libraryAsked = 0;
  // **The control on the probe: it must be able to say yes.** Every door's
  // apron runs in under its door by design (`DOOR_PAVING_OVERLAP`), so the
  // cells the allowances let through lie under a building — and a probe that
  // finds none of them under anything is blind, and would pass every park.
  let allowedUnderABody = 0;
  for (let k = 0; k < raster.cols * raster.rows; k += 1) {
    if (!isPaved(raster, k)) continue;
    const [x, z] = cellCentre(raster, k);
    if (bridges.some((bridge) => bridge.pavingHeightAt(x, z) !== null)) {
      carried += 1;
      continue;
    }
    paved += 1;
    const allowance = allowances.find((candidate) => inAllowance(candidate, x, z));
    if (allowance) {
      allowed.set(allowance.what, (allowed.get(allowance.what) ?? 0) + 1);
      if (solidAbove(facts, x, z, aBody) !== null) allowedUnderABody += 1;
      continue;
    }
    const over = solidAbove(facts, x, z, aBody);
    const solid = over
      ? { depth: depthInto(facts, x, z, aBody, UNDER_A_SOLID_TOLERANCE), what: over.what, owner: over.owner }
      : { depth: 0, what: '', owner: '' };
    const booth = boothHollowAt(facts, x, z);
    const nearLibrary = Math.hypot(x - facts.world.library.frame.x, z - facts.world.library.frame.z) <= facts.world.library.plan.reach + 1;
    if (nearLibrary) libraryAsked += 1;
    const library = nearLibrary ? libraryBodyAt(facts, x, z) : null;
    if (solid.depth > UNDER_A_SOLID_TOLERANCE) under.push({ k, detail: solid });
    else if (booth) under.push({ k, detail: { depth: booth.depth, what: `${booth.id}'s body (its hollow middle)`, owner: 'booth' } });
    else if (library !== null) under.push({ k, detail: { depth: library, what: "the Library's plinth and steps", owner: 'library' } });
    else if (!walkable.allowed(k)) shut.push({ k, detail: { depth: 0, what: '', owner: '' } });
    else if (solidAbove(facts, x, z, anything) !== null && depthInto(facts, x, z, anything, UNDER_A_SOLID_TOLERANCE) > UNDER_A_SOLID_TOLERANCE) otherSolids += 1;
  }
  if (allowances.length > 0 && allowedUnderABody === 0) {
    return [
      `CONTROL: the ${allowances.length} door allowance(s) let through ${[...allowed.values()].reduce((a, b) => a + b, 0)} paving cells ` +
        'that lie in under a door by design, and the probe found none of them under a building — it cannot see a ' +
        'solid, so this clause would pass any park',
    ];
  }
  const area = PAVING_CELL * PAVING_CELL;
  const complaints = [
    ...gatherPlaces(raster, under, (a, b) => a.depth > b.depth).map(
      (place) =>
        `${(place.cells * area).toFixed(2)} m² of drawn paving near ${fmt(place.at)} lies under a ${place.worst.owner} — ` +
        `${place.worst.depth.toFixed(2)} m inside ${place.worst.what}`,
    ),
  ];
  // Paving shut in where nobody can reach it, but under none of the above, is
  // said rather than judged: it is the railway's and the rides' to own (on
  // 2 October 2026 every case away from a booth was a connector laid along a
  // station's track, which is a different defect from this one).
  const shutPlaces = gatherPlaces(raster, shut, (a, b) => a.depth > b.depth);
  process.stderr.write(
    `  noDrawnPavingUnderASolid: ${paved} paving cells judged on seed ${facts.seed}; ${carried} carried by a bridge ` +
      `left out; ${allowances.length} door allowance(s) let through ` +
      `[${[...allowed].map(([what, cells]) => `${what} ${(cells * area).toFixed(2)} m²`).join(', ')}] ` +
      `(the probe sees ${allowedUnderABody} of those cells under a building, its control); ` +
      `${under.length} under a building, booth or ` +
      `the boundary wall (${libraryAsked} cells within the Library's reach asked of its plinth and steps). Not judged here: ${otherSolids} under other solids (garden walls, the fountain rim, posts), ` +
      `${shut.length} shut in where nobody can reach${shutPlaces.length ? ` (largest ${(Math.max(...shutPlaces.map((p) => p.cells)) * area).toFixed(2)} m² near ${fmt(shutPlaces.reduce((a, b) => (b.cells > a.cells ? b : a)).at)})` : ''}\n`,
  );
  if (paved === 0) complaints.push('no paving was judged — this measured nothing');
  return complaints;
};

/** The nearest point of triangle abc to (px, pz), in plan: `[distance, x, z]`. */
function nearestOnTriangle(
  px: number, pz: number,
  ax: number, az: number, bx: number, bz: number, cx: number, cz: number,
): readonly [number, number, number] {
  const side = (ux: number, uz: number, vx: number, vz: number, wx: number, wz: number): number =>
    (vx - ux) * (wz - uz) - (vz - uz) * (wx - ux);
  const d1 = side(ax, az, bx, bz, px, pz);
  const d2 = side(bx, bz, cx, cz, px, pz);
  const d3 = side(cx, cz, ax, az, px, pz);
  if (!((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))) return [0, px, pz];
  let best: readonly [number, number, number] = [Infinity, px, pz];
  for (const [ux, uz, vx, vz] of [[ax, az, bx, bz], [bx, bz, cx, cz], [cx, cz, ax, az]] as const) {
    const dx = vx - ux;
    const dz = vz - uz;
    const length = dx * dx + dz * dz;
    const t = length < 1e-12 ? 0 : Math.max(0, Math.min(1, ((px - ux) * dx + (pz - uz) * dz) / length));
    const x = ux + dx * t;
    const z = uz + dz * t;
    const d = Math.hypot(px - x, pz - z);
    if (d < best[0]) best = [d, x, z];
  }
  return best;
}

/**
 * **No drawn paving runs into the ball pit** — over its rim or into the hole
 * inside it, the pit's drawn reach (`BALL_PIT_REACH`, the rim's outer edge,
 * 6.55 m since the rim's tube came down to 0.15 m in #897, and 8.55 m since
 * the pit grew to 8 m in #906).
 * Measured off the built `path-surface` and `path-kerb` triangles, so a
 * ribbon, its kerb, a junction apron and a door apron all count, exactly: the
 * nearest point of any of them to the pit's middle.
 *
 * With the pit's rim down to a kerb a child steps over (#897), paving across
 * it is a sandy band through the balls. On 12 Dec 2026 every one of the
 * sixteen parks had some, 1.29-6.20 m from the middle against the 6.70 m the
 * rim then reached (its 0.3 m tube):
 * the slide exit's spur on most (the exit stood only 1.2 m past the pit's
 * edge, and a spur arriving along the rim laid its kerb under it), a desire
 * street straight through the middle on park 11. The generator keeps the
 * paving off it as it keeps off a booth (`paths.ts`'s `distanceToBuiltSolids`)
 * and stands the slide's exit far enough out to be reached from any side.
 */
const pavingKeepsOutOfTheBallPit: Invariant = (facts) => {
  const meshes = drawnPathLayers(facts);
  if (typeof meshes === 'string') return [meshes];
  const { pitX, pitZ, pitReach } = facts.slideLanding;
  if (!Number.isFinite(pitX) || !Number.isFinite(pitZ) || !(pitReach > 0)) {
    return [`the ball pit has no usable place to measure from: (${pitX}, ${pitZ}) reaching ${pitReach} m`];
  }
  let nearest = Infinity;
  let at: readonly [number, number] = [Number.NaN, Number.NaN];
  let by = '';
  let triangles = 0;
  for (const mesh of meshes) {
    const position = mesh.geometry.getAttribute('position');
    const index = mesh.geometry.getIndex();
    const owners = mesh.userData['vertexOwners'] as Int32Array | undefined;
    const names = (mesh.userData['ownerNames'] as string[] | undefined) ?? [];
    const count = index ? index.count : position.count;
    const vertex = (slot: number): number => (index ? index.getX(slot) : slot);
    for (let slot = 0; slot + 2 < count; slot += 3) {
      const a = vertex(slot);
      const b = vertex(slot + 1);
      const c = vertex(slot + 2);
      triangles += 1;
      const [d, x, z] = nearestOnTriangle(
        pitX, pitZ,
        position.getX(a), position.getZ(a),
        position.getX(b), position.getZ(b),
        position.getX(c), position.getZ(c),
      );
      if (d >= nearest) continue;
      nearest = d;
      at = [x, z];
      const owner = owners?.[a] ?? 0;
      by = `${mesh.name} of ${owner >= 0 ? (names[owner] ?? `route ${owner}`) : `paving owner ${owner} (the plaza or an apron)`}`;
    }
  }
  process.stderr.write(
    `  pavingKeepsOutOfTheBallPit: ${triangles} paving triangles on seed ${facts.seed}; the nearest, ${by}, ` +
      `comes ${nearest.toFixed(2)} m from the ball pit's middle, whose rim reaches ${pitReach.toFixed(2)} m\n`,
  );
  if (triangles === 0) return ['no drawn paving triangle was measured — this measured nothing'];
  return nearest < pitReach
    ? [
        `drawn paving (${by}) runs into the ball pit: ${nearest.toFixed(2)} m from its middle at ${fmt(at)}, ` +
          `inside its rim's ${pitReach.toFixed(2)} m`,
      ]
    : [];
};

/**
 * **The ball pit's floor stays under the lawn round it, on every bearing.**
 *
 * The pit stands square to the planet and is sunk `BALL_PIT_DEPTH` into the
 * lawn; the lawn round it rises and falls against its plane with the ground's
 * waves and the planet's curve, and the wider the pit the further down the
 * curve its rim reaches. Where the lawn dips under the floor's level, the
 * floor — which reaches under the lawn past the wall's foot, so a steep tap
 * cannot fall through a crack (`BALL_PIT_FLOOR_UNDER_LAWN`) — shows through
 * the grass. In the 8 m pit (#906) on the 6 m pit's sites, five of the sixteen
 * parks showed it (`scripts/physics/ball-pit.mts`, section 1, which this is,
 * on every seed): every big thing now stands on level ground of its own
 * (`groundPads.ts`), and this measures the pit that was built.
 *
 * Looking down the pit's own up from 2 m over it, every 0.15 m out to a metre
 * past the wall's foot on 48 bearings, at the floor and the ground only:
 * inside the foot the floor comes first, at its depth; outside it the ground,
 * at the lawn's height.
 */
const theBallPitFloorStaysUnderTheLawn: Invariant = (facts) => {
  const { pitX, pitZ } = facts.slideLanding;
  if (!Number.isFinite(pitX) || !Number.isFinite(pitZ)) return [`the ball pit has no usable place to measure from: (${pitX}, ${pitZ})`];
  const physics = facts.world.physics;
  physics.flush();
  const foot = new Vector3(pitX, terrainHeight(pitX, pitZ), pitZ);
  const up = upAt(foot.x, foot.y, foot.z);
  const e1 = new Vector3(1, 0, 0).addScaledVector(up, -up.x).normalize();
  const e2 = new Vector3().crossVectors(up, e1);
  const down = up.clone().negate();
  const complaints: string[] = [];
  let rays = 0;
  let wrong = 0;
  let floors = 0;
  let grounds = 0;
  for (let b = 0; b < 48; b += 1) {
    const a = ((b + 0.5) / 48) * Math.PI * 2;
    for (let r = 0; r <= BALL_PIT_WALL_FOOT_RADIUS + 1; r += 0.15) {
      if (Math.abs(r - BALL_PIT_WALL_FOOT_RADIUS) < 0.03) continue; // on the edge itself, either is right
      const from = foot.clone().addScaledVector(e1, Math.cos(a) * r).addScaledVector(e2, Math.sin(a) * r).addScaledVector(up, 2);
      const hit = physics.world.castRay(
        new physics.R.Ray(from, down), 4, true, physics.R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, undefined,
        (c) => /^(ball pit floor|ground)/.test(physics.infoOf(c)?.what ?? ''),
      );
      rays += 1;
      const what = hit ? physics.infoOf(hit.collider)?.what ?? '?' : 'nothing';
      const along = hit ? 2 - hit.timeOfImpact : Number.NaN;
      const inside = r < BALL_PIT_WALL_FOOT_RADIUS;
      let ok: boolean;
      if (inside) {
        ok = what === 'ball pit floor' && Math.abs(along + BALL_PIT_DEPTH) < 0.03;
        if (ok) floors += 1;
      } else {
        // The lawn where the ray comes down, not in the column it starts in: up leans there.
        const landed = from.clone().addScaledVector(up, along - 2);
        const lawn = landed.setY(terrainHeight(landed.x, landed.z)).sub(foot).dot(up);
        ok = what === 'ground' && Math.abs(along - lawn) < 0.1;
        if (ok) grounds += 1;
      }
      if (!ok) {
        wrong += 1;
        if (complaints.length < 6) {
          complaints.push(
            `looking down the ball pit at ${((a * 180) / Math.PI).toFixed(1)}°, ${r.toFixed(2)} m from its middle ` +
              `(the wall's foot ${BALL_PIT_WALL_FOOT_RADIUS.toFixed(2)} m): ${what} at ${Number.isFinite(along) ? along.toFixed(3) : '—'} m ` +
              `along its up, where ${inside ? `the floor should be at -${BALL_PIT_DEPTH}` : 'the lawn should be'}`,
          );
        }
      }
    }
  }
  process.stderr.write(
    `  theBallPitFloorStaysUnderTheLawn: seed ${facts.seed}, ${rays} rays down the pit, ${floors} on its floor, ${grounds} on the lawn round it, ${wrong} wrong\n`,
  );
  if (floors === 0 || grounds === 0) complaints.push(`the rays found ${floors} on the pit's floor and ${grounds} on the lawn — this measured nothing`);
  if (wrong > 6) complaints.push(`…and ${wrong - 6} more of the ${rays} rays`);
  return complaints;
};

/**
 * **The ball pit opens four balls deep in the middle, heaped into a dome, and
 * every ball of it lies in the open** — inside the bowl, clear of every other
 * ball, and inside nothing else that is solid. Jim, 14 December 2026, on #909's
 * preview: *"the ball pit also needs to be like 4 balls deep … make the ball
 * initial positions start as domed"*.
 *
 * Measured on the heap the built park opens with, in the pit's own frame:
 *
 * - **Four deep**: the top of the highest ball within 2 m of the middle stands
 *   at least four layers of balls over the floor, each in the hollows of the
 *   one under it — the least four layers can stand, `2r + 3·2r·√(2/3)`, to
 *   a millimetre (a heap exactly four deep reads back a hair either side of
 *   it through the pit's frame). The ball's size is read off the drawn ball,
 *   the floor off the pit's floor solid (a ray straight down the middle).
 * - **Domed**: that top is at least a ball higher than the highest ball over
 *   the last metre and a half of the floor, by the bowl's slope.
 * - **At rest as laid**: every ball off the floor sits on three balls under
 *   it, each touching it to a millimetre, its middle over their triangle. A
 *   heap that is not at rest slumps as soon as the engine steps it: laid by
 *   dropping balls where they first touched, it fell from 2.1 m to 1.6 m in
 *   its first five seconds. Its control on every run: the same heap with
 *   every ball off the floor lifted 2 mm must be found loose, ball for ball.
 *   That the heap then lies still in the engine is `check:ball-pit`.
 * - **In the open**: no two balls closer than a ball across (1 mm given), none
 *   out of the bowl (`ballsAway`), and none inside a solid that stands still
 *   other than the bowl's own floor and wall — the giant slide's chute comes in
 *   low over the balls, and a ball laid inside a solid is thrown out at the
 *   first touch (`BallPit.fitToWorld`, which lays the heap clear of them).
 *
 * The last clause carries its own control on every run: the same heap laid
 * without the world to keep clear of (a fresh `BallPit`, put where the park's
 * stands) is measured against the same solids. Where that finds none, the
 * clause asserts nothing on this park, and says so.
 */
const theBallPitHeapIsDeepDomedAndClear: Invariant = (facts) => {
  const physics = facts.world.physics;
  physics.flush();
  const R = physics.R;
  const pit = facts.world.building.ballPit;
  pit.group.updateWorldMatrix(true, true);
  const toWorld = pit.group.matrixWorld.clone();
  const toLocal = toWorld.clone().invert();
  const drawn = pit.group.children.find((child): child is InstancedMesh => child instanceof InstancedMesh);
  // Off the ball as drawn: one that carries levels of detail keeps no constructor numbers.
  drawn?.geometry.computeBoundingSphere();
  const r = drawn?.geometry.boundingSphere?.radius ?? Number.NaN;
  if (!(r > 0)) return [`the ball pit draws no ball whose size could be read (${r})`];
  // The floor: straight down the middle onto the pit's floor solid.
  const up = new Vector3(0, 1, 0).transformDirection(toWorld); // flat-ok: the pit group's own up, turned onto the sphere by its matrix
  const middle = new Vector3(0, 3, 0).applyMatrix4(toWorld); // flat-ok: 3 m over the grass at the pit's middle, in its own frame
  const hit = physics.world.castRay(
    new R.Ray(middle, up.clone().negate()), 10, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, undefined,
    (c) => physics.infoOf(c)?.what === 'ball pit floor',
  );
  if (!hit) return ['the ball pit has no floor straight down its middle to measure the heap from'];
  const floorY = 3 - hit.timeOfImpact;

  const balls: Vector3[] = [];
  for (let i = 0; i < BALL_PIT_COUNT; i += 1) balls.push(pit.ballPosition(i, new Vector3()).applyMatrix4(toLocal));
  const out = (p: Vector3): number => Math.hypot(p.x, p.z);
  const topWithin = (from: number, to: number): number =>
    Math.max(...balls.filter((p) => out(p) >= from && out(p) < to).map((p) => p.y + r - floorY));
  const layer = 2 * r * Math.sqrt(2 / 3);
  const fourDeep = 2 * r + 3 * layer;
  const floorEdge = Math.max(...balls.map(out));
  const middleTop = topWithin(0, 2);
  const edgeTop = topWithin(floorEdge - 1.5, floorEdge + 1);

  let closest = Number.POSITIVE_INFINITY;
  for (let i = 0; i < balls.length; i += 1) {
    for (let j = i + 1; j < balls.length; j += 1) closest = Math.min(closest, balls[i]!.distanceTo(balls[j]!));
  }

  // Inside anything that stands still but the bowl.
  const shape = new R.Ball(r - 0.001);
  const still = { x: 0, y: 0, z: 0, w: 1 };
  const flags = R.QueryFilterFlags.EXCLUDE_DYNAMIC | R.QueryFilterFlags.EXCLUDE_KINEMATIC | R.QueryFilterFlags.EXCLUDE_SENSORS;
  const notTheBowl = (c: Collider): boolean => !/^ball pit (floor|wall)$/.test(physics.infoOf(c)?.what ?? '');
  const inside = (local: Vector3): string | null => {
    const at = local.clone().applyMatrix4(toWorld);
    const c = physics.world.intersectionWithShape(at, still, shape, flags, undefined, undefined, undefined, notTheBowl);
    return c ? physics.infoOf(c)?.what ?? '?' : null;
  };
  const buried = balls.map(inside).filter((what): what is string => what !== null);

  // **At rest as laid**: every ball off the floor sits on three balls under
  // it, each touching it (to a millimetre), its middle over their triangle —
  // or the physics rolls it off and the heap slumps (a heap laid by dropping
  // balls where they first touched fell from 2.1 m to 1.6 m in five seconds).
  const restsOnThree = (p: Vector3, heap: readonly Vector3[]): boolean => {
    const under = heap.filter((q) => q !== p && q.y < p.y - 0.01 && Math.abs(q.distanceTo(p) - 2 * r) <= 0.001);
    const side = (m: Vector3, n: Vector3): number => (n.x - m.x) * (p.z - m.z) - (n.z - m.z) * (p.x - m.x);
    for (let a = 0; a < under.length; a += 1) {
      for (let b = a + 1; b < under.length; b += 1) {
        for (let c = b + 1; c < under.length; c += 1) {
          const s1 = side(under[a]!, under[b]!);
          const s2 = side(under[b]!, under[c]!);
          const s3 = side(under[c]!, under[a]!);
          if ((s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0)) return true;
        }
      }
    }
    return false;
  };
  const offFloor = balls.filter((p) => p.y - floorY - r >= 0.01);
  const offTheFloor = offFloor.length;
  const loose = offFloor.filter((p) => !restsOnThree(p, balls)).length;
  // Its control: each ball off the floor, on its own, lifted 2 mm off what
  // it rests on. Every one must be found loose, or the instrument cannot see
  // a ball resting on nothing.
  const looseLifted = offFloor.filter((p) => !restsOnThree(p.clone().setY(p.y + 0.002), balls.filter((q) => q !== p))).length;

  // The control: the same heap, laid with no world to keep clear of.
  const unfitted = new (pit.constructor as new () => typeof pit)();
  let unfittedBuried = 0;
  const into = new Set<string>();
  for (let i = 0; i < BALL_PIT_COUNT; i += 1) {
    const what = inside(unfitted.ballPosition(i, new Vector3()));
    if (what !== null) {
      unfittedBuried += 1;
      into.add(what);
    }
  }

  process.stderr.write(
    `  theBallPitHeapIsDeepDomedAndClear: seed ${facts.seed}, ${BALL_PIT_COUNT} balls ${r.toFixed(2)} m round; ` +
      `heap ${middleTop.toFixed(2)} m over the floor in the middle (four deep is ${fourDeep.toFixed(2)}), ` +
      `${edgeTop.toFixed(2)} m by the slope; closest two ${closest.toFixed(4)} m apart; ${pit.ballsAway} out of the bowl; ` +
      `${buried.length} in a solid (laid without the world, ${unfittedBuried}${into.size > 0 ? `, in ${[...into].join(', ')}` : ''}` +
      `${unfittedBuried === 0 ? ': the clause asserts nothing on this park' : ''}); ` +
      `${loose} of the ${offTheFloor} off the floor not resting on three balls (lifted 2 mm, ${looseLifted})\n`,
  );
  const complaints: string[] = [];
  if (!(middleTop >= fourDeep - 0.001)) {
    complaints.push(`the ball pit's heap stands ${middleTop.toFixed(2)} m over the floor in the middle, under the ${fourDeep.toFixed(2)} m of four layers of balls`);
  }
  if (!(middleTop - edgeTop >= 2 * r)) {
    complaints.push(
      `the ball pit's heap is not a dome: ${middleTop.toFixed(2)} m in the middle and ${edgeTop.toFixed(2)} m by the slope, less than a ball (${(2 * r).toFixed(2)} m) apart`,
    );
  }
  if (!(closest >= 2 * r - 0.001)) complaints.push(`two of the ball pit's balls start ${closest.toFixed(4)} m apart, inside each other (a ball is ${(2 * r).toFixed(2)} m across)`);
  if (pit.ballsAway !== 0) complaints.push(`${pit.ballsAway} of the ball pit's balls start out of the bowl`);
  if (buried.length > 0) complaints.push(`${buried.length} of the ball pit's balls start inside a solid: ${[...new Set(buried)].join(', ')}`);
  if (loose > 0) complaints.push(`${loose} of the ball pit's ${offTheFloor} balls off the floor do not rest on three balls under them: the heap is not at rest as laid`);
  if (looseLifted !== offTheFloor) complaints.push(`the ball pit's rest test found ${looseLifted} of ${offTheFloor} balls lifted 2 mm off their rest loose: it cannot see a ball resting on nothing`);
  return complaints;
};

/**
 * **The giant slide's mouth has room ahead of it for her to stop in the balls.**
 *
 * Once she flies out of the chute's mouth, the balls and the padded floor
 * under them stop her within 13.0 m on every park solved for the 8 m pit
 * (`scripts/physics/slide-ride.mts` at 60 and 120 frames a second, #906). So
 * along the way the built mouth points, the pit must reach
 * {@link SLIDE_LANDING_RUN} ahead of it to `pitRadius - PLAYER_RADIUS` from its
 * middle, where all of her is still in the balls. That is a floor, not her
 * longest run: see its doc for why it is 13 and what that does not promise. In
 * the 6 m pit, mouths 2 m from the middle had 5.4 m and carried her out over
 * the far rim.
 *
 * Measured in the pit's own plane (it stands square to the planet), off the
 * built chute's mouth and its heading there, never off `pitPoses`.
 */
const theSlideMouthHasRoomToLand: Invariant = (facts) => {
  const { pitX, pitZ, pitRadius, mouth, heading } = facts.slideLanding;
  if (![pitX, pitZ, pitRadius, ...mouth, ...heading].every(Number.isFinite)) {
    return [`the slide's landing could not be measured: pit (${pitX}, ${pitZ}) ${pitRadius} m, mouth (${mouth.join(', ')}), heading (${heading.join(', ')})`];
  }
  const foot = new Vector3(pitX, terrainHeight(pitX, pitZ), pitZ);
  const up = upAt(foot.x, foot.y, foot.z);
  const d = new Vector3(...mouth).sub(foot);
  d.addScaledVector(up, -d.dot(up));
  const h = new Vector3(...heading);
  h.addScaledVector(up, -h.dot(up));
  if (h.lengthSq() < 1e-12) return [`the slide's mouth at ${fmt([mouth[0], mouth[2]])} points straight down the pit's up — no way to measure what is ahead of it`];
  h.normalize();
  const inTheBalls = pitRadius - PLAYER_RADIUS;
  // Along the heading from the mouth to the circle of `inTheBalls`: |d + t h| = inTheBalls.
  const along = d.dot(h);
  const disc = along * along - (d.lengthSq() - inTheBalls * inTheBalls);
  const room = disc < 0 ? 0 : Math.max(0, -along + Math.sqrt(disc));
  process.stderr.write(
    `  theSlideMouthHasRoomToLand: seed ${facts.seed}, the mouth ${d.length().toFixed(2)} m from the pit's middle, ` +
      `${room.toFixed(2)} m of pit ahead of it to ${inTheBalls.toFixed(2)} m out (needs ${SLIDE_LANDING_RUN})\n`,
  );
  return room < SLIDE_LANDING_RUN
    ? [
        `the ginormous slide's mouth stands ${d.length().toFixed(2)} m from the ball pit's middle with ${room.toFixed(2)} m of pit ahead of it ` +
          `to ${inTheBalls.toFixed(2)} m out — she needs ${SLIDE_LANDING_RUN} m to stop in the balls`,
      ]
    : [];
};

/**
 * **The giant slide runs out onto the ball pit's floor**, so from the floor
 * she walks onto it and up it with no jump (Jim, 14 December 2026: *"the
 * slide should end at ground level, equal to the height of the ball pit
 * floor, so walking up it doesn't need a jump onto it first"*). The pit's
 * floor, not the grass: it is `BALL_PIT_DEPTH` under it, and it is what she
 * stands on in the pit.
 *
 * 1. The built chute's lip — its trough's floor at the mouth — stands over
 *    the pit's floor, along the pit's up, by no more than her step
 *    (`BUILDING_STEP_UP`), and not under it. The solved mouth stood 1.26-1.31
 *    m over it on every park.
 * 2. Coming down to it, every vertex of the drawn trough over the bowl's
 *    sloping inside or the rim stands over them (`slide/runOut.ts` lays it
 *    5 cm clear), and every one within 3 m outside the rim stands over the
 *    lawn. How many it measured is said on every run.
 *
 * Measured off the built chute (`parkFacts`' `slideLanding`), never off the
 * run-out's own numbers.
 */
const theSlideRunsOutOnThePitFloor: Invariant = (facts) => {
  const { pitX, pitZ, lip, overBowl } = facts.slideLanding;
  if (![pitX, pitZ, ...lip].every(Number.isFinite)) {
    return [`the slide's lip could not be measured: pit (${pitX}, ${pitZ}), lip (${lip.join(', ')})`];
  }
  const foot = new Vector3(pitX, terrainHeight(pitX, pitZ), pitZ);
  const up = upAt(foot.x, foot.y, foot.z);
  const overFloor = new Vector3(...lip).sub(foot).dot(up) + BALL_PIT_DEPTH;
  process.stderr.write(
    `  theSlideRunsOutOnThePitFloor: seed ${facts.seed}, the lip ${overFloor.toFixed(3)} m over the pit's floor (0 to ${BUILDING_STEP_UP}); ` +
      `the trough over the bowl's slope and rim ${overBowl.count === 0 ? 'nowhere: that clause asserts nothing on this park' : `at ${overBowl.count} vertices, the least ${overBowl.least.toFixed(3)} m over them`}; ` +
      `over the lawn within 3 m of the rim ${overBowl.lawnCount === 0 ? 'nowhere' : `at ${overBowl.lawnCount}, the least ${overBowl.lawnLeast.toFixed(3)} m`}\n`,
  );
  const complaints: string[] = [];
  if (!(overFloor >= 0 && overFloor <= BUILDING_STEP_UP)) {
    complaints.push(
      `the ginormous slide's lip stands ${overFloor.toFixed(2)} m over the ball pit's floor: ` +
        (overFloor > BUILDING_STEP_UP ? `higher than she steps (${BUILDING_STEP_UP} m), so she cannot walk onto it from the pit` : 'under it'),
    );
  }
  if (overBowl.count > 0 && !(overBowl.least >= 0)) {
    complaints.push(`the ginormous slide's trough passes ${overBowl.least.toFixed(3)} m over the ball pit's rim or sloping inside at ${fmt(overBowl.at)}: through it`);
  }
  if (overBowl.lawnCount > 0 && !(overBowl.lawnLeast >= 0)) {
    complaints.push(`the ginormous slide's trough goes ${(-overBowl.lawnLeast).toFixed(3)} m into the lawn within 3 m of the ball pit's rim`);
  }
  return complaints;
};

/**
 * **No drawn paving lies outside the park.** Every paved cell of the drawn
 * `path-surface` and `path-kerb` stands inside the boundary
 * (`facts.boundary.distanceToEdge`, the play bounds the wall is built on), so
 * no path runs out past the wall or hangs its kerb over it. Paving merely
 * *under* the wall is the solid clause's ({@link noDrawnPavingUnderASolid}).
 */
const noDrawnPavingOutsideThePark: Invariant = (facts) => {
  const meshes = drawnPathLayers(facts);
  if (typeof meshes === 'string') return [meshes];
  const raster = rasterisePaving(meshes);
  const outside: { k: number; detail: number }[] = [];
  let paved = 0;
  for (let k = 0; k < raster.cols * raster.rows; k += 1) {
    if (!isPaved(raster, k)) continue;
    paved += 1;
    const [x, z] = cellCentre(raster, k);
    const inside = facts.boundary.distanceToEdge(x, z);
    if (inside < 0) outside.push({ k, detail: -inside });
  }
  const area = PAVING_CELL * PAVING_CELL;
  const complaints = gatherPlaces(raster, outside, (a, b) => a > b).map(
    (place) =>
      `${(place.cells * area).toFixed(2)} m² of drawn paving near ${fmt(place.at)} lies outside the park, ` +
      `up to ${place.worst.toFixed(2)} m past the boundary`,
  );
  process.stderr.write(`  noDrawnPavingOutsideThePark: ${paved} paving cells judged on seed ${facts.seed}; ${outside.length} outside\n`);
  if (paved === 0) complaints.push('no paving was judged — this measured nothing');
  return complaints;
};

/**
 * **No drawn paving lies inside the railway's corridor**, except where a bridge
 * carries it over.
 *
 * The corridor is the train's own: the ground between its two fences,
 * {@link FENCE_OFFSET} either side of the rail centre line (`train/clearance.ts`,
 * the number the fences are built from). Paving in there is paving nobody can
 * walk — fenced off, under the train. Found on seed 10 (2 Oct 2026): the
 * connector `connector-stall.facePaint-station-0` ran along the track beside a
 * station, ~14 m² of it inside the fences.
 *
 * Every crossing is a bridge (since 2 Sep 2026; level crossings no longer
 * exist), so the exemptions are paving a bridge carries
 * (`Bridge.pavingHeightAt`) and paving arriving on a station platform's open
 * side — the one place inside the fence line a child is meant to stand — both
 * counted on every run.
 */
const noDrawnPavingInTheRailCorridor: Invariant = (facts) => {
  const meshes = drawnPathLayers(facts);
  if (typeof meshes === 'string') return [meshes];
  const raster = rasterisePaving(meshes);
  const bridges = facts.world.train.bridges;
  const inside: { k: number; detail: number }[] = [];
  let paved = 0;
  let carried = 0;
  let platform = 0;
  // A station's platform is the one stretch inside the fence line a child
  // stands on: the fence leaves {@link STATION_GAP} open either side of the
  // platform's centre, on the platform's own side (`fence.ts`'s `stationRun`),
  // and the paths arrive there. Its far side stays sealed, and is judged.
  const route = facts.world.train.route;
  const railPoint = new Vector3();
  const stationPoint = new Vector3();
  const onAPlatform = (x: number, z: number): boolean => {
    const along = route.distanceNear(x, z);
    route.flatPointAt(along, railPoint);
    for (const station of facts.world.train.stations) {
      const gap = Math.abs(((along - station.distance + route.length * 1.5) % route.length) - route.length / 2);
      if (gap > STATION_GAP) continue;
      route.flatPointAt(station.distance, stationPoint);
      const side = (x - railPoint.x) * (station.standX - stationPoint.x) + (z - railPoint.z) * (station.standZ - stationPoint.z);
      if (side > 0) return true;
    }
    return false;
  };
  for (let k = 0; k < raster.cols * raster.rows; k += 1) {
    if (!isPaved(raster, k)) continue;
    const [x, z] = cellCentre(raster, k);
    const rail = facts.distanceToRail(x, z);
    if (rail >= FENCE_OFFSET) continue;
    paved += 1;
    if (bridges.some((bridge) => bridge.pavingHeightAt(x, z) !== null)) {
      carried += 1;
      continue;
    }
    if (onAPlatform(x, z)) {
      platform += 1;
      continue;
    }
    inside.push({ k, detail: rail });
  }
  const area = PAVING_CELL * PAVING_CELL;
  const complaints = gatherPlaces(raster, inside, (a, b) => a < b).map(
    (place) =>
      `${(place.cells * area).toFixed(2)} m² of drawn paving near ${fmt(place.at)} lies inside the railway's ` +
      `fences, as close as ${place.worst.toFixed(2)} m to the rail centre line (the fences stand ${FENCE_OFFSET} m out) ` +
      'with no bridge carrying it',
  );
  process.stderr.write(
    `  noDrawnPavingInTheRailCorridor: ${paved} paving cells inside the fences on seed ${facts.seed}, ` +
      `${carried} of them carried by a bridge, ${platform} on a station platform's open side, ${inside.length} neither\n`,
  );
  return complaints;
};

/**
 * How far the walk surface may stand from a station deck's drawn top. The
 * painted edge stripe is drawn a centimetre proud of the boards
 * (`station.ts`), and the ray reads the stripe there.
 */
const STATION_DECK_TOLERANCE = 0.02;
/**
 * How far a bench seat's height over the platform's solid may stray from the
 * height it is drawn over the deck. Both solids are boxes built from the
 * drawn meshes, so they lean with the station exactly as the drawing does;
 * the tolerance is the sliver a ray down the world's column reads of a leaned
 * top.
 */
const STATION_SEAT_TOLERANCE = 0.03;
/**
 * How far in from the edge of a bench's solid its top is asked for the drawn
 * seat under it: the seat is a leaned box, so a column through the outermost
 * few centimetres of its top meets its side face first (0.1 m thick, leaned
 * up to 20°: 0.04 m).
 */
const STATION_SEAT_SOLID_INSET = 0.05;
/** How far past a deck's drawn edge the "not past it" probe stands: a toe over the edge, not a body. */
const STATION_EDGE_PROBE = 0.05;
/** How far over the drawn ground past a deck's edge she may stand before she is standing on air: paving lies a few cm over the terrain. */
const STATION_EDGE_AIR = 0.06;

/**
 * **A station's platform is walked where it is drawn, and its bench seat
 * stands over it the height it is drawn at** (#805).
 *
 * A station is one group stood on the sphere at its stand point, so its deck,
 * its edge stripe, its bench and the bench's solid all lean with the planet.
 * Its walk surface once did not: `Station.asPlatform` answered one flat
 * height, the ground at the stand point plus the deck's, for the whole
 * platform. Measured on all sixteen parks before the fix, the seat stood
 * 0.11–0.81 m over where she walked instead of the 0.47 m it is drawn at, and
 * at a platform's ends she walked up to 0.75 m over the boards or with her
 * feet inside them. On a station 60 m out (#792's seed 5) the seat was 0.08 m
 * over her feet: she stepped up onto it, walked off its back and came down
 * with her body 0.31 m inside it (`check:solids` clause 5).
 *
 * Measured on the built scene, at every station, three ways:
 *
 * - **On the deck.** Over a grid on the drawn deck's top and its stripe's,
 *   the walk surface her own sampler answers in that column is the drawn top
 *   a ray finds there, to {@link STATION_DECK_TOLERANCE}.
 * - **Not past it.** A toe ({@link STATION_EDGE_PROBE}) past every drawn edge
 *   of the deck, at the deck's height, she does not stand on air over lower
 *   drawn ground.
 * - **The seat.** Over a grid on the drawn seat's top, its height over the
 *   walk surface along the deck's own up — for the drawn seat and for the
 *   solid she lands on — is the height the seat is drawn over the deck (read
 *   off the two meshes in the station's frame, not off a constant), to
 *   {@link STATION_SEAT_TOLERANCE}.
 * - **The seat, from its solid.** And the other way round: over a grid on
 *   the bench's solid, {@link STATION_SEAT_SOLID_INSET} in from its edge,
 *   the drawn seat is under her, its top where the solid's is. The solid is
 *   upright and the bench leans, so a footprint stood where the bench's
 *   middle is drawn has the seat's top drawn its height times the lean out
 *   from it — at Bluebell Halt on seed 11, 74 m out, she stood on the solid
 *   0.1 m behind the drawn seat, under the bench's back leaning over it
 *   (`check:solids` clause 2: "0.35 m sunk into the drawn station").
 *
 * The drawn parts are found by their `STATION_PART` tag; a station missing
 * one is a complaint, never a silent pass. Where the train stands over a
 * deck's edge in the built park (a carriage swings in over it on a curve —
 * seed 15's Sunny Side), she stands on the carriage, which is drawn there:
 * those places are the train's to answer for (`check:solids` clause 13), so
 * they are not asked, and how many is said on every run.
 */
const stationPlatformsAreWalkedWhereTheyAreDrawn: Invariant = (facts) => {
  const complaints: string[] = [];
  const stations = facts.world.train.stations;
  if (stations.length === 0) return ['the park has no railway station — this measured nothing'];
  const physics = facts.world.physics;
  physics.flush();
  const paths = PATH_LAYERS.map((name) => facts.world.garden.group.getObjectByName(name) as Mesh);
  // **The floor she walks on is the physics world's** (#891): the platform's
  // solid (`'station platform'`, the deck's and the stripe's boxes, built from
  // the drawn meshes), asked down the same world column the drawn top is read
  // in. A bench, a canopy post or the train over the column is not the floor.
  const platformTopAt = (x: number, near: number, z: number): number | null =>
    plumbDown(facts, x, near + 3, z, (_c, info) => info.what === 'station platform')?.y ?? null;
  // The train, wherever the built park stood it: a carriage swinging in over
  // a platform's edge on a curve is drawn there, and she stands on its floor —
  // that is the train's own surface to answer for (`check:solids` clause 13),
  // not the deck's. Places under it are not asked, and are counted. The train
  // is the physics world's movers: anything of one in the column over the
  // place, from three metres up to a metre down.
  const underTheTrain = (x: number, y: number, z: number): boolean => {
    let found = false;
    physics.world.intersectionsWithRay(
      new physics.R.Ray({ x, y: y + 3, z }, { x: 0, y: -1, z: 0 }),
      4,
      true,
      () => {
        found = true;
        return false;
      },
      physics.R.QueryFilterFlags.EXCLUDE_SENSORS,
      undefined,
      undefined,
      undefined,
      (c) => physics.moverOf(c) !== undefined,
    );
    return found;
  };
  /** Every bench solid in the park: a seat and a back each. */
  const benchColliders: Collider[] = [];
  physics.world.forEachCollider((c) => {
    if (physics.infoOf(c)?.what === 'station bench') benchColliders.push(c);
  });
  let trainCovered = 0;
  let kerbCovered = 0;
  const kerbRuns = (facts.world.garden as unknown as { paths: DrawnPaths }).paths.runs;
  const ray = new Raycaster();
  // flat-ok: the walk sampler answers in a world column, so the drawn top is read down that same column
  const down = new Vector3(0, -1, 0);
  const from = new Vector3();
  /** The highest drawn top of `meshes` in column `(x, z)`, by a ray from well over `near`; `null` where the column misses them. */
  const drawnTopAt = (meshes: Mesh[], x: number, z: number, near: number): number | null => {
    // Off the axis by what the physics ray stands off by, so the two are asked
    // in the same column: a toe at a deck's corner is on its side plane, and a
    // ray along it grazes the drawing the physics ray enters.
    // flat-ok: down the world column the physics ray is asked in, from 3 m over a top it is known to be near
    ray.set(from.set(x + PLUMB_NUDGE_X, near + 3, z + PLUMB_NUDGE_Z), down);
    const hit = ray.intersectObjects(meshes, false)[0];
    return hit ? hit.point.y : null;
  };
  /** Points on a mesh's own top face, in world metres, `step` apart and `inset` in from its edges. */
  const topGrid = (mesh: Mesh, stepX: number, stepZ: number, inset: number): Vector3[] => {
    mesh.geometry.computeBoundingBox();
    const box = mesh.geometry.boundingBox!;
    const points: Vector3[] = [];
    const nx = Math.max(1, Math.round((box.max.x - box.min.x - 2 * inset) / stepX));
    const nz = Math.max(1, Math.round((box.max.z - box.min.z - 2 * inset) / stepZ));
    for (let i = 0; i <= nx; i += 1) {
      for (let k = 0; k <= nz; k += 1) {
        const x = box.min.x + inset + ((box.max.x - box.min.x - 2 * inset) * i) / nx;
        const z = box.min.z + inset + ((box.max.z - box.min.z - 2 * inset) * k) / nz;
        // flat-ok: the mesh's own local box (its top face), carried into the world by its own matrix
        points.push(mesh.localToWorld(new Vector3(x, box.max.y, z)));
      }
    }
    return points;
  };
  let deckSamples = 0;
  let edgeSamples = 0;
  let seatSamples = 0;
  let solidSamples = 0;
  let worstDeck = 0;
  let worstSeat = 0;
  let worstSolid = 0;
  /** Places on a bench's solid with no seat drawn over them at all — an unbounded miss, counted rather than folded into {@link worstSolid}. */
  let seatless = 0;
  const designed: number[] = [];
  for (const station of stations) {
    const where = `${station.name} at ${fmt([station.standX, station.standZ])}`;
    station.group.updateWorldMatrix(true, true);
    // A station has one stripe a side, so a part is a list: a stripe left out
    // of what is drawn would have its solid read as carrying on past the boards.
    const parts = new Map<string, Mesh[]>();
    station.group.traverse((object) => {
      const part = object.userData[STATION_PART];
      if (object instanceof Mesh && typeof part === 'string') parts.set(part, [...(parts.get(part) ?? []), object]);
    });
    const deck = parts.get('deck')?.[0];
    const stripes = parts.get('stripe') ?? [];
    const seat = parts.get('bench seat')?.[0];
    if (!deck || stripes.length === 0 || !seat) {
      complaints.push(`${where}: its drawn deck, edge stripe or bench seat is not in the built scene (found: ${[...parts.keys()].join(', ') || 'nothing'}) — nothing was measured there`);
      continue;
    }
    const group = station.group;
    // The deck's up, read off the drawn deck: the group is rigid, so it is the seat's too.
    // flat-ok: the deck's own local +Y, carried into the world by its leaned matrix
    const up = new Vector3(0, 1, 0).transformDirection(deck.matrixWorld);
    deck.geometry.computeBoundingBox();
    // flat-ok: the deck's own local box top, read back in the station group's own (leaned) frame
    const deckTopLocal = group.worldToLocal(deck.localToWorld(new Vector3(0, deck.geometry.boundingBox!.max.y, 0))).y;
    const boards = [deck, ...stripes];

    // --- on the deck ---
    let off = 0;
    let here = 0;
    let worstAt: readonly [number, number] = [0, 0];
    let asked = 0;
    for (const p of [...topGrid(deck, 0.25, 0.3, 0.03), ...stripes.flatMap((stripe) => topGrid(stripe, 0.12, 0.3, 0.03))]) {
      const drawn = drawnTopAt(boards, p.x, p.z, p.y);
      if (drawn === null) continue;
      if (underTheTrain(p.x, drawn, p.z)) {
        trainCovered += 1;
        continue;
      }
      asked += 1;
      // No platform solid in the column at all is the ground under the deck's
      // place, as she would find it: the gap is then the whole of the deck's height.
      const gap = (platformTopAt(p.x, drawn, p.z) ?? terrainHeight(p.x, p.z)) - drawn;
      if (Math.abs(gap) > Math.abs(here)) {
        here = gap;
        worstAt = [p.x, p.z];
      }
      if (Math.abs(gap) > STATION_DECK_TOLERANCE) off += 1;
    }
    deckSamples += asked;
    worstDeck = Math.max(worstDeck, Math.abs(here));
    if (asked === 0) complaints.push(`${where}: no ray found its drawn deck — nothing was measured there`);
    if (off > 0) {
      complaints.push(
        `${where}: the platform's solid leaves the drawn deck at ${off} of ${asked} places on it, by as much as ` +
          `${Math.abs(here).toFixed(2)} m ${here > 0 ? 'over the boards (she stands in the air)' : 'under them (her feet are inside the deck)'} ` +
          `at ${fmt(worstAt)} (/spawn?pos=${worstAt[0].toFixed(1)},${worstAt[1].toFixed(1)})`,
      );
    }

    // --- not past it ---
    // The union of the deck and the stripe, in the station's own frame: they abut along the platform.
    const extent = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
    for (const mesh of boards) {
      mesh.geometry.computeBoundingBox();
      const box = mesh.geometry.boundingBox!;
      for (const corner of [box.min, box.max]) {
        const at = group.worldToLocal(mesh.localToWorld(corner.clone()));
        extent.minX = Math.min(extent.minX, at.x);
        extent.maxX = Math.max(extent.maxX, at.x);
        extent.minZ = Math.min(extent.minZ, at.z);
        extent.maxZ = Math.max(extent.maxZ, at.z);
      }
    }
    const past: [number, number][] = [];
    for (let x = extent.minX; x <= extent.maxX + 1e-9; x += (extent.maxX - extent.minX) / 8) {
      past.push([x, extent.minZ - STATION_EDGE_PROBE], [x, extent.maxZ + STATION_EDGE_PROBE]);
    }
    for (let z = extent.minZ; z <= extent.maxZ + 1e-9; z += (extent.maxZ - extent.minZ) / 24) {
      past.push([extent.minX - STATION_EDGE_PROBE, z], [extent.maxX + STATION_EDGE_PROBE, z]);
    }
    let onAir = 0;
    let edgeAsked = 0;
    let airWorst = 0;
    let airAt: readonly [number, number] = [0, 0];
    for (const [x, z] of past) {
      const q = group.localToWorld(new Vector3(x, deckTopLocal, z));
      // The way up on to a path's kerb is a hump wider than the stones (`check:kerb-stones`).
      if (kerbRuns.some(({ points }) => points.some((p, i) => i > 0 && pointToSegment([q.x, q.z], [points[i - 1]!.x, points[i - 1]!.z], [p.x, p.z]) < KERB_WIDTH * 2))) {
        kerbCovered += 1;
        continue;
      }
      if (underTheTrain(q.x, q.y, q.z)) {
        trainCovered += 1;
        continue;
      }
      edgeSamples += 1;
      edgeAsked += 1;
      // The highest drawn thing under her there: the deck's own leaning side, the path up to it, or the ground.
      const ground = Math.max(drawnTopAt([...boards, ...paths], q.x, q.z, q.y) ?? -Infinity, terrainHeight(q.x, q.z));
      // The floor a toe over the edge finds: the platform's solid if it carries on past the drawn deck, else the ground.
      const floor = plumbDown(facts, q.x, q.y + 0.3, q.z, (_c, info) => info.what === 'ground' || info.what === 'station platform');
      const air = (floor?.y ?? ground) - ground;
      if (air > STATION_EDGE_AIR) {
        onAir += 1;
        if (air > airWorst) {
          airWorst = air;
          airAt = [q.x, q.z];
        }
      }
    }
    if (onAir > 0) {
      complaints.push(
        `${where}: past its drawn edge the platform's solid carries on — at ${onAir} of ${edgeAsked} places ` +
          `${STATION_EDGE_PROBE} m past it she stands on air, as much as ${airWorst.toFixed(2)} m over the drawn ground at ${fmt(airAt)}`,
      );
    }

    // --- the seat ---
    let seatOff = 0;
    let seatHere = 0;
    let seatWorstAt: readonly [number, number] = [0, 0];
    let solidOff = 0;
    let solidHere = 0;
    let solidWorstAt: readonly [number, number] = [0, 0];
    let seatAsked = 0;
    let solidAsked = 0;
    let drawnHeight = NaN;
    // This station's own bench: of the solids within a metre and a half of its
    // drawn seat, the seat's is the lower — the back stands over it
    // (`check:solids` finds the seat the same way).
    const seatAt = seat.getWorldPosition(new Vector3());
    const mine = benchColliders
      .filter((c) => Math.hypot(c.translation().x - seatAt.x, c.translation().z - seatAt.z) < 1.5)
      .sort((a, b) => topOfBox(a) - topOfBox(b))
      .slice(0, 1);
    /** Is the bench's seat solid under `(x, z)`, at least `inset` in from its edge? Its top there, or `null`. */
    const seatSolidTopAt = (x: number, near: number, z: number, inset: number): number | null => {
      const only = (_c: Collider, info: SolidInfo): boolean => info.what === 'station bench' && mine.some((m) => m.handle === _c.handle);
      const centre = plumbDown(facts, x, near + 3, z, only);
      if (!centre) return null;
      if (inset > 0) {
        for (const [dx, dz] of [[inset, 0], [-inset, 0], [0, inset], [0, -inset]] as const) {
          if (!plumbDown(facts, x + dx, near + 3, z + dz, only)) return null;
        }
      }
      return centre.y;
    };
    for (const s of topGrid(seat, 0.1, 0.2, 0.03)) {
      const top = drawnTopAt([seat], s.x, s.z, s.y);
      if (top === null) continue;
      seatAsked += 1;
      // How high the seat is drawn over the deck, in the station's own frame.
      // flat-ok: a height in the station group's own leaned frame, seat top over deck top
      drawnHeight = group.worldToLocal(new Vector3(s.x, top, s.z)).y - deckTopLocal;
      const walk = platformTopAt(s.x, top, s.z) ?? terrainHeight(s.x, s.z);
      const height = (top - walk) * up.y;
      if (Math.abs(height - drawnHeight) > Math.abs(seatHere)) {
        seatHere = height - drawnHeight;
        seatWorstAt = [s.x, s.z];
      }
      if (Math.abs(height - drawnHeight) > STATION_SEAT_TOLERANCE) seatOff += 1;
      const solidTop = seatSolidTopAt(s.x, top, s.z, 0.02);
      if (solidTop !== null) {
        solidAsked += 1;
        const solidHeight = (solidTop - walk) * up.y;
        if (Math.abs(solidHeight - drawnHeight) > Math.abs(solidHere)) {
          solidHere = solidHeight - drawnHeight;
          solidWorstAt = [s.x, s.z];
        }
        if (Math.abs(solidHeight - drawnHeight) > STATION_SEAT_TOLERANCE) solidOff += 1;
      }
    }
    // --- the seat, from its solid ---
    let bareOn = 0;
    let bareAsked = 0;
    let bareWorst = 0;
    /** The worst of the places that do have a seat drawn over them. */
    let bareWorstDrawn = 0;
    let bareAt = '';
    for (const bench of mine) {
      const centre = bench.translation();
      for (let x = centre.x - 1.3; x <= centre.x + 1.3; x += 0.08) {
        for (let z = centre.z - 1.3; z <= centre.z + 1.3; z += 0.08) {
          const top = seatSolidTopAt(x, centre.y + 1, z, STATION_SEAT_SOLID_INSET);
          if (top === null) continue;
          bareAsked += 1;
          const drawn = drawnTopAt([seat], x, z, top);
          const off = drawn === null ? Infinity : Math.abs(top - drawn);
          if (drawn === null) seatless += 1;
          else bareWorstDrawn = Math.max(bareWorstDrawn, off);
          if (off > STATION_SEAT_TOLERANCE) bareOn += 1;
          if (off > bareWorst) {
            bareWorst = off;
            bareAt = `${fmt([x, z])}, ${drawn === null ? 'no seat drawn under her' : `the seat drawn ${(drawn - top).toFixed(2)} m from the solid's top`}`;
          }
        }
      }
    }
    solidSamples += bareAsked;
    worstSolid = Math.max(worstSolid, bareWorstDrawn);
    if (mine.length > 0 && bareAsked === 0) complaints.push(`${where}: no place on its bench's solid was asked — nothing was measured there`);
    if (bareOn > 0) {
      complaints.push(
        `${where}: on the bench's solid, ${bareOn} of ${bareAsked} places ${STATION_SEAT_SOLID_INSET} m or more in from its edge are not over its drawn seat ` +
          `(within ${STATION_SEAT_TOLERANCE} m) — worst at ${bareAt}`,
      );
    }
    seatSamples += seatAsked;
    solidSamples += solidAsked;
    worstSeat = Math.max(worstSeat, Math.abs(seatHere));
    worstSolid = Math.max(worstSolid, Math.abs(solidHere));
    if (Number.isFinite(drawnHeight)) designed.push(drawnHeight);
    if (seatAsked === 0) complaints.push(`${where}: no ray found its drawn bench seat — nothing was measured there`);
    if (solidAsked === 0) complaints.push(`${where}: no 'station bench' solid stands under its drawn seat — she would walk through it`);
    if (seatOff > 0) {
      complaints.push(
        `${where}: its bench seat is drawn ${drawnHeight.toFixed(2)} m over the deck but stands ` +
          `${(drawnHeight + seatHere).toFixed(2)} m over the platform's solid at ${fmt(seatWorstAt)} ` +
          `(${seatOff} of ${seatAsked} places on the seat more than ${STATION_SEAT_TOLERANCE} m out)`,
      );
    }
    if (solidOff > 0) {
      complaints.push(
        `${where}: the bench's solid — where she lands — stands ${(drawnHeight + solidHere).toFixed(2)} m over ` +
          `the platform's solid at ${fmt(solidWorstAt)}, where the seat is drawn ${drawnHeight.toFixed(2)} m over the deck ` +
          `(${solidOff} of ${solidAsked} places more than ${STATION_SEAT_TOLERANCE} m out)`,
      );
    }
  }
  process.stderr.write(
    `  stationPlatformsAreWalkedWhereTheyAreDrawn: seed ${facts.seed}, ${stations.length} station(s): ` +
      `${deckSamples} places on the decks (worst ${worstDeck.toFixed(3)} m off the drawn top; ${trainCovered} more under the train standing there, not asked; ${kerbCovered} at a path's kerb, nor they), ` +
      `${edgeSamples} past their edges, ${seatSamples} on the drawn seats and ${solidSamples} on their solids ` +
      `(seat drawn ${designed.map((d) => d.toFixed(3)).join('/') || 'nowhere'} m over the deck; worst ${worstSeat.toFixed(3)} m out drawn, ` +
      `${worstSolid.toFixed(3)} m out on the solid${seatless ? `, and ${seatless} place(s) on a solid with no seat drawn over them at all` : ''})\n`,
  );
  return complaints;
};

/**
 * **Wherever she comes down on a standing car of the train, she can walk about
 * on it, and nothing puts her off it against her stick** (#832; #826's QA;
 * #837). `standingCars.ts` stands the train at every station and drops her
 * over a grid on every car's drawn top and the gaps between cars, then walks
 * her the car's own eight ways from every distinct place she came down on it.
 *
 * It counts a landing left wedged, a place frozen in all eight directions (the
 * coupling trap, #837), a walk that put her down off the car over a side she
 * was not pushing to further than her radius (#826's QA case), and a walk that
 * threw her — back against her stick further than her radius in all, or
 * further than her stride in one frame (QA's case on main: 0.47 m a frame back
 * and forth at carriage 1's rear, seed 6), or any frame further than a step.
 *
 * **Reported, not yet held**: the counts are said on every run and are not
 * yet asked to be zero. She is the Rapier body the game walks (#891), who
 * falls along the planet's local up rather than the world's y, so the fault
 * the old sampler had — a fall straight down beside cars that lean with the
 * planet — is not what is left; what is left (a landing left wedged in a
 * coupling, a shove at a leaning rim) is measured on that body, and is held
 * once the counts have been read on every seed and are known to be honest.
 * Until then it fails only on its own control — a ring she cannot leave must
 * trap her, open floor must not, a post shoving her off a deck must put her
 * out — or on measuring nothing.
 */
const everyStandingCarIsWalkedAbout: Invariant = (facts) => {
  const c = facts.standingCars;
  const complaints: string[] = [];
  const at = (p: readonly [number, number, number]): string => `(${p.map((n) => n.toFixed(2)).join(', ')})`;
  const where = (k: { station: string; car: number; landed: readonly [number, number, number] }): string =>
    `${k.station}, car ${k.car} (0 the engine), landed ${at(k.landed)}`;
  if (!c.control.ringTrapped) complaints.push('the instrument cannot see a trap: a ring of walls round her did not hold her in all eight directions');
  if (c.control.openTrapped || c.control.openPutOut) complaints.push('the instrument sees faults on open floor: it would complain of anything');
  if (!c.control.shovePutOut) complaints.push('the instrument cannot see her put out: a post shoving her off a deck square to her stick was not seen');
  if (c.stops === 0 || c.places === 0) complaints.push(`the train stood at ${c.stops} station(s) and she came down on it at ${c.places} place(s) — this measured nothing`);
  const example = (cases: readonly StandingCarCase[], say: (k: StandingCarCase) => string): string => (cases.length > 0 ? ` (e.g. ${say(cases[0]!)})` : '');
  process.stderr.write(
    `  everyStandingCarIsWalkedAbout (#832, #837, #891 — REPORTED, NOT HELD: the counts are measured on her Rapier body and not yet asked to be zero): seed ${facts.seed}: ` +
      `the train stood at ${c.stops} station(s), ${c.cars} cars leaning up to ${c.steepestLean.toFixed(1)}°; ${c.drops} drops, ${c.onTrain} up on the train, walked from ${c.places} places (${c.walks} walks): ` +
      `${c.wedged} wedged${example(c.wedgedCases, (k) => `${where(k)}, ${k.depth?.toFixed(2)} m deep`)}, ` +
      `${c.trapped} trapped${example(c.trappedCases, where)}, ` +
      `${c.putOut} put out${example(c.putOutCases, (k) => `${where(k)}, walking ${k.bearing}° in the car's frame, ${k.sideways?.toFixed(2)} m sideways to ${at(k.ended!)}`)}, ` +
      `${c.thrown} thrown${example(c.thrownCases, (k) => `${where(k)}, walking ${k.bearing}°, ${k.backFrame?.toFixed(3)} m back in one frame, ${k.against?.toFixed(2)} m back in all`)}; ` +
      `by car (trapped/put out/thrown, 0 the engine): ${c.byCar.map((k, i) => `${i} ${k.trapped}/${k.putOut}/${k.thrown}`).join(', ')}; ` +
      `largest frame ${c.largestFrame.toFixed(3)} m against a stride of ${c.stride.toFixed(3)} m, ${c.shoved} walk(s) with a frame over twice it. ` +
      `Asked only at stations: where the train stops for her on the line is not stood at.\n`,
  );
  return complaints;
};

/**
 * The Rail Race's exit has room for the **party** that comes down to it.
 *
 * A race ends with four riders. Since 17 Dec 2026 she is set back down on the
 * station's platform and walks down herself (`railRacePromptIsOnThePlatform`
 * holds that), and Pip, Nell and Otto — look-alikes, see
 * `railRace/exitCrowd.ts` — appear at the ride's exit, the lawn in front of
 * the first flight, and wander off. Three bodies is three chances for
 * somebody to be standing inside a hedge, or inside each other, on a seed
 * nobody looked at.
 *
 * This runs the **real** placement code (`resolveDismountGroup`) against the
 * **real** built collision world, with the same arguments `RailRace.arrive()`
 * hands `exitCrowd.show` — the exit, and her own spot on the platform kept
 * off — and then measures where everybody actually ended up. It does not
 * restate the rule that placed them: the check is against `facts.isStandable`
 * — the same "can a walker of the player's radius stand here" question every
 * other invariant in this file asks — and against {@link WALKABLE_GAP}, the
 * width two bodies genuinely need, rather than the seed spacing the placer
 * aims for.
 *
 * The rival count is read off the **built ride** (`laneCount` minus the
 * player's own lane) rather than imported, for the reason `railRaceFliesClear`
 * gives: a static import of `railRace/plan.ts` here would pull in
 * `parkManifest` and fix the park seed before the harness has set it.
 */
const railRaceExitFitsTheParty: Invariant = (facts) => {
  const exit = facts.exits.find((node) => node.id === 'exit-railRace');
  if (!exit) return [`the built path graph has no 'exit-railRace' node`];

  const physics = facts.world.physics;
  const { platform } = facts.world.railRace;
  const rivals = facts.world.railRace.laneCount - 1;
  const spots = resolveDismountGroup(physics, exit.x, exit.z, PLAYER_RADIUS, rivals, [
    { x: platform.x, z: platform.z, radius: PLAYER_RADIUS },
  ]);

  // Fail here rather than carrying on: the crowding checks below walk whatever
  // party was actually placed, so a short list would quietly check fewer bodies
  // against each other and still come back clean.
  if (spots.length !== rivals) {
    return [`only ${spots.length} of ${rivals} rivals were given a spot`];
  }

  const party = spots.map((spot, index) => ({ who: `rival ${index + 1}`, x: spot.x, z: spot.z }));

  const problems: string[] = [];
  for (let i = 0; i < party.length; i += 1) {
    const a = party[i]!;
    const at = `(${a.x.toFixed(1)}, ${a.z.toFixed(1)})`;
    if (!facts.isStandable(a.x, a.z)) {
      problems.push(`${a.who} is put down at ${at}, which is not clear ground`);
    }
    for (let j = i + 1; j < party.length; j += 1) {
      const b = party[j]!;
      const gap = Math.hypot(a.x - b.x, a.z - b.z);
      if (gap < WALKABLE_GAP) {
        problems.push(
          `${a.who} and ${b.who} are ${gap.toFixed(2)} m apart at ${at} — ` +
            `two bodies need ${WALKABLE_GAP} m, so they are standing inside each other`,
        );
      }
    }
  }
  return problems;
};

/**
 * **No paved ribbon stops anywhere but a destination.**
 *
 * REQUIREMENTS-2026-07-28 §5, the family's "paths to nowhere" ruling: the
 * walking network derives from a graph of places to visit only, and no ribbon
 * may terminate anywhere but a node. A spur has two ends and both are held to
 * it — the far end must reach the node its edge names, and the near end must
 * genuinely meet the rest of the paving rather than beginning in the grass a
 * few metres off it.
 *
 * Measured on the **drawn** curve, which is the point. The ribbon is a
 * Catmull-Rom swept through control points, and `paths.ts` chooses a spur's
 * junction by walking the control *polygon* of the routes built so far — a
 * polygon the drawn curve bows away from. Checking the control points would
 * only restate the generator's intention; these are the metres of paving a
 * child actually walks on.
 *
 * The backbone is exempt: it is a closed loop and has no ends.
 */
const noPathEndsNowhere: Invariant = (facts) => {
  const nodes = new Map(facts.pathNodes.map((node) => [node.id, node]));
  const strays: string[] = [];

  for (const edge of facts.pathEdges) {
    if (edge.backbone) continue;
    const first = edge.points[0];
    const last = edge.points[edge.points.length - 1];
    if (!first || !last) {
      strays.push(`${edge.name} is a paved edge that drew no ribbon at all`);
      continue;
    }

    const ends = [
      ['start', edge.from, first],
      ['end', edge.to, last],
    ] as const;

    for (const [which, id, point] of ends) {
      // `'ring'` is not a node: it is `paths.ts`'s name for the paved network
      // itself. A spur branches off wherever paving already runs — the
      // backbone or an earlier spur — so what has to be true of this end is
      // that it really does land on some other paving.
      if (id === 'ring') {
        const gap = distanceToOtherPaving(facts, edge.name, point);
        if (gap > ARRIVAL) {
          strays.push(
            `${edge.name}'s ${which} at ${fmt(point)} is ${gap.toFixed(2)} m from the ` +
              `nearest other paving — it branches off nothing`,
          );
        }
        continue;
      }

      const node = nodes.get(id);
      if (!node) {
        strays.push(`${edge.name}'s ${which} names '${id}', which is not a node in the graph`);
        continue;
      }
      const gap = Math.max(
        0,
        Math.hypot(point[0] - node.x, point[1] - node.z) - node.reach,
      );
      if (gap > ARRIVAL) {
        strays.push(
          `${edge.name}'s ${which} at ${fmt(point)} stops ${gap.toFixed(2)} m short of ` +
            `'${node.id}' (${node.kind}) at ${fmt([node.x, node.z])} — a path to nowhere`,
        );
      }
    }
  }
  return strays;
};

/**
 * **A spur starts on the drawn centre line of the path it branches from.**
 *
 * {@link noPathEndsNowhere} asks whether a ribbon's end lands on paving, and a
 * wide ribbon forgives most of a metre. This asks the stricter question the
 * junction itself poses: is the point the router joined at a point of the path
 * that was built? Before `paths.ts`'s `squareJunctionCorners`, every pool seed
 * had 3-16 spurs starting on another route's *control* corner while the drawn
 * ribbon rounded that corner 0.62 m inside it — overlap by luck, and on
 * eng/sphere-six-reds seed 326 the router and
 * {@link detourRatiosStayReasonable} measured the same walk as 28.4 m and
 * 157.5 m. The measure is `src/world/spurJoins.ts`'s; the path graph's builder
 * asks the same of the plan and refuses a graph that fails it, so this is the
 * safety net.
 */
const everySpurStartsOnTheDrawnCentreLine: Invariant = (facts) => {
  const { judged, strays } = spursOffTheDrawnCentreLine(facts.pathEdges, facts.pathNodes);
  const complaints = strays.map(describeStrayJoin);
  process.stderr.write(`everySpurStartsOnTheDrawnCentreLine: judged ${judged} junction end(s) on seed ${facts.seed}\n`);
  if (judged === 0) complaints.push('no branching ribbon end was judged — this asserted nothing');
  return complaints;
};

/**
 * **Every plot's sign faces exactly the camera's own fixed diagonal**
 * (issue #269).
 *
 * `anchors.ts`'s own doc is explicit that this applies to every plot, camera
 * facing or not: "these all sit near +45 degrees, which is the one fixed
 * angle the camera ever looks from... a sign facing any other way is one a
 * child simply cannot read." Before issue #269, "near" meant a fresh random
 * draw every seed (`parkLayout.ts` drew `Math.PI * rng.range(0.2, 0.3)`) —
 * never exactly square to the camera, and different on every rebuild.
 *
 * `PlotFact.signYaw` is read straight off the solved `PARK_LAYOUT` entry —
 * not re-derived — and that same field is what a sign's own mesh rotation is
 * built from everywhere it appears (`minigames/dodgems/plot.ts`'s
 * `signGroup.rotation.y`, `world/hotel/Hotel.ts`'s `facadeYaw`,
 * `stallPlacement.ts`'s `counterFacing`), so one measurement here catches
 * every one of those drifting apart again, the way `parkLayout.ts`'s own
 * "one owner" doc warns they used to.
 */
const buildingsFaceTheCameraAxis: Invariant = (facts) => {
  const problems: string[] = [];
  for (const plot of facts.plots) {
    const drift = Math.abs(plot.signYaw - CAMERA_FACING_YAW);
    if (drift > 1e-9) {
      problems.push(
        `'${plot.id}' has signYaw ${plot.signYaw.toFixed(4)} rad, ${drift.toFixed(4)} rad off ` +
          `CAMERA_FACING_YAW (${CAMERA_FACING_YAW.toFixed(4)} rad) — not axis-aligned to the camera`,
      );
    }
  }
  return problems;
};


/**
 * **Every paved ribbon's trunk runs on grid axes** — purely north/south or
 * purely east/west, never a sustained diagonal (issue #269).
 *
 * Measured on the drawn curve (`PathEdgeFact.points`, sampled every ~0.5 m
 * off the real Catmull-Rom curve `paths.ts` sweeps) — the same ground
 * {@link noPathEndsNowhere} stands on, and for the same reason:
 * `paths.ts` axis-aligns its *control* points, and the curve bows a little
 * rounding each corner, so "runs on grid axes" is stated as a bound on how
 * far any *continuous* stretch of off-axis travel can run
 * (`MAX_DIAGONAL_APPROACH`, `pavingLegibility.ts`), not as "every single 0.5 m hop is
 * exactly axis-aligned" — a corner's own rounding would fail that trivially
 * and prove nothing about the shape of the route.
 *
 * A hop counts as off-axis when the smaller of its x/z movement is more
 * than 15% of its own length (~8.6 degrees off a grid axis) — loose enough
 * that ordinary curve-sampling jitter on a straight run never counts, tight
 * enough that a genuinely diagonal run cannot hide inside it.
 */
/**
 * The park as built, as the paving measures stand on it
 * (`src/world/pavingLegibility.ts`'s {@link PavingGround}). The measures
 * themselves — every threshold and exemption, including the railway's
 * ({@link railwayGeometryTest}) — live in that module, which is also what the
 * path graph asks of its own paving at the point of decision: one owner.
 */
function builtPavingGround(facts: ParkFacts, plaza: { x: number; z: number }): PavingGround {
  const railPoint = new Vector3();
  const route = facts.world.train.route;
  return {
    plaza,
    plots: facts.plots,
    distanceToEdge: (x, z) => facts.boundary.distanceToEdge(x, z),
    railDistance: (x, z) => {
      route.pointAt(route.distanceNear(x, z), railPoint);
      return Math.hypot(railPoint.x - x, railPoint.z - z);
    },
    onBridge: (x, z) => facts.world.train.bridges.some((bridge) => bridge.covers(x, z)),
    nearBridgeStone: (x, z, pad) => facts.world.train.bridges.some((bridge) => bridge.footprintNear(x, z, pad)),
    archFeet: facts.railRaceArchFeet,
  };
}

/** The plaza the lattice anchors through, or the origin when a graph has none
 * (the lattice invariant reports that case itself). */
const plazaOf = (facts: ParkFacts): { x: number; z: number } => {
  const plaza = facts.pathNodes.find((node) => node.kind === 'plaza');
  return plaza ? { x: plaza.x, z: plaza.z } : { x: 0, z: 0 };
};

const describeGround = (ground: OffAxisGround): string =>
  `the paving from ${fmt(ground.from)} to ${fmt(ground.to)} runs diagonally for ` +
  `${ground.extent.toFixed(1)} m — longer than a doorway approach or a platform turn should ` +
  `ever need (drawn by ${ground.carriers.join(', ')})`;

const pathsRunOnGridAxes: Invariant = (facts) =>
  // The measure is `pavingLegibility.ts`'s, shared with the path graph's own
  // screen — see {@link longDiagonals}.
  longDiagonals(facts.pathEdges, builtPavingGround(facts, plazaOf(facts))).map((piece) => describeGround(piece));

/**
 * **No path steps aside for nothing**: two right-angled corners, one the other
 * way from the other, within {@link STEP_LEG_MOST} of each other, where a
 * slanted run would do. The measure is `pavingLegibility.ts`'s, which chooses
 * the paths as they are laid and refuses the network that has one left.
 */
const noPathStepsAsideForNothing: Invariant = (facts) =>
  needlessSteps(facts.pathEdges, builtPavingGround(facts, plazaOf(facts))).map((step) => describeStep(step));

/**
 * **The grid verdict is a property of the paving, not of the route object
 * that happens to carry it.**
 *
 * `pathsRunOnGridAxes` used to answer differently about one piece of painted
 * ground depending on which ribbon you asked — see `gridAxes.ts`'s header for
 * the seed 225 measurement that pinned it down, where the same diagonal at the
 * `building` door was "two short approach runs" to `spur-building` and the
 * first 3 m of a 15.89 m failure to `connector-building-ballPit`. A check that
 * changes its answer with the observer is not a check, so this asserts the
 * property directly rather than leaving it to be inferred from the fix.
 *
 * {@link recutCarriers} re-cuts every edge into two carriers through the
 * middle of its longest off-axis stretch. **Not one metre of paving moves** —
 * the sample points are the same points, in the same order, with the same
 * classification — so the only thing that changed is which route object owns
 * which metres, and the answer must be identical, extent for extent.
 *
 * It is deliberately not a comparison of *counts*: two runs with the same
 * number of violations can be a swap, and only the set says which.
 */
const gridAxisVerdictsIgnoreTheCarrier: Invariant = (facts) => {
  const railwayGeometry = railwayGeometryTest(builtPavingGround(facts, plazaOf(facts)));
  const asBuilt = offAxisGround(facts.pathEdges, railwayGeometry);
  const recut = offAxisGround(recutCarriers(facts.pathEdges, railwayGeometry), railwayGeometry);

  // Geometry only: the carrier *names* are expected to differ, since that is
  // the whole variable being changed.
  const shape = (ground: readonly OffAxisGround[]): string[] =>
    ground.map((piece) => `${piece.extent.toFixed(2)} ${fmt(piece.from)} -> ${fmt(piece.to)}`).sort();

  const before = shape(asBuilt);
  const after = shape(recut);
  const missing = before.filter((line) => !after.includes(line));
  const extra = after.filter((line) => !before.includes(line));
  if (missing.length === 0 && extra.length === 0) {
    // A passing run must still say what it covered — CLAUDE.md's "a check that
    // stops covering something must say so on every run". stderr, because
    // vitest's default reporter shows console output from failing tests only.
    process.stderr.write(
      `    gridAxisVerdictsIgnoreTheCarrier: ${asBuilt.length} pieces of off-axis paving, ` +
        `longest ${(asBuilt[0]?.extent ?? 0).toFixed(1)} m, unchanged when every edge is re-cut ` +
        `into two carriers\n`,
    );
    return [];
  }
  return [
    `re-cutting the same paving into different route objects changed the answer: ` +
      `${missing.length} piece(s) only the as-built carriers see (${missing.join(' | ')}), ` +
      `${extra.length} only the re-cut ones do (${extra.join(' | ')})`,
  ];
};

/**
 * The street lattice's pitch — Decision 1's "grid pitch 12 m", the same
 * number `paths.ts`'s `STREET_PITCH` builds with. Duplicated as a literal
 * deliberately: this invariant asks whether the *built park* sits on a
 * 12 m lattice, and importing the generator's own constant would make the
 * check true by definition whenever someone changed the pitch — measuring
 * the rules that built the park instead of the park (CLAUDE.md's procgen
 * rule, and the exact "check that cannot fail" disease this file exists
 * to prevent).
 */
const STREET_LATTICE_PITCH = 12;




/**
 * **Every street sits on the shared 12 m lattice through the plaza** —
 * the invariant that actually checks "reads as a grid", where
 * {@link pathsRunOnGridAxes} above only ever bounded one continuous
 * diagonal's length. The lesson of 23 August 2026 (Jim, on a top-down
 * screenshot of a park where that older invariant passed clean on every
 * seed: *"that top-down view looks nothing like how we discussed"*): a
 * network can be axis-aligned segment by segment and still read as
 * organic wandering, because "reads as a grid" is a property of the *set
 * of lines* the segments share — the old elbow-folding router put its
 * north-south runs on 19 different x-positions with nothing lining up
 * with anything. So this measures exactly that: every axis-aligned drawn
 * run long enough to read as a street (`MIN_STREET_RUN`) must sit
 * within `STREET_LINE_TOLERANCE` of a lattice line at
 * {@link STREET_LATTICE_PITCH} through the plaza (the lattice is anchored
 * there so the statue circle's four compass streets are lattice lines by
 * construction, whatever the seed).
 *
 * Exemptions, all measured shapes rather than escape hatches:
 * - **Railway geometry** ({@link railwayGeometryTest}) — a crossing's
 *   ramp corridor and a fence-follow leg take the railway's shape.
 * - **The gate corridor** — `gate-approach`'s authored `x = 0` run: the
 *   park gate is a world-fixed landmark (`[0, 54]`, the cat-bus's own
 *   arrival ground) and the lattice is plaza-anchored, so the corridor
 *   is on-lattice only by coincidence of seed.
 * - **`fountain-approach`** — the plaza spoke inside the statue circle,
 *   deliberately radial.
 * - **A route's own door approach** (`DOOR_APPROACH_REACH`): the
 *   final metres of an edge run where the *door* is — the doormat, its
 *   arrival lead and the into-the-plot-mouth extension all sit on the
 *   destination's own line (Decisions 7/8: one entrance node strictly in
 *   front, pavement to the doorstep), and a door is only ever on a
 *   lattice line by coincidence. Bounded: a run must fit *entirely*
 *   inside the reach to be exempt, so it can never also be street-length
 *   paving that merely ends at a door.
 * - **A run threading ground the lattice does not serve**: when *both*
 *   lattice lines either side of the run are obstructed over the run's own
 *   span — by a plot's real footprint, the boundary, or the rail corridor,
 *   measured off the built park — there is no street line for this paving
 *   to sit on, and threading the gap between plots is the router doing its
 *   job (the layout solver does not yet keep street lines clear — Decision
 *   4's joint solve is the eventual owner of removing this case). A run
 *   with even one clear neighbouring line stays a violation: it could have
 *   been there, and was not.
 * - **Station spurs' own platform tails** are *not* name-exempted: their
 *   fence-follows and platform turns are already railway geometry by
 *   measurement, and any straight run they keep beyond that is a street
 *   like any other.
 */
const streetsShareLatticeLines: Invariant = (facts) => {
  const plaza = facts.pathNodes.find((node) => node.kind === 'plaza');
  if (!plaza) {
    return ['no plaza node in the path graph — cannot anchor the street lattice'];
  }
  // The measure is `pavingLegibility.ts`'s, shared with the path graph's own
  // screen — see {@link offLatticeStreetRuns} for the exemptions listed above.
  return offLatticeStreetRuns(facts.pathEdges, builtPavingGround(facts, plaza), STREET_LATTICE_PITCH).map(
    (run) =>
      `${run.edge} runs ${run.axis === 'z' ? 'north-south' : 'east-west'} for ` +
      `${run.length.toFixed(1)} m on ${run.axis === 'z' ? 'x' : 'z'} = ${run.line.toFixed(2)}, ` +
      `${run.off.toFixed(2)} m off the nearest ${STREET_LATTICE_PITCH} m lattice line through ` +
      `the plaza (${plaza.x.toFixed(2)}, ${plaza.z.toFixed(2)}) — a street on its own ` +
      `private line is what makes the network read as wandering instead of a grid`,
  );
};

/**
 * How far the drawn backbone ring's radius (measured from the plaza/statue
 * centre `PLAZA` is built around) may vary from its own mean before it stops
 * counting as "one true circle" (issue #269 follow-up, Jim, 18 August 2026,
 * superseding round 2's `ringReadsAsAGrid` — a straight *reversal* of that
 * invariant's own requirement, not a refinement of it): *"one central perfect
 * circle is ok circling the statue, and then the rest should be on a grid,
 * with a fairly high degree of connectivity between the closer nodes in the
 * graph."*
 *
 * Measured, not guessed, fresh on all five procgen seeds after
 * {@link solveRing} stopped feeding its 32-point, blocker-clearance profile
 * through axis-alignment: the drawn (sampled-every-~0.5 m Catmull-Rom)
 * curve's radius from the plaza centre never strays more than **0.27 m**
 * from its own mean on any seed (0.02 m on the canonical 20260728, 0.27 m on
 * seed 2, 0.18 m on seed 5, 0.07 m on seed 11, 0.19 m on seed 18) — real
 * variation, not curve-sampling noise, because the profile still relaxes its
 * radius slightly per bearing to keep clear of whichever plot sits nearest
 * at that angle (see {@link solveRing}'s own comment for why a genuinely
 * fixed radius was tried and reverted). Checked out `paths.ts` as it stood
 * immediately before this fix (the simplified-then-axis-aligned ~12-vertex
 * polygon) and re-measured the same way: radius varied by **6.55 m** on the
 * canonical seed (16.76 m to 29.39 m from plaza centre) and **7.68 m** on
 * seed 2 (16.42 m to 29.16 m) — more than an order of magnitude past the
 * true circle's worst case, an axis-aligned polygon being exactly what a
 * "radius from centre" metric is built to catch. 1 m sits with real
 * headroom above every true-circle measurement (>3.7x the worst seed) and
 * far below any polygon's, so what actually trips this is a regression back
 * toward straight chords, not the profile's own small, legitimate
 * bearing-to-bearing give.
 *
 * Deliberately not derived from a game constant such as `RAIL_CORRIDOR_CLEARANCE`
 * (`paths.ts`) — that number bounds how close a route may draw to the
 * railway, a different question from how round this one route's own shape
 * is, and the two happen to sit in the same file for an unrelated reason
 * (both guard `paths.ts` output). Forcing a link between them would tie this
 * invariant to a future rail-clearance change it has nothing to do with.
 * This *is* the "measure the game" case CLAUDE.md asks for — the mean/max
 * pair above is measured off the built ring on every seed, the same way
 * `PLAYER_RADIUS`-derived thresholds are measured off the player.
 */
const RING_RADIUS_TOLERANCE = 1;

/**
 * **The ring road is one true circle round the statue, not a grid loop**
 * (issue #269 follow-up). Round 2 (issue #319) fixed a wiggly axis-aligned
 * staircase by simplifying it down to ~12 long straight runs and asserted
 * exactly the opposite of this — `ringReadsAsAGrid`, "reads as a grid loop,
 * not a stepped approximation of a circle." Jim's next comment on the same
 * live preview reversed that requirement outright for this one route: *"one
 * central perfect circle is ok circling the statue, and then the rest should
 * be on a grid."* `solveRing` (`paths.ts`) now hands its 32-point,
 * blocker-clearance profile straight to the backbone's Catmull-Rom curve
 * instead of axis-aligning it at all — this invariant is the direct
 * replacement for `ringReadsAsAGrid`, checking the *opposite* shape claim:
 * that the ring's radius from the plaza centre stays close to constant,
 * rather than that it turns onto grid axes.
 *
 * Scoped to the closed backbone loop (`edge.backbone`) specifically — every
 * other route in the network (spurs, {@link addInterconnects}'s shortcuts)
 * is still required to run on grid axes by {@link pathsRunOnGridAxes} above,
 * unchanged; the statue's ring is the one deliberate exception, not a
 * loosening of the rule generally.
 */
const ringIsATrueCircleRoundTheStatue: Invariant = (facts) => {
  const problems: string[] = [];
  const plaza = facts.pathNodes.find((node) => node.kind === 'plaza');
  if (!plaza) {
    problems.push('no plaza node in the path graph — cannot check the ring circles the statue');
    return problems;
  }
  for (const edge of facts.pathEdges) {
    if (!edge.backbone) continue;
    const radii = edge.points.map(([x, z]) => Math.hypot(x - plaza.x, z - plaza.z));
    const mean = radii.reduce((sum, r) => sum + r, 0) / radii.length;
    const maxDeviation = radii.reduce((worst, r) => Math.max(worst, Math.abs(r - mean)), 0);
    if (maxDeviation > RING_RADIUS_TOLERANCE) {
      const min = Math.min(...radii);
      const max = Math.max(...radii);
      problems.push(
        `${edge.name}'s radius from the plaza/statue centre (${plaza.x.toFixed(1)}, ${plaza.z.toFixed(1)}) ` +
          `varies from ${min.toFixed(2)} m to ${max.toFixed(2)} m (${maxDeviation.toFixed(2)} m off its own ` +
          `${mean.toFixed(2)} m mean) — needs to stay within ${RING_RADIUS_TOLERANCE} m of constant to read as ` +
          `one true circle round the statue, not a faceted or grid-aligned approximation of one`,
      );
    }
  }
  return problems;
};

/**
 * **Every place a child can be served is a node in the graph.**
 *
 * The other half of §5's ruling: the network derives from a graph of *real*
 * destinations, and the entrance of every ride and building is one of them. So
 * this asks the question the other way round from {@link noPathEndsNowhere} —
 * not "does this ribbon end somewhere real?" but "does every real place have a
 * node?".
 *
 * `facts.entrances` is built from the coordinates the **game** uses — the
 * anchors' own entrances and `STALL_STANDS`, the same points the interact zones
 * and the NPC waypoint graph are seeded from — so this compares the
 * destinations the park actually has against the destinations the path network
 * knows about, rather than comparing the generator to itself.
 *
 * The ferris wheel's ticket kiosk was missing from the graph entirely until
 * issue #114: it is placed by relation to the wheel rather than by the layout
 * solver, so the loop that built stall nodes by walking `PARK_LAYOUT`'s
 * `stall.` entries never saw it, and it survived only by happening to stand
 * near the wheel's own spur.
 */
const everyDestinationIsANode: Invariant = (facts) => {
  const missing: string[] = [];
  for (const entrance of facts.entrances) {
    let best = Infinity;
    for (const node of facts.pathNodes) {
      const gap = Math.hypot(entrance.x - node.x, entrance.z - node.z) - node.reach;
      if (gap < best) best = gap;
    }
    if (best > ARRIVAL) {
      missing.push(
        `${entrance.id} at ${fmt([entrance.x, entrance.z])} is ${best.toFixed(2)} m from the ` +
          `nearest path-graph node — nothing in the network leads to it`,
      );
    }
  }
  return missing;
};

/*
 * The detour measure — its destinations, spacing, thresholds and the paved
 * distance graph, with the reasoning for each number — lives in
 * `src/world/pathDetour.ts`, its one owner, asked by the path graph's builder
 * where the paths are decided and here of the built park as the safety net.
 */

/**
 * **No two close destinations are left with a wildly disproportionate paved
 * detour between them** (Jim, PR #286, 18 August 2026): "there aren't enough
 * edges between nodes that are close but currently unlinked, which makes most
 * things into branches off a central hub, whereas they should be
 * inter-connected." The measure is `src/world/pathDetour.ts`'s, asked of the
 * built park; the path graph's builder asks the same of the plan and refuses a
 * graph that fails it, so this is the safety net.
 *
 * **Proved red, then green** (18 August 2026): with `addInterconnects`
 * disabled, the canonical seed's `stall.dodgems`/`station-1` pair (21.0 m
 * straight, 52.3 m paved) is one of several pairs that clear both the close
 * cap and the waste floor at a bad ratio — `LGP_DISABLE_INTERCONNECTS=1`
 * reliably fails this invariant everywhere.
 */
const detourRatiosStayReasonable: Invariant = (facts) =>
  disproportionateDetours({
    nodes: facts.pathNodes,
    edges: facts.pathConnectivityEdges,
    sideOfRail: (x, z) => sideOfRailway(facts.world.train.route, x, z),
    // Off the BUILT cruiser, at the clearance `paths.ts` refuses connectors at.
    crossesRideCorridor: (ax, az, bx, bz) => straightLinePassesRide(facts.world.coaster.route, ax, az, bx, bz),
  }).map(describeDetour);

/** Every path is lit along its whole length. */
const everyPathIsLit: Invariant = (facts) => {
  const dark: string[] = [];
  for (const route of facts.routes) {
    const step = route.length / (route.points.length - 1);
    let run = 0;
    let worst = 0;
    for (const [x, z] of route.points) {
      // A stretch carried by a railway bridge is the bridge's own ground,
      // not lamp-post verge: `LampPosts` is *required* to keep off the
      // reserved deck-and-ramp footprint (a lamp base 0.09 m inside a
      // walker's clearance there is exactly what used to kill real
      // bridges), so a crossing leg's middle can never hold a post. The
      // run resets across it — a bridge is its own furniture, lamps stand
      // at its feet. Lighting the deck itself (guard-rail lanterns, say)
      // is real follow-up work, not something this invariant can conjure
      // by failing the seed.
      const onBridge =
        facts.world.train.bridges.some((bridge) => bridge.covers(x, z)) ||
        // The conservative reservation, not just a built deck: the keepout
        // excludes lamp ground at every measured crossing (level crossings
        // included), whether or not the real search went on to build there
        // — ported from the sibling bridge-backtrack fix (76285e3).
        facts.bridgeReservations.some((footprint) => footprint && footprint.covers(x, z));
      const lit = onBridge || facts.lamps.some(([lx, lz]) => Math.hypot(lx - x, lz - z) < LAMP_REACH);
      run = lit ? 0 : run + step;
      if (run > worst) worst = run;
    }
    if (worst > MAX_DARK_RUN) {
      dark.push(`${route.name} has ${worst.toFixed(1)} m with no lamp within ${LAMP_REACH} m`);
    }
  }
  return dark;
};

/**
 * **You can find a tree to climb without hunting for one.**
 *
 * Jim, 6 August: *"re the trees, we need more climbable trees, it takes a long
 * time to find one."* The complaint is about **finding**, not about the total,
 * and the two have identical symptoms — a park with plenty of climbable trees
 * all in one corner is just as bad as a park with three. So this measures the
 * walk, not the count. (The count gets its own anti-vacuity floor below, which
 * is a different job: that one catches a park with none.)
 *
 * Measured along the **paved network**, in the shape of {@link everyPathIsLit},
 * because that is where a child actually walks and it is already sampled every
 * ~0.5 m. Measuring instead over every standable square metre would be
 * dominated by the middle of the park, which has no trees of any kind in it —
 * the plots, stalls and plaza consume the inner ~30 m — and would therefore
 * report a number nothing in this PR could move.
 *
 * The threshold comes from the game: `PLAYER_MAX_SPEED`, her own top speed,
 * times {@link SEARCH_SECONDS}. Not from the scatter's target, and not from
 * whatever the park currently manages.
 *
 * Measured on the paved network, worst point on each CI seed. The middle
 * column is this branch's predicate on the pre-#216 park; the last is the same
 * predicate on the park as it now stands, where trees plant past the old 55 m
 * cap and so sit further from the middle:
 *
 * ```
 *            old rule   this rule   this rule, post-#216
 *   canon       54.2       41.9            51.3
 *   seed 2      45.9       39.4            55.4
 *   seed 5      96.9       38.8            47.3   <- had ONE climbable tree
 *   seed 11     72.9       38.5            43.3
 *   seed 18     42.4       40.7            42.9
 * ```
 *
 * Every one of those worst points is in the plaza — see
 * {@link SEARCH_SECONDS} for why that makes this a backstop rather than the
 * tight guard it looks like.
 */
const everyPathIsNearAClimbableTree: Invariant = (facts) => {
  const far: string[] = [];
  for (const edge of facts.pathEdges) {
    let worst = 0;
    let worstAt: readonly [number, number] = [0, 0];
    for (const [x, z] of edge.points) {
      let nearest = Infinity;
      for (const tree of facts.climbableTrees) {
        const d = Math.hypot(tree.x - x, tree.z - z);
        if (d < nearest) nearest = d;
      }
      if (nearest > worst) {
        worst = nearest;
        worstAt = [x, z];
      }
    }
    // `worst` stays 0 for an edge with no points; it stays Infinity-free
    // because a park with no climbable trees at all leaves `nearest` infinite,
    // which is exactly the complaint below and must not be silently skipped.
    if (!Number.isFinite(worst)) {
      far.push(`${edge.name} has no climbable tree anywhere in the park to be near`);
    } else if (worst > MAX_CLIMB_SEARCH) {
      far.push(
        `${edge.name} passes ${fmt(worstAt)}, which is ${worst.toFixed(1)} m from the nearest ` +
          `climbable tree (a child would walk ${(worst / PLAYER_MAX_SPEED).toFixed(1)} s flat out ` +
          `to reach one, and only ${facts.climbableTrees.length} trees in the park can be climbed)`,
      );
    }
  }
  return far;
};

/**
 * **The Rail Race flies clear of everything it crosses.**
 *
 * The ring runs round the park's rim at a radius the railway already occupies,
 * so the two share ground the whole way round and only height keeps them apart
 * — and the ground under it is different on every seed. Two things are measured
 * off the built park:
 *
 * 1. **Air over the railway.** Decision 4 asks for 5.5 m of rail-over-rail
 *    clearance. Measured from the Rail Race's own rail heights down to the
 *    train's, wherever the two pass within a track's width of each other.
 * 2. **Where the trestles landed.** The legs are read back out of the built
 *    scene by name and their instance matrices decoded — not recomputed from
 *    the placement predicate, which would only prove the predicate agrees with
 *    itself. A leg standing on the railway is a leg the train drives through.
 * 3. **How many actually landed.** `track.ts`'s `trestleSpots` search a small
 *    neighbourhood before giving up on a slot (1 August 2026 — the ring runs
 *    through the park's own busiest band, and a single fixed candidate point
 *    per slot found almost nowhere clear to stand: 1 of 28 on the canonical
 *    seed before that search existed). A slot going missing here and there is
 *    fine and expected; a long unsupported run is the ring visibly floating,
 *    which this measures as the widest gap between consecutive legs, sorted
 *    round the ring by angle — not by re-running the search and checking it
 *    agrees with itself, but by measuring the real distance between the real
 *    legs the built scene actually has.
 *
 * `check:rail-race` asserts the same clearances in far more detail, but only on
 * the canonical seed; this is the half that has to hold whatever park is grown.
 */
const railRaceFliesClear: Invariant = (facts) => {
  // Reached through the built world, never imported: see the note on
  // `RailRace.route`. A static import here would set the park seed too early.
  const { walkPastRoute, raceRoute, laneCount } = facts.world.railRace;
  const train = facts.world.train.route;
  const complaints: string[] = [];

  // --- 1. air over the railway ----------------------------------------------
  //
  // Both rings, though since 2 August 2026 they circle the park outside the
  // boundary wall and the railway's own band is 48-58 m, so on a healthy park
  // nothing here is ever within range and this passes vacuously. Kept, and kept
  // measuring rather than assuming: it is the thing that would notice the day
  // somebody moves a ring back inside.
  const rail = new Vector3();
  const under = new Vector3();
  let worstAir = Infinity;
  let worstAt: readonly [number, number] = [0, 0];

  const samples = 720;
  for (const route of [walkPastRoute, raceRoute]) {
  for (let i = 0; i < samples; i += 1) {
    const distance = (i / samples) * route.length;
    for (let lane = 0; lane < laneCount; lane += 1) {
      route.pointAt(lane, distance, rail);
      if (facts.distanceToRail(rail.x, rail.z) > TRACK_CLEARANCE * 2) continue;
      train.pointAt(train.distanceNear(rail.x, rail.z), under);
      const air = rail.y - under.y;
      if (air < worstAir) {
        worstAir = air;
        worstAt = [rail.x, rail.z];
      }
    }
  }
  }
  if (worstAir < RAIL_OVER_RAIL) {
    complaints.push(
      `only ${worstAir.toFixed(2)} m of air over the railway at ${fmt(worstAt)} — ` +
        `Decision 4 asks for ${RAIL_OVER_RAIL} m`,
    );
  }

  // --- 2. where the trestle legs actually landed -----------------------------
  //
  // Per ring, because there are two of them and `getObjectByName` on the ride's
  // whole group would silently only ever find the first.
  for (const ring of builtRings(facts)) {
  const legs = ring.group.getObjectByName('railRace:trestle-legs');
  if (!(legs instanceof InstancedMesh)) {
    complaints.push(`the ${ring.label} ring has no trestle legs in the built scene to measure`);
  } else {
    const matrix = new Matrix4();
    const at = new Vector3();
    const positions: { angle: number; x: number; z: number }[] = [];
    for (let i = 0; i < legs.count; i += 1) {
      legs.getMatrixAt(i, matrix);
      at.setFromMatrixPosition(matrix);
      positions.push({ angle: Math.atan2(at.z, at.x), x: at.x, z: at.z });
      const toRail = facts.distanceToRail(at.x, at.z);
      if (toRail < TRACK_CLEARANCE) {
        complaints.push(
          `a trestle leg at ${fmt([at.x, at.z])} stands ${toRail.toFixed(2)} m from the railway ` +
            `centre line, inside the train`,
        );
      }
      for (const entrance of facts.entrances) {
        const gap = Math.hypot(at.x - entrance.x, at.z - entrance.z);
        if (gap < WALKABLE_GAP) {
          complaints.push(
            `a trestle leg at ${fmt([at.x, at.z])} is ${gap.toFixed(2)} m from ` +
              `${entrance.id}'s doormat, close enough to pinch it shut`,
          );
        }
      }
    }

    // --- 3. no long unsupported run ------------------------------------------
    // Angle order round a ring this close to circular puts legs in the same
    // order the track visits them; the *distance* itself is the real chord
    // between two real measured leg positions, not an angle converted through
    // an assumed radius — measuring the built legs, not a description of them.
    if (positions.length >= 2) {
      positions.sort((a, b) => a.angle - b.angle);
      let worstGap = 0;
      let worstIndex = 0;
      for (let i = 0; i < positions.length; i += 1) {
        const a = positions[i]!;
        const b = positions[(i + 1) % positions.length]!;
        const gap = Math.hypot(b.x - a.x, b.z - a.z);
        if (gap > worstGap) {
          worstGap = gap;
          worstIndex = i;
        }
      }
      if (worstGap > TRESTLE_GAP_TOLERANCE) {
        complaints.push(
          `the widest run between consecutive trestle legs on the ${ring.label} ring is ` +
            `${worstGap.toFixed(1)} m (after leg ${worstIndex}), over the ` +
            `${TRESTLE_GAP_TOLERANCE} m tolerance — the ring is standing on air for a stretch ` +
            `that long`,
        );
      }
    }
  }
  }

  return complaints;
};

/**
 * The two rings the Rail Race actually built, read back out of the scene.
 *
 * Named groups, not a description of them: if a ring stops being built, or is
 * renamed, or is quietly folded back into a single scaled one, this returns the
 * wrong number of rings and every invariant below says so.
 */
interface BuiltRing {
  readonly label: string;
  readonly group: Object3D;
  /** How big this ring claims to be, straight off the world's own route. */
  readonly scale: number;
  /**
   * ...and how big relative to the race ring, which is what every bare number in
   * `track.ts` is authored against. `track.ts`'s own `ringSizeVsRace`.
   */
  readonly sizeVsRace: number;
}

function builtRings(facts: ParkFacts): readonly BuiltRing[] {
  const railRace = facts.world.railRace;
  return (
    [
      ['walk-past', 'railRace:walk-past-ring', railRace.walkPastRoute.scale],
      ['race', 'railRace:race-ring', railRace.raceRoute.scale],
    ] as const
  ).flatMap(([label, name, scale]) => {
    // `flatMap` with a narrowing `if`, rather than `.map(...).filter(guard)`.
    //
    // The filter form was two type errors, and they were not cosmetic — this
    // file was never typechecked until `tsconfig.test.json` existed (#192), so
    // they sat on main unnoticed. `.map` produced `group: Object3D | undefined`,
    // and the guard claimed `ring is BuiltRing`, which TypeScript rejected
    // outright (TS2677): `BuiltRing.label` is `string`, but the mapped element's
    // is the literal union `'walk-past' | 'race'`, so the predicate's type was
    // not assignable to the parameter it was narrowing. The `readonly
    // BuiltRing[]` return then failed too, because nothing had actually narrowed
    // `group`.
    //
    // A predicate would have silenced both, but a predicate is an *assertion* —
    // the compiler takes it on trust, which is what let the mismatch hide in the
    // first place. Here the `if` narrows `group` for real and the object literal
    // is checked against `BuiltRing` by ordinary inference. Nothing is asserted,
    // so nothing can be asserted wrongly.
    //
    // Behaviour is identical: a ring whose group is missing is still dropped,
    // which is deliberate — see this function's doc. The callers count the rings
    // they get back, and that count going wrong is the alarm.
    const group = railRace.group.getObjectByName(name);
    return group ? [{ label, group, scale, sizeVsRace: scale / railRace.raceRoute.scale }] : [];
  });
}

/**
 * How far outside the park's edge the rails of one ring actually run — the
 * nearest and furthest, straight off the swept tube's own vertices.
 *
 * **Outset, not radius, and that is the whole point.** This measured
 * `Math.hypot(x, z)` until the park stopped being a circle. A radius is only a
 * statement about the edge when the edge is the same distance away on every
 * bearing; once the boundary ran 59.7 m at the pinch and 101.4 m at the bulge,
 * `r = 65.5` meant "comfortably outside" on one bearing and "35 m inside, with
 * the masonry running between the rails" on another — and the assertion built
 * on it went on passing, because 65.5 > 60 is true regardless of where the park
 * actually is. Asking the boundary itself is what makes the claim survive a
 * change of shape.
 *
 * Not `route.pointAt` — that is the rule the rails were built from, and this
 * file's first commandment is to measure the thing that was built. The lane
 * centre line would also miss half a gauge of real structure either side of it,
 * which is exactly the margin these checks are about.
 *
 * **Every vertex is put back on the ground under it first, and that is the
 * whole question.** The boundary is a flat-chart object; a drawn rail is nine
 * metres up and leant onto the sphere, so its raw `(x, z)` carries
 * `height x sin(tilt)` of planet — measured on the canonical seed, 1.9 to 6.5 m
 * of it, which read straight is simply the lean reported as outset. Both
 * clauses below are about *ground*: whether stone runs between the rails, and
 * whether there is anywhere flat under them to stand a trestle. So each vertex
 * goes through `unplaceFromSphere`, which answers exactly that — where a plumb
 * line from this rail meets the terrain — and the boundary is asked about
 * that spot. `terrain.ts`'s own doc calls this mix out as having accounted for
 * most of a day's red invariants; this was another.
 */
const _outsetVertex = new Vector3();
const _outsetFoot = new Vector3();

function railOutsetRange(
  ring: BuiltRing,
  boundary: ParkFacts['boundary'],
  route: ParkFacts['world']['railRace']['raceRoute'],
): { min: number; max: number; width: number; vertices: number } {
  let min = Infinity;
  let max = -Infinity;
  let vertices = 0;
  // How far apart the rails are up where they run, asked across the ring as it was
  // laid out: the ups fan out, so rails high over a dip have feet closer together.
  const acrosses: number[] = [];
  const authored = new Vector3();
  ring.group.traverse((child) => {
    if (!(child instanceof Mesh)) return;
    if (!child.name.startsWith('railRace:rail-')) return;
    const position = child.geometry.getAttribute('position');
    if (!position) return;
    child.updateWorldMatrix(true, false);
    for (let i = 0; i < position.count; i += 1) {
      // Outset, not radius. `distanceToEdge` is positive inside the park, so a
      // rail out beyond the wall — where both rings belong — reads positive here.
      _outsetVertex
        .set(position.getX(i), position.getY(i), position.getZ(i))
        .applyMatrix4(child.matrixWorld);
      unplaceFromSphere(_outsetVertex, _outsetFoot);
      const outset = -boundary.distanceToEdge(_outsetFoot.x, _outsetFoot.z);
      if (outset < min) min = outset;
      if (outset > max) max = outset;
      let along = route.path.distanceNear(_outsetFoot.x, _outsetFoot.z);
      for (let turn = 0; turn < 6; turn += 1) {
        route.unlean(along, _outsetVertex, authored);
        along = route.path.distanceNear(authored.x, authored.z);
      }
      const centre = route.path.sampleAt(along);
      acrosses.push((authored.x - centre.x) * centre.normalX + (authored.z - centre.z) * centre.normalZ);
      vertices += 1;
    }
  });
  // The outermost hundredth either side left out: a corner of rail on a tight bend
  // stands a few centimetres off the line it was swept along.
  acrosses.sort((a, b) => a - b);
  const hundredth = Math.floor(acrosses.length / 100);
  const width = vertices === 0 ? 0 : (acrosses[vertices - 1 - hundredth] as number) - (acrosses[hundredth] as number);
  return { min, max, width, vertices };
}

/*
 * **The rail centre lines are measured in three dimensions, not in plan.**
 *
 * These grids were `[ax, az, bx, bz]`, a plan-view segment, which is a question
 * the ring can no longer be asked: the ride is drawn leant onto the sphere, so a
 * rail's plan position carries `height x sin(tilt)` of the planet in it — up to
 * two metres out here — and a lane riding high really is further out *in plan*
 * than a lower neighbour 1.1 m away from it. Measured on the canonical seed,
 * that is enough for the four lanes to swap order seen from above, so "which
 * lane is this under" had a wrong answer available to it for perfectly good
 * geometry. In three dimensions there is no such crossing: neighbouring lanes
 * hold 1.100 m and 2.750 m apart the whole way round, which is their own
 * spacing, so the question resolves cleanly and needs no frame, no unleaning
 * and no arc length. {@link Segment3} and {@link pointToSegment3}, already in
 * this file for the Sky Cruiser, are the one owner of that arithmetic.
 */

/**
 * Every rail's true centre line, as {@link RailSegment}s in a 1 m lookup grid,
 * **kept apart by lane**.
 *
 * **This used to be `railRadii`, and that was a circle-era test.** It averaged
 * each rail mesh's vertices into a single *radius* and asked how far a
 * dropper's own radius was from one of those — sound while the ring was a
 * circle of fixed radius, and meaningless the moment #216 made it follow the
 * park boundary. The edge runs 59.7 m at the pinch and 101.4 m at the bulge, so
 * "the average radius of this rail" stopped describing anything: the check
 * reported real numbers, in metres, about a quantity that no longer existed.
 *
 * Two things have to be right for the replacement to resolve a defect as small
 * as {@link DROPPER_RAIL_TOLERANCE}, and both were got wrong on the way here:
 *
 * 1. **Centre lines, not skin.** The vertices are the swept *tube's* surface,
 *    so the nearest one to a post sitting perfectly on the axis is a whole tube
 *    radius away. `TubeGeometry` gives every vertex of one cross-section ring
 *    the same `uv.x`, so grouping by it and averaging recovers the axis exactly
 *    — and needs no constant from `track.ts`, which cannot be imported here
 *    anyway (it reaches `parkManifest.ts`, and a static seed-dependent import
 *    in `test/` is what once turned one failure into 76 silent skips).
 * 2. **Segments, not points.** The rings sit ~0.83 m apart along the track, so
 *    the nearest *vertex ring* can be 0.42 m from a perfectly-placed post —
 *    noise larger than the 0.25 m defect being hunted. Measuring to the centre
 *    line *between* the rings removes it: the first draft measured to points
 *    and called half of a healthy ring broken, with a median sitting exactly on
 *    the tolerance, which is what a resolution limit looks like when it is
 *    mistaken for a result.
 *
 * It was two near-identical functions — this and a lane-blind `railCentreLines`
 * — with one copy of the `uv.x` averaging in each, and nothing asked the
 * lane-blind one anything. There is one now.
 */
const _railProbe = new Vector3();

function railCentreLinesByLane(ring: BuiltRing): Map<number, Map<string, Segment3[]>> {
  const byLane = new Map<number, Map<string, Segment3[]>>();
  const point = new Vector3();

  ring.group.traverse((child) => {
    if (!(child instanceof Mesh)) return;
    const match = /^railRace:rail-(\d+)$/.exec(child.name);
    if (!match) return;
    const lane = Number(match[1]);
    const position = child.geometry.getAttribute('position');
    const uv = child.geometry.getAttribute('uv');
    if (!position || !uv) return;
    child.updateWorldMatrix(true, false);

    // One entry per cross-section ring, keyed by the `uv.x` they share.
    const rings = new Map<number, { x: number; y: number; z: number; n: number }>();
    for (let i = 0; i < position.count; i += 1) {
      point
        .set(position.getX(i), position.getY(i), position.getZ(i))
        .applyMatrix4(child.matrixWorld);
      const key = Math.round(uv.getX(i) * 1e6);
      const entry = rings.get(key);
      if (entry) {
        entry.x += point.x;
        entry.y += point.y;
        entry.z += point.z;
        entry.n += 1;
      } else {
        rings.set(key, { x: point.x, y: point.y, z: point.z, n: 1 });
      }
    }

    const centres = [...rings.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([, e]) => [e.x / e.n, e.y / e.n, e.z / e.n] as const);

    let grid = byLane.get(lane);
    if (!grid) {
      grid = new Map();
      byLane.set(lane, grid);
    }
    for (let i = 0; i < centres.length; i += 1) {
      const a = centres[i]!;
      const b = centres[(i + 1) % centres.length]!;
      const segment: Segment3 = [a[0], a[1], a[2], b[0], b[1], b[2]];
      // Both ends, so a lookup from either side of a segment finds it. The cell
      // is still a plan-view square: the grid is only a way of not testing
      // every segment, and the distance it narrows down to is the 3D one.
      for (const end of [a, b]) {
        const key = `${Math.floor(end[0])},${Math.floor(end[2])}`;
        const cell = grid.get(key);
        if (cell) cell.push(segment);
        else grid.set(key, [segment]);
      }
    }
  });
  return byLane;
}

/** Distance from a point to the nearest centre line in one lane's grid. */
function nearestRail(
  grid: Map<string, Segment3[]>,
  x: number,
  y: number,
  z: number,
): number {
  const cx = Math.floor(x);
  const cz = Math.floor(z);
  let nearest = Infinity;
  for (let radius = 0; radius <= 40; radius += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      for (let dz = -radius; dz <= radius; dz += 1) {
        if (radius > 0 && Math.abs(dx) !== radius && Math.abs(dz) !== radius) continue;
        for (const segment of grid.get(`${cx + dx},${cz + dz}`) ?? []) {
          const d = pointToSegment3(_railProbe.set(x, y, z), segment);
          if (d < nearest) nearest = d;
        }
      }
    }
    if (nearest <= radius) return nearest;
  }
  return nearest;
}

/**
 * The nearest point of one lane's centre lines to `probe`, written into `into`.
 *
 * {@link nearestRail} answers "how far"; this answers "from where", which is
 * what a measurement needs when only part of the offset is a fault — a sleeper
 * is *deliberately* sunk under its rails so they rest on it rather than in it,
 * and a check that could not tell that component apart from a sideways drift
 * would be reporting the design as a defect.
 */
function nearestRailPoint(
  grid: Map<string, Segment3[]>,
  probe: Vector3,
  into: Vector3,
): number {
  const cx = Math.floor(probe.x);
  const cz = Math.floor(probe.z);
  let nearest = Infinity;
  const candidate = new Vector3();
  for (let radius = 0; radius <= 40; radius += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      for (let dz = -radius; dz <= radius; dz += 1) {
        if (radius > 0 && Math.abs(dx) !== radius && Math.abs(dz) !== radius) continue;
        for (const [ax, ay, az, bx, by, bz] of grid.get(`${cx + dx},${cz + dz}`) ?? []) {
          const ex = bx - ax;
          const ey = by - ay;
          const ez = bz - az;
          const len = ex * ex + ey * ey + ez * ez;
          const t =
            len > 1e-12
              ? Math.max(
                  0,
                  Math.min(1, ((probe.x - ax) * ex + (probe.y - ay) * ey + (probe.z - az) * ez) / len),
                )
              : 0;
          candidate.set(ax + ex * t, ay + ey * t, az + ez * t);
          const d = candidate.distanceTo(probe);
          if (d < nearest) {
            nearest = d;
            into.copy(candidate);
          }
        }
      }
    }
    if (nearest <= radius) return nearest;
  }
  return nearest;
}


/**
 * How far a dropper may stand from the nearest rail and still be holding it up.
 *
 * Taken from the built structure rather than from the placer: the rail tube is
 * 0.075 m at park scale, which `RIDE_SCALE` (2.5) takes to 0.1875 m on the
 * race ring, and a dropper post is 0.08 m. Past their sum, ~0.27 m, the post
 * and the rail no longer intersect at any point — the post is visibly holding
 * up fresh air, which is the entire complaint. 0.25 m sits just inside that.
 *
 * For scale: the defect this guards against — one dropper per lane on the
 * lane's *centre line* rather than one under each rail — puts every post half
 * a gauge out, 0.78 m on the race ring, three times this tolerance.
 */
const DROPPER_RAIL_TOLERANCE = 0.25;

/**
 * **Both Rail Race rings are built outside the park, at their own real size,
 * and only the one you can walk up to is solid.**
 *
 * This is the invariant for the two-ring rebuild of 2 August 2026, and it is
 * really one claim in four parts. All four are measured off the built scene —
 * the rails from their own swept vertices, the legs from their instance
 * matrices, the solidity from the collision world the park actually registered.
 *
 * 1. **Outside the wall, on real ground.** Every rail vertex of every lane of
 *    both rings sits further *outside the park's own edge* than the boundary
 *    masonry and a child's own radius need — a child pressed against the
 *    outside of the wall is not standing in a rail — and no further out than
 *    `RIM_OUTSET_START`, where the hill starts falling away and there is no flat
 *    ground to stand a trestle on. Both are measured as **outset**, by asking
 *    the built boundary; see `railOutsetRange` for why a radius stopped being a
 *    statement about the edge the moment the park stopped being a circle. The
 *    whole point of moving out here was that the apron is empty; this is what
 *    stops a later tweak drifting the ring back over the park or off the hill.
 *
 * 2. **Two sizes, genuinely built.** The race ring's measured radial width is
 *    the ride's own scale factor times the walk-past ring's, taken as the ratio
 *    of the two routes the world is holding rather than as an invented number.
 *    A single ring drawn twice at different `group.scale` would pass a lane-span
 *    check computed from the rules and fail this one, because this one measures
 *    vertices.
 *
 * 3. **Nothing in the ride carries a scale multiply on its geometry.** Every
 *    object under a ring group, and the ring groups themselves, must be at unit
 *    scale — and so must every cart sitting in the park at rest. This is the
 *    literal bug from Jim's screenshot: a rival's cart group was scaled 2.5x
 *    once at construction and never unscaled, so the ambient riders were
 *    two-and-a-half times life size to anyone who walked or flew past. A park
 *    that has just been built is a park at rest, so at rest is what this asserts.
 *
 * 4. **Only the walk-past ring is solid.** Its trestle legs are made solid; the
 *    race ring's are not. A race ring that ever made one would leave an
 *    invisible solid post standing in the park for the rest of the session —
 *    the classic "walked into a rail that is not drawn" bug. Checked by asking
 *    the real collision world what is at each measured leg position.
 */
/**
 * **A post a child can see is solid at every height she can touch it.**
 *
 * `railRaceRingsStandOutsideThePark`'s solidity clause asks whether a collider
 * sits under each leg's **foot**. That is the right question about the foot and
 * it is not the whole question about the post: it was moved midpoint→foot
 * precisely because legs had begun to lean, which fixed the *collider* question
 * and left the **mesh-versus-collider** one unasked — and unasked, it was
 * answerable "no". A leg leans because `trunkFoot` is the nudged spot while
 * `trunkTop` comes from the lane tops, which are never nudged; with a single
 * circle at the foot, the drawn post at a child's chest stood up to 0.91 m from
 * the centre of a 0.272 m collider, and she walked through it.
 *
 * So this walks the drawn post upward from its foot and asks, at each step,
 * whether that point is inside something solid — stopping at
 * {@link TALLEST_CHILD_HEIGHT}, because above that nothing that walks can reach
 * it and `keepOutsFor` would rather have the ground.
 *
 * **Only the walk-past ring.** The race ring deliberately registers no
 * colliders (it is hidden except mid-race), so asking this of it would demand
 * the exact bug the sibling invariant forbids.
 */
/**
 * How far off a solid a point drawn on it may read, metres, before it is a gap:
 * **float noise, not a tolerance on the game.** The park's solids are built
 * from float32 meshes and the drawn axis is read through float32 matrices, so
 * a point exactly on a post's surface reads 3–9 micrometres outside it (seen on
 * seed 5, a post's foot). A millimetre is two orders over that and two under
 * anything a child could notice; a post whose solid is off by a centimetre is
 * a gap.
 */
const SOLID_FLOAT_NOISE = 1e-3;

const everyPostIsSolidAllTheWayUpAChild: Invariant = (facts) => {
  const complaints: string[] = [];

  const ring = builtRings(facts).find((candidate) => candidate.label === 'walk-past');
  if (!ring) {
    complaints.push('there is no walk-past ring in the built scene to measure posts on');
    return complaints;
  }
  const legs = ring.group.getObjectByName('railRace:trestle-legs');
  if (!(legs instanceof InstancedMesh)) {
    complaints.push('the walk-past ring has no trestle legs in the built scene to measure');
    return complaints;
  }

  const matrix = new Matrix4();
  const centre = new Vector3();
  const axis = new Vector3();
  let leaning = 0;
  let worstGap = 0;
  let worstAt = '';
  /** Finer than the collider chain's own spacing, so it can see between links. */
  const STEP = 0.05;

  for (let i = 0; i < legs.count; i += 1) {
    legs.getMatrixAt(i, matrix);
    centre.setFromMatrixPosition(matrix);
    axis.setFromMatrixColumn(matrix, 1);
    const length = axis.length() || 1;
    axis.divideScalar(length);
    // Foot and top from the instance's own matrix, the same derivation the
    // sibling clause uses — measured off the mesh that is drawn, never from the
    // spot the generator meant to put it at.
    const footX = centre.x - (axis.x * length) / 2;
    const footY = centre.y - (axis.y * length) / 2;
    const footZ = centre.z - (axis.z * length) / 2;
    const lean = Math.hypot(axis.x, axis.z) * length;
    if (lean > STEP) leaning += 1;

    // How far up this post a child can still walk into it, as a length along
    // the post rather than a height, because a leaning post covers less height
    // per metre of itself.
    const rise = Math.abs(axis.y) * length;
    const reachable = rise > 0 ? Math.min(length, (TALLEST_CHILD_HEIGHT / rise) * length) : 0;
    for (let along = 0; along <= reachable; along += STEP) {
      const x = footX + axis.x * along;
      const y = footY + axis.y * along;
      const z = footZ + axis.z * along;
      // The drawn post's own axis, asked of the physics world: inside a solid there, or how far from one.
      const gap = solidGapAt(facts, { x, y, z }, (what) => what !== 'ground');
      if (gap > SOLID_FLOAT_NOISE && gap > worstGap) {
        worstGap = gap;
        worstAt = `${fmt([x, z])} at ${(Math.abs(axis.y) * along).toFixed(2)} m up`;
      }
    }
  }

  // Says what it covered on every run, passing or failing — a park whose legs
  // all stand straight asserts far less than one whose legs lean, and a reader
  // has no way to tell those apart from a bare green line.
  process.stderr.write(
    `[post solidity] ${legs.count} walk-past posts, ${leaning} of them leaning, ` +
      `swept to ${TALLEST_CHILD_HEIGHT} m at ${STEP} m\n`,
  );
  if (leaning === 0) {
    process.stderr.write('[post solidity] no post leans on this seed — asserts nothing beyond the foot\n');
  }

  if (worstGap > 0) {
    complaints.push(
      `a walk-past trestle post is drawn ${worstGap.toFixed(3)} m outside anything solid at ` +
        `${worstAt} — a child can see the post there and walk straight through it. The post is ` +
        'made solid from its drawing in `track.ts`\'s `registerCollision` (#891); a leaning post whose ' +
        'solid is plumb at its foot is the fault this exists to catch',
    );
  }
  return complaints;
};


/** A drawn instance's box middle in the world: its geometry's corners under `instance` (its own matrix) and the mesh's world matrix. */
function drawnBoxMiddle(mesh: InstancedMesh, instance: Matrix4): Vector3 {
  mesh.updateWorldMatrix(true, false);
  const toWorld = new Matrix4().multiplyMatrices(mesh.matrixWorld, instance);
  const position = mesh.geometry.getAttribute('position');
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  const corner = new Vector3();
  for (let k = 0; k < position.count; k += 1) {
    corner.fromBufferAttribute(position, k).applyMatrix4(toWorld);
    min.min(corner);
    max.max(corner);
  }
  return min.add(max).multiplyScalar(0.5);
}
const railRaceRingsStandOutsideThePark: Invariant = (facts) => {
  const complaints: string[] = [];
  const rings = builtRings(facts);

  if (rings.length !== 2) {
    complaints.push(
      `the Rail Race built ${rings.length} named ring group(s), not the two the ride is made of ` +
        `— a walk-past ring at park scale and a race ring at ride scale`,
    );
    return complaints;
  }

  // --- 1. outside the wall, inside the hill ---------------------------------
  const widths = new Map<string, number>();
  // Two separate claims, and the rail has to satisfy both, so the threshold is
  // whichever binds harder. Neither number is chosen here; both are read off the
  // built park.
  //
  //  - **No child is standing in a rail.** She is stopped by the *collision*
  //    wall, so the furthest out she can be is its half-thickness plus her own
  //    radius.
  //  - **No rail is driven through stone.** The widest masonry is the pillar
  //    cap, which bulges past the collision wall — a rail clearing the collider
  //    can still pass through a cap, invisible to physics and obvious to a
  //    six-year-old.
  const clearOfMasonry = Math.max(
    facts.wallCollisionHalf + PLAYER_RADIUS,
    facts.masonryHalfWidth,
  );
  for (const ring of rings) {
    const { min, max, width, vertices } = railOutsetRange(ring, facts.boundary, facts.world.railRace.raceRoute);
    if (vertices === 0) {
      complaints.push(`the ${ring.label} ring has no rail geometry in the built scene to measure`);
      continue;
    }
    widths.set(ring.label, width);
    if (min < clearOfMasonry) {
      complaints.push(
        `the ${ring.label} ring's innermost rail comes ${min.toFixed(2)} m outside the park edge, ` +
          `inside the ${clearOfMasonry.toFixed(2)} m the boundary masonry and a child's own ` +
          `${PLAYER_RADIUS} m need — the wall runs through the ride there`,
      );
    }
    if (max > RIM_OUTSET_START) {
      complaints.push(
        `the ${ring.label} ring's outermost rail runs ${max.toFixed(2)} m outside the park edge, ` +
          `past the ${RIM_OUTSET_START} m where the hill starts falling away — there is no flat ` +
          `ground out there to stand a trestle on`,
      );
    }
  }

  // --- 2. two sizes, measured, not described --------------------------------
  const walkPastWidth = widths.get('walk-past');
  const raceWidth = widths.get('race');
  if (walkPastWidth !== undefined && raceWidth !== undefined && walkPastWidth > 0) {
    const measured = raceWidth / walkPastWidth;
    // The ride's own factor, off the world rather than imported: `route.ts`
    // pulls in the park manifest at module load and a static import here would
    // fix the seed before the harness has set it.
    const expected = facts.world.railRace.raceRoute.scale / facts.world.railRace.walkPastRoute.scale;
    if (Math.abs(measured - expected) > 0.02) {
      complaints.push(
        `the race ring's rails span ${raceWidth.toFixed(2)} m against the walk-past ring's ` +
          `${walkPastWidth.toFixed(2)} m — a ratio of ${measured.toFixed(3)}, not the ` +
          `${expected.toFixed(3)} the two rings' scales claim. The rings are supposed to be built ` +
          `to their own dimensions, not drawn once and multiplied`,
      );
    }
  }

  // --- 3. no scale multiply anywhere in the ride ----------------------------
  const unit = (object: Object3D): boolean =>
    Math.abs(object.scale.x - 1) < 1e-6 &&
    Math.abs(object.scale.y - 1) < 1e-6 &&
    Math.abs(object.scale.z - 1) < 1e-6;

  for (const ring of rings) {
    ring.group.traverse((child) => {
      if (unit(child)) return;
      complaints.push(
        `${child.name || child.type} in the ${ring.label} ring is drawn at scale ` +
          `${child.scale.x.toFixed(2)} — ring geometry is built at its own size, never scaled`,
      );
    });
  }

  const walkPastScale = facts.world.railRace.walkPastRoute.scale;
  facts.world.railRace.group.traverse((child) => {
    if (child.name !== 'railRace:cart') return;
    if (Math.abs(child.scale.x - walkPastScale) < 1e-6) return;
    complaints.push(
      `a cart is sitting in the park at scale ${child.scale.x.toFixed(2)} with nobody racing — ` +
        `at rest every cart and rider belongs on the walk-past ring at scale ` +
        `${walkPastScale.toFixed(2)}. This is the 2 August 2026 bug: giant rivals idling past a ` +
        `normal-sized child`,
    );
  });

  // --- 4. only the walk-past ring is solid ----------------------------------
  // The two rings are ONE rail race drawn at two scales (`railRace/feature.ts`),
  // and since 7 Sep 2026 they stand on the same slots — so "is there a circle
  // under this leg" cannot tell a walk-past post from a race post, and a
  // clause that asked it paid for co-presence exactly as the placer once did.
  // What is actually meant, measured: every walk-past leg is solid at its
  // foot (a 'rail race trestle' solid in the physics world, made from its
  // drawing); and every trestle solid is a walk-past leg's — its middle is a
  // walk-past leg's middle — so none is a race leg's. The race legs are 2.5x
  // the size, so an invisible race post is still detectable — by what it is,
  // not by where it is.
  const physics = facts.world.physics;
  physics.flush();
  const trestleMiddles: Vector3[] = [];
  const turn = new Quaternion();
  physics.world.forEachCollider((c) => {
    if (physics.infoOf(c)?.what !== 'rail race trestle') return;
    const shape = c.shape as { vertices?: Float32Array };
    if (!shape.vertices) {
      complaints.push('a rail race trestle solid is not a hull of its drawing — its shape has no vertices to measure');
      return;
    }
    const t = c.translation();
    const r = c.rotation();
    turn.set(r.x, r.y, r.z, r.w);
    const min = new Vector3(Infinity, Infinity, Infinity);
    const max = new Vector3(-Infinity, -Infinity, -Infinity);
    const v = new Vector3();
    for (let k = 0; k < shape.vertices.length; k += 3) {
      v.set(shape.vertices[k]!, shape.vertices[k + 1]!, shape.vertices[k + 2]!).applyQuaternion(turn).add(t);
      min.min(v);
      max.max(v);
    }
    trestleMiddles.push(min.add(max).multiplyScalar(0.5));
  });
  const walkPastMiddles: Vector3[] = [];
  const matrix = new Matrix4();
  const at = new Vector3();
  const legAxis = new Vector3();
  const RADIUS_SLACK = 1e-3;
  const CENTRE_SLACK = 1e-3;
  // **Precondition, asserted before anything is measured**: the clause tells
  // the rings apart by foot radius alone, and the two radii differ ONLY by the
  // ride's own scale (`POST_FOOT_RADIUS × sizeVsRace`, one owner). Were
  // `RIDE_SCALE` ever 1, a registered race ring would pass here without a
  // word — so say so, in those terms, rather than pass.
  {
    const radii = rings.map((ring) => POST_FOOT_RADIUS * ring.sizeVsRace);
    for (let a = 0; a < radii.length; a += 1) {
      for (let b = a + 1; b < radii.length; b += 1) {
        if (Math.abs((radii[a] as number) - (radii[b] as number)) <= RADIUS_SLACK) {
          complaints.push(
            `this clause cannot tell the rings apart: the ${rings[a]?.label} and ${rings[b]?.label} rings' ` +
              `foot radii are ${(radii[a] as number).toFixed(3)} and ${(radii[b] as number).toFixed(3)} m, within ` +
              `the ${RADIUS_SLACK} m it discriminates by — it would pass a registered race ring in silence`,
          );
          return complaints;
        }
      }
    }
  }
  for (const ring of rings) {
    const legs = ring.group.getObjectByName('railRace:trestle-legs');
    if (!(legs instanceof InstancedMesh)) {
      complaints.push(`the ${ring.label} ring has no trestle legs in the built scene to measure`);
      continue;
    }
    const wantsSolid = ring.label === 'walk-past';
    const footRadius = POST_FOOT_RADIUS * ring.sizeVsRace;
    for (let i = 0; i < legs.count; i += 1) {
      legs.getMatrixAt(i, matrix);
      // **The foot, not the instance centre.** `track.ts`'s `strut` composes a
      // leg's matrix about the *midpoint* of foot-to-top, and registers its
      // collider at the foot — so on a leg that leans (a trestle whose spot was
      // nudged sideways to find clear ground, while its branch tops stay under
      // the rails) the two are different places. Measured on the canonical seed:
      // the centre drifts up to **2.00 m** horizontally from the foot, and at
      // that lean this test reported four perfectly solid legs as "not solid".
      //
      // This was always the wrong point to ask about, and the reason it read
      // green for so long is that legs barely leaned: the collider is at the
      // foot, which is the only place a child's feet can meet a post, and the
      // centre is four metres in the air. Asking about the foot is also
      // strictly stronger — the old form would have passed a leg whose foot had
      // no collider at all if its midpoint happened to overhang a neighbour's
      // circle. Control run when this was changed: of 100 legs, 50 (the whole
      // race ring, which registers nothing) have no collider under the foot and
      // 50 (the whole walk-past ring) do, so the test still separates the two
      // rings exactly as it is written to.
      at.setFromMatrixPosition(matrix);
      // **The drawn leg's own box middle, in the world** — its geometry under
      // its instance's world matrix, the same box the solid's middle is taken
      // from above. Not the instance's origin: a leant, tapered leg's box
      // middle sits 3.6-4.5 cm off its origin (seed 5, all 50 walk-past legs),
      // so comparing origin with box failed every leg at the 2 cm slack while
      // the solids were exactly where the legs are drawn (0.0000 m like for
      // like; the race ring's nearest solid stays 0.85 m off).
      if (wantsSolid) walkPastMiddles.push(drawnBoxMiddle(legs, matrix));
      legAxis.setFromMatrixColumn(matrix, 1);
      const legLength = legAxis.length() || 1;
      legAxis.divideScalar(legLength);
      // Her feet's height up the leg from its foot: where her feet meet it.
      at.addScaledVector(legAxis, -legLength / 2 + 0.1);
      if (!wantsSolid) continue;
      if (solidGapAt(facts, at, (what) => what === 'rail race trestle') === 0) continue;
      complaints.push(
        `the walk-past ring's trestle leg at ${fmt([at.x, at.z])} is not solid at its foot (${footRadius.toFixed(3)} m ` +
          'round) — it is the ring that is standing there while a child is on foot, so it has to be ' +
          'something she bumps into rather than walks through',
      );
    }
  }
  for (const middle of trestleMiddles) {
    if (walkPastMiddles.some((leg) => leg.distanceTo(middle) < CENTRE_SLACK * 20)) continue;
    complaints.push(
      `a trestle solid stands at ${fmt([middle.x, middle.z])} (its middle ${middle.y.toFixed(2)} m up) where no ` +
        "walk-past leg is drawn — the race ring's legs made solid? That ring is hidden except mid-race, so " +
        'this is an invisible solid post standing in the park for the rest of the session',
    );
  }
  if (trestleMiddles.length === 0) complaints.push('no rail race trestle solid in the physics world — this measured nothing');

  return complaints;
};

/**
 * Longest a duck bar is allowed to sit from the nearest real trestle leg,
 * horizontally.
 *
 * Not the generator's own bound (`track.ts`'s `WIDE_ARC_NUDGES`/
 * `WIDE_RADIAL_NUDGES` can in principle nudge a support a little over 9 m
 * from its nominal grid point) — deliberately tighter, because the actual
 * guarantee this invariant exists to protect is architectural: a duck bar's
 * `at` and its support's grid index are *the same number*
 * (`hazards.ts`'s `snapToTrestleGrid`, `trestleGridIndex`), not two
 * independently-placed things that merely tend to end up near each other.
 * With legs roughly every 13 m round the ring, "nearest leg" would often be
 * under this by pure chance even for a bar placed with no relationship to
 * the supports at all, which is exactly the bug this whole mechanism exists
 * to fix — so this number is a sanity cross-check on the real, measured
 * geometry, not the proof of correctness by itself; the shared grid index in
 * the code is that proof. Measured against the real built park before this
 * mechanism existed (bars placed by the old, independent RNG cursor): worst
 * observed gap to the nearest leg was several times this.
 */
const DUCK_BAR_SUPPORT_TOLERANCE = 8;

/**
 * **Every duck bar stands over a real trestle leg.**
 *
 * Jim, 1 August 2026: the hazard schedule and the trestle placement were
 * "completely independent systems with no relationship" — a bar could land
 * anywhere a seeded RNG's cursor happened to stop, with nothing structural
 * underneath it. `hazards.ts`'s `snapToTrestleGrid` and `track.ts`'s
 * `trestleSpots` now derive both from one shared grid index, and
 * `trestleSpots` treats a grid slot with a bar scheduled on it as mandatory
 * rather than something the ring is allowed to shrug off.
 *
 * Measured off the built scene — both `railRace:duck-bars` and
 * `railRace:trestle-legs` are read back by name and their instance matrices
 * decoded — not by recomputing `snapToTrestleGrid`/`trestleGridIndex` and
 * checking they agree with themselves, which is exactly the tautology
 * ART-AGENT-NOTES.md §6 warns a parity check can quietly become. A real
 * geometric distance between two real meshes is what a family would
 * actually see if this broke again.
 */
const duckBarsStandOnRealSupports: Invariant = (facts) => {
  const complaints: string[] = [];
  const matrix = new Matrix4();
  const barPosition = new Vector3();

  // Both rings: each builds its own bars over its own legs, and a bar floating
  // free on the ring nobody is currently looking at is still a bug.
  for (const ring of builtRings(facts)) {
    const barsMesh = ring.group.getObjectByName('railRace:duck-bars');
    const legsMesh = ring.group.getObjectByName('railRace:trestle-legs');
    if (!(barsMesh instanceof InstancedMesh) || !(legsMesh instanceof InstancedMesh)) {
      complaints.push(
        `the ${ring.label} ring has no duck bars or trestle legs in the built scene to measure`,
      );
      continue;
    }

    // **In the chart, not in plan.** A bar hangs a rider's height above rails
    // that are already nine metres up and leant onto the sphere; a leg's foot
    // is on the ground. Their raw plan positions therefore differ by the lean
    // over that whole height — about five metres out here — which is most of a
    // tolerance meant to cover a trestle's arc nudge. Both go back through the
    // ring's own `chartOf` so the distance being measured is the one a person
    // would point at: how far along and across the ring the bar is from the
    // support under it.
    const route = ring.label === 'race' ? facts.world.railRace.raceRoute : facts.world.railRace.walkPastRoute;
    const legPositions: Vector3[] = [];
    for (let i = 0; i < legsMesh.count; i += 1) {
      legsMesh.getMatrixAt(i, matrix);
      legPositions.push(route.chartOf(new Vector3().setFromMatrixPosition(matrix), new Vector3()));
    }

    for (let i = 0; i < barsMesh.count; i += 1) {
      barsMesh.getMatrixAt(i, matrix);
      route.chartOf(new Vector3().setFromMatrixPosition(matrix), barPosition);
      let nearest = Infinity;
      for (const leg of legPositions) {
        const d = Math.hypot(barPosition.x - leg.x, barPosition.z - leg.z);
        if (d < nearest) nearest = d;
      }
      if (nearest > DUCK_BAR_SUPPORT_TOLERANCE) {
        complaints.push(
          `duck bar ${i} on the ${ring.label} ring at ${fmt([barPosition.x, barPosition.z])} is ` +
            `${nearest.toFixed(1)} m from the nearest trestle leg, over the ` +
            `${DUCK_BAR_SUPPORT_TOLERANCE} m tolerance — it is floating free of the ring's own ` +
            `support structure`,
        );
      }
    }
  }

  return complaints;
};

/**
 * **A duck bar slows you down where it stands, not a cart's length later.**
 *
 * Jim, riding it on 5 August 2026: *"their head just passes through the bonkers
 * like a ghost... and then they slow down only after passing through it."*
 *
 * The cause was two positions for one bar. The geometry renders over the bar's
 * supporting trestle, which `trestleSpots` may nudge along the loop to find
 * clear ground; `simulate.ts` bonked at the *unnudged* distance the bar was
 * planned for, and nothing reconciled them. `track.ts`'s own comment argued an
 * arc nudge "costs nothing" because bar and leg move together — true of
 * bar-versus-leg, and silent about bar-versus-physics. On the canonical seed
 * every one of the seven bars carried a −2.00 m nudge.
 *
 * Both halves are asserted, because either alone would have passed while the
 * bug was live:
 *
 * 1. **Where.** The bonk fires within one frame's travel of the bar's own
 *    instance matrix. A tolerance in metres would have to be re-picked every
 *    time the physics got faster; one frame of *her actual speed at that bar*
 *    is the finest a 60 Hz game can do, so it is the honest bound.
 * 2. **That she is actually slowed by then.** A crossing list that agreed with
 *    the geometry but no longer cost anything would sail through (1). This
 *    measures the speed either side of the frame she reaches the bar in, off
 *    the same `stepRider` the browser runs.
 *
 * Fixed by drawing the bar at `bar.at` — the number it is scored at — instead
 * of at its trestle's nudged one, so the two are the same by construction and
 * not by two systems agreeing to keep in step. `ParkFacts.duckBars` does the
 * measuring; see `DuckBarFact` for why it is gathered there and not here, and
 * in particular for why the two sides of the comparison have to come from
 * different places.
 */
/**
 * How much slop the *measurement* of a bar's built position is allowed, in
 * metres — see {@link duckBarsSlowYouWhereTheyStand}'s use of it.
 *
 * `ParkFacts.duckBars` recovers a bar's arc position by walking the ring path's
 * own samples and projecting onto the polyline between them, which lands well
 * inside a centimetre but is not exact. Two orders of magnitude below the 2.00 m
 * drift this invariant was written to catch.
 */
const BAR_MEASUREMENT_SLACK = 0.05;

/**
 * **Every rider passes under the finish rainbow with room to spare.**
 *
 * Jim, 6 August 2026: *"the finish line looks like an obstacle."* It was one.
 * The straight beam it replaced hung at an invented `base + UNDULATION_REACH +
 * 2.2`, while a standing rider's head reaches 7.67 m over the rail — so the
 * finish line passed through every rider, every lap, and the chequered flags
 * below it hung lower still. Nothing noticed, because nothing was asked.
 *
 * "The arch exists" would have passed all along while it decapitated the
 * winner, so this measures the built arc's **own vertices** — the lowest the
 * rainbow gets directly over each lane, within a child's width either side —
 * against a rider's real height at that lane. Both rings, every lane, every
 * seed: the walk-past ring carries the ambient rivals and is the one a child
 * standing in the park sees close up.
 */
const finishRainbowClearsEveryRider: Invariant = (facts) => {
  const complaints: string[] = [];
  if (facts.archClearance.length === 0) {
    return ['the built scene has no finish rainbow over either Rail Race ring to measure'];
  }
  for (const lane of facts.archClearance) {
    if (!Number.isFinite(lane.rainbowY)) {
      complaints.push(
        `the finish rainbow has no arc at all over lane ${lane.lane} of the ${lane.ring} ring — ` +
          `a rider there passes the line under open sky, so the span does not reach all four ` +
          `tracks`,
      );
      continue;
    }
    const headroom = lane.rainbowY - lane.crownY;
    if (headroom < ARCH_MIN_HEADROOM) {
      complaints.push(
        `the finish rainbow leaves only ${headroom.toFixed(2)} m over a standing rider's head in ` +
          `lane ${lane.lane} of the ${lane.ring} ring (needs ${ARCH_MIN_HEADROOM} m) — at zero it ` +
          `is going through her, which is what the straight beam it replaced did. See ` +
          `RIDER_HEAD_TOP_AT_PARK_SCALE in railRace/hazards.ts`,
      );
    }
  }
  return complaints;
};

/**
 * The least headroom the finish rainbow may leave over a standing rider, in
 * metres.
 *
 * Well under `track.ts`'s own `ARCH_HEADROOM`, on purpose: this is the point at
 * which a family would see something wrong, not the target the builder aims
 * for, so tuning the arch a little lower is allowed to pass and a rider's hair
 * brushing it is not.
 */
const ARCH_MIN_HEADROOM = 0.5;

/**
 * **The finish rainbow stands on the ground, on both sides, on every seed.**
 *
 * Jim, 7 August 2026: *"make the rainbow extend all the way to the floor with
 * straight sections, not just float in space"*. It was an arc whose feet stopped
 * dead at `footY` — 6.0 m over the lawn on the park side and 22.6 m over the
 * hillside on the rim side, on the canonical seed.
 *
 * Three things have to be true, and they are deliberately three separate
 * assertions because the ways this breaks are different shapes:
 *
 * 1. **The legs exist.** An empty list is the original bug exactly, and
 *    "measure the legs you find" would pass in silence with none.
 * 2. **Each reaches the ground**, judged against the *lowest* terrain under its
 *    own footprint rather than the terrain at its centre — see
 *    {@link ArchLegFact.groundY}. The centre reading is the placement arithmetic
 *    played straight back, and would be green with the legs stopped anywhere.
 * 3. **Each meets the arc it hangs from.** A leg that reaches the floor but
 *    starts below its own band is the same complaint with a gap in a new place,
 *    and nothing else in the suite would see it.
 *
 * Plus the ordinary question asked of anything the park stands on the ground:
 * that it did not come down on a path, on the railway, or in somebody's plot.
 * The thresholds are the game's own — `WALKABLE_GAP` (two player radii, what it
 * takes to get past a thing) and `TRACK_CLEARANCE` (half the train track's
 * width) — not numbers invented here.
 */
const finishRainbowStandsOnTheGround: Invariant = (facts) => {
  const complaints: string[] = [];
  if (facts.archLegs.length === 0) {
    return [
      'the finish rainbow has no legs at all in the built scene — its arc stops in mid-air ' +
        '6 m over the lawn on one side and 22 m over the rim on the other, which is exactly the ' +
        '"not just float in space" complaint. See buildArch in railRace/track.ts',
    ];
  }
  for (const leg of facts.archLegs) {
    if (!Number.isFinite(leg.bottomY) || !Number.isFinite(leg.groundY)) {
      complaints.push(
        `${leg.name} on the ${leg.ring} ring measures as non-finite (bottom ${leg.bottomY}, ` +
          `ground ${leg.groundY}) — a NaN loses every comparison below rather than failing one`,
      );
      continue;
    }
    // Above the ground by any amount is daylight under the foot.
    if (leg.bottomY > leg.groundY) {
      complaints.push(
        `${leg.name} on the ${leg.ring} ring stops ${(leg.bottomY - leg.groundY).toFixed(2)} m ` +
          `above the ground beneath it (foot at ${leg.bottomY.toFixed(2)}, lowest terrain under it ` +
          `${leg.groundY.toFixed(2)}) — the rainbow is floating again. See buildArch in ` +
          `railRace/track.ts`,
      );
    }
    if (leg.topY < leg.arcFootY) {
      complaints.push(
        `${leg.name} on the ${leg.ring} ring ends ${(leg.arcFootY - leg.topY).toFixed(2)} m below ` +
          `the foot of the band it carries (leg top ${leg.topY.toFixed(2)}, arc foot ` +
          `${leg.arcFootY.toFixed(2)}) — there is a gap between the arc and its own leg`,
      );
    }
    if (leg.distanceToPath < WALKABLE_GAP) {
      complaints.push(
        `${leg.name} on the ${leg.ring} ring comes down ${leg.distanceToPath.toFixed(2)} m from a ` +
          `path (needs ${WALKABLE_GAP} m, two player radii) — it lands in the way of somebody walking`,
      );
    }
    if (leg.distanceToRail < TRACK_CLEARANCE) {
      complaints.push(
        `${leg.name} on the ${leg.ring} ring comes down ${leg.distanceToRail.toFixed(2)} m from the ` +
          `railway corridor (needs ${TRACK_CLEARANCE} m) — the train would run through it`,
      );
    }
    if (!leg.clearOfPlots) {
      complaints.push(
        `${leg.name} on the ${leg.ring} ring comes down inside a building plot — it would grow up ` +
          `through whatever is built there`,
      );
    }
  }
  return complaints;
};

/**
 * **Every duck bar keeps to its own lane: no end of it stands inside another
 * lane's track or the cart running on it.**
 *
 * A bar is 2.30 m long at park scale and the lanes are 1.10 m apart, so its
 * ends always stand over its neighbours' rails in plan; what keeps that
 * harmless is height, and the lanes undulate on their own phases. Found by
 * `check:coplanar` on seed 4: the walk-past ring's bar over lane 2 near station
 * 205 hung at exactly lane 3's rail height, 0.34 m from a sleeper — a cart on
 * lane 3 would have driven through it.
 *
 * Measured on the built bars, both rings, by `railRace/barReach.ts`'s
 * `duckBarIntrusions` — the function the planner refuses such a slot with. The
 * envelope is the drawn sleeper bed plus the cart asset's own box; the rider is
 * not in it (see `barReach.ts` for why).
 */
const duckBarsKeepToTheirOwnLane: Invariant = (facts) => {
  const bars = facts.duckBarReach;
  if (bars.length === 0) return ['no duck bar was found on either Rail Race ring to measure'];
  const complaints: string[] = [];
  for (const bar of bars) {
    for (const hit of bar.intrusions) {
      complaints.push(
        `the ${bar.ring} ring's duck bar ${bar.index} over lane ${bar.lane}, ${bar.builtAt.toFixed(2)} m ` +
          `from the arch, reaches ${hit.depth.toFixed(3)} m into lane ${hit.lane}'s track envelope at ` +
          `station ${hit.station.toFixed(1)} (${hit.across.toFixed(2)} m across its centre, ` +
          `${hit.aboveRail.toFixed(2)} m above its rail) — a cart on lane ${hit.lane} would drive through it`,
      );
    }
  }
  return complaints;
};

/**
 * **The race ring's duck bars are the layout the park's plan decided — every
 * bar, on its lane, where the plan put it.**
 *
 * Whether 40 bars have anywhere legal to stand is a question about the two
 * planned rings alone, so it is answered in the plan, by `parkPlan.ts`'s
 * `railRaceBars` builder, which refuses — naming the layout, and the cruiser or
 * railway when they pushed the arch — and lets the driver re-choose. It used to
 * be answered by `new RailRace` in the world phase, as a `DuckBarRefusal`
 * thrown out of the build: the commonest reason a whole park was thrown away
 * (seed 11, five restarts running). The ride reads the plan's decision and
 * cannot meet that refusal again **only while the bars it draws are the ones
 * the plan decided**; a ride that re-solved them from anything the plan did not
 * see could find them unplaceable after the plan said yes. This holds it there.
 *
 * Measured on the built bars (their own instance matrices, lane found in the
 * chart) against `planHazards` over the plan's own decision.
 */
const duckBarsAreTheLayoutThePlanDecided: Invariant = (facts) => {
  const { decidedInPlan, planned, built } = facts.duckBarPlan;
  if (!decidedInPlan) {
    return [
      "the park's plan never placed railRaceBars — the duck bars were not decided in the plan, so the " +
        'world phase can still meet a layout with nowhere for them to stand',
    ];
  }
  if (planned.length === 0) return ['the plan decided a duck-bar layout with no bars in it'];
  const complaints: string[] = [];
  if (built.length !== planned.length) {
    complaints.push(`the race ring draws ${built.length} duck bars where the plan decided ${planned.length}`);
  }
  const unmatched = [...built];
  for (const bar of planned) {
    let best = -1;
    for (let i = 0; i < unmatched.length; i += 1) {
      const candidate = unmatched[i] as { lane: number; at: number };
      if (candidate.lane !== bar.lane) continue;
      if (best < 0 || Math.abs(candidate.at - bar.at) < Math.abs((unmatched[best] as { at: number }).at - bar.at)) best = i;
    }
    const match = best >= 0 ? unmatched[best] : undefined;
    if (!match || Math.abs(match.at - bar.at) > BAR_MEASUREMENT_SLACK) {
      complaints.push(
        `the plan put a lane-${bar.lane} duck bar ${bar.at.toFixed(2)} m from the arch, and the race ring ` +
          (match ? `draws its nearest lane-${bar.lane} bar at ${match.at.toFixed(2)} m` : `draws no lane-${bar.lane} bar left to match it`),
      );
      continue;
    }
    unmatched.splice(best, 1);
  }
  return complaints;
};

const duckBarsSlowYouWhereTheyStand: Invariant = (facts) => {
  const complaints: string[] = [];
  const bars = facts.duckBars;

  if (bars.length === 0) {
    return ['the race ring has no duck bars in the built scene to measure'];
  }

  for (const bar of bars) {
    if (bar.bonkAt === null) {
      complaints.push(
        `the duck bar at ${bar.builtAt.toFixed(2)} m from the arch never bonks anybody — it is ` +
          `standing over the track as decoration`,
      );
      continue;
    }
    // One frame's travel, at the speed she is actually doing when she gets
    // there, plus the measurement's own resolution. Below one frame there is
    // nothing a 60 Hz game could have done sooner; `BAR_MEASUREMENT_SLACK` is
    // there because `builtAt` is *measured* off an instance matrix against a
    // sampled path and is not exact to the millimetre — seed 5 sat 0.02 m over
    // a bare frame, which is resolution, not lateness. Together they still
    // catch the defect this exists for by a factor of forty.
    const slack = Math.max(bar.frameTravel, 0.01) + BAR_MEASUREMENT_SLACK;
    const late = bar.bonkAt - bar.builtAt;
    if (Math.abs(late) > slack) {
      complaints.push(
        `the duck bar at ${bar.builtAt.toFixed(2)} m from the arch bonks at ` +
          `${bar.bonkAt.toFixed(2)} m — ${late > 0 ? 'after' : 'before'} the bar by ` +
          `${Math.abs(late).toFixed(2)} m, and she only covers ${slack.toFixed(2)} m in a frame. ` +
          `A bar is meant to be drawn at exactly the DuckBar.at it is scored at — see the ` +
          `duck-bar loop in railRace/track.ts, and MANDATORY_RADIAL_NUDGES below it`,
      );
    }
    if (bar.speedAfter >= bar.speedBefore) {
      complaints.push(
        `just past the duck bar at ${bar.builtAt.toFixed(2)} m from the arch, a rider who never ` +
          `ducks is still doing ${bar.speedAfter.toFixed(2)} m/s against ` +
          `${bar.speedBefore.toFixed(2)} going in — she has not been slowed by the time she is ` +
          `level with it, whatever happens to her afterwards`,
      );
    }
  }

  return complaints;
};

/**
 * **The Rail Race's ride prompt is on its station's platform, and a race sets
 * her back down there.** Jim, 17 Dec 2026: *"I don't think the sky cruiser
 * needs a separate tickets booth actually - just walking up the steps and onto
 * the platform should provide a 'ride it' option. Same for rail race if it has
 * one."* So there is no booth; the prompt is the zone `railRace:platform`.
 *
 * Measured off the built park:
 *
 * - **It stands on the deck**: straight down its own up from a metre over it,
 *   the first solid is the station's, within {@link PROMPT_ON_DECK} of the
 *   prompt's height.
 * - **It cannot be had from the lawn**: the ground under it is more than
 *   `ZONE_HEIGHT_TOLERANCE` below it, which is how far above or below a zone
 *   `Selection` lets her stand and still be offered it.
 * - **A race puts her back on it**: the game's own put-down rule, handed the
 *   platform exactly as `RailRace.arrive()` hands it, leaves her feet on the
 *   deck (within {@link PROMPT_ON_DECK} of its height) and within the prompt's
 *   own stand radius in plan, so the prompt is offered again where she lands.
 * - **A tap walks her up onto the platform**: the zone's stand is within its
 *   own reach and at the deck's height, so a walk that arrives there is where
 *   the press lands. Jim, 18 Dec 2026: *"they should run up to the top of the
 *   stairs and enter the race"*. `check:park` routes to it from the gate on
 *   that floor (`InteractZone.standY`), and the walk lattice climbs the
 *   stairs (`NavGrid`'s sub-cell stand test).
 *
 * (It replaces "the rail-race stall's doormat is standable and reachable":
 * the stall is gone. Walking to the foot of the stairs is the station
 * invariant's, and climbing them is measured by real physics in the PR.)
 */
const PROMPT_ON_DECK = 0.15;
const railRacePromptIsOnThePlatform: Invariant = (facts) => {
  const zones = facts.world.interactZones().filter((zone) => zone.id === 'railRace:platform');
  if (zones.length !== 1) return [`the built park has ${zones.length} 'railRace:platform' prompts — wanted exactly one`];
  const zone = zones[0]!;
  const complaints: string[] = [];
  const at = `(${zone.x.toFixed(1)}, ${zone.y.toFixed(2)}, ${zone.z.toFixed(1)})`;
  const physics = facts.world.physics;
  physics.flush();
  const R = physics.R;
  const up = new Vector3(zone.x, zone.y + GROUND_SPHERE_RADIUS, zone.z).normalize();
  /** The first solid `accept` takes straight down her own up from a metre over the prompt: how far below the prompt, and whose. */
  const downTo = (accept: (c: Collider) => boolean): { readonly below: number; readonly what: string } | null => {
    const from = new Vector3(zone.x, zone.y, zone.z).addScaledVector(up, 1);
    const hit = physics.world.castRay(
      new R.Ray(from, { x: -up.x, y: -up.y, z: -up.z }),
      60,
      true,
      R.QueryFilterFlags.EXCLUDE_SENSORS,
      undefined,
      undefined,
      undefined,
      accept,
    );
    return hit ? { below: hit.timeOfImpact - 1, what: physics.infoOf(hit.collider)?.what ?? '?' } : null;
  };
  const deck = downTo((c) => physics.infoOf(c)?.what !== facts.parkEdgeSolid);
  const deckWhat = deck?.what ?? 'nothing';
  if (deck === null || deck.what !== 'rail race station' || Math.abs(deck.below) > PROMPT_ON_DECK) {
    complaints.push(
      `the Rail Race prompt at ${at} does not stand on the station's deck: the first solid under it is ${deckWhat}` +
        (deck === null ? '' : `, ${deck.below.toFixed(2)} m below it`),
    );
  }
  const ground = downTo((c) => physics.infoOf(c)?.what === 'ground');
  if (ground === null || ground.below <= ZONE_HEIGHT_TOLERANCE) {
    complaints.push(
      `the Rail Race prompt at ${at} is ${ground === null ? 'over no ground' : `only ${ground.below.toFixed(2)} m over the lawn`} — ` +
        `within ${ZONE_HEIGHT_TOLERANCE} m she would be offered it without climbing`,
    );
  }
  const standOff = reachDistance(zone, zone.standX, zone.standZ);
  // flat-ok: two heights at one stand, the walk's floor and the prompt's deck, which must agree
  const standRise = standYOf(zone) - zone.y;
  if (standOff > standRadiusOf(zone) || Math.abs(standRise) > PROMPT_ON_DECK) {
    complaints.push(
      `a tap on the Rail Race prompt walks her to (${zone.standX.toFixed(1)}, ${standYOf(zone).toFixed(2)}, ${zone.standZ.toFixed(1)}), ` +
        `${standOff.toFixed(2)} m from the prompt (reach ${standRadiusOf(zone).toFixed(2)}) and ${standRise.toFixed(2)} m from its deck — not onto the platform, so the press never lands`,
    );
  }
  const { platform } = facts.world.railRace;
  const put = facts.putDownPlayer({ x: platform.x, y: platform.y, z: platform.z, facing: platform.facing });
  const off = Math.hypot(put.x - (zone.reachX ?? zone.standX), put.z - (zone.reachZ ?? zone.standZ));
  if (Math.abs(put.floor - zone.y) > PROMPT_ON_DECK || off > (zone.standRadius ?? Infinity)) {
    complaints.push(
      `after a race she is set down at (${put.x.toFixed(1)}, ${put.floor.toFixed(2)}, ${put.z.toFixed(1)}), ` +
        `${(put.floor - zone.y).toFixed(2)} m from the deck's height and ${off.toFixed(2)} m from the prompt — not back on the platform`,
    );
  }
  process.stderr.write(
    `[rail race prompt] seed ${facts.seed}: prompt at ${at} on ${deckWhat}, ${ground === null ? '?' : ground.below.toFixed(2)} m over the lawn; ` +
      `set down after a race ${off.toFixed(2)} m from it, feet ${(put.floor - zone.y).toFixed(2)} m from its height\n`,
  );
  return complaints;
};

/**
 * **The path arrives at the foot of the Rail Race station's stairs, the stairs
 * can be walked to, the bridge at their top reaches the wall, the platform
 * from there runs right up to the ride's track and holds her on it, and nothing
 * else stands in the station.** Jim, 16 Dec 2026: *"the rail race needs a
 * platform and stairs leading up to it (over the park wall)"*; 17 Dec, no
 * booth: the ride prompt is on the platform (`railRacePromptIsOnThePlatform`);
 * and 17 Dec again: *"the stairs need to lead to a platform that actually
 * joins onto the track with no gap, like the sky ride"*.
 *
 * Measured off the built, warped station (`railRace:station`):
 *
 * - **The bridge's reach** is the outermost foot of anything drawn in the
 *   tower and the bridge: each vertex taken down its own up to the lawn (a
 *   plumb ray at the ground's solid), because that is what the park's edge
 *   decides on — the leash stands on the edge line along the local up, so a
 *   point 9 m up leans a couple of metres further out in plan than its foot. A
 *   bridge whose end comes down over {@link PLATFORM_EDGE_GAP} short of the
 *   edge line does not reach the wall; one over {@link PLATFORM_EDGE_OVERHANG}
 *   past it has left the platform's work to the bridge.
 * - **The platform meets the track**: in the station's own frame, unwarped,
 *   where the drawing is authored, the drawn deck's far end against the
 *   walk-past ring's innermost rail where it crosses the station's middle line
 *   — the air between the deck's end and the side of a cart going by on that
 *   rail no more than {@link PLATFORM_TRACK_GAP} (and not negative: the deck
 *   would be in the cart's way), and the deck's top within
 *   {@link PLATFORM_TRACK_LEVEL} of the rail's.
 * - **The platform holds her**: her body (the game's controller) stood on the
 *   platform's middle and driven {@link PLATFORM_PUSHES} ways for two seconds,
 *   walking and jumping, never ends outside the park's edge unless she is still
 *   on the platform's deck: never over its railings, off its end onto the
 *   track, or down to the ground outside the wall.
 * - **Nothing else in it**: its own box (tower, and the deck over the wall),
 *   warped exactly as the drawing is, probed for any solid that is not the
 *   station, the ground or the park's edge. The station is built last of the
 *   ride, after every tree, lamp and pole found its ground, and its bridge
 *   reaches out of its plot.
 * - **The foot of the stairs** is the lawn just in front of the first tread
 *   (the one tread a single riser up): it must be walkable to from the gate.
 * - **The path arrives there**: the ride's node in the walk network
 *   (`exit-railRace`, the way in and out now there is no booth) stands on the
 *   line straight out from the first step — within {@link PLAYER_RADIUS} of it
 *   across — and in front of the foot by no more than
 *   {@link PATH_TO_STAIR_FOOT}. The plan places that node from the art
 *   module's measurements; this measures the warped mesh in the scene, so the
 *   two computations are held to each other.
 */
const PATH_TO_STAIR_FOOT = 2.5;
const PLATFORM_EDGE_GAP = 0.5;
const PLATFORM_EDGE_OVERHANG = 0.15;
const PLATFORM_TRACK_GAP = 0.35;
const PLATFORM_TRACK_LEVEL = 0.05;
const PLATFORM_PUSHES = 16;
/** The station's platform nodes: out over the wall by design, so not held to the edge line. */
const PLATFORM_NODE = /^rail-race-station-platform/;
const railRaceStationStairsMeetThePath: Invariant = (facts) => {
  const complaints: string[] = [];
  const station = facts.world.railRace.group.getObjectByName('railRace:station');
  if (!station) return ["the built park has no 'railRace:station' — the Rail Race has no stairs up to its platform"];
  station.updateMatrixWorld(true);
  // The tower's walking surfaces: every flight's treads and every landing.
  const steps: Mesh[] = [];
  station.traverse((object) => {
    if (object instanceof Mesh && /^rail-race-station-(flight|landing)-\d+$/.test(object.name)) steps.push(object);
  });
  if (steps.length === 0) return ["the Rail Race station has no flights or landings to measure"];
  const eachStepVertex = (visit: (local: Vector3) => void): void => {
    const local = new Vector3();
    for (const mesh of steps) {
      const position = mesh.geometry.getAttribute('position');
      for (let i = 0; i < position.count; i += 1) visit(unwarpFromSphere(local.fromBufferAttribute(position, i), local));
    }
  };
  const physics = facts.world.physics;
  physics.flush();
  const R = physics.R;
  const drawn: Mesh[] = [];
  station.traverse((object) => {
    if (object instanceof Mesh && !isOutlineMesh(object)) drawn.push(object);
  });

  // 1. The platform's reach: every vertex's foot, down its own up to the lawn.
  const world = new Vector3();
  const up = new Vector3();
  const isGround = (c: Collider): boolean => physics.infoOf(c)?.what === 'ground';
  const footOf = (p: Vector3): { x: number; z: number } | null => {
    up.set(p.x, p.y + GROUND_SPHERE_RADIUS, p.z).normalize();
    const from = p.clone().addScaledVector(up, 40);
    const hit = physics.world.castRay(
      new R.Ray(from, { x: -up.x, y: -up.y, z: -up.z }),
      200,
      true,
      R.QueryFilterFlags.EXCLUDE_SENSORS,
      undefined,
      undefined,
      undefined,
      isGround,
    );
    if (!hit) return null;
    return { x: from.x - up.x * hit.timeOfImpact, z: from.z - up.z * hit.timeOfImpact };
  };
  let outermost = Infinity;
  let outermostAt = '';
  let footless = 0;
  for (const mesh of drawn) {
    if (PLATFORM_NODE.test(mesh.name)) continue;
    const position = mesh.geometry.getAttribute('position');
    for (let i = 0; i < position.count; i += 1) {
      world.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      const foot = footOf(world);
      if (!foot) {
        footless += 1;
        continue;
      }
      const inside = facts.boundary.distanceToEdge(foot.x, foot.z);
      if (inside < outermost) {
        outermost = inside;
        outermostAt = `foot (${foot.x.toFixed(2)}, ${foot.z.toFixed(2)}) of ${mesh.name}`;
      }
    }
  }
  if (footless > 0) complaints.push(`${footless} vertices of the Rail Race station have no lawn under them to measure their foot on`);
  if (outermost > PLATFORM_EDGE_GAP) {
    complaints.push(`the Rail Race bridge comes down ${outermost.toFixed(2)} m short of the park's edge at the ${outermostAt} — it does not reach the wall`);
  }
  if (outermost < -PLATFORM_EDGE_OVERHANG) {
    complaints.push(`the Rail Race tower or bridge reaches ${(-outermost).toFixed(2)} m past the park's edge at the ${outermostAt}`);
  }

  // 1b. The platform meets the track, in the station's own unwarped frame.
  const platformDeck = station.getObjectByName('rail-race-station-platform');
  if (!(platformDeck instanceof Mesh)) return [...complaints, "the Rail Race station has no 'rail-race-station-platform' to measure against the track"];
  const authored = (p: Vector3): Vector3 => unwarpFromSphere(station.worldToLocal(p.clone()), new Vector3());
  const deckBox = new Box3();
  {
    const position = platformDeck.geometry.getAttribute('position');
    for (let i = 0; i < position.count; i += 1) deckBox.expandByPoint(authored(world.fromBufferAttribute(position, i).applyMatrix4(platformDeck.matrixWorld)));
  }
  const ring = facts.world.railRace.walkPastRoute;
  // flat-ok: `deckBox` is in the station's authored frame (`authored` unwarps), where the deck is level; `warpToSphere` puts it back on the park
  const farEnd = warpToSphere({ x: 0, y: deckBox.max.y, z: deckBox.min.z }, new Vector3()).applyMatrix4(station.matrixWorld);
  // Along the ring to where its innermost lane crosses the station's middle line (x = 0 in its frame).
  let laneAt = ring.stationOf(farEnd);
  const laneX = (at: number): number => authored(ring.pointAt(0, at, new Vector3())).x;
  {
    let lo = laneAt - 4;
    let hi = laneAt + 4;
    if (Math.sign(laneX(lo)) === Math.sign(laneX(hi))) {
      complaints.push(`the Rail Race's innermost track does not cross the station's middle line within 4 m of arc of the platform's end`);
    } else {
      for (let step = 0; step < 40; step += 1) {
        const mid = (lo + hi) / 2;
        if (Math.sign(laneX(mid)) === Math.sign(laneX(lo))) lo = mid;
        else hi = mid;
      }
      laneAt = (lo + hi) / 2;
    }
  }
  const lane = authored(ring.pointAt(0, laneAt, new Vector3()));
  const cartSide = lane.z + (CART_WIDTH_AT_PARK_SCALE * ring.scale) / 2;
  const trackGap = deckBox.min.z - cartSide;
  // flat-ok: both unwarped into the station's authored frame (`authored`), where up is +y over its whole 17 m
  const railOverDeck = lane.y - deckBox.max.y;
  if (trackGap < 0 || trackGap > PLATFORM_TRACK_GAP) {
    complaints.push(
      `the Rail Race platform's end is ${trackGap.toFixed(2)} m from the side of a cart on the innermost track ` +
        `(wanted 0 to ${PLATFORM_TRACK_GAP} m: right against the track, and out of the carts' way)`,
    );
  }
  if (Math.abs(railOverDeck) > PLATFORM_TRACK_LEVEL) {
    complaints.push(`the Rail Race's innermost rail stands ${railOverDeck.toFixed(2)} m over the platform's deck where they meet — not level with it`);
  }

  // 1c. The platform holds her: driven every way from its middle, walking and jumping.
  // flat-ok: the station's authored frame (`authored` unwarps), where the deck is level
  const deckTop = deckBox.max.y;
  const escapes: string[] = [];
  let pushed = 0;
  withWalker(facts, 'invariants: her body on the Rail Race platform', ({ body }) => {
    const middle = warpToSphere({ x: 0, y: deckTop + 0.05, z: (deckBox.min.z + deckBox.max.z) / 2 }, new Vector3()).applyMatrix4(station.matrixWorld);
    const outward = authored(middle.clone());
    const turnBack = new Vector3();
    for (const jumping of [false, true]) {
      for (let k = 0; k < PLATFORM_PUSHES; k += 1) {
        const floor = body.floorBelow(middle.x, middle.y + 1, middle.z, 3);
        if (!floor) continue;
        body.place(floor.x, floor.y, floor.z);
        pushed += 1;
        // A direction in the station's own frame, turned into the world's.
        const a = (k / PLATFORM_PUSHES) * Math.PI * 2;
        const aim = warpToSphere({ x: outward.x + Math.sin(a), y: outward.y, z: outward.z + Math.cos(a) }, turnBack)
          .applyMatrix4(station.matrixWorld)
          .sub(middle);
        aim.normalize();
        for (let frame = 0; frame < 120; frame += 1) {
          body.velocity.set(aim.x * PLAYER_MAX_SPEED, 0, aim.z * PLAYER_MAX_SPEED);
          if (jumping && body.grounded) body.vUp = JUMP_SPEED;
          body.move(1 / 60);
        }
        const feet = body.feet;
        const at = authored(new Vector3(feet.x, feet.y, feet.z));
        const onDeck = Math.abs(at.x) <= STATION_PLATFORM_WIDTH / 2 + 0.05 && at.z >= deckBox.min.z - 0.05 && at.y >= deckTop - 0.3;
        const foot = footOf(new Vector3(feet.x, feet.y, feet.z));
        const inside = foot ? facts.boundary.distanceToEdge(foot.x, foot.z) >= -PLAYER_RADIUS : false;
        if (!onDeck && !inside) {
          escapes.push(`${jumping ? 'jumping' : 'walking'} ${((a * 180) / Math.PI).toFixed(0)}°: (${at.x.toFixed(2)}, ${at.y.toFixed(2)}, ${at.z.toFixed(2)}) in its frame`);
        }
      }
    }
  });
  if (pushed === 0) complaints.push(`her body found no floor on the Rail Race platform's middle to be pushed from`);
  if (escapes.length > 0) {
    complaints.push(`her body left the park off the Rail Race platform ${escapes.length} of ${pushed} ways: ${escapes.slice(0, 4).join('; ')}`);
  }

  // 2. Nothing else stands in it.
  {
    const ball = new R.Ball(0.2);
    const still = { x: 0, y: 0, z: 0, w: 1 };
    const flags = R.QueryFilterFlags.EXCLUDE_DYNAMIC | R.QueryFilterFlags.EXCLUDE_KINEMATIC | R.QueryFilterFlags.EXCLUDE_SENSORS;
    const ours = new Set(['rail race station', 'ground', facts.parkEdgeSolid]);
    // Its own street lamps stand on it (`platformLampsAreInNobodysWay` has those).
    const itsLamps = facts.world.railRace.lampFeet;
    const foreign = (c: Collider): boolean => {
      const what = physics.infoOf(c)?.what ?? '';
      if (what !== 'lamp post') return !ours.has(what);
      // Its hull's corners are where it is drawn.
      const [x = 0, , z = 0] = c.vertices();
      return !itsLamps.some((foot) => Math.hypot(foot.x - x - c.translation().x, foot.z - z - c.translation().z) < 1.5);
    };
    // The drawing's own frame, unwarped: its boxes are boxes there.
    const local = new Vector3();
    let back = Infinity;
    eachStepVertex((stepAt) => {
      if (stepAt.y < 0) back = Math.min(back, stepAt.z);
    });
    const tower = { min: new Vector3(Infinity, 0.4, Infinity), max: new Vector3(-Infinity, -Infinity, -Infinity) };
    const deck = { min: new Vector3(Infinity, Infinity, Infinity), max: new Vector3(-Infinity, -Infinity, -Infinity) };
    for (const mesh of drawn) {
      const position = mesh.geometry.getAttribute('position');
      for (let i = 0; i < position.count; i += 1) {
        unwarpFromSphere(local.fromBufferAttribute(position, i), local);
        if (local.z >= back) {
          // flat-ok: the drawing's own unwarped frame, where its boxes are boxes
          tower.min.set(Math.min(tower.min.x, local.x), tower.min.y, Math.min(tower.min.z, local.z));
          tower.max.max(local);
        } else if (local.y > 1.5) { // flat-ok: height in the drawing's own unwarped frame, where the lawn is y = 0
          deck.min.min(local);
          deck.max.max(local);
        }
      }
    }
    deck.min.y = deck.max.y - 1.8; // flat-ok: the drawing's own unwarped frame, the deck's top less a child's height
    const intruders = new Map<string, string>();
    const at = new Vector3();
    for (const box of [tower, deck]) {
      const min = box.min.clone().addScalar(0.25);
      const max = box.max.clone().addScalar(-0.25);
      for (let localX = min.x; localX <= max.x; localX += 0.5) {
        for (let localY = min.y; localY <= max.y; localY += 0.5) {
          for (let localZ = min.z; localZ <= max.z; localZ += 0.5) {
            warpToSphere({ x: localX, y: localY, z: localZ }, at).applyMatrix4(station.matrixWorld);
            const hit = physics.world.intersectionWithShape(at, still, ball, flags, undefined, undefined, undefined, foreign);
            if (!hit) continue;
            const what = physics.infoOf(hit)?.what ?? '?';
            if (!intruders.has(what)) intruders.set(what, `(${at.x.toFixed(1)}, ${at.y.toFixed(1)}, ${at.z.toFixed(1)})`);
          }
        }
      }
    }
    for (const [what, where] of intruders) complaints.push(`a ${what} stands inside the Rail Race station at ${where}`);
  }

  // 3. The foot of the stairs: the lawn in front of the first tread.
  let front = -Infinity;
  let sumX = 0;
  let count = 0;
  eachStepVertex((local) => {
    front = Math.max(front, local.z);
    if (Math.abs(local.y - RAIL_RACE_STATION_RISER) < 0.01) {
      sumX += local.x;
      count += 1;
    }
  });
  if (count === 0) return [...complaints, `the Rail Race stairs have no first tread ${RAIL_RACE_STATION_RISER} m up to measure the foot from`];
  const foot = warpToSphere({ x: sumX / count, y: 0, z: front + 0.8 }, new Vector3()).applyMatrix4(station.matrixWorld);
  const footAt = `(${foot.x.toFixed(1)}, ${foot.z.toFixed(1)})`;
  if (!facts.reachableFromEntrance(foot.x, foot.z)) {
    complaints.push(`the foot of the Rail Race stairs at ${footAt} cannot be walked to from the park entrance`);
  }
  // 4. The path arrives there: the ride's node, on the line out from the first step.
  const exit = facts.exits.find((node) => node.id === 'exit-railRace');
  if (!exit) return [...complaints, "the built path graph has no 'exit-railRace' node — no path arrives at the Rail Race's stairs"];
  const ahead = warpToSphere({ x: sumX / count, y: 0, z: front + 1.8 }, new Vector3()).applyMatrix4(station.matrixWorld);
  const outLength = Math.hypot(ahead.x - foot.x, ahead.z - foot.z);
  const outX = (ahead.x - foot.x) / outLength;
  const outZ = (ahead.z - foot.z) / outLength;
  const across = (exit.x - foot.x) * outZ - (exit.z - foot.z) * outX;
  const along = (exit.x - foot.x) * outX + (exit.z - foot.z) * outZ;
  const exitAt = `(${exit.x.toFixed(1)}, ${exit.z.toFixed(1)})`;
  if (Math.abs(across) > PLAYER_RADIUS) {
    complaints.push(`the path arrives at the Rail Race station at ${exitAt}, ${Math.abs(across).toFixed(2)} m to one side of the line out from the first step at ${footAt}`);
  }
  if (along < 0 || along > PATH_TO_STAIR_FOOT) {
    complaints.push(`the path arrives at the Rail Race station at ${exitAt}, ${along.toFixed(2)} m along the line out from the foot of the stairs at ${footAt} — wanted 0 to ${PATH_TO_STAIR_FOOT} m in front of it`);
  }
  process.stderr.write(
    `[rail race station] seed ${facts.seed}: foot of stairs ${footAt}, the path arrives ${along.toFixed(2)} m in front of it and ${across.toFixed(2)} m across; ` +
      `bridge's outermost foot ${outermost.toFixed(2)} m inside the edge; platform's end ${trackGap.toFixed(2)} m from a cart on the innermost track, ` +
      `its rail ${railOverDeck.toFixed(2)} m over the deck; her body held on it ${pushed - escapes.length} of ${pushed} ways\n`,
  );
  return complaints;
};

/**
 * **Every keyring on the keychain rack has a usable stand point — issues
 * #119/#225, extended for the rack-as-picker rework.**
 *
 * Once `railRaceStallDoormatIsUsable`'s twin (that stall is gone), added for the reason that one's own
 * doc comment gives: standability is already covered for every entrance by
 * the generic {@link entrancesAreUsable}, but reachability from the park
 * entrance is not covered anywhere else in this file for any stall, and
 * reachability is exactly the property a brand-new manifest entry can break —
 * `stall.keychain` is placed by the same solver as every other plot
 * (`STALL_PLACEMENTS.keychain`, an ordinary `placedStall(...)`), and the path
 * network grows a spur to it the same way it does for every other stall
 * (`world/paths.ts`, seeded from `STALL_STANDS`), but nothing else here would
 * notice if that spur came out disconnected from the rest of the paving.
 *
 * **One stand point became six** when the rack itself replaced the 2D picker
 * (`world/KeychainShop.ts`'s own header): every keyring is now its own
 * `InteractZone` (`stall:keychain:${kind}`), each with its own `standX`/
 * `standZ` offset sideways from the others so proximity favours whichever
 * keyring she's actually stood in front of. Checking only one of the six (the
 * old single `stall:keychain` id) would miss exactly the class of bug the
 * stand-point fix this invariant caught during that rework was: a keyring
 * whose stand point sits inside the cart's own collision walls is
 * "reachable" nowhere a child can stand, and four of the six were, the first
 * time round.
 *
 * `stand.x`/`stand.z` (the interact zone's `standX`/`standZ`, not the
 * keyring's own `x`/`z` on the counter) is what a child is actually walked to
 * on pressing the chip, and so is the coordinate worth measuring — this
 * reads it back from the **built world's own interact zones**
 * (`facts.keychainKeyringEntrances`, `parkFacts.ts`'s own field for exactly
 * this — see its doc comment) rather than from `STALL_STANDS_BY_ID`
 * directly — the same "measure what the game actually sends her to, not the
 * table it was computed from" reasoning `parkFacts.ts`'s own `entrances`
 * comment gives, and the same defect class (the ferris kiosk stand point
 * existing in a table that nothing built ever reached) this whole mechanism
 * exists to catch.
 *
 * **Not `facts.entrances` any more (23 August 2026).** The rack is now
 * *entered* rather than walked up to keyring by keyring (`world/KeychainShop.ts`'s
 * own header): `interactZones()` offers the six keyrings only while its zoomed
 * view is open, and the one `stall:keychain` entry zone otherwise — never
 * both, because they sit on the same small cart and would fail
 * `check:tap-spacing`'s spacing rule if they did. `facts.entrances` is built
 * from the shop's ordinary, closed, default state, so it only ever holds the
 * one entry zone now; `parkFacts.ts` opens the view for one extra read to
 * populate `keychainKeyringEntrances`, which is what this invariant needs.
 */
const keychainStallStandIsUsable: Invariant = (facts) => {
  const complaints: string[] = [];
  const keyrings = facts.keychainKeyringEntrances;
  if (keyrings.length === 0) {
    complaints.push("the built park has no 'stall:keychain:*' keyring stand points");
    return complaints;
  }
  for (const stand of keyrings) {
    const at = `(${stand.x.toFixed(1)}, ${stand.z.toFixed(1)})`;
    if (!standableNear(facts, stand.x, stand.z)) {
      complaints.push(`${stand.id}'s stand point at ${at} has no standable ground nearby`);
    }
    if (!facts.reachableFromEntrance(stand.x, stand.z)) {
      complaints.push(`${stand.id}'s stand point at ${at} cannot be walked to from the park entrance`);
    }
  }
  return complaints;
};

/**
 * Half a Sky Cruiser car, in metres.
 *
 * The car body is `toonBox(1.5, 0.7, 2.2, …)` in `Coaster.ts` — so 0.75 m of it
 * sticks out either side of the centre line, and 0.75 m is therefore the gap at
 * which the ride stops missing something and starts hitting it.
 *
 * Deliberately the *car*, not the rails (0.625 m) and emphatically not the 3 m
 * corridor the generator aims for. Asserting the generator's own target would
 * only prove it can do arithmetic, and would turn every future tuning change
 * into a test failure. This is the number at which a child in a seat would feel
 * the castle go past.
 */
const CAR_HALF_WIDTH = 0.75;

/**
 * **The Sky Cruiser flies clear of the entire park.** (Issue #198.)
 *
 * ### What this replaces, and why the thing it replaces was wrong
 *
 * There used to be a `TOO_TALL_TO_FLY_OVER` list here — two plot ids, latterly
 * one — with a comment explaining that the 6.2 m cruise floor "clears the trees,
 * the garlands and the train", and that the big wheel was therefore *"the only
 * horizontal obstacle the loop actually has"*.
 *
 * **That claim was false when it was last written down, and the park had been
 * contradicting it for as long as the station ramp existed.** The ride flew
 * through a tree canopy and a bush beside its own station on every one of the
 * five seeds below, and through a wooden hiding wall on seed 5. It was invisible
 * because all three checks that asked "does the coaster hit anything?" — this
 * one, the boot assert and the route solver — asked it of that same typed-out
 * list rather than of the park.
 *
 * Two measurements say why it could not have been kept true by hand. A canopy
 * reaches **6.68 m** above its own ground while the car's underside at cruise is
 * 6.04 m, so the cruise floor does *not* clear the trees; and **83 m of the
 * 185 m loop** has the car below 6 m, because the profile dips at the station
 * and again to thread the castle. A sentence cannot track that, and nothing
 * warns you when it stops being true.
 *
 * ### What it does instead
 *
 * Sweeps the car's own envelope — 0.75 m either side, 1.55 m up to the
 * first-person eye, 0.16 m down to the ties — along the whole loop as eight rays
 * (four corners **plus four edge midpoints**, because corners alone leave a
 * 1.5 m gap across the beam that a lamp post passes clean through) and reports
 * whatever real triangles they hit. No list, no plot circles, no height
 * threshold: a thing added to the park is covered from the day it appears.
 *
 * The requirement is simply **"does not intersect"**. There is deliberately no
 * generous clearance band, and the threshold is emphatically not the generator's
 * `CORRIDOR_RADIUS` of 3 m — asserting a solver's own target proves only that it
 * can do arithmetic and turns every future retune red.
 *
 * A near miss is therefore a pass, and one in particular is meant to stay that
 * way: the RiPika statue at 2.01 m of clear air. It is *reported* as the
 * tightest approach by `check:cruiser-clearance` and fails nothing, and whether
 * a rider passing level with a giant RiPika's chest is a good idea belongs to
 * the family, not to a collision check.
 *
 * Rays decide and boxes only report, and that split is load-bearing: no bounding
 * volume can fly through the castle window, because the wall band has a hole in
 * it and its box does not.
 *
 * Same `cruiserStrikes` the `check:cruiser-clearance` build gate runs, so there
 * is one definition of "does the ride hit anything".
 *
 * Proven red rather than assumed: against the pre-fix scatter it names both
 * original strikes, the canopy at 167 m and the bush at 182 m along the loop.
 */
const skyCruiserFliesClearOfThePark: Invariant = (facts) => facts.cruiserStrikes;

/**
 * **The Sky Cruiser still goes round the big wheel.**
 *
 * Kept alongside the sweep above rather than folded into it, because it is a
 * different kind of claim. The sweep asks whether the built ride *touches*
 * anything; this asks whether the loop respects the one plot it is required to
 * route around, measured against the built curve and the built plot.
 *
 * The distinction matters at the margin the sweep cannot see: a loop threading
 * between the wheel's legs would strike nothing and still be wrong.
 */
const skyCruiserGoesRoundTheBigWheel: Invariant = (facts) => {
  const route = facts.world.coaster.route;
  const complaints: string[] = [];
  const point = new Vector3();

  const plot = facts.plots.find((candidate) => candidate.id === 'ferrisWheel');
  if (!plot) return ['the park has no ferrisWheel plot to measure the coaster against'];

  let worst = Infinity;
  let worstAt: readonly [number, number] = [0, 0];
  // Every metre: the loop is a few hundred metres long and a clip can be
  // brief, so a coarse sweep can step straight over the one bad bend.
  for (let distance = 0; distance < route.length; distance += 1) {
    route.pointAt(distance, point);
    const gap = Math.hypot(point.x - plot.x, point.z - plot.z) - plot.boundingRadius;
    if (gap < worst) {
      worst = gap;
      worstAt = [point.x, point.z];
    }
  }
  if (worst < CAR_HALF_WIDTH) {
    complaints.push(
      `the Sky Cruiser passes ${worst.toFixed(2)} m from the big wheel at ${fmt(worstAt)} — ` +
        `a car is ${CAR_HALF_WIDTH * 2} m wide, so it clips it`,
    );
  }

  return complaints;
};

/**
 * **The Sky Cruiser boards from its raised station, on the plot the layout
 * kept for it** — Jim, 16 Dec 2026: *"the sky cruiser should look like an
 * actual roller coaster start/end ... a raised platform with a staircase that
 * goes back-and-forth to get up to it"*; and 17 Dec, with no booth: *"just
 * walking up the steps and onto the platform should provide a 'ride it'
 * option."* — then, with four cars: *"npcs or the player get the next car"*,
 * stepping onto the deck being the whole of asking.
 *
 * Measured on what was built: the station the ride stood up (`Coaster.stationPose`),
 * the plot the solved layout holds (`facts.plots`), the built track's height
 * over the ground along the whole deck, and — through the physics world — the
 * first tread she steps onto against the ground she steps up from, her walk to
 * it from the end of the path, and the deck under the cars' door. The step's
 * limit is the game's own (`BUILDING_STEP_UP`), and "level" is half a riser:
 * any more and the cart's floor and the deck she steps off are a step apart.
 */
const skyCruiserBoardsFromItsStation: Invariant = (facts) => {
  const coaster = facts.world.coaster;
  const pose = coaster.stationPose;
  if (!pose) return ['the Sky Cruiser has no station: the cart stops at a ride with nowhere to board it from'];
  const complaints: string[] = [];
  const plot = facts.plots.find((candidate) => candidate.id === CRUISER_STATION_PLOT_ID);
  const middle = stationToWorld(pose, STATION_PLOT_CENTRE.x, STATION_PLOT_CENTRE.z, { x: 0, z: 0 });
  if (!plot) {
    complaints.push(`the park has no ${CRUISER_STATION_PLOT_ID} plot, so nothing kept the station's ground`);
  } else {
    // A station off its plot stands on ground nothing kept for it: everything
    // it stands on (its extent round its middle) must be inside the plot's
    // bounding circle — its slack, and the push out for a bend
    // (`stationPoseAt`), are the only licensed differences.
    const off = Math.hypot(middle.x - plot.x, middle.z - plot.z);
    if (off > plot.boundingRadius - STATION_EXTENT_RADIUS) {
      complaints.push(`the station stands ${off.toFixed(2)} m off its plot's middle at ${fmt([plot.x, plot.z])}`);
    }
  }
  const route = coaster.route;
  let worstLevel = 0;
  for (let along = -STATION_PLATFORM_HALF_LENGTH; along <= STATION_PLATFORM_HALF_LENGTH + 1e-9; along += 0.25) {
    worstLevel = Math.max(worstLevel, Math.abs(route.clearanceAt(route.wrap(pose.at + along)) - CRUISER_STATION_HEIGHT));
  }
  if (worstLevel > STATION_RISER / 2) {
    complaints.push(`the track beside the station's deck is ${worstLevel.toFixed(2)} m off the deck's ${CRUISER_STATION_HEIGHT} m somewhere along it (more than half a riser)`);
  }
  // Her first step, off the ground just in front of the first tread onto the
  // first tread she can stand on, both as the physics world has them — found
  // where the station **draws** them (`firstStepOnto`, the one owner of the
  // question the station's planner asks of the ramp before it is built).
  const base = route.pointAt(pose.at, new Vector3()).y - CRUISER_STATION_HEIGHT;
  const frame = new StationFrame(pose.x, base, pose.z);
  const flat = { x: 0, z: 0 };
  const drawnAt = (x: number, y: number, z: number): Vector3 => {
    stationToWorld(pose, x, z, flat);
    return frame.drawn({ x: flat.x, y, z: flat.z }, new Vector3());
  };
  const builtSurfaceBelow = (x: number, y: number, z: number, reach: number): number | null =>
    facts.world.physics.groundBelow(x, y, z, reach)?.y ?? null;
  // Both staircases: up the entry's, and down the exit's — whose last step is
  // the same step, the other way.
  const firstSteps: string[] = [];
  for (const side of STATION_SIDES) {
    const { toe, tread, step } = firstStepOnto(pose, frame, base, side, terrainHeight, builtSurfaceBelow);
    if (tread === null || step === null) {
      complaints.push(`nothing to stand on at the ${side} stairs' first treads, from ${fmt([toe.x, toe.z])}`);
      firstSteps.push(`${side} none`);
    } else {
      firstSteps.push(`${side} ${step.toFixed(2)} m`);
      if (step > BUILDING_STEP_UP) {
        complaints.push(`her first step onto the station's ${side} stairs at ${fmt([tread.x, tread.z])} is ${step.toFixed(2)} m, over her ${BUILDING_STEP_UP} m step`);
      }
    }
  }
  // Her walks between the end of the path (the ride's `exit` node) and the
  // foot of each staircase, on the ground, through the park as built: no solid
  // on them, a child wide. The walks the station's planner chose
  // (`stationWalks.ts`, kept with the pose); the solids are the finished
  // park's, scenery planted after the ride included — what a station's planner
  // cannot see and the walks' walkable claims (`Coaster.walkClaims`) and paving
  // exist to keep off. Measured up to each foot: from there onto the riser is
  // the stairs' own.
  if (!pose.walks) complaints.push("the Sky Cruiser's station was decided before it had two staircases: no walk to them is decided or paved");
  const walks = pose.walks ? [pose.walks.entry.slice(0, -1), pose.walks.exit.slice(1)] : [];
  let walkSamples = 0;
  const walkBlocked: string[] = [];
  for (const walk of walks) for (let i = 1; i < walk.length; i += 1) {
    const [ax, az] = walk[i - 1]!;
    const [bx, bz] = walk[i]!;
    const a = { x: ax, z: az };
    const b = { x: bx, z: bz };
    const samples = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.1));
    const foot = walk === walks[0] ? walk[walk.length - 1]! : walk[0]!;
    for (let k = 0; k <= samples; k += 1) {
      const x = a.x + ((b.x - a.x) * k) / samples;
      const z = a.z + ((b.z - a.z) * k) / samples;
      // Within her radius of the foot she is stepping onto (or off) the stairs: the station's own.
      if (Math.hypot(foot[0] - x, foot[1] - z) < PLAYER_RADIUS) continue;
      walkSamples += 1;
      const blockers = facts.world.physics.groundBlockers(x, z, PLAYER_RADIUS, KID_HEIGHT);
      if ((!blockers || blockers.length > 0) && walkBlocked.length < 3) {
        const names = blockers ? blockers.map((c) => facts.world.physics.infoOf(c)?.what ?? 'an unnamed solid') : ['no ground'];
        walkBlocked.push(`${fmt([x, z])} (${names.join(', ')})`);
      }
    }
  }
  if (walkBlocked.length > 0) {
    complaints.push(`a walk between the end of the Sky Cruiser's path and its stairs is blocked at ${walkBlocked.join('; ')}`);
  }
  // Paved right up to each staircase's first riser (Jim, 17 Dec 2026: "the sky
  // ride also needs a path right up to its entrance and exit"): the drawn
  // ribbon of its approach ends at the riser as the station draws it, square to
  // it and as wide as the flight, so no lawn shows between path and step.
  const pavedTo: string[] = [];
  for (const side of STATION_SIDES) {
    const name = `approach-${coaster.name}-${side}`;
    const edge = facts.pathEdges.find((candidate) => candidate.name === name);
    const riser = drawnAt(STATION_WAY_UP[1]!.x * SIDE_SIGN[side], base, FLIGHTS_Z0);
    if (!edge) {
      complaints.push(`no paved approach '${name}' to the station's ${side} stairs`);
      pavedTo.push(`${side} none`);
      continue;
    }
    const end = side === 'entry' ? edge.points[edge.points.length - 1] : edge.points[0];
    const gap = end ? Math.hypot(end[0] - riser.x, end[1] - riser.z) : Infinity;
    pavedTo.push(`${side} ${gap.toFixed(2)} m off the riser, ${(2 * edge.halfWidth).toFixed(1)} m wide`);
    if (gap > 0.1) complaints.push(`the ${side} stairs' paving ends ${gap.toFixed(2)} m from their first riser at ${fmt([riser.x, riser.z])}`);
    if (2 * edge.halfWidth < STATION_FLIGHT_WIDTH - 1e-6) {
      complaints.push(`the ${side} stairs' paving is ${(2 * edge.halfWidth).toFixed(2)} m wide, narrower than their ${STATION_FLIGHT_WIDTH} m flight`);
    }
  }
  // The cars' door (`Coaster.doorSpot`), with the deck under it as the physics
  // world has it — where she is put down off every ride, and where the
  // `/sky-cruiser` link stands her to wait for the next car.
  const door = coaster.doorSpot();
  let deckUnderDoor: number | null = null;
  if (!door) {
    complaints.push('the Sky Cruiser has a station but no door on its deck');
  } else {
    const deck = facts.world.physics.groundBelow(door.x, door.y + 0.5, door.z, 1)?.y ?? null;
    deckUnderDoor = deck === null ? null : deck - door.y;
    if (deckUnderDoor === null || Math.abs(deckUnderDoor) > 0.05) {
      complaints.push(
        `the Sky Cruiser's door at ${fmt([door.x, door.z])} is not on its deck: ` +
          `${deckUnderDoor === null ? 'nothing under it' : `the floor under it is ${deckUnderDoor.toFixed(2)} m from the deck's top`}`,
      );
    }
  }
  process.stderr.write(
    `  skyCruiserBoardsFromItsStation: seed ${facts.seed}, station ${fmt([middle.x, middle.z])}, ` +
      `deck level within ${worstLevel.toFixed(3)} m, first steps ${firstSteps.join(', ')}, ` +
      `walks ${walks.map((walk) => `${walk.length - 1} leg(s)`).join(' + ') || 'none'}, ${walkSamples} samples, ${walkBlocked.length === 0 ? 'clear' : 'BLOCKED'}, ` +
      `paved ${pavedTo.join('; ')}, ` +
      `door ${deckUnderDoor === null ? 'not on the deck' : `${deckUnderDoor.toFixed(3)} m off the deck`}\n`,
  );
  return complaints;
};

/**
 * **Each ride's lift stands clear of everything, with room at its door** (Jim,
 * 25 Dec 2026: *"the sky ride and rail race both need a lift up"*). The
 * Skyride has one to each platform, the Rail Race one and each big ride one. As built: no other
 * solid is inside a shaft, a child fits at the bottom door's stand spot, and
 * no part of a shaft is nearer the Skyride's cars than the deck beside it.
 */
const rideLiftsStandClear: Invariant = (facts) => {
  const { physics, rideLifts, coaster } = facts.world;
  const complaints: string[] = [];
  const gaps: string[] = [];
  const wanted = 3 + facts.world.thrillRides.length;
  if (rideLifts.all.length !== wanted) complaints.push(`the park has ${rideLifts.all.length} ride lifts, not ${wanted}: one to each of the Skyride's platforms, one to the Rail Race's and one to each big ride's`);
  for (const lift of rideLifts.all) {
    const what = lift.site.what;
    const inside = new Set<string>();
    let shafts = 0;
    physics.world.forEachCollider((shaft: Collider) => {
      if (physics.infoOf(shaft)?.what !== what) return;
      shafts += 1;
      physics.world.intersectionsWithShape(shaft.translation(), shaft.rotation(), shaft.shape, (other: Collider) => {
        const name = physics.infoOf(other)?.what ?? 'an unnamed solid';
        if (name !== what && name !== 'ground' && !other.isSensor()) inside.add(name);
        return true;
      });
    });
    if (shafts === 0) complaints.push(`${what} has no solid shaft`);
    if (inside.size > 0) complaints.push(`${what} stands in ${[...inside].join(', ')}`);
    const stand = lift.standAt(0);
    const blockers = physics.groundBlockers(stand.x, stand.z, PLAYER_RADIUS, KID_HEIGHT);
    if (!blockers || blockers.length > 0) {
      complaints.push(`no room at ${what}'s bottom door at ${fmt([stand.x, stand.z])}: ${blockers ? blockers.map((c) => physics.infoOf(c)?.what ?? 'an unnamed solid').join(', ') : 'no ground'}`);
    }
    const points: Vector3[] = [];
    for (let y = 0; y <= lift.top + 1e-6; y += 0.25) {
      for (const x of [-1, -0.5, 0, 0.5, 1]) for (const z of [-1, -0.5, 0, 0.5, 1]) {
        points.push(lift.root.localToWorld(new Vector3(x * RIDE_LIFT_HALF_WIDTH, y, z * RIDE_LIFT_HALF_DEPTH)));
      }
    }
    const gap = cruiserClearanceForPoints(coaster.route, points, 0);
    gaps.push(`${what} ${gap.toFixed(2)} m`);
    if (gap < STATION_CART_GAP) complaints.push(`${what} is ${gap.toFixed(2)} m from the Skyride's cars going by, nearer than the deck's ${STATION_CART_GAP} m`);
  }
  process.stderr.write(`  rideLiftsStandClear: seed ${facts.seed}, the cars pass ${gaps.join(', ')}\n`);
  return complaints;
};

/**
 * **The Skyride is a gentle ride** (Jim, 30 Dec 2026): no slope, bend, push or
 * jerk over what it promises (`coaster/comfort.ts`), read off the track as
 * drawn at the cars' own speed; level through the castle; and it does float.
 */
const skyrideIsGentle: Invariant = (facts) => {
  const { route } = facts.world.coaster;
  const felt = rideComfort(route);
  const named = (['slope', 'bend', 'push', 'jerk'] as const).map((what) => `${what} ${felt[what].worst.toFixed(3)} of ${CRUISER_COMFORT[what]} at ${felt[what].at.toFixed(0)} m`);
  process.stderr.write(`  skyrideIsGentle: seed ${facts.seed}, ${route.length.toFixed(0)} m round, ${named.join(', ')}, floats ${felt.castle?.float.toFixed(1) ?? 'nowhere to say how many'} m over the castle\n`);
  return roughPlaces(route);
};

/**
 * **Each big ride (#1073) has its air to itself.** Its shape is the same in
 * every park and `check:fast-coaster` proves that; this is where the park put
 * it. All the way round, a full car meets nobody else's solid, no drawn tree
 * and not the Skyride; nothing stands where a view is filmed from; and there
 * is room to stand at the foot of its stairs.
 */
const bigRidesHaveTheirAir: Invariant = (facts) => {
  const { physics, thrillRides, coaster, scenery } = facts.world;
  const complaints: string[] = [];
  const { Cuboid, Ball } = rapier();
  const at = new Vector3();
  const strangers = (ride: string, spot: Vector3, turn: Quaternion, shape: Collider['shape'], found: Set<string>): void => {
    physics.world.intersectionsWithShape(spot, turn, shape, (other: Collider) => {
      const info = physics.infoOf(other);
      if (!other.isSensor() && info?.owner !== ride) found.add(info?.what ?? 'an unnamed solid');
      return true;
    });
  };
  for (const ride of thrillRides) {
    const { halfWidth, above, below } = ride.envelope;
    const found = new Set<string>();
    const poses = ride.sweep(1);
    const box = new Cuboid(halfWidth, (above + below) / 2, 0.6);
    const upright = new Quaternion();
    let nearestTree = Infinity;
    const trees = scenery.foliageOccluders;
    for (const { position, turn } of poses) {
      strangers(ride.name, at.set(0, (above - below) / 2, 0).applyQuaternion(turn).add(position), turn, box, found);
      const back = turn.clone().invert();
      for (const tree of trees) {
        at.set(tree.x, tree.centreY, tree.z).sub(position).applyQuaternion(back);
        const gap = Math.hypot(Math.max(0, Math.abs(at.x) - halfWidth), Math.max(0, at.y - above, -below - at.y), at.z) - tree.radius;
        nearestTree = Math.min(nearestTree, gap);
      }
    }
    if (found.size > 0) complaints.push(`a full car on ${ride.name} goes through ${[...found].join(', ')}`);
    if (nearestTree < 0.3) complaints.push(`a tree is ${nearestTree.toFixed(2)} m from the riders on ${ride.name}`);
    const cars = cruiserClearanceForPoints(coaster.route, [...ride.tops(), ...poses.map((pose) => pose.position)], halfWidth);
    if (cars < 0.5) complaints.push(`the Skyride's cars pass ${cars.toFixed(2)} m from ${ride.name}`);
    let clearest = Infinity;
    for (const eye of ride.cameraStands()) {
      const inside = new Set<string>();
      strangers('nobody', eye, upright, new Ball(0.4), inside);
      if (inside.size > 0) complaints.push(`a view of ${ride.name} is filmed from inside ${[...inside].join(', ')}`);
      for (const tree of trees) clearest = Math.min(clearest, Math.hypot(tree.x - eye.x, tree.centreY - eye.y, tree.z - eye.z) - tree.radius);
    }
    if (clearest < 0.4) complaints.push(`a view of ${ride.name} is filmed ${clearest.toFixed(2)} m from a tree's leaves`);
    const foot = ride.stationAt();
    const blockers = physics.groundBlockers(foot.x, foot.z, PLAYER_RADIUS, KID_HEIGHT);
    if (!blockers || blockers.length > 0) complaints.push(`no room to stand at the foot of ${ride.name}'s stairs at ${fmt([foot.x, foot.z])}`);
    process.stderr.write(
      `  bigRidesHaveTheirAir: seed ${facts.seed}, ${ride.name}: ${poses.length} places round it, nearest tree ${nearestTree.toFixed(2)} m, Skyride's cars ${cars.toFixed(2)} m, nearest leaves to a view ${clearest.toFixed(2)} m\n`,
    );
  }
  return complaints;
};

/**
 * The gentlest turn a rail ride may make, in metres.
 *
 * A ride-comfort number, not a solver setting: the retired 2D game settled on
 * "nothing a six-year-old has to brace against", and `coaster/route.ts` states
 * 12 m as the tightest turn the Sky Cruiser will make. This file cannot import
 * that constant — a static import of the coaster would solve the park layout at
 * the default seed before the per-seed tests get to set theirs — so it is
 * restated here, which is also the point: this is the *claim* being checked,
 * and it is checked against the curve riders are actually on.
 */
const GENTLEST_TURN = 12;

/** Arc spacing between the three points a curvature measurement is taken from. */
const CURVATURE_SPAN = 2.5;

/**
 * Radius of the circle through three points, in plan view. Menger curvature.
 * Infinity where they are collinear.
 */
const radiusThrough = (a: Vector3, b: Vector3, c: Vector3): number => {
  const ab = Math.hypot(b.x - a.x, b.z - a.z);
  const bc = Math.hypot(c.x - b.x, c.z - b.z);
  const ca = Math.hypot(a.x - c.x, a.z - c.z);
  const area = Math.abs((b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z)) / 2;
  if (area < 1e-9) return Infinity;
  return (ab * bc * ca) / (4 * area);
};

/**
 * **The Sky Cruiser's built track really does turn as gently as it claims.**
 *
 * The generator validates turning radius on its own cubics, and that is not the
 * same thing as the ride having it. `CoasterRoute` resamples the solved plan
 * into control points and rebuilds it as a `CatmullRomCurve3`, and a rebuild is
 * not a copy: the spline sags away from the curve its points came from, worst
 * at the tightest bends. Measured before this was fixed, the rebuild ate up to
 * 1.38 m and two of the five seeds here shipped a curve tighter than the 12 m
 * the code declares — seed 2 at 11.68 m, seed 18 at 10.98 m.
 *
 * Which is the same mistake the old solver made, one layer down: it too pushed
 * control points where it wanted them and then smoothed them, so the built
 * curve did not honour what had been validated. A plan is a claim. This
 * measures the fact, and it is the reason the fix cannot silently rot.
 */
const skyCruiserTurnsGently: Invariant = (facts) => {
  const route = facts.world.coaster.route;
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  let tightest = Infinity;
  let at = 0;
  // Half-metre steps: a single tight bend is a few metres long, and a coarse
  // sweep can step straight over the one that matters.
  for (let d = 0; d < route.length; d += 0.5) {
    route.pointAt(d - CURVATURE_SPAN, a);
    route.pointAt(d, b);
    route.pointAt(d + CURVATURE_SPAN, c);
    const radius = radiusThrough(a, b, c);
    if (radius < tightest) {
      tightest = radius;
      at = d;
    }
  }
  if (tightest < GENTLEST_TURN) {
    return [
      `the Sky Cruiser's built track turns at ${tightest.toFixed(2)} m radius ` +
        `${at.toFixed(0)} m along the loop, tighter than the ${GENTLEST_TURN} m it promises — ` +
        `the plan was validated but the rebuilt curve does not honour it`,
    ];
  }
  return [];
};

/**
 * **The park train's built loop keeps its turning circle.**
 *
 * Its own analogue of {@link skyCruiserTurnsGently}, and it did not exist
 * because until 11 August 2026 the train had no turning circle at all: its route
 * was a radius-per-bearing profile with no curvature constraint anywhere, and a
 * sharp radial dip between two 5° control bearings produced a **0.60 m** bend on
 * the canonical seed — a hairpin tighter than one 1.5 m carriage, on a train
 * whose cars then overlapped through it, and nothing measured it. Switching the
 * train to the generic `rail/generate.ts` solver makes the minimum radius a
 * number in the vocabulary ({@link TRAIN_MIN_TURN_RADIUS}); this is what proves
 * the built curve honours it.
 *
 * The train keeps its own cubics rather than resampling them into a spline, so
 * there is no rebuild sag to lose radius to — but this measures the curve a
 * child actually rides regardless, which is the standard every rail invariant
 * here holds to.
 */
const trainKeepsItsTurningCircle: Invariant = (facts) => {
  const route = facts.world.train.route;
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  let tightest = Infinity;
  let at = 0;
  for (let d = 0; d < route.length; d += 0.5) {
    route.pointAt(d - CURVATURE_SPAN, a);
    route.pointAt(d, b);
    route.pointAt(d + CURVATURE_SPAN, c);
    const radius = radiusThrough(a, b, c);
    if (radius < tightest) {
      tightest = radius;
      at = d;
    }
  }
  if (tightest < TRAIN_MIN_TURN_RADIUS) {
    return [
      `the park train's built track turns at ${tightest.toFixed(2)} m radius ` +
        `${at.toFixed(0)} m along the loop, tighter than the ${TRAIN_MIN_TURN_RADIUS} m it promises`,
    ];
  }
  return [];
};

/**
 * **The train runs through no plot and no stall.**
 *
 * The twin of {@link wallsClearTheRailway} and {@link treesClearTheRailway}, for
 * the obstacles those two do not cover — the booths and the ride plots. It did
 * not exist, and that is the second half of the 11 August 2026 bug: the old
 * profile could snap into a different free radial interval at each 5° control
 * bearing, and the spline between two of them ran *straight through whatever sat
 * between* — 0.31 m from the Rail Racer booth's centre and clean through the
 * middle of the Water Fight ride on the canonical seed, with nothing measuring
 * stall-versus-rail at all.
 *
 * Measured off the built centre line (`facts.distanceToRail`) against every
 * layout entry's own `boundingRadius` — the number the whole park routes and
 * scatters around — held to {@link TRACK_CLEARANCE}, the train's own half-width,
 * so a plot whose edge is within it is literally inside the train.
 */
const trainClearsEveryPlotAndStall: Invariant = (facts) => {
  const fouls: string[] = [];
  for (const plot of facts.plots) {
    const gap = facts.distanceToRail(plot.x, plot.z) - plot.boundingRadius;
    if (gap < TRACK_CLEARANCE) {
      fouls.push(
        `${plot.id} at (${plot.x.toFixed(1)}, ${plot.z.toFixed(1)}) reaches to ${gap.toFixed(2)} m ` +
          `of the rail centre line (needs ${TRACK_CLEARANCE} m) — the train runs through it`,
      );
    }
  }
  return fouls;
};

/**
 * **No flower grows on the railway.**
 *
 * The fourth twin of {@link wallsClearTheRailway}, {@link treesClearTheRailway}
 * and {@link trainClearsEveryPlotAndStall}, and the meadow needed one for
 * exactly the reason the trees did: `Flowers.pickSpawnPoint` kept its own list
 * of things to avoid — paths, plots, tap zones, the Sky Cruiser — and the train
 * was not on it. Nothing measured the result, so a flower could sprout between
 * the rails and stay there.
 *
 * It did. Found on 3 September 2026 by `check:coplanar`, which reported
 * `flowers/living-flower-stems` sharing a plane with
 * `park-train/train-track/track-ballast` on pool seed 225 — 0.0035 m² at a
 * 5.0 mm stand-off. The seam is the symptom; the defect is a flower growing out
 * of the ballast, on the far side of a fence a child cannot cross, so it can
 * never be picked either.
 *
 * Measured on the **built meadow** — the world-space instance positions of the
 * `living-flower-stems` `InstancedMesh` as the renderer is handed them — not on
 * the scatter's own rules, which is what let the gap exist unseen. Both numbers
 * in the threshold are owned elsewhere and imported, never restated here:
 * `TRACK_CLEARANCE`, the train's own half-width, the same figure the three
 * invariants above hold walls, trees and plots to; and `WIDEST_FLOWER` from
 * `world/flowerDimensions.ts`, the bloom's horizontal half-extent, so the
 * question is asked in the units a collision would happen in.
 * `Scenery.onRailway`'s 2.6 m fence margin is the generator's target and is
 * deliberately **not** the number here.
 *
 * The reach used to be read off the stem's *unscaled unit* geometry's bounding
 * sphere — 0.5008 m, dominated by the cylinder's half-height rather than any
 * horizontal extent, under a comment claiming it was `WIDEST_FLOWER`
 * restated. It was 13.6 cm short of it and would have doubled if anyone
 * changed the unit height and compensated in the instance scale. See
 * `flowerDimensions.ts`'s header.
 */
const flowersClearTheRailway: Invariant = (facts) => {
  const fouls: string[] = [];
  const matrix = new Matrix4();
  const at = new Vector3();
  let measured = 0;
  facts.world.flowers.group.updateMatrixWorld(true);
  facts.world.flowers.group.traverse((object) => {
    if (!(object instanceof InstancedMesh) || object.name !== 'living-flower-stems') return;
    for (let index = 0; index < object.count; index += 1) {
      object.getMatrixAt(index, matrix);
      at.setFromMatrixPosition(matrix).applyMatrix4(object.matrixWorld);
      // A picked flower is scaled to nothing until it respawns; it is not
      // standing anywhere yet and is not a finding.
      if (matrix.getMaxScaleOnAxis() <= 0) continue;
      measured += 1;
      const gap = facts.distanceToRail(at.x, at.z) - WIDEST_FLOWER;
      if (gap < TRACK_CLEARANCE) {
        fouls.push(
          `flower at ${fmt([at.x, at.z])} reaches to ${gap.toFixed(2)} m of the rail centre ` +
            `line (needs ${TRACK_CLEARANCE} m, plus its own ${WIDEST_FLOWER.toFixed(2)} m bloom) ` +
            `— it is growing on the track`,
        );
      }
    }
  });
  if (measured === 0) {
    return ['the meadow reported no flowers at all — this invariant measured nothing'];
  }
  return fouls;
};

/**
 * **No flower grows into another.** Measured on the drawn blooms: each head and
 * petal ring's own size in the built meadow, never the scatter's rule.
 */
const flowersClearEachOther: Invariant = (facts) => {
  const matrix = new Matrix4();
  const at = new Vector3();
  const scale = new Vector3();
  const blooms: { x: number; z: number; reach: number }[] = [];
  facts.world.flowers.group.updateMatrixWorld(true);
  facts.world.flowers.group.traverse((object) => {
    if (!(object instanceof InstancedMesh)) return;
    if (object.name !== 'living-flower-heads' && object.name !== 'living-flower-petals') return;
    object.geometry.computeBoundingBox();
    const box = object.geometry.boundingBox;
    if (!box) return;
    const unit = Math.max(box.max.x, -box.min.x, box.max.z, -box.min.z);
    for (let index = 0; index < object.count; index += 1) {
      object.getMatrixAt(index, matrix);
      scale.setFromMatrixScale(matrix);
      const reach = unit * Math.max(scale.x, scale.z);
      if (reach <= 0) continue;
      at.setFromMatrixPosition(matrix).applyMatrix4(object.matrixWorld);
      blooms.push({ x: at.x, z: at.z, reach });
    }
  });
  if (blooms.length === 0) {
    return ['the meadow reported no blooms at all — this invariant measured nothing'];
  }
  const fouls: string[] = [];
  blooms.forEach((a, i) => {
    for (const b of blooms.slice(i + 1)) {
      const apart = Math.hypot(a.x - b.x, a.z - b.z);
      // A large flower's head and petals are one flower, on one stem.
      if (apart < 0.01 || apart >= a.reach + b.reach) continue;
      fouls.push(
        `flowers at ${fmt([a.x, a.z])} and ${fmt([b.x, b.z])} are ${apart.toFixed(2)} m apart ` +
          `with blooms reaching ${a.reach.toFixed(2)} and ${b.reach.toFixed(2)} m — one grows into the other`,
      );
    }
  });
  return fouls;
};

/**
 * The suite. **Add an invariant by adding a line here.**
 */
/**
 * Half-width of the ginormous slide's chute, as built.
 *
 * `SlideRide`'s cross-section reaches ±0.95 m and its hand-rails sit at ±1.0 m
 * with a 0.11 m tube, so the thing a child rides in is 2.22 m across. Taken
 * from that geometry rather than from the route generator's corridor half-width,
 * which is the generator's own target and so would prove only that it can do
 * arithmetic.
 *
 * `PLAYER_RADIUS` is deliberately **not** added on top, unlike everywhere else
 * in this file. A rider on a slide is *inside* the trough, held by the rails —
 * the child's own width is already contained by the number above, and adding it
 * again would be double-counting a body that cannot stick out.
 */
const CHUTE_HALF_WIDTH = 1.11;

/**
 * The most the chute may climb between two samples, in metres.
 *
 * Not a tolerance for "roughly downhill": a slide is a thing you go down
 * because gravity does it, and a stretch that rises is a stretch a child stops
 * on. The figure is not zero only because the chute is a Catmull-Rom spline
 * through sampled points, which may overshoot by fractions of a millimetre
 * between them; a millimetre is four hundred times smaller than the 0.41 m
 * profile depth a rider sits in, so nothing at this scale is a slope.
 */
const SLIDE_MAY_RISE = 0.001;

/**
 * **The ginormous slide is one a child can actually ride down and walk away
 * from.** This is #118, stated as something the park proves on every seed.
 *
 * The bug was not subtle and neither is this: the slide's twelve hand-authored
 * coordinates were absolute, the castle's position is per-seed, and eight of
 * the twelve ended up inside the tower — the last of them behind a solid wall,
 * where a six-year-old was left with no way out. Every clause below would have
 * failed on that curve, which is the point.
 *
 * Measured off `facts.slideChute`, which is the built chute pushed out through
 * the scene graph into world space, against the built plots — never against
 * `slide/plan.ts`, which is the thing under test.
 */
const theGinormousSlideIsRideable: Invariant = (facts) => {
  const complaints: string[] = [];
  const chute = facts.slideChute;
  const first = chute[0];
  const last = chute[chute.length - 1];

  if (chute.length < 2 || !first || !last) {
    complaints.push('the ginormous slide has no chute at all');
    return complaints;
  }

  // --- 1. it goes down, all the way down ------------------------------------
  //
  // Measured against the local up, not world `y`, and owned by
  // {@link theGinormousSlideNeverClimbs} — see there for why the world-`y`
  // version this clause used to be was reading the wrong frame (#645).

  // --- 1b. it stays out of the ground ---------------------------------------
  //
  // The trough's underside, measured against the ground along the local up
  // (`altitudeAt`), at every built sample. Nothing asked this, and seed 326's
  // chute ran 0.48 m under the grass 8 m before the pit; a faster search then
  // found routes on seeds 11 and 24 that went 1.47 m and 0.06 m under.
  //
  // Over the ball pit the ground is the pit's inside, not the grass: since 14
  // December 2026 the chute runs out onto its floor, 0.55 m under the lawn
  // (`slide/runOut.ts`), and measured against the grass every park's last
  // metres read as buried (0.49 m on park 2) while standing on the floor. So
  // there it is measured against the floor and the bowl's sloping inside
  // (`ballPitInsideAt`), along the pit's own up.
  {
    const pitPlot = facts.plots.find((plot) => plot.id === 'ballPit');
    const pitFoot = pitPlot ? new Vector3(pitPlot.x, terrainHeight(pitPlot.x, pitPlot.z), pitPlot.z) : null;
    const pitUp = pitFoot ? upAt(pitFoot.x, pitFoot.y, pitFoot.z) : null;
    const offset = new Vector3();
    /** How far over the ground under it a point is: the pit's inside where it is over that, the grass elsewhere. */
    const overGround = (point: readonly [number, number, number]): number => {
      if (pitFoot && pitUp) {
        offset.set(point[0], point[1], point[2]).sub(pitFoot);
        const h = offset.dot(pitUp);
        const inside = ballPitInsideAt(offset.addScaledVector(pitUp, -h).length());
        if (Number.isFinite(inside)) return h + BALL_PIT_DEPTH - inside;
      }
      return altitudeAt(point[0], point[1], point[2]);
    };
    let deepest = 0;
    let deepestAt: readonly [number, number, number] = first;
    let buried = 0;
    for (const point of chute) {
      const underside = overGround(point) - facts.chuteEnvelope.below;
      if (underside < 0) buried += 1;
      if (underside < deepest) {
        deepest = underside;
        deepestAt = point;
      }
    }
    if (buried > 0) {
      complaints.push(
        `the ginormous slide runs into the ground: ${buried} of ${chute.length} samples have ` +
          `the trough's underside below the grass (or, over the ball pit, its inside), deepest ${(-deepest).toFixed(2)} m at ` +
          `(${deepestAt[0].toFixed(1)}, ${deepestAt[1].toFixed(1)}, ${deepestAt[2].toFixed(1)})`,
      );
    }
  }

  // --- 2. it finishes in the ball pit ---------------------------------------
  //
  // Where it ends is the whole of #118, so it is asserted against the built
  // pit's own position rather than against anything the slide's plan believes.
  const pit = facts.plots.find((plot) => plot.id === 'ballPit');
  if (!pit) complaints.push('there is no ball pit for the ginormous slide to land in');
  else {
    const missed = Math.hypot(last[0] - pit.x, last[2] - pit.z);
    // The plot's bounding radius is larger than the pit itself, so the pit's
    // own radius is what "lands in the balls" means.
    if (missed > facts.slideLanding.pitRadius) {
      complaints.push(
        `the ginormous slide ends ${missed.toFixed(1)} m from the middle of the ball pit ` +
          `at ${fmt([last[0], last[2]])} — it should end in the balls`,
      );
    }
  }

  // --- 3. it is not inside the castle ---------------------------------------
  //
  // The exact failure of #118. The chute starts *in* the parapet doorway by
  // design, so the first few metres of it are allowed to be within the
  // footprint and nothing after that is.
  const castle = facts.castleFootprint;
  {
    let insideAfterDoor: readonly [number, number, number] | null = null;
    let travelled = 0;
    for (let i = 1; i < chute.length; i += 1) {
      const before = chute[i - 1];
      const here = chute[i];
      if (!before || !here) continue;
      travelled += Math.hypot(here[0] - before[0], here[2] - before[2]);
      if (travelled < DOORWAY_GRACE) continue;
      if (
        Math.abs(here[0] - castle.x) < castle.halfX &&
        Math.abs(here[2] - castle.z) < castle.halfZ
      ) {
        insideAfterDoor = here;
        break;
      }
    }
    if (insideAfterDoor) {
      complaints.push(
        `the ginormous slide runs back inside the castle at ` +
          `${fmt([insideAfterDoor[0], insideAfterDoor[2]])} — this is #118, where a ` +
          'child finished the ride sealed inside the tower',
      );
    }
  }

  // --- 4. it clears every plot it is not deliberately joining ---------------
  //
  // At the width of the thing a child rides in, plus the child's own radius.
  for (const plot of facts.plots) {
    if (plot.id === 'building' || plot.id === 'ballPit') continue;
    for (const point of chute) {
      const gap = Math.hypot(point[0] - plot.x, point[2] - plot.z);
      if (gap < plot.boundingRadius + CHUTE_HALF_WIDTH) {
        complaints.push(
          `the ginormous slide passes ${gap.toFixed(1)} m from the middle of ` +
            `${plot.id} (radius ${plot.boundingRadius.toFixed(1)}) at ` +
            `${fmt([point[0], point[2]])}`,
        );
        break;
      }
    }
  }

  return complaints;
};

/**
 * **Nothing stands in the ginormous slide's chute.**
 *
 * A child slides down the inside of it as a body the physics moves, so a lamp
 * post or a fairy-light pole standing through the trough stops her dead. Seven
 * parks of sixteen had one, measured the day the chute became solid (8
 * December 2026): the lamps and the fairy lights asked the Sky Cruiser for room
 * overhead and never the slide. They ask it now (`slide/chuteClear.ts`).
 *
 * Measured on the park that was built: the physics world's solids, in the
 * trough's inside, slice by slice ({@link ParkFacts.inTheSlideChute}).
 */
const nothingStandsInTheSlide: Invariant = (facts) => {
  process.stderr.write(
    `[nothing stands in the slide] seed ${facts.seed}: swept ${facts.slideChuteSwept.toFixed(0)} m of chute against ` +
      `every solid in the park; NOT covered: people (they walk about), and the chute's top and mouth, ` +
      `where it meets the castle and the ball pit on purpose\n`,
  );
  return facts.inTheSlideChute.map(
    ({ owner, what, from, to, at }) =>
      `${owner}: ${what} stands in the ginormous slide's chute at ${fmt([at[0], at[2]])}, ` +
      `${from.toFixed(1)}-${to.toFixed(1)} m down it — a child sliding down hits it`,
  );
};

/**
 * **The ginormous slide never climbs, measured against the up a rider feels.**
 * (Issue #645.)
 *
 * This was clause 1 of {@link theGinormousSlideIsRideable}, and it compared
 * world `y` between samples. That is the wrong frame on a planet: the chute's
 * last metres run out over ground that curves away from the park's centre, so a
 * chute that falls steadily in world `y` falls *less* than the ground does, and
 * a child on it goes uphill. Measured before the fix, every profiled seed rose
 * 3–13° over its last 5–8 m while the world-`y` clause stayed green.
 *
 * So the rise is the step between two built samples projected on the local up
 * at their midpoint — `Geo.up`, the one owner of that direction — which is what
 * gravity pulls a rider along. The tolerance is {@link SLIDE_MAY_RISE}, the same
 * spline-overshoot allowance the old clause used.
 *
 * It also reports, on stderr, the steepest stretch of chute in that same frame
 * (over a 2 m window), because that is the number a ride-feel judgement has to
 * be made on and the world-`y` one understates it.
 */
const theGinormousSlideNeverClimbs: Invariant = (facts) => {
  const chute = facts.slideChute;
  if (chute.length < 2) return ['the ginormous slide has no chute, so its climb measured nothing'];
  const up = new Vector3();
  const geo = new Geo();
  let worstRise = 0;
  let worstAt = 0;
  let climbedMetres = 0;
  let firstClimbFromEnd = Infinity;
  const along: number[] = [0];
  const drop: number[] = [0];
  for (let i = 1; i < chute.length; i += 1) {
    const a = chute[i - 1]!;
    const b = chute[i]!;
    geo.setFromWorld((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2).up(up);
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const dz = b[2] - a[2];
    const rise = dx * up.x + dy * up.y + dz * up.z;
    along.push(along[i - 1]! + Math.hypot(dx, dy, dz));
    drop.push(drop[i - 1]! - rise);
    if (rise > SLIDE_MAY_RISE) climbedMetres += rise;
    if (rise > worstRise) {
      worstRise = rise;
      worstAt = i;
    }
  }
  const total = along[along.length - 1]!;
  for (let i = 1; i < chute.length; i += 1) {
    if (drop[i]! < drop[i - 1]! - SLIDE_MAY_RISE) {
      firstClimbFromEnd = Math.min(firstClimbFromEnd, total - along[i - 1]!);
      break;
    }
  }
  // Steepest in the rider's frame, over a 2 m window so one short sample cannot
  // stand in for a slope.
  let steepest = 0;
  let steepestAt = 0;
  for (let i = 0, j = 0; i < chute.length; i += 1) {
    while (j < chute.length - 1 && along[j]! - along[i]! < 2) j += 1;
    const run = along[j]! - along[i]!;
    if (run < 1.5) break;
    const fall = drop[j]! - drop[i]!;
    const degrees = (Math.asin(Math.min(1, Math.max(-1, fall / run))) * 180) / Math.PI;
    if (degrees > steepest) {
      steepest = degrees;
      steepestAt = along[i]!;
    }
  }
  process.stderr.write(
    `  seed ${facts.seed}: the ginormous slide in its own frame: ${total.toFixed(1)} m, falls ` +
      `${drop[drop.length - 1]!.toFixed(2)} m along local up, steepest ` +
      `${steepest.toFixed(1)}° at ${steepestAt.toFixed(1)} m, worst climb ` +
      `${(worstRise * 1000).toFixed(1)} mm per sample, ${climbedMetres.toFixed(3)} m climbed in all\n`,
  );
  if (worstRise <= SLIDE_MAY_RISE) return [];
  const at = chute[worstAt]!;
  return [
    `the ginormous slide climbs ${worstRise.toFixed(3)} m between two samples ` +
      `(${(along[worstAt]! - along[worstAt - 1]!).toFixed(2)} m apart) against the local up at ` +
      `(${at[0].toFixed(1)}, ${at[1].toFixed(1)}, ${at[2].toFixed(1)}), ` +
      `${(total - along[worstAt]!).toFixed(1)} m from the end; it climbs ` +
      `${climbedMetres.toFixed(3)} m in all, starting ${firstClimbFromEnd.toFixed(1)} m ` +
      'from the end — a slide that goes uphill is one a child stops on',
  ];
};

/**
 * **The ginormous slide is standing on something, and you can walk between the
 * legs.**
 *
 * Separate from the chute's own invariant because it fails differently. A
 * support planner that places *nothing* looks healthy from every angle except
 * the park's — the ride still works, the tests still pass, and a 95 m trough
 * hangs in the air. That happened here: the "do not pinch a plot corridor"
 * rule counted the castle and the ball pit, whose bounding circles cover this
 * entire ride between them, and it rejected all 37 viable spots in silence.
 *
 * The second clause is the opposite failure. Legs a child cannot walk between
 * turn the ground under the slide into a paddock, which is worse than no legs
 * at all — so the gap between the nearest two is measured at the width a child
 * actually is.
 */
const theGinormousSlideStandsOnSomething: Invariant = (facts) => {
  const complaints: string[] = [];
  const legs = facts.slideLegs;
  const chute = facts.slideChute;

  // --- 1. it is held up at all ----------------------------------------------
  //
  // Scaled to the ride: a leg roughly every 20 m of chute is sparse, and
  // anything sparser than that is not "deliberately generous spacing", it is a
  // planner that has quietly given up.
  let chuteLength = 0;
  for (let i = 1; i < chute.length; i += 1) {
    const before = chute[i - 1];
    const here = chute[i];
    if (!before || !here) continue;
    chuteLength += Math.hypot(here[0] - before[0], here[1] - before[1], here[2] - before[2]);
  }
  const wanted = Math.floor(chuteLength / 20);
  if (legs.length < wanted) {
    complaints.push(
      `the ginormous slide is ${chuteLength.toFixed(0)} m long and stands on ` +
        `${legs.length} legs — at least ${wanted} were expected, and a chute this ` +
        'long with nothing under it reads as floating',
    );
  }

  // --- 2. a child can walk between them -------------------------------------
  for (let i = 0; i < legs.length; i += 1) {
    for (let j = i + 1; j < legs.length; j += 1) {
      const a = legs[i];
      const b = legs[j];
      if (!a || !b) continue;
      const faces = Math.hypot(a.x - b.x, a.z - b.z) - 2 * SLIDE_LEG_RADIUS;
      if (faces < WALKABLE_GAP) {
        complaints.push(
          `two of the ginormous slide's legs leave ${faces.toFixed(2)} m between their ` +
            `faces at ${fmt([a.x, a.z])} and ${fmt([b.x, b.z])} — a child cannot get through`,
        );
      }
    }
  }

  // --- 3. each one actually reaches its chute -------------------------------
  //
  // A leg is only support if it meets the thing it is supporting. Measured
  // against the built chute rather than against what the planner believed.
  for (const leg of legs) {
    if (leg.top <= leg.ground) {
      complaints.push(`a ginormous slide leg at ${fmt([leg.x, leg.z])} has no height at all`);
      continue;
    }
    let nearest = Infinity;
    for (const point of chute) {
      const gap = Math.hypot(point[0] - leg.x, point[2] - leg.z);
      if (gap < nearest) nearest = gap;
    }
    if (nearest > SLIDE_LEG_REACH) {
      complaints.push(
        `a ginormous slide leg at ${fmt([leg.x, leg.z])} is ${nearest.toFixed(1)} m from the ` +
          'chute it is supposed to be holding up',
      );
    }
  }

  return complaints;
};

/**
 * **The ginormous slide leaves the castle over the top of the battlements**,
 * with real air under it — not through the stone.
 *
 * ### This used to claim something that was not true
 *
 * It was called `theGinormousSlideLeavesThroughItsDoor`, and it asserted that
 * the chute passed through a hole cut in the south curtain wall, citing
 * `SLIDE_PLAN.facadeDoorMinX/MaxX` as the value both the plan and the masonry
 * read. **No such hole is ever cut.** `SLIDE_PLAN`'s door numbers reach
 * `ShellPlan.slideGap`, whose only two readers are inside `wallShapes` and
 * `buildWindows` — and `BuildingShell` early-returns into `buildCastle` on the
 * facade branch, which cuts the front entrance and nothing else, while the
 * interior shell that *does* reach those builders sets `slideGap: null`. Both
 * readers are unreachable, so the doorway existed only in the plan and in this
 * test. Pre-existing rot, orphaned by the castle rewrite.
 *
 * The old clauses could not fail. One compared `SLIDE_PLAN`'s door span against
 * `BUILDING_HALF_X` — both generator-side, and already guaranteed by
 * `doorFitsTheWall`, which is rules against rules. The other compared the built
 * chute against that same planned span, which is a number nothing builds from.
 *
 * ### What is true, measured
 *
 * So the honest guarantee is not "it goes through the hole" but "it goes over
 * the top, and there is air under it", and that is what is asserted here.
 *
 * On the canonical seed the chute crosses the south wall plane (z 21.823) at
 * world **(55.48, 9.69, 21.82)**, which is **17.302 m** above the planet's
 * surface; its underside is `CHUTE_HALF_WIDTH` below that at **16.192 m**, and
 * the tallest stone — a **`crenellations`** merlon at world (35.52, 7.08,
 * 20.40) — reaches **10.750 m**. The air a rider has under them is therefore
 * **5.44 m**.
 *
 * A second instrument agrees, by a different route: the shortest distance from
 * the built chute's centre line to any masonry vertex is **6.788 m** (chute
 * (55.38, 9.69, 22.46), a `crenellations` vertex at (54.04, 3.04, 22.34)), so
 * beyond the 1.11 half-width there is **5.678 m** of daylight. Two methods that
 * share only the built scene, agreeing to within a quarter of a metre.
 *
 * That figure was **9.450 m** in an earlier draft, and it was wrong for the
 * same reason everything else here was: the instrument that produced it walked
 * masonry vertices without their per-instance matrices, so it was measuring
 * distance to a castle with no battlements. Corroboration from a second
 * instrument is worth only as much as the independence of its *method*.
 *
 * ### Why every number in the paragraph above is a radius (issue #625)
 *
 * This invariant was green for months while reading a fact that under-reported
 * the stonework by **2.710 m**, because the fact took an axis-aligned box's
 * `max.y` and the castle *leans* — it stands ~48 m out from the park's origin
 * on a sphere of radius `GROUND_SPHERE_RADIUS`, where a plumb line down world
 * `+Y` is nothing like its own up. The prose this section replaced quoted
 * "y 14.84" against "y 10.29" and had been honestly measured; both were world
 * `y`, both were wrong about the park, and the clearance they implied happened
 * to be in the dangerous direction.
 *
 * The trap in fixing it, worth naming because it caught the first attempt: the
 * issue reported the chute **1.19 m inside the battlements**, which is not a
 * measurement of anything. It came from correcting only one side — a radial
 * stone against a plumb underside — and those agree only at the park's origin.
 * Correct both, as the code below now does, and the intrusion is not reduced,
 * it does not exist: **+5.44 m clear**.
 *
 * ### And the second trap, which caught the fix itself
 *
 * Replacing `Box3.setFromObject` with a hand-rolled vertex walk quietly dropped
 * the battlements: `crenellations` is an `InstancedMesh` of 40, the walk
 * applied only the container's matrix, and all forty collapsed onto the origin.
 * The tallest surviving stone was the lintel band, and the clearance came out
 * **6.42 m** — 0.9806 m too generous, in the dangerous direction, from a fix
 * whose entire purpose was to stop under-reporting this number. `Box3` had
 * been honouring those instance matrices for free.
 *
 * Nothing above could see it. The frame guard could not — the number was still
 * a radius. The clearance clause could not — it was still comfortably positive.
 * Even the cross-check against `CASTLE_MASONRY_TOP` *appeared* to pass, because
 * 9.770 sits a tenth of a metre from 9.85 by coincidence, the lintel being
 * built to `CASTLE_WALL_HEIGHT` 8.8 and the gap being exactly the merlons that
 * had gone missing.
 *
 * That is why two clauses below assert things no earlier draft did: **which
 * mesh** carries the maximum, and **where that vertex sits in the facade's own
 * frame**. Either would have caught it on the first run.
 *
 * That is a guarantee worth holding: it is what keeps a child from riding down
 * inside a wall. It fails the moment anyone lowers `START_Y`, raises
 * `CASTLE_WALL_HEIGHT`, or gives the merlons another metre — none of which is
 * far-fetched, and all of which currently pass unnoticed.
 *
 * Measured off the built chute pushed out through the scene graph into world
 * space, against the built masonry's own vertices — never against
 * `slide/plan.ts` or `CASTLE_WALL_HEIGHT`, which are the things under test.
 * Vertices rather than bounding boxes for the reason in
 * {@link ParkFacts.castleMasonryTopRadius}: no corner of an axis-aligned box is
 * a point of the mesh inside it, so the box has no honest radius.
 */
const theGinormousSlideLeavesOverTheBattlements: Invariant = (facts) => {
  const complaints: string[] = [];
  const castle = facts.castleFootprint;
  const chute = facts.slideChute;

  const first = chute[0];
  const last = chute[chute.length - 1];
  if (chute.length < 2 || !first || !last) {
    complaints.push('the ginormous slide has no chute, so it leaves over nothing');
    return complaints;
  }

  // --- 1. the chute starts over the castle, not in mid-air beyond it --------
  //
  // In plan view. The mouth is carried back over the footprint on purpose, so
  // the ride begins on the tower rather than floating off the south face. The
  // castle's south face is +Z.
  const wallZ = castle.z + castle.halfZ;
  if (first[2] > wallZ) {
    complaints.push(
      `the ginormous slide's mouth starts ${(first[2] - wallZ).toFixed(2)} m beyond the ` +
        `castle's south wall (chute z ${first[2].toFixed(2)}, wall z ${wallZ.toFixed(2)}) ` +
        '— it should start back over the castle, so the ride begins on the tower',
    );
  }

  // --- 2. it does cross the south side, so there is something to measure ----
  //
  // Interpolates across the span that straddles the wall plane rather than
  // taking the nearest sample: at 0.4 m spacing the nearest sample can sit a
  // third of a metre to either side, which is most of the clearance measured.
  // `z` is carried as well as `x`/`y` because the clause below needs a *radius*
  // at this point, and a radius needs all three components. Dropping it and
  // passing `Math.hypot(x, y + R)` would silently measure a point on the park's
  // z = 0 meridian instead of this one — a plausible-looking number, ~1 m out
  // here, and wrong in the same family as the bug this invariant is fixing.
  let crossing: { x: number; y: number; z: number } | null = null;
  for (let i = 1; i < chute.length; i += 1) {
    const before = chute[i - 1];
    const here = chute[i];
    if (!before || !here) continue;
    if (before[2] > wallZ || here[2] < wallZ) continue;
    const span = here[2] - before[2];
    // Guard the degenerate case: a chute running exactly along the wall plane
    // would divide by zero and hand the message a NaN, and NaN compares false
    // against every threshold — which would make this clause incapable of
    // failing while still looking like a test.
    const t = Math.abs(span) < 1e-9 ? 0 : (wallZ - before[2]) / span;
    crossing = {
      x: before[0] + (here[0] - before[0]) * t,
      y: before[1] + (here[1] - before[1]) * t,
      // The wall plane is where this point was interpolated *to*, so its z is
      // `wallZ` by construction rather than by a third lerp.
      z: wallZ,
    };
    break;
  }

  if (crossing === null) {
    complaints.push(
      `the ginormous slide never crosses its own south wall (wall z ${wallZ.toFixed(2)}, ` +
        `chute runs z ${first[2].toFixed(2)}…${last[2].toFixed(2)}) — it does not leave ` +
        'the castle on the side it is built to leave on',
    );
    return complaints;
  }

  // --- 3. and where it crosses, the stone is below it -----------------------
  //
  // The clause that carries the weight. The underside of the chute — its centre
  // line less the half-envelope a rider sits in — must be above the highest
  // masonry, or the ride passes through the battlements.
  //
  // **Both sides are radii from the planet's centre, and that is the whole
  // point of issue #625.** "Above" on a sphere means "further from the centre",
  // not "greater world y", and the castle stands ~48 m out from the park's
  // origin where the two have visibly parted company. The fact was corrected to
  // a radius; this side is converted in the same change, because a radial stone
  // against a plumb underside is not a measurement of anything — it subtracts a
  // height from a radius-minus-`R` and the two agree only at the origin. That
  // mix is where the headline "1.19 m inside the battlements" came from, and
  // there is no such intrusion: converted honestly the chute clears by 5.44 m
  // (the 6.42 m once written here was measured with the merlons missing — see
  // the docblock above).
  //
  // Subtracting `CHUTE_HALF_WIDTH` from a radius is the right thing rather than
  // a convenience: a radius decreases by exactly one metre for each metre
  // travelled straight down towards the centre, which is what "underside" means
  // here. It is very slightly conservative for a chute banked away from
  // vertical, which is the safe direction.
  const crossingRadius = Geo.fromWorld(crossing.x, crossing.y, crossing.z).radius();
  const underside = crossingRadius - CHUTE_HALF_WIDTH;
  const stone = facts.castleMasonryTopRadius;

  // **A missing measurement is a failure here, not a pass.** `castleMasonryTopRadius`
  // is a max seeded with `-Infinity` over meshes picked out by name, so if the
  // castle is ever renamed out from under it the fact arrives as `-Infinity` and
  // `underside < -Infinity` is false for *every conceivable chute* — this
  // invariant would go quietly green while measuring nothing at all. Caught in
  // review by breaking the name pattern: the canonical suite stayed 28/28 green.
  //
  // Note the polarity is the opposite of
  // {@link theGinormousSlideMissesTheCastleTowers}'s `Number.isFinite(worstGap)`
  // guard, and the reason is worth having, because the two look contradictory
  // side by side. That invariant can read `Infinity` as a *genuine pass* — the
  // chute simply never came near a tower — **only because it has already ruled
  // out the disarmed case separately**, with its own `towers.length === 0`
  // complaint. Two possible meanings, two checks.
  //
  // Here there is only one number to guard, so one check does both jobs: an
  // unmatched name and a missing castle are the same failure and read the same
  // way. Neither guard should be "made consistent" with the other by removing
  // it — they are opposite for that reason, not by accident.
  if (!Number.isFinite(stone)) {
    complaints.push(
      'no castle stonework was found in the built park at all, so the check that ' +
        'keeps the ginormous slide out of the battlements measured nothing. Either ' +
        'the castle is missing, or the mesh names `parkFacts.castleMasonryTopRadius` ' +
        'looks for have changed and this invariant has been silently switched off',
    );
    return complaints;
  }

  // **And it must still be a radius.** (Issue #625.) This clause exists only to
  // catch a reversion: `castleMasonryTopRadius` was an AABB's `max.y` for
  // months, and the whole invariant stayed green the entire time because the
  // other side of the comparison was a world `y` too. Two plumb numbers are
  // self-consistent and say nothing about a park built on a sphere.
  //
  // The guard is deliberately the crudest one that cannot be satisfied by
  // accident and needs no tolerance to tune: a radius from the planet's centre
  // is necessarily larger than the planet, and a height above the ground is
  // necessarily much smaller. Anything that puts a `max.y` back in this field —
  // the 8.040 m this used to report, or any other height — fails here
  // immediately and by two orders of magnitude, on every seed, rather than
  // quietly granting the ride 2.71 m of clearance the battlements do not give.
  //
  // **What it does not cover, stated so nobody inherits a false belief:** it
  // proves the *frame*, not the *value*. A radial measurement that is simply
  // wrong — the wrong meshes, the wrong matrices, a dropped `InstancedMesh` —
  // is still a radius and still sails through here. That is not hypothetical:
  // it is exactly what happened next, and this clause watched it go by.
  //
  // The two clauses immediately below are the ones that cover the value, and
  // they exist because this one could not.
  if (stone <= GROUND_SPHERE_RADIUS) {
    complaints.push(
      `\`parkFacts.castleMasonryTopRadius\` is ${stone.toFixed(3)}, which is not a radius ` +
        `from the planet's centre — every point in the park is at least ` +
        `GROUND_SPHERE_RADIUS (${GROUND_SPHERE_RADIUS}) from it. Something has put a ` +
        'world-Y height back in this field, which is issue #625 exactly: the castle ' +
        'leans, so a plumb line down +Y under-reports its stonework (by 2.71 m on the ' +
        'canonical seed) and this invariant then grants the ginormous slide clearance ' +
        'the battlements do not give it',
    );
    return complaints;
  }

  // **The merlons must be the thing that was measured.** (Review of #625.)
  // The battlements are the top of the castle by construction, so if anything
  // else carries the maximum, the merlons have dropped out of the measurement.
  // That is not hypothetical and it is not cheap insurance: the first draft of
  // the vertex walk above treated `crenellations` — an `InstancedMesh` of 40 —
  // as a single mesh, collapsed all forty onto the container's origin at
  // 0.984 m, and handed this invariant the lintel band's 9.770 m instead of the
  // true 10.750 m. Every number downstream stayed plausible; the clearance was
  // simply 0.9806 m too generous, in the dangerous direction. This clause is
  // exact, needs no tolerance, and would have caught it on the first run.
  if (facts.castleMasonryTopMesh !== 'crenellations') {
    complaints.push(
      `the highest castle stonework was found on \`${facts.castleMasonryTopMesh}\`, not on ` +
        '`crenellations` — the battlements are the top of the castle by construction, so ' +
        'either they have dropped out of the measurement (an `InstancedMesh` walked without ' +
        'its per-instance matrices collapses all 40 merlons onto the origin, which is issue ' +
        "#625's review exactly) or something has grown up through them",
    );
    return complaints;
  }

  // **And it must be at the height the castle is built to.** This is the only
  // clause here that proves the *value* rather than the frame: the winning
  // vertex, expressed in the facade's own coordinates, must be
  // `CASTLE_MASONRY_TOP`. A measurement that is wrong in almost any way — wrong
  // meshes, dropped instances, a mangled matrix — still looks like a radius and
  // still passes the units guard below, but it cannot land on 9.85 in the frame
  // the constant is written in.
  //
  // The tolerance is float slack, not a fudge: measured **9.8500** against
  // 9.85 on the canonical seed. The collapsed walk gave 8.8 — the lintel band's
  // top, `CASTLE_WALL_HEIGHT` — which is short by exactly
  // `CASTLE_MERLON_HEIGHT`, because the missing metre *was* the merlons.
  //
  // Note it is `CASTLE_MASONRY_TOP`, a facade-local constant, compared against a
  // facade-local measurement. That is not rules-against-rules: the number under
  // test is a vertex of the park that was actually built, and the question being
  // asked is whether it sits where the castle was drawn to put it. Both sides
  // arrive as *facts* — see `ParkFacts.castleMasonryDesignTopY` for why the
  // constant cannot be imported here directly.
  const FACADE_Y_SLACK = 0.01;
  const designTop = facts.castleMasonryDesignTopY;
  const measuredTop = facts.castleMasonryTopFacadeY;
  if (!Number.isFinite(measuredTop)) {
    complaints.push(
      "the highest castle stonework could not be expressed in the facade's own frame — " +
        'no `building-facade` group was found, so the clause that proves this measurement ' +
        'lands at `CASTLE_MASONRY_TOP` has been silently switched off',
    );
    return complaints;
  }
  if (Math.abs(measuredTop - designTop) > FACADE_Y_SLACK) {
    complaints.push(
      `the highest castle stonework sits at ${measuredTop.toFixed(3)} m in ` +
        `the facade's own frame, but the castle is built to \`CASTLE_MASONRY_TOP\` = ` +
        `${designTop.toFixed(3)} m — off by ` +
        `${Math.abs(measuredTop - designTop).toFixed(3)} m. The ` +
        'radial measurement is landing somewhere other than the top of the battlements, so ' +
        'the clearance below it is measured against the wrong stone',
    );
    return complaints;
  }

  if (underside < stone) {
    // Printed as heights above the planet's surface (`r − R`), because a bare
    // 236-and-change is unreadable, but note the *gap* is the difference of the
    // radii themselves — subtracting `R` from both cancels and changes nothing.
    complaints.push(
      `the ginormous slide crosses the castle's south wall at world ` +
        `(${crossing.x.toFixed(2)}, ${crossing.y.toFixed(2)}, ${crossing.z.toFixed(2)}) — ` +
        `measured radially, its underside is ${(underside - GROUND_SPHERE_RADIUS).toFixed(2)} m ` +
        `above the planet's surface and the stonework tops out at ` +
        `${(stone - GROUND_SPHERE_RADIUS).toFixed(2)} m, so the chute is ` +
        `${(stone - underside).toFixed(2)} m inside the battlements. Nothing ` +
        'cuts a hole for it: `slideGap` reaches no geometry, so there is solid stone here',
    );
  }

  // --- 4. and it crosses over the wall, not past the end of it --------------
  //
  // `planSlide` now backtracks over *where along the south wall* the chute
  // leaves (`DOOR_OFFER_CENTRES`, 9.5 m down to −9.5 m), because a door pinned
  // to one spot could not route round a tower on seed 326. The trap in making
  // that a decision is a door that drifts off the end of the wall — a chute that
  // starts in the air beside the castle rather than on its roof, which clause 1
  // cannot see because it only looks at z. So: the whole width of the chute, at
  // the plane of the wall, must be over the wall's own span.
  const overhang = Math.abs(crossing.x - castle.x) + CHUTE_HALF_WIDTH - castle.halfX;
  if (overhang > 0) {
    complaints.push(
      `the ginormous slide crosses the castle's south wall at world x ${crossing.x.toFixed(2)}, ` +
        `${overhang.toFixed(2)} m past the end of a wall spanning ` +
        `${(castle.x - castle.halfX).toFixed(2)}…${(castle.x + castle.halfX).toFixed(2)} ` +
        '— it has drifted off the castle roof it is meant to leave from',
    );
  }

  return complaints;
};

/**
 * **The ginormous slide clears the garden on the castle's roof.** (Issue #462.)
 *
 * Jim, having stood on the roof garden: *"when out in the park there should be
 * a roof on the castle with a few of the features from the actual roof garden
 * on top of it."* So the castle grew a roof, and on it the garden's paving, its
 * pavilion and its ring of planters.
 *
 * ## Why that needs an invariant of its own
 *
 * Everything else on the castle is matched by
 * {@link ParkFacts.castleMasonryTopRadius}'s name pattern, and
 * {@link theGinormousSlideLeavesOverTheBattlements} measures the chute against
 * it. The roof garden deliberately is **not** matched — an interior-ish name
 * falling into that pattern is the fault `castleFabric.ts`'s `castle-timber-`
 * note exists for. So the roof garden is a class of solid standing on the
 * castle that the slide's own invariant cannot see, and the guard has to be
 * explicit.
 *
 * It is not hypothetical. The pavilion is a **scaled copy** of a building sized
 * for the 42 m interior plate, and even cut to facade scale its pyramid stands
 * **1.95 m above the battlements** — measured, on the canonical seed. Its mast
 * and bobble stood 4 m higher again until they were dropped from the facade
 * copy for exactly this reason.
 *
 * ## What it asserts, and the proxy it deliberately does not
 *
 * The first draft asserted *"nothing on the roof rises above the
 * battlements"*, which is tidy, easy to measure, and **the wrong question**. It
 * fails on a pavilion that clears the ride by metres, and worse, a pavilion
 * standing proud of the parapet is the whole point: it is what a child in the
 * park can actually see. Passing that draft would have meant shrinking the
 * pavilion to a fifth of its size to satisfy a number nothing in the game
 * cares about.
 *
 * So this measures the real requirement instead: **no sampled point of the
 * chute passes over the roof garden lower than the roof garden's own top**,
 * with the chute's full built envelope (`CHUTE_ENVELOPE`, the trough as
 * measured, not the generator's wider steering corridor) counted underneath its
 * centre line. That is stated against the ride a child sits in rather than
 * against a decorative line, and it is the assertion that would actually catch
 * a pavilion growing into the slide.
 *
 * **Two ways this could assert nothing, both announced rather than passed.** A
 * missing roof garden is a failure, in the tradition of `castleMasonryTopRadius`'s
 * own guard. And a chute that never crosses the roof's plan box on a given seed
 * is a legitimate pass — but it is a pass over *zero* samples, so the count is
 * reported on every run the way `everyProvenBridgeSiteKeepsItsBridge` reports
 * its coverage, and a suite where every seed covers nothing is visible instead
 * of silent.
 */
const theSlideClearsTheCastleRoofGarden: Invariant = (facts) => {
  const complaints: string[] = [];
  // **In the castle's own axes, with the chute taken there too.** A world-axis
  // box round the roof garden is an axis-aligned box round a body leaning
  // 12.44 degrees, so its `max.y` is the highest world `y` any corner of it
  // reaches — a corner that on seed 131 is nowhere near where the chute passes.
  // Measured there it reported the ride 0.22 m *inside* a roof "topping out at
  // 8.06 m"; measured in the frame the roof is actually drawn in, the same ride
  // clears the same roof by **5.02 m**. See `ParkFacts.castleRoofGardenInCastleFrame`.
  const roof = facts.castleRoofGardenInCastleFrame;

  if (roof === null) {
    complaints.push(
      'the castle in the garden has no roof garden on it at all (nothing named ' +
        '`castle-roof-garden` is in the built park), so this invariant is switched off. ' +
        "Issue #462 put the roof garden's paving, pavilion and planters up there so a " +
        'child out in the park can see where she was standing',
    );
    return complaints;
  }

  // The chute is a tube, so a centre line passing beside the roof still puts
  // trough over it. Widen the box by the built half-width before asking.
  const reach = facts.chuteEnvelope.halfWidth;
  let over = 0;
  let worst = Infinity;
  for (const [x, y, z] of facts.slideChuteInCastleFrame) {
    if (x < roof.minX - reach || x > roof.maxX + reach) continue;
    if (z < roof.minZ - reach || z > roof.maxZ + reach) continue;
    over += 1;
    const gap = y - facts.chuteEnvelope.below - roof.topY;
    if (gap < worst) worst = gap;
  }

  process.stderr.write(
    `  the slide over the castle's roof garden: ${over} chute sample(s) pass over it` +
      `${over === 0 ? ' — this clause asserts nothing on this seed' : `, clearing its ${roof.topY.toFixed(2)} m top by ${worst.toFixed(2)} m at worst`}\n`,
  );

  if (over > 0 && worst < 0) {
    complaints.push(
      `the ginormous slide passes over the castle's roof garden with its trough floor ` +
        `${(-worst).toFixed(2)} m *inside* it — the roof tops out at ${roof.topY.toFixed(2)} m ` +
        `and the chute's underside gets to ${(roof.topY + worst).toFixed(2)} m. Lower what is ` +
        'on that roof, or the ride goes through the pavilion',
    );
  }

  return complaints;
};

/**
 * **The ginormous slide does not go through the castle's corner towers.**
 *
 * Jim rode it and found it clipping through them; this is that, stated as
 * something the park proves on every seed. It fails the build, which is what he
 * asked for.
 *
 * ### Why nothing caught it
 *
 * `slide/plan.ts` cannot use the standard `clearOfPlots` predicate — the
 * castle's plot circle and the ball pit's overlap, so no point between the two
 * satisfies it, and a ride whose whole job is joining them would never solve.
 * It therefore exempts exactly those two plots and re-imposes the castle
 * "precisely, as its actual footprint rectangle".
 *
 * A footprint rectangle does not contain the towers. They stand at
 * `(±outerX, ±outerZ)` — *outside* the rectangle by half a wall thickness — and
 * bulge 2.05–2.45 m further out again. So the exemption was narrow and
 * deliberate exactly as intended, and the thing re-imposed in its place was
 * still missing the one solid the chute passes closest to. Measured on the
 * canonical seed the chute ran **2.02 m inside a tower body**, 87 consecutive
 * samples buried, while every existing invariant stayed green.
 *
 * ### What it measures
 *
 * The built chute against the built towers — both read out of the scene graph,
 * neither taken from the plan. The threshold is the **rider's own envelope**
 * (`CHUTE_ENVELOPE`, derived from the trough's cross-section) rather than
 * `CORRIDOR_RADIUS`, which is the wider margin the generator steers by: a
 * collision test owes the truth about where the trough physically is, not about
 * where the search preferred to keep it.
 *
 * A tower is a solid of revolution, so testing the centre line against
 * `towerRadius + halfWidth` is exact — it is a swept disc in closed form, and
 * strictly better here than firing a ring of probe rays and hoping the gaps
 * between them are small enough to catch a thin obstacle.
 */
const theGinormousSlideMissesTheCastleTowers: Invariant = (facts) => {
  const complaints: string[] = [];
  const chute = facts.slideChute;
  const towers = facts.castleTowers;
  const envelope = facts.chuteEnvelope;

  if (towers.length === 0) {
    complaints.push(
      'no castle towers were found in the built park, so this invariant is ' +
        'measuring nothing — the tower meshes have been renamed or removed',
    );
    return complaints;
  }
  if (chute.length < 2) {
    complaints.push('the ginormous slide has no chute to check against the towers');
    return complaints;
  }

  let worstGap = Infinity;
  let worstTower = '';
  let worstAt: readonly [number, number, number] = chute[0] ?? [0, 0, 0];
  let buried = 0;

  // **Against each turret's own axis, not against a world-Y window.** The
  // castle is drawn leaning 12.44 degrees onto the planet, so a turret's axis
  // is not world `+Y`: on seed 24 the four bodies' feet span 6 m of world `y`
  // between them while all four stand on the same plinth. Asked the old way —
  // plan `hypot` plus `centre.y ± height/2` — this both missed intrusions and
  // invented them. A solid of revolution against a point is exact in closed
  // form, which is why this is still not a ring of probe rays.
  const axis = new Vector3();
  const toPoint = new Vector3();
  const onAxis = new Vector3();
  const here = new Vector3();
  for (const point of chute) {
    const [px, py, pz] = point;
    here.set(px, py, pz);
    for (const tower of towers) {
      axis.set(tower.tipX - tower.footX, tower.tipY - tower.footY, tower.tipZ - tower.footZ);
      const span = axis.length();
      if (span <= 1e-9) continue;
      toPoint.set(px - tower.footX, py - tower.footY, pz - tower.footZ);
      const along = toPoint.dot(axis) / (span * span);
      // The chute is a tube, so it reaches `envelope` beyond its own centre
      // line along the axis too — past that, this tower is simply not there.
      const overhang = Math.max(envelope.above, envelope.below) / span;
      if (along < -overhang || along > 1 + overhang) continue;
      const t = Math.min(Math.max(along, 0), 1);
      // Radius where the two actually meet, so a cone is measured at the height
      // the chute passes it rather than at its widest.
      const radius = tower.radiusBottom + (tower.radiusTop - tower.radiusBottom) * t;
      onAxis
        .set(tower.footX, tower.footY, tower.footZ)
        .addScaledVector(axis, t);
      const gap = onAxis.distanceTo(here) - radius - envelope.halfWidth;
      if (gap < worstGap) {
        worstGap = gap;
        worstTower = tower.name;
        worstAt = point;
      }
      if (gap < 0) buried += 1;
    }
  }

  // `worstGap` stays Infinity only if the chute never shares a height with any
  // tower, which is a clean pass rather than a missing measurement — but it must
  // never reach a message, because Infinity and NaN compare false against every
  // threshold and would make this look green while testing nothing.
  if (Number.isFinite(worstGap) && worstGap < 0) {
    complaints.push(
      `the ginormous slide passes ${(-worstGap).toFixed(2)} m inside ${worstTower} at ` +
        `(${worstAt[0].toFixed(2)}, ${worstAt[1].toFixed(2)}, ${worstAt[2].toFixed(2)}) ` +
        `— ${buried} of ${chute.length} sampled points are inside a tower, and a child ` +
        'rides through solid masonry',
    );
  }

  return complaints;
};

/**
 * **Every trackside camera on the ginormous slide can see the bit of ride it
 * was stood beside, on every seed.**
 *
 * The slide cuts between a chase camera and four trackside ones
 * (`slide/cameras.ts`, and Jim's ruling quoted there). Those four are placed
 * from the **solved route**, so on a procgen ride they land somewhere different
 * every time — and a camera that ends up looking at the back of a tower, buried
 * in a hill, or too shallow to see over the chute's own hand-rail is a stretch
 * of the ride where a child cannot see herself.
 *
 * `check:slide-rider` already rides the canonical seed with a real `Player` and
 * measures her in pixels. This is the other four seeds, and it asks a different
 * question: not *is the rider legible* but *is the camera anywhere sensible*.
 * That split is deliberate — the pixel check is far too slow to run five times,
 * and a placement fault shows up in geometry long before it needs a rider.
 *
 * Five clauses, and the first is the one the brief called for:
 *
 * 1. **Every part of the ride is covered by some camera.** Measured as
 *    arithmetic on the built plan: the spans must start at 0, end at 1, and
 *    meet exactly — no gap where the game has no shot, and no overlap where two
 *    disagree about which is live.
 * 2. **Nothing stands between a camera and the chute it covers**, sampled
 *    across that camera's whole beat against the built chute and the built
 *    castle. This is the clause the measured 50° elevation threshold exists for.
 * 3. **No camera is underground.** A lens below the hills renders dirt.
 * 4. **There is more than one shot.** A plan that collapsed to a single chase
 *    beat would satisfy 1–3 vacuously while quietly undoing the whole feature.
 * 5. **She is not viewed end-on.** Clause 2 asks whether a ray *reaches* her,
 *    which is binary and cannot see a rider who is unoccluded and still only a
 *    head, because the shot has swung round to look straight down her body.
 *    That is what took beat 1 of the canonical seed to 0.13% of frame on
 *    `feat/procgen-on-sphere` while every ray to her was clear. See
 *    `facts.slideTracksideBodyFloor`.
 */
/*
 * **How much of her a trackside eye must be able to show, at the worst moment
 * of its own beat** — `facts.slideTracksideBodyFloor`, which is
 * `slide/cameras.ts`'s `TRACKSIDE_BODY_FLOOR`: the very 0.40% of frame that
 * `check:slide-rider` gates the real ride on, in pixels. The score held to it,
 * `worstBodyShare`, is measured in that unit (see `BODY_SHARE_AT_A_METRE`), so
 * this clause and the gate ask one question at one threshold.
 *
 * It used to be a floor of its own, 0.06, on an angular extent that went as
 * one over the distance — calibrated on one beat of one seed. Once the placer
 * learned that her head hides her from beyond it, that score stopped tracking
 * pixels (park 1's beat 3 scored 0.0182 and read 0.64%), and the floor refused
 * fifteen checked-in parks of sixteen whose pixels were fine, while admitting
 * none the pixels refuse only by luck.
 */

const theSlideTracksideCamerasCanSeeTheRide: Invariant = (facts) => {
  const complaints: string[] = [];
  const spans = facts.slideShotSpans;
  const cameras = facts.slideCameras;

  // Anti-vacuity first, in the tradition of `castleMasonryTopRadius`'s guard: an
  // empty plan must be a complaint, not a silent pass over nothing.
  if (spans.length < 2) {
    complaints.push(
      `the ginormous slide's shot plan has ${spans.length} beat(s) — it is meant to cut ` +
        'between a chase camera and trackside ones, and with fewer than two it cuts nowhere',
    );
    return complaints;
  }
  if (cameras.length === 0) {
    complaints.push(
      'the ginormous slide has no trackside cameras at all, so the chase camera — which ' +
        'shows a rider lying feet-first as a floating head, by construction — is the only ' +
        'view of the whole ride',
    );
    return complaints;
  }

  // 1. The beats tile the ride.
  const first = spans[0];
  const last = spans[spans.length - 1];
  if (first && Math.abs(first.from) > 1e-9) {
    complaints.push(
      `the ginormous slide's first shot starts at ${first.from.toFixed(4)} of the way down ` +
        'rather than at the top — the opening of the ride has no camera',
    );
  }
  if (last && Math.abs(last.to - 1) > 1e-9) {
    complaints.push(
      `the ginormous slide's last shot ends at ${last.to.toFixed(4)} rather than at the ` +
        'bottom — the end of the ride has no camera',
    );
  }
  for (let i = 1; i < spans.length; i += 1) {
    const previous = spans[i - 1];
    const current = spans[i];
    if (!previous || !current) continue;
    const step = current.from - previous.to;
    if (Math.abs(step) > 1e-9) {
      complaints.push(
        `beat ${i - 1} of the ginormous slide ends at ${previous.to.toFixed(4)} and beat ${i} ` +
          `starts at ${current.from.toFixed(4)} — ${step > 0 ? 'a gap where no camera has ' +
          'her' : 'an overlap where two shots each think they are live'}`,
      );
    }
  }

  // 2 and 3. Each camera can see its own beat, and is above the ground.
  for (const camera of cameras) {
    if (camera.samples === 0) {
      complaints.push(
        `the trackside camera on beat ${camera.beat} was never sampled, so its sight line ` +
          'proves nothing',
      );
      continue;
    }
    if (camera.blocked > 0) {
      complaints.push(
        `the trackside camera on beat ${camera.beat}, at (${camera.eye[0].toFixed(1)}, ` +
          `${camera.eye[1].toFixed(1)}, ${camera.eye[2].toFixed(1)}), cannot see the chute ` +
          `for ${camera.blocked} of ${camera.samples} samples across its own beat — the ` +
          'chute or the castle is in the way. If it is the near hand-rail, the elevation ' +
          'in `slide/cameras.ts` is too shallow: the sweep recorded there puts the ' +
          'threshold at 50°',
      );
    }
    // Clear of the grass by at least the chute's own half-width. Taken from the
    // game's built profile rather than invented here, in the spirit of the rule
    // about thresholds: it is a length this ride already has an opinion about,
    // and it is comfortably more than a lens needs to be out of the dirt. The
    // three cameras measure 20.0, 13.8 and 6.7 m on the canonical seed, so this
    // fires on a camera that has genuinely gone into a hill rather than on one
    // that is merely low.
    const air = camera.eye[1] - camera.groundY;
    const needed = facts.chuteEnvelope.halfWidth;
    if (air < needed) {
      complaints.push(
        `the trackside camera on beat ${camera.beat} sits ${air.toFixed(2)} m over the ` +
          `ground against ${needed.toFixed(2)} m needed — it is in the hillside, and ` +
          'renders dirt',
      );
    }

    // 5. She fills enough of the frame. See facts.slideTracksideBodyFloor.
    const floor = facts.slideTracksideBodyFloor;
    if (!Number.isFinite(camera.worstShare) || !Number.isFinite(floor)) {
      complaints.push(
        `the trackside camera on beat ${camera.beat} never measured how much of the rider ` +
          'it can show — every sample was degenerate, so its framing proves nothing',
      );
    } else if (camera.worstShare < floor) {
      complaints.push(
        `the trackside camera on beat ${camera.beat} shows the rider's body at ` +
          `${(camera.worstShare * 100).toFixed(2)}% of the frame at its worst moment, against ` +
          `${(floor * 100).toFixed(2)}% required — it looks ${(camera.worstEndOn * 100).toFixed(0)}% ` +
          'of the way down her own body there, so she is too far off or too end-on for a ' +
          'child watching to see herself',
      );
    }
  }

  // What this actually covered, on every run — a green line that implied more
  // than it measured is how the last agent inherited a false belief about this
  // very placement. `stderr`, because vitest hides `console.log` on a pass.
  process.stderr.write(
    `  seed ${facts.seed}: ${cameras.length} trackside eyes; least of the frame her body fills: ` +
      `${cameras
        .map((c) => `beat ${c.beat} ${(c.worstShare * 100).toFixed(2)}% (${c.worstEndOn.toFixed(2)} end-on)`)
        .join(', ')} of frame — floor ${(facts.slideTracksideBodyFloor * 100).toFixed(2)}%\n`,
  );

  return complaints;
};

/**
 * **The Sky Cruiser fits through the castle it flies into.** (Issue #113.)
 *
 * The other cruiser invariants ask whether the loop *misses* things. This one
 * exists because the loop now deliberately does not: it crosses two curtain
 * walls, and the only thing standing between a child and a wall of stone is
 * that the hole was cut in the right place, at the right height, wide enough,
 * and clear of the towers at either end of the panel.
 *
 * It is measured twice over, on purpose, and the two are not redundant:
 *
 * - the geometric check says *why* — within one panel, this much masonry left
 *   beside the tower, this wide against a car this wide, both openings sharing
 *   a height because the run through the castle is level;
 * - the swept check says *whether* — four rays along the car's own envelope,
 *   fired at **every mesh under the castle's garden root**, naming what they
 *   hit. It knows nothing about walls or towers, so a fixture added to the
 *   castle later is covered from the day it appears.
 *
 * Both are the same functions the boot assert and `check:castle-window` run,
 * so there is one definition of "does the ride fit" and it cannot drift.
 *
 * **This one still passes vacuously on a seed with no crossing** — it asks
 * whether the windows that exist are right, not whether any exist. That the
 * crossing *happens at all* is now a separate and much stronger claim, made by
 * {@link skyCruiserAlwaysFliesThroughTheCastle} below. The two were one
 * invariant for a while and the split matters: "the hole is in the right place"
 * and "there is a hole" fail for completely different reasons, and reading one
 * green as evidence of the other is exactly how a seed shipped an unbroken
 * castle.
 *
 * Proven to have teeth rather than assumed to: shrinking the opening below the
 * car's width, cutting it 3 m from where the route crosses, shoving it into a
 * corner tower and raising it through the battlements each turn this red — and
 * building the wall solid while still declaring the openings is what exposed
 * that the swept check was measuring nothing at all, because a headless park
 * never renders and every `matrixWorld` was still the identity.
 */
const skyCruiserFitsThroughTheCastle: Invariant = (facts) => facts.castlePass.complaints;

/**
 * **A child boarding the ginormous slide is put down on the chute**, not a
 * castle's width from it.
 *
 * The seat, the grown-up and the teleport all position themselves from
 * `SlideRide.pointAt`, and all three are parented alongside the chute so those
 * are the same coordinates. `Building.ts` says so in a comment; this is the
 * part that checks it is still true.
 *
 * It exists because the chute had to move out of the castle's plot group and up
 * to park level — a ride spanning two plots is the park's content, and
 * `check:park` measures everything under an anchor against the radius that
 * anchor promises. Moving the chute alone would have left three riders behind
 * in the castle's frame, each of them floating about 26 m from the trough,
 * while the slide itself still looked perfect from every angle. So they moved
 * together, and this is the assertion that they still travel together.
 *
 * Comparing `pointAt` straight against `pointAt` pushed through the scene graph
 * is the whole test: at park level the group is the identity and the two are
 * the same number. It needs no knowledge of *which* group is correct, so it
 * keeps working if the park is restructured again for some other reason.
 */
const theSlideRiderSitsOnTheChute: Invariant = (facts) => {
  const complaints: string[] = [];
  const { local, world } = facts.slideRiderFrame;

  if (local.length === 0 || local.length !== world.length) {
    complaints.push(
      `the ginormous slide's rider frame was sampled ${local.length} times locally ` +
        `and ${world.length} times in world space — nothing can be concluded`,
    );
    return complaints;
  }

  let worst = 0;
  let worstAt = 0;
  for (let i = 0; i < local.length; i += 1) {
    const a = local[i]!;
    const b = world[i]!;
    const drift = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    if (drift > worst) {
      worst = drift;
      worstAt = i;
    }
  }

  // Millimetres, not zero: these are floating-point transforms of the same
  // number, and the failure this guards against is metres wide.
  if (worst > 0.001) {
    const a = local[worstAt]!;
    const b = world[worstAt]!;
    complaints.push(
      `the ginormous slide's riders would sit ${worst.toFixed(2)} m off the chute — ` +
        `${(worstAt / (local.length - 1) * 100).toFixed(0)}% along, \`pointAt\` gives ` +
        `(${a[0].toFixed(2)}, ${a[1].toFixed(2)}, ${a[2].toFixed(2)}) but the chute is ` +
        `drawn at (${b[0].toFixed(2)}, ${b[1].toFixed(2)}, ${b[2].toFixed(2)}) — the seat, ` +
        'the grown-up and the boarding teleport all read the first of those',
    );
  }

  return complaints;
};

/**
 * **About half the ginormous slide's chute is see-through** (#228).
 *
 * Jim: *"the slide should have a mix of transparent and opaque sections to see
 * the part through it"*, roughly 50/50.
 *
 * #228 asks whoever builds this to say plainly whether it needs an invariant,
 * rather than leaving it unstated. It does, and this is why: the split is a
 * function of the chute's **length**, and the chute's length is procedural. A
 * ride that came out shorter than one band period on some future seed would
 * build an empty see-through mesh and be uniformly opaque again — a feature
 * silently absent on one seed, which is precisely the class of failure this
 * suite exists to catch and the one a reviewer reading the diff cannot.
 *
 * What is **not** asserted here, because it is structural rather than
 * measurable: that the two meshes tile the sweep exactly. `buildChute` is
 * called with a predicate and its negation, so every quad lands in exactly one
 * of the two by construction — there is no arithmetic that could leave a hole
 * in the slide for a test to find. (Checked once by hand on a 61 m probe:
 * 2520 + 2340 = 4860 vertices, exactly a full sweep.)
 *
 * The band is deliberately wide. This is an art decision Jim will tune by
 * looking at it, and an invariant that pinned it to 0.5 would fail the moment
 * he said "a bit more glass" — it is here to catch *absent*, not to police
 * taste.
 */
const theChuteIsHalfSeeThrough: Invariant = (facts) => {
  const { solid, clear } = facts.slideChuteBands;
  const total = solid + clear;

  if (total === 0) {
    return ['the ginormous slide built no chute at all — neither mesh has any geometry'];
  }
  if (clear === 0) {
    return [
      'the ginormous slide is entirely opaque: its see-through mesh has no geometry, ' +
        `against ${solid} vertices of solid chute — issue #228 asked for about half of it ` +
        'to be see-through, and on this seed none of it is',
    ];
  }
  if (solid === 0) {
    return [
      'the ginormous slide is entirely see-through: its solid mesh has no geometry, ' +
        `against ${clear} vertices of clear chute — it is meant to be a mix`,
    ];
  }

  const share = clear / total;
  if (share < 0.35 || share > 0.65) {
    return [
      `the ginormous slide is ${(share * 100).toFixed(0)}% see-through ` +
        `(${clear} clear vertices against ${solid} solid) — issue #228 asked for about ` +
        'half and half, and this is far enough off that the pattern has stopped reading ' +
        'as alternating',
    ];
  }

  return [];
};

/**
 * How tall a child is, standing, in metres.
 *
 * ART_DIRECTION.md §4: the player kid is 2.12 m after the cartoon pass. Stated
 * here rather than imported for the reason {@link CHUTE_HALF_WIDTH} is — and
 * `scripts/check-statue-occlusion.mts` states the same number for the same
 * reason, which is the other place in this repo that asks "can she be seen
 * through something".
 *
 * Unlike {@link CHUTE_HALF_WIDTH}, `PLAYER_RADIUS` **is** added on top wherever
 * this is used: a rider on the chute is contained by the trough, but a child
 * standing in the ball pit is a free body next to a structure, and her shoulder
 * is as able to be inside the chute as her nose.
 */
const RIDER_HEIGHT = 2.12;

/**
 * **A child finishes the ginormous slide in the balls, and not inside the
 * chute she has just come out of.**
 *
 * Jim, having ridden it on 5 August 2026: *"at the bottom of the slide, at the
 * end of the ride, the player appears clipped into the slide, not in the ball
 * pit like they should"*. Both halves were true and both had one cause — the
 * dismount was computed by `planExit()`, which fans bearings out from the pit
 * and has never been told where the chute is (see `slide/landing.ts`).
 *
 * This is the guard that stops it coming back, and it is deliberately written
 * as the **two** things Jim said rather than one: in the pit, *and* clear of
 * the chute. Either alone passes for the wrong reason. A landing far out on
 * the grass is clear of the chute; a landing dead under the mouth is inside the
 * pit.
 *
 * ### Why this measures a column and not a point
 *
 * `finishRide` hands her back `LANDING_DROP` above the balls and lets gravity
 * close the gap, so there is no single height at which she exists. The
 * clearance is taken over the whole column she occupies between being handed
 * back and coming to rest — feet on the balls at the bottom, head at the top of
 * the drop — which is conservative in the only direction that matters.
 *
 * Thresholds come from the built trough (`CHUTE_ENVELOPE`, via
 * `riderClearanceFromChute`) and never from `slide/plan.ts`'s `CORRIDOR_RADIUS`,
 * which is the wider margin the *generator* steers by: measuring against the
 * generator's own target would report a clip half a metre before there is one,
 * and the temptation would then be to loosen the wrong number.
 */
/** How far the ground height the slide's landing claims may be from the floor a ray finds there, metres: float32 and a trimesh's interpolation, a centimetre — not the half metre of the pit's depth. */
const SLIDE_LANDING_FLOOR_TOLERANCE = 0.01;

const theSlideRiderLandsInTheBalls: Invariant = (facts) => {
  const complaints: string[] = [];
  const landing = facts.slideLanding;
  const chute = facts.slideChute;

  // Anti-vacuity, in the tradition of `castleMasonryTopRadius`'s guard: every clause
  // below is a comparison, and a comparison against a missing measurement is a
  // pass that measured nothing.
  if (chute.length === 0) {
    return ['the ginormous slide has no chute, so where it lands cannot be measured'];
  }
  if (
    !Number.isFinite(landing.x) ||
    !Number.isFinite(landing.z) ||
    !Number.isFinite(landing.groundY) ||
    !Number.isFinite(landing.pitRadius)
  ) {
    return [
      'the ginormous slide’s landing could not be measured — ' +
        `spot (${landing.x}, ${landing.z}), ground ${landing.groundY}, ` +
        `pit radius ${landing.pitRadius}`,
    ];
  }

  // 0. **The ground height is the floor under her.** Every clause below is
  //    measured from `landing.groundY`, and it was only ever read back from the
  //    same ray that produced it, so a ground height off by the pit's whole
  //    depth (the terrain's, not the ball pit floor's) passed: 0.518 m wrong
  //    and still green. So the floor is asked again, independently: the first
  //    solid straight down the world's column from a hand over the height
  //    claimed (so a claim too high or a little too low both find the real
  //    floor), and it must be where the height says, to
  //    {@link SLIDE_LANDING_FLOOR_TOLERANCE}.
  const floor = plumbDown(facts, landing.x, landing.groundY + 0.4, landing.z, () => true);
  // flat-ok: two heights of the one plan point, the claimed ground and the floor found under it, not a y difference between columns
  const claimedOff = floor === null ? 0 : Math.abs(floor.y - landing.groundY);
  if (floor === null) {
    complaints.push(
      `nothing solid under ${fmt([landing.x, landing.z])} from 0.4 m over the height the ginormous slide's landing claims ` +
        `(${landing.groundY.toFixed(3)} m) — the ground the clauses below are measured from is not a floor`,
    );
  } else if (claimedOff > SLIDE_LANDING_FLOOR_TOLERANCE) {
    complaints.push(
      `the ginormous slide's landing claims the ground is at ${landing.groundY.toFixed(3)} m at ${fmt([landing.x, landing.z])}, ` +
        `but the first thing under it is '${floor.info.what}' at ${floor.y.toFixed(3)} m — ${claimedOff.toFixed(3)} m off ` +
        `(the ball pit is ${landing.pitRadius} m wide; its floor is not the terrain's height)`,
    );
  }

  // 1. She is in the balls — all of her, not just her centre line.
  const fromPitCentre = Math.hypot(landing.x - landing.pitX, landing.z - landing.pitZ);
  if (fromPitCentre + PLAYER_RADIUS > landing.pitRadius) {
    complaints.push(
      `the ginormous slide puts a child down ${fromPitCentre.toFixed(2)} m from the ball ` +
        `pit’s centre, and she is ${PLAYER_RADIUS} m wide, so she overhangs a pit of ` +
        `radius ${landing.pitRadius} m by ` +
        `${(fromPitCentre + PLAYER_RADIUS - landing.pitRadius).toFixed(2)} m — ` +
        'the ride is supposed to land her in the balls',
    );
  }

  // 2. And she is not inside the thing she just came out of. Measured against
  //    every sample of the built chute, not only its last one: the route wraps
  //    the castle and an earlier stretch passing over the pit would clip her
  //    just as thoroughly as the mouth does.
  let worstGap = Infinity;
  let worstAt = -1;
  for (let i = 0; i < chute.length; i += 1) {
    const [cx, cy, cz] = chute[i]!;
    const gap = riderClearanceFromChute(
      landing.x,
      landing.groundY,
      landing.z,
      // The whole column: the drop she is handed back at, plus her own height.
      LANDING_DROP + RIDER_HEIGHT,
      cx,
      cy,
      cz,
    );
    if (gap < worstGap) {
      worstGap = gap;
      worstAt = i;
    }
  }

  if (!Number.isFinite(worstGap)) {
    // Cannot happen with a non-empty chute, and says so rather than passing if
    // it somehow does. Opposite polarity to `theSlideDoesNotClipTheTowers`'s
    // `Infinity`, where "never came near one" is a genuine pass; here every
    // sample is compared, so an infinity means no comparison happened.
    return ['the ginormous slide’s landing was never compared against the chute'];
  }

  if (worstGap < 0) {
    const [cx, cy, cz] = chute[worstAt]!;
    complaints.push(
      `the ginormous slide leaves a child ${(-worstGap).toFixed(2)} m inside its own chute ` +
        `where it stops: she is put down at (${landing.x.toFixed(2)}, ${landing.z.toFixed(2)}) ` +
        `standing on ${landing.groundY.toFixed(2)} m, and the chute runs through ` +
        `(${cx.toFixed(2)}, ${cy.toFixed(2)}, ${cz.toFixed(2)}) — ` +
        `${((worstAt / (chute.length - 1)) * 100).toFixed(0)}% along the ride`,
    );
  }

  return complaints;
};

/**
 * Air that must separate the ginormous slide from the Sky Cruiser, in metres.
 *
 * Decision 4's rail-over-rail figure. Stated here rather than imported from
 * `slide/plan.ts` for the reason {@link CHUTE_HALF_WIDTH} is: importing the
 * number the generator aimed at would prove only that it can reach its own
 * target, and this file's job is to measure the park that was built.
 */
const CRUISER_AIR_REQUIRED = 5.5;

/**
 * Half-width of the Sky Cruiser's cart, as built: `CART_BODY_WIDTH` is 1.5 m.
 *
 * Stated rather than imported for the same reason as {@link CHUTE_HALF_WIDTH} —
 * and unlike the chute's, this one is a *body* whose width is what sweeps past,
 * so it is the right thing to add to the chute's half-width to ask whether two
 * solids overlap rather than two centre lines.
 */
const CART_HALF_WIDTH = 0.75;

/**
 * **The ginormous slide keeps its air from the Sky Cruiser.**
 *
 * The chute crosses the cruiser's loop shortly after leaving the parapet and
 * passes over the top of it — about 4 m of clearance is the whole reason the
 * route is solvable at all, because at ground level there is roughly 2 m between
 * the castle's east wall and the cruiser and the chute is 3.4 m wide.
 *
 * **This existed only as a throw at module load until 5 August 2026, which is
 * why it is here now.** The slide's height at a point is a function of how far
 * along it that point is *as a fraction of the whole*, and the whole is not
 * known until the route is solved — so the search runs on an assumed length and
 * `planSlide` iterates. That loop used to fall out of its pass limit and use the
 * last route regardless, whose clearance had been checked against a different
 * length's height profile. On seed 11, once #213 moved the cruiser, it built a
 * 64.4 m ride from a search that had verified an 86 m one, and put the chute
 * 1.15 m inside the cruiser's air at a spot the search had checked and passed.
 *
 * The failure mode is what matters here: it surfaced as the **whole park
 * failing to construct**, because a module-load throw takes everything with it,
 * and every other invariant for that seed reported "skipped" rather than
 * "failed". A geometric fact about two rides belongs where a geometric fact
 * about two rides is checked, on every seed, saying which two things are how
 * close.
 *
 * Measured on the built chute against the built coaster curve — neither is the
 * plan either of them was solved from.
 */
const theSlideKeepsItsAirFromTheCruiser: Invariant = (facts) => {
  const chute = facts.slideChute;
  if (chute.length === 0) return ['the ginormous slide has no chute to measure against the cruiser'];

  const cruiser = facts.world.coaster.route;
  let worst = Infinity;
  let worstAt: readonly [number, number, number] | null = null;
  let worstNear: { x: number; y: number; z: number } | null = null;

  for (const point of chute) {
    const near = cruiser.nearestPoint(point[0], point[2]);
    // Only somewhere the two actually overlap in plan view can foul at all.
    // Half the chute plus half the cart's envelope, so it is the solids being
    // compared rather than two centre lines.
    if (Math.hypot(near.x - point[0], near.z - point[2]) > CHUTE_HALF_WIDTH + CART_HALF_WIDTH) {
      continue;
    }
    const vertical = Math.abs(near.y - point[1]);
    if (vertical < worst) {
      worst = vertical;
      worstAt = point;
      worstNear = { x: near.x, y: near.y, z: near.z };
    }
  }

  if (!worstAt || !worstNear || worst >= CRUISER_AIR_REQUIRED) return [];
  return [
    `the ginormous slide passes ${worst.toFixed(2)} m from the Sky Cruiser, against ` +
      `${CRUISER_AIR_REQUIRED} m required — chute at ${fmt([worstAt[0], worstAt[2]])} ` +
      `y ${worstAt[1].toFixed(2)}, cruiser at ${fmt([worstNear.x, worstNear.z])} ` +
      `y ${worstNear.y.toFixed(2)}`,
  ];
};

/**
 * **Every park's Sky Cruiser flies through the castle, not round it.**
 *
 * The family asked for the ride to go *through* the building, and for a while
 * it only usually did. The generator returns the **first** route that fits, not
 * the best one, and nothing was asking it for a crossing — so on one CI seed in
 * five the loop simply closed before it got there, and that child got an
 * ordinary circuit and an unbroken castle. Nothing was broken; nothing had been
 * requested.
 *
 * It is requested now, in two parts, and this invariant is what holds them to
 * it. `coaster/route.ts` declares a {@link RouteInfluence} at the castle, which
 * biases the choice *at the decision point* and does the actual work; and a
 * `satisfies` backstop discards a solved route with no crossing. Measured
 * across these five seeds, the backstop fires **twice** — the weighting is
 * carrying the feature and the backstop is insurance, which is the balance
 * wanted. If this ever goes red the honest first question is which of the two
 * stopped working.
 *
 * **Deliberately measured on the built curve, not on the solver's report.**
 * `route.castleSpan` is re-derived from the finished `CatmullRomCurve3`, which
 * is a rebuild of the plan and not a copy of it — the plan runs about 1.5%
 * short, and treating one as the other already silently cost a window once.
 * Asking the report whether it was satisfied would be asking the generator to
 * mark its own homework.
 *
 * **It does not assert that space was reserved, because none is** (Decision 6).
 * The opening is still cut wherever the route actually crosses; this asserts
 * the crossing happened, never that anything was held open for it.
 */
const skyCruiserAlwaysFliesThroughTheCastle: Invariant = (facts) => {
  const route = facts.world.coaster.route;
  if (route.castleSpan) return [];
  return [
    'the Sky Cruiser never enters the castle on this seed — the loop closed ' +
      'without crossing it, so no windows were cut and the castle is whole. ' +
      'The family asked that the ride always flies through it: check the ' +
      "castle influence's weight and the `satisfies` backstop in coaster/route.ts",
  ];
};

/**
 * The tallest **seated** child the park can build, measured once per fork.
 *
 * Every hair style crossed with every hat, on **real models**, attached the way
 * `WornHat` and `NpcSystem.buildIndividualAvatar` attach them — `hatAnchor.add`
 * at the hat's own natural scale, which is also exactly what the shop
 * catalogue's `model()` hands over. Styles that hide a hat (`hairHidesHat` —
 * mohican's crest) are measured bare, because that is what they render as.
 * Posed through the game's real `applyRidePose('seated')` before measuring,
 * exactly as `Player.animate` and (since 2026-08-23) `NpcCharacter.animate`
 * pose a train rider — a check that re-implements a pose is a check that can
 * pass a pose the game never renders. Guards `TALLEST_CHILD_SEATED_HEIGHT`
 * (`kid.ts`) — see that constant's own note for why sitting on this no-knee
 * rig saves a real but small amount, not half of standing.
 *
 * Lazy rather than at module load, because `createKid` wants the headless
 * canvas shim and that arrives with `buildParkFacts`. ~0.5 s per fork.
 */
let tallestSeatedChildMeasured: { height: number; what: string } | null = null;

function measureTallestSeatedChild(): { height: number; what: string } {
  if (tallestSeatedChildMeasured) return tallestSeatedChildMeasured;
  let height = 0;
  let what = '';
  const pose = (kid: ReturnType<typeof createKid>) =>
    applyRidePose({ root: kid.root, body: kid.body, head: kid.head, ...kid.limbs! }, 0, 0, 'seated');
  for (const style of HAIR_STYLES) {
    const bare = createKid({ hairStyle: style });
    pose(bare);
    const bareTop = visibleTop(bare.root);
    if (bareTop > height) {
      height = bareTop;
      what = `${style}, bare-headed, seated`;
    }
    if (bare.hairHidesHat) continue;
    for (const kind of HAT_KINDS) {
      const kid = createKid({ hairStyle: style });
      kid.hatAnchor.add(anyHat(kind).root);
      kid.setHatWorn(true);
      pose(kid);
      const top = visibleTop(kid.root);
      if (top > height) {
        height = top;
        what = `${style} hair + ${kind} hat, seated`;
      }
    }
  }
  tallestSeatedChildMeasured = { height, what };
  return tallestSeatedChildMeasured;
}

/**
 * **Nothing built over the railway may touch the train — or anyone riding it.**
 *
 * This exists because the constant that was *supposed* to mean that did not.
 * `trainModel.ts` exported `LOCO_TOP_Y`, documented as "the tallest point of the
 * whole train" and "the number anything built over the railway has to clear",
 * and it was the funnel tip — **the locomotive's bodywork, on a train that
 * carries passengers who are taller than the funnel.** A bridge deck derived
 * from it put its soffit at exactly 2.42 m: zero margin for Puffing Percy, and
 * between a quarter and three quarters of a metre *inside* the children behind
 * her. The whole point of PR #220 was to stop clearance being a claim, so the
 * claim now gets measured.
 *
 * Three measurements, all off things that were actually built:
 *
 * 1. **The locomotive's real bodywork**, `visibleTop` on the built car groups
 *    found by name in `world.train.group` — not recomputed from the constants
 *    that positioned them. `LOCO_BODY_TOP_Y` has to cover what is really there.
 *    (The station canopies live in that same group and are deliberately skipped:
 *    they stand beside the line, they do not travel it.)
 * 2. **The tallest child the park can build, seated** — hair × hats, real
 *    models, posed through the game's own `applyRidePose('seated')` — see
 *    {@link measureTallestSeatedChild}. `TALLEST_CHILD_SEATED_HEIGHT` has to
 *    cover it, so adding a taller hat turns this red instead of quietly
 *    lowering a bridge.
 * 3. **Where riders actually are.** Both riders sit now (2026-08-23, Jim,
 *    resolving Decision 8's open question): `ParkTrain.carryPassengers`
 *    folds `applyRidePose('seated')` onto whoever it carries
 *    (`NpcCharacter.animate`), and `ParkTrain.updateRider` seats the player
 *    with her feet on the carriage floor (`CAR_FLOOR_Y`) rather than the
 *    bench — the same reference an NPC rider uses. One rider term, not two.
 *
 * Then `TRAIN_CLEARANCE_Y` — the published number, from `train/clearance.ts` —
 * is checked against that measured worst case. This is `railRaceFliesClear`'s
 * pattern exactly: measure the built thing, compare it against the number the
 * game publishes, and never against the arithmetic that produced it.
 *
 * **Seed-independent by construction**, and kept here rather than in
 * `check:park` on purpose: it costs nothing extra to run on five seeds, and it
 * is the file CLAUDE.md sends anyone changing procgen to. When #116 lands a real
 * deck, the deck's own surfaces get measured against `TRAIN_CLEARANCE_Y` here
 * too — the constant this guards is the one they will be built from.
 */
const railwayClearanceCoversTheTrainAndItsRiders: Invariant = (facts) => {
  const complaints: string[] = [];

  // --- 1. the built locomotive and carriages -------------------------------
  let builtBodyTop = 0;
  let builtBodyWhat = '';
  for (const child of facts.world.train.group.children) {
    const name = child.name;
    if (name !== 'train-locomotive' && !name.startsWith('train-carriage')) continue;
    const top = visibleTop(child);
    if (top > builtBodyTop) {
      builtBodyTop = top;
      builtBodyWhat = name;
    }
  }
  if (builtBodyWhat === '') {
    complaints.push(
      'no locomotive or carriage in the built train group to measure — the car ' +
        'names in trainModel.ts have changed and this invariant is measuring nothing',
    );
    return complaints;
  }
  if (builtBodyTop > LOCO_BODY_TOP_Y) {
    complaints.push(
      `LOCO_BODY_TOP_Y is ${LOCO_BODY_TOP_Y.toFixed(2)} m but the built ` +
        `${builtBodyWhat} reaches ${builtBodyTop.toFixed(2)} m — the constant no ` +
        'longer covers the bodywork it is meant to describe',
    );
  }

  // --- 2. the tallest child the park can build, seated ----------------------
  const child = measureTallestSeatedChild();
  if (child.height > TALLEST_CHILD_SEATED_HEIGHT) {
    complaints.push(
      `TALLEST_CHILD_SEATED_HEIGHT is ${TALLEST_CHILD_SEATED_HEIGHT.toFixed(2)} m ` +
        `but a real ${child.what} measures ${child.height.toFixed(3)} m — raise ` +
        'the constant in kid.ts, because train/clearance.ts sizes a bridge from it',
    );
  }

  // --- 3. does the published clearance cover all of that? -------------------
  //
  // Measured child, not the constant, so a stale constant cannot hide a real
  // rider: this stays honest even if the complaint above is the one that fires.
  // Both riders' feet are on the carriage floor now (see the header), so
  // there is one rider term rather than a `Math.max` across two poses.
  const riderTop = CAR_FLOOR_Y + child.height;
  const sweptTop = Math.max(builtBodyTop, riderTop);
  if (TRAIN_CLEARANCE_Y < sweptTop) {
    const intrusion = sweptTop - TRAIN_CLEARANCE_Y;
    complaints.push(
      `TRAIN_CLEARANCE_Y is ${TRAIN_CLEARANCE_Y.toFixed(2)} m but the train sweeps ` +
        `to ${sweptTop.toFixed(2)} m — anything built to that clearance sits ` +
        `${intrusion.toFixed(2)} m inside it. Worst: ` +
        `built ${builtBodyWhat} ${builtBodyTop.toFixed(2)}, seated rider ` +
        `${riderTop.toFixed(2)} (${child.what})`,
    );
  } else if (TRAIN_CLEARANCE_Y - sweptTop < RIDER_HEADROOM) {
    // Not "is the arithmetic right" — the swept top here is *measured*, so this
    // catches the geometry growing into headroom that the constants still think
    // is there.
    complaints.push(
      `only ${(TRAIN_CLEARANCE_Y - sweptTop).toFixed(2)} m of measured headroom ` +
        `over the train, against the ${RIDER_HEADROOM.toFixed(2)} m ` +
        'train/clearance.ts believes it is leaving',
    );
  }

  // --- 4. every real bridge deck, over the ground it actually stands over ---
  //
  // The promise this file's own header made when #116 was still open: measure
  // the *built* deck, not `BRIDGE_RISE` (which already has `BRIDGE_DECK_DEPTH`,
  // a stated claim rather than a derivation, baked into it) and not
  // `bridge.deckY` restated — the mesh's own lowest visible vertex, the same
  // way builtBodyTop above is the locomotive's.
  //
  // The ground reference is the *route's own* Y at the crossing — the same
  // "ground under the track" `check-park.mts`'s invariant 2 calls `hit.rail`
  // — never the ground sampler. A station platform is a solid too, and the
  // sampler's "highest surface within a step" rule happily answers
  // with a *platform's* height for a crossing that merely stands near one:
  // measured live, a crossing 3.6 m from a station read 0.58 m of phantom
  // extra ground, understating real clearance by exactly that much (issue
  // #116). The route was solved against the same terrain the deck's own
  // height is built from, so it is ground either way — just never a
  // platform's.
  const clearancePoint = new Vector3();
  for (const crossing of facts.world.train.crossings) {
    // Every crossing carries a bridge now — the level fallback died with
    // the tier (2 Sep 2026), so nothing is skipped here.
    // The same name `bridges.ts` builds this crossing's own group under —
    // one owner (the crossing's own `railDistance`) for both.
    const bridge = facts.world.train.bridges.find((b) =>
      b.deckCovers(crossing.x, crossing.z),
    );
    if (!bridge) {
      complaints.push(
        `the crossing at (${fmt([crossing.x, crossing.z])}) has no built bridge deck to measure`,
      );
      continue;
    }
    const route = facts.world.train.route;
    route.pointAt(route.distanceNear(crossing.x, crossing.z), clearancePoint);
    const groundY = clearancePoint.y;
    // **The soffit where it binds, asked of the arch itself.**
    //
    // This used to read `new Box3().setFromObject(deckMesh).min.y` off the
    // invisible `deck` marker, a plate lying flat in world `y` sat at
    // `soffitCrownY − ARCH_CROWN_DIP` — the marker was placed at the binding
    // height precisely so that one world number stood for the tightest point
    // of the arch rather than its roomiest. That worked while a bridge was
    // flat in world `y`. It cannot survive a bridge that leans with the
    // planet (issue #635), and leaning the marker is worse still, because
    // `Box3.min.y` of a tilted plate is its low corner rather than its
    // underside.
    //
    // So ask `Bridge.soffitYAt` — built from the same `soffitRiseAt` and
    // `tangentY` the shell is drawn from — and ask it at the **worst point
    // across the train's own swept width**, which is what the marker's
    // `ARCH_CROWN_DIP` offset was standing in for. This is the real arch
    // profile rather than a constant approximating it, so it is strictly the
    // more honest reading of the same question.
    // Copied out to plain numbers: `TrainRoute` hands back a shared scratch
    // vector, and `soffitYAt` below projects through the bridge's own frame.
    const railTangent = route.tangentAt(route.distanceNear(crossing.x, crossing.z));
    const tangentX = railTangent.x;
    const tangentZ = railTangent.z;
    let soffit = Infinity;
    let sampled = 0;
    for (let lateral = -TRACK_CLEARANCE; lateral <= TRACK_CLEARANCE + 1e-9; lateral += 0.1) {
      const here = bridge.soffitYAt(
        crossing.x - tangentZ * lateral,
        crossing.z + tangentX * lateral,
      );
      if (here === null) continue;
      sampled += 1;
      soffit = Math.min(soffit, here);
    }
    if (sampled === 0) {
      complaints.push(
        `the bridge at (${fmt([crossing.x, crossing.z])}) reports no tunnel soffit anywhere ` +
          `across the train's swept width — there is nothing here to measure the clearance ` +
          'against, so this crossing was about to pass vacuously',
      );
      continue;
    }
    const clearance = soffit - groundY;
    if (clearance < TRAIN_CLEARANCE_Y) {
      complaints.push(
        `the bridge deck at (${fmt([crossing.x, crossing.z])}) leaves only ` +
          `${clearance.toFixed(2)} m under its own built soffit, against the ` +
          `${TRAIN_CLEARANCE_Y.toFixed(2)} m the train and its riders sweep to`,
      );
    }
  }

  return complaints;
};

/**
 * Every railway crossing's bridge is genuinely walkable and genuinely
 * reachable (issue #116, Decision 8) — measured against the real, built
 * bridge and the real nav lattice, never against the plan that placed
 * either.
 *
 * Three questions, in the order a child would meet them:
 *
 * 1. **Does a route from the entrance actually reach the deck?** The exact
 *    question `check:park`'s invariant 1 asks of every attraction, asked
 *    here of every bridge, at the deck's own height (`reachableFromEntrance`'s
 *    `goalY` — a ground-level probe would find nothing there at all, which
 *    is the whole point of a bridge over a level crossing).
 * 2. **Is the deck itself standable**, at the height a walker on it really
 *    stands at? A ground-level probe passing here would prove nothing: it
 *    is exactly the question a level crossing's own probe used to ask, and
 *    exactly what this feature retired.
 * 3. **Is each ramp standable partway down its own slope?** — proving the
 *    climb itself is walkable, not just its two ends, which is where
 *    #116's own ramp-flank guard rails (since removed) once wedged a
 *    routable edge without ever touching the deck or the ground.
 */
/**
 * **The masonry a bridge really builds leaves the train its air — measured by
 * firing rays up at it from the rail, not by reading a marker.**
 *
 * The sibling invariant above asks `Bridge.soffitYAt` — the arch the game
 * *means* to build. That is a claim about the drawn masonry, not a reading of
 * it: the bridge is one model authored in Blender and bent onto the crossing
 * (`bridgeDeform.ts`), its voussoir ring, coping and coursing cut into its one
 * surface, and a stone that came out of the bend hanging a little too far into
 * the opening would be invisible to a check that reads the arch's formula.
 *
 * So this asks the geometry instead. From under the rail, at points across the
 * train's own swept width, it fires a ray **straight up** and looks at what it
 * hits first. That first hit is the real underside of the bridge at that point —
 * arch barrel, spandrel, or a voussoir that should not be there. If it is
 * lower than `TRAIN_CLEARANCE_Y` over the ground, the train hits it.
 *
 * The ray is the technique CLAUDE.md records from the hood-face bug, used the
 * other way round: there, casting a ray in from outside proved a mesh was never
 * being drawn. Here it proves what is really overhead, on a mesh nobody can
 * measure by reading, and it is the only kind of check that could have caught
 * the wedge of daylight and the bars-across-the-tunnel that this geometry has
 * already produced twice while looking correct in code.
 *
 * Jim's own acceptance test for the redesign was one sentence — *"there should
 * be just a bridge with nothing clipping inside it"* — and this is the half of
 * it that points at the tunnel.
 */
const nothingHangsIntoTheTunnel: Invariant = (facts) => {
  const complaints: string[] = [];
  const raycaster = new Raycaster();
  const from = new Vector3();
  const here = new Vector3();
  const ahead = new Vector3();
  const up = new Vector3(0, 1, 0);
  let bridgesTested = 0;

  const route = facts.world.train.route;

  for (const crossing of facts.world.train.crossings) {
    const group = facts.world.train.group.getObjectByName(
      `bridge-${crossing.railDistance.toFixed(1)}`,
    );
    if (!group) continue;
    bridgesTested += 1;

    let worst = Infinity;
    let worstAt = '';
    const centre = route.distanceNear(crossing.x, crossing.z);
    // Along the rail, through the whole tunnel and a stride past each mouth,
    // so a stone hung just inside a mouth is inside the sampled range.
    for (let d = -4.0; d <= 4.0 + 1e-6; d += 0.4) {
      route.pointAt(centre + d, here);
      route.pointAt(centre + d + 0.1, ahead);
      let tx = ahead.x - here.x;
      let tz = ahead.z - here.z;
      const norm = Math.hypot(tx, tz) || 1;
      tx /= norm;
      tz /= norm;
      // Across the train's own swept half-width — the same `TRACK_CLEARANCE`
      // the rest of this file measures rail clearance with, never a figure of
      // this invariant's own.
      for (let across = -TRACK_CLEARANCE; across <= TRACK_CLEARANCE + 1e-6; across += 0.325) {
        const x = here.x + -tz * across;
        const z = here.z + tx * across;
        const ground = here.y;
        from.set(x, ground + 0.05, z);
        raycaster.set(from, up);
        raycaster.far = 40;
        const hits = raycaster.intersectObject(group, true);
        // `deck` is the invisible marker, and `intersectObject` does not care
        // about `.visible` — skipping it is the whole point of measuring the
        // drawn stone instead of the claim.
        const hit = hits.find((candidate) => candidate.object.name !== 'deck');
        if (!hit) continue;
        const air = hit.point.y - ground;
        if (air < worst) {
          worst = air;
          worstAt = `${hit.object.name || 'unnamed mesh'} at (${fmt([x, z])})`;
        }
      }
    }

    if (worst === Infinity) {
      complaints.push(
        `no bridge masonry at all overhead anywhere along the rail under ` +
          `bridge-${crossing.railDistance.toFixed(1)} — a ray fired up from the ` +
          'track hit nothing, so either the bridge is not over its own crossing ' +
          'or this invariant is measuring the wrong group',
      );
      continue;
    }
    if (worst < TRAIN_CLEARANCE_Y) {
      complaints.push(
        `bridge-${crossing.railDistance.toFixed(1)} leaves only ${worst.toFixed(2)} m ` +
          `of air over the rail against the ${TRAIN_CLEARANCE_Y.toFixed(2)} m the train ` +
          `and its riders sweep to — lowest built stone is ${worstAt}`,
      );
    }
  }

  if (bridgesTested === 0) {
    complaints.push(
      'no bridge was tested — every crossing on this seed fell back to a level ' +
        'crossing, or the built group names have changed, so this invariant proved nothing',
    );
  }

  return complaints;
};

/**
 * **A child can walk between any two fairy poles.**
 *
 * The claims registry never refuses a feature for its *own* claims, so a pole
 * on one path run could stand on a pole of the run that meets it. Seed 208
 * drew `fairy-pole-39` and `fairy-pole-58` 0.032 m apart — two posts through
 * each other — and pairs at 0.087, 0.204 and 0.291 m on the same park; it was
 * found by `check:coplanar` through the two knobs z-fighting, not by anything
 * that asked about the poles. Measured off the drawn meshes: each pole's
 * centre, with the separation taken across the pair's own mean axis so a
 * height difference on sloping ground cannot pass for a gap. The bar is the
 * game's — two pole radii plus `WALKABLE_GAP` — not the generator's.
 */
const fairyPolesStandWalkablyApart: Invariant = (facts) => {
  const complaints: string[] = [];
  const poles = facts.fairyLights.polesDrawn;
  const need = facts.fairyLights.poleRadius * 2 + WALKABLE_GAP;
  let worst = Infinity;
  for (let i = 0; i < poles.length; i += 1) {
    for (let j = i + 1; j < poles.length; j += 1) {
      const a = poles[i]!;
      const b = poles[j]!;
      const up = a.up.clone().add(b.up).normalize();
      const d = b.at.clone().sub(a.at);
      d.addScaledVector(up, -d.dot(up));
      const gap = d.length();
      worst = Math.min(worst, gap);
      if (gap < need - 1e-3) {
        complaints.push(
          `${a.name} and ${b.name} stand ${gap.toFixed(3)} m apart at (${fmt([a.at.x, a.at.z])}) — ` +
            `a child needs ${need.toFixed(2)} m (two pole radii plus WALKABLE_GAP) to pass between them`,
        );
      }
    }
  }
  // **And none on a bridge** — deck or parapet. The deck's paving is the
  // bridge's own, not a drawn path sample, so a pole there read as standing
  // well off the path (seed 11, `fairy-pole-88`, on the walkway at 11 m along
  // the (1.5, -31.6) crossing). Measured against the *built* bridge's own
  // `covers`, not the planner's footprint.
  for (const pole of poles) {
    for (const bridge of facts.world.train.bridges) {
      if (!bridge.covers(pole.at.x, pole.at.z)) continue;
      complaints.push(`${pole.name} stands on a bridge at (${fmt([pole.at.x, pole.at.z])})`);
      break;
    }
  }
  if (poles.length < 2) {
    complaints.push(`only ${poles.length} fairy pole(s) drawn — this spacing check measured nothing`);
  }
  process.stderr.write(
    `[fairy spacing] ${poles.length} poles, closest pair ${worst.toFixed(3)} m against ${need.toFixed(2)} m\n`,
  );
  return complaints;
};

/**
 * **No fairy-light string doubles back through its neighbour.**
 *
 * Two strings tied to one post must have parted before they leave the wood.
 * Seed 15 at its recorded restart hung `fairy-string-59` 14.5 m out to a pole
 * and `fairy-string-60` straight back again, 15.9° apart, and the two tubes ran
 * through each other for 18 cm beyond the post — one string drawn twice over
 * one stretch, found by `check:coplanar` because their facets shared a plane.
 * The same fold stood on seeds 3 and 4 at 0.8°, 2.6° and 5.9°, unreported
 * only because those facets happened not to line up.
 *
 * Measured off the drawn cables: every pair of `fairy-string-*` tubes with an
 * end in common is walked out from that end along each tube's own swept path,
 * and the distance at which their centrelines are first more than two cable
 * radii apart — the tubes no longer intersecting — must be inside the post,
 * whose drawn top radius is the bar. Both radii come off the drawn geometry.
 */
const fairyStringsNeverDoubleBack: Invariant = (facts) => {
  const complaints: string[] = [];
  const { stringsDrawn, cableRadius, postTopRadius } = facts.fairyLights;
  const step = 0.002;
  const ends = stringsDrawn.map((string) => {
    const length = string.path.getLength();
    // `s` metres along the drawn cable, from its start or from its end.
    const at = (s: number, fromEnd: boolean): Vector3 => {
      const u = Math.min(1, s / length);
      return string.path.getPointAt(fromEnd ? 1 - u : u, new Vector3()).applyMatrix4(string.matrixWorld);
    };
    return { name: string.name, length, at };
  });
  let ties = 0;
  let worst = 0;
  let worstName = '';
  for (let i = 0; i < ends.length; i += 1) {
    for (let j = i + 1; j < ends.length; j += 1) {
      const a = ends[i]!;
      const b = ends[j]!;
      for (const aFromEnd of [false, true]) {
        for (const bFromEnd of [false, true]) {
          if (a.at(0, aFromEnd).distanceTo(b.at(0, bFromEnd)) > 1e-4) continue;
          ties += 1;
          const reach = Math.min(a.length, b.length);
          let together = reach;
          for (let s = step; s <= reach; s += step) {
            if (a.at(s, aFromEnd).distanceTo(b.at(s, bFromEnd)) > cableRadius * 2) {
              together = s;
              break;
            }
          }
          if (together > worst) {
            worst = together;
            worstName = `${a.name}/${b.name}`;
          }
          if (together > postTopRadius) {
            const tie = a.at(0, aFromEnd);
            complaints.push(
              `${a.name} and ${b.name} leave their shared pole at (${fmt([tie.x, tie.z])}) running through ` +
                `each other for ${together.toFixed(3)} m — past the post's ${postTopRadius.toFixed(3)} m, so one ` +
                `string is drawn back over the other's stretch`,
            );
          }
        }
      }
    }
  }
  if (stringsDrawn.length >= 2 && ties === 0) {
    complaints.push(`${stringsDrawn.length} fairy strings drawn but no two share a pole — this measured nothing`);
  }
  process.stderr.write(
    `[fairy folds] ${ties} shared ties measured across ${stringsDrawn.length} strings; longest run together ` +
      `${worst.toFixed(3)} m (${worstName || 'none'}) against the post's ${postTopRadius.toFixed(3)} m\n`,
  );
  return complaints;
};

/**
 * **Every bridge is one closed piece of masonry, bent without a fold.**
 *
 * Jim, 7 Dec 2026: one bridge model, authored once (`src/art/models/bridgeShell.ts`)
 * and bent by the game onto every crossing (`bridgeDeform.ts`) — and the old
 * bridge's fault was *"a mess of intersecting solids that only renders
 * correctly due to z-buffer"*. So, of the bridge actually built here:
 *
 * - **one piece** — every triangle reachable from every other across a shared
 *   edge, so nothing of it is a second solid overlapping the first;
 * - **closed** — every edge, welded at half a millimetre, shared by exactly
 *   two triangles: no hole to see daylight or the inside through, and no edge
 *   three faces meet at;
 * - **unfolded** — no drawn face turned over against the bend's own surface
 *   there (`measureBentShell`). A fold turns a face inside out, which
 *   the toon material culls; it is how a continuous bend of a closed model can
 *   still go wrong — a flat face spanning a crease in the bend is carried as a
 *   chord, which is why the model carries an edge loop on every crease
 *   (`bendSeams`). Before it did, this read one fold on seed 5: a 5 cm
 *   chamfer strip spanning the ramp's start, 96° off the bend's surface.
 *
 * **The instrument is controlled on every run**: the same measurement of a
 * copy of the first bridge with one face turned over must read one fold, and
 * of a copy with one face taken away must read three open edges — or this
 * says so, because a reading of zero from an instrument that cannot see is
 * the oldest failure in this file.
 */
const everyBridgeIsOneClosedShell: Invariant = (facts) => {
  const complaints: string[] = [];
  const { crossings, bridges } = facts.world.train;
  const modelPosition = bridgeShellModel(stones()).getAttribute('position');
  let measured = 0;
  let triangles = 0;
  let worstCos = 1;
  for (let k = 0; k < crossings.length; k += 1) {
    const crossing = crossings[k] as (typeof crossings)[number];
    const bridge = bridges[k];
    const name = `bridge-${crossing.railDistance.toFixed(1)}`;
    const shell = facts.world.train.group.getObjectByName(name)?.getObjectByName('shell');
    if (!(shell instanceof Mesh) || !bridge) {
      complaints.push(`${name}: no drawn 'shell' mesh or no bridge built — this measured nothing there`);
      continue;
    }
    const position = shell.geometry.getAttribute('position');
    const index = shell.geometry.getIndex();
    if (!position || !index || !modelPosition || position.count !== modelPosition.count) {
      complaints.push(`${name}: its shell is not the bridge model bent (${position?.count ?? 0} points against the model's ${modelPosition?.count ?? 0})`);
      continue;
    }
    measured += 1;
    const indices = Array.from(index.array as ArrayLike<number>);
    triangles += indices.length / 3;
    const reading = measureBentShell(position, indices, modelPosition, bridge.bend);
    worstCos = Math.min(worstCos, reading.worstCos);
    if (reading.pieces !== 1 || reading.open > 0 || reading.crowded > 0 || reading.folded > 0) {
      complaints.push(
        `${name}: ${reading.pieces} piece(s), ${reading.open} open edge(s), ${reading.crowded} edge(s) shared by more than two faces, ` +
          `${reading.folded} folded face(s)${reading.firstFold ? ` (first at ${reading.firstFold})` : ''} — of ${indices.length / 3} triangles. ` +
          'The bent bridge must be one closed, unfolded shell.',
      );
    }

    if (measured === 1) {
      const control = controlTheShellInstrument(position, indices, modelPosition, bridge.bend);
      if (!control.passed) complaints.push(`${name}: ${control.report} — the shell instrument failed its controls, and its readings prove nothing.`);
      process.stderr.write(`[bridge shell] controls on ${name}: ${control.report}\n`);
    }
  }
  if (crossings.length > 0 && measured === 0) {
    complaints.push(`${crossings.length} crossing(s) and not one bent bridge measured — this proved nothing`);
  }
  process.stderr.write(
    `[bridge shell] ${measured} of ${crossings.length} bridge(s) measured, ${triangles} triangles; least cosine of a face to the bend's surface ${worstCos.toFixed(3)}\n`,
  );
  return complaints;
};

/**
 * **You cannot see through a bridge's parapet.** Issue #489.
 *
 * Jim, 3 September 2026, standing on one: *"bridges have a hole in them and
 * their near side, above the arch where some of the wall is missing"*. The
 * coursed outer face was clamped to the height of the ROAD's crown while the
 * wall carried on up to the parapet top, `PARAPET_HEIGHT + PARAPET_CROWN_LIFT`
 * higher — a 1.17 m band with no outer face on it, on every bridge of every
 * seed. The inner face and the `wallTop` cap were drawn full height and are
 * single-sided, so the camera looked straight through to the grass beyond.
 *
 * **Why a ray and not an arithmetic check.** Nothing derives the drawn face
 * from the wall it is meant to be facing — they are two lists of vertices kept
 * together on purpose — so the only honest question is the player's own: point
 * a camera at the wall and see whether stone stops it. A check that recomputed
 * the course levels would have agreed with the bug, because the bug *was* the
 * course levels.
 *
 * **Its control is built in, and is the reason it cannot pass vacuously.**
 * Each sample fires two rays: one inward at the outer face, one outward from
 * over the roadway at the same wall's inner face. Only samples whose inner ray
 * hits — proof there is masonry at that height — are judged at all. A ray at
 * the wrong height, on the wrong ring or along the wrong normal misses both,
 * and is counted as untested rather than as a pass. The count of judged samples
 * is announced on every run, so "it tested nothing" cannot look like "it found
 * nothing".
 *
 * Two things it deliberately does not flag, both taken from the game rather
 * than from a figure of its own:
 *
 * - Rings below `bridges.ts`'s `PARAPET_GONE_HUMP` (`ParkFacts`'s
 *   `expected: false`), where `parapetHeightFor` removes the wall on purpose
 *   so a wing wall does not sever the path junction a ramp foot lands in.
 * - Ring points themselves. The wall is drawn as chords between rings while the
 *   ring points sit on the arc, so a ray aimed at a ring along its own normal
 *   passes outside both chords and reports a hole in solid stone — the same
 *   fact `ShellGeometry.planEdge` exists for. Samples are taken at the middle
 *   of each face. Measured, probing at rings invented see-through on 9 of 23
 *   bridges and all of it vanished at face middles.
 */
const noBridgeParapetCanBeSeenThrough: Invariant = (facts) => {
  const complaints: string[] = [];
  const raycaster = new Raycaster();
  const from = new Vector3();
  const direction = new Vector3();

  /** How far outside the masonry the probing ray starts. */
  const STANDOFF = 3.0;
  /** How far in over the roadway the control ray starts. */
  const INNER_STANDOFF = 1.2;
  const HIT_SLACK = 0.25;
  const PROBE_STEP = 0.05;
  /**
   * **How far below the wall top to probe — the wall's own height, from the
   * game, never a number typed here.**
   *
   * This was a bare `1.5`, and `PARAPET_HEIGHT + PARAPET_CROWN_LIFT` is
   * **1.17**: it probed 0.33 m *below the bottom of the wall it was probing*,
   * into the spandrel and deck edge underneath — which this clause is not
   * about, and which is drawn by different code.
   *
   * It survived only because the old, world-`y` bridge happened to put solid
   * geometry in that band. Bending the bridge moved it, and all ten of the
   * regressions that appeared were in the overshoot: measured across the five
   * failing seeds, **every reported hole sat at drop 1.38-1.48 m and every one
   * was below the wall's own height**, while at or above the wall bottom there
   * were **0 misses in 32,292 judged samples**.
   *
   * The frame hypothesis the previous lane could not settle is **disproved** by
   * the same run: re-probing every sample with the drop taken along the local
   * up and the normal projected into that point's own horizontal plane gives
   * `world MISS / local HIT` of **0** on four seeds and 1 of 10,856 on the
   * fifth. The lean was never the mechanism. (`scripts/diag-parapet-frame.mts`.)
   */
  const PROBE_BOTTOM = facts.maxParapetHeight;

  const groups = new Map<string, Object3D>();
  for (const crossing of facts.world.train.crossings) {
    // #493 skipped `fallbackCrossings` here — the crossings that carried no
    // bridge because the planner had fallen back to a level crossing. That tier
    // is deleted (2 Sep 2026): every crossing carries a bridge or the build
    // throws, so there is nothing left to excuse and the exemption is gone
    // rather than reinstated under a new name.
    const name = `bridge-${crossing.railDistance.toFixed(1)}`;
    const group = facts.world.train.group.getObjectByName(name);
    if (group) groups.set(name, group);
  }

  const rings = facts.bridgeParapetRings;
  let judged = 0;
  /** Which bridges actually contributed a judged sample — not which exist. */
  const covered = new Set<string>();
  const seeThrough = new Map<string, { count: number; worst: number; at: string }>();

  for (let i = 0; i + 1 < rings.length; i += 1) {
    const a = rings[i] as (typeof rings)[number];
    // `parkFacts` writes side 0 then side 1 for each ring, so one flank's face
    // joins entries **two** apart — same parity, therefore same side — and a
    // differing bridge name is what marks the end of a bridge's run.
    const next = rings[i + 2] as (typeof rings)[number] | undefined;
    if (!next || next.bridge !== a.bridge) continue;
    if (!a.expected || !next.expected) continue;
    const group = groups.get(a.bridge);
    if (!group) continue;

    // The middle of the face between this ring and the next on the same flank,
    // **in the wall's own frame**. The wall stands along the planet's up from
    // the road (`bridgeDeform.ts`, #891): out at the bridges it leans 15° off
    // the world's y, and probed down the world's y from over its foot, the top
    // half-metre of the outer face was up to 0.30 m in from where the ray
    // stopped looking (seed 3: 2262 "see-through" samples on a wall that is
    // there). So each face middle is probed down along up from its drawn top,
    // across the wall square to up. With up the world's y this is the old probe.
    //
    // Where a coping begins or ends between the two rings, the face tops out
    // at the wall, not the coping (the coping's end face hangs from the coped
    // ring's corner): its middle is probed from the wall's top. Averaging in
    // the coping put the first two samples over the uncoped half, where the
    // control ray, no longer exactly parallel to the coping's end face once
    // the wall leans, clipped that face and judged them (seeds 0 and 1: 4
    // "see-through" samples each, 0.03-0.08 m below a top that is not there).
    const step = a.coped !== next.coped;
    const outerTop = new Vector3(...(step ? a.outerWallTop : a.outerTop))
      .add(new Vector3(...(step ? next.outerWallTop : next.outerTop)))
      .multiplyScalar(0.5);
    const innerTop = new Vector3(...(step ? a.innerWallTop : a.innerTop))
      .add(new Vector3(...(step ? next.innerWallTop : next.innerTop)))
      .multiplyScalar(0.5);
    const wallUp = upAt(outerTop.x, outerTop.y, outerTop.z, new Vector3());
    const across = outerTop.clone().sub(innerTop);
    across.addScaledVector(wallUp, -across.dot(wallUp));
    const norm = across.length();
    if (norm < 1e-6) continue;
    across.divideScalar(norm);
    const ox = outerTop.x;
    const oz = outerTop.z;
    // **Down to this wall's own foot, the road bed, and no further** — the
    // reason PROBE_BOTTOM is the wall's height and not a typed number, taken
    // to the face: at a ramp's toe the wall is a stub (0.13 m over the bed on
    // seed 1's), and 1.17 m down from its top is a metre into the buried
    // masonry under the road, which this clause is not about. There the stone
    // under the bed is carried along the world's y while the wall leans
    // (`bridgeDeform.ts`), and the probe read 1-2 "holes" 1.03-1.13 m down on
    // seeds 1, 3, 4, 9 and 12, all at toes, all under the bed. A full-height
    // wall stands PROBE_BOTTOM + BRIDGE_ROAD_BED_DROP (1.23 m) over its bed, so
    // everywhere else the probe is as deep as it was: the judged count fell
    // ~100 of ~12,380 per seed, the toes' samples and no more.
    const outerBed = new Vector3(...a.outerBed).add(new Vector3(...next.outerBed)).multiplyScalar(0.5);
    const footDrop = Math.min(PROBE_BOTTOM, outerTop.clone().sub(outerBed).dot(wallUp));

    const faceHit = (): boolean =>
      raycaster
        .intersectObject(group, true)
        .some((candidate) => candidate.object.name !== 'deck');

    let runFrom: number | null = null;
    let runTo = 0;
    const closeRun = (): void => {
      if (runFrom === null) return;
      const band = runTo - runFrom + PROBE_STEP;
      const found = seeThrough.get(a.bridge) ?? { count: 0, worst: 0, at: '' };
      if (band > found.worst) {
        found.worst = band;
        found.at = `(${ox.toFixed(1)}, ${oz.toFixed(1)}), ${runFrom.toFixed(2)}–${runTo.toFixed(2)} m below the top`;
      }
      seeThrough.set(a.bridge, found);
      runFrom = null;
    };

    for (let drop = 0.03; drop <= footDrop + 1e-9; drop += PROBE_STEP) {
      // The control: is there any wall here at all?
      direction.copy(across);
      from.copy(innerTop).addScaledVector(wallUp, -drop).addScaledVector(across, -INNER_STANDOFF);
      raycaster.set(from, direction);
      raycaster.far = INNER_STANDOFF + norm + HIT_SLACK;
      if (!faceHit()) {
        closeRun();
        continue;
      }

      // The probe: can it be seen through?
      direction.copy(across).negate();
      from.copy(outerTop).addScaledVector(wallUp, -drop).addScaledVector(across, STANDOFF);
      raycaster.set(from, direction);
      raycaster.far = STANDOFF + HIT_SLACK;
      judged += 1;
      covered.add(a.bridge);
      if (faceHit()) {
        closeRun();
        continue;
      }
      const found = seeThrough.get(a.bridge) ?? { count: 0, worst: 0, at: '' };
      found.count += 1;
      seeThrough.set(a.bridge, found);
      if (runFrom === null) runFrom = drop;
      runTo = drop;
    }
    closeRun();
  }

  for (const [bridge, found] of seeThrough) {
    complaints.push(
      `${bridge}: ${found.count} places on its parapet have masonry at that height ` +
        `but no outer face on it — you see straight through the wall to the park ` +
        `beyond. Worst run ${found.worst.toFixed(2)} m at ${found.at}. The drawn ` +
        'outer face must reach the top of the wall it is facing (#489).',
    );
  }

  // A green line that implies cover it does not give is how the next agent
  // inherits a false belief — stderr, because vitest hides console output from
  // passing tests, which is exactly the run this note exists for.
  if (judged === 0) {
    complaints.push(
      'no bridge parapet was probed — every crossing on this seed fell back to a ' +
        'level crossing, or the built mesh names have changed, so this asserts nothing',
    );
  } else {
    // **`covered.size`, never `groups.size`.** The first is how many bridges
    // this actually judged a sample on; the second is how many exist. Reporting
    // the second means losing cover on *some* bridges — a renamed mesh on one,
    // a flank whose rings all read as tapered — says nothing at all, because
    // only total-zero trips the clause above. Naming the uncovered ones is the
    // difference between a note that can warn you and one that cannot.
    const missing = [...groups.keys()].filter((name) => !covered.has(name));
    process.stderr.write(
      `noBridgeParapetCanBeSeenThrough: judged ${judged} samples across ` +
        `${covered.size} of ${groups.size} bridge(s) on seed ${facts.seed}` +
        (missing.length > 0
          ? ` — NO SAMPLE JUDGED on ${missing.join(', ')}, which this run therefore asserts nothing about`
          : '') +
        `\n`,
    );
  }

  return complaints;
};

const everyBridgeIsWalkableAndReachable: Invariant = (facts) => {
  const complaints: string[] = [];
  // The *tallest* bridge surface over `(x, z)`, never "the crossing's own
  // bridge" alone — two crossings close enough together can have one
  // bridge's ramp and a neighbour's much taller deck both genuinely cover
  // the same point (`bridges.ts`'s own `bridgeHeightAt` exists for exactly
  // this and every other caller uses it; this probe reimplements the same
  // rule locally rather than importing a module that reaches `paths.ts`
  // into a seed-sensitive test file — see this file's own header on static
  // imports). Asking the wrong bridge for its height here reproduced the
  // exact bug `bridgeHeightAt` was written to fix, just inside the checker
  // instead of the game.
  const heightAt = (x: number, z: number): number | null => {
    let best: number | null = null;
    for (const bridge of facts.world.train.bridges) {
      if (!bridge.covers(x, z)) continue;
      const height = bridge.heightAt(x, z);
      if (best === null || height > best) best = height;
    }
    return best;
  };
  const standableAt = (x: number, z: number, height: number): boolean => standableOn(facts, x, height, z);

  for (const crossing of facts.world.train.crossings) {
    const bridge = facts.world.train.bridges.find((b) => b.deckCovers(crossing.x, crossing.z));
    if (!bridge) continue; // reported by railwayClearanceCoversTheTrainAndItsRiders above
    const deckHeight = heightAt(crossing.x, crossing.z) ?? bridge.deckY;
    // The bridge follows the drawn path's own centreline through the
    // crossing (its recorded spine — see `crossings.ts`), so every walk in
    // here follows the same line: a straight march along `pathDir` would
    // walk off the flank of a curved bridge mid-hump and read the drop off
    // its own side as "a step too tall". On a crossing with no spine (the
    // gate walk) the frame IS the straight line, unchanged.
    const frame = frameFor(crossing);

    if (!facts.reachableFromEntrance(crossing.x, crossing.z, deckHeight)) {
      complaints.push(
        `the bridge deck at (${fmt([crossing.x, crossing.z])}) is not reachable ` +
          'from the entrance on the real nav lattice',
      );
    }
    if (!standableAt(crossing.x, crossing.z, deckHeight)) {
      complaints.push(`the bridge deck at (${fmt([crossing.x, crossing.z])}) is not itself standable`);
    }

    // The deck's own real half-width, walked outward empirically off the
    // built `Bridge` (`deckCovers`) rather than re-imported from
    // `bridgeFootprint.ts`'s own `halfAcross` — that module reaches
    // `./plan` → `./route`/`../coaster/plan`, exactly the seed-dependent
    // static-import trap this file's header warns about, so it stays
    // unimported here the same as everywhere else in this function.
    // 0.25 m resolution, not the old 0.5 — a deck exactly as wide as its
    // own path (Jim, 2026-08-23) has a standable half-width well under a
    // metre, and a half-metre pitch would round it down to a figure the
    // sweep gate below reads as "too narrow to sweep".
    const WIDTH_STEP = 0.25;
    const at0 = frame.pointAt(0);
    let deckHalfAcross = 0;
    for (let w = WIDTH_STEP; w <= 15; w += WIDTH_STEP) {
      const x = crossing.x + at0.acrossX * w;
      const z = crossing.z + at0.acrossZ * w;
      if (!bridge.deckCovers(x, z)) break;
      deckHalfAcross = w;
    }

    // A point partway down each ramp — comfortably on the slope, clear of
    // both the deck and the ordinary ground the ramp joins, so a pass here
    // proves the climb itself rather than either end of it.
    //
    // **Walked to the ramp's own real, built length, never a fixed offset.**
    // A fixed `6 m` here used to fall straight off a short ramp — the deck's
    // own two extremes were measured for `everyBridgeIsWalkableAndReachable`
    // and it never reads the constant `bridgeFootprint.ts`'s `rampRunPos`/
    // `rampRunNeg` truncate down to, so for a ramp truncated shorter than
    // that (the gate-walk crossing on seeds 11/18: ~3.5–3.7 m; a boundary-
    // or plot-cramped ramp on other crossings) the probe landed off the far
    // end (`bridge.heightAt` returns `null` there) and this loop's own
    // `continue` read that as "nothing to probe" — exactly the review's
    // finding on PR #297: **invisible to this check, precisely for the two
    // hard cases it exists to catch.** Fixed by measuring the real ramp's
    // own reach off the *built* `Bridge` itself (`covers`/`deckCovers`),
    // never a re-import of the seed-sensitive planner that built it (this
    // file's own header on static imports of seed-dependent modules) —
    // walked outward from the crossing until `deckCovers` first lets go
    // (the deck's own real half-length, empirically, not the constant) and
    // then again until `covers` lets go (the ramp's own real far edge), so
    // the probe below is genuinely 90% of *this specific ramp's* built
    // length on *this specific side*, whatever `bridgeFootprint.ts` decided
    // it should be. A ramp side truncated to (near) nothing — the correct
    // answer on a side nothing ever walks, per that module's own note on
    // the gate-walk crossing's outward-facing side — has nothing real to
    // probe either, and is skipped for that reason now, not because the
    // probe missed it.
    const STEP = 0.5;
    for (const sign of [1, -1] as const) {
      let deckEdge = 0;
      for (let d = 0; d <= 6; d += STEP) {
        const p = frame.pointAt(d * sign);
        if (!bridge.deckCovers(p.x, p.z)) break;
        deckEdge = d;
      }

      // **Swept across the deck's own real width at this edge, not just
      // its centreline.** The centre-point check above only asks whether
      // the crossing's own track-centre point stands; a deck several
      // metres wide can have that centre clear while an edge, part-way
      // along its forward or backward face, is not. Found live extending
      // PR #297 round 4's width-sweep fix (which closed the identical gap
      // in `truncateForBoundary`'s ramp-length check) to
      // `bridgeFootprint.ts`'s own pass-1 deck-width loop: seed 18's
      // gate-walk crossing has `halfAcross` bottomed out at its hardcoded
      // 1 m floor, and every point along that deck's own forward edge is
      // still only 0.108–0.209 m from `GARDEN_PLAY_BOUNDARY` — real
      // collision pushback up to 0.505 m. Confirmed pre-existing
      // (identical numbers reproduce against `bridgeFootprint.ts` from
      // before that round's fix), not something the width-sweep fix
      // caused — filed as issue #317 rather than silently weakening this
      // check to let seed 18 pass, per this file's own "never weaken an
      // assertion to make a seed pass" rule.
      if (deckHalfAcross > 0.3) {
        for (const t of [-0.9, -0.45, 0, 0.45, 0.9]) {
          const edge = frame.pointAt(deckEdge * sign);
          const ex = edge.x + edge.acrossX * deckHalfAcross * t;
          const ez = edge.z + edge.acrossZ * deckHalfAcross * t;
          const eh = heightAt(ex, ez);
          if (eh === null) continue; // off the deck's own built extent — nothing to probe
          if (!standableAt(ex, ez, eh)) {
            complaints.push(
              `the bridge deck at (${fmt([crossing.x, crossing.z])}) is not standable at ` +
                `(${fmt([ex, ez])}) — ${(t * 100).toFixed(0)}% across its own ${(deckHalfAcross * 2).toFixed(1)} m ` +
                `width at the ${sign > 0 ? 'forward' : 'backward'} edge (see issue #317)`,
            );
          }
        }
      }

      let rampEdge = deckEdge;
      for (let d = deckEdge + STEP; d <= deckEdge + 25; d += STEP) {
        const p = frame.pointAt(d * sign);
        if (!bridge.covers(p.x, p.z)) break;
        rampEdge = d;
      }
      const rampReach = rampEdge - deckEdge;
      // A real failure, not a skip (found by real-browser QA on PR #330: a
      // `continue` here let three bridges on the canonical seed alone ship
      // with a sheer, `BRIDGE_RISE`-tall drop on one side — a 4.7–4.9 m
      // vertical face where the path ran straight into it — because the
      // exact bug this probe exists to catch also made it too short to
      // probe, and "nothing to probe" and "skip" read the same to a loop
      // that never distinguished them. `bridgeFootprint.ts`'s own search now
      // requires {@link WALKABLE_FLOOR} on BOTH sides of every deck it
      // accepts (see that constant's own note), so a real, built bridge
      // reaching this invariant should never have a side this cramped —
      // this is CLAUDE.md's own "break every check deliberately and watch it
      // go red" lesson: a floor that cannot fire on the exact case it was
      // named for is not a floor.
      if (rampReach < 1) {
        complaints.push(
          `the bridge at (${fmt([crossing.x, crossing.z])}) has no usable ramp on its ` +
            `${sign > 0 ? 'forward' : 'backward'} side — built reach ${rampReach.toFixed(2)} m, a sheer drop ` +
            `where the path runs straight into it`,
        );
        continue;
      }
      const probeAlong = deckEdge + rampReach * 0.9;

      // **Swept across the ramp's own real width, not just its
      // centreline** — the exact QA finding this round: PR #297,
      // canonical seed, the crossing at (12.64, 57.02) had its centreline
      // clearing `GARDEN_PLAY_BOUNDARY` by 0.418 m at the worst point
      // while its outer edge, `halfAcross` further across at the same
      // `along`, was still 1.385 m past it — real pushback 2.454 m — and
      // this loop's own single centreline probe had no way to see it.
      // `bridges.ts` carries the hump at one uniform standable width for
      // its whole length (no taper), so the same `deckHalfAcross` measured
      // off the deck above applies here too.
      for (const t of deckHalfAcross > 0.3 ? [-0.9, -0.45, 0, 0.45, 0.9] : [0]) {
        const probe = frame.pointAt(probeAlong * sign);
        const rx = probe.x + probe.acrossX * deckHalfAcross * t;
        const rz = probe.z + probe.acrossZ * deckHalfAcross * t;
        const rampHeight = heightAt(rx, rz);
        if (rampHeight === null) continue; // off the ramp's own built width at this t — nothing to probe
        if (!standableAt(rx, rz, rampHeight)) {
          complaints.push(
            `the ramp at (${fmt([rx, rz])}), ${probeAlong.toFixed(1)} m out from the crossing at ` +
              `(${fmt([crossing.x, crossing.z])}), ${(t * 100).toFixed(0)}% across its width — 90% of its real, ` +
              `built ${rampReach.toFixed(1)} m ramp reach on this side — is not standable`,
          );
        }
      }
    }
  }

  // --- ground-to-ground: the whole bridge, not just each ramp alone -------
  //
  // Everything above proves a real, built ramp reaches {@link WALKABLE_FLOOR}
  // on each side *taken separately* — it does not prove a child can actually
  // walk the bridge, ground to ground, without a step too tall to climb
  // hiding at the seam between two things that were each individually fine.
  // Real-browser QA on PR #330 found exactly that: a bridge whose two sides
  // each "reached" still dropped 4.72 m over 1.5 m at the deck/ramp join —
  // a 1.73 m single riser, nearly three times {@link BUILDING_STEP_UP}
  // (0.62 m, the real per-step limit a walking foot obeys — `NavGrid`'s own
  // `MAX_STEP`) — because nothing had ever walked the join itself as one
  // continuous line. This marches the bridge's own centreline from where
  // the real, built ramp meets the ground on one side, across, to where it
  // meets the ground on the other — `bridge.heightAt` blends all the way to
  // `terrainHeight` at each ramp's own far edge by construction (its own
  // header), so marching *to* that edge already reaches genuine ground
  // without needing to step past it — and fails on the first step too tall
  // to climb, never a `continue`, per this file's own "a check that cannot
  // fail" lesson (see the per-side probe above, same PR, same lesson: `if
  // (rampReach < 1) continue` let three sheer, ramp-less sides through
  // clean).
  //
  // **Bridges only, not a fallback (no-bridge) level crossing** — a level
  // crossing has nothing built to march across at all, and the only figure
  // that names its own extent (`crossing.halfGap`) is measured along the
  // *rail* (`crossings.ts`'s own note), not along `pathDirX`/`pathDirZ`
  // (this march's own axis, roughly perpendicular to the rail) — the two
  // are different quantities on different axes, and marching one crossing's
  // rail-axis spread out along its path-axis direction reaches well past
  // its own real, reserved corridor into ordinary park territory nothing
  // promises to keep clear (found live writing this check: it flagged
  // perfectly ordinary trees and lamps 6–8 m out from three fallback
  // crossings on the canonical seed as "not standable", which they
  // genuinely are not, and never needed to be — ordinary scatter, not a
  // crossing bug). A fallback crossing's own real walkability is
  // `check-park.mts`'s job (`route.unreachable`, hard-gated), which routes
  // it on the real nav lattice rather than a straight geometric line.
  {
    // **The march is the player's own longest stride, not a survey step.**
    //
    // This check was blind to a real, reproducible fall for as long as it
    // marched at 0.5 m and compared each step against `BUILDING_STEP_UP`
    // alone. Both halves of that were wrong, and each one on its own was
    // enough to hide the bug:
    //
    // 1. **0.5 m is not a step she ever takes.** One clamped frame
    //    (`MAX_FRAME_DELTA`, 1/12 s — a slow phone, and the ceiling the engine
    //    itself clamps to) advances a *sprinting* child
    //    `PLAYER_MAX_SPEED × PLAYER_SPRINT_MULTIPLIER × MAX_FRAME_DELTA` =
    //    {@link PLAYER_LONGEST_STEP}, 0.925 m. Sampling at 0.5 m measured a
    //    climb she never makes in one piece and reported 54% of the real one.
    // 2. **`BUILDING_STEP_UP` over one frame's run is the budget.** Her body
    //    steps from the floor she is standing on, so the climb one frame may make
    //    is `BUILDING_STEP_UP`, over at most `PLAYER_LONGEST_STEP` of plan:
    //    {@link SPRINT_LOCAL_GRADE_CEILING} (#636).
    //
    // A too-steep ramp is not hypothetical: browser QA of PR #352 fell through
    // on 6 of 32 sprinted runs, `bridge-262.0` 4 times out of 4 in one
    // direction, ending 3.85 m under the deck and staying there.
    //
    // **Scanned as a sliding window at a fine step, not marched in strides.**
    // Sampling every 0.925 m would make the answer depend on where the march
    // happened to start — a phase offset could straddle the steep stretch and
    // miss it. Every fine sample is compared with the point one full stride
    // ahead of it instead, so a steep metre is caught wherever it falls.
    //
    // The whole term is the game's own: `PLAYER_LONGEST_STEP`,
    // `MAX_FRAME_DELTA` and `BUILDING_STEP_UP` are the engine's constants.
    // None of it is a generator target, and none of it may be loosened to make
    // a bridge pass — the bridge is what gives way.
    //
    // ## ⛰️ The grade is measured in HER frame, not the planet's (#636)
    //
    // **This clause used to measure the planet.** It took the climb as a
    // world-`y` difference over a plan-distance run, and on a
    // {@link GROUND_SPHERE_RADIUS} m planet that is not a grade — it is the
    // grade *plus the dome*, which falls away in world `y` at `tan(r / R)`.
    // Measured on the canonical seed by `scripts/diag-bridge-grade.mts`: **flat
    // grass at r = 140, with nothing built on it at all, reads a world-`y`
    // grade of 1.140**, and the old 0.512 ceiling is crossed by curvature alone
    // at about r = 100 — while the park puts crossings out to r = 161. All four
    // of the canonical seed's "too steep" crossings were places where the
    // *planet* was over budget and the *bridge* was not: worst real grade
    // 0.464, 0 of 5 over even the old ceiling.
    //
    // So a step from `a` to `b` is split in `a`'s **own** frame:
    //
    // ```
    //   rise = (b − a) · up(a)                     — along the local up
    //   run  = |(b − a) − rise · up(a)|            — in a's own horizontal plane
    //   grade = rise / run
    // ```
    //
    // No `y` is subtracted and no chart is assumed, which is `geo/index.ts`'s
    // own first rule. `up(a)` is `Geo.up` — the unit radial — and it is a
    // *direction*, so it is the same vector in world space and needs no
    // conversion.
    //
    // **`altitude()` is not the local rise**, and it is the trap to avoid here:
    // it is height *above the ground*, so a march along the ground has
    // `Δaltitude = 0` at every step, over a hillside as much as over flat
    // grass. `controlsFor` below is what catches an instrument that has fallen
    // into that — control 2 reads a real 0.02–0.05 at the park's centre, where
    // the two measures are obliged to agree, and a zeroed measure cannot.
    //
    // ### What this does NOT cover, and says so on every run
    //
    // Her step is radial: her body rises along her own up, so the reach spends
    // exactly the local rise this clause measures (#643), not the planet's own
    // fall over a stride as well. `scripts/measure-walk-reach.mts` shows it.
    // The worst world-`y` figure is still printed beside the local one, as the
    // number a world-`y` reach would have decided a fall by, so a regression to
    // it is visible.
    //
    // **What this still does NOT cover**: locomotion is in plan, so a stride's
    // ground run is its plan length over `cos θ − g·sin θ` climbing towards the
    // park — more climb per frame than a tangent stride of the same plan length.
    // That is the walk metric's lane (#621), not the reach's.
    const SAMPLES_PER_STRIDE = 8;
    const MARCH_STEP = PLAYER_LONGEST_STEP / SAMPLES_PER_STRIDE;

    /**
     * The grade of the step from `a` to `b`, **in `a`'s own frame** — see the
     * note above. Also hands back the world-`y` figure the old clause used, so
     * the two can be printed side by side and never confused again.
     */
    const gradeOfStep = (
      a: Readonly<Vector3>,
      b: Readonly<Vector3>,
    ): { readonly local: number; readonly rise: number; readonly run: number; readonly world: number } => {
      const up = Geo.fromWorld(a.x, a.y, a.z).up(new Vector3());
      const step = new Vector3().subVectors(b, a);
      const rise = step.dot(up);
      const run = Math.sqrt(Math.max(0, step.lengthSq() - rise * rise));
      const plan = Math.hypot(b.x - a.x, b.z - a.z);
      return {
        local: run > 1e-6 ? rise / run : 0,
        rise,
        run,
        // flat-ok: the world-y grade is reported beside the local one, never asserted — it shows what the dome adds
        world: plan > 1e-6 ? (b.y - a.y) / plan : 0,
      };
    };

    /**
     * **The steepest uphill stride on a run, in BOTH directions** — the one
     * scan the controls and the assertion share, so they cannot disagree.
     *
     * A ramp is climbed from whichever end she starts at. The first version of
     * this clause (and the world-`y` one before it) compared each sample only
     * with the one a stride *ahead* in `+along` and took the **signed** grade,
     * so a ramp that climbs towards `-along` — every bridge's far ramp, walked
     * from the far side — was only ever seen as a descent and never judged.
     * Found in review of #641: at scale 1, canonical seed, steepening only the
     * `+along` ramps left the clause green at 0.360 while the same strides
     * walked the other way read **1.597**. So every window is judged twice:
     * `a → b` in `a`'s frame, and `b → a` in `b`'s frame (her foot is at the
     * *start* of the stride she is climbing, so that is whose up counts).
     *
     * `include(i, j)` lets the caller skip a window (the exposure gate below);
     * the world-`y` figure returned is the largest magnitude over the included
     * windows, for the run note only.
     */
    const steepestUphillStride = (
      run: readonly Vector3[],
      include: (i: number, j: number) => boolean = () => true,
    ): {
      readonly local: number;
      readonly rise: number;
      readonly run: number;
      readonly from: number;
      readonly backwards: boolean;
      readonly world: number;
    } => {
      let best = { local: 0, rise: 0, run: 0, from: -1, backwards: false };
      let world = 0;
      for (let i = 0; i + SAMPLES_PER_STRIDE < run.length; i += 1) {
        const j = i + SAMPLES_PER_STRIDE;
        if (!include(i, j)) continue;
        const a = run[i] as Vector3;
        const b = run[j] as Vector3;
        const ahead = gradeOfStep(a, b);
        const behind = gradeOfStep(b, a);
        world = Math.max(world, Math.abs(ahead.world));
        if (ahead.local > best.local) {
          best = { local: ahead.local, rise: ahead.rise, run: ahead.run, from: i, backwards: false };
        }
        if (behind.local > best.local) {
          best = { local: behind.local, rise: behind.rise, run: behind.run, from: j, backwards: true };
        }
      }
      return { ...best, world };
    };

    /**
     * **The controls, and the run is void without them.**
     *
     * Two of the instruments written for the sphere migration read clean and
     * decisively wrong, and only a control caught either. These are the same
     * four `scripts/diag-bridge-grade.mts` carries (plus a fifth, below), moved into the clause that
     * asserts on the measure so the measure cannot drift away from them:
     *
     * 1. **Flat grass, far out.** Ordinary park ground at r = 140 — nothing
     *    built. World-`y` must read **large** (that is the dome) and local must
     *    read **near zero**. If local is large too, the measure is not
     *    cancelling the planet and every figure below is noise.
     * 2. **Flat grass at the centre**, where the lean is nil: both must be near
     *    zero **and agree**. This is what catches a measure that has been
     *    zeroed by a bug — the `altitude()` trap returns a clean 0.000
     *    everywhere and passes control 1 on its own.
     * 3–4. **Two declared slopes**, 0.20 and 0.50, built the way a bent bridge
     *    must be (a height added along the local up at each foot, accumulated
     *    against **distance walked along the ground**, not plan distance). The
     *    local measure must recover the grade each was built with. A measure
     *    that only ever says "flat" is the same disease as a check that cannot
     *    fail; two different slopes are what stops a measure that saturates.
     *
     * The ground-walked accumulation in 3–4 is not a detail. Declaring the
     * grade against *plan* distance instead reads back a uniform `cos(39.5°)` =
     * 0.774 of what was asked for, because the orthographic `(x, z)` chart
     * compresses radially — a constant-ratio miss that reads like a broken
     * instrument and was in fact a broken expectation.
     */
    const controlFailures: string[] = [];
    {
      // The bare ball, with no hills on it: the instrument is tried on ground
      // whose grade is known, not on whatever the park has at that spot.
      const bareBall = (x: number, z: number): number => Math.sqrt(GROUND_SPHERE_RADIUS ** 2 - x * x - z * z) - GROUND_SPHERE_RADIUS;
      const CONTROL_SPAN = 25;
      // The controls read through the very scan the assertion uses — an
      // `Math.abs` of its own here is what once let the controls see both
      // directions while the assertion saw one.
      const worstOf = (run: readonly Vector3[]): { local: number; world: number } =>
        steepestUphillStride(run);
      const groundRun = (fromX: number, fromZ: number, dirX: number, dirZ: number): Vector3[] => {
        const out: Vector3[] = [];
        const len = Math.hypot(dirX, dirZ) || 1;
        for (let d = 0; d <= CONTROL_SPAN + 1e-6; d += MARCH_STEP) {
          const x = fromX + (dirX / len) * d;
          const z = fromZ + (dirZ / len) * d;
          out.push(new Vector3(x, bareBall(x, z), z));
        }
        return out;
      };
      const declaredRamp = (fromX: number, fromZ: number, grade: number): Vector3[] => {
        const out: Vector3[] = [];
        const len = Math.hypot(fromX, fromZ) || 1;
        const dirX = fromX / len;
        const dirZ = fromZ / len;
        const here = new Vector3();
        const previous = new Vector3();
        let walked = 0;
        for (let d = 0; d <= CONTROL_SPAN + 1e-6; d += MARCH_STEP) {
          const x = fromX + dirX * d;
          const z = fromZ + dirZ * d;
          const foot = Geo.fromWorld(x, bareBall(x, z), z);
          foot.toWorld(here);
          if (d > 0) walked += here.distanceTo(previous);
          previous.copy(here);
          out.push(foot.setRadius(foot.radius() + grade * walked).toWorld(new Vector3()));
        }
        return out;
      };
      const controlNotes: string[] = [];
      const control = (name: string, ok: boolean, detail: string): void => {
        controlNotes.push(`  ${ok ? 'ok  ' : 'FAIL'} ${name} — ${detail}`);
        if (!ok) controlFailures.push(`${name} (${detail})`);
      };

      const far = worstOf(groundRun(140, 0, 1, 0));
      control(
        'the bare ball at r=140 disagrees as it must',
        far.world > 0.5 && far.local < 0.1,
        `world ${far.world.toFixed(3)} (want > 0.5, the dome), local ${far.local.toFixed(3)} (want < 0.1)`,
      );
      const near = worstOf(groundRun(-CONTROL_SPAN / 2, 0, 1, 0));
      control(
        'the bare ball at the park centre agrees as it must',
        near.world < 0.1 && near.local < 0.1 && Math.abs(near.world - near.local) < 0.05,
        `world ${near.world.toFixed(3)}, local ${near.local.toFixed(3)} (want both < 0.1 and within 0.05)`,
      );
      for (const want of [0.2, 0.5]) {
        const g = worstOf(declaredRamp(140, 0, want));
        control(
          `a ${want.toFixed(2)} local ramp at r=140 reads back`,
          Math.abs(g.local - want) < 0.05,
          `local ${g.local.toFixed(3)} (want ${want.toFixed(2)} +/- 0.05), world ${g.world.toFixed(3)}`,
        );
      }
      // 5. **The same 0.50 ramp, marched the other way** — it now *descends*
      //    along the run, so only a scan that climbs it from its far end can
      //    read 0.50 back. A one-directional, signed scan reads zero here.
      {
        const g = worstOf(declaredRamp(140, 0, 0.5).reverse());
        control(
          'a 0.50 local ramp marched downhill is still climbed from its far end',
          Math.abs(g.local - 0.5) < 0.05,
          `local ${g.local.toFixed(3)} (want 0.50 +/- 0.05), world ${g.world.toFixed(3)}`,
        );
      }
      process.stderr.write(
        `bridge sprint-grade controls (local-frame measure, #636):\n${controlNotes.join('\n')}\n`,
      );
      if (controlFailures.length > 0) {
        complaints.push(
          `the bridge sprint-grade instrument FAILED ITS OWN CONTROL — ` +
            `${controlFailures.join('; ')}. Every grade this clause would have ` +
            `reported is VOID: no crossing's steepness has been judged at all ` +
            `on this seed, whatever else this clause says`,
        );
      }
    }

    /** Worst local and world-`y` stride grades seen anywhere, for the run note. */
    let seenWorstLocal = 0;
    let seenWorstWorld = 0;
    let crossingsJudged = 0;

    for (const crossing of facts.world.train.crossings) {
      const bridge = facts.world.train.bridges.find((b) => b.deckCovers(crossing.x, crossing.z));
      if (!bridge) continue;
      // Marches the drawn path's own line, not a straight chord — see the
      // per-crossing `frame` note above.
      const frame = frameFor(crossing);

      const reachOf = (sign: 1 | -1): number => {
        let edge = 0;
        for (let d = 0; d <= 40; d += MARCH_STEP) {
          const p = frame.pointAt(d * sign);
          if (!bridge.covers(p.x, p.z)) break;
          edge = d;
        }
        return edge;
      };
      const farNeg = reachOf(-1);
      const farPos = reachOf(1);
      // Nothing built either side of this crossing at all (both reaches at
      // zero) — nothing to march, and nothing to fail on here; the per-side
      // probe above already covers a bridge with no ramp.
      if (farNeg <= 0 && farPos <= 0) continue;

      // Walk the whole centreline once, keeping the profile, so the sheer-step
      // check and the sprint-climb window below both read the same heights.
      const alongs: number[] = [];
      const heights: number[] = [];
      const exposure: number[] = [];
      /**
       * The same samples as world positions, kept because a grade in her own
       * frame needs the whole point, not its height — `heights` alone cannot
       * tell the ramp from the planet.
       */
      const points: Vector3[] = [];
      for (let along = -farNeg; along <= farPos + 1e-6; along += MARCH_STEP) {
        const p = frame.pointAt(along);
        const x = p.x;
        const z = p.z;
        const bridgeH = heightAt(x, z);
        // Off the bridge, the park's ground (bridges are solids now, #891, not walk surfaces).
        const groundH = groundHeightAt(facts, x, z);
        const h = bridgeH ?? groundH;
        if (!standableAt(x, z, h)) {
          complaints.push(
            `the crossing at (${fmt([crossing.x, crossing.z])}) is not standable ` +
              `${along.toFixed(1)} m along its own centreline, on the ` +
              `${bridgeH !== null ? 'bridge' : 'ground'}`,
          );
        }
        alongs.push(along);
        heights.push(h);
        points.push(new Vector3(x, h, z));
        // **How far she would actually drop if she lost this surface.**
        // Losing the deck does not put her inside the scenery; it puts her on
        // the bare terrain beneath it. Near a ramp foot the deck lies *on* that
        // ground, so losing it is a no-op — which is why the exposure below is
        // part of the question and not a let-off.
        //
        // **Still a world-`y` difference, deliberately, and it is the strict
        // side of the error** (#636 left this one alone on purpose). At the
        // same `(x, z)`, raising world `y` by one metre raises the radius by
        // only `cos θ`, so a world-`y` gap of `d` is a true radial drop of
        // `d · cos θ` — 0.68 of it at r = 161. The world-`y` figure therefore
        // *overstates* the drop, which can only ever make this gate include a
        // stride the honest number would have skipped, never the reverse. It is
        // used to decide whether a window is worth judging at all; converting
        // it would be a loosening, and a loosening needs its own measurement
        // rather than a comment.
        const terrainH = groundHeightAt(facts, x, z);
        exposure.push(h - terrainH);
      }

      // A sheer face — a wall or a drop between two neighbouring samples.
      // One complaint per crossing, not one per offending sample: a genuine
      // sheer drop fails every step downstream of it too, and a wall of
      // near-identical complaints obscures the one real finding.
      let reportedStep = false;
      for (let i = 1; i < heights.length; i += 1) {
        // **Measured along the local up, like the grade below** (#636). A
        // world-`y` difference out at the park's reach is the riser plus the
        // planet's own fall across the sample, which is a different quantity
        // from the one a foot has to climb.
        const step = Math.abs(gradeOfStep(points[i - 1] as Vector3, points[i] as Vector3).rise);
        if (step > BUILDING_STEP_UP && !reportedStep) {
          reportedStep = true;
          complaints.push(
            `the crossing at (${fmt([crossing.x, crossing.z])}) has a ${step.toFixed(2)} m step ` +
              `between ${(alongs[i - 1] as number).toFixed(1)} m and ` +
              `${(alongs[i] as number).toFixed(1)} m along its own ` +
              `centreline, measured along the local up there — too tall for a real ` +
              `walk (BUILDING_STEP_UP is ` +
              `${BUILDING_STEP_UP.toFixed(2)} m); this is not a walkable crossing, ground to ground`,
          );
        }
      }

      // **One sprinted clamped frame.** The steepest stride-long window
      // anywhere on the run, measured in her own frame (see the note above),
      // against what the post-#358 sampler actually reaches.
      // Only where losing the surface would genuinely drop her — below
      // `FALL_THRESHOLD` the game does not even call it a fall. Both directions
      // are judged (see `steepestUphillStride`): running *down* a ramp she
      // simply steps down, but the ramp that is a descent this way is the
      // climb for a child coming from the other side.
      const worst = steepestUphillStride(
        points,
        (i, j) => Math.min(exposure[i] as number, exposure[j] as number) > FALL_THRESHOLD,
      );
      const worstGrade = worst.local;
      const worstRise = worst.rise;
      const worstRun = worst.run;
      const worstWorld = worst.world;
      const worstAt = worst.from >= 0 ? (alongs[worst.from] as number) : 0;
      const worstDrop =
        worst.from >= 0
          ? Math.min(
              exposure[worst.from] as number,
              exposure[worst.from + (worst.backwards ? -SAMPLES_PER_STRIDE : SAMPLES_PER_STRIDE)] as number,
            )
          : 0;
      crossingsJudged += 1;
      seenWorstLocal = Math.max(seenWorstLocal, worstGrade);
      seenWorstWorld = Math.max(seenWorstWorld, worstWorld);
      // A control failure voids every grade — see `controlFailures` above. The
      // complaint is already raised there; this is what stops a void number
      // being reported as a finding about a bridge.
      if (controlFailures.length === 0 && worstGrade > SPRINT_LOCAL_GRADE_CEILING) {
        complaints.push(
          `the crossing at (${fmt([crossing.x, crossing.z])}) climbs at a local grade of ` +
            `${worstGrade.toFixed(3)} over one sprinted stride, ` +
            `starting ${worstAt.toFixed(1)} m along its own centreline and running towards ` +
            `${worst.backwards ? '-along' : '+along'} — a child running up it ` +
            `on a slow device falls through her own deck. That grade is the stride's ` +
            `rise along the local up at her foot (${worstRise.toFixed(3)} m) over the ` +
            `part of it lying in that point's own horizontal plane ` +
            `(${worstRun.toFixed(3)} m), so the planet's own fall is not counted as a ` +
            `climb (the steepest world-y figure over the same strides is ` +
            `${worstWorld.toFixed(3)}, and flat grass at r=140 reads 1.140 that way with ` +
            `nothing built on it at all). ` +
            `One clamped frame (${MAX_FRAME_DELTA.toFixed(4)} s) carries her ` +
            `${PLAYER_LONGEST_STEP.toFixed(3)} m, and her body steps up ` +
            `BUILDING_STEP_UP (${BUILDING_STEP_UP.toFixed(2)} m) from the surface she is ` +
            `standing on — so the steepest she can run up and keep her footing is ` +
            `BUILDING_STEP_UP / PLAYER_LONGEST_STEP = ` +
            `${SPRINT_LOCAL_GRADE_CEILING.toFixed(3)} (SPRINT_LOCAL_GRADE_CEILING), and ` +
            `this one needs ${worstGrade.toFixed(3)}. The deck stands ` +
            `${worstDrop.toFixed(2)} m over the ground there in world y (see the exposure ` +
            `note above — the true radial drop is that times cos of the lean), so that is ` +
            `the order of how far she falls — through the deck, into the tunnel`,
        );
      }
    }

    // **What this clause covered on this seed, said out loud on every run.**
    // Two things the next reader must not have to guess: how much was actually
    // judged, and — because the engine's own step-up ceiling is still
    // world-`y` while this assertion is not — what the planet is spending of
    // the headroom `check:deck-fallthrough` measured. `process.stderr`, not
    // `console.log`: vitest's default reporter shows console output from
    // failing tests only, so the obvious way to write this is invisible in
    // exactly the case it exists for.
    process.stderr.write(
      `bridge sprint-grade: ` +
        (controlFailures.length > 0 ? 'VOID (controls failed) — ' : '') +
        `${crossingsJudged} crossing(s) judged on this seed` +
        (crossingsJudged === 0
          ? ' — this clause asserts nothing about steepness here\n'
          : `; worst LOCAL grade ${seenWorstLocal.toFixed(3)} against ceiling ` +
            `${SPRINT_LOCAL_GRADE_CEILING.toFixed(3)}. Steepest world-y grade over the ` +
            `same strides was ${seenWorstWorld.toFixed(3)} — NOT asserted on, and not a ` +
            `grade: it is the ramp plus the dome. her step is radial ` +
            `since #643, so this figure no longer decides a fall; it is ` +
            `printed so a reach that regressed to world-y would be seen.\n`),
    );
  }

  return complaints;
};

/**
 * **A bridge is exactly as wide as its own path, and the train's corridor
 * under it is genuinely open** — the two measurable halves of Jim's
 * 2026-08-23 bridge feedback, measured off the real, built park.
 *
 * 1. **Width.** The old decks came out 12.9–15.8 m wide over a ~4 m path
 *    ("a giant plywood table"). The standable width of the built bridge —
 *    walked outward from the crossing until a player-sized body no longer
 *    fits standing on the deck (`Physics.standingSpot`) — the parapet
 *    — must agree with the crossing path's own paved width: no wider than
 *    the paving (`pathHalfWidth`, read off the same samples the path was
 *    drawn from), and no narrower than the paving less the walker's own
 *    body each side (the parapets' collision is what eats that). Both
 *    bounds are game numbers (`PLAYER_RADIUS`), not generator targets.
 * 2. **The rail corridor.** The old geometry stood two support beams
 *    *across the track* (they ran the deck's own length at its outer
 *    edges — i.e. down the rail line either side of the crossing), which
 *    the train would drive straight into. Nothing about a `covers()` or
 *    collider check can see that — it was visible mesh with no collider —
 *    so this raycasts straight up from the track bed, across the train's
 *    own swept width (`TRACK_CLEARANCE` either side), through the built
 *    bridge group: the first thing the ray hits must be at least
 *    `TRAIN_CLEARANCE_Y` above the route's own ground. And over the
 *    crossing itself at least one ray must hit *something* — a bridge
 *    whose arch the rays sail through unhit is a crossing with no bridge
 *    over it, and this check would otherwise pass vacuously (the "check
 *    that cannot fail" trap).
 *
 * Proven red before green (2026-08-23): run against the pre-rework
 * geometry, part 1 fails on both canonical bridges (standable width 6.6
 * and 8.8 m against 2.6 m of paving) and part 2 fails on the support
 * beams (first hit 0.4–4.3 m over the track bed, worst ray 0.42 m).
 */
const bridgesMatchTheirPathAndKeepTheRailClear: Invariant = (facts) => {
  const complaints: string[] = [];
  const train = facts.world.train;
  const route = train.route;
  const standableAt = (x: number, z: number, height: number): boolean => standableOn(facts, x, height, z);
  const heightAt = (x: number, z: number): number | null => {
    let best: number | null = null;
    for (const bridge of train.bridges) {
      if (!bridge.covers(x, z)) continue;
      const height = bridge.heightAt(x, z);
      if (best === null || height > best) best = height;
    }
    return best;
  };

  // Only the bridges' own masonry is judged by the rays — the train
  // itself (which may legitimately be parked on the line) and the fence
  // (which legitimately crosses under every bridge) live in the same
  // scene group and must not read as "something over the track".
  const bridgesGroup = train.group.getObjectByName('railway-bridges');
  if (!bridgesGroup) {
    if (train.bridges.length > 0) {
      complaints.push(
        'no "railway-bridges" group in the built train group to raycast — the group ' +
          'name in bridges.ts has changed and this invariant is measuring nothing',
      );
    }
    return complaints;
  }
  bridgesGroup.updateMatrixWorld(true);
  const raycaster = new Raycaster();
  const up = new Vector3(0, 1, 0);
  const rayOrigin = new Vector3();
  const routePoint = new Vector3();
  const routeTangent = new Vector3();

  for (const crossing of train.crossings) {
    const bridge = train.bridges.find((b) => b.deckCovers(crossing.x, crossing.z));
    if (!bridge) continue;
    const frame = frameFor(crossing);
    const at0 = frame.pointAt(0);

    // --- 1. the standable width, against the path's own paved width -------
    const standableReach = (side: 1 | -1): number => {
      let reach = 0;
      for (let w = 0; w <= 9; w += 0.1) {
        const x = crossing.x + at0.acrossX * w * side;
        const z = crossing.z + at0.acrossZ * w * side;
        const height = heightAt(x, z);
        if (height === null) break; // off the built bridge's own extent
        if (!standableAt(x, z, height)) break; // the parapet's collision
        reach = w;
      }
      return reach;
    };
    const total = standableReach(1) + standableReach(-1);
    const paved = crossing.pathHalfWidth * 2;
    const usableFloor = Math.max(0.2, paved - PLAYER_RADIUS * 2 - 0.3);
    if (total > paved + 0.2) {
      complaints.push(
        `the bridge at (${fmt([crossing.x, crossing.z])}) is ${total.toFixed(1)} m of standable ` +
          `width against a path paved only ${paved.toFixed(1)} m wide — the bridge is wider ` +
          'than the path it carries',
      );
    } else if (total < usableFloor) {
      complaints.push(
        `the bridge at (${fmt([crossing.x, crossing.z])}) leaves only ${total.toFixed(2)} m of ` +
          `standable width on a path paved ${paved.toFixed(1)} m wide — the parapets have ` +
          'closed over the path itself',
      );
    }

    // --- 2. the rail corridor under the bridge is genuinely open ----------
    let anyHitOverCrossing = false;
    let worstClearance = Infinity;
    let worstAt = '';
    for (let offset = -8; offset <= 8 + 1e-6; offset += 0.5) {
      const railDistance = route.wrap(crossing.railDistance + offset);
      route.pointAt(railDistance, routePoint);
      route.tangentAt(railDistance, routeTangent);
      const nx = routeTangent.z;
      const nz = -routeTangent.x;
      for (const lateral of [-TRACK_CLEARANCE, 0, TRACK_CLEARANCE]) {
        rayOrigin.set(
          routePoint.x + nx * lateral,
          routePoint.y + 0.02,
          routePoint.z + nz * lateral,
        );
        raycaster.set(rayOrigin, up);
        raycaster.far = TRAIN_CLEARANCE_Y + 6;
        const hits = raycaster.intersectObject(bridgesGroup, true);
        // **The train is stopped by drawn stone, not by a claim about it.**
        //
        // `deck` is the invisible marker `bridges.ts` keeps so a couple of
        // readers have something named `deck` to take a `Box3.min.y` off, and
        // `intersectObject` does not consult `.visible` — so without this
        // filter the first hit over the track can be the marker rather than the
        // soffit a locomotive would actually hit. The two sibling raycasts in
        // this file (the standable-air probe and the parapet face probe) have
        // filtered it by name all along, each with a comment saying why;
        // **this call site did not, and that was an oversight rather than a
        // decision.**
        //
        // Measured on the built park at `feat/sphere-combined`, casting these
        // exact rays and comparing the raw first hit against the first
        // non-`deck` hit: on the canonical seed, **85 comparable points, the
        // stone reading higher at 79 of them, worst 0.1800 m**. (#614's review
        // reports 57 of 71 on its own sample; the samples differ, the 0.18 m
        // worst case agrees, and the direction is the same on both.) The marker
        // sits *below* the soffit, so reading it understated the headroom.
        //
        // Stone is the correct reading — nothing can collide with an invisible
        // marker — so this clause is now slightly more permissive than it was,
        // and that is the honest direction rather than a relaxation.
        //
        // It is written here explicitly rather than left to the fact that the
        // marker currently carries no faces at all (`setIndex([])`, so that it
        // cannot share a plane with the abutments). **That is a property of the
        // geometry and this is a property of the question being asked**; an
        // invariant that is only correct because another module happens to have
        // emptied an index is one geometry change away from silently measuring
        // the wrong thing again.
        const first = hits.find((candidate) => candidate.object.name !== 'deck');
        if (!first) continue;
        const clearance = first.point.y - routePoint.y;
        if (Math.abs(offset) <= 1.5) anyHitOverCrossing = true;
        if (clearance < worstClearance) {
          worstClearance = clearance;
          worstAt = `${offset.toFixed(1)} m along the rail, ${lateral.toFixed(1)} m off its centre`;
        }
      }
    }
    if (worstClearance < TRAIN_CLEARANCE_Y) {
      complaints.push(
        `the bridge at (${fmt([crossing.x, crossing.z])}) has built geometry only ` +
          `${worstClearance.toFixed(2)} m over the track bed (at ${worstAt}) — the train sweeps ` +
          `to ${TRAIN_CLEARANCE_Y.toFixed(2)} m, so it would drive into or through it`,
      );
    }
    if (!anyHitOverCrossing) {
      complaints.push(
        `no built bridge geometry stands over the rail at the crossing at ` +
          `(${fmt([crossing.x, crossing.z])}) — the rays found nothing to measure, so the ` +
          'clearance above is vacuous',
      );
    }
  }
  return complaints;
};

/** The least a path may lie above anything drawn as ground under it, metres. The kerb is laid at {@link PATH_KERB_LIFT}, less a little sag between its corners. */
const PATH_OVER_GROUND = 0.025;

/**
 * **No path goes under the ground**: every path and kerb lies at least
 * {@link PATH_OVER_GROUND} above everything drawn as ground where they overlap,
 * the park's own grass and any other lawn. Exact, triangle on triangle, off the
 * built meshes. Jim, 27 Dec 2026: paths *"sometimes visually get put under the
 * ground a little"*; the Water Fight's lawn was a slab lying over 35 m² of one.
 *
 * "Drawn as ground" is what the ink line goes by (`withoutInk(…, 'ground')`),
 * so a new lawn is found without being named here.
 */
const noPathGoesUnderTheGround: Invariant = (facts) => {
  const complaints: string[] = [];
  let scene: Object3D = facts.world.garden.group;
  while (scene.parent) scene = scene.parent;
  scene.updateMatrixWorld(true);
  const paths: Mesh[] = [];
  const grounds: Mesh[] = [];
  scene.traverseVisible((object) => {
    if (!(object instanceof Mesh)) return;
    if (/^path-(surface|kerb)$|^entrance-gateway-path/.test(object.name)) paths.push(object);
    // Its kerb stones lie over its edge.
    else if (!object.name.startsWith('kerb-') && ([object.material].flat() as Material[]).some((material) => noInkOf(material) === 'ground')) grounds.push(object);
  });
  if (paths.length < 3 || !grounds.some((ground) => ground.name === 'terrain')) {
    return [`found ${paths.length} path meshes and ${grounds.length} grounds: this measures nothing until it knows the park's own by name`];
  }
  let judged = 0;
  for (const mesh of grounds) {
    const ground = new DrawnGround(mesh);
    const name = mesh.name || `${mesh.parent?.name ?? '?'}'s ground`;
    for (const path of paths) {
      let least = Infinity;
      let at: readonly number[] = [];
      let under = 0;
      ground.eachPiece(worldTriangles(path), (piece) => {
        if (mesh.name === 'terrain') judged += planArea(piece);
        under += areaUnder(piece, PATH_OVER_GROUND);
        for (const corner of piece) if (corner[2] < least) [least, at] = [corner[2], corner];
      });
      // Under a hundredth of a square metre is the hairline where two triangles only touch.
      if (under < 0.01) continue;
      complaints.push(
        `${path.name} has ${under.toFixed(2)} m² under ${name} or less than ${PATH_OVER_GROUND * 1000} mm over it, ` +
          `the worst ${(least * 1000).toFixed(0)} mm at (${fmt([at[0]!, at[1]!])})`,
      );
    }
  }
  process.stderr.write(`  noPathGoesUnderTheGround: ${judged.toFixed(0)} m² of path judged, against ${grounds.length} drawn grounds\n`);
  if (judged < 1000) complaints.push(`only ${judged.toFixed(0)} m² of path was found over the park's grass`);
  return complaints;
};

/**
 * **The park's own paving goes up and over every bridge — one continuous
 * path, never a second floor and never a ribbon left lying in the tunnel.**
 *
 * Jim, 2026-08-24: *"the 'floor' on the bridge should be the normal path
 * texture — it should read as a continuous path that goes over a bridge."*
 * `pathGraph.ts` draws one sandy ribbon and one cream kerb for the whole
 * park, and `World.ts` lifts the stretch a bridge carries onto that
 * bridge's own surface (`drapePathsOverBridges`). That is the *only*
 * mechanism there is, which is exactly why it needs measuring: paths are
 * drawn before the train has solved a loop, so the untouched ribbon lies on
 * the terrain — straight through the arch, under the bridge standing over
 * it.
 *
 * Measured off the built meshes' own vertex buffers, never off the drape
 * call:
 *
 * 1. **Every vertex a bridge carries is on that bridge**, at the layer's
 *    own lift above its surface, to the millimetre. A vertex left on the
 *    terrain here is the ribbon-through-the-tunnel bug.
 * 2. **Both layers are carried alike.** The kerb reaches further out than
 *    the surface it borders, so it is the layer that tears first — the
 *    first build of this carried 161 surface vertices and only 85 kerb
 *    ones, splitting the kerb down the middle of every bridge while the
 *    paving itself looked perfect. So the two counts must agree.
 * 3. **Nothing is left in the tunnel**: no path vertex inside the deck's
 *    own span may sit below the built soffit over it.
 * 4. **It cannot pass vacuously.** A park with bridges must have paving on
 *    them — zero carried vertices is a finding, not a pass, which is the
 *    trap every other bridge check here has had to be written against.
 */
const theDrawnPathRidesOverEveryBridge: Invariant = (facts) => {
  const complaints: string[] = [];
  const bridges = facts.world.train.bridges;
  if (bridges.length === 0) return complaints;

  const layers: { name: string; mesh: Mesh; lifts: readonly number[] }[] = [];
  facts.world.garden.group.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    if (object.name === 'path-surface') layers.push({ name: object.name, mesh: object, lifts: [PATH_SURFACE_LIFT] });
    // The kerb's inner edge is on the surface's edge, its outer edge at its own lift.
    if (object.name === 'path-kerb') layers.push({ name: object.name, mesh: object, lifts: [PATH_KERB_LIFT, PATH_SURFACE_LIFT] });
  });
  if (layers.length !== 2) {
    complaints.push(
      `expected the garden to hold both drawn path layers to measure, found ` +
        `${layers.length} (${layers.map((l) => l.name).join(', ') || 'none'}) — the mesh names ` +
        'in pathGraph.ts have changed and this invariant is measuring nothing',
    );
    return complaints;
  }

  const carried: Record<string, (readonly [number, number])[]> = {};
  for (const { name, mesh, lifts } of layers) {
    const position = mesh.geometry.getAttribute('position');
    const on: (readonly [number, number])[] = [];
    let worstOff = 0;
    let worstAt: readonly [number, number] = [0, 0];
    for (let i = 0; i < position.count; i += 1) {
      const x = position.getX(i);
      const y = position.getY(i);
      const z = position.getZ(i);
      let surface: number | null = null;
      for (const bridge of bridges) {
        const here = bridge.pavingHeightAt(x, z);
        if (here !== null && (surface === null || here > surface)) surface = here;
      }
      if (surface === null) continue;
      on.push([x, z]);
      const above = y - surface;
      // Between the two where the kerb is cut across itself, on a fold of the ground.
      const off = Math.max(0, Math.min(...lifts) - above, above - Math.max(...lifts));
      if (off > worstOff) {
        worstOff = off;
        worstAt = [x, z];
      }
    }
    carried[name] = on;
    // A millimetre: the drape writes the height straight in, so anything
    // bigger than float noise means a vertex was missed, not rounded.
    if (worstOff > 0.001) {
      complaints.push(
        `the drawn ${name} sits ${worstOff.toFixed(3)} m off the bridge carrying it at ` +
          `(${fmt(worstAt)}) — the paving is not riding the hump there, it is draped on ` +
          'whatever was under it when the path was drawn',
      );
    }
  }

  // **The kerb is beside its paving all the way over.** Not by counting
  // vertices — both are cut wherever the ground under them folds, each where it
  // must be — but by looking for it: every corner of paving a bridge carries
  // has kerb no further off than the widest path's own half-width and the
  // furthest apart two corners along a kerb are.
  const surfaceCount = carried['path-surface']?.length ?? 0;
  if (surfaceCount === 0) {
    complaints.push(
      `${bridges.length} bridge(s) are built and not one vertex of the drawn paving is on any ` +
        'of them — the path does not go over the bridges at all, and every check above ' +
        'passed by having nothing to measure',
    );
  } else {
    const reach = Math.max(...facts.pathEdges.map((edge) => edge.halfWidth)) + 2;
    let furthest = 0;
    let where: readonly [number, number] = [0, 0];
    for (const [x, z] of carried['path-surface'] ?? []) {
      const gap = Math.min(...(carried['path-kerb'] ?? []).map(([kx, kz]) => Math.hypot(kx - x, kz - z)));
      if (gap > furthest) [furthest, where] = [gap, [x, z]];
    }
    if (furthest > reach) {
      complaints.push(
        `the nearest kerb on a bridge to the paving at (${fmt(where)}) is ${furthest.toFixed(2)} m from it, past ${reach.toFixed(2)} m — ` +
          'the kerb is torn off the paving it borders over a bridge',
      );
    }
  }

  // 3. Nothing left lying in a tunnel — stated where the train is, not
  //    where the deck is.
  //
  //    The test is deliberately anchored to the **rail centre line**, not to
  //    the deck's own span. A first attempt used `deckCovers` and fired on
  //    perfectly good paving: the crown's soffit is flat only over
  //    `ARCH_CLEAR_HALF`, and past that the arch's haunch curves down toward
  //    its springing, so a hump's road legitimately runs *below* the crown
  //    soffit's height once it is out over the solid abutment (measured 4.06
  //    m of road under a 4.18 m soffit, 2.4 m along, with nothing wrong at
  //    all). Within the train's own swept half-width of the rail there is no
  //    such ambiguity: paving below the soffit there is paving the train
  //    would drive through.
  const railPoint = { x: 0, z: 0 };
  const route = facts.world.train.route;
  // **How much of this clause actually ran.** A vertex is only judged where
  // its own bridge reports a tunnel over it, so a geometry change that
  // narrowed `soffitYAt`'s domain would empty this clause out while leaving
  // it triumphantly green. The count is announced below, including zero.
  let judged = 0;
  for (const crossing of facts.world.train.crossings) {
    const bridge = bridges.find((b) => b.deckCovers(crossing.x, crossing.z));
    if (!bridge) continue;
    for (const { name, mesh } of layers) {
      const position = mesh.geometry.getAttribute('position');
      for (let i = 0; i < position.count; i += 1) {
        const x = position.getX(i);
        const z = position.getZ(i);
        if (bridge.pavingHeightAt(x, z) === null) continue;
        route.flatPointAt(route.distanceNear(x, z), railPoint);
        if (Math.hypot(x - railPoint.x, z - railPoint.z) > TRACK_CLEARANCE) continue;
        // **The soffit in this vertex's own column, not one world height for
        // the whole crossing.** See `Bridge.soffitYAt` and issue #635: this
        // read `new Box3().setFromObject(deckMesh).min.y`, and that marker is
        // a plate lying flat in world `y` while the road beside it leans with
        // the planet. The disagreement is nil at the park centre and grows
        // monotonically with radius — 1.865 m at the outermost canonical
        // crossing, against a road that in fact cleared the drawn stone
        // beneath it by 0.327 m with open sky overhead.
        const soffit = bridge.soffitYAt(x, z);
        if (soffit === null) continue;
        judged += 1;
        const y = position.getY(i);
        if (y < soffit) {
          complaints.push(
            `the drawn ${name} passes under the bridge at (${fmt([crossing.x, crossing.z])}): a ` +
              `vertex at (${fmt([x, z])}) sits at ${y.toFixed(2)} m, below the ${soffit.toFixed(2)} m ` +
              'soffit standing over the track — the path is draped through the tunnel',
          );
          break;
        }
      }
    }
  }
  // CLAUDE.md: "when a check stops covering something, it must say so on every
  // run". `process.stderr`, not `console.log` — vitest's default reporter
  // shows console output from failing tests only, which is the exact case a
  // coverage note is not for.
  process.stderr.write(
    judged === 0
      ? `  theDrawnPathRidesOverEveryBridge: NO path vertex stood under any arch — ` +
        `the tunnel clause asserted nothing on this seed\n`
      : `  theDrawnPathRidesOverEveryBridge: ${judged} path vertices judged against their ` +
        `own column's soffit\n`,
  );

  return complaints;
};

/**
 * **Every triangle of the drawn paving faces the sky — none is wound into the
 * ground.**
 *
 * The paving and its kerb are `FrontSide` ribbons swept along each route. Where
 * a route turns tighter than its own half-width — a filleted corner of radius
 * ~1 m on a 2.6 m path — the inner edge, offset along the normal, runs
 * *backwards* between the two cusps of a swallowtail, and the quads between
 * those stations fold over, wound face-down. The camera culls them, so a child
 * sees a hole in the path: 189 such triangles (64.5 m²) of `path-surface` and
 * 451 of `path-kerb` on the canonical seed, before this was measured. A route
 * whose control points carry a few-centimetre jog does the same thing a second
 * way: the Catmull-Rom's tangent flips there, both edges swap sides, and the
 * whole cross-section folds.
 *
 * Measured off the built meshes' own index and position buffers, after the
 * drape over the bridges, against **the planet's up at the triangle**
 * (`upAt`), not world `+Y` — the park is a cap of a sphere, and at its rim
 * `+Y` is 40° off the ground's own up. A triangle of zero area (a collapsed
 * corner's fan) has no facing and is not judged.
 *
 * Every triangle with area is judged, however steep. An earlier version set
 * aside triangles standing steeper than 60°, because a bridge's drape then
 * hung other routes' paving as sheets whose sign against `up` said nothing
 * about winding. The sheets are gone (`keepRouteOffBridges`,
 * `noDrawnPavingStandsUpAsASheet`), and a steep triangle that is wound into
 * the ground is a hole like any other, so nothing is set aside now.
 */
const noDrawnPavingFacesTheGround: Invariant = (facts) => {
  const complaints: string[] = [];
  const layers: Mesh[] = [];
  facts.world.garden.group.traverse((object) => {
    if (object instanceof Mesh && (object.name === 'path-surface' || object.name === 'path-kerb')) {
      layers.push(object);
    }
  });
  if (layers.length !== 2) {
    return [
      `expected the garden to hold both drawn path layers, found ${layers.length} — the mesh ` +
        'names in pathGraph.ts have changed and this invariant is measuring nothing',
    ];
  }
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const ab = new Vector3();
  const ac = new Vector3();
  const normal = new Vector3();
  const up = new Vector3();
  const coverage: string[] = [];
  for (const mesh of layers) {
    const position = mesh.geometry.getAttribute('position');
    const index = mesh.geometry.getIndex();
    const count = index ? index.count : position.count;
    const at = (slot: number): number => (index ? index.getX(slot) : slot);
    let judged = 0;
    let down = 0;
    let downArea = 0;
    let first: Vector3 | null = null;
    for (let slot = 0; slot + 2 < count; slot += 3) {
      a.fromBufferAttribute(position, at(slot));
      b.fromBufferAttribute(position, at(slot + 1));
      c.fromBufferAttribute(position, at(slot + 2));
      normal.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a));
      const area = normal.length() / 2;
      // Float noise on a collapsed fan corner, not a face anyone can see.
      if (area < 1e-8) continue;
      upAt((a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3, (a.z + b.z + c.z) / 3, up);
      judged += 1;
      if (normal.dot(up) >= 0) continue;
      down += 1;
      downArea += area;
      first ??= new Vector3().addVectors(a, b).add(c).divideScalar(3);
    }
    coverage.push(`${mesh.name} ${judged} triangles`);
    if (judged === 0) {
      complaints.push(`the drawn ${mesh.name} has no triangles to judge — this measured nothing`);
    } else if (down > 0 && first) {
      complaints.push(
        `${down} of ${judged} ${mesh.name} triangles (${downArea.toFixed(2)} m²) are wound ` +
          `face-down, into the ground — culled, so a hole in the path; first at ` +
          `(${first.x.toFixed(2)}, ${first.y.toFixed(2)}, ${first.z.toFixed(2)}). The ribbon folds ` +
          'over itself where it turns tighter than its own half-width',
      );
    }
  }
  process.stderr.write(`  noDrawnPavingFacesTheGround: judged ${coverage.join(', ')}\n`);
  return complaints;
};

/**
 * **No lawn shows through the paving: wherever a drawn path runs, the ground
 * across its full width is paved or kerbed.**
 *
 * Jim, playing: holes in the paths. {@link noDrawnPavingFacesTheGround} sees
 * one cause — a ribbon wound face-down — but not the others, because the cure
 * for a fold can itself be a hole: a ribbon that cannot turn is drawn in or
 * pinched shut, and a pinched path is lawn across its whole width (seed 15's
 * dodgems spur at (58.0, 32.0), 1.2 m², before its jog was eased). Nor does it
 * see where two ribbons meet: each is cut square at its ends, so two routes
 * ending together at an angle leave a wedge of lawn outside the corner between
 * their kerbs (seed 11, (-43.0, -13.0)), and a route turning back on itself
 * comes to a point with lawn either side (seed 11, (35.5, -13.6), 3.54 m²).
 *
 * So this asks the built meshes, in plan, against the centreline the paving
 * was swept along ({@link ParkFacts.drawnPathSamples}): every point within a
 * run's half-width (less {@link LAWN_INSET}) must lie under a face-up
 * triangle of `path-surface` or `path-kerb`. Two kinds of point, because the
 * ends of a run are not a run:
 *
 * - **Along a run** — square-on one of its segments, or within reach of one
 *   of its inner stations. Uncovered points here are gathered into connected
 *   holes on a {@link LAWN_STEP} grid.
 * - **Round a run's end** — the half-disc past a square-cut end is meant to be
 *   lawn, so a point there counts only if it sits in a **notch**: going round
 *   the end at its distance, the lawn it is in spans less than
 *   {@link LAWN_NOTCH_ARC} before paving closes it off on both sides. A dead
 *   end's lawn spans 180°; the outside of a corner two routes make, or a
 *   hairpin's V, spans much less.
 *
 * A hole or notch larger than {@link LAWN_HOLE_MAX} fails. The coverage
 * printed on every run says how much was asked.
 */
const LAWN_INSET = 0.05;
/** Grid pitch the paving is asked at, metres. */
const LAWN_STEP = 0.1;
/** Lawn round a run's end spanning less than this (radians, 150°) is a notch in the paving, not the ground past a dead end. */
const LAWN_NOTCH_ARC = (150 * Math.PI) / 180;
/**
 * The largest hole allowed, m²: a hand's breadth square. What stands after the
 * fix is well under it — seams where a kerb band ends a few centimetres short
 * of another route's paving; see the numbers in `HANDOFF-sb-ribbon.md`.
 */
const LAWN_HOLE_MAX = 0.05;
/** tan 10°: a path's end cut this far off square still reads as square. */
const LAWN_END_SKEW = Math.tan((10 * Math.PI) / 180);
/** A run passing this near another's end (metres) meets it there. */
const LAWN_JOINED = 0.1;
/** Runs at an end all leaving it within this (radians, 45°) of one another leave it one way: a dead end. */
const LAWN_ONE_WAY = Math.PI / 4;

const noLawnShowsThroughThePaving: Invariant = (facts) => {
  const triangles: [number, number, number, number, number, number][] = [];
  facts.world.garden.group.traverse((object) => {
    if (!(object instanceof Mesh) || !isPathLayer(object.name)) return;
    const position = object.geometry.getAttribute('position');
    const index = object.geometry.getIndex();
    const count = index ? index.count : position.count;
    for (let slot = 0; slot + 2 < count; slot += 3) {
      const [a, b, c] = [slot, slot + 1, slot + 2].map((k) => (index ? index.getX(k) : k)) as [number, number, number];
      const t: [number, number, number, number, number, number] = [
        position.getX(a), position.getZ(a), position.getX(b), position.getZ(b), position.getX(c), position.getZ(c),
      ];
      // Face-up in plan: the same winding the builders emit for the sky.
      if ((t[3] - t[1]) * (t[4] - t[0]) - (t[2] - t[0]) * (t[5] - t[1]) > 1e-9) triangles.push(t);
    }
  });
  const samples = facts.drawnPathSamples;
  if (triangles.length === 0 || samples.length === 0) {
    return [`measured nothing: ${triangles.length} face-up path triangles, ${samples.length} centreline samples`];
  }
  const cell = (x: number, z: number): string => `${Math.floor(x)},${Math.floor(z)}`;
  const byCell = new Map<string, number[]>();
  triangles.forEach((t, id) => {
    for (let i = Math.floor(Math.min(t[0], t[2], t[4])); i <= Math.floor(Math.max(t[0], t[2], t[4])); i += 1) {
      for (let j = Math.floor(Math.min(t[1], t[3], t[5])); j <= Math.floor(Math.max(t[1], t[3], t[5])); j += 1) {
        const list = byCell.get(`${i},${j}`);
        if (list) list.push(id);
        else byCell.set(`${i},${j}`, [id]);
      }
    }
  });
  const covered = (x: number, z: number): boolean =>
    (byCell.get(cell(x, z)) ?? []).some((id) => {
      const t = triangles[id]!;
      const side = (px: number, pz: number, qx: number, qz: number): number => (qz - pz) * (x - px) - (qx - px) * (z - pz);
      return side(t[0], t[1], t[2], t[3]) >= -1e-9 && side(t[2], t[3], t[4], t[5]) >= -1e-9 && side(t[4], t[5], t[0], t[1]) >= -1e-9;
    });

  // Runs: where each starts and ends in `samples`.
  const runs = new Map<number, { first: number; last: number }>();
  samples.forEach((s, i) => {
    const run = runs.get(s.run);
    if (run) run.last = i;
    else runs.set(s.run, { first: i, last: i });
  });

  // Past a run's square-cut end is not along it, however near an inner station.
  const pastAnEnd = (run: { first: number; last: number }, x: number, z: number): boolean =>
    [
      [run.first, run.first + 1],
      [run.last, run.last - 1],
    ].some(([end, inner]) => {
      const e = samples[end!];
      const q = samples[inner!];
      if (!e || !q || q.run !== e.run) return false;
      const ux = e.x - q.x;
      const uz = e.z - q.z;
      return (x - e.x) * ux + (z - e.z) * uz > 0 && Math.hypot(x - e.x, z - e.z) < 2 * e.halfWidth;
    });

  const withinEndBand = (run: { first: number; last: number }, x: number, z: number): boolean =>
    [
      [run.first, run.first + 1],
      [run.last, run.last - 1],
    ].some(([end, inner]) => {
      const e = samples[end!];
      const q = samples[inner!];
      if (!e || !q || q.run !== e.run) return false;
      const length = Math.hypot(e.x - q.x, e.z - q.z);
      if (length === 0) return false;
      const behind = ((e.x - x) * (e.x - q.x) + (e.z - z) * (e.z - q.z)) / length;
      return behind >= 0 && behind < e.halfWidth * LAWN_END_SKEW && Math.hypot(x - e.x, z - e.z) <= e.halfWidth + 0.1;
    });

  // Along the runs.
  const holes = new Map<string, [number, number]>();
  const asked = new Set<string>();
  const key = (x: number, z: number): string => `${Math.round(x / LAWN_STEP)},${Math.round(z / LAWN_STEP)}`;
  for (let i = 1; i < samples.length; i += 1) {
    const a = samples[i - 1]!;
    const b = samples[i]!;
    if (a.run !== b.run) continue;
    const run = runs.get(a.run)!;
    const reach = a.halfWidth - LAWN_INSET;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const length2 = dx * dx + dz * dz;
    for (let gx = Math.round((Math.min(a.x, b.x) - reach) / LAWN_STEP); gx * LAWN_STEP <= Math.max(a.x, b.x) + reach; gx += 1) {
      for (let gz = Math.round((Math.min(a.z, b.z) - reach) / LAWN_STEP); gz * LAWN_STEP <= Math.max(a.z, b.z) + reach; gz += 1) {
        const x = gx * LAWN_STEP;
        const z = gz * LAWN_STEP;
        const t = length2 > 0 ? ((x - a.x) * dx + (z - a.z) * dz) / length2 : 0;
        // Square-on this segment, or round one of its stations that is not the run's end.
        const squareOn = t >= 0 && t <= 1 && Math.hypot(x - a.x - t * dx, z - a.z - t * dz) <= reach;
        const nearInner =
          (i - 1 !== run.first && Math.hypot(x - a.x, z - a.z) <= reach) ||
          (i !== run.last && Math.hypot(x - b.x, z - b.z) <= reach);
        if (!squareOn && (!nearInner || pastAnEnd(run, x, z))) continue;
        // The last sliver before a square-cut end is the end's to cut: across
        // is read off a chord of the centreline, so an end comes out a few
        // degrees off the last segment's own square (seed 11's hotel doormat
        // at (-21.15, 54.35), 3°: a 0.08 m² sliver of "lawn" along the cut).
        if (withinEndBand(run, x, z)) continue;
        const k = `${gx},${gz}`;
        if (asked.has(k)) continue;
        asked.add(k);
        if (!covered(x, z)) holes.set(k, [x, z]);
      }
    }
  }
  const found: { area: number; x: number; z: number; what: string }[] = [];
  const seen = new Set<string>();
  for (const [start, at] of holes) {
    if (seen.has(start)) continue;
    seen.add(start);
    let n = 0;
    const stack = [start];
    while (stack.length > 0) {
      const [i, j] = stack.pop()!.split(',').map(Number) as [number, number];
      n += 1;
      for (let di = -1; di <= 1; di += 1) {
        for (let dj = -1; dj <= 1; dj += 1) {
          const next = `${i + di},${j + dj}`;
          if (holes.has(next) && !seen.has(next)) {
            seen.add(next);
            stack.push(next);
          }
        }
      }
    }
    found.push({ area: n * LAWN_STEP * LAWN_STEP, x: at[0], z: at[1], what: 'hole in a path' });
  }

  // Round the runs' ends. Where every run at an end leaves it one way — one
  // route stopping, or several arriving side by side at one doorway — it is a
  // dead end, and the lawn past its square-cut end is meant to be there. The
  // rest are where routes meet at an angle, and are asked in rings.
  const bearingsFrom = (run: { first: number; last: number }, x: number, z: number): number[] => {
    let best = Infinity;
    let at = -1;
    for (let i = run.first + 1; i <= run.last; i += 1) {
      const a = samples[i - 1]!;
      const b = samples[i]!;
      const d = pointToSegment([x, z], [a.x, a.z], [b.x, b.z]);
      if (d < best) {
        best = d;
        at = i;
      }
    }
    if (at < 0 || best > LAWN_JOINED) return [];
    const out: number[] = [];
    for (const [from, way] of [
      [at, -1],
      [at - 1, 1],
    ] as const) {
      for (let k = from; k >= run.first && k <= run.last; k += way) {
        const p = samples[k]!;
        const d = Math.hypot(p.x - x, p.z - z);
        if (d >= 1) {
          out.push(Math.atan2(p.z - z, p.x - x));
          break;
        }
      }
    }
    return out;
  };
  const ends: { x: number; z: number; reach: number }[] = [];
  const deadEnds: { run: { first: number; last: number }; x: number; z: number }[] = [];
  for (const run of runs.values()) {
    for (const i of [run.first, run.last]) {
      const s = samples[i]!;
      const bearings = [...runs.values()].flatMap((other) => bearingsFrom(other, s.x, s.z)).sort((p, q) => p - q);
      let widest = 0;
      bearings.forEach((bearing, k) => {
        const next = k + 1 < bearings.length ? bearings[k + 1]! : bearings[0]! + 2 * Math.PI;
        widest = Math.max(widest, next - bearing);
      });
      if (bearings.length < 2 || widest >= 2 * Math.PI - LAWN_ONE_WAY) {
        deadEnds.push({ run, x: s.x, z: s.z });
        continue;
      }
      if (ends.some((e) => Math.hypot(e.x - s.x, e.z - s.z) < LAWN_STEP / 2)) continue;
      ends.push({ x: s.x, z: s.z, reach: s.halfWidth - LAWN_INSET });
    }
  }
  const pastADeadEnd = (x: number, z: number): boolean =>
    deadEnds.some((end) => Math.hypot(x - end.x, z - end.z) < 4 && pastAnEnd(end.run, x, z));
  const ARC_STEPS = 180;
  let endsAsked = 0;
  for (const end of ends) {
    let notch = 0;
    for (let rho = LAWN_STEP / 2; rho <= end.reach; rho += LAWN_STEP) {
      const lawn: boolean[] = [];
      for (let s = 0; s < ARC_STEPS; s += 1) {
        const angle = (s / ARC_STEPS) * 2 * Math.PI;
        const x = end.x + Math.cos(angle) * rho;
        const z = end.z + Math.sin(angle) * rho;
        // Along some run is the other clause's to judge.
        lawn.push(!asked.has(key(x, z)) && !covered(x, z) && !pastADeadEnd(x, z));
      }
      const firstPaved = lawn.indexOf(false);
      if (firstPaved < 0) continue; // all lawn: nothing reaches this end
      endsAsked += 1;
      // Contiguous lawn arcs, walked round from a paved step.
      let span = 0;
      for (let s = 1; s <= ARC_STEPS; s += 1) {
        if (lawn[(firstPaved + s) % ARC_STEPS]) {
          span += 1;
          continue;
        }
        if (span > 0 && (span / ARC_STEPS) * 2 * Math.PI < LAWN_NOTCH_ARC) {
          notch += (span / ARC_STEPS) * 2 * Math.PI * rho * LAWN_STEP;
        }
        span = 0;
      }
    }
    if (notch > 0) found.push({ area: notch, x: end.x, z: end.z, what: 'notch of lawn where paving meets at a path end' });
  }

  found.sort((p, q) => q.area - p.area);
  const worst = found[0];
  process.stderr.write(
    `  noLawnShowsThroughThePaving: ${asked.size} points along ${runs.size} runs, ${ends.length} run ends ` +
      `(${deadEnds.length} dead; ${endsAsked} rings round the rest), ${triangles.length} face-up triangles; largest ${
        worst ? `${worst.area.toFixed(3)} m² at (${worst.x.toFixed(2)}, ${worst.z.toFixed(2)})` : 'none'
      }\n`,
  );
  return found
    .filter((hole) => hole.area > LAWN_HOLE_MAX)
    .map(
      (hole) =>
        `${hole.what}: ${hole.area.toFixed(2)} m² of lawn at (${hole.x.toFixed(2)}, ${hole.z.toFixed(2)}), ` +
        `more than the ${LAWN_HOLE_MAX} m² allowed`,
    );
};

/**
 * **Paving a bridge holds up in mid-air has stone under it** (issue #349).
 *
 * Jim, playing `main` just after the entrance bridge landed: *"on entering the
 * park and walking straight to the first bridge, there is some weird item
 * clipping into the bridge"* — sandy, path-coloured geometry projecting out
 * through the masonry below deck level, a flat wedge out of the near spandrel
 * beside the arch.
 *
 * It was the drawn path itself. `bridges.ts` decides which path vertices a
 * bridge lifts onto its hump, and `bridgeFootprint.ts` decides how far out the
 * masonry is swept, and the two were independent sums off the same crossing:
 * the lift reached `roadHalf + PATH_KERB_OVERHANG + PATH_CARRIER_SLACK` while
 * the stone stopped at `roadHalf + BRIDGE_WALL_THICKNESS`, so up to 0.375 m of
 * paving hung 4 m in the air past the parapet with nothing beneath it. The
 * quad joining it back down to the un-lifted terrain vertex beside it is the
 * wedge in the screenshot. CLAUDE.md's "two definitions of one thing, kept in
 * step by hand", and neither of the two existing bridge-width invariants could
 * see it: one measures where a *walker* can stand (inside the parapets, so it
 * never looks outside them), the other that the paving rides the hump at the
 * right *height* (which this paving did — that was the problem).
 *
 * So this asks the one question neither did: of the paving each bridge lifts
 * clear of the ground, is any of it outside that bridge's own masonry in plan?
 * Measured off the built park — the real drawn path meshes against the real
 * swept shell triangles ({@link ParkFacts.bridgePaving}) — never against
 * either module's own arithmetic, which is exactly what agreed with itself
 * while disagreeing with the other.
 *
 * **Deliberately about paving held in the air, not paving past the outline.**
 * `pavingHeightAt` pads along the spine as well as across it, so it claims
 * paving a metre or so beyond the last of the masonry at each ramp foot —
 * where the hump has already come back down to the terrain and the paving is
 * simply lying on the ground, which is correct and invisible. Judging every
 * claimed vertex against the plan outline reports 1.27 m of "overhang" there
 * on the canonical seed and would have had to be loosened to go green; the
 * defect is specifically paving with *daylight* under it.
 *
 * Proven red before green (2026-08-29): against the pre-fix geometry it fires
 * on both canonical bridges — see the fix's own PR for the message.
 */
const bridgePavingIsCarriedByItsOwnMasonry: Invariant = (facts) => {
  const complaints: string[] = [];
  const built = facts.world.train.bridges.length;
  if (built === 0) return complaints;

  if (facts.bridgePaving.length !== built) {
    complaints.push(
      `the park built ${built} bridge(s) but ${facts.bridgePaving.length} were measured for ` +
        'paving overhang — the "railway-bridges" group no longer holds one child group per ' +
        'built bridge, and this invariant is measuring the wrong stone',
    );
    return complaints;
  }

  // Without this the whole check passes vacuously on a park whose paving the
  // bridges never claimed at all — the "check that cannot fail" trap, and the
  // state a `pavingHeightAt` that returned `null` everywhere would leave it in.
  const totalLifted = facts.bridgePaving.reduce((sum, b) => sum + b.liftedClearOfGround, 0);
  if (totalLifted === 0) {
    complaints.push(
      `${built} bridge(s) are built and not one vertex of the drawn paving is lifted clear of ` +
        'the ground by any of them — no bridge is carrying its path, and the overhang check ' +
        'below has nothing to measure',
    );
    return complaints;
  }

  for (const bridge of facts.bridgePaving) {
    if (bridge.unsupported === 0) continue;
    complaints.push(
      `${bridge.name} lifts ${bridge.unsupported} of its ${bridge.liftedClearOfGround} carried ` +
        `paving vertices past its own masonry: the worst (${bridge.worstLayer}) sits ` +
        `${bridge.worstOverhang.toFixed(3)} m outside the stone in plan at ` +
        `(${fmt([bridge.worstAt[0], bridge.worstAt[2]])}), ` +
        `${bridge.worstAboveGround.toFixed(2)} m above the ground under it — that paving is ` +
        'hanging in mid-air past the parapet, and it is what clips through the masonry',
    );
  }

  return complaints;
};

/**
 * **No drawn paving stands up on edge as a sheet.**
 *
 * `pathGraph.ts`'s `drapePathsOverBridges` lifts every paving vertex that
 * stands inside a bridge's drawn stone onto the hump — which is right for the
 * route the bridge carries, and wrong for any *other* route whose ribbon
 * merely passes through the same ground in plan. That route's vertices inside
 * the stone go up to the deck while its vertices a stride outside stay on the
 * lawn, and the triangle between them is a wall of sandy paving several
 * metres tall with no masonry round it. Found on seed 131: the authored gate
 * corridor runs straight down `x = 0` through the ground the bridge at
 * (-2.2, 40.3) stands on, and 4.85 m sheets of paving hung either side of its
 * deck.
 *
 * Every other bridge-paving check here asks about *vertices* — is each lifted
 * one on its bridge, at the right height, over stone — and every one of those
 * vertices was. The fault is between them, so this asks about **edges**: of
 * every triangle edge in both drawn layers, does any climb more than a child's
 * own step ({@link BUILDING_STEP_UP}) at a grade steeper than she can walk
 * ({@link SPRINT_LOCAL_GRADE_CEILING})? A drawn ramp never does — its grade is
 * held under `MAX_RAMP_GRADIENT` by construction, and one edge of it rises a
 * few tens of centimetres at most — so either threshold alone would be enough,
 * and both are the player's numbers, not the generator's.
 *
 * Height is {@link altitudeAt} — above the ground, measured from the planet's
 * centre — not world `y`: 150 m out the lawn itself leans 40 degrees, and a
 * world-`y` rise would call every ordinary path out there a cliff.
 */
const noDrawnPavingStandsUpAsASheet: Invariant = (facts) => {
  const complaints: string[] = [];
  const layers: { name: string; mesh: Mesh }[] = [];
  facts.world.garden.group.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    if (isPathLayer(object.name)) layers.push({ name: object.name, mesh: object });
  });
  if (layers.length !== PATH_LAYERS.length) {
    complaints.push(
      `expected both drawn path layers to measure, found ${layers.length} ` +
        `(${layers.map((l) => l.name).join(', ') || 'none'}) — this invariant is measuring nothing`,
    );
    return complaints;
  }

  let edgesMeasured = 0;
  let edgesAboveTheLawn = 0;
  for (const { name, mesh } of layers) {
    const position = mesh.geometry.getAttribute('position');
    const index = mesh.geometry.getIndex();
    const altitude = new Float64Array(position.count);
    for (let i = 0; i < position.count; i += 1) {
      altitude[i] = altitudeAt(position.getX(i), position.getY(i), position.getZ(i));
    }
    const corner = (k: number): number => (index ? index.getX(k) : k);
    const triangles = (index ? index.count : position.count) / 3;
    const sheets: { at: readonly [number, number]; rise: number; grade: number }[] = [];
    for (let t = 0; t < triangles; t += 1) {
      let worst: { at: readonly [number, number]; rise: number; grade: number } | null = null;
      for (let e = 0; e < 3; e += 1) {
        const a = corner(3 * t + e);
        const b = corner(3 * t + ((e + 1) % 3));
        edgesMeasured += 1;
        const rise = Math.abs((altitude[a] as number) - (altitude[b] as number));
        if (rise > BUILDING_STEP_UP / 4) edgesAboveTheLawn += 1;
        if (rise <= BUILDING_STEP_UP) continue;
        const run = Math.hypot(position.getX(a) - position.getX(b), position.getZ(a) - position.getZ(b));
        const grade = rise / Math.max(run, 1e-6);
        if (grade <= SPRINT_LOCAL_GRADE_CEILING) continue;
        if (!worst || rise > worst.rise) {
          worst = { at: [position.getX(a), position.getZ(a)] as const, rise, grade };
        }
      }
      if (worst) sheets.push(worst);
    }
    if (sheets.length === 0) continue;
    // One line per place, not per triangle: a sheet is a dozen triangles.
    const places: { at: readonly [number, number]; rise: number; grade: number; count: number }[] = [];
    for (const sheet of sheets) {
      const near = places.find((p) => Math.hypot(p.at[0] - sheet.at[0], p.at[1] - sheet.at[1]) < 6);
      if (!near) {
        places.push({ ...sheet, count: 1 });
        continue;
      }
      near.count += 1;
      if (sheet.rise > near.rise) Object.assign(near, { at: sheet.at, rise: sheet.rise, grade: sheet.grade });
    }
    for (const place of places) {
      complaints.push(
        `the drawn ${name} stands up as a sheet at (${fmt(place.at)}): ${place.count} triangle(s), ` +
          `the worst edge rising ${place.rise.toFixed(2)} m at a grade of ${place.grade.toFixed(2)} ` +
          `(a child climbs ${BUILDING_STEP_UP} m at ${SPRINT_LOCAL_GRADE_CEILING.toFixed(2)}) — ` +
          'a wall of paving between a bridge deck and the lawn, with no stone round it',
      );
    }
  }
  if (edgesMeasured === 0) {
    complaints.push('the drawn path layers have no triangles — this invariant measured nothing');
  }
  // How much of the paving this actually looked at, said on every run — a
  // green line that never measured a lifted edge would be the vacuous kind.
  process.stderr.write(
    `  noDrawnPavingStandsUpAsASheet: ${edgesMeasured} paving edges measured, ` +
      `${edgesAboveTheLawn} of them rising more than ${(BUILDING_STEP_UP / 4).toFixed(3)} m\n`,
  );
  return complaints;
};

/**
 * **No drawn path ends in mid-air on a bridge** — issue #414.
 *
 * Jim, three times about the same bridge, the third time exactly:
 *
 * > "there is also a path that runs into the side of the bridge — basically
 * > runs into a solid wall"
 *
 * and
 *
 * > "path finding needs to include bridges from the start, not as an
 * > afterthought to add to an existing path layout"
 *
 * A drawn route has two ends. One of them standing on a bridge's paving, well
 * above the ground beneath it, is a path that **stops partway up a ramp or on
 * the deck**: a child follows it and arrives at masonry with nowhere to go.
 * Measured on the canonical seed before the fix, `spur-dodgems` branched off
 * the gate approach at (-22.2, 36.4) — a point on the bridge's own crown, 4.40
 * m in the air — and ran 7 m along the ramp before turning off its side.
 *
 * **This is deliberately unconditional.** It is not scoped to bridges the
 * planner proved, even though scoping it was for a while the only way to make
 * it pass: three of the five seeds were red on it because a bridge had been
 * built where the planner proved none, and narrowing the assertion to hide
 * that is exactly the "never weaken an assertion to make a seed pass" rule.
 * What made it true everywhere was fixing both halves — `paths.ts` keeping off
 * the ground a bridge will stand on, and `bridgeFootprint.ts` refusing to
 * build one where no bridge was ever proven.
 *
 * ## The threshold is the child's own step, not a bridge number
 *
 * A path end at a ramp **foot** is completely correct: the hump has clamped
 * back down to the terrain there, so the paving is lying on the ground and the
 * path simply joins it. Measured, those sit at ~0.06 m. A genuinely stranded
 * end measured 1.13 m to 4.40 m.
 *
 * So the line is {@link BUILDING_STEP_UP} — *the height the game lets a child
 * step up*, from `core/constants.ts`, the same number the walker itself uses.
 * Below it she walks on; above it there is a wall in front of her. Taking the
 * threshold from the player rather than from the generator's own ramp targets
 * is CLAUDE.md's rule, and the lesson `MAX_RAMP_GRADIENT` taught in #375 —
 * that one came from the nav lattice instead of the player, and this whole
 * area went wrong behind it.
 *
 * The two populations are three orders of slack apart, so the invariant does
 * not balance on the constant's exact value.
 */
const noDrawnPathEndsStrandedOnABridge: Invariant = (facts) => {
  const complaints: string[] = [];
  // Not vacuous by construction: a park with no bridges has no way to strand
  // a path end on one, and the seeds that build none are a real outcome now
  // that unproven bridges are refused (seed 2 builds zero). The bridge-side
  // anti-vacuity guard is `bridgePavingIsCarriedByItsOwnMasonry`'s, which
  // already fails if no bridge carries any paving at all.
  for (const end of facts.strandedPathEnds) {
    if (end.aboveGround <= BUILDING_STEP_UP) continue;
    complaints.push(
      `the drawn route "${end.route}" ends at (${fmt(end.at)}) on ${end.bridge}, ` +
        `${end.aboveGround.toFixed(2)} m above the ground beneath it — more than a child's own ` +
        `step-up of ${BUILDING_STEP_UP} m, so the path stops against masonry she cannot get ` +
        'past. A path may cross a bridge; it may not end on one',
    );
  }
  return complaints;
};

/** Do two convex plan polygons overlap by more than `depth` metres (separating-axis test)? */
function convexPlanOverlap(
  a: readonly (readonly [number, number])[],
  b: readonly (readonly [number, number])[],
  depth: number,
): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i += 1) {
      const p = poly[i]!;
      const q = poly[(i + 1) % poly.length]!;
      let nx = -(q[1] - p[1]);
      let nz = q[0] - p[0];
      const length = Math.hypot(nx, nz);
      if (length < 1e-9) continue;
      nx /= length;
      nz /= length;
      let aMin = Infinity;
      let aMax = -Infinity;
      for (const v of a) {
        const d = v[0] * nx + v[1] * nz;
        aMin = Math.min(aMin, d);
        aMax = Math.max(aMax, d);
      }
      let bMin = Infinity;
      let bMax = -Infinity;
      for (const v of b) {
        const d = v[0] * nx + v[1] * nz;
        bMin = Math.min(bMin, d);
        bMax = Math.max(bMax, d);
      }
      if (Math.min(aMax, bMax) - Math.max(aMin, bMin) <= depth) return false;
    }
  }
  return true;
}

/**
 * How deep a paving triangle has to reach into a bridge wall, in plan, to
 * count: a centimetre — float noise on a ribbon edge laid exactly along a
 * parapet's inner face is not a path running into the wall.
 */
const BRIDGE_SIDE_DEPTH = 0.01;

/**
 * **Paths meet a bridge only at its two ends.**
 *
 * Jim, 1 October 2026: *"…and also that don't go through the sides of
 * bridges?"* — and, three times before that about one bridge (#414): *"there
 * is also a path that runs into the side of the bridge — basically runs into
 * a solid wall"*. The bridge-paving invariants above each ask about the paving
 * a bridge *carries* — lifted to the hump, over its own stone, not stranded,
 * not a sheet, not in the tunnel. None asks about paving the bridge does not
 * carry, and none asks where the carried paving gets on and off.
 *
 * So, measured off the built meshes, per bridge:
 *
 * 1. **No other route's paving touches the bridge** — no triangle of any other
 *    route's surface or kerb overlaps, in plan, a stretch of the bridge's
 *    drawn parapet ({@link ParkFacts.bridgeParapetRings}, where a parapet is
 *    actually standing) or any of its drawn stone that stands more than a
 *    child's step ({@link BUILDING_STEP_UP}) above the lawn. A path laid into
 *    the side of the masonry is a path into a wall.
 * 2. **The route it carries stays between its parapets** — none of that
 *    route's own *surface* overlaps a parapet, so it gets on and off only
 *    through the deck's two open ends. (Its kerb is drawn out under the
 *    parapet by design — `Bridge.pavingHeightAt` — so it is not asked.)
 *
 * Which route a bridge carries is read off the mesh as well: the owner
 * (`pathGraph.ts`'s per-vertex `vertexOwners`) of the paving over the bridge's
 * central span, `deckCovers`.
 */
const pathsMeetBridgesOnlyAtTheirEnds: Invariant = (facts) => {
  const complaints: string[] = [];
  const bridges = facts.world.train.bridges;
  if (bridges.length === 0) return complaints;
  const layers: Mesh[] = [];
  facts.world.garden.group.traverse((object) => {
    if (object instanceof Mesh && (object.name === 'path-surface' || object.name === 'path-kerb')) layers.push(object);
  });
  if (layers.length !== 2) {
    return [`expected both drawn path layers, found ${layers.length} — this invariant is measuring nothing`];
  }
  const ownersOf = (mesh: Mesh): Int32Array | null => {
    const owners = mesh.userData['vertexOwners'];
    return owners instanceof Int32Array && owners.length === mesh.geometry.getAttribute('position').count ? owners : null;
  };
  const names = (layers[0]!.userData['ownerNames'] ?? []) as readonly string[];
  for (const mesh of layers) {
    if (!ownersOf(mesh)) {
      return [`the drawn ${mesh.name} carries no per-vertex route owners — pathGraph.ts has changed and nothing can be attributed`];
    }
  }
  const nameOf = (owner: number): string => (owner >= 0 ? (names[owner] ?? `route ${owner}`) : owner === -1 ? 'the plaza' : 'an apron (junction or door)');

  // Each bridge's drawn walls and raised stone, in plan.
  const groups = facts.world.train.group.getObjectByName('railway-bridges')?.children ?? [];
  if (groups.length !== bridges.length) {
    return [`${bridges.length} bridge(s) built but ${groups.length} bridge groups found — measuring the wrong stone`];
  }
  const corner = new Vector3();
  let wallsMeasured = 0;
  let stoneMeasured = 0;
  let trianglesJudged = 0;
  for (let b = 0; b < bridges.length; b += 1) {
    const bridge = bridges[b]!;
    const group = groups[b]!;
    group.updateMatrixWorld(true);
    type Poly = readonly (readonly [number, number])[];
    const walls: Poly[] = [];
    for (const side of [0, 1]) {
      const rings = facts.bridgeParapetRings.filter((ring) => ring.bridge === group.name).filter((_, i) => i % 2 === side);
      for (let i = 0; i + 1 < rings.length; i += 1) {
        const r0 = rings[i]!;
        const r1 = rings[i + 1]!;
        if (!r0.expected || !r1.expected) continue;
        walls.push([r0.outer, r1.outer, r1.inner, r0.inner]);
      }
    }
    const stone: Poly[] = [];
    group.traverse((object) => {
      if (!(object instanceof Mesh) || object.name === 'deck') return;
      const position = object.geometry.getAttribute('position');
      const index = object.geometry.getIndex();
      const count = index ? index.count : position.count;
      for (let slot = 0; slot + 2 < count; slot += 3) {
        const tri: [number, number][] = [];
        let tallest = -Infinity;
        for (let k = 0; k < 3; k += 1) {
          const v = index ? index.getX(slot + k) : slot + k;
          corner.set(position.getX(v), position.getY(v), position.getZ(v)).applyMatrix4(object.matrixWorld);
          tri.push([corner.x, corner.z]);
          tallest = Math.max(tallest, altitudeAt(corner.x, corner.y, corner.z));
        }
        if (tallest > BUILDING_STEP_UP) stone.push(tri);
      }
    });
    wallsMeasured += walls.length;
    stoneMeasured += stone.length;
    if (walls.length === 0) {
      complaints.push(`${group.name} has no standing parapet to measure against — this bridge asserted nothing`);
      continue;
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const poly of [...walls, ...stone]) {
      for (const [x, z] of poly) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minZ = Math.min(minZ, z);
        maxZ = Math.max(maxZ, z);
      }
    }

    // The route(s) this bridge carries: whoever owns the paving over its span —
    // asked of each surface triangle's centroid, since a ribbon's vertices
    // are its two edges and those lie outside the deck's walkable half-width.
    const carried = new Set<number>();
    for (const mesh of layers) {
      if (mesh.name !== 'path-surface') continue;
      const position = mesh.geometry.getAttribute('position');
      const index = mesh.geometry.getIndex();
      const owners = ownersOf(mesh)!;
      const count = index ? index.count : position.count;
      for (let slot = 0; slot + 2 < count; slot += 3) {
        const ids = [0, 1, 2].map((k) => (index ? index.getX(slot + k) : slot + k));
        const x = (position.getX(ids[0]!) + position.getX(ids[1]!) + position.getX(ids[2]!)) / 3;
        const z = (position.getZ(ids[0]!) + position.getZ(ids[1]!) + position.getZ(ids[2]!)) / 3;
        if (bridge.deckCovers(x, z)) carried.add(owners[ids[0]!]!);
      }
    }
    if (carried.size === 0) {
      complaints.push(`${group.name} carries no drawn paving over its span — nothing crosses it`);
    }

    const found = new Map<string, { at: readonly [number, number]; count: number; what: string }>();
    for (const mesh of layers) {
      const position = mesh.geometry.getAttribute('position');
      const index = mesh.geometry.getIndex();
      const owners = ownersOf(mesh)!;
      const count = index ? index.count : position.count;
      for (let slot = 0; slot + 2 < count; slot += 3) {
        const ids = [0, 1, 2].map((k) => (index ? index.getX(slot + k) : slot + k));
        const tri = ids.map((v) => [position.getX(v), position.getZ(v)] as const);
        if (
          tri.every(([x]) => x < minX) || tri.every(([x]) => x > maxX) ||
          tri.every(([, z]) => z < minZ) || tri.every(([, z]) => z > maxZ)
        ) continue;
        const owner = owners[ids[0]!]!;
        const isCarried = carried.has(owner);
        if (isCarried && mesh.name !== 'path-surface') continue;
        trianglesJudged += 1;
        let what: string | null = null;
        if (walls.some((wall) => convexPlanOverlap(tri, wall, BRIDGE_SIDE_DEPTH))) what = 'parapet';
        else if (!isCarried && stone.some((s) => convexPlanOverlap(tri, s, BRIDGE_SIDE_DEPTH))) what = 'stone';
        if (!what) continue;
        const key = `${nameOf(owner)}|${mesh.name}|${what}`;
        const at = [(tri[0]![0] + tri[1]![0] + tri[2]![0]) / 3, (tri[0]![1] + tri[1]![1] + tri[2]![1]) / 3] as const;
        const was = found.get(key);
        if (was) was.count += 1;
        else found.set(key, { at, count: 1, what });
      }
    }
    for (const [key, hit] of found) {
      const [route, layer] = key.split('|');
      complaints.push(
        isCarriedName(route!, carried, nameOf)
          ? `${route}, which runs over ${group.name}'s deck, has ${hit.count} ${layer} triangle(s) running through its ${hit.what} ` +
              `near (${fmt(hit.at)}) — it leaves the bridge through the side, not over an end`
          : `${route}'s ${layer} runs into the side of ${group.name}: ${hit.count} triangle(s) overlap its drawn ` +
              `${hit.what} near (${fmt(hit.at)}) — a path into a wall`,
      );
    }
  }
  process.stderr.write(
    `  pathsMeetBridgesOnlyAtTheirEnds: ${bridges.length} bridge(s), ${wallsMeasured} parapet stretches and ` +
      `${stoneMeasured} raised stone triangles, ${trianglesJudged} paving triangles judged on seed ${facts.seed}\n`,
  );
  return complaints;
};

function isCarriedName(route: string, carried: ReadonlySet<number>, nameOf: (owner: number) => string): boolean {
  for (const owner of carried) if (nameOf(owner) === route) return true;
  return false;
}

/**
 * **The railway is crossed on purpose, and mostly on bridges.**
 *
 * Jim, 23 August 2026: the park is designed around the bridge constraints —
 * `crossingPlan.ts` decides, before a single path is drawn, where the loop
 * can genuinely take a bridge (or, rarely, a deliberate level crossing),
 * and `paths.ts` routes every rail-crossing leg through those sites. This
 * measures the two consequences that matter on the *built* park:
 *
 * 1. **No crossing's fence gap overlaps a station's sealed window.** The
 *    far side of every platform is fenced shut (`fence.ts`'s `stationRun`),
 *    so a crossing inside that window is a paved route walking into a wall
 *    — exactly what stranded 6 waypoints on the canonical seed before the
 *    crossing plan existed (a spur crossed at railDistance 330.1, 3.6 m
 *    from a platform).
 * 2. **At least one real bridge exists** whenever the park has any crossing
 *    at all. This is what keeps the whole invariant honest: with zero
 *    bridges anywhere every per-bridge check above passes vacuously (the
 *    "check that cannot fail" trap), which is precisely the state the three
 *    required seeds were in (0/7, 0/7, 0/5) before the plan-first rework.
 *
 * **What this deliberately no longer asserts, and why** (#349/#392). It used
 * to demand `built >= fallbacks.length` — "real bridges are the rule". That
 * counts the *plan's ambition*, not the park, and CLAUDE.md's rule for this
 * file is to measure the park that was built, never the rules that built it.
 * Two things make it indefensible:
 *
 * - **Its green state on seed 2 was only ever reachable through a defect.**
 *   That seed's two bridges "fitted" solely because the footprint search
 *   modelled a neighbour's parapet as 6.4 m long when the built thing is
 *   ~22 m, so one bridge was built straight through the other's wall. Fixing
 *   that (#349) made the park honest and this clause went red. Measured:
 *   `check:park` on seed 2 reports **33 stranded waypoints on `main` and 3
 *   with the fix** — the "passing" arrangement was stranding thirty
 *   waypoints, and the three that remain are on `main` too.
 * - **It asserts a promise the planner never made.** Seed 2 proves *zero*
 *   bridge sites (canonical proves 4, seeds 5/11 three each, seed 18 one);
 *   all seven of its planned sites are level ones. Demanding bridges there
 *   demands something `crossingPlanSolve.ts` explicitly declined to promise.
 *
 * This is the same correction {@link everyProvenBridgeSiteKeepsItsBridge}
 * already made to its own clause 1 on seed 18 (#374), for the same reason and
 * in the same words: it stopped "asserting a promise the router never made".
 *
 * The promise that *is* made is still enforced, and by the invariant that
 * owns it: every proven bridge site keeps its bridge
 * ({@link everyProvenBridgeSiteKeepsItsBridge}). And the #349 defect itself
 * is caught — red on `main`, green here — by
 * {@link everyBridgeIsWalkableAndReachable}, which found it in the first
 * place. Restating either here would be a second copy of a check, which is
 * the shape of bug this very ticket was about.
 *
 * **A real gap this leaves, deliberately unfilled** (see the issue): nothing
 * asks whether a *level* crossing is walkable. Every per-bridge check in this
 * file iterates `train.bridges` and skips it. A first attempt at closing that
 * here — `standableNear` at the crossing point — went red on five seeds and
 * was wrong twice over: a bridge crossing's point is up on the deck, not on
 * the ground under the arch, and a level crossing's point sits on the track
 * centre-line, which `check:park` separately *requires* to be unstandable
 * (`0/266 centre-line points standable`). Asking it properly means deciding
 * what "walkable across a level crossing" means in height and offset, and a
 * half-thought assertion is worse than a missing one.
 *
 * Thresholds come from the built world (`facts.world.train`) and the
 * fence's own `STATION_GAP` (a leaf-module constant), never from
 * `crossingPlan.ts` itself — importing the plan would both pin the seed
 * (it solves against `PARK_LAYOUT` at module load) and re-measure the
 * rules instead of the park.
 */
/**
 * **The railway's stations stand well apart**: along the track and in a straight
 * line, by the least `clearance.ts` allows (`stationSpread`). Jim, 26 December
 * 2026: *"two stations far too close together - let's have a new rule"*. The
 * shipped park had them 19 m apart on a loop of 235 m. Asked of the stations as
 * built, not of the plan.
 */
const stationsStandWellApart: Invariant = (facts) => {
  const complaints: string[] = [];
  const { stations, route } = facts.world.train;
  const standing = stations.map((s) => ({ name: s.name, distance: s.distance, x: s.standX, z: s.standZ }));
  if (standing.length < 2) return [`the park has ${standing.length} station(s), and a train needs two to go between`];
  standing.forEach((a, i) => {
    for (const b of standing.slice(i + 1)) {
      const spread = stationSpread(a, b, route.length, standing.length);
      if (spread >= 1) continue;
      const ahead = route.wrap(a.distance - b.distance);
      complaints.push(
        `${a.name} at (${fmt([a.x, a.z])}) and ${b.name} at (${fmt([b.x, b.z])}) are ` +
          `${Math.min(ahead, route.length - ahead).toFixed(1)} m apart along a loop of ${route.length.toFixed(1)} m and ` +
          `${Math.hypot(a.x - b.x, a.z - b.z).toFixed(1)} m in a straight line — ${(spread * 100).toFixed(0)}% of the least they may be`,
      );
    }
  });
  return complaints;
};

const crossingsArePlannedAndWalkable: Invariant = (facts) => {
  const complaints: string[] = [];
  const train = facts.world.train;
  const route = train.route;
  const crossings = train.crossings;

  for (const crossing of crossings) {
    for (const station of train.stations) {
      const along = Math.abs(
        route.wrap(crossing.railDistance - station.distance + route.length / 2) - route.length / 2,
      );
      const needed = STATION_GAP + crossing.halfGap;
      if (along < needed) {
        complaints.push(
          `the crossing at (${fmt([crossing.x, crossing.z])}) opens its fence gap ` +
            `${along.toFixed(1)} m along the loop from a station platform — its ` +
            `${crossing.halfGap.toFixed(1)} m half-gap overlaps the station's sealed ` +
            `±${STATION_GAP} m window, so the far side of this crossing is a fenced wall`,
        );
      }
    }
  }

  if (crossings.length > 0 && train.bridges.length === 0) {
    complaints.push(
      `the park has ${crossings.length} railway crossing(s) and not one real bridge — ` +
        'every per-bridge check above is passing vacuously',
    );
  }

  return complaints;
};

/**
 * **The walk in from the gate meets the railway only where the crossing
 * planner planned it to — and on a bridge wherever the planner proved one
 * fits.** Issue #339, and the thing that was actually asked for.
 *
 * Jim, on the live park: *"I opened and no bridges."* The park had two,
 * rendering correctly, walkable, 25.7 m and 80.5 m away down side spurs. The
 * one crossing he *did* meet — 19.8 m inside the gate, on the only route
 * anyone walks — was flat, and it was flat because the gate corridor was
 * authored rather than routed and so met the loop wherever the loop happened
 * to be. On the canonical seed that was `railDistance` 148.8, 46 deg off
 * square, **a point `train/crossingPlanSolve.ts` had already marched and
 * rejected for both tiers**: not a bridge site, not even a level site.
 *
 * That is the defect, stated precisely. `crossingPlanSolve.ts`'s promise, in
 * its own words, is that *"`paths.ts` routes every rail-crossing leg through
 * one of these `CROSSING_SITES`, square to the track, so the drawn network
 * only ever meets the railway where a bridge belongs."* Every leg in the park
 * kept that promise except the one every player walks, and nothing could see
 * it: `crossingsArePlannedAndWalkable` asks nothing about *which* crossing a
 * route uses (and, until #349, the clause it did have counted bridges against
 * fallbacks across the whole park, which two bridges against one fallback
 * passed comfortably) — which is exactly the park that produced the bug
 * report. What
 * reaches a player is not the ratio. It is which crossing is on *her* route,
 * and there is only one route every player takes.
 *
 * So this measures that route on the built park — the arch, the esplanade,
 * and the drawn `gate-approach` ribbon, densified to half a metre and marched
 * against the solved loop — and holds it to the same promise as everything
 * else:
 *
 * 1. **Every place she crosses is a planned site.** Within
 *    `crossings.ts`'s own `SITE_SNAP_TOLERANCE`, carried on the facts rather
 *    than restated here. An unplanned crossing at the front door is issue
 *    #339 exactly, and the complaint names the planner's own site lists so
 *    the next reader can see what it went past.
 * 2. **Where that site is a bridge site, a bridge really stands there.** The
 *    planner proving a bridge fits and the park not building one is the
 *    regression that has happened before (`crossings.ts` records the
 *    canonical seed losing "sites 172/228 both"), and at the entrance it is
 *    indistinguishable, to a child, from the park having no bridges at all.
 *
 * **The level tier this note used to describe is gone** (2 Sep 2026: every
 * crossing is a bridge, the ability to plan a level crossing no longer
 * exists). Seed 11's entrance used to land on that tier's railDistance 30;
 * with the tier empty its network re-routes through a proven bridge site
 * and both park gates pass — measured before the deletion
 * (feat/park-warp-solver, measurements/). Clause 1 still holds every seed
 * to the plan, which is
 * the part that was broken.
 *
 * Of the five swept seeds, the canonical one, 5 and 11 cross on the way in
 * and exercise this; 2 and 18 walk in without meeting the track at all.
 */
const GATE_WALK_STRIDE = 0.5;

const theWalkInFromTheGateCrossesWhereItWasPlannedTo: Invariant = (facts) => {
  const complaints: string[] = [];
  const train = facts.world.train;
  const route = train.route;

  const approach = facts.pathEdges.find((edge) => edge.name === 'gate-approach');
  if (!approach) {
    complaints.push(
      'the park drew no `gate-approach` ribbon, so there is no walk in from the gate to ' +
        'measure — every clause below is passing over an empty list',
    );
    return complaints;
  }

  // The arch first, then the drawn ribbon: the few metres between the two are
  // the esplanade, which nothing draws, and they are part of the walk.
  const corners: (readonly [number, number])[] = [
    [ENTRANCE_GATE_X, ENTRANCE_GATE_Z],
    ...approach.points,
  ];
  const walk: (readonly [number, number])[] = [corners[0] as readonly [number, number]];
  for (let i = 1; i < corners.length; i += 1) {
    const a = corners[i - 1] as readonly [number, number];
    const b = corners[i] as readonly [number, number];
    const span = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.max(1, Math.ceil(span / GATE_WALK_STRIDE));
    for (let step = 1; step <= steps; step += 1) {
      walk.push([a[0] + ((b[0] - a[0]) * step) / steps, a[1] + ((b[1] - a[1]) * step) / steps]);
    }
  }

  const at = new Vector3();
  const tangent = new Vector3();
  const railSide = (x: number, z: number): number => {
    const distance = route.distanceNear(x, z);
    route.pointAt(distance, at);
    route.tangentAt(distance, tangent);
    return Math.sign(tangent.z * (x - at.x) - tangent.x * (z - at.z)) || 1;
  };
  const alongLoop = (a: number, b: number): number =>
    Math.abs(route.wrap(a - b + route.length / 2) - route.length / 2);
  const nearestOf = (distance: number, sites: readonly number[]): number | null => {
    let best: number | null = null;
    for (const site of sites) {
      if (best === null || alongLoop(distance, site) < alongLoop(distance, best)) best = site;
    }
    return best;
  };
  const list = (sites: readonly number[]): string =>
    sites.length === 0 ? 'none' : sites.map((site) => site.toFixed(1)).join(', ');

  let previous = walk[0] as readonly [number, number];
  let previousSide = railSide(previous[0], previous[1]);
  let walked = 0;
  for (let i = 1; i < walk.length; i += 1) {
    const here = walk[i] as readonly [number, number];
    walked += Math.hypot(here[0] - previous[0], here[1] - previous[1]);
    const side = railSide(here[0], here[1]);
    previous = here;
    if (side === previousSide) continue;
    previousSide = side;

    const midX = (here[0] + (walk[i - 1] as readonly [number, number])[0]) / 2;
    const midZ = (here[1] + (walk[i - 1] as readonly [number, number])[1]) / 2;
    const railDistance = route.distanceNear(midX, midZ);
    const where =
      `at (${fmt([midX, midZ])}), railDistance ${railDistance.toFixed(1)}, ` +
      `${walked.toFixed(1)} m in from the arch`;

    const bridgeSite = nearestOf(railDistance, facts.plannedBridgeSiteDistances);
    const onBridgeSite =
      bridgeSite !== null && alongLoop(railDistance, bridgeSite) <= facts.crossingSiteSnapTolerance;

    if (!onBridgeSite) {
      complaints.push(
        `the walk in from the gate crosses the railway ${where}, and the crossing planner ` +
          `proved no bridge there — its bridge sites are at ${list(facts.plannedBridgeSiteDistances)}, ` +
          'and every crossing must be a bridge (there is no level tier, 2 Sep 2026), so this leg ' +
          'meets the track somewhere `crossingPlanSolve.ts` never proved',
      );
      continue;
    }

    const bridged = train.bridges.some((bridge) => bridge.deckCovers(midX, midZ));
    if (bridged) continue;
    const onTheHump = train.bridges.some((bridge) => bridge.covers(midX, midZ));
    complaints.push(
      `the walk in from the gate crosses the railway ${where}, on site ` +
        `${(bridgeSite as number).toFixed(1)} which the crossing planner proved a bridge fits ` +
        `on, and ` +
        (onTheHump
          ? "a bridge's hump reaches it but its deck does not"
          : 'no bridge deck stands over it') +
        ` (the park has ${train.bridges.length} bridge(s) for ${train.crossings.length} ` +
        'crossing(s)) — this is the one route every player walks, so a flat crossing here is ' +
        'the park having no bridges as far as she is concerned',
    );
  }

  return complaints;
};

/**
 * **Is the cat bus actually in the park?**
 *
 * This is the invariant the repo did not have, and its absence is the whole
 * story of issue #245. The arrival merged on 26 July 2026 as PR #27 — six new
 * files under `world/entrance/`, no `Game.ts`, no `main.ts`, no call site
 * anywhere. `Entrance` was never constructed, `createCatBus` had no importers,
 * and the identifier `cat-bus` did not appear in the shipped bundle at all.
 * Two hundred tests and thirty-odd `check:*` scripts stayed green for twelve
 * days, and all five of those files could have been deleted without a single
 * one of them noticing. Jim found it the only way it could be found: *"I've
 * never seen the cat bus, I don't think it works."*
 *
 * So this asks the one question none of them asked — **is the thing there?** —
 * of the built scene graph, not of the code that was supposed to build it. It
 * goes red if `World` stops constructing `Entrance`, if `Entrance` stops
 * constructing the arrival, if the arrival stops adding the bus to a group that
 * reaches the scene, or if the bus is built with no geometry on it.
 *
 * Thresholds are deliberately loose and physical: this is not a test of where
 * the choreography puts the bus frame by frame (`scripts/check-cat-bus.mts`
 * drives that), it is a test that a bus exists, has a body, has its driver and
 * its passengers, and is standing at the gate rather than at the origin.
 */
/**
 * **A crossing standing on ground the planner proved bridgeable really
 * carries a bridge — and at least one crossing does.** Issue #339.
 *
 * `crossingsArePlannedAndWalkable` above catches a park that built no bridge
 * at all. It does not ever consult the plan — so it cannot see the failure
 * that actually reaches a player: **a crossing quietly sliding off a site
 * `crossingPlanSolve.ts` had already proved a bridge fits on.** That module
 * exists precisely to make that impossible ahead of time; this asks whether
 * the promise was kept afterwards, on the built park.
 *
 * It is the check issue #339 went looking for: a whole class of "the browser
 * built no bridges" failures — the crossing-plan letterbox
 * (`train/crossingPrewarm.ts`) handing back an empty plan, the sliced solve in
 * `boot/parkGeneration.ts` finishing early, `paths.ts` losing its crossing-site
 * lattice edges — all land as *the park's crossings standing on none of the
 * planned sites*, which clause 1 below reports by name rather than by silently
 * making every per-bridge loop in this file iterate over nothing.
 *
 * **How much it covers varies by seed, and it says so on every run** — see the
 * `[proven-site cover]` line it prints. Since #374 tied `MAX_RAMP_GRADIENT` to
 * what a sprinting child can actually climb, fewer sites are provable: across
 * the five seeds the crossings this invariant examines fell from 8 to 4, and on
 * **seed 2 `plannedBridgeSiteDistances` is empty**, so the whole check
 * early-returns and asserts nothing at all. That is not a defect — a park with
 * no proven bridge sites has no promise to keep — but a check that quietly
 * stops checking must announce it, or the next reader takes green for cover.
 *
 * Two clauses:
 *
 * 1. **The plan reached the park at all.** If the planner made any sites, at
 *    least one built crossing stands on one of them. **Every planned site
 *    counts, bridge and level alike**: this clause asks whether the plan
 *    arrived, and `paths.ts` routes legs where the park needs to cross and
 *    takes whichever site is nearest — so a bridge site on a stretch no leg
 *    wants goes unused, and the plan has still arrived perfectly. Demanding a
 *    crossing on a *bridge* site conflated the two, and called seed 18's
 *    perfectly on-plan park (crossings on planned level sites 104.0 and 238.0)
 *    a plan that never arrived.
 * 2. **A crossing on a proven site is bridged.** `bridgeFootprint.ts`'s late,
 *    real, backtracking search is allowed to fall back to a level crossing
 *    where a genuine obstacle arrived after planning — but not on ground the
 *    planner measured as clear against the boundary, the plots, the stations
 *    and the rail's own corridor. That regression has happened before and was
 *    found by eye rather than by a check: `crossings.ts`'s own comment records
 *    the canonical seed losing "sites 172/228 both" to a re-derived
 *    perpendicular jittering a metre or two off the site.
 *
 * A crossing that never stood on a planned bridge site is **not** this
 * invariant's business, and is deliberately not complained about: the walk
 * in from the gate is a fixed corridor rather than a routed leg, so it meets
 * the loop wherever the loop happens to be, and on the canonical seed that
 * is `railDistance` 148.8 — 46° off square, unbridgeable, and correctly a
 * level crossing. Whether the park's front door *should* be exempt from the
 * plan is a design question (issue #339's own finding), not something this
 * file can assert its way out of.
 *
 * Matching is by rail distance, not by position: `crossings.ts` copies a
 * snapped site's `railDistance` across verbatim, so a crossing that really is
 * a planned site carries that site's exact number. The tolerance below is
 * therefore floating-point slack, not a search radius.
 */
const SITE_IDENTITY_TOLERANCE = 0.01;

const everyProvenBridgeSiteKeepsItsBridge: Invariant = (facts) => {
  const complaints: string[] = [];
  const train = facts.world.train;
  const planned = facts.plannedBridgeSiteDistances;

  // **Say how far this check reaches, every run.** Its cover is a function of
  // how many sites the planner could prove, which #374 changed — so a silent
  // pass can mean "every promise kept" or "there were no promises". Printing
  // the reach is what stops the second being read as the first, the way
  // `check:castle` announces its missing-prop assertions on every run.
  const announce = (examined: number): void => {
    const detail =
      planned.length === 0
        ? 'the planner proved NO bridge sites on this seed, so this invariant asserts nothing'
        : `${examined} of ${train.crossings.length} built crossing(s) stand on one of ` +
          `${planned.length} proven bridge site(s)` +
          (examined === 0 ? ' — so clause 2 asserts nothing' : '');
    // `process.stderr` rather than `console.log`: vitest's default reporter
    // hides console output from *passing* tests, and a coverage note nobody
    // sees unless they already suspected something is worth nothing.
    process.stderr.write(`[proven-site cover] ${detail}\n`);
  };

  if (planned.length === 0) {
    announce(0);
    return complaints;
  }

  const onSite = (crossing: { railDistance: number }, sites: readonly number[]): boolean =>
    sites.some((d) => Math.abs(d - crossing.railDistance) <= SITE_IDENTITY_TOLERANCE);

  // **Clause 1 asks whether the plan arrived, so it must count every site the
  // plan made — level as well as bridge.**
  //
  // It used to demand a built crossing on a *bridge* site specifically, which
  // conflates two different things: "the plan reached the park" (what this
  // clause is for, and what the prewarm-letterbox class of failure breaks) and
  // "some leg chose to cross at a bridge site" (which nothing promises).
  // `paths.ts` routes legs where the park needs to cross and takes whichever
  // site is nearest; if no leg happens to want the stretch a bridge site sits
  // on, that site goes unused, and the plan has still arrived perfectly.
  //
  // Found on seed 18 once {@link MAX_RAMP_GRADIENT} started refusing ramps too
  // steep to sprint up (#374): the seed's proven bridge sites fell from three
  // to one, at railDistance 176.0, and its two built crossings sit on the
  // planned *level* sites 104.0 and 238.0 — exactly on plan, and this clause
  // called it "the crossing plan did not reach the park". Widening it to every
  // planned site keeps the failure it exists for — an empty or lost plan puts
  // no crossing on any site at all — while no longer asserting a promise the
  // router never made.
  const allPlanned = planned;
  if (!train.crossings.some((crossing) => onSite(crossing, allPlanned))) {
    complaints.push(
      `the crossing planner proved ${planned.length} bridge site(s) on this loop ` +
        `(at railDistance ${allPlanned.map((d) => d.toFixed(1)).join(', ')}) and not one of the ` +
        `park's ${train.crossings.length} built crossing(s) stands on any of them ` +
        `(they sit at ${train.crossings.map((c) => c.railDistance.toFixed(1)).join(', ') || 'nowhere — there are none'}) — ` +
        'the crossing plan did not reach the park, so every per-bridge check here is ' +
        'iterating over nothing',
    );
    return complaints;
  }

  const onPlannedSite = train.crossings.filter((crossing) => onSite(crossing, planned));
  announce(onPlannedSite.length);

  // **Every crossing, not just the ones on a planned site** — a crossing
  // off every proven site is itself the defect now (there is no level tier
  // for it to be standing on, 2 Sep 2026), and a crossing without a deck
  // is a fence gap onto live rails.
  for (const crossing of train.crossings) {
    const onProven = onSite(crossing, planned);
    const deckOverIt = train.bridges.some((bridge) => bridge.deckCovers(crossing.x, crossing.z));
    if (!onProven || !deckOverIt) {
      complaints.push(
        `the crossing at (${fmt([crossing.x, crossing.z])}), railDistance ` +
          `${crossing.railDistance.toFixed(1)}, ${
            !onProven
              ? 'stands on no site the crossing planner ever proved a bridge fits on'
              : 'stands on a proven site and no built bridge deck covers it'
          } — every crossing must be a bridge; ` +
          `the park has ${train.bridges.length} bridge(s) for ${train.crossings.length} crossing(s)`,
      );
    }
  }

  return complaints;
};

/**
 * **No bridge stands where the crossing planner proved none fits.** The
 * converse of {@link everyProvenBridgeSiteKeepsItsBridge}, and the direction
 * that was missing.
 *
 * `crossingPlanSolve.ts` marches the loop and keeps only ground a deck and
 * both ramps demonstrably fit on (`CROSSING_SITES`); everything else it
 * looked at and rejected. `bridgeFootprint.ts`'s late `planReal` sweep then
 * used to search *every* crossing for a deck regardless of which tier it came
 * from — and where it found one on the rejected tier, it built ramps whose
 * ground nothing had reserved. `paths.ts` keeps other legs off a *proven*
 * site's ramps (it knows their reach from the site); it cannot keep them off
 * ramps at a site that was never proven, because there is no reach to read.
 *
 * What that cost, measured on the canonical seed before the fix: bridges at
 * railDistance 202 and 306, both level sites, their 2 m parapet panels
 * standing across `spur-dodgems`, `spur-stall.dodgems` and
 * `spur-stall.waterFight`, and twenty waypoints stranded on ground a child
 * can otherwise reach — `check:park`'s `poi.stranded: 20`. The paths were
 * routed correctly through those crossings; the bridge built on top of them
 * is what severed them.
 *
 * **Proved red by mutation** when it was written: `LGP_ALLOW_UNPROVEN_BRIDGES=1`
 * restored the old search and this went red on the canonical seed with two
 * bridges named (geometry of that proof: canonical loop 361.8 m, proven
 * sites at railDistance 0, 234, 336, level sites at 70, 116, 166, 202,
 * 306). That reversal lever was deleted with the level tier (2 Sep 2026) —
 * `crossings.ts` now fails the build before an unproven crossing can even
 * reach the bridge search — so this invariant stands as the measured
 * backstop on the built park should that construction ever regress.
 *
 * Measured off the built park (`facts.world.train`), never off the planner:
 * a bridge's deck is asked which built crossing it covers, and that
 * crossing's `railDistance` is compared with the site distances the facts
 * already carry.
 */
const noBridgeStandsWhereNoneWasProven: Invariant = (facts) => {
  const complaints: string[] = [];
  const train = facts.world.train;
  const proven = facts.plannedBridgeSiteDistances;

  // Same announcement discipline as its converse: a seed with no bridges is
  // a silent pass here, and that must not read as "every bridge checked".
  process.stderr.write(
    `[unproven-bridge cover] ${train.bridges.length} built bridge(s) against ` +
      `${proven.length} proven site(s) on this seed` +
      (train.bridges.length === 0 ? ' — this invariant asserts nothing' : '') +
      '\n',
  );

  for (const crossing of train.crossings) {
    const bridged = train.bridges.some((bridge) => bridge.deckCovers(crossing.x, crossing.z));
    if (!bridged) continue;
    const onProvenSite = proven.some(
      (d) => Math.abs(d - crossing.railDistance) <= SITE_IDENTITY_TOLERANCE,
    );
    if (onProvenSite) continue;
    complaints.push(
      `a bridge deck stands over the crossing at (${fmt([crossing.x, crossing.z])}), ` +
        `railDistance ${crossing.railDistance.toFixed(1)}, which is not one of the ` +
        `${proven.length} site(s) the crossing planner proved a bridge fits on ` +
        `(${proven.map((d) => d.toFixed(1)).join(', ') || 'none at all'}) — so its ramps ` +
        'stand on ground nobody measured and nothing reserved, and the paths routed ' +
        'through this crossing are free to be severed by its own parapets',
    );
  }

  return complaints;
};

/**
 * **Is there actually a hole in the wall at the gate?**
 *
 * Issue #195. The gate-gap predicate sat in `entrance/layout.ts` from the day the
 * entrance was written with **zero callers anywhere**, so the gate was a gate in
 * name only: an arch stood over unbroken masonry, with an unbroken collision
 * polygon behind it. `buildBoundaryWall`'s own comment said "the wall is solid",
 * and it was. Jim found it the way it was always going to be found — by
 * watching a bus drive through it.
 *
 * This measures the **built** wall: every block instance the boundary actually
 * placed, against the opening the gate claims to have. A predicate saying "the
 * walkers pass through the gate's angle" is not this, and does not catch it —
 * that stays true whether or not there is any stone in the way, which is
 * precisely how the first version of this guard passed with the gap closed
 * again.
 */
const theGateIsAHoleInTheWall: Invariant = (facts) => {
  const blocks: { x: number; z: number }[] = [];
  const corners: { x: number; z: number; name: string }[] = [];
  const local = new Matrix4();
  const composed = new Matrix4();
  const centre = new Vector3();
  const corner = new Vector3();
  let stoneEdges = 0;
  const along = new Vector3();
  facts.world.garden.group.traverse((object) => {
    // **The stone itself is one mesh** (`Garden.ts`' `buildWallStone`), not
    // instances: measured as drawn, along every edge of every triangle it is
    // drawn with, every 0.25 m — so a face reaching into the gateway is found
    // whether or not one of its corners does.
    if (object instanceof Mesh && !(object instanceof InstancedMesh) && object.geometry.userData[facts.stoneSolidPieces]) {
      object.updateWorldMatrix(true, false);
      const position = object.geometry.getAttribute('position');
      const index = object.geometry.getIndex();
      const count = index ? index.count : position.count;
      const vertexAt = (k: number, target: Vector3): Vector3 =>
        target.fromBufferAttribute(position, index ? index.getX(k) : k).applyMatrix4(object.matrixWorld);
      for (let t = 0; t + 2 < count; t += 3) {
        for (let e = 0; e < 3; e += 1) {
          vertexAt(t + e, centre);
          vertexAt(t + ((e + 1) % 3), corner);
          const steps = Math.max(1, Math.ceil(centre.distanceTo(corner) / 0.25));
          for (let k = 0; k <= steps; k += 1) {
            along.lerpVectors(centre, corner, k / steps);
            blocks.push({ x: along.x, z: along.z });
            corners.push({ x: along.x, z: along.z, name: object.name });
          }
          stoneEdges += 1;
        }
      }
      return;
    }
    if (!(object instanceof InstancedMesh)) return;
    if (!/^boundary-(blocks|pillars)?/.test(object.name) && object.name !== 'boundary-blocks') return;
    object.geometry.computeBoundingBox();
    const box = object.geometry.boundingBox!;
    for (let i = 0; i < object.count; i += 1) {
      object.getMatrixAt(i, local);
      composed.multiplyMatrices(object.matrixWorld, local);
      centre.setFromMatrixPosition(composed);
      blocks.push({ x: centre.x, z: centre.z });
      // The block's real footprint: its geometry's plan corners and the
      // middles of its sides, through its own instance matrix.
      for (const fx of [0, 0.5, 1]) {
        for (const fz of [0, 0.5, 1]) {
          corner.set(
            box.min.x + (box.max.x - box.min.x) * fx,
            // flat-ok: the block geometry's own object-local box, carried through its instance matrix below
            box.min.y,
            box.min.z + (box.max.z - box.min.z) * fz,
          );
          corner.applyMatrix4(composed);
          corners.push({ x: corner.x, z: corner.z, name: object.name });
        }
      }
    }
  });

  if (blocks.length === 0) return ['found no boundary wall blocks at all to measure'];
  if (stoneEdges === 0) return ['found no boundary wall stone mesh to measure — only its pillars, which say nothing about the stone between them'];

  const fouls: string[] = [];
  // **Tested at the block's own footprint, read off the built instance — never
  // off the rule being checked.**
  //
  // This filtered on the centre once, blind to a block reaching into the
  // opening by up to its own half-length. The first fix read the wall's own
  // gate margin constant, which is worse than useless: zeroing that constant
  // moved the wall *and this clause together* and the suite stayed at 520/520
  // with stone back in the doorway. The second derived a worst-case reach from
  // the block's length, which assumed every block lies along the edge — true
  // until the wall had to turn and close onto the piers. So it now reads each
  // block's corners through its own instance matrix and geometry, and holds
  // whatever policy lays the wall.
  //
  // **The doorway is the arch's clear span**, between the pier faces
  // (`isInGateArchSpan`), run the depth of the wall's opening either side of the
  // gate line. It used to be a strip out to the piers' *centres*, which was the
  // right answer only while the wall stopped short of the piers; closing it
  // onto them puts stone beside and behind each pier, which is the wall doing
  // its job, not stone in the doorway.
  //
  // Read off `facts`, never imported: a static import of `Garden.ts` into this
  // file loads `parkManifest.ts` before the seed is set and pins every seed to
  // the default park. Measured — it did, and the tell was the *pass* count:
  // 4 files red, **332 skipped**, 188 passed. `parkFacts.ts` reaches Garden
  // through an `await import` after the park exists, which is the whole reason
  // that pattern is there.
  const inGap = corners.filter((c) => isInGateArchSpan(c.x, c.z, 0, ENTRANCE_GATE_OPENING_REACH));
  if (inGap.length > 0) {
    const worst = inGap[0];
    fouls.push(
      `${inGap.length} boundary wall block corners stand inside the gate's clear span, e.g. ` +
        `${worst?.name} at ${fmt([worst?.x ?? 0, worst?.z ?? 0])} — the gate is solid stone (#195)`,
    );
  }

  // And the hole is wide enough to walk through: the nearest stone either side
  // of the gate centre must leave more than a child's width between them.
  let nearest = Infinity;
  for (const b of blocks) {
    nearest = Math.min(nearest, Math.hypot(b.x - 0, b.z - ENTRANCE_GATE_Z));
  }
  if (nearest < PLAYER_RADIUS * 2) {
    fouls.push(
      `the closest wall block sits ${nearest.toFixed(2)} m from the middle of the gate — ` +
        `a child of ${PLAYER_RADIUS} m cannot get through`,
    );
  }
  return fouls;
};

/** A drawn instance's box in world space: centre, unit axes, half-extents along them. */
interface DrawnBox {
  readonly centre: Vector3;
  readonly axes: readonly Vector3[];
  readonly half: readonly number[];
  readonly reach: number;
}

/** Every instance of every instanced mesh under `root`, as the box its geometry is drawn in. */
function drawnInstanceBoxes(root: Object3D, keep: (mesh: InstancedMesh) => boolean = () => true): DrawnBox[] {
  const boxes: DrawnBox[] = [];
  root.updateMatrixWorld(true);
  const local = new Matrix4();
  const composed = new Matrix4();
  root.traverse((object) => {
    if (!(object instanceof InstancedMesh) || !keep(object)) return;
    object.geometry.computeBoundingBox();
    const box = object.geometry.boundingBox!;
    const size = box.getSize(new Vector3());
    for (let i = 0; i < object.count; i += 1) {
      object.getMatrixAt(i, local);
      composed.multiplyMatrices(object.matrixWorld, local);
      const e = composed.elements;
      const columns = [new Vector3(e[0], e[1], e[2]), new Vector3(e[4], e[5], e[6]), new Vector3(e[8], e[9], e[10])];
      const half = [(size.x / 2) * columns[0]!.length(), (size.y / 2) * columns[1]!.length(), (size.z / 2) * columns[2]!.length()];
      boxes.push({
        centre: box.getCenter(new Vector3()).applyMatrix4(composed),
        axes: columns.map((column) => column.normalize()),
        half,
        reach: Math.hypot(half[0]!, half[1]!, half[2]!),
      });
    }
  });
  return boxes;
}

/**
 * **The boundary wall's stone as drawn boxes**: one per convex piece its
 * geometry carries under `key` (`Garden.ts`' `STONE_SOLID_PIECES` — each a
 * stretch between two sections, its eight corners: the foot and top of one
 * face, then of the other, at one section and then the next). Boxed in the
 * stretch's own frame — along it, up it, across it — so the box is the stretch
 * itself, give or take the sliver its mitred ends lean by.
 */
function drawnStoneBoxes(root: Object3D, key: string): DrawnBox[] {
  const boxes: DrawnBox[] = [];
  root.updateMatrixWorld(true);
  root.traverse((object) => {
    if (!(object instanceof Mesh) || object instanceof InstancedMesh) return;
    const pieces = object.geometry.userData[key] as readonly (readonly number[])[] | undefined;
    if (!pieces) return;
    const position = object.geometry.getAttribute('position');
    for (const piece of pieces) {
      const corners = piece.map((i) => new Vector3().fromBufferAttribute(position, i).applyMatrix4(object.matrixWorld));
      const mean = (which: readonly number[]): Vector3 =>
        which.reduce((sum, i) => sum.add(corners[i]!), new Vector3()).multiplyScalar(1 / which.length);
      const centre = mean([0, 1, 2, 3, 4, 5, 6, 7]);
      const along = mean([4, 5, 6, 7]).sub(mean([0, 1, 2, 3])).normalize();
      const up = mean([1, 3, 5, 7]).sub(mean([0, 2, 4, 6]));
      up.addScaledVector(along, -up.dot(along)).normalize();
      const across = new Vector3().crossVectors(along, up);
      const axes = [along, up, across];
      const half = axes.map((axis) => Math.max(...corners.map((c) => Math.abs(c.clone().sub(centre).dot(axis)))));
      boxes.push({ centre, axes, half, reach: Math.hypot(half[0]!, half[1]!, half[2]!) });
    }
  });
  return boxes;
}

/**
 * How far apart two drawn boxes are on the axis that separates them best (the
 * fifteen of the separating-axis test): positive is a gap at least that wide,
 * zero or less is the two boxes meeting.
 */
function drawnBoxGap(a: DrawnBox, b: DrawnBox): number {
  const between = b.centre.clone().sub(a.centre);
  const axes: Vector3[] = [...a.axes, ...b.axes];
  for (const u of a.axes) {
    for (const v of b.axes) {
      const cross = u.clone().cross(v);
      if (cross.lengthSq() > 1e-10) axes.push(cross.normalize());
    }
  }
  let best = -Infinity;
  for (const axis of axes) {
    const ra = a.half.reduce((sum, h, i) => sum + h * Math.abs(a.axes[i]!.dot(axis)), 0);
    const rb = b.half.reduce((sum, h, i) => sum + h * Math.abs(b.axes[i]!.dot(axis)), 0);
    best = Math.max(best, Math.abs(between.dot(axis)) - ra - rb);
  }
  return best;
}

/**
 * **The railway fence stands clear of the boundary wall's stone.**
 *
 * The line may run 1.8 m from the park's edge and its outer fence stands
 * 2.0 m out from the line, so wherever the railway hugs the rim the outer
 * fence ran into the wall: seed 14 drew 14 posts and rails inside blocks and
 * pillars. Hidden, mostly — but a rail face within a centimetre of a course
 * fights it for the same pixels, which is `check:coplanar`'s
 * boundary-blocks | rail-fence, and four of the sixteen first complaints that
 * forced a park to restart. `fence.ts`'s `clearOfTheMasonry` leaves out what
 * would meet the stone.
 *
 * Measured on what was drawn, never on that rule: every fence post and rail
 * instance as the box its geometry is drawn in, against every block, pillar
 * and cap of the wall the same way, and none may come within
 * {@link COPLANAR_SEAM_BAND} — the band `check:coplanar` reads as one surface.
 * Red run (10 Dec 2026, seed 14 restart 4, its checked-in park): with
 * `clearOfTheMasonry` returning every post and rail as laid, 45 fence-and-stone
 * pairs, the worst 0.516 m into the stone, first at (-95.37, 47.03); green with
 * it in place.
 */
const theRailwayFenceStandsClearOfTheWall: Invariant = (facts) => {
  const wall = facts.world.garden.group.getObjectByName('boundary-wall');
  const fence = facts.world.train.group.getObjectByName('rail-fence');
  if (!wall || !fence) return [`found ${wall ? '' : 'no boundary wall'}${!wall && !fence ? ' and ' : ''}${fence ? '' : 'no railway fence'} to measure`];
  const stoneRun = drawnStoneBoxes(wall, facts.stoneSolidPieces);
  const stone = [...drawnInstanceBoxes(wall), ...stoneRun];
  const pieces = drawnInstanceBoxes(fence);
  if (stoneRun.length === 0) return ['found no boundary wall stone mesh to measure — only its pillars and their balls'];
  if (stone.length === 0 || pieces.length === 0) {
    return [`measured ${stone.length} stone(s) of the wall and ${pieces.length} fence piece(s): nothing to compare`];
  }
  const complaints: string[] = [];
  let worst = Infinity;
  let meeting = 0;
  for (const piece of pieces) {
    for (const block of stone) {
      if (piece.centre.distanceTo(block.centre) > piece.reach + block.reach + COPLANAR_SEAM_BAND) continue;
      const gap = drawnBoxGap(piece, block);
      if (gap >= COPLANAR_SEAM_BAND) continue;
      meeting += 1;
      worst = Math.min(worst, gap);
      if (complaints.length < 6) {
        complaints.push(
          `a railway fence piece at (${piece.centre.x.toFixed(2)}, ${piece.centre.z.toFixed(2)}) comes ` +
            `${gap < 0 ? `${(-gap).toFixed(3)} m into` : `${gap.toFixed(4)} m from`} the boundary wall's stone ` +
            `at (${block.centre.x.toFixed(2)}, ${block.centre.z.toFixed(2)}), inside the ${COPLANAR_SEAM_BAND} m seam band`,
        );
      }
    }
  }
  if (meeting > complaints.length) complaints.push(`... ${meeting} fence-and-stone pairs in all (worst ${worst.toFixed(3)} m)`);
  return complaints;
};

/**
 * **The wall closes onto the arch: the only way through beside the gate is the
 * gate.**
 *
 * The boundary is a spline pinned *through* the gate at (0, 60) but not square
 * to it — seed 0 crosses at about 35 degrees — while the wall's opening was cut
 * as a strip squared to the gate. So the wall stopped at (5.85, 64.13) east and
 * (-5.78, 56.36) west, metres short of the piers at (+-4.3, 60), and between
 * each pier and its wall end stood a gap measured clear of colliders at
 * 3.16 m / 2.68 m on seed 0 (1.53/1.20 on 2, 1.29/0.45 on 15): a hole in the
 * park wall beside the arch, wider than the 1.24 m a child needs.
 * {@link theGateIsAHoleInTheWall} could not see it — it asks whether the
 * opening is *open*, never whether the wall is *shut* either side of it.
 *
 * So this marches a child-sized body over the ground round the gate, in the
 * gate's own frame, against the **built** physics world with the arch's
 * span plugged, and asks whether the outside can still reach the inside. The
 * walls are the masonry (the boundary wall's own solids and the piers, by what
 * they are called); the soft play boundary is left out on purpose, because it
 * holds a child in everywhere, gate included, and would answer "shut"
 * whatever the masonry did.
 *
 * "Inside" is the park side of the gate line *and* clear of the park's edge by
 * more than the wall is thick — the slant puts ground in front of the arch
 * inside the spline, and that ground is the forecourt, not the park.
 *
 * The control is the same flood with the plug pulled: it must get in, through
 * the arch, or the instrument is measuring nothing.
 */
const theWallClosesOntoTheGate: Invariant = (facts) => {
  const bounds = facts.boundary;
  const toGate = Math.hypot(ENTRANCE_GATE_X, ENTRANCE_GATE_Z) || 1;
  const inX = -ENTRANCE_GATE_X / toGate;
  const inZ = -ENTRANCE_GATE_Z / toGate;
  const acrossX = -inZ;
  const acrossZ = inX;
  const HALF_ACROSS = 16;
  const HALF_ALONG = 14;
  const STEP = 0.05;
  // **One lattice step thinner than a child.** A lattice of cell centres can
  // only pass a gap whose band of legal centres is wider than a diagonal step;
  // probed at `PLAYER_RADIUS` exactly, a 1.29 m gap (seed 15, east) leaves a
  // 0.05 m band and the flood steps straight over it. Thinned by a step, any
  // gap of 1.21 m or more is found, which covers every gap a 1.24 m child can
  // use. The error is on the strict side, by design.
  const BODY = PLAYER_RADIUS - STEP;
  const world = (across: number, along: number): [number, number] => [
    ENTRANCE_GATE_X + across * acrossX + along * inX,
    ENTRANCE_GATE_Z + across * acrossZ + along * inZ,
  ];
  const segmentDistance = (
    px: number,
    pz: number,
    x1: number,
    z1: number,
    x2: number,
    z2: number,
  ): number => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const lengthSq = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / lengthSq));
    return Math.hypot(x1 + t * dx - px, z1 + t * dz - pz);
  };

  const [footA, footB] = parkGateFeet();
  const physics = facts.world.physics;
  physics.flush();
  // **The wall is the masonry**, asked of the physics world by what it is: what
  // a body her size standing on the ground there would meet, of the boundary
  // wall's own solids (the blocks, the pillars and their caps — everything the
  // park's wall builder files under its owner) and the gate's piers. Not a
  // test of whether she could hop it: the wall is knee-high (0.65 m) and every
  // solid is jumpable now, so what holds her in is the soft play boundary — and
  // what this asks is whether the *masonry* is shut, not whether she can climb
  // it. That soft boundary is the one thing of the wall's owner left out: it
  // holds a child in everywhere, gate included, and would answer "shut"
  // whatever the masonry did.
  const isMasonry = (c: Collider): boolean => {
    const info = physics.infoOf(c);
    return info !== undefined && info.what !== facts.parkEdgeSolid && !c.isSensor() && (info.owner === 'boundary wall' || info.what === 'park gate pier');
  };
  const nA = Math.round((2 * HALF_ACROSS) / STEP) + 1;
  const nL = Math.round((2 * HALF_ALONG) / STEP) + 1;
  /** One for a cell a body her size meets masonry in, over the whole lattice, read once; the plug is applied after, geometrically. */
  const mask = new Uint8Array(nA * nL);
  let walls = 0;
  let noGround = 0;
  for (let i = 0; i < nA; i += 1) {
    for (let j = 0; j < nL; j += 1) {
      const [x, z] = world(-HALF_ACROSS + i * STEP, -HALF_ALONG + j * STEP);
      const blockers = physics.groundBlockers(x, z, BODY, KID_HEIGHT);
      if (blockers === null) {
        noGround += 1;
        continue;
      }
      if (blockers.some(isMasonry)) {
        mask[i * nL + j] = 1;
        walls += 1;
      }
    }
  }
  if (walls === 0 || noGround > nA * nL * 0.5) {
    return [`found ${walls} masonry cells and ${noGround} cells with no ground under them in the ${nA * nL}-cell lattice round the gate — nothing was measured`];
  }

  const deepInside = (x: number, z: number, along: number): boolean =>
    along > 0 && bounds.distanceToEdge(x, z) > PLAYER_RADIUS + facts.masonryHalfWidth + 0.5;

  const flood = (plugged: boolean): { reached: number; leak: [number, number] | null; seeded: boolean } => {
    const solid = Uint8Array.from(mask);
    if (plugged) {
      for (let i = 0; i < nA; i += 1) {
        for (let j = 0; j < nL; j += 1) {
          const [x, z] = world(-HALF_ACROSS + i * STEP, -HALF_ALONG + j * STEP);
          if (segmentDistance(x, z, footA.x, footA.z, footB.x, footB.z) < PLAYER_RADIUS) solid[i * nL + j] = 1;
        }
      }
    }
    // Seed outside, on the gate's axis six metres out, at the nearest clear cell.
    const seedI = Math.round(HALF_ACROSS / STEP);
    const seedJ = Math.round((HALF_ALONG - 6) / STEP);
    let start = -1;
    for (let ring = 0; ring < 30 && start < 0; ring += 1) {
      for (let di = -ring; di <= ring && start < 0; di += 1) {
        for (let dj = -ring; dj <= ring && start < 0; dj += 1) {
          const i = seedI + di;
          const j = seedJ + dj;
          if (i < 0 || j < 0 || i >= nA || j >= nL) continue;
          if (!solid[i * nL + j]) start = i * nL + j;
        }
      }
    }
    if (start < 0) return { reached: 0, leak: null, seeded: false };
    const seen = new Uint8Array(nA * nL);
    const queue = new Int32Array(nA * nL);
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    seen[start] = 1;
    let leak: [number, number] | null = null;
    while (head < tail) {
      const cell = queue[head++]!;
      const i = Math.floor(cell / nL);
      const j = cell % nL;
      const along = -HALF_ALONG + j * STEP;
      const [x, z] = world(-HALF_ACROSS + i * STEP, along);
      if (!leak && deepInside(x, z, along)) leak = [x, z];
      const neighbours = [
        i > 0 ? cell - nL : -1,
        i < nA - 1 ? cell + nL : -1,
        j > 0 ? cell - 1 : -1,
        j < nL - 1 ? cell + 1 : -1,
      ];
      for (const next of neighbours) {
        if (next < 0 || seen[next] || solid[next]) continue;
        seen[next] = 1;
        queue[tail++] = next;
      }
    }
    return { reached: tail, leak, seeded: true };
  };

  const fouls: string[] = [];
  const control = flood(false);
  if (!control.seeded || !control.leak) {
    fouls.push(
      `CONTROL: with the arch left open, a ${PLAYER_RADIUS} m body flooding in from six metres ` +
        `outside the gate never got into the park (${control.reached} cells reached, ` +
        `${walls} of ${nA * nL} lattice cells meet the wall's masonry) — this probe cannot ` +
        'see a way in when there is one, so its answer about the wall proves nothing',
    );
    return fouls;
  }
  const shut = flood(true);
  if (shut.leak) {
    fouls.push(
      `a ${PLAYER_RADIUS} m child gets from outside the gate to ${fmt(shut.leak)} inside the park ` +
        'with the arch itself shut — there is a hole in the boundary wall beside the gate ' +
        `(piers at ${fmt([footA.x, footA.z])} and ${fmt([footB.x, footB.z])})`,
    );
  }
  return fouls;
};

/**
 * **Nothing stands in the arch's clear span.**
 *
 * The gate promises the 7 m between its pier faces as the way into the park.
 * On seed 15 a fairy-light pole (r 0.28) stood at (-3.1, 59.1) — 3.1 m off the
 * axis and 0.9 m in from the gate line, inside that span — because nothing
 * that placed it knew the span existed: the gateway path's claim is only the
 * path's own width. {@link theWalkInFromTheGateIsWalkable} stayed green,
 * rightly, because a child could still get past it; this asks the stricter,
 * simpler thing a doorway owes her.
 *
 * Every column of the span, a child's finger apart, is asked of the physics
 * world what stands in it (`Physics.groundBlockers`); the arch's two piers are
 * the only things allowed at its edge, and finding them both is the control
 * that this is reading the physics world at all.
 */
const nothingStandsInTheGateArchSpan: Invariant = (facts) => {
  const fouls: string[] = [];
  const feet = parkGateFeet();
  const physics = facts.world.physics;
  physics.flush();
  /**
   * What is in the way of a column standing on the ground at `(x, z)`, by name:
   * solids only (a closure is a sensor, for routes), not the crowd, and not the
   * soft play boundary, which crosses the gateway by design.
   */
  const standing = (x: number, z: number, radius: number): string[] | null =>
    physics.groundBlockers(x, z, radius, KID_HEIGHT)?.filter((c) => !c.isSensor() && physics.infoOf(c)?.what !== facts.parkEdgeSolid).map((c) => physics.infoOf(c)?.what ?? 'unnamed') ?? null;

  // **Every grid column of the span**, a child's finger wide (`GRID`, with a
  // column `STAND` round), over the square that holds the span. A block
  // reaching in anywhere is found, not only at its middle — which was the bug.
  const GRID = 0.2;
  const STAND = 0.15;
  const middle = { x: (feet[0].x + feet[1].x) / 2, z: (feet[0].z + feet[1].z) / 2 };
  const half = Math.hypot(feet[0].x - feet[1].x, feet[0].z - feet[1].z) / 2 + GATE_ARCH_SPAN_REACH + 1;
  const found = new Map<string, { count: number; at: readonly [number, number] }>();
  let asked = 0;
  for (let x = middle.x - half; x <= middle.x + half; x += GRID) {
    for (let z = middle.z - half; z <= middle.z + half; z += GRID) {
      if (!isInGateArchSpan(x, z, 0)) continue;
      const blockers = standing(x, z, STAND);
      if (blockers === null) continue;
      asked += 1;
      for (const what of new Set(blockers)) {
        // The piers are the arch's own feet, and may stand at its edge.
        if (what === 'park gate pier') continue;
        const so_far = found.get(what);
        if (so_far) so_far.count += 1;
        else found.set(what, { count: 1, at: [x, z] });
      }
    }
  }
  for (const [what, { count, at }] of found) {
    fouls.push(
      `a solid called '${what}' stands inside the gate arch's clear span (within ${GATE_ARCH_SPAN_REACH.toFixed(2)} m ` +
        `of the gate line, between the piers): ${count} of the span's columns meet it, the first at ${fmt(at)}`,
    );
  }
  // The controls. The span was asked at all (a clause over no columns reports
  // an empty doorway), and both piers are found where the arch's feet stand —
  // which is this reading the physics world at all.
  if (asked === 0) {
    fouls.push(`CONTROL: none of the span's columns had ground under it — this measured nothing`);
  }
  let piers = 0;
  for (const foot of feet) {
    if (physics.groundBlockers(foot.x, foot.z, GATE_POST_COLLIDER_RADIUS, KID_HEIGHT)?.some((c) => physics.infoOf(c)?.what === 'park gate pier')) piers += 1;
  }
  if (piers !== 2) {
    fouls.push(
      `CONTROL: found ${piers} of the gate's 2 pier solids at ${fmt([feet[0].x, feet[0].z])} and ` +
        `${fmt([feet[1].x, feet[1].z])} — this is not reading the arch it is meant to measure`,
    );
  }
  process.stderr.write(`  nothingStandsInTheGateArchSpan: seed ${facts.seed}, ${asked} columns across the span asked, ${piers} of 2 piers found, ${found.size} kind(s) of solid in it\n`);
  return fouls;
};

/**
 * **A child can walk in through the front gate.**
 *
 * Issue #481. The gate is the one fixed thing in the park; the railway, the
 * paths, the plots and the scenery are all drawn afresh from the seed. So the
 * front door is exactly where "two definitions of one thing" bites, and it bit:
 * measured on `main` at `bd818210`, the railway's lineside fence ran across the
 * opening 2.3 m inside the arch on pool seed 288, and **through the arch itself
 * on sweep seed 18** — `(-1.13, 59.87) -> (1.43, 58.85)`, a 0.18 m fence, with
 * its 1.3 m track escort 3 m behind it. The obstacle field the loop is grown
 * against (`train/route.ts`'s `trainObstacles`) knew every plot in the park and
 * the Sky Cruiser's dismount point, and had never been told the park had a way
 * in.
 *
 * {@link theGateIsAHoleInTheWall} above is the *other* half of this and does not
 * cover it: it asks whether the boundary masonry leaves a gap, and on both
 * failing seeds it correctly answered yes. The gap was there; something else was
 * standing in it two metres further on.
 *
 * The measurement lives in `entrance/gatewayWalk.ts` rather than here, because
 * `scripts/check-gateway.mts` asks the same question of all sixteen seeds a
 * child can be given — 288 is not one of this suite's five — and shipping the
 * fix for a two-definitions bug as two definitions would be the same mistake.
 *
 * **Never probe the gate line itself**: the soft boundary holds a child inside
 * the park, so a `PLAYER_RADIUS` body on `z = 60` overlaps the outside and reads
 * blocked whatever the gate does — 33 of 33 probes across it on the canonical
 * seed. The walk starts a metre in, and the gate posts are the control that says
 * the probe can see solid ground at all.
 */
/**
 * **A tap on the fountain's water wades her in, she can get out, and walking
 * past keeps her dry.** `src/world/fountainHop.ts` owns the measurement, and
 * `parkFacts.ts` asks it (see `ParkFacts.fountainHop` for why there);
 * `scripts/check-fountain-hop.mts` explains the four mechanisms it guards and
 * how each was proved red. It is here, on the park this file has already built,
 * because as its own sweep it built all sixteen parks a second time and
 * outgrew its CI shard. Every seed matters: the ground round the rim decides
 * whether mechanism 4 is exercised at all (seed 11 at restart 0 only gets in
 * through it).
 */
const aTapOnTheFountainWadesIn: Invariant = (facts) => {
  const clauses = facts.fountainHop;
  process.stderr.write(`[fountain hop] ${clauses.filter((c) => c.ok).length}/${clauses.length} clauses hold\n`);
  return clauses.filter((c) => !c.ok).map((c) => c.what);
};

/**
 * **The axolotl in the fountain stays in its water** (#1070): however it swims,
 * rests, peeps over the edge or hurries to her, no drawn point of it is
 * past the open water, under the basin's floor, behind the falling jets or in
 * any stone, and it is never wholly under the water either. `axolotlSwim.ts`
 * swims it.
 *
 * Proved red on seed 5, 25 Dec 2026, a mutation of `fountainAxolotl.ts` at a time:
 * - `SWIM_OUT + 0.5`: 4.48 m out, past the open water at 4.04, and in the basin;
 * - `SWIM_IN - 0.5`: 0.96 m from the middle, into the bowl at 1.35;
 * - `FLOAT_DEPTH = 0.75`: 0.11 m into the floor, and 0.17 m of it showing;
 * - and as first built, tipping up to peep whichever way it faced: 4.23 m out,
 *   its tail over the rim.
 */
const theAxolotlStaysInTheWater: Invariant = (facts) => {
  const swim = facts.axolotlSwim;
  process.stderr.write(
    `[axolotl] ${swim.frames} frames, ${swim.slices}/12 of the way round, ${swim.peeps} peeps, ${swim.hurries} askings begun, ` +
      `${swim.probes} points asked of the solids; from ${swim.nearest.toFixed(2)} to ${swim.furthest.toFixed(2)} m out, ` +
      `${swim.overFloor.toFixed(2)} m over the floor, its top ${swim.overWater.toFixed(2)} m or more out of the water\n`,
  );
  const fouls: string[] = [];
  if (!swim.control) fouls.push('control: the probe does not find the fountain\'s rim solid, so it could not have seen the axolotl in it');
  if (swim.slices < 12) fouls.push(`it only visited ${swim.slices} of 12 slices of the pool, so the rest is not measured`);
  if (swim.peeps < 5) fouls.push(`it peeped ${swim.peeps} times: peeping is not measured`);
  if (!(swim.furthest <= swim.openWater)) fouls.push(`it reaches ${swim.furthest.toFixed(2)} m out, past the open water at ${swim.openWater.toFixed(2)}`);
  if (!(swim.nearest >= swim.bowl)) fouls.push(`it comes within ${swim.nearest.toFixed(2)} m of the middle, into the bowl and its falling water at ${swim.bowl}`);
  if (!(swim.overFloor >= 0)) fouls.push(`it goes ${(-swim.overFloor).toFixed(2)} m into the basin's floor`);
  if (!(swim.overWater >= 0.2)) fouls.push(`its top is only ${swim.overWater.toFixed(2)} m out of the water: a child cannot see it`);
  for (const where of swim.inStone) fouls.push(`part of it is inside something solid, ${where}`);
  return fouls;
};

/**
 * **She and the axolotl are both in plain view when she asks it** (#1085),
 * wherever round the rim she does, on a computer and on an upright phone.
 *
 * Proved red on seed 5, 25 Dec 2026, with `shot.ts` allowed only to look along
 * the two of them from past the statue (`SWINGS = [90]`, `PITCHES = [9]`,
 * `DISTANCES = [7.5]`): 0 of 24 places show both.
 */
const theAxolotlIsAskedInPlainView: Invariant = (facts) => {
  const ask = facts.axolotlAsk;
  process.stderr.write(`[axolotl asked] ${ask.asked - ask.covered.length}/${ask.asked} places show both of them, past ${ask.triangles} drawn triangles\n`);
  const fouls = ask.covered.map((where) => `one of them is covered: ${where}`);
  if (!ask.control) fouls.push('control: a line right through the statue is called clear, so nothing here could be covered');
  return fouls;
};

const theWalkInFromTheGateIsWalkable: Invariant = (facts) => {
  const walk = measureGatewayWalk((x, z) => facts.isStandable(x, z, PLAYER_RADIUS));
  const fouls: string[] = [];

  // The control first, and asserted rather than printed: if the arch's own
  // posts are not solid, this probe is not measuring the park and the clause
  // below proves nothing.
  const toGate = Math.hypot(ENTRANCE_GATE_X, ENTRANCE_GATE_Z) || 1;
  const inX = -ENTRANCE_GATE_X / toGate;
  const inZ = -ENTRANCE_GATE_Z / toGate;
  // Across the gateway is the perpendicular of the way in, so the posts are
  // found from the gate itself rather than from an assumption that the gate is
  // on the x axis.
  for (const side of [-1, 1] as const) {
    const x = ENTRANCE_GATE_X + inX + -inZ * side * ENTRANCE_GATE_HALF_WIDTH;
    const z = ENTRANCE_GATE_Z + inZ + inX * side * ENTRANCE_GATE_HALF_WIDTH;
    if (facts.isStandable(x, z, PLAYER_RADIUS)) {
      fouls.push(
        `CONTROL: the gate post at ${fmt([x, z])} is not solid — the walkability probe is ` +
          'measuring nothing, so its verdict on the doorway means nothing either',
      );
    }
  }

  if (walk.standableCells === 0) {
    fouls.push(
      `nowhere for a child to stand ${GATE_PROBE_INSET} m inside the arch — the doorway is ` +
        'shut on its own threshold',
    );
  } else if (!walk.open) {
    fouls.push(
      `the walk in from the arch stops ${walk.reachedDepth.toFixed(1)} m inside it; nothing ` +
        `connects that to the ${ENTRANCE_WALK_DEPTH} m mark within the arch's own ` +
        `${(2 * ENTRANCE_GATE_HALF_WIDTH).toFixed(1)} m width. The corridor, ` +
        `'.' walked, 'o' open but cut off, '#' no room:\n${walk.map.join('\n')}`,
    );
  }

  // **On stderr, on every run, including the passing ones** — vitest's default
  // reporter hides console output from passing tests, which is precisely when a
  // coverage note matters. What this does *not* cover: everything past
  // `ENTRANCE_WALK_DEPTH`. The railway may legitimately ring the park between
  // the gate and the plaza and the walk crosses it at a crossing; whether that
  // walk connects all the way is `check:park`'s routing invariant.
  process.stderr.write(
    `[gateway walk] ${walk.standableCells}/${walk.cells} of the corridor standable, ` +
      `walked to ${walk.reachedDepth.toFixed(1)} m of ${ENTRANCE_WALK_DEPTH} m. ` +
      'Asserts nothing about the ground past that, nor about headroom under the arch.\n',
  );

  return fouls;
};

/**
 * **The road reaches the gate, and stays out of the park except through it.**
 *
 * Jim, 7 August 2026: *"it doesn't actually drive up to the park, the road needs
 * to actually go to the park."* There was no road at the entrance at all — the
 * bus pulled up on grass.
 *
 * There is one now (`Entrance.ts`'s `buildEntranceRoad`), and it has to satisfy
 * two things that pull against each other, which is why this is an invariant
 * rather than a one-seed check:
 *
 * 1. **It must reach the gate**, and go *through* it, or the park is somewhere
 *    the road merely stops near.
 * 2. **It must not sprawl into the park** anywhere else. The boundary is a
 *    spline pinned to 60 m on the gate's bearing and bulging to 92 m within 40
 *    degrees of it (#115), so a straight kerb road outside the gate curves back
 *    *inside* the park at both ends of its run. `buildEntranceRoad` walks
 *    outward and stops where that would happen — and how far it gets is
 *    different on every seed, because the spline is different on every seed.
 *    That is exactly the shape of thing that works on the canonical seed and
 *    quietly fails on a sweep one.
 *
 * Measured off the built road's own world vertices. A version comparing
 * `ENTRANCE_BUS_STOP_Z` against itself would pass on a park with no road in it.
 */
const theRoadArrivesAtTheParkAndGoesIn: Invariant = (facts) => {
  const points: { x: number; z: number }[] = [];
  const at = new Vector3();
  facts.world.entrance.group.traverse((object: Object3D) => {
    if (!(object instanceof Mesh)) return;
    // **The road and the path that carries on from it**, because what this
    // asserts is that a made surface runs from the kerb through the arch and
    // into the park — not that any one mesh does. Since 3 September the run in
    // through the gate is ordinary park paving rather than road (Jim: *"the
    // small run of path from the road into the park should be just a normal
    // path"*), and a filter that named only the road would have gone on
    // asserting the road's own end while the thing it exists to prove — that
    // you can walk in on something — had moved into a differently-named mesh.
    // It went red the moment the spur was renamed, which is what an invariant
    // measuring the park rather than the code is for.
    const road = object.name.startsWith('entrance-road');
    const gateway = object.name.startsWith('entrance-gateway-path');
    if (!road && !gateway) return;
    const position = object.geometry.getAttribute('position');
    for (let i = 0; i < position.count; i += 1) {
      at.set(position.getX(i), position.getY(i), position.getZ(i)).applyMatrix4(object.matrixWorld);
      points.push({ x: at.x, z: at.z });
    }
  });

  if (points.length === 0) {
    return ['there is no road at the park entrance at all — the cat bus arrives on grass'];
  }

  const fouls: string[] = [];

  let toTheGate = Infinity;
  for (const p of points) {
    toTheGate = Math.min(toTheGate, Math.hypot(p.x - ENTRANCE_GATE_X, p.z - ENTRANCE_GATE_Z));
  }
  // The road's own segment length is the finest resolution a vertex can land
  // at; anything tighter asserts on where the tessellation happened to fall.
  if (toTheGate > ROAD_TILE_METRES / 2) {
    fouls.push(
      `the nearest the road gets to the gate is ${toTheGate.toFixed(1)} m — it does not reach the park`,
    );
  }

  // `facts.boundary`, not a static `PARK_BOUNDARY` import: that constant is
  // solved at module scope from the seed, and importing it here would pin all
  // five seeds to the canonical park — CLAUDE.md's 76-silent-skips trap.
  // `distanceToEdge` is positive inside the park.
  const inside = points.filter((p) => facts.boundary.distanceToEdge(p.x, p.z) > 0);
  if (inside.length === 0) {
    fouls.push('no part of the road is inside the park — it stops at the wall rather than going in');
  }

  // **Everything inside the park runs between the arch's posts.**
  //
  // Measured as perpendicular distance from the gate's own radial axis. This
  // clause worked that out for itself before there was anywhere to put it —
  // the old angular predicate was "the right question at the wall and the wrong
  // one further in: a constant angle is a corridor that narrows as it
  // approaches the plaza, so the spur's far corners, 8 m inside the park and
  // perfectly between the posts, fell outside it by 0.0017 rad". That reasoning
  // is exactly #481's, reached here first; it now reads the one owner
  // (`entranceGateFrame`) rather than being a third hand-rolled copy of the
  // same axis. The posts stand at `ENTRANCE_GATE_HALF_WIDTH` either side, so
  // that is the width the road may not exceed anywhere.
  const offAxis = (p: { x: number; z: number }): number =>
    Math.abs(entranceGateFrame(p.x, p.z).across);
  const trespassing = inside.filter((p) => offAxis(p) > ENTRANCE_GATE_HALF_WIDTH);
  if (trespassing.length > 0) {
    const worst = trespassing[0];
    fouls.push(
      `${trespassing.length} road vertices inside the park stand more than ` +
        `${ENTRANCE_GATE_HALF_WIDTH} m off the gate's axis, e.g. ${fmt([worst?.x ?? 0, worst?.z ?? 0])} at ` +
        `${offAxis(worst ?? { x: 0, z: 0 }).toFixed(2)} m — the road is not going through the arch, it is ` +
        'spilling across the park',
    );
  }

  return fouls;
};

/**
 * **Every child fits in the seat they are sitting in.**
 *
 * `catBus.ts` says, in large friendly letters, that *"the bus is sized by what
 * it has to hold, not by a number picked by eye"*. That was half true: the
 * height was honestly derived from `TALLEST_CHILD_HEIGHT`, and the **seat plan
 * was not derived from anything at all**, because `kid.ts` published no width
 * for anyone to derive from. A real child is 1.53 m across — a chibi rig is
 * almost all head — against a seat pitch of 1.0 m, so all twelve passengers
 * overlapped the child behind them by 0.52 m and stuck through the bodywork.
 * Jim saw it the first time he watched: *"the bus far too small to hold that
 * many child models at their size"*.
 *
 * The old check counted seats and counted occupants, and passed throughout.
 *
 * This measures three things off real models, none of them restated from the
 * constants that positioned them:
 *
 * 1. **`CHILD_FOOTPRINT` still covers a real child**, hair x hats, so adding a
 *    wider hairstyle turns this red rather than quietly shrinking everybody's
 *    personal space. (The sun hat is excluded by design — see the constant.)
 * 2. **Twelve children in the twelve built seats are inside the built cabin**,
 *    measured against the two named shell bands rather than against
 *    `BODY_WIDTH`.
 * 3. **No two of them are inside each other.**
 *
 * Seed-independent — the bus is the same on every seed — but it costs nothing
 * to run here and this is the file CLAUDE.md sends anyone changing the park to.
 */
const childrenFitTheSeatsTheySitIn: Invariant = (facts) => {
  const bus = facts.catBus;
  if (!bus) return [];

  const fouls: string[] = [];

  if (bus.widestRealChild > CHILD_FOOTPRINT) {
    fouls.push(
      `CHILD_FOOTPRINT is ${CHILD_FOOTPRINT} m but the widest bare-headed child the park ` +
        `can build measures ${bus.widestRealChild.toFixed(3)} m — raise it in kid.ts, ` +
        'because the cat bus\u2019s seat plan and the crowd\u2019s separation both derive from it',
    );
  }

  if (bus.worstOccupantProtrusion > 0) {
    fouls.push(
      `a seated child sticks ${bus.worstOccupantProtrusion.toFixed(2)} m out through the cat ` +
        'bus\u2019s own bodywork — the bus is smaller than the children it is documented ' +
        'as being sized around',
    );
  }

  if (bus.worstOccupantOverlap > 0) {
    fouls.push(
      `two children sitting in the cat bus overlap each other by ` +
        `${bus.worstOccupantOverlap.toFixed(2)} m — the seat plan is tighter than a child is wide`,
    );
  }

  return fouls;
};

const theCatBusIsInThePark: Invariant = (facts) => {
  const bus = facts.catBus;
  if (!bus) {
    return [
      'no node named `cat-bus` anywhere in the built scene — the arrival is not wired in. ' +
        'This is exactly the state PR #27 shipped in and nothing caught for twelve days; ' +
        'see `world/entrance/ArrivalSequence.ts`.',
    ];
  }

  const fouls: string[] = [];
  // A bus made of nothing would satisfy "a node called cat-bus exists".
  if (bus.meshCount < 20) {
    fouls.push(`the cat bus has only ${bus.meshCount} meshes on it — that is not a built bus`);
  }
  // Big enough to be a bus, measured against the children who ride in it rather
  // than against a literal — so it stays true if they are ever resized. Jim, on
  // the first version anyone saw: "barely bigger than a child, and smaller
  // vertically than one child with a hat".
  if (bus.height <= TALLEST_CHILD_HEIGHT * 1.4) {
    fouls.push(
      `the cat bus is ${bus.height.toFixed(2)} m tall against a ${TALLEST_CHILD_HEIGHT} m ` +
        'child in a hat — that is a shed, not a bus',
    );
  }
  if (bus.height >= TALLEST_CHILD_HEIGHT * 2.6) {
    fouls.push(`the cat bus is ${bus.height.toFixed(2)} m tall, which is too big even for a bus`);
  }
  if (!bus.hasDriver) fouls.push('the cat bus has nobody driving it');
  // Every seat but hers and her companion's (the one across the gangway, kept
  // for the pet who rides beside her — Jim, 19 Oct 2026: "one rides on the seat
  // alongside the player"). Both numbers measured off the built park — the seat
  // count from the bus that was built, the passenger count from how many of the
  // crowd are actually under the arrival's control.
  if (bus.kidCount !== bus.seatCount - 2) {
    fouls.push(
      `expected ${bus.seatCount - 2} other children to arrive with her, found ` +
        `${bus.kidCount} under the arrival\u2019s control`,
    );
  }

  // Waiting on the road outside the gate, where the sequence starts. A bus left
  // at the origin is in the middle of the ball pit.
  //
  // **Asked of the road, not of a coordinate.** This used to compare against
  // `ENTRANCE_BUS_ARRIVE_X`/`ENTRANCE_BUS_STOP_Z`, two hand-measured points on a
  // straight kerb that no longer exists — the road follows the park's edge now,
  // and the bus comes on at the brow. `bus.startsAt*` is `entranceRoadAt(
  // entranceBusArriveAt())`, where the sequence itself starts the bus, so this
  // cannot drift from it.
  //
  // **Read off the facts, not imported.** Calling `roadRoute.ts` from this file
  // loaded the seeded park manifest at module load, before `buildParkFacts` set
  // the seed — see `CatBusFact.startsAtX`.
  const start = { x: bus.startsAtX, z: bus.startsAtZ };
  const kerbGap = Math.hypot(bus.x - start.x, bus.z - start.z);
  if (kerbGap > 1) {
    fouls.push(
      `the cat bus starts at ${fmt([bus.x, bus.z])}, ${kerbGap.toFixed(2)} m from the point on the ` +
        `entrance road ${fmt([start.x, start.z])} it is supposed to drive on from`,
    );
  }

  // **And it is outside the park.** Jim, watching the first run: "the bus drives
  // something like 5 m into the park, through a wall". `distanceToEdge` is
  // positive inside the boundary, so anything at or above zero is a bus
  // somewhere a bus has no business being.
  const inside = facts.boundary.distanceToEdge(bus.x, bus.z);
  if (inside >= 0) {
    fouls.push(
      `the cat bus is parked ${inside.toFixed(2)} m INSIDE the park boundary — it belongs on ` +
        'the road outside the gate',
    );
  }
  return fouls;
};

/**
 * **Can the bus actually stop here, and can she actually walk in?**
 *
 * `entrance/layout.ts` has exported `ENTRANCE_CLEAR_X/Z/RADIUS` since the
 * entrance was written, under a comment saying they keep the scatter off the
 * stop and the gate plaza — and **nothing imported them**. The comment
 * described an intention that no code implemented, so trees and bushes were
 * free to grow in the road the bus parks in and on the ground she is set down
 * on. `Scenery.ts` now asks them; this is what proves it kept asking.
 *
 * Measured against the **game's** numbers rather than the generator's target,
 * per this file's rule 2: what has to be true is that a child set down here can
 * stand and walk away, not that the scatter respected some particular radius.
 * The corridor sampled is the real one — from where the bus parks, round to
 * where she is handed the controls.
 *
 * **{@link DROP_OFF_CLEAR} was measured, not guessed.** A bare `PLAYER_RADIUS`
 * was the first threshold written here and it was **vacuous**: with the keep-out
 * deliberately removed, all five seeds still passed, because the nearest bush to
 * her spawn on the canonical seed sits 0.94 m away — clear of her 0.62 m body
 * and therefore, on that reading, fine. It is plainly not fine; she would spawn
 * pressed into a bush. Two of five seeds go red at 1.5 m, which is the same
 * clearance `Scenery.ts` already demands around a ride exit and for the same
 * documented reason: 0.62 m of body plus the 0.85 m widest clump collider this
 * park plants is 1.47 m, so 1.5 m is room to be set down and *step off*, rather
 * than merely to be inserted.
 */
const theEntranceIsClearEnoughToArriveAt: Invariant = (facts) => {
  const fouls: string[] = [];

  // The route she is actually walked along, sampled every half metre, plus
  // where the bus parks and where she ends up standing.
  // From the gate she walks in through, to where the game hands her the
  // controls. The bus itself is outside the park now, so the part of the walk
  // that the scatter can foul is the part inside it.
  const corridor = samplePolyline(
    [
      [0, ENTRANCE_GATE_Z],
      [ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z],
    ],
    0.5,
  );

  const planted: readonly { x: number; z: number; footprint: number; what: string }[] = [
    ...facts.trees.map((tree) => ({
      x: tree.x,
      z: tree.z,
      footprint: tree.footprint,
      what: 'tree',
    })),
    ...facts.bushes.map((bush) => ({
      x: bush.x,
      z: bush.z,
      // A bush publishes the ground its leaves take, wider than its solid stem:
      // nobody should be set down in the leaves either.
      footprint: bush.radius,
      what: 'bush',
    })),
  ];

  // Report the worst offender per plant rather than once per sampled point, or
  // one bush in the road becomes forty near-identical complaints.
  for (const thing of planted) {
    let worst = Infinity;
    let where: readonly [number, number] = [0, 0];
    for (const [x, z] of corridor) {
      const gap = Math.hypot(thing.x - x, thing.z - z) - thing.footprint;
      if (gap < worst) {
        worst = gap;
        where = [x, z];
      }
    }
    if (worst < DROP_OFF_CLEAR) {
      fouls.push(
        `a ${thing.what} at ${fmt([thing.x, thing.z])} reaches to ${worst.toFixed(2)} m of ` +
          `${fmt(where)} on the walk in from the cat bus — a child set down here needs ` +
          `${DROP_OFF_CLEAR} m to stand and step off`,
      );
    }
  }
  return fouls;
};

/**
 * **You can see the bus she arrives on.**
 *
 * The first thing anyone ever sees of this game is a cat bus pulling up at a
 * gate, and in the first run anyone captured its lower-left was behind trees
 * from t = 3 to t = 6. The keep-out that was supposed to prevent that —
 * `ENTRANCE_CLEAR_X/Z/RADIUS` — is a **10 m disc centred on (0, 56)**: a radius
 * chosen for an 11 m bus that is now 18 m long, centred where the bus used to
 * park before it moved outside the gate to z = 69. It has never covered the
 * vehicle it is named after, before or after Stage A finally gave it a
 * consumer. Both halves stale, in the one constant.
 *
 * And the trees actually in the shot were never subject to it anyway. They are
 * `Scenery.ts`'s **treeline** — 540 trees in a band beginning 11.5 m outside a
 * boundary that is 60 m on the gate's bearing, i.e. from z = 71.5, two and a
 * half metres behind the kerb. `buildTreeline` does not go through
 * `isPlantable`, so it asked nothing.
 *
 * This asserts the thing that actually matters — *is the bus visible* — rather
 * than that some radius was respected, per this file's rule 1. The test is
 * exact rather than a tuned distance because the park camera is **orthographic**
 * and so occlusion depends only on its direction: see
 * `entrance/arrivalSightline.ts` for the closed form, and note it takes the
 * camera's angles from `core/constants` rather than restating them, per rule 2.
 *
 * **Scoped to what the scatter owns.** The boundary wall (20 blocks) and the
 * Rail Race's trestles (40-odd parts) also cross this corridor, measured — but
 * neither is scenery and neither can be moved by refusing a spot, so including
 * them would make an assertion that can never be green, which is the same as no
 * assertion at all.
 */
const nothingPlantedHidesTheArrivingBus: Invariant = (facts) => {
  if (facts.hidingTheArrivingBus.length === 0) return [];
  const worst = [...facts.hidingTheArrivingBus].sort((a, b) => b.top - a.top).slice(0, 3);
  return [
    `${facts.hidingTheArrivingBus.length} planted thing(s) stand between the camera and the ` +
      `arriving cat bus — she cannot see the bus she is arriving on. Worst: ` +
      worst
        .map((thing) => `${thing.what} at ${fmt([thing.x, thing.z])} reaching ${thing.top.toFixed(1)} m`)
        .join('; '),
  ];
};

/**
 * **Nothing is planted in the road the cat bus drives.**
 *
 * Jim, 3 September 2026: *"the bus drives through trees on its final
 * approach"*. It did, and on every seed — measured on the built park before the
 * fix, **64 to 106 treeline instances per seed** stood inside the corridor the
 * bus sweeps, at outsets of 13.7 to 21.1 m. That is structural, not luck:
 * `Scenery.ts`'s treeline band runs from 11.5 m outside the boundary to
 * `TERRAIN_APRON - 1.5`, and the road's tails climb from the kerb to
 * `ENTRANCE_ROAD_TAIL_OUTSET` straight through it.
 *
 * ## Why the trees are the ones that move
 *
 * Because the road cannot. Its outset is pinned between the pavement the bus's
 * door needs and `RIM_OUTSET_START`, two bounds that **cross by 0.15 m**
 * (`roadRoute.ts`), so there is no offset at which a road along this wall
 * misses anything — the same impossibility `check:entrance-road` was built
 * around for the Rail Race's supports. And the corridor is derived from
 * `PARK_BOUNDARY` alone, so it is solved before a single tree exists, exactly
 * as the train's route is in `Scenery.ts`'s own `onRailway` note. The road
 * claims its corridor and the woodland gives way, which is what pylon placement
 * already does when it fells foliage.
 *
 * ## What is measured
 *
 * The **built park's instance matrices**, not the scatter's rules — the same
 * distinction {@link nothingPlantedHidesTheArrivingBus} earned twice. The
 * threshold is the game's: `distanceToEntranceCorridor` is the bus's own swept
 * body (a `CAT_BUS_LENGTH` box at every sample, sampled at 0.2 m so the bulge
 * between samples cannot hide anything), against each instance's own drawn
 * reach. Nothing here restates the keep-out `buildTreeline` applies; if that
 * keep-out were sized off the ribbon rather than the sweep, this would still
 * fail.
 */
const nothingIsPlantedInTheBusRoad: Invariant = (facts) => {
  // Coverage on every run, passing or not — `process.stderr`, because vitest's
  // default reporter shows console output from failing tests only, so the note
  // would be invisible in exactly the case it exists for.
  process.stderr.write(
    `[bus road cover] ${facts.plantedInstancesSwept} planted instances swept against the ` +
      `bus's corridor, ${facts.treesInTheBusRoad.length} inside it\n`,
  );
  if (facts.treesInTheBusRoad.length === 0) return [];
  const worst = [...facts.treesInTheBusRoad].sort((a, b) => b.inside - a.inside).slice(0, 3);
  return [
    `${facts.treesInTheBusRoad.length} planted thing(s) stand in the road the cat bus drives — ` +
      `it drives through them on its way in. Worst: ` +
      worst
        .map(
          (tree) =>
            `${tree.what} at ${fmt([tree.x, tree.z])} reaching ${tree.reach.toFixed(2)} m, ` +
            `${tree.inside.toFixed(2)} m inside the bus`,
        )
        .join('; '),
  ];
};

/**
 * Room to be set down by a vehicle and walk away from it, in metres.
 *
 * `PLAYER_RADIUS` (0.62) of body, plus the 0.85 m of leaves of a bush
 * clump this park plants, is 1.47 — so 1.5 m is the point at which a drop-off
 * is somewhere you can *leave*, not merely somewhere you fit. `Scenery.ts`
 * reaches the same number by the same argument for a ride exit.
 */
const DROP_OFF_CLEAR = 1.5;

/** Points every `step` metres along a polyline, corners included. */
function samplePolyline(
  points: readonly (readonly [number, number])[],
  step: number,
): readonly (readonly [number, number])[] {
  const out: (readonly [number, number])[] = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i];
    const b = points[i + 1];
    if (!a || !b) continue;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const count = Math.max(1, Math.ceil(length / step));
    for (let n = 0; n <= count; n += 1) {
      const t = n / count;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] as const);
    }
  }
  return out;
}

/**
 * Where a branch's top is really carried to: its own top, or, for the lane going
 * over the others in a swap, the end of the arm that stands on it.
 */
function armEnd(ring: BuiltRing, top: Vector3): Vector3 {
  const arms = ring.group.getObjectByName('railRace:trestle-arms');
  if (!(arms instanceof InstancedMesh)) return top;
  const matrix = new Matrix4();
  const from = new Vector3();
  let at = top;
  for (let i = 0; i < arms.count; i += 1) {
    arms.getMatrixAt(i, matrix);
    if (from.set(0, -0.5, 0).applyMatrix4(matrix).distanceTo(at) < 1e-3) at = new Vector3(0, 0.5, 0).applyMatrix4(matrix);
  }
  return at;
}

/** The middle between each lane's two built rails, all the way round, with how far round it is (0..1). */
function laneRailMiddles(ring: BuiltRing): Map<number, { u: number; x: number; y: number; z: number }[]> {
  const point = new Vector3();

  // lane -> uv.x key -> running sum, accumulated across *both* of the lane's
  // rail meshes so the average is the midpoint between them.
  const rings = new Map<number, Map<number, { x: number; y: number; z: number; n: number }>>();

  ring.group.traverse((child) => {
    if (!(child instanceof Mesh)) return;
    const match = /^railRace:rail-(\d+)$/.exec(child.name);
    if (!match) return;
    const lane = Number(match[1]);
    const position = child.geometry.getAttribute('position');
    const uv = child.geometry.getAttribute('uv');
    if (!position || !uv) return;
    child.updateWorldMatrix(true, false);

    let laneRings = rings.get(lane);
    if (!laneRings) {
      laneRings = new Map();
      rings.set(lane, laneRings);
    }
    for (let i = 0; i < position.count; i += 1) {
      point.set(position.getX(i), position.getY(i), position.getZ(i)).applyMatrix4(child.matrixWorld);
      const key = Math.round(uv.getX(i) * 1e6);
      const entry = laneRings.get(key);
      if (entry) {
        entry.x += point.x;
        entry.y += point.y;
        entry.z += point.z;
        entry.n += 1;
      } else {
        laneRings.set(key, { x: point.x, y: point.y, z: point.z, n: 1 });
      }
    }
  });

  return new Map(
    [...rings].map(([lane, laneRings]) => [
      lane,
      [...laneRings.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([key, e]) => ({ u: key / 1e6, x: e.x / e.n, y: e.y / e.n, z: e.z / e.n })),
    ]),
  );
}

/**
 * The middle of a lane's track, **in three dimensions**, taken from the built
 * rails.
 *
 * {@link railCentreLinesByLane} flattens to the
 * ground — `point.set(x, 0, z)` — and that is not a detail. **Every support
 * check in this file was a plan-view measurement**, and in plan view a post that
 * stops four metres under the track is indistinguishable from one welded to it.
 * That is the whole reason the supports could be confirmed to exist, to be the
 * right thickness, to fork at the right angle and to be spaced correctly, while
 * not one of them reached the track — the fault Jim found by riding it on
 * 7 August after the checks had all gone green.
 *
 * So this keeps `y`, and it is the *middle* of the track rather than a rail:
 * both rails of a lane are meshes named `railRace:rail-{lane}`, and averaging
 * every vertex sharing a `uv.x` across both of them lands exactly halfway
 * between them, at rail-centre height. That is "the middle of the track" as a
 * measurement of the built geometry, not as a restatement of the rule that
 * placed it — `route.pointAt` is the rule, and this file's first commandment is
 * to measure what was built.
 *
 * Returned as **segments**, for the reason {@link railCentreLines} gives: the
 * cross-section rings sit up to ~0.83 m apart along the track, so measuring to
 * the nearest *vertex ring* would report up to 0.42 m of pure resolution noise
 * on a perfectly-placed branch — larger than the tolerance being asserted.
 */
function trackMiddleByLane(ring: BuiltRing): Map<number, Map<string, Segment3[]>> {
  const byLane = new Map<number, Map<string, Segment3[]>>();
  for (const [lane, middles] of laneRailMiddles(ring)) {
    const centres = middles.map((m) => [m.x, m.y, m.z] as const);
    const grid = new Map<string, Segment3[]>();
    byLane.set(lane, grid);
    for (let i = 0; i < centres.length; i += 1) {
      const a = centres[i]!;
      const b = centres[(i + 1) % centres.length]!;
      const segment: Segment3 = [a[0], a[1], a[2], b[0], b[1], b[2]];
      for (const end of [a, b]) {
        const key = `${Math.floor(end[0])},${Math.floor(end[2])}`;
        const cell = grid.get(key);
        if (cell) cell.push(segment);
        else grid.set(key, [segment]);
      }
    }
  }
  return byLane;
}

/** `[ax, ay, az, bx, by, bz]` — a straight run of centre line in world space. */
type Segment3 = [number, number, number, number, number, number];

/** Shortest distance from a point to a segment, in full 3D. */
function pointToSegment3(p: Vector3, s: Segment3): number {
  const ax = s[0];
  const ay = s[1];
  const az = s[2];
  const dx = s[3] - ax;
  const dy = s[4] - ay;
  const dz = s[5] - az;
  const lengthSquared = dx * dx + dy * dy + dz * dz;
  let t = 0;
  if (lengthSquared > 1e-12) {
    t = ((p.x - ax) * dx + (p.y - ay) * dy + (p.z - az) * dz) / lengthSquared;
    t = Math.max(0, Math.min(1, t));
  }
  return Math.hypot(p.x - (ax + t * dx), p.y - (ay + t * dy), p.z - (az + t * dz));
}

/**
 * Nearest distance from `p` to any centre-line segment in `grid`, in 3D.
 *
 * The grid is keyed on ground position, so the search widens in x/z rings while
 * the distance it returns is the true 3D one. It therefore cannot stop as soon
 * as `nearest <= radius` the way the flat {@link nearestRail} does — a segment
 * one cell away horizontally may still be the nearest in 3D once height is
 * counted, and a support four metres below the track is exactly that case. It
 * widens one full ring past the first hit instead.
 */
function nearestTrackMiddle(grid: Map<string, Segment3[]>, p: Vector3): number {
  const cx = Math.floor(p.x);
  const cz = Math.floor(p.z);
  let nearest = Infinity;
  let foundAt = -1;
  for (let radius = 0; radius <= 40; radius += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      for (let dz = -radius; dz <= radius; dz += 1) {
        if (radius > 0 && Math.abs(dx) !== radius && Math.abs(dz) !== radius) continue;
        for (const segment of grid.get(`${cx + dx},${cz + dz}`) ?? []) {
          const d = pointToSegment3(p, segment);
          if (d < nearest) {
            nearest = d;
            if (foundAt < 0) foundAt = radius;
          }
        }
      }
    }
    if (foundAt >= 0 && radius > foundAt) return nearest;
  }
  return nearest;
}

/**
 * **Every support actually touches the thing it is holding up.**
 *
 * This replaces `droppersHangUnderRealRails`, and the replacement is the point.
 *
 * ## The fault this exists for
 *
 * Jim, 7 August 2026, having ridden it and approved it and then looked again:
 *
 * > *"actually the track supports don't even join to the track"*
 *
 * Measured on the canonical seed before anything was changed, a trestle's four
 * upper branch tops finished **0.58 m to 4.30 m** below the middle of the lane
 * above them, and the Sky Cruiser's pylon tops sat 0.131–0.152 m under a track
 * whose ties reach only 0.16 m down — about a centimetre of contact at best and
 * none at the far end of that range.
 *
 * ## Why nothing caught it, which is the part worth keeping
 *
 * There were four checks on these supports. They asserted the trestles exist,
 * their thickness, their fork angles, their spacing, that a dropper stands under
 * a rail, that the cruiser has enough pylons, and that a sleeper reaches both
 * rails. **Every single one of them measured in plan view.**
 * `railCentreLines` builds its geometry with `point.set(x, 0, z)`;
 * `skyCruiserStandsOnItsOwnSupports` measured `Math.hypot(on.x - top.x, on.z -
 * top.z)`. Flatten the world onto the ground and a post that stops four metres
 * short is in precisely the right place. The checks were not weak, they were
 * *about the wrong quantity*, and they were all about the wrong quantity in the
 * same way — so agreement between them was worth nothing.
 *
 * So this one measures the **height** as well, against
 * {@link trackMiddleByLane}, and it is deliberately the only support check that
 * does. Anything asserting a support does its job has to go through here.
 *
 * ## The tolerance is the track's own structure, not a number picked to pass
 *
 * A support "reaches" if its tip is inside the band of real structure that hangs
 * under the middle of the track: one rail radius plus half a sleeper's
 * thickness, which is exactly how far `track.ts` drops a sleeper below the rail
 * centre so the rail rests *on* it. Land within that and the tip is inside the
 * sleeper the rails are bolted to. Both terms come from
 * `railRace/trestleGeometry.ts`, scaled by the ring's own size, so this cannot
 * drift from the geometry it is judging.
 */
const supportsMeetWhatTheyCarry: Invariant = (facts) => {
  const complaints: string[] = [];
  const matrix = new Matrix4();

  // --- 1. the Rail Race branches ---------------------------------------------
  for (const ring of builtRings(facts)) {
    const middles = trackMiddleByLane(ring);
    if (middles.size === 0) {
      complaints.push(
        `the ${ring.label} ring has no rails in the built scene to measure its supports against`,
      );
      continue;
    }
    // The depth of structure under the middle of the track, on this ring.
    const reachTolerance =
      (RAIL_RADIUS_AT_PARK_SCALE + SLEEPER_THICKNESS / 2) * ring.scale;

    const branches = ring.group.getObjectByName('railRace:trestle-branches-upper');
    if (!(branches instanceof InstancedMesh)) {
      complaints.push(
        `the ${ring.label} ring has no upper trestle branches in the built scene to measure`,
      );
    } else if (branches.count === 0) {
      complaints.push(`the ${ring.label} ring built no upper trestle branches at all`);
    } else {
      let worst = 0;
      let worstAt = new Vector3();
      for (let i = 0; i < branches.count; i += 1) {
        branches.getMatrixAt(i, matrix);
        // The top of a unit-height cylinder, which is where the branch ends.
        const top = armEnd(ring, new Vector3(0, 0.5, 0).applyMatrix4(matrix));
        let nearest = Infinity;
        for (const grid of middles.values()) {
          nearest = Math.min(nearest, nearestTrackMiddle(grid, top));
        }
        if (nearest > worst) {
          worst = nearest;
          worstAt = top.clone();
        }
      }
      if (worst > reachTolerance) {
        complaints.push(
          `a trestle branch on the ${ring.label} ring ends at ` +
            `${fmt([worstAt.x, worstAt.z])}, y ${worstAt.y.toFixed(2)} — ` +
            `${worst.toFixed(2)} m from the middle of the nearest lane, over the ` +
            `${reachTolerance.toFixed(2)} m the track's own structure reaches down. ` +
            'It is holding up nothing.',
        );
      }
    }

    // Nothing above the branches. Jim, 7 August: "that vertical section of
    // supports under the rail ride isn't needed" — the branch is the last piece.
    // A mesh reappearing here is the old dropper curtain coming back.
    const droppers = ring.group.getObjectByName('railRace:trestle-droppers');
    if (droppers) {
      complaints.push(
        `the ${ring.label} ring still has a "railRace:trestle-droppers" mesh — the branches are ` +
          'meant to run all the way to the track with no vertical section on top of them',
      );
    }

    // --- 2. the sleepers are not floating either ------------------------------
    //
    // Same fault class, same blind spot: `railRaceSleepersBridgeBothRails`
    // measures the reach *across* to both rails and does it in plan, so a whole
    // ring of sleepers hovering a metre under the track would pass it.
    const sleepers = TiledInstances.of(ring.group.getObjectByName('railRace:sleepers:tiles'));
    if (sleepers && sleepers.count > 0) {
      let worstGap = -Infinity;
      let worstAt = new Vector3();
      // Every 17th, coprime with the per-lane block so the sample walks all four.
      for (let i = 0; i < sleepers.count; i += 17) {
        sleepers.getMatrixAt(i, matrix);
        const centre = new Vector3().setFromMatrixPosition(matrix);
        let nearest = Infinity;
        for (const grid of middles.values()) {
          nearest = Math.min(nearest, nearestTrackMiddle(grid, centre));
        }
        if (nearest > worstGap) {
          worstGap = nearest;
          worstAt = centre.clone();
        }
      }
      if (worstGap > reachTolerance) {
        complaints.push(
          `a sleeper on the ${ring.label} ring sits ${worstGap.toFixed(2)} m from the middle of ` +
            `the track at ${fmt([worstAt.x, worstAt.z])}, over the ${reachTolerance.toFixed(2)} m ` +
            'the track\'s own structure reaches — it is floating, not bridging the rails',
        );
      }
    }
  }

  // --- 3. the Sky Cruiser pylons ---------------------------------------------
  //
  // Straight and vertical, which is Jim's own spec for this ride and is not
  // changed here — only whether the top of one arrives at the track.
  const coaster = facts.world.coaster;
  const pylons = coaster.group.getObjectByName('skyCruiser:pylons');
  if (!(pylons instanceof InstancedMesh) || pylons.count === 0) {
    complaints.push('the Sky Cruiser has no pylons in the built scene to measure');
  } else {
    // One rail radius plus half a tie, owned by `coaster/cruiserDimensions.ts`
    // — the same rule the Rail Race branches are judged by, written from this
    // ride's own numbers rather than copied into the test.
    const CRUISER_STRUCTURE_DEPTH = CRUISER_SUPPORT_REACH_TOLERANCE;
    let worst = 0;
    let worstAt = new Vector3();
    const on = new Vector3();
    // Walked in 3D rather than asked for the nearest point in plan.
    //
    // `route.nearestPoint(x, z)` is a **ground-plane** lookup, and this ride
    // crosses over itself and dives through the castle — so on the canonical
    // seed it answered with a stretch of track 0.89 m away in height that the
    // pylon has nothing to do with, on a pylon whose own track is 0.02 m above
    // it. Using it here would have been the same plan-view mistake this whole
    // invariant exists to correct, one level up. Sampling the route finely and
    // taking the true 3D minimum asks the question actually being asked: is the
    // top of this post touching any part of the track at all?
    const SAMPLES = 4000;
    const step = coaster.route.length / SAMPLES;
    // **The drawn top, unleant back into the route's own flat frame** —
    // `facts.cruiserPylonTops`, which is the one owner of that mapping. The
    // post is drawn leaning with the planet so that it reaches the track;
    // `coaster.route` is the flat plan. Compared raw, the lean reads as error:
    // 2.94 m on the canonical seed against a real gap of 0.034 m, and all five
    // seeds fouled on it.
    if (facts.cruiserPylonTops.length !== pylons.count) {
      complaints.push(
        `${facts.cruiserPylonTops.length} Sky Cruiser pylon tops were measured off the built scene ` +
          `but ${pylons.count} pylons are drawn — this clause is not describing the posts in the park`,
      );
    }
    for (const flatTop of facts.cruiserPylonTops) {
      const top = new Vector3(flatTop.x, flatTop.y, flatTop.z);
      let gap = Infinity;
      for (let k = 0; k < SAMPLES; k += 1) {
        coaster.route.pointAt(k * step, on);
        gap = Math.min(gap, on.distanceTo(top));
      }
      if (gap > worst) {
        worst = gap;
        worstAt = top.clone();
      }
    }
    if (worst > CRUISER_STRUCTURE_DEPTH) {
      complaints.push(
        `a Sky Cruiser pylon tops out at ${fmt([worstAt.x, worstAt.z])}, y ` +
          `${worstAt.y.toFixed(2)} — ${worst.toFixed(2)} m from the middle of the track, over ` +
          `the ${CRUISER_STRUCTURE_DEPTH} m its ties reach down. The track is not sitting on it.`,
      );
    }
  }

  return complaints;
};

/**
 * The camera has to keep going forwards while the rider does.
 *
 * Zero would mean "may stall but never reverse", which is the letter of the
 * defect; this asks for a little more, because a camera that drops to a
 * standstill for a few metres reads as a stutter even though it never technically
 * goes backwards. 0.05 m of camera per metre of rider is far below anything
 * deliberate — the rig normally tracks at about 1.3 — and far above the −0.318
 * the pointwise frame produced.
 */
const CAMERA_MIN_FORWARD_PROGRESS = 0.05;

/**
 * **The camera must never slide backwards while the rider runs forwards.**
 *
 * Jim rode this and reported the camera as jerky. Two separate causes, both
 * measured rather than guessed (6 August 2026):
 *
 * 1. The ring's tangents were read off whichever outline segment a resampled
 *    point landed in, making the whole frame a **step function** — 3511
 *    constant-tangent plateaus round one lap. The rig stands ~27.5 m out along
 *    that frame's normal, so every step became a lurch: camera speed ranged
 *    0.003–5.072 m per metre of rider, peak acceleration 81.4.
 * 2. Worse and quite separate: with a ~27.5 m stand-off on a ring whose tightest
 *    bend is ~20 m, the offset curve the camera rides **inverts**. It ran
 *    backwards on 2.6% of every lap, at up to 0.318 m per metre.
 *
 * This guards (2), which is the one a child would name, and it guards it on the
 * **built** ring of every seed — the shape of the boundary is what decides
 * whether it happens at all, so the canonical seed alone is not evidence.
 * `check:rail-race` guards the other side of the same trade (a frame smoothed
 * far enough to fix this stops being square-on to the rider's travel and breaks
 * the side-scroller rule), so the two together pin `CAMERA_GUIDE_WINDOW`
 * between walls that are each about one step away.
 */
const raceCameraNeverRunsBackwards: Invariant = (facts) => {
  const tracking = facts.cameraTracking;
  if (tracking.probes === 0) {
    return ['the race camera could not be walked round the built ring at all'];
  }
  if (tracking.nonFiniteProbes > 0) {
    return [
      `the race camera placed itself at a non-number on ${tracking.nonFiniteProbes} of ` +
        `${tracking.probes} probes. Every reading below is therefore taken over whichever probes ` +
        'happened to survive, so treat the numbers this suite prints about the camera as absent ' +
        "rather than as good news — that is precisely how a NaN hides: it loses every comparison " +
        'it is asked instead of failing one. See RaceCamera.measureZoomCeiling.',
    ];
  }
  if (tracking.leastForwardProgress >= CAMERA_MIN_FORWARD_PROGRESS) return [];
  return [
    `the race camera falls to ${tracking.leastForwardProgress.toFixed(3)} m of camera per metre of ` +
      `rider at ${tracking.worstAt.toFixed(1)} m from the arch, with the rider doing ` +
      `${tracking.worstSpeed.toFixed(0)} m/s (${tracking.backwardsProbes} of ` +
      `${tracking.probes} probes actually run backwards), under the ` +
      `${CAMERA_MIN_FORWARD_PROGRESS} floor — with a ${tracking.standOff.toFixed(1)} m stand-off the ` +
      `rig is riding an offset curve tighter than its own radius, so the picture lurches the wrong ` +
      `way.\n` +
      `      If the worst reading is at speed and the standstill one is fine, the speed zoom is ` +
      `pulling the rig back further than this ring can carry: that is RaceCamera's zoom ceiling ` +
      `failing to bite, not a smoothing problem.\n` +
      `      Do NOT reach for CAMERA_GUIDE_WINDOW, which is what this message used to advise. It ` +
      `is walled in on both sides and both walls are measured: 12 m fails check:rail-race's ` +
      `side-scroller floor at 0.897, and the drift a wider window adds sits at the very same ` +
      `hairpins as the reversal it removes.`,
  ];
};

/**
 * **The race camera frames the ride the way its rig promises, on this park's
 * ring** — the road ahead of her, a phone narrower than a monitor, the side
 * view's two walls and the rest of `measureRaceCamera`'s picture, asked by the
 * function `check:rail-race` prints.
 *
 * A question about the park, not about the camera: the clauses are read with
 * the rig at the start line, standing still, and where the start line sits on a
 * hairpin the rig's zoom ceiling (`RaceCamera.measureZoomCeiling`) has already
 * pulled it in, so the picture the rig is solved for is not the one a child
 * gets while she waits for the lights. Park 5 as #906 solved it put its arch on
 * the ring's tightest hairpin, ceiling 0.724: 18.7 m of road ahead on a monitor
 * against the 20.25 m promised, and a phone spanning 23.2 m against a
 * monitor's 25.8. Until 11 Dec 2026 park acceptance ran the whole check and
 * caught this; #895 took game checks out of acceptance, and it came back here
 * on 14 Dec.
 */
const raceCameraFramesTheRide: Invariant = (facts) =>
  facts.raceCameraProblems.map((problem) => `with the race ring this park built: ${problem}`);

/**
 * **Her face stays turned to the camera all round the lap** — at every one of
 * `FACE_STATIONS` stations, in both window shapes the pose clauses sweep, the
 * worse of her two eyes faces the lens by more than `EYE_FACING_MIN` and stays
 * `EYE_MARGIN_MIN` inside the picture (`measureRiderFace`, the measure
 * `check:rail-race` prints; why those floors, there).
 *
 * The ring is the park's boundary pushed outward, and pushing a boundary out
 * tightens its concave corners. On a tight enough one the zoom ceiling pulls
 * the camera in and round, her turn towards it stops at `FACE_TURN_MAX`, and
 * the far eye goes round the back of her head. Measured on 14 Dec 2026 with 512
 * stations: every park on main 0.361 or better; #906's fresh solves of parks 3,
 * 5 and 15, 0.319, 0.311 and 0.335, on hairpins whose ceilings fall to 0.683,
 * 0.686 and 0.824. No rig change mends such a ring without breaking another
 * clause (seed 14 restart 2, 3 Oct 2026, the note park acceptance carried), so
 * the ring is what has to change.
 */
const riderFaceStaysInView: Invariant = (facts) => {
  if (facts.riderFace.length === 0) return ['her face was not measured in any window shape'];
  const complaints: string[] = [];
  for (const { pose, view, facingFloor, marginFloor, stations } of facts.riderFace) {
    if (!(view.worstFacing > facingFloor)) {
      complaints.push(
        `in a ${pose} window her far eye faces the lens at only ${view.worstFacing.toFixed(3)} ` +
          `${view.worstFacingAt.toFixed(1)} m past the arch (needs > ${facingFloor}, over ${stations} ` +
          'stations round the lap) — a hairpin there pulls the camera in and round further than her ' +
          'turn (FACE_TURN_MAX) can follow, so a bonked rider frowns at nobody.',
      );
    }
    if (!(view.worstOnScreen > marginFloor)) {
      complaints.push(
        `in a ${pose} window her eye comes within ${view.worstOnScreen.toFixed(3)} of the picture's ` +
          `edge (needs > ${marginFloor}).`,
      );
    }
  }
  return complaints;
};

// ---------------------------------------------------------- supports & sleepers

/**
 * Which lane's rails a point is nearest to, and how far — **in three
 * dimensions**, see {@link RailSegment} for why it cannot be asked in plan.
 */
function nearestLane(
  byLane: Map<number, Map<string, Segment3[]>>,
  x: number,
  y: number,
  z: number,
): { lane: number; distance: number } {
  let best = { lane: -1, distance: Infinity };
  for (const [lane, grid] of byLane) {
    const d = nearestRail(grid, x, y, z);
    if (d < best.distance) best = { lane, distance: d };
  }
  return best;
}

/** An instanced part's two ends, in world space. A unit cylinder runs -0.5..+0.5 on Y. */
function strutEnds(
  mesh: InstancedMesh,
  index: number,
): { foot: Vector3; top: Vector3 } {
  const matrix = new Matrix4();
  mesh.getMatrixAt(index, matrix);
  return {
    foot: new Vector3(0, -0.5, 0).applyMatrix4(matrix),
    top: new Vector3(0, 0.5, 0).applyMatrix4(matrix),
  };
}

/**
 * How far a branch top may sit from its lane's centre line and still be carrying
 * that lane, in metres.
 *
 * A branch top stands on the lane's **centre**, so its distance to either of
 * that lane's two rails is half the gauge by construction. What this bounds is
 * how far that reading may stray from half a gauge — slack for the swept tube's
 * own fit to the analytic centre line (documented in `Coaster.ts` as ~20 mm at a
 * far denser sample rate) and for the trestle's arc nudge, and nothing like
 * enough to hide a top under the wrong lane: the lanes are 2.75 m apart on the
 * race ring, seven times this.
 */
const BRANCH_TOP_LANE_TOLERANCE = 0.4;

/**
 * The tightest bend either Rail Race ring turns through, in metres of radius.
 *
 * Measured, not chosen: `raceCameraNeverRunsBackwards` documents this ring's
 * tightest bend as ~20 m — that invariant exists precisely because a 27.5 m
 * camera stand-off rides an inverted offset curve on it. Used here to derive how
 * much a lane offset from the centre line stretches a nominal sleeper spacing.
 */
const RING_TIGHTEST_BEND = 20;

/**
 * The spacing Jim asked for, in metres — **deliberately a literal, and
 * deliberately not `SLEEPER_SPACING`.** Written against the imported constant,
 * this check would double its own expectation whenever somebody doubled the
 * constant: mutation-tested 7 August 2026, and it did.
 *
 * It was 1 ("about 1m intervals"). 26 December 2026: *"The sleepers on the
 * racetrack could be spaced twice as far apart as they are no and still look
 * fine."* Then, seeing 2 m: *"we can decrease the sleeper count by another
 * third"*.
 */
const SLEEPER_GAP = 3;

/**
 * **Every one of the four tracks has a branch under it, and the tree really does
 * fork twice at the angle it claims.**
 *
 * Jim, 5 August 2026: "make the base post 2x thickness, then splitting into two
 * branches at ~30º, which then splits again at 30º to support the 4 tracks."
 * Each clause is a separate assertion here, and each is read off the built
 * instance buffers rather than off `forkPlan`'s intentions — the angles from the
 * struts' own directions, the thickness from the drawn geometry times its
 * instance scale, and the coverage from where the tops actually landed against
 * rails measured out of their own swept vertices.
 *
 * The angle is compared to {@link forkPlan}, which is the one owner of "what
 * angle should this post have got"; the check is that the built tree agrees with
 * it *and* that both generations agree with each other, which is the part a
 * wrong fork height would break while leaving every top in the right place.
 */
const railRaceTrestlesCarryEveryTrack: Invariant = (facts) => {
  const complaints: string[] = [];

  for (const ring of builtRings(facts)) {
    const legs = ring.group.getObjectByName('railRace:trestle-legs');
    const lower = ring.group.getObjectByName('railRace:trestle-branches-lower');
    const upper = ring.group.getObjectByName('railRace:trestle-branches-upper');
    if (!(legs instanceof InstancedMesh) || !(lower instanceof InstancedMesh) || !(upper instanceof InstancedMesh)) {
      complaints.push(`the ${ring.label} ring is missing a trestle mesh — no branching support was built at all`);
      continue;
    }
    const lanes = facts.world.railRace.laneCount;
    const route = ring.label === 'race' ? facts.world.railRace.raceRoute : facts.world.railRace.walkPastRoute;

    // One post, two, then four.
    if (lower.count !== legs.count * 2 || upper.count !== legs.count * lanes) {
      complaints.push(
        `the ${ring.label} ring has ${legs.count} posts but ${lower.count} lower branches and ` +
          `${upper.count} upper — expected ${legs.count * 2} and ${legs.count * lanes}, ` +
          'one post splitting into two and then four',
      );
      continue;
    }

    // Thickness: the drawn radius, not the constant it came from.
    const legGeometry = legs.geometry as { parameters?: { radiusBottom?: number } };
    const drawnFoot = (legGeometry.parameters?.radiusBottom ?? 0) * new Vector3().setFromMatrixScale(
      (() => {
        const m = new Matrix4();
        legs.getMatrixAt(0, m);
        return m;
      })(),
    ).x;
    const wantedFoot = 2 * LEGACY_LEG_FOOT_RADIUS * ring.sizeVsRace;
    if (drawnFoot < wantedFoot - 1e-3) {
      complaints.push(
        `the ${ring.label} ring's base post is ${drawnFoot.toFixed(3)} m across the foot, under the ` +
          `${wantedFoot.toFixed(3)} m that doubling the old ${LEGACY_LEG_FOOT_RADIUS} m leg asks for — ` +
          'the posts Jim called "far too thin" are still thin',
      );
    }

    // **The plane `forkPlan` is solved against, asked of the built ring.**
    //
    // This took a global minimum of drawn world `y` over the whole lap, which
    // was a flat-park reading: the ring is held a constant height above a
    // sphere, so its world `y` falls 24 m from the park's pinch to its bulge
    // and the lap's lowest point is simply its furthest-out one. A post at the
    // pinch was then handed a *negative* height to solve from, `forkPlan`
    // returned a negative fork, and `atan(spacing / negative)` gave a plan
    // angle of about -90 deg — reported, honestly, as being 145 deg away from a
    // perfectly ordinary 55 deg branch.
    //
    // The deck is a local, chart quantity: this bearing's own base, less how
    // far the undulation can dig below it. The ring publishes that reach
    // (`route.undulationReach`) because it is a bound the three harmonics never
    // all reach at once, so sampling the built ring recovers a *shallower*
    // number and not this one.

    const byLane = railCentreLinesByLane(ring);
    if (byLane.size !== lanes) {
      complaints.push(
        `the ${ring.label} ring gave ${byLane.size} lanes of rail to measure against, not ${lanes}`,
      );
      continue;
    }

    let worstAngleError = 0;
    let worstAngleAt = '';
    let reportedAngle = 0;
    for (let trestle = 0; trestle < legs.count; trestle += 1) {
      // The four upper branches of one trestle are written consecutively, four
      // per post, in `track.ts`'s placement loop.
      const covered = new Set<number>();
      let worstLaneMiss = 0;
      for (let k = 0; k < lanes; k += 1) {
        const top = armEnd(ring, strutEnds(upper, trestle * lanes + k).top);
        const near = nearestLane(byLane, top.x, top.y, top.z);
        covered.add(near.lane);
        // On the lane's centre line: half a gauge from either of its rails.
        const halfGauge = (RAIL_GAUGE_AT_PARK_SCALE * ring.scale) / 2;
        worstLaneMiss = Math.max(worstLaneMiss, Math.abs(near.distance - halfGauge));
      }
      if (covered.size !== lanes) {
        complaints.push(
          `trestle ${trestle} on the ${ring.label} ring carries only ${covered.size} of ${lanes} ` +
            `lanes — its four branch tops land over lanes {${[...covered].sort().join(', ')}}, so at ` +
            'least one track is held up by nothing',
        );
        break;
      }
      if (worstLaneMiss > BRANCH_TOP_LANE_TOLERANCE) {
        complaints.push(
          `a branch top on trestle ${trestle} of the ${ring.label} ring sits ` +
            `${worstLaneMiss.toFixed(2)} m off its lane's centre line, over the ` +
            `${BRANCH_TOP_LANE_TOLERANCE} m tolerance`,
        );
        break;
      }

      // Both forks, measured from the struts' own directions.
      //
      // **The solved angle is now a ceiling, not a target, and that is Jim's
      // 7 August ruling rather than a relaxation.** Branches end at the middle
      // of their own lane, and at one station the four lanes stand up to 4.38 m
      // apart in height, so four branches off one fork *cannot* share an angle.
      // `track.ts` measures each fork's drop from the **lowest** lane it
      // carries, which gives the design its two testable halves:
      //
      // - the shallowest branch of each generation makes exactly the solved
      //   angle — it is the one carrying the lower lane, whose drop is exactly
      //   what `forkPlan` solved;
      // - no branch is ever *wider* than that; a branch reaching a higher lane
      //   is steeper.
      //
      // Those two halves are one assertion: the **widest** branch of each
      // generation must *equal* the solved angle. Equality is what pins Jim's
      // settled 30.0 deg and 41.6 deg in place — a ceiling alone would be
      // satisfied by a tree whose branches all went vertical, which would lose
      // the fork entirely.
      //
      // Note "widest" is the branch carrying the **lower** lane. `angleOf`
      // measures from vertical, so a branch that has to climb further to a
      // higher lane makes a *smaller* angle, not a larger one.
      // **Angles are measured in the chart, because that is where the plan
      // lives.** A drawn strut has the planet's own lean in it — 14 to 27 deg
      // out here — so its angle from world `+Y` is its fork angle plus however
      // far the ground tilts under it, and comparing that with `forkPlan` is
      // comparing two different quantities. `route.chartOf` is the exact
      // inverse of the one rigid turn `track.ts` drew the tree through, so it
      // hands back the very tree the plan was solved for, read off the mesh.
      //
      // **One station for the whole tree.** A trestle is one cross-section, so
      // its seven nodes share an arc length; letting each find its own (which
      // is what `chartOf` does for a lone point) bends the tree by the ring's
      // own curvature — measured at up to 0.08 m of spurious height per node.
      // `stationOf` is asked of the trunk top, the one node standing on the
      // centre line, where the projection cannot be ambiguous.
      const at = route.stationOf(strutEnds(legs, trestle).top);
      const chartEnds = (mesh: InstancedMesh, index: number): { foot: Vector3; top: Vector3 } => {
        const { foot, top } = strutEnds(mesh, index);
        return {
          foot: route.unlean(at, foot, new Vector3()),
          top: route.unlean(at, top, new Vector3()),
        };
      };
      const post = chartEnds(legs, trestle);
      const beamY = route.baseAt(at) - route.undulationReach - BEAM_DROP;
      const plan = forkPlan(beamY - post.foot.y, route.laneSpacing);
      const angleOf = (mesh: InstancedMesh, index: number): number => {
        const { foot, top } = chartEnds(mesh, index);
        const span = top.clone().sub(foot);
        return Math.atan2(Math.hypot(span.x, span.z), span.y);
      };
      const generations = [
        { name: 'lower', angles: [0, 1].map((k) => angleOf(lower, trestle * 2 + k)) },
        {
          name: 'upper',
          angles: Array.from({ length: lanes }, (_u, k) => angleOf(upper, trestle * lanes + k)),
        },
      ];
      // **A support with an arm** (a lane going over the others) stands that
      // lane's post out past its neighbour's bars, so the lower branch to that
      // pair leans further: held under a bound of its own, not to the plan.
      const armed = [0, lanes - 1].some((k) => {
        const { top } = strutEnds(upper, trestle * lanes + k);
        return armEnd(ring, top) !== top;
      });
      for (const generation of generations) {
        const widest = Math.max(...generation.angles);
        if (armed && generation.name === 'lower' && widest > plan.angle) {
          if (widest > ARMED_LOWER_FORK) {
            complaints.push(`the lower fork of trestle ${trestle} on the ${ring.label} ring, which holds a lane swap's bridge, opens ${((widest * 180) / Math.PI).toFixed(1)}° from upright`);
          }
          continue;
        }
        const missed = Math.abs(widest - plan.angle);
        if (missed > worstAngleError) {
          worstAngleError = missed;
          worstAngleAt =
            `the widest ${generation.name} branch of trestle ${trestle} on the ` +
            `${ring.label} ring`;
          reportedAngle = widest;
        }
      }
    }
    // Each generation's widest branch must fork at the angle `forkPlan` solved
    // for this post — see the note above on why it is the widest and not all of
    // them.
    const ANGLE_TOLERANCE = (2 * Math.PI) / 180;
    if (worstAngleError > ANGLE_TOLERANCE) {
      complaints.push(
        `${worstAngleAt} forks at ${((reportedAngle * 180) / Math.PI).toFixed(1)}°, which is ` +
          `${((worstAngleError * 180) / Math.PI).toFixed(1)}° from what forkPlan solved for that post — ` +
          'the built tree and the plan disagree, so one of them is not what is on screen',
      );
    }
  }
  return complaints;
};

/**
 * **The sleepers bridge both of their lane's rails, about two metres apart, in that lane's own colour.**
 *
 * Jim asked for "cross-bars like railway sleepers between the tracks", since 26
 * December 2026 two metres apart and "in the same colour as the track". Three
 * claims, so three assertions.
 *
 * The bridging half is the `check:tie-frame` bug in a second ride: the Sky
 * Cruiser once oriented its sleepers by a *minimal* rotation onto the tangent,
 * which pins the along-track axis and leaves the bridging axis free to roll, so
 * the sleepers drifted off the rails on every climb (#112). This measures each
 * sleeper's own gauge points — its local ±X, taken straight off its instance
 * matrix — against rails read out of their own swept vertices.
 */
const railRaceSleepersBridgeBothRails: Invariant = (facts) => {
  const complaints: string[] = [];

  for (const ring of builtRings(facts)) {
    const sleepers = TiledInstances.of(ring.group.getObjectByName('railRace:sleepers:tiles'));
    if (!sleepers) {
      complaints.push(`the ${ring.label} ring has no sleepers in the built scene to measure`);
      continue;
    }
    const lanes = facts.world.railRace.laneCount;
    const route = ring.label === 'race' ? facts.world.railRace.raceRoute : facts.world.railRace.walkPastRoute;
    const byLane = railCentreLinesByLane(ring);
    const perLane = Math.floor(sleepers.count / lanes);

    const expected = Math.floor(route.length / SLEEPER_GAP);
    if (perLane !== expected) {
      complaints.push(
        `the ${ring.label} ring lays ${perLane} sleepers along a ${route.length.toFixed(1)} m lane — ` +
          `expected ${expected}, one about every ${SLEEPER_GAP} m`,
      );
    }

    const matrix = new Matrix4();
    const halfGauge = (RAIL_GAUGE_AT_PARK_SCALE * ring.scale) / 2;
    let worstReach = 0;
    let worstAt: readonly [number, number] = [0, 0];
    let worstStep = 0;
    // Every 17th, which is coprime with the lane block size so the sample walks
    // all four lanes rather than re-measuring one.
    for (let i = 0; i < sleepers.count; i += 17) {
      sleepers.getMatrixAt(i, matrix);
      const centre = new Vector3().setFromMatrixPosition(matrix);
      // The sleeper's own local X, normalised — the axis it bridges along.
      const rotation = new Matrix4().extractRotation(matrix);
      const across = new Vector3(1, 0, 0).applyMatrix4(rotation).normalize();
      // The sleeper's own up, which is the direction it is deliberately sunk
      // along so the rails rest **on** it. That component of the offset is the
      // design (`track.ts`'s `sleeperDrop`) and not a miss, so it is projected
      // out — what is left is the sideways drift this clause exists to catch,
      // the `check:tie-frame` roll (#112) in a second ride. Measuring the raw
      // 3D distance instead reports the sink itself, which on the walk-past
      // ring is 0.103 m against a 0.098 m tolerance: a check failing on a
      // healthy ring for doing what it was built to do.
      // flat-ok: local +Y rotated by the sleeper's own instance matrix — its own up
      const sleeperUp = new Vector3(0, 1, 0).applyMatrix4(rotation).normalize();
      const near = nearestLane(byLane, centre.x, centre.y, centre.z);
      const onRail = new Vector3();
      for (const side of [-1, 1] as const) {
        const gaugePoint = centre.clone().addScaledVector(across, side * halfGauge);
        const grid = byLane.get(near.lane);
        if (!grid) continue;
        nearestRailPoint(grid, gaugePoint, onRail);
        const offset = onRail.clone().sub(gaugePoint);
        const miss = offset.addScaledVector(sleeperUp, -offset.dot(sleeperUp)).length();
        if (miss > worstReach) {
          worstReach = miss;
          worstAt = [gaugePoint.x, gaugePoint.z];
        }
      }
    }
    // The rails are a swept tube fitted through samples, not the analytic line,
    // and the sleeper is a straight box across a curve — so allow the same order
    // of slop `check:tie-frame` does, scaled by how big this ring's parts are.
    const REACH_TOLERANCE = 0.12 * Math.max(ring.sizeVsRace, 0.4) + 0.05;
    if (worstReach > REACH_TOLERANCE) {
      complaints.push(
        `a sleeper on the ${ring.label} ring reaches to ${fmt(worstAt)}, ${worstReach.toFixed(3)} m ` +
          `from the rail it is meant to be bolted to (tolerance ${REACH_TOLERANCE.toFixed(3)} m) — ` +
          'it is not bridging both rails',
      );
    }

    // Colour: a lane's rails and its sleepers are one colour. Read off the drawn
    // rail (any vertex: the black stretches are ink) and the drawn sleepers.
    for (let lane = 0; lane < lanes; lane += 1) {
      const rail = ring.group.getObjectByName(`railRace:rail-${lane}`) as Mesh | undefined;
      const painted = rail?.geometry.getAttribute('color');
      const own = new Set<string>();
      const key = (r: number, g: number, b: number): string => [r, g, b].map((v) => v.toFixed(3)).join(',');
      for (let v = 0; painted && v < painted.count; v += 1) own.add(key(painted.getX(v), painted.getY(v), painted.getZ(v)));
      let wrong = 0;
      const tint = new Color();
      for (let i = lane * perLane; i < (lane + 1) * perLane; i += 1) {
        const { mesh, row } = sleepers.locate(i);
        if (!mesh.instanceColor) { wrong += 1; continue; }
        mesh.getColorAt(row, tint);
        if (!own.has(key(tint.r, tint.g, tint.b))) wrong += 1;
      }
      if (wrong > 0) complaints.push(`${wrong} of lane ${lane}'s ${perLane} sleepers on the ${ring.label} ring are not the colour of that lane's rails`);
    }

    // Spacing, measured between consecutive sleepers of one lane.
    for (let i = 1; i < perLane; i += 1) {
      const a = new Vector3();
      const b = new Vector3();
      sleepers.getMatrixAt(i - 1, matrix);
      a.setFromMatrixPosition(matrix);
      sleepers.getMatrixAt(i, matrix);
      b.setFromMatrixPosition(matrix);
      worstStep = Math.max(worstStep, Math.abs(a.distanceTo(b) - SLEEPER_GAP));
    }
    // **How far a gap is allowed to stray, and why it is not tight.**
    //
    // (Since the structural-backtrack sleeper fix, sleepers are laid evenly
    // along each lane's own drawn rail — `stationsEvenlyAlongDrawn` — so the
    // built spread is a lane's lap over the centre line's, a few per cent. The
    // band below is the older, looser one and is kept, not widened: it was
    // failing seeds 1, 3, 8, 9 at 0.257–0.267 m because the bends there are
    // 17.7 m, not 20, while sleepers were still spaced by centre line.)
    //
    // Sleepers used to be laid evenly in *centre-line* distance, but
    // each one belongs to a lane offset up to `laneSpan / 2` from that centre —
    // and on a bend an outer lane covers more ground per metre of centre-line
    // than an inner one. The spread is therefore `spacing * halfSpan / bendRadius`
    // by construction, and this ring's tightest bend is about 20 m (measured, and
    // documented in `raceCameraNeverRunsBackwards`, which exists because a 27.5 m
    // camera stand-off inverts on it). Sleepers back at 2 m, or out at 4, are a
    // mile outside this.
    const spread = (SLEEPER_GAP * (route.laneSpan / 2)) / RING_TIGHTEST_BEND;
    const stepTolerance = spread + 0.05;
    if (worstStep > stepTolerance) {
      complaints.push(
        `sleepers on the ${ring.label} ring sit up to ${worstStep.toFixed(3)} m away from the ` +
          `${SLEEPER_GAP} m Jim asked for, over the ${stepTolerance.toFixed(3)} m a lane ` +
          `${(route.laneSpan / 2).toFixed(2)} m off the centre line can pick up on this ring's ` +
          'tightest bend',
      );
    }
  }
  return complaints;
};

/** Further out than this from the middle of the ring, lean and all, nothing is near a lane. */
const TREE_NEAR_THE_RING = 30;
/** The widest the lower fork of a support with an arm may open, from upright. */
const ARMED_LOWER_FORK = (56 * Math.PI) / 180;

/** Room for the hat on the head on the lane below, at park scale, as `finishShot.ts` allows for one. */
const HAT_ROOM_AT_PARK_SCALE = 0.55;
/** A lane this much shorter than the longest, as a share of a lap, is a short cut. */
const LANE_LENGTH_SPREAD = 0.03;
/** A lane this far over all the others is on a swap's bridge: their own humps never put one there. */
const BRIDGE_RISE = 5;

/**
 * **The lanes change places round the lap, over and under each other, never
 * through — and are home again at the line.** Jim, 26 December 2026: *"The
 * railway lanes should also switch over at certain places along the track so
 * that the track on the inside could switch to be in the middle or maybe later
 * switch to be on the outside. Of course, they should all resolve back to their
 * original positions by the time they get back to the start line"*.
 *
 * Read off the built rails of both rings, put back flat with the ring's own
 * `unlean`.
 */
const railRaceLanesSwapAndComeHome: Invariant = (facts) => {
  const complaints: string[] = [];
  for (const ring of builtRings(facts)) {
    const race = facts.world.railRace;
    const route = ring.label === 'race' ? race.raceRoute : race.walkPastRoute;
    const lanes = race.laneCount;
    const middles = laneRailMiddles(ring);
    const point = new Vector3();
    // Each lane's rails run at their own length round the lap, so the four are
    // read off at the same places round the ring, not at the same share of a rail.
    const steps = Math.round(route.length * 2) + 1;
    const chart = Array.from({ length: lanes }, (_unused, lane) => {
      const run = (middles.get(lane) ?? []).map((m) => {
        const station = route.stationOf(m);
        const sample = route.path.sampleAt(station);
        route.unlean(station, point.set(m.x, m.y, m.z), point);
        return { station, across: (point.x - sample.x) * sample.normalX + (point.z - sample.z) * sample.normalZ, y: point.y };
      }).sort((a, b) => a.station - b.station);
      if (run.length < 100) return [];
      const first = run[0]!;
      const last = run[run.length - 1]!;
      run.unshift({ ...last, station: last.station - route.length });
      run.push({ ...first, station: first.station + route.length });
      let k = 1;
      return Array.from({ length: steps }, (_u, i) => {
        const station = (i / (steps - 1)) * route.length;
        while (k < run.length - 1 && run[k]!.station < station) k += 1;
        const a = run[k - 1]!;
        const b = run[k]!;
        const t = b.station > a.station ? (station - a.station) / (b.station - a.station) : 0;
        // flat-ok: a rail put back flat by `unlean`; its y is chart height, not world y
        return { station, across: a.across + (b.across - a.across) * t, y: a.y + (b.y - a.y) * t };
      });
    });
    if (chart.some((lane) => lane.length !== steps)) {
      complaints.push(`the ${ring.label} ring has no four lanes of rail to measure`);
      continue;
    }
    const under = (RAIL_RADIUS_AT_PARK_SCALE + SLEEPER_THICKNESS / RIDE_SCALE) * ring.scale;
    const needs = (RIDER_HEAD_TOP_AT_PARK_SCALE + HAT_ROOM_AT_PARK_SCALE) * ring.scale + under;
    let tightest = { room: Infinity, text: '' };
    const visited = Array.from({ length: lanes }, () => new Set<number>());
    for (let i = 0; i < steps; i += 1) {
      for (let a = 0; a < lanes; a += 1) {
        const mine = chart[a]![i]!;
        const slot = mine.across / route.laneSpacing + (lanes - 1) / 2;
        if (Math.abs(slot - Math.round(slot)) < 0.02) visited[a]!.add(Math.round(slot));
        for (let b = a + 1; b < lanes; b += 1) {
          const other = chart[b]![i]!;
          // Side by side: the lanes stand exactly one cart apart.
          if (Math.abs(mine.across - other.across) > route.laneSpacing * 0.95) continue;
          // flat-ok: two rails put back flat by `unlean`; their y is chart height
          const apart = Math.abs(mine.y - other.y);
          const room = apart - needs;
          if (room < tightest.room) {
            const from = route.wrap(mine.station - route.startDistance);
            tightest = { room, text: `lanes ${a} and ${b}, ${from.toFixed(0)} m from the arch, ${apart.toFixed(2)} m apart in height` };
          }
        }
      }
    }
    if (tightest.room < 0) {
      complaints.push(
        `the ${ring.label} ring's lanes run through each other's riders: ${tightest.text}, where a rider and her hat need ${needs.toFixed(2)} m`,
      );
    }
    visited.forEach((slots, lane) => {
      if (slots.size !== lanes) {
        complaints.push(`lane ${lane} of the ${ring.label} ring is only ever in ${slots.size} of the ${lanes} places across the track`);
      }
    });
    const atArch = Math.round((route.startDistance / route.length) * (steps - 1));
    chart.forEach((lane, index) => {
      const slot = lane[atArch]!.across / route.laneSpacing + (lanes - 1) / 2;
      if (Math.abs(slot - index) > 0.02) {
        complaints.push(`lane ${index} of the ${ring.label} ring is in place ${slot.toFixed(2)} at the start line, not its own`);
      }
    });
    const lengths = Array.from({ length: lanes }, (_unused, lane) => {
      const run = middles.get(lane)!;
      // flat-ok: one side of a 3D length along the rail, not a height
      return run.reduce((sum, m, i) => sum + (i ? Math.hypot(m.x - run[i - 1]!.x, m.y - run[i - 1]!.y, m.z - run[i - 1]!.z) : 0), 0);
    });
    if (Math.min(...lengths) < Math.max(...lengths) * (1 - LANE_LENGTH_SPREAD)) {
      complaints.push(`the ${ring.label} ring's lanes are ${lengths.map((l) => l.toFixed(0)).join(', ')} m round: one is a short cut`);
    }

    // **No tree of the woodland stands in a lane**, which dips by the outside
    // of the ring under a swap's bridge: not in the cart, nor the rider, nor her hat.
    if (facts.treelineCorners.length === 0) complaints.push('no woodland was found to hold against the Rail Race');
    const inTheWay = new Set<string>();
    for (const corner of facts.treelineCorners) {
      const station = route.stationOf(corner);
      const sample = route.path.sampleAt(station);
      if (Math.hypot(corner.x - sample.x, corner.z - sample.z) > TREE_NEAR_THE_RING) continue;
      route.unlean(station, point.set(corner.x, corner.y, corner.z), point);
      const across = (point.x - sample.x) * sample.normalX + (point.z - sample.z) * sample.normalZ;
      const at = Math.round((route.wrap(station) / route.length) * (steps - 1));
      chart.forEach((lane, index) => {
        const rail = lane[at]!;
        if (Math.abs(across - rail.across) > route.laneSpacing / 2 || point.y < rail.y - under || point.y > rail.y + needs) return;
        inTheWay.add(`lane ${index}, ${route.wrap(station - route.startDistance).toFixed(0)} m from the arch`);
      });
    }
    if (inTheWay.size > 0) complaints.push(`a woodland tree stands in the ${ring.label} ring's track: ${[...inTheWay].join('; ')}`);

    for (const bar of facts.duckBarReach) {
      if (bar.ring !== ring.label) continue;
      const at = Math.round((route.wrap(bar.builtAt + route.startDistance) / route.length) * (steps - 1));
      const mine = chart[bar.lane]![at]!;
      const others = chart.filter((_unused, lane) => lane !== bar.lane).map((lane) => lane[at]!);
      // flat-ok: two rails put back flat by `unlean`; their y is chart height
      if (others.every((other) => mine.y - other.y > BRIDGE_RISE)) {
        complaints.push(`a duck bar hangs on lane ${bar.lane}'s bridge, ${bar.builtAt.toFixed(0)} m from the arch (${ring.label} ring)`);
      }
      if (
        bar.lane === lanes - 1 &&
        // flat-ok: two rails put back flat by `unlean`; their y is chart height
        others.some((other) => other.y - mine.y > BRIDGE_RISE && Math.abs(other.across - mine.across) < route.laneSpacing)
      ) {
        complaints.push(`she meets a duck bar in the shade of a bridge, ${bar.builtAt.toFixed(0)} m from the arch (${ring.label} ring)`);
      }
    }
  }
  return complaints;
};

/**
 * **Every racer meets the same number of duck bars, and no two bars touch.**
 *
 * Jim, 7 August 2026: "the head bonk bars all intersect each other - instead of
 * them all appearing at the same spot on the tracks, make them appear one at a
 * time distributed around the track so that each racer has the same total number
 * but not always at the same spots".
 *
 * **Fairness is a property of the race, and the race happens on the ride-scale
 * ring only** (ruled 7 Sep 2026): on the walk-past ring "nobody is racing, but
 * the rivals do not know that" — no standings, no winner, no player. So
 * equal-per-racer is asserted on the race ring; the walk-past ring, which by
 * Jim's road rule skips its legs over the bus's road, is held to a different
 * object, not a weaker number: **each lane's bar count equals the race ring's
 * count for that lane minus the bars whose slot the road rule did not build on
 * that ring** — those are named by slot (`RailRace.barsLostToRoad`) and said to
 * stderr on every seed, so a bar missing for any OTHER reason is still caught,
 * and the road rule's cost is stated out loud rather than tolerated. The ride
 * ring may lose none. No-two-touch holds on both rings.
 *
 * Two claims and two assertions, both read off the built bars rather than off
 * `planHazards`: which lane a bar is on is decided here by which lane's rails it
 * is nearest to, the same technique the dropper check uses — **not** by its
 * distance from the origin, because this ring stopped being a circle in #216 and
 * its radius now varies by 40 m.
 *
 * The intersection half is arithmetic rather than judgement. A bar reaches
 * `BAR_HALF_SPAN_AT_PARK_SCALE * scale` either side of its lane centre, so two
 * bars whose centres are closer than twice that overlap in the worst case. Four
 * bars stacked at one arc distance — what this replaced — are zero apart.
 */
const duckBarsAreOnePerLaneAndNeverTouch: Invariant = (facts) => {
  const complaints: string[] = [];
  const countsByRing = new Map<string, number[]>();

  // Race ring first: the walk-past ring is compared against it.
  const rings = [...builtRings(facts)].sort((a, b) => (a.label === 'race' ? -1 : 0) - (b.label === 'race' ? -1 : 0));
  for (const ring of rings) {
    const bars = ring.group.getObjectByName('railRace:duck-bars');
    if (!(bars instanceof InstancedMesh)) {
      complaints.push(`the ${ring.label} ring has no duck bars in the built scene to measure`);
      continue;
    }
    if (bars.count === 0) continue;
    const lanes = facts.world.railRace.laneCount;
    const laneOf = facts.duckBarReach.filter((bar) => bar.ring === ring.label);

    const matrix = new Matrix4();
    const centres: Vector3[] = [];
    const perLane = new Map<number, number>();
    for (let i = 0; i < bars.count; i += 1) {
      bars.getMatrixAt(i, matrix);
      const centre = new Vector3().setFromMatrixPosition(matrix);
      centres.push(centre);
      const lane = laneOf[i]?.lane ?? -1;
      perLane.set(lane, (perLane.get(lane) ?? 0) + 1);
    }

    const counts = Array.from({ length: lanes }, (_unused, lane) => perLane.get(lane) ?? 0);
    countsByRing.set(ring.label, counts);
    const lost = ring.label === 'race' ? facts.world.railRace.barsLostToRoad.race : facts.world.railRace.barsLostToRoad.walkPast;
    if (ring.label === 'race') {
      if (lost.length > 0) {
        complaints.push(
          `the race ring lost ${lost.length} duck bar(s) to the road rule (slots ${lost.map((b) => b.slot).join(', ')}) — ` +
            'the ride-scale ring keeps every leg; it exists only mid-race, when the bus is gone',
        );
      }
      if (new Set(counts).size !== 1) {
        complaints.push(
          `the race ring gives its four racers ${counts.join('/')} duck bars — they must meet ` +
            'the same number each, which is what makes the race fair now that they no longer meet ' +
            'them in the same places',
        );
      }
    } else {
      process.stderr.write(
        lost.length === 0
          ? `  walk-past ring seed ${facts.seed}: 0 bars lost to the road rule\n`
          : `  walk-past ring seed ${facts.seed}: ${lost.length} bar(s) lost to the road rule at slot ` +
              `${lost.map((b) => `${b.slot} (lane ${b.lane})`).join(', ')}\n`,
      );
      const race = countsByRing.get('race');
      if (!race) {
        complaints.push('the walk-past ring was measured before the race ring — the comparison needs the race ring first');
      } else {
        const expected = race.map((n, lane) => n - lost.filter((b) => b.lane === lane).length);
        if (counts.some((n, lane) => n !== expected[lane])) {
          complaints.push(
            `the walk-past ring gives its lanes ${counts.join('/')} duck bars, but the race ring gives ` +
              `${race.join('/')} and the road rule accounts for ${lost.length} on this ring ` +
              `(expected ${expected.join('/')}) — a bar is missing for a reason the road rule does not explain`,
          );
        }
      }
    }

    const barWidth = 2 * BAR_HALF_SPAN_AT_PARK_SCALE * ring.scale;
    let closest = Infinity;
    let closestAt: readonly [number, number] = [0, 0];
    for (let i = 0; i < centres.length; i += 1) {
      for (let j = i + 1; j < centres.length; j += 1) {
        const d = centres[i]!.distanceTo(centres[j]!);
        if (d < closest) {
          closest = d;
          closestAt = [centres[i]!.x, centres[i]!.z];
        }
      }
    }
    if (closest < barWidth) {
      complaints.push(
        `two duck bars on the ${ring.label} ring stand ${closest.toFixed(2)} m apart near ` +
          `${fmt(closestAt)}, inside the ${barWidth.toFixed(2)} m a bar is wide — they intersect, ` +
          'which is the defect Jim reported',
      );
    }
  }
  return complaints;
};

/*
 * How much Sky Cruiser track may run without a support under it, in metres:
 * `CRUISER_MAX_UNSUPPORTED_SPAN`, owned by `src/world/coaster/pylons.ts`
 * because the pylon planner fills every gap down to it as it places (11 Dec
 * 2026). Not the planner's own attempt spacing (12 m), which would only prove
 * it agrees with itself. This is the span at which a track reads as floating
 * rather than carried, and it is deliberately generous: the route flies over
 * the castle, plots and paved paths, where a post is genuinely not allowed, so
 * long unsupported stretches are correct and expected. What it catches is the
 * defect actually found — a keep-out rule that banned nearly the whole park and
 * left four posts on a 217 m loop, whose longest gap was over 100 m.
 */

/**
 * ...and how much track there may be per pylon, averaged over the loop.
 *
 * The pair matters more than either alone. A single long gap is legitimate —
 * the route flies over the castle, the plots and the paved paths, and a post is
 * genuinely not allowed in any of them, so seed 18 spans 65 m in one go with
 * eleven pylons elsewhere and looks carried. What is not legitimate is the
 * defect actually found: **four** pylons on a 217 m loop, one per 54 m, which
 * this catches by more than a factor of two while leaving a route that simply
 * has one long crossing alone.
 */
const CRUISER_MAX_TRACK_PER_PYLON = 25;

/**
 * How far a point may sit from the paved network and still count as
 * "explained by the path", for {@link CRUISER_MAX_OPEN_UNSUPPORTED_SPAN}
 * below — the same 2.8 m `coaster/pylons.ts` itself keeps a pylon off paving
 * by (`PATH_CLEARANCE`). Not imported from there: this file measures the
 * built park, and a static import reaching `pylons.ts` → `paths.ts` →
 * `parkManifest.ts` would pin every seed here to whichever one runs first
 * (see this file's header). Kept in step by hand, the one place this rule
 * accepts that (issue #301's fix does not touch this figure, so it is not at
 * live risk of drifting quietly).
 */
const OPEN_SPAN_PATH_CLEARANCE = 2.8;

/**
 * How far a point may sit from a plot's edge and still count as "explained
 * by the plot" — `PLOT_SKIRT` from `coaster/pylons.ts`, kept in step for the
 * same reason as {@link OPEN_SPAN_PATH_CLEARANCE} above.
 */
const OPEN_SPAN_PLOT_SKIRT = 2.4;

/**
 * How low the built rail may stand above the terrain and still count as
 * "explained by the station dip" — `pylons.ts`'s own `MIN_PYLON_HEIGHT`,
 * kept in step for the same reason as {@link OPEN_SPAN_PATH_CLEARANCE} and
 * {@link OPEN_SPAN_PLOT_SKIRT} above.
 *
 * **Found on seed 18, 21 August 2026 (issue #312).** Every candidate this
 * check flagged as an unexplained 16 m gap turned out to sit over the
 * station's own boarding dip, where `planCruiserPylons` never even reaches
 * its foliage-clearing step — every attempted spot in that stretch was
 * refused for being *too low* (0.22-1.57 m of rail above the ground, against
 * a 1.4 m floor), the exact scenario `MIN_PYLON_HEIGHT`'s own comment names:
 * "it is exactly where the track is low ... that a child is most likely to
 * be walking beside it". No tree or bush was ever in play, so issue #301's
 * fix had nothing to do here — a low rail standing near the ground does not
 * read as floating, it reads as *grounded*, which is a third legitimate
 * reason for a gap, the same shape as standing over a plot or the paved
 * network. This check recognised only two of the three; the third is now
 * measured too, from {@link ParkFacts.cruiserRouteGroundClearance} — sampled
 * off the built loop and terrain, not re-derived from `pylons.ts`'s own
 * rule.
 */
const OPEN_SPAN_MIN_PYLON_HEIGHT = 1.4;

/**
 * **No unsupported span may run this far over plain open lawn**, in metres —
 * the second half of issue #301's fix, and the tighter counterpart to
 * `CRUISER_MAX_UNSUPPORTED_SPAN` above.
 *
 * That constant is deliberately loose because a long gap over the castle, a
 * plot, the paved network, or the station's own boarding dip is *correct* —
 * a post genuinely may not stand there, or would be clutter where a child is
 * walking. This one is not loose, because open lawn carries no such excuse: if
 * a candidate spot there was refused, the only thing that could have refused
 * it before this PR was a tree or a bush, and issue #301 is exactly Jim
 * finding one of those refusals live — a support-free stretch of track
 * running through a dense tree-and-bush cluster.
 *
 * **Measured, not targeted.** For every gap between two consecutive built
 * pylons, this walks the gap in 1 m steps and finds the longest run that sits
 * outside every plot's `boundingRadius + `{@link OPEN_SPAN_PLOT_SKIRT},
 * outside {@link OPEN_SPAN_PATH_CLEARANCE} of the paved network, and above
 * {@link OPEN_SPAN_MIN_PYLON_HEIGHT} of the terrain — the same three
 * exemptions `planCruiserPylons` itself is allowed to refuse a spot for —
 * then takes the worst such run anywhere on the loop. Measured against both
 * sides of #304, worst run per CI seed (canonical / 2 / 5 / 11 / 18):
 *
 * | | canonical | seed 2 | seed 5 | seed 11 | seed 18 |
 * |---|---|---|---|---|---|
 * | before #304 | 16 m | 15 m | 15 m | **17 m** | 15 m |
 * | after #304  | 15 m | 13 m | 12 m | 13 m | 14 m |
 *
 * 15 sits below the two seeds #304 actually fixed (canonical's 16, seed
 * 11's 17 — the shape of the gap Jim found, a genuinely tree-blocked spot
 * with nothing else standing in the way) and at or above every seed's
 * post-fix worst *at the time*. Seed 18 later measured 16 m against this same
 * 15 m ceiling with none of the three exemptions changed and no code
 * touching the generator or the route in between (issue #312) — the station
 * dip above is what moved it, not a regression, and adding that third
 * exemption is what a genuine, previously-unrecognised "explained" gap
 * deserves rather than a wider number. If a future, legitimate change to the
 * scatter or the route needs more than 15 m of unexplained open lawn between
 * two real supports, that is exactly the kind of seed swap CLAUDE.md asks
 * for, written down rather than silently widened.
 */
const CRUISER_MAX_OPEN_UNSUPPORTED_SPAN = 15;

/**
 * Distance from (x, z) to the nearest paved-path sample, less that sample's
 * own half-width — `paths.ts`'s own `distanceToPath`, recomputed from
 * {@link ParkFacts.pathEdges} rather than by importing `paths.ts`, which
 * reaches `parkManifest.ts` and would pin every seed in this suite to
 * whichever one runs first (see this file's header). `pathEdges[].points` is
 * the same drawn centre line at the same ~0.5 m sampling `distanceToPath`
 * itself scans, so this is the real network, not a re-derivation of it.
 */
function nearestPathClearance(facts: ParkFacts, x: number, z: number): number {
  let best = Infinity;
  for (const edge of facts.pathEdges) {
    for (const [px, pz] of edge.points) {
      const d = Math.hypot(x - px, z - pz) - edge.halfWidth;
      if (d < best) best = d;
    }
  }
  return best;
}

/**
 * **The Sky Cruiser stands on something.**
 *
 * There was no invariant of any kind on this ride's supports — the pylon mesh
 * did not even have a name — which is how it came to be flying on four posts
 * with nothing saying so. The slide has `theGinormousSlideStandsOnSomething`;
 * this is the same claim for the cruiser.
 */
const railScratch = new Vector3();

const skyCruiserStandsOnItsOwnSupports: Invariant = (facts) => {
  const complaints: string[] = [];
  const coaster = facts.world.coaster;
  const pylons = coaster.group.getObjectByName('skyCruiser:pylons');
  if (!(pylons instanceof InstancedMesh)) {
    return ['the Sky Cruiser has no named pylon mesh in the built scene to measure'];
  }
  if (pylons.count === 0) {
    return ['the Sky Cruiser built no supports at all — the whole ride is in the air'];
  }

  const point = new Vector3();
  const ats: number[] = [];
  let worstReach = 0;
  let worstAt: readonly [number, number] = [0, 0];

  if (facts.cruiserPylonTops.length !== pylons.count) {
    complaints.push(
      `${facts.cruiserPylonTops.length} Sky Cruiser pylon tops were measured off the built scene ` +
        `but ${pylons.count} pylons are drawn — this clause is not describing the posts in the park`,
    );
  }
  // Each top as drawn, **unleant back into the flat frame `coaster.route` is
  // solved in** — `facts.cruiserPylonTops` owns that mapping. See its docblock:
  // read raw, a leaning post is several metres from its own plan by
  // construction, which is the lean and not a fault.
  for (const flatTop of facts.cruiserPylonTops) {
    const top = new Vector3(flatTop.x, flatTop.y, flatTop.z);

    // Its top is under the track, not under fresh air. `nearestPoint` is the
    // route's own answer, so this is the built post against the built route.
    const on = coaster.route.nearestPoint(top.x, top.z);
    const reach = Math.hypot(on.x - top.x, on.z - top.z);
    if (reach > worstReach) {
      worstReach = reach;
      worstAt = [top.x, top.z];
    }

    // Where along the loop it carries, for the gap measurement below.
    let best = 0;
    let bestD = Infinity;
    for (let d = 0; d < coaster.route.length; d += 1) {
      coaster.route.pointAt(d, point);
      const dd = Math.hypot(point.x - top.x, point.z - top.z);
      if (dd < bestD) {
        bestD = dd;
        best = d;
      }
    }
    ats.push(best);
  }

  // A "is the foot on the terrain" assertion deliberately does not live here:
  // `terrainHeight` reaches `parkManifest` through `boundary.ts`, and a static
  // import of it into this file would fix the park's seed before the harness
  // sets it — the 76-silent-skips failure. `parkFacts.ts` reaches terrain
  // through a dynamic `await import` for exactly that reason, and an invariant
  // is synchronous. The planner takes each foot straight from `terrainHeight`
  // anyway; what was never measured, and is measured below, is whether the
  // posts exist and reach the track.
  if (worstReach > 1.5) {
    complaints.push(
      `a Sky Cruiser pylon at ${fmt(worstAt)} tops out ${worstReach.toFixed(2)} m from the route it ` +
        'is meant to be holding up',
    );
  }

  ats.sort((a, b) => a - b);
  let longest = 0;
  let longestAt = 0;
  for (let i = 0; i < ats.length; i += 1) {
    const next = i + 1 < ats.length ? ats[i + 1]! : ats[0]! + coaster.route.length;
    const gap = next - ats[i]!;
    if (gap > longest) {
      longest = gap;
      longestAt = ats[i]!;
    }
  }
  // Track over ground a pylon could never stand on — the railway corridor,
  // the paving, a plot, or a stretch too low to need a post — cannot fairly
  // demand a pylon of its own, so it is discounted from the per-pylon
  // average, using exactly the same legitimacy set the open-span rule below
  // measures with (2026-08-23: a re-rolled seed 2 flew 200.3 m of loop with
  // long stretches over the railway and the statue ring's paving, and the
  // raw average condemned a ride whose every OPEN stretch was carried fine).
  let exemptLength = 0;
  {
    const groundClearanceHere = facts.cruiserRouteGroundClearance;
    for (let d = 0; d < Math.floor(coaster.route.length); d += 1) {
      coaster.route.pointAt(d, point);
      const overPlot = facts.plots.some(
        (plot) =>
          Math.hypot(point.x - plot.x, point.z - plot.z) < plot.boundingRadius + OPEN_SPAN_PLOT_SKIRT,
      );
      const overPath = !overPlot && nearestPathClearance(facts, point.x, point.z) < OPEN_SPAN_PATH_CLEARANCE;
      const overRail = (() => {
        if (overPlot || overPath) return false;
        const trainRoute = facts.world.train.route;
        trainRoute.pointAt(trainRoute.distanceNear(point.x, point.z), railScratch);
        return Math.hypot(railScratch.x - point.x, railScratch.z - point.z) < 5.5;
      })();
      const tooLow =
        !overPlot &&
        !overPath &&
        !overRail &&
        (groundClearanceHere[
          ((d % groundClearanceHere.length) + groundClearanceHere.length) % groundClearanceHere.length
        ] ?? Infinity) < OPEN_SPAN_MIN_PYLON_HEIGHT;
      if (overPlot || overPath || overRail || tooLow) exemptLength += 1;
    }
  }
  const demandingLength = coaster.route.length - exemptLength;
  const trackPerPylon = demandingLength / pylons.count;
  if (trackPerPylon > CRUISER_MAX_TRACK_PER_PYLON) {
    complaints.push(
      `the Sky Cruiser carries ${demandingLength.toFixed(1)} m of pylon-demanding track ` +
        `(${coaster.route.length.toFixed(1)} m loop, ${exemptLength.toFixed(1)} m over ` +
        `rail/paving/plots/low ground) on ${pylons.count} pylons — one every ` +
        `${trackPerPylon.toFixed(1)} m, over the ` +
        `${CRUISER_MAX_TRACK_PER_PYLON} m that reads as a ride standing on something. This is the ` +
        'shape of the four-pylons-on-217-m defect.',
    );
  }
  if (longest > CRUISER_MAX_UNSUPPORTED_SPAN) {
    complaints.push(
      `the Sky Cruiser runs ${longest.toFixed(1)} m without a support, from ${longestAt.toFixed(1)} m ` +
        `along its ${coaster.route.length.toFixed(1)} m loop — over the ` +
        `${CRUISER_MAX_UNSUPPORTED_SPAN} m a track may span and still look carried. It has ` +
        `${pylons.count} pylons in total.`,
    );
  }

  // --- issue #301 (and #312): a gap over plain lawn has no excuse ----------
  //
  // Walks every gap between consecutive built pylons (the same `ats`, already
  // sorted above) and finds the longest run, anywhere on the loop, that is
  // neither over a plot, near the paved network, nor low enough over the
  // ground to be the station's own boarding dip — see
  // {@link CRUISER_MAX_OPEN_UNSUPPORTED_SPAN}'s own comment for why that is
  // the one shape of gap this ride cannot legitimately have.
  const groundClearance = facts.cruiserRouteGroundClearance;
  let worstOpen = 0;
  let worstOpenAt = 0;
  for (let i = 0; i < ats.length; i += 1) {
    const start = ats[i]!;
    const end = i + 1 < ats.length ? ats[i + 1]! : ats[0]! + coaster.route.length;
    let contig = 0;
    let contigStart = start;
    for (let d = start; d < end; d += 1) {
      coaster.route.pointAt(d % coaster.route.length, point);
      const overPlot = facts.plots.some(
        (plot) =>
          Math.hypot(point.x - plot.x, point.z - plot.z) < plot.boundingRadius + OPEN_SPAN_PLOT_SKIRT,
      );
      const overPath = !overPlot && nearestPathClearance(facts, point.x, point.z) < OPEN_SPAN_PATH_CLEARANCE;
      // Over the railway corridor — a fourth legitimate reason, measured
      // off the solved loop (2026-08-23, canonical seed re-rolled by the
      // statue-ring layout rule: the cruiser paralleled the railway for a
      // 16 m stretch, and a pylon can no more stand on the track and its
      // fence box than it can stand on paving). `RAIL_CORRIDOR_CLEARANCE`
      // is the same "how far must a structure stand off the rail" answer
      // the pylon search itself lives by (its foot plus that clearance).
      const overRail = (() => {
        if (overPlot || overPath) return false;
        const trainRoute = facts.world.train.route;
        trainRoute.pointAt(trainRoute.distanceNear(point.x, point.z), railScratch);
        return Math.hypot(railScratch.x - point.x, railScratch.z - point.z) < 5.5;
      })();
      // `d` is always a whole number of metres here (both `ats` and this
      // loop's own step are integers), so this is an exact lookup into
      // `cruiserRouteGroundClearance`'s own 1 m sampling — not a re-derivation
      // of `pylons.ts`'s rule, a read of the built loop against the built
      // terrain (see that field's own comment).
      const tooLowToNeedAPost =
        !overPlot &&
        !overPath &&
        (groundClearance[((d % groundClearance.length) + groundClearance.length) % groundClearance.length] ??
          Infinity) < OPEN_SPAN_MIN_PYLON_HEIGHT;
      if (overPlot || overPath || overRail || tooLowToNeedAPost) {
        contig = 0;
        continue;
      }
      if (contig === 0) contigStart = d;
      contig += 1;
      if (contig > worstOpen) {
        worstOpen = contig;
        worstOpenAt = contigStart;
      }
    }
  }
  if (worstOpen > CRUISER_MAX_OPEN_UNSUPPORTED_SPAN) {
    complaints.push(
      `the Sky Cruiser runs ${worstOpen.toFixed(1)} m without a support over plain open lawn, from ` +
        `${worstOpenAt.toFixed(1)} m along its ${coaster.route.length.toFixed(1)} m loop — clear of every ` +
        `plot and the paved network, so nothing legitimately explains the gap. Over the ` +
        `${CRUISER_MAX_OPEN_UNSUPPORTED_SPAN} m open ground may span unsupported (issue #301: the search ` +
        'should have felled whatever foliage was refusing a spot here rather than skip it).',
    );
  }

  return complaints;
};

/**
 * **The park really is twice the park** — the missing half of #115, added
 * with issue #241. `generateParkBoundary` is handed a target area and solves
 * an outline that hits it in closed form, and for a year of Augusts nothing
 * compared the two: the park was 2x by intention and unmeasured by result.
 * The tolerance is generous against the construction (the sampled polygon
 * differs from the analytic curve by ~0.001%) precisely so that a failure
 * here can only ever mean the construction itself broke.
 */
const parkAreaIsWhatWasAsked: Invariant = (facts) => {
  const drift = Math.abs(facts.boundary.area - facts.boundaryTargetArea) / facts.boundaryTargetArea;
  if (drift < 0.01) return [];
  return [
    `the built boundary encloses ${facts.boundary.area.toFixed(0)} m2 against a target of ` +
      `${facts.boundaryTargetArea.toFixed(0)} m2 — ${(drift * 100).toFixed(2)}% off, over the 1% tolerance`,
  ];
};

/**
 * **Every plot stands wholly inside the park's edge**, with a walkable lane
 * to spare — the constraint that replaced `PLOT_EXTENT_LIMIT = 52` (issue
 * #241), measured on what was built: the solver promises 2.5 m of lane, and
 * this asserts the game's own minimum ({@link WALKABLE_GAP}) so the check
 * only fires when a child genuinely cannot squeeze round the outside.
 */
const plotsStayInsideTheBoundary: Invariant = (facts) => {
  const outside: string[] = [];
  for (const plot of facts.plots) {
    const lane = facts.boundary.distanceToEdge(plot.x, plot.z) - plot.boundingRadius;
    if (lane < WALKABLE_GAP) {
      outside.push(`${plot.id} leaves only ${lane.toFixed(2)} m of lane to the park's edge`);
    }
  }
  return outside;
};

/**
 * **The attractions use the park that exists** — issue #241's whole point,
 * measured as coverage: no walkable point of the park may be desolate, i.e.
 * further from every attraction than half the park's largest span. On the
 * pre-#241 layouts this fails resoundingly (the plots huddled inside the old
 * 52 m circle while the boundary bulged to 100+), which is how the threshold
 * was chosen: the worst desolate distance across the five CI seeds AFTER the
 * spread is 52-61 m; before it, 70-90. 66 splits the two populations with
 * headroom on the honest side, and it is derived from the boundary the seed
 * actually built rather than hand-tuned per seed.
 */
const attractionsUseTheWholePark: Invariant = (facts) => {
  let worst = 0;
  let worstAt: readonly [number, number] = [0, 0];
  for (let x = Math.ceil(facts.boundary.extent.minX); x <= facts.boundary.extent.maxX; x += 4) {
    for (let z = Math.ceil(facts.boundary.extent.minZ); z <= facts.boundary.extent.maxZ; z += 4) {
      if (facts.boundary.distanceToEdge(x, z) < 4) continue;
      let nearest = Infinity;
      for (const plot of facts.plots) {
        const d = Math.hypot(x - plot.x, z - plot.z) - plot.boundingRadius;
        if (d < nearest) nearest = d;
      }
      if (nearest > worst) {
        worst = nearest;
        worstAt = [x, z];
      }
    }
  }
  if (worst < 66) return [];
  return [
    `the lawn at (${worstAt[0]}, ${worstAt[1]}) is ${worst.toFixed(1)} m from the nearest ` +
      'attraction — the park has a desolate quarter, which is what #241 exists to prevent',
  ];
};

/**
 * **The Land Hotel stands close to the castle** — Eleri's requirement,
 * verbatim from issue #236, measured on the built layout. 45 m centre to
 * centre is the widest that still reads as "next to" against the castle's
 * own 19 m bulk: the doormats end up a short walk apart on every seed.
 */
const hotelIsCloseToTheCastle: Invariant = (facts) => {
  const hotel = facts.plots.find((plot) => plot.id === 'hotel');
  const castle = facts.plots.find((plot) => plot.id === 'building');
  if (!hotel) return ['the layout placed no hotel at all'];
  if (!castle) return ['the layout placed no castle at all'];
  const gap = Math.hypot(hotel.x - castle.x, hotel.z - castle.z);
  if (gap < 45) return [];
  return [`the hotel stands ${gap.toFixed(1)} m from the castle — Eleri asked for close`];
};

/**
 * **No two tap targets in the park sit inside a finger of each other, unless
 * they do the same thing** — the tap-spacing rule (`world/tapSpacing.ts`;
 * Jim, live play on a phone, 8 Aug 2026, after a window zone ate every tap
 * aimed at a hotel door). The hotel's fixed rooms are measured by
 * `check:tap-spacing`; this covers what *moves with the seed* — the stalls,
 * the solved train's platforms, and the seeded flower meadow, which keeps its
 * pickable blooms out of both (`Flowers.insideAnyTapKeepOut`).
 *
 * Measured on the built world's own zone list, exactly what a tap is tested
 * against — never on the scatter rules. Same-verb pairs (two flowers, two
 * chairs) are ambiguity without harm and are not complaints.
 *
 * Proven red by disabling the flower keep-out: the canonical seed grew
 * flower 111 within 0.59 m of the water-fight stall's pick edge.
 */
const tapTargetsKeepTheirDistance: Invariant = (facts) => {
  const complaints: string[] = [];
  const zones = facts.world.interactZones();
  for (let a = 0; a < zones.length; a += 1) {
    for (let b = a + 1; b < zones.length; b += 1) {
      const one = zones[a]!;
      const two = zones[b]!;
      if (!sameStorey(one.y, two.y)) continue;
      if (!differentActions(one, two)) continue;
      const separation = zoneSeparation(one, two);
      if (separation >= TAP_FINGER_METRES) continue;
      complaints.push(
        `'${one.id}' and '${two.id}' sit ${Math.max(0, separation).toFixed(2)} m apart beyond ` +
          `the bigger pick radius — a tap aimed at one does the other ` +
          `(rule: ${TAP_FINGER_METRES.toFixed(2)} m, world/tapSpacing.ts)`,
      );
    }
  }
  // …and the walk-through doorways: nothing may eat a tap aimed at a door.
  const reptileFront = facts.world.reptileHouse.doorBands()[0];
  const libraryFront = facts.world.library.doorBands()[0];
  const arcadeFront = facts.world.arcade.doorBands()[0];
  const bands = [
    facts.world.hotel.towerDoorBand(),
    ...facts.world.building.doorBands(),
    ...(reptileFront ? [reptileFront] : []),
    ...(libraryFront ? [libraryFront] : []),
    ...(arcadeFront ? [arcadeFront] : []),
    ...facts.world.planetarium.doorBands().slice(0, 1),
    ...facts.world.penguinHouse.doorBands().slice(0, 1),
  ];
  for (const zone of zones) {
    for (const band of bands) {
      if (band.ownZoneId === zone.id) continue;
      if (!sameStorey(zone.y, band.y)) continue;
      const clearance = zoneBandClearance(zone, band);
      if (clearance >= TAP_FINGER_METRES) continue;
      complaints.push(
        `'${zone.id}' sits ${clearance.toFixed(2)} m clear of ${band.what} — ` +
          `a tap aimed at the door selects it instead (rule: ${TAP_FINGER_METRES.toFixed(2)} m)`,
      );
    }
  }
  return complaints;
};

/**
 * **The arrival reaches its end, and the controls change hands.**
 *
 * Jim, playing the deployed game, 9 August 2026: *"the cat bus never reached
 * its destination due to there being a cone shaped object in the middle of the
 * road."*
 *
 * A whole feature shipped, and then failed on the first thing a player ever
 * sees, with a dozen checks green over it. Every one of them measured a
 * *property* of the sequence — the 45-degree aisle pan, the composition
 * percentages, the glazing line, twelve seated children, byte-identical parks,
 * the skip offered in both directions — and **not one asked whether the ride
 * finishes.** Both existing director checks reach `readyToHandOver === true` by
 * hand-calling `noteParkReady()` and `noteWarmupReady()` on a bare
 * `JourneyDirector` wired to no scene, no world and no player, which proves
 * three booleans AND together correctly and nothing else at all.
 *
 * This is the assertion whose absence let that happen: the sequence runs, and
 * it ends. See `parkFacts.ts`'s `runTheArrival` for what is real in the run
 * (the director, the journey, the shader queue over this seed's own park scene,
 * the ordering) and the one thing that is not (`renderer.compile` needs a GPU).
 *
 * **Both runs matter.** The overrun — generation outlasting the ride — is a
 * legitimate wait, and `JourneyDirector.overrunning`'s own doc says it is
 * "never true today", which is precisely the kind of claim that needs a run
 * rather than a comment. A bus that idles at the gate for ever is what a stuck
 * child actually experiences.
 */
const theArrivalReachesItsEnd: Invariant = (facts) => {
  const fouls: string[] = [];
  for (const run of [facts.arrivalRuns.onTime, facts.arrivalRuns.overrun]) {
    if (!run.handedOver) {
      fouls.push(
        `the arrival never ended — ${run.what}. It ran ${run.seconds.toFixed(1)} s ` +
          `(${run.frames} frames) to the ${run.ceilingSeconds} s ceiling without ` +
          `\`readyToHandOver\` ever coming true, so the bus idles and the park never ` +
          `takes the screen. Director at the end: ${run.finalState}`,
      );
      continue;
    }
    // A hand-over that fires before the ride has run is not the sequence
    // ending, it is the sequence being skipped — and it would pass a bare
    // "did it finish" question while putting a child in the park mid-shot.
    if (run.handOverSeconds < run.rideSeconds - 1e-6) {
      fouls.push(
        `the arrival ended early at ${run.handOverSeconds.toFixed(2)} s, before the ` +
          `${run.rideSeconds} s ride was over — ${run.what}`,
      );
    }
    // The skip is the child's own way out, and it is the only one she has
    // while the bus is waiting. If it is never offered, an overrun is a trap.
    if (run.skipOfferedSeconds < 0) {
      fouls.push(
        `the arrival ended, but the skip was never offered along the way — ${run.what}. ` +
          `A run that can only end by itself has no way out when it cannot.`,
      );
    }
  }
  return fouls;
};

/**
 * **Nothing stands in the road the cat bus drives up to the park on.**
 *
 * The other half of the same bug. `BusJourney.buildParkAhead` scattered the
 * silhouettes that stand over the park's wall across `x = (rng() - 0.5) * 120`
 * with nothing excluding the carriageway, while `journey-road` runs seventy
 * metres *past* the gate — so a six-metre `ConeGeometry` rooftop stood at
 * `x = -1.46, z = -258.7`, filling the arch. That is the cone Jim saw, and the
 * road ran straight at it for the whole approach.
 *
 * Nothing collides on the journey — the bus's `z` is arithmetic off the ride
 * clock — so this is not a guard against the bus being *stopped*. It is a guard
 * against the lane telling a child something that is not true: that the road
 * she is watching goes nowhere.
 *
 * **The threshold is the game's**, `road.ts`'s `ROAD_HALF_WIDTH`, which is
 * derived from the bus's own width — not `BusJourney`'s `PARK_AHEAD_CLEAR`,
 * which is what the generator aims for. Measuring against the generator's own
 * target would make this a tautology; measuring against the road leaves the
 * 1.6 m of headroom that says the fix has room rather than sitting on the line.
 */
const nothingStandsInTheLanesCarriageway: Invariant = (facts) => {
  return facts.laneCarriageway.map(
    (hit) =>
      `\`${hit.node}\`${hit.instance >= 0 ? ` #${hit.instance}` : ''} stands in the journey ` +
      `lane's carriageway: it reaches ${hit.reach.toFixed(2)} m inside the road edge, at ` +
      `x=${hit.x.toFixed(2)} y=${hit.y.toFixed(2)} z=${hit.z.toFixed(1)}. The road is ` +
      `${(facts.laneRoadHalfWidth * 2).toFixed(2)} m wide and the bus drives down the middle of it.`,
  );
};

/**
 * **The lane's furniture** — the things beside the road that are deliberately
 * not trees, and are therefore allowed not to be built from the park's trees.
 *
 * An allow-list rather than a shape test, and that is the point: adding a new
 * population to the lane goes red until whoever added it either builds it out
 * of `world/treeModel.ts` or comes here and says, in one line, what it is. The
 * pink cones would have had to be declared *"54 rooftop silhouettes"* in
 * writing, next to a road they were standing in.
 *
 * Kept deliberately short. Everything here is a thing that genuinely cannot be
 * a tree.
 */
const LANE_FURNITURE = new Map<string, string>([
  ['journey-road', 'the carriageway itself'],
  ['journey-ground', 'the hills the lane is painted on'],
  ['journey-hedge', 'blobs hugging the kerb, close enough to sell the speed'],
  ['journey-park-wall', "the park's boundary masonry, seen from outside"],
  ['journey-park-gate', 'the arch the road goes through'],
]);

/**
 * **Nothing grows in the lane but the park's own trees.**
 *
 * Jim, 9 August 2026, on the deployed game: *"Can we just remove these mystery
 * items? Use the actual tree models same as the game uses by the side of the
 * road but not on it."*
 *
 * The lane had been growing lookalikes — a cylinder under one
 * `IcosahedronGeometry(1, 1)` ball — beside a population of pink
 * `ConeGeometry` "rooftops" that no player could identify. Both are gone; the
 * lane now plants `world/treeModel.ts`'s trees, the same objects the park's own
 * lawn plants.
 *
 * **This asks about identity, not shape**, and the distinction is the whole
 * value of the check. A hand-built copy of a lollipop tree could be
 * pixel-identical and would still fail here, because what goes wrong with a
 * copy is never how it looks on the day it is written — it is that the original
 * moves on and the copy does not. `FOLIAGE_GEOMETRY`'s three `BufferGeometry`
 * objects are shared by reference, so "is this the park's tree?" has an exact
 * answer and no threshold to argue about.
 *
 * It is also a **no-mystery-items** guard, which is the other half of what Jim
 * asked for: anything drawn in the lane that is neither one of the park's trees
 * nor declared in {@link LANE_FURNITURE} is a foul. A new unexplained shape
 * beside the first road a child ever sees now fails the build instead of
 * reaching production and being mistaken for a traffic cone.
 */
const nothingGrowsInTheLaneButTheParksOwnTrees: Invariant = (facts) => {
  const fouls: string[] = [];

  for (const thing of facts.laneGreenery) {
    if (thing.parkTreeGeometry !== null) continue;
    // *Any* named ancestor being declared is enough — see `populations` in
    // `parkFacts.ts`. An authored asset names its own parts, so the declared
    // name is often one level out from the mesh that draws.
    if (thing.populations.some((name) => LANE_FURNITURE.has(name))) continue;
    fouls.push(
      `\`${thing.population}\`${thing.node && thing.node !== thing.population ? ` (${thing.node})` : ''} ` +
        `draws ${thing.instances} instance(s) of a \`${thing.geometryType}\` that is not one of the ` +
        `park's own tree shapes. Either plant it with \`rollTree\` from ` +
        `\`world/treeModel.ts\`, so it stays the same tree the park grows, or add it to ` +
        `LANE_FURNITURE saying what it is. A shape a player cannot name, beside the first ` +
        `road she ever sees, is how the pink cones happened.`,
    );
  }

  // The other direction: the lane must actually *be* planted. Without this the
  // check above passes triumphantly on a lane with no trees in it at all —
  // "every tree is the park's own" is trivially true of no trees, which is
  // exactly the shape of green-because-incapable-of-failing this repo keeps
  // being bitten by.
  const planted = facts.laneGreenery
    .filter((thing) => thing.parkTreeGeometry !== null)
    .reduce((total, thing) => total + thing.instances, 0);
  if (planted < 500) {
    fouls.push(
      `the journey lane draws only ${planted} park-tree instances. The verges and the ` +
        `woodland behind the park wall together stand up about 1450 on the canonical seed, ` +
        `so this means the planting has largely stopped happening.`,
    );
  }

  return fouls;
};

/**
 * **The ground really is the sphere the constant claims, and the park fits on
 * it (#511).**
 *
 * **What this asserts, and what it only reports — read this before trusting a
 * green run.**
 *
 * It used to hold `GROUND_SPHERE_RADIUS` and `BUS_MAX_GRADE` to each other: a
 * 10% ceiling on the ground's gradient as far out as the park reaches. That
 * ceiling is **retired** (Overseer's ruling, 14 September 2026) — it existed to
 * guarantee the cat bus could drive the whole 117 m of its road, and Jim has
 * ruled it need not: *"showing the bus coming in a couple meters is fine and
 * good."* What honouring it would cost is **computed and printed on every run**
 * (`planetForBusGrade` below, from the kerb's measured reach) rather than typed
 * here, because the figure this docblock used to carry — 2460 m — was derived
 * from a 245 m park that no longer exists and went on being printed as fact.
 *
 * So there is **no gradient assertion here any more**, on the park or on the
 * road. Both are measured a metre at a time and **printed on every run**,
 * passing or failing, to `process.stderr`. If you want a ceiling back, add it
 * with the measurement beside it.
 *
 * The clauses that still foul:
 *
 * 1. **The drawn ground is that sphere.** Sampled against the exact cap, so a
 *    terrain that quietly stopped being spherical — a rim creeping back, a
 *    tuned fudge — fails here.
 * 2. **Everything drawn outdoors is on the planet.** Not the park's outline
 *    (`boundary.maxRadius`): the treeline, the Rail Race ring and the road
 *    kerb all stand well past it. Every vertex of every outdoor object in the
 *    built scene is measured (`ParkFacts.drawnReach`, interiors excluded by
 *    root), and any at or past the equator fouls — the Rail Race ring is
 *    exactly what ran off the planet at the 2.3355x scale. What it covers is
 *    printed on every run.
 *
 * **And the gradient it reports is `tan θ`, not `d / R`.** `d / R` is `sin θ`.
 * It under-reports everywhere and **cannot exceed 100%**, so when the park
 * (at the retired 2.3355x scale) reached 245 m on a 220 m planet — 25 m past the equator, standing on the
 * clamp where there is no ground at all — it reported a plausible-looking
 * `111.36%`. A measure that cannot exceed 100% is a measure that cannot report
 * the thing it exists for. `gradientAtParkRadius` in `core/constants.ts` is the
 * real form and returns `Infinity` past the equator, which is the honest answer.
 *
 * `terrainHeight` is imported statically. The ground depends on the seed
 * (`hills.ts`), but only when it is **asked**: importing it reads no seed and
 * loads no `parkManifest`, and the park's plan shapes it before any invariant
 * runs, so this pins nothing (CLAUDE.md's 76-silent-skips trap).
 */
const theGroundIsTheSphereItClaimsToBe: Invariant = (facts) => {
  const fouls: string[] = [];
  const reach = facts.boundary.maxRadius;
  if (!Number.isFinite(reach) || reach <= 0) {
    return [
      `the park boundary reports maxRadius ${reach}, so there is no extent to ` +
        'sample the ground over and both clauses below would pass vacuously',
    ];
  }

  // Sample on several bearings: a cap is the same on all of them, and a fault
  // that is only on one bearing is exactly what a single ray would miss.
  const bearings = 12;
  let worstShapeError = 0;
  let worstGrade = 0;
  let worstGradeAt = 0;
  for (let b = 0; b < bearings; b += 1) {
    const angle = (b / bearings) * Math.PI * 2;
    for (let d = 5; d <= reach; d += 5) {
      const x = Math.cos(angle) * d;
      const z = Math.sin(angle) * d;
      // The hills ride on top of the cap: how far the ground stands from it,
      // out from the planet's middle.
      const shapeError = Math.abs(overBall(groundPointAt(x, z)));
      if (shapeError > worstShapeError) worstShapeError = shapeError;
      // `tan θ`, via the one owner of it. NOT `d / GROUND_SPHERE_RADIUS`, which
      // is `sin θ` and saturates at 100% exactly where the ground goes vertical.
      const grade = gradientAtParkRadius(d);
      if (grade > worstGrade) {
        worstGrade = grade;
        worstGradeAt = d;
      }
    }
  }

  // The hills' own bound is the honest tolerance for clause 1.
  const undulation = HILL_MAX;
  if (worstShapeError > undulation) {
    fouls.push(
      `the drawn ground departs from its own spherical cap by ${worstShapeError.toFixed(2)} m, ` +
        `past the ${undulation.toFixed(2)} m the hills may stand — the terrain ` +
        'has stopped being the sphere GROUND_SPHERE_RADIUS says it is, so the gradient clause ' +
        'below is measuring something else',
    );
  }
  // **The park must at least be ON its planet.** The gradient ceiling is
  // retired, but "past the equator" is not a steep slope — it is no ground: the
  // cap has curved through vertical and `terrainHeight`'s `Math.max(0, ...)`
  // guard clamps the whole outer annulus to a flat plane at `y = -R`. Furniture
  // out there stands on the clamp. That is the one thing this still refuses,
  // and it is a fact about the park rather than a budget about the bus.
  // **This is a limit of the terrain FORMULATION, not of the sphere.**
  //
  // Jim, 14 September 2026: *"it also should be possible to make the park any
  // size so long as it doesn't touch its opposite side by wrapping around the
  // sphere - no artificial limit please"*, and *"a sphere has no edge, the
  // worst is that it would touch its own opposite side."* He is right, and the
  // true bound is the antipode at pi*R (691 m on R = 220), not the equator at
  // pi*R/2 (345.6 m) — so what is refused below is **exactly half the planet**
  // that a sphere would happily carry.
  //
  // It is still refused, because `terrain.ts` cannot draw it. `terrainHeight`
  // is written as a height above a plane, so past `d = R` no vertical column
  // meets the sphere at all and `Math.max(0, R² - d²)` maps **the entire far
  // half of the planet onto one point**: every `d >= R` reports height -R and a
  // horizontal up. Measured, on this branch:
  //
  //     d=219    capHeight=-199.048   up=(0.9955, 0.0952, 0)
  //     d=220    capHeight=-220.000   up=(1.0000, 0.0000, 0)
  //     d=5000   capHeight=-220.000   up=(1.0000, 0.0000, 0)
  //
  // So a park out there would be laid on the clamp whatever this clause said,
  // and permitting it would be an assertion reporting success about something
  // the renderer cannot draw.
  //
  // **The fix is to move the ground onto the core's representation** — a radius
  // as a function of direction, which `src/world/geo/` already holds and which
  // has no singularity anywhere on the planet — and only then to re-cut this
  // clause to what is actually true: the park may not wrap round to meet
  // itself, i.e. geodesic radius < pi*R. `NOTE-sizing-terrain-onto-geo.md` on
  // this branch sizes that work. Until it lands, this bound is honest about
  // being the formulation's and not the sphere's.
  // Asked of what is DRAWN, not of the outline: the outline is the smallest
  // thing out there. `reach` stays the radial sweep's extent above. The one
  // drawn thing left out is the countryside past the park (`farScenery.ts`),
  // which is the rest of the planet and does not use the column past the
  // equator — see `DrawnReachFact.countrysideRoot`; the note below says so.
  const drawn = facts.drawnReach;
  if (drawn.vertices === 0) {
    fouls.push(
      `seed ${facts.seed}: drawnReach walked 0 vertices, so whether the park is on its planet ` +
        'was not measured at all and the clause below would pass vacuously',
    );
  }
  const onPlanet = [
    ['the park outline', reach, 'boundary.maxRadius'],
    ['the furthest drawn outdoor vertex', drawn.radius, drawn.furthest],
  ] as const;
  for (const [what, d, where] of onPlanet) {
    if (d < GROUND_SPHERE_RADIUS) continue;
    fouls.push(
      `${what} reaches ${d.toFixed(1)} m on a ${GROUND_SPHERE_RADIUS} m planet — ` +
        `${(d - GROUND_SPHERE_RADIUS).toFixed(1)} m past the equator (${where}). This is a limit of ` +
        "terrain.ts's FORMULATION, not of the sphere: `terrainHeight` is a height above a " +
        'plane, so past d = R no column meets the sphere and the whole far half of the planet ' +
        `maps to one point (height -R, horizontal up). A sphere would carry a park out to the ` +
        `antipode at ${(Math.PI * GROUND_SPHERE_RADIUS).toFixed(0)} m of walking; this refuses ` +
        'everything past half of it. Fix by moving the ground onto a radius-of-direction ' +
        '(see NOTE-sizing-terrain-onto-geo.md), not by shrinking the park to suit the formula',
    );
  }

  // --- the bus's own arc, which is mostly outside the boundary above --------
  //
  // **This clause exists because a comment promised it and nothing delivered
  // it.** `BUS_MAX_GRADE`'s doc in `core/constants.ts` said *"`invariants.ts`
  // walks the bus's own arc on the built park and asserts the real gradient
  // under it stays inside this"*. It did not: the sweep above is radial, it
  // stops at `facts.boundary.maxRadius`, and it printed — correctly — that it
  // asserted nothing beyond the boundary, *which is where the road and the bus
  // actually are*. So the one place the budget is spent was the one place
  // nothing measured it, and the constant's own doc said otherwise. That is
  // CLAUDE.md's "two definitions of one thing kept in step by hand" with the
  // second definition being a sentence.
  //
  // It is also where the retired budget was spent: `BUS_MAX_GRADE` was sized
  // against the drawn road's full reach. `GROUND_SPHERE_RADIUS` is no longer
  // derived from it (it is a look, chosen by eye — see its docblock), so the
  // road's reach is used below only to print what honouring 10% would cost.
  //
  // **The grade is measured between consecutive points on the drawn road**, not
  // computed as `d / GROUND_SPHERE_RADIUS`. The latter is the sphere's own
  // formula and would pass by restating the model; this asks the built terrain
  // how far it actually falls from one metre of road to the next, so the rolling
  // sine waves that ride on top of the cap are included — they are ground the
  // bus really drives over.
  const ROAD_GRADE_STEP = 1;
  let worstRoadGrade = 0;
  let worstRoadGradeAt = { x: 0, z: 0 };
  let roadMetresWalked = 0;
  let roadReach = 0;
  // **The kerb only — the ground the bus actually drives on.**
  //
  // `roadCorridor.segments` also carries the ~5 m gateway approach, the run
  // from the kerb in through the arch. A child walks that; the bus never does
  // (it stops outside the wall — #195). Including it made this clause harmlessly
  // stricter, but a foul landing there would have been *mis-worded*: it would
  // have said "the cat bus drives a slope steeper than anybody agreed" about
  // ground no bus has ever been on, and `BUS_MAX_GRADE` is a bus budget. A
  // measurement is only as good as the sentence it will print when it fails.
  const busDrives = facts.roadCorridor.segments.filter(
    (segment) => segment.name === 'entrance-road-kerb',
  );
  for (const segment of busDrives) {
    const runLength = Math.hypot(segment.to.x - segment.from.x, segment.to.z - segment.from.z);
    if (runLength < 1e-6) continue;
    const steps = Math.max(1, Math.ceil(runLength / ROAD_GRADE_STEP));
    let previous: { x: number; z: number; y: number } | null = null;
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const x = segment.from.x + (segment.to.x - segment.from.x) * t;
      const z = segment.from.z + (segment.to.z - segment.from.z) * t;
      const y = terrainHeight(x, z);
      roadReach = Math.max(roadReach, Math.hypot(x, z));
      if (previous) {
        const run = Math.hypot(x - previous.x, z - previous.z);
        roadMetresWalked += run;
        const grade = run < 1e-6 ? 0 : Math.abs(y - previous.y) / run;
        if (grade > worstRoadGrade) {
          worstRoadGrade = grade;
          worstRoadGradeAt = { x, z };
        }
      }
      previous = { x, z, y };
    }
  }

  if (roadMetresWalked === 0) {
    fouls.push(
      `seed ${facts.seed}: the road corridor reports no kerb run, so the gradient under ` +
        'the bus was not measured at all — this clause would have passed vacuously, which is ' +
        'exactly the state BUS_MAX_GRADE\'s doc has been describing as a measurement',
    );
  }
  // No ceiling clause here any more — see this function's docblock. The number
  // is reported below on every run instead, so it stays visible without
  // vetoing a park for a journey the bus no longer makes.

  const grade = (g: number) => (Number.isFinite(g) ? `${(g * 100).toFixed(2)}%` : 'INFINITE');
  // The planet on which BUS_MAX_GRADE would hold as far as the bus actually
  // drives. `parkRadiusForGradient` is linear in the radius, so asking it for a
  // unit planet and dividing inverts it without a second copy of the formula.
  const planetForBusGrade = roadReach / parkRadiusForGradient(BUS_MAX_GRADE, 1);
  // Along the ground, not across the chart: the lean and the walk to the
  // furthest drawn vertex, and what is left before the equator and the antipode.
  const drawnLean = Math.asin(Math.min(1, drawn.radius / GROUND_SPHERE_RADIUS));
  const drawnWalk = drawnLean * GROUND_SPHERE_RADIUS;
  process.stderr.write(
    `[ground sphere] ${bearings} bearings to ${reach.toFixed(1)} m: worst departure from the cap ` +
      `${worstShapeError.toFixed(2)} m (tolerance ${undulation.toFixed(2)}), worst gradient ` +
      `${grade(worstGrade)} (tan theta) at ${worstGradeAt.toFixed(1)} m.\n` +
      `[ground sphere] and the bus's own arc: ${roadMetresWalked.toFixed(1)} m of drawn kerb ` +
      `walked every ${ROAD_GRADE_STEP} m, out to ${roadReach.toFixed(1)} m from the centre ` +
      `(past the ${reach.toFixed(1)} m boundary the radial sweep stops at), worst gradient ` +
      `${grade(worstRoadGrade)} at (${worstRoadGradeAt.x.toFixed(1)}, ` +
      `${worstRoadGradeAt.z.toFixed(1)}).\n` +
      `[ground sphere] ASSERTS NO GRADIENT CEILING, on the park or on the road. The ` +
      `${(BUS_MAX_GRADE * 100).toFixed(0)}% BUS_MAX_GRADE budget was retired on 14 September ` +
      '2026: it guaranteed the bus could drive all 117 m of its road, and Jim ruled it need ' +
      'not ("showing the bus coming in a couple meters is fine and good"). Honouring it would ' +
      `need a ${planetForBusGrade.toFixed(0)} m planet (for the ${roadReach.toFixed(1)} m the kerb ` +
      `reaches) against the ${GROUND_SPHERE_RADIUS} m chosen by eye. The two numbers above are ` +
      'REPORTED, not policed — the only gradient-shaped thing still refused is the park ' +
      'reaching past its own equator, where there is no ground at all.\n' +
      `[ground sphere] Asserts nothing about the ${(
        facts.roadCorridor.segments.length - busDrives.length
      ).toString()} gateway-approach run(s) in through the arch: a child walks those, the bus ` +
      'does not, and BUS_MAX_GRADE is a bus budget.\n' +
      `[ground sphere] on the planet: furthest drawn outdoor vertex ${drawn.radius.toFixed(1)} m ` +
      `chart (${drawnWalk.toFixed(1)} m along the ground, ${((drawnLean * 180) / Math.PI).toFixed(1)} deg ` +
      `lean) — ${drawn.furthest}; ${(GROUND_SPHERE_RADIUS - drawn.radius).toFixed(1)} m chart ` +
      `before the equator, ${(Math.PI * GROUND_SPHERE_RADIUS - drawnWalk).toFixed(0)} m of walking ` +
      `before the antipode. Covers ${drawn.vertices} vertices of ${drawn.objects} objects in the ` +
      `built scene; does NOT cover ${drawn.excludedRoots.join(', ')} (interiors, excluded by root), ` +
      `the ${drawn.countrysideVertices} vertices under '${drawn.countrysideRoot}' (the countryside past ` +
      "the park, drawn to the antipode on purpose and laid on the bare sphere past the equator rather " +
      "than on terrainHeight's column — `farGround.ts`; the road round the planet is held to its " +
      "grass by its own clause in this file), the bus journey's own lane scene, or anything only added once a frame runs.\n",
  );
  return fouls;
};

/**
 * **The road the bus arrives on is the road the registry claims — on every
 * seed, and it goes where it says it goes.**
 *
 * Stage 3, step 1 of the round-robin rework makes the entrance road the first
 * production placer: `entrance/roadCorridor.ts` is the one owner of its
 * centreline, `Entrance.ts` draws its ribbons from that, and the same owner's
 * output is committed to `World.groundClaims` as `corridor` claims. Every
 * later placer will negotiate against those claims rather than against the
 * mesh, so a claim that has drifted from the road is a placer politely keeping
 * out of ground the road does not occupy — and walking into ground it does.
 *
 * `check:ground-claims` proves the same thing far more thoroughly, **but only
 * on the canonical seed**, and only there because it drives a whole
 * `ParkGeneration` first. This is the clause that covers the other thirteen
 * (issue #510: both required checks can be green while most of the pool is
 * unmeasured), and it is the reason it is worth having twice.
 *
 * ## The road is an arc now, and that changed what "the claim is the road" can
 * mean
 *
 * When this invariant was written the road was two axis-aligned runs, so
 * clause 2 compared four numbers — the ribbon's bounding box against the
 * capsule swept by its half-width. #498's curve ended that: **the bounding box
 * of an arc is mostly ground the arc does not hold**, so a box comparison on a
 * curve is not imprecise, it is measuring a different shape, and it would have
 * gone on passing while saying so. The comparison is now made against the
 * claim's own geometry, per vertex, by `scripts/road-ribbon-measure.mts` —
 * shared with `check:ground-claims` so the two cannot drift apart.
 *
 * Three clauses, and only the third has a threshold in it:
 *
 * 1. **The registry holds exactly the owner's output**, compared number for
 *    number with no tolerance. These must be one call, not two calculations
 *    that agree to some number of places.
 * 2. **The claims describe the ribbons that were drawn**, measured off the
 *    ribbons' own world-space vertices — the park that was built rather than
 *    the rules that built it. Exactly one of the two directions is an
 *    equality, and `road-ribbon-measure.mts` says at length why: nothing drawn
 *    may be unclaimed, while the gateway approach's claim is honestly a
 *    conservative envelope round a staircase of individually trimmed columns.
 * 3. **The road is continuous, and it reaches the arch.** Jim, 7 August 2026:
 *    *"it doesn't actually drive up to the park, the road needs to actually go
 *    to the park."* The kerb is now many runs sampled off the arc's own
 *    stations, so continuity is asserted run to run as well as between the
 *    kerb and the approach. The gap threshold is `PLAYER_RADIUS` — taken from
 *    the game, not from the generator's target, because the thing that matters
 *    is whether a six-year-old stepping off the bus can walk in without her
 *    feet leaving the road.
 */
const theRoadsCorridorIsTheRoadItDrew: Invariant = (facts) => {
  const wrong: string[] = [];
  // Read off `ParkFacts`, never imported here: the road's owner reaches
  // `PARK_BOUNDARY`, and a static value import of a seed-dependent module into
  // a test file pins every seed to the canonical park.
  const { feature, claimed: claims, fromOwner, segments } = facts.roadCorridor;

  if (claims.length === 0) {
    return [
      `seed ${facts.seed}: nothing is claimed under "${feature}" on the built park — the ` +
        'road occupies ground no placer can see, which is the private-obstacle-list bug the ' +
        'whole claims design exists to remove',
    ];
  }

  // --- 1. the registry is the owner's output, to the number ------------------
  const key = (claim: (typeof claims)[number]): string => {
    const s = claim.shape;
    return s.shape === 'capsule'
      ? `${claim.kind}:capsule(${s.x1},${s.z1},${s.x2},${s.z2},${s.halfWidth})`
      : `${claim.kind}:disc(${s.x},${s.z},${s.radius})`;
  };
  const registryKeys = claims.map(key);
  const ownerKeys = fromOwner.map(key);
  if (registryKeys.length !== ownerKeys.length || registryKeys.some((k, i) => k !== ownerKeys[i])) {
    wrong.push(
      `seed ${facts.seed}: the road corridor in the registry is not what ` +
        `entranceRoadClaims() returns — registry [${registryKeys.join(' ')}] vs owner ` +
        `[${ownerKeys.join(' ')}]. Two definitions of one road, kept in step by hand`,
    );
  }

  // --- 2. the claims describe the ribbons that were drawn --------------------
  facts.world.entrance.group.updateMatrixWorld(true);
  const ribbons = collectRoadRibbons(facts.world.entrance.group, segments);
  const measured = measureRoadRibbons(segments, claims, ribbons);
  for (const foul of measured.fouls) wrong.push(`seed ${facts.seed}: ${foul}`);

  // --- 3. the road is continuous, and it reaches the arch --------------------
  // The kerb's runs come off one list of stations, so consecutive runs share an
  // endpoint exactly; anything else means the sampling has been re-derived
  // somewhere rather than read.
  for (let i = 1; i < segments.length; i += 1) {
    const previous = segments[i - 1];
    const here = segments[i];
    if (!previous || !here || previous.name !== here.name) continue;
    const step = Math.hypot(here.from.x - previous.to.x, here.from.z - previous.to.z);
    if (step > 0) {
      wrong.push(
        `seed ${facts.seed}: "${here.name}" run ${i} starts ${step.toFixed(4)} m from where run ` +
          `${i - 1} ended — the runs of one ribbon must share their endpoints exactly, because ` +
          'they are consecutive pairs of one list of stations',
      );
    }
  }

  const kerbRuns = segments.filter((segment) => segment.name === 'entrance-road-kerb');
  const gateway = segments.find((segment) => segment.name === 'entrance-gateway-path');
  if (kerbRuns.length === 0 || !gateway) {
    wrong.push(
      `seed ${facts.seed}: the road did not claim both a kerb and a gateway approach ` +
        `(${kerbRuns.length} kerb run(s), gateway ${gateway ? 'present' : 'absent'}), so its ` +
        'continuity was not checked at all',
    );
  } else {
    // The approach leaves the kerb at its outer end. How far is that from the
    // kerb's own inner edge? Measured against the polyline rather than against
    // one run, because the arc's nearest point is not necessarily on the run
    // whose x-range contains the gate.
    let toKerb = Infinity;
    for (const run of kerbRuns) {
      toKerb = Math.min(
        toKerb,
        distancePointToSegment(gateway.from.x, gateway.from.z, run.from.x, run.from.z, run.to.x, run.to.z) -
          run.halfWidth,
      );
    }
    if (toKerb > PLAYER_RADIUS) {
      wrong.push(
        `seed ${facts.seed}: the gateway approach starts ${toKerb.toFixed(2)} m clear of the ` +
          `kerb's inner edge (at ${gateway.from.x.toFixed(2)}, ${gateway.from.z.toFixed(2)}) — ` +
          `wider than a child (PLAYER_RADIUS ${PLAYER_RADIUS}), so she steps off the road ` +
          'between the bus and the gate',
      );
    }
    // …and the approach must actually arrive at the arch.
    if (!isInEntranceGateway(gateway.to.x, ENTRANCE_GATE_Z) || gateway.to.z > ENTRANCE_GATE_Z) {
      wrong.push(
        `seed ${facts.seed}: the gateway approach does not pass through the arch — it runs ` +
          `(${gateway.from.x.toFixed(2)}, ${gateway.from.z.toFixed(2)}) to ` +
          `(${gateway.to.x.toFixed(2)}, ${gateway.to.z.toFixed(2)}) and the gate is at ` +
          `(${ENTRANCE_GATE_X.toFixed(2)}, ${ENTRANCE_GATE_Z.toFixed(2)}). Jim, 7 Aug 2026: ` +
          '"the road needs to actually go to the park"',
      );
    }
  }

  // What this clause actually covered, said out loud on every run — including
  // the passing ones, which is the only case the note exists for. stderr,
  // because vitest's default reporter hides console.log on a passing test.
  process.stderr.write(
    `    seed ${facts.seed}: road corridor — ${measured.runsMeasured} of ${claims.length} ` +
      `claimed runs backed by a drawn ribbon, ${measured.verticesTested} ribbon vertices tested ` +
      `against the claims (worst ${measured.worstOutside.toExponential(2)} m outside: ` +
      `${measured.worstOutsideNote}); claim overshoots the ribbon by at most ` +
      `${measured.worstOvershoot.toFixed(3)} m (${measured.worstOvershootNote})\n`,
  );
  if (measured.runsMeasured !== claims.length) {
    wrong.push(
      `seed ${facts.seed}: only ${measured.runsMeasured} of ${claims.length} claimed corridor ` +
        'runs were measured against a real ribbon — the rest asserted nothing',
    );
  }
  if (measured.verticesTested === 0) {
    wrong.push(
      `seed ${facts.seed}: no ribbon vertices were tested at all, so clause 2 proved nothing — ` +
        'the road claims ground and nothing was found drawn on it',
    );
  }

  return wrong;
};

/**
 * Distance from a point to a segment in plan. The same arithmetic
 * `groundClaims.ts` keeps privately for its own shapes; used here on the
 * corridor's *centrelines*, which are not claims, to ask how far the approach
 * starts from the kerb it leaves.
 */
const distancePointToSegment = (
  px: number,
  pz: number,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
): number => {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const lengthSquared = dx * dx + dz * dz;
  if (lengthSquared === 0) return Math.hypot(px - x1, pz - z1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / lengthSquared));
  return Math.hypot(px - (x1 + t * dx), pz - (z1 + t * dz));
};

/**
 * **Jim's 13 cm rule: every thing big enough is warped onto the planet, and
 * built with edges short enough to bend.**
 *
 * Jim, 15 Dec 2026: *"let's warp the mesh to curve everything 13cm and above,
 * recording this rule"*, and, on how a long straight edge gets curved, *"let's
 * solve that by just adding extra triangles to the mesh at the start rather
 * than making the curvature util do it"*. So, of every thing stood on the
 * planet outdoors (`thingsOnThePlanet.ts`, read off the built scene):
 *
 * 1. one that reaches `SPHERE_WARP_MIN_REACH` (7.56 m: `d²/2R` = 13 cm) from
 *    its own vertical must read as warped **from its vertices** — they line up
 *    on shared verticals and levels only once unwarped — by a clear margin;
 * 2. a warped one must have no edge running further than
 *    `SPHERE_WARP_MAX_SEGMENT` (2.97 m) along the ground, or the warp, which
 *    only moves vertices, leaves a chord cutting under the curve.
 *
 * Parts declared to move (`keepRigidOnSphere`) stand whole and are counted on
 * stderr, not measured.
 */
const bigThingsAreWarpedOntoThePlanet: Invariant = (facts) => {
  const big = facts.thingsOnThePlanet.filter((thing) => thing.reach >= SPHERE_WARP_MIN_REACH);
  if (big.length === 0) {
    return [
      `seed ${facts.seed}: no thing on the planet reaches ${SPHERE_WARP_MIN_REACH.toFixed(2)} m — the castle alone does, ` +
        'so this clause has stopped measuring the park rather than passing',
    ];
  }
  const wrong: string[] = [];
  for (const thing of big) {
    const sag = (thing.reach * thing.reach) / (2 * GROUND_SPHERE_RADIUS);
    // Warped by a clear margin: lining up at least twice as well unwarped —
    // and lining up at all, or there is nothing to tell by.
    if (!(thing.linedUpUnwarped > 0 && thing.linedUpUnwarped >= 2 * thing.linedUpAsDrawn)) {
      wrong.push(
        `seed ${facts.seed}: ${thing.path} reaches ${thing.reach.toFixed(2)} m (a flat drawing misses the planet by ` +
          `${(sag * 100).toFixed(1)} cm, over the ${(SPHERE_WARP_MIN_SAG * 100).toFixed(0)} cm rule) but is not warped onto it: ` +
          `${thing.linedUpAsDrawn} of its vertices line up as drawn and ${thing.linedUpUnwarped} once unwarped`,
      );
      continue;
    }
    for (const long of thing.longEdges) {
      wrong.push(
        `seed ${facts.seed}: ${thing.path} is warped, but ${long.drawing} (${long.geometry}) has ${long.count} edge(s) ` +
          `running up to ${long.longest.toFixed(2)} m along the ground, over ${SPHERE_WARP_MAX_SEGMENT.toFixed(2)} m — ` +
          'build it with more segments, or the warp leaves a chord under the curve',
      );
    }
  }
  process.stderr.write(
    `[13 cm rule] seed ${facts.seed}: ${big.length} thing(s) reach ${SPHERE_WARP_MIN_REACH.toFixed(2)} m or more: ` +
      big
        .map((t) => `${t.path.split(' / ').pop()} ${t.reach.toFixed(2)} m ${t.triangles} tris longest edge ${t.longestEdge.toFixed(2)} m` + (t.standingWhole ? ` (${t.standingWhole} moving part(s) stand whole)` : ''))
        .join('; ') +
      '\n',
  );
  return wrong;
};

/**
 * **Every castle tower stands on its own local up, and its foot meets the
 * ground** — no daylight under any of it.
 *
 * Jim, 15 Dec 2026: *"check why the castle towers from the outside don't touch
 * the floor — does the building not bend for earth curvature maybe?"* It did
 * not. The castle stood rigid on the up at its own middle, so a tower 15 m out
 * stood on ground the planet had dropped `d²/2R` away from under it, and its
 * shaft stopped at the deck: measured on main before the fix, the far rim of
 * every foot hung **0.5-1.0 m** over the grass and every shaft leant **4.0°**
 * off its own local vertical, all four parallel — where Jim ruled they should
 * not be.
 *
 * Two questions of each drawn shaft (`tower-bodies`, read per instance off the
 * built park):
 *
 * 1. the highest point of its foot's rim stands no more than the warp's own
 *    tolerance (`SPHERE_WARP_CHORD_TOLERANCE`, 5 mm) above the ground;
 * 2. its top stands no further than that tolerance off the local vertical
 *    through its foot — it stands on its own up, not the castle middle's.
 *
 * Buried is fine — the plinth is buried 2.4 m by design — daylight is not.
 */
const castleTowersMeetTheGround: Invariant = (facts) => {
  const shafts = facts.castleTowers.filter((tower) => tower.name.startsWith('tower-bodies['));
  if (shafts.length === 0) {
    return [
      `seed ${facts.seed}: the park published no castle tower shafts, so nothing about where they meet ` +
        'the ground was measured — this clause has stopped covering the towers rather than passing',
    ];
  }
  const wrong: string[] = [];
  let worstDaylight = -Infinity;
  let worstLean = 0;
  for (const shaft of shafts) {
    const length = Math.hypot(shaft.tipX - shaft.footX, shaft.tipY - shaft.footY, shaft.tipZ - shaft.footZ);
    const lean = Math.sin(shaft.axisOffLocalUp) * length;
    worstDaylight = Math.max(worstDaylight, shaft.footDaylight);
    worstLean = Math.max(worstLean, lean);
    if (!(shaft.footDaylight <= SPHERE_WARP_CHORD_TOLERANCE)) {
      wrong.push(
        `seed ${facts.seed}: ${shaft.name}'s foot stands ${(shaft.footDaylight * 100).toFixed(1)} cm off the ground ` +
          `at its highest rim point (foot at ${shaft.footX.toFixed(2)}, ${shaft.footY.toFixed(2)}, ${shaft.footZ.toFixed(2)}) ` +
          `— daylight under a castle tower, over the ${(SPHERE_WARP_CHORD_TOLERANCE * 1000).toFixed(0)} mm allowed`,
      );
    }
    if (!(lean <= SPHERE_WARP_CHORD_TOLERANCE)) {
      wrong.push(
        `seed ${facts.seed}: ${shaft.name} leans ${((shaft.axisOffLocalUp * 180) / Math.PI).toFixed(2)}° off its own ` +
          `local vertical — its top ${(lean * 100).toFixed(1)} cm off the up through its foot over a ` +
          `${length.toFixed(2)} m shaft — standing on the castle middle's up rather than its own`,
      );
    }
  }
  process.stderr.write(
    `[castle towers] seed ${facts.seed}: ${shafts.length} shafts; worst foot daylight ` +
      `${(worstDaylight * 100).toFixed(1)} cm, worst lean off the local up ${(worstLean * 100).toFixed(2)} cm at the top\n`,
  );
  return wrong;
};

/**
 * **Every castle corner turret is solid, on every seed.**
 *
 * Issue #549: the facade's collider is a rectangle and the four turrets stand
 * outside it, so about 2.3 m of drawn stone at each corner had nothing behind
 * it and a child walked into a turret and out the other side. `check:castle-towers`
 * proves the fix thoroughly — 48 bearings, two strides, both controls — but it
 * runs on **the canonical seed only**. This is the clause that covers the other
 * pool seeds, and it matters here because the turrets' world position is a
 * function of the seed: `BUILDING_CENTRE_X/Z` comes from `placedEntry`, so a
 * seed that moves the castle moves all four turrets with it.
 *
 * Two questions, cheap enough to run per seed:
 *
 * 1. **The axis is occupied.** A player-sized body cannot stand on a turret's
 *    centre. The physics world answers this in one column query and is decisive for the
 *    regression that actually threatens — a collider deleted, or a turret moved
 *    somewhere its collider did not follow.
 * 2. **It is solid from every approach**, marched at `PLAYER_LONGEST_STEP`,
 *    which is the stride that tunnels. Eight bearings rather than the check's
 *    48: this runs on seven parks and the check owns the exhaustive sweep.
 *
 * The threshold is the game's own — `PLAYER_RADIUS` against the turret's drawn
 * `radiusBottom`, read off the built park rather than from the generator.
 */
const castleTurretsAreSolid: Invariant = (facts) => {
  const wrong: string[] = [];
  const turrets = facts.castleTurrets;
  if (turrets.length === 0) {
    return [
      `seed ${facts.seed}: the park published no castle turrets, so nothing about their ` +
        'solidity was measured — this clause has stopped covering the castle rather than passing',
    ];
  }

  const physics = facts.world.physics;
  physics.flush();
  let marched = 0;
  let unstood = 0;
  let worstApproach = Infinity;
  let worstNote = '';

  withWalker(facts, 'castle turret march', ({ stand, walk, body }) => {
    for (const turret of turrets) {
      // 1. Something of the tower must stand on the axis: the column a child
      // would occupy there (`Physics.groundBlockers`) meets a `'castle tower'`
      // solid, by name — the castle's other solids (its plaza, a bench) being
      // near enough to read as solid for the wrong reason.
      const onAxis = physics.groundBlockers(turret.x, turret.z, PLAYER_RADIUS, KID_HEIGHT);
      if (!onAxis?.some((c) => physics.infoOf(c)?.what === 'castle tower')) {
        wrong.push(
          `seed ${facts.seed}: ${turret.name} at (${turret.x.toFixed(2)}, ${turret.z.toFixed(2)}) ` +
            `has no castle tower solid on its own axis (${onAxis === null ? 'no ground there' : `${onAxis.length} other solid(s)`}) ` +
            `— a child stands inside ${turret.radiusBottom.toFixed(2)} m of drawn stone`,
        );
      }

      // 2. Marched at from eight bearings, at the stride that tunnels.
      for (let i = 0; i < 8; i += 1) {
        const bearing = (i / 8) * Math.PI * 2;
        const from = turret.radiusBottom + 8;
        if (!stand(turret.x + Math.sin(bearing) * from, turret.z + Math.cos(bearing) * from)) {
          unstood += 1;
          continue;
        }
        // **Measured from the tower's own axis as drawn**, at her middle: in
        // the castle's own axes (`CastleTurretFact.offAxis`), so through the
        // planet's warp and the castle's lean, as the shaft is drawn. A plumb
        // distance in plan reads 0.2 m short of a leaning tower on the side it
        // leans away from, and a line stood up through the tower's plan
        // position misses the bent castle's drawn axis by 0.4 m. And against the shaft's *narrowest* radius, its top: the shaft tapers,
        // her head meets it higher up than her feet do, and a point nearer the
        // axis than the top radius is inside the stone at every height.
        let closest = Infinity;
        for (let travelled = 0; travelled < from + 3; travelled += PLAYER_LONGEST_STEP) {
          walk(-Math.sin(bearing), -Math.cos(bearing), PLAYER_LONGEST_STEP);
          closest = Math.min(closest, turret.offAxis(_axisMiddle.copy(body.feet).addScaledVector(body.up, KID_HEIGHT / 2)));
        }
        marched += 1;
        if (closest < worstApproach) {
          worstApproach = closest;
          worstNote = `${turret.name} at ${((bearing * 180) / Math.PI).toFixed(0)} deg`;
        }
        if (closest < turret.radiusTop) {
          wrong.push(
            `seed ${facts.seed}: ${turret.name} is not solid ` +
              `${((bearing * 180) / Math.PI).toFixed(0)} deg round: a player-sized body marched at ` +
              `${PLAYER_LONGEST_STEP.toFixed(2)} m a step had its middle ${closest.toFixed(2)} m from the ` +
              `axis, inside the ${turret.radiusTop.toFixed(2)} m the stone is at its narrowest`,
          );
        }
      }
    }
  });
  if (marched === 0) wrong.push(`seed ${facts.seed}: none of the ${turrets.length * 8} marches at the castle's turrets could start (${unstood} had nowhere to stand) — this measured nothing`);

  // Said on every run, passing ones included — stderr, because vitest hides
  // console.log for a passing test and a coverage note nobody can hear is the
  // same disease one layer out.
  process.stderr.write(
    `    seed ${facts.seed}: castle turrets — ${turrets.length} measured, ${marched} marches (${unstood} with nowhere to stand) at ` +
      `${PLAYER_LONGEST_STEP.toFixed(2)} m; her middle's closest to a leaning axis ${worstApproach.toFixed(2)} m ` +
      `(${worstNote}), stone radius ${turrets[0]?.radiusTop.toFixed(2) ?? 'n/a'} m at its top, ${turrets[0]?.radiusBottom.toFixed(2) ?? 'n/a'} m at its foot\n`,
  );

  return wrong;
};

/**
 * **Every Rail Race support is claimed exactly as it is drawn** — stage 3,
 * step 2 of `docs/DESIGN-round-robin-generation.md`: the trestle legs are
 * `footprint` claims asked of and committed to the park's one registry.
 *
 * Three things must hold, and each is measured off the built park rather than
 * off the rules that built it:
 *
 * 1. **The registry holds, for each ring, exactly the claims the drawn struts
 *    produce** through the one owner (`track.ts`'s `trestleClaims`), compared
 *    number for number with no tolerance. `ParkFacts` decodes every drawn
 *    trunk and branch back out of the instance buffers, rebuilds each trestle's
 *    tree from them, and runs it through that same function; if the search had
 *    asked with one geometry and the builder drawn another (a foot disc for the
 *    query, a leaning trunk for the picture — the #504 variant), the two lists
 *    would differ here. Every leg accounted for is the acceptance test's
 *    "claim count == built-leg count", made stronger: the claims are equal,
 *    not merely as many.
 * 2. **No trunk leans further than a trunk may.** The old nudge lists could
 *    stand a foot 5–8 m from the point under its top; the bound is now the
 *    support's own `maxTrunkLean` (`trestleGeometry.ts`: no steeper than its
 *    branches), and every drawn trunk is measured against it. The threshold is
 *    the geometry's, not the placer's — the placer reads the same function, so
 *    a placer that quietly stopped obeying it is exactly what this would see.
 * 3. **Nothing in the registry shares ground it may not.** Every claim of
 *    every feature against every claim of every other feature, under
 *    `CLAIM_COMPATIBILITY` — the universal-overlap sweep the design asks for,
 *    on the registry's own terms. Today that is the road's corridor against
 *    the rail race's supports — both rings are ONE feature (there is one rail
 *    race, shown at one scale at a time — `railRace/feature.ts`), so the two
 *    rings are never a pair here by design, and the registry's `railRace`
 *    claims are checked to be exactly the walk-past slice followed by the race
 *    slice, so a ring's slice can never be a private story; the next placer is
 *    covered without a line changing here.
 *
 * Coverage is printed on every run (how many struts, trees and claim pairs were
 * compared), to stderr so it is visible on a passing run.
 */
const railRaceSupportsAreClaimedAsDrawn: Invariant = (facts) => {
  const wrong: string[] = [];
  const key = (claim: Claim): string => {
    const s = claim.shape;
    return s.shape === 'capsule'
      ? `${claim.kind}:capsule(${s.x1},${s.z1},${s.x2},${s.z2},${s.halfWidth})`
      : `${claim.kind}:disc(${s.x},${s.z},${s.radius})`;
  };

  let struts = 0;
  let trees = 0;
  let worstLeanRatio = 0;
  for (const ring of facts.railRaceSupports) {
    if (ring.trees.length === 0) {
      wrong.push(
        `seed ${facts.seed}: the ${ring.label} ring drew no trestle legs at all — nothing to ` +
          'claim and nothing measured',
      );
      continue;
    }
    trees += ring.trees.length;
    struts += ring.struts;

    // --- 1. the registry is the drawn geometry -------------------------------
    // Kind, count and order exact; each number within float32 of the other.
    // The registry holds the search's float64 and the instance buffers hold
    // float32, so a metre read back off a drawn strut is good to about seven
    // significant digits — the mesh format's slack, the same one
    // `theRoadsCorridorIsTheRoadItDrew` allows, not a tuned tolerance.
    const FLOAT32_SLACK = 1e-3;
    const same = (a: Claim, b: Claim): boolean => {
      if (a.kind !== b.kind || a.shape.shape !== b.shape.shape) return false;
      const na = Object.values(a.shape).filter((v): v is number => typeof v === 'number');
      const nb = Object.values(b.shape).filter((v): v is number => typeof v === 'number');
      return na.length === nb.length && na.every((v, i) => Math.abs(v - (nb[i] as number)) <= FLOAT32_SLACK);
    };
    const firstDiff = ring.claimed.findIndex((claim, i) => {
      const drawn = ring.fromDrawn[i];
      return drawn === undefined || !same(claim, drawn);
    });
    if (ring.claimed.length !== ring.fromDrawn.length || firstDiff !== -1) {
      const at = firstDiff === -1 ? ring.claimed.length : firstDiff;
      wrong.push(
        `seed ${facts.seed}: the ${ring.label} ring's registry claims are not what its drawn ` +
          `supports produce — ${ring.claimed.length} claimed vs ${ring.fromDrawn.length} from the ` +
          `${ring.trees.length} drawn trestles; first difference at claim ${at}: ` +
          `registry ${ring.claimed[at] ? key(ring.claimed[at]!) : '(none)'} vs drawn ` +
          `${ring.fromDrawn[at] ? key(ring.fromDrawn[at]!) : '(none)'}. ` +
          'The search asked with one geometry and the builder drew another',
      );
    }

    // --- 2. no trunk leans further than a trunk may --------------------------
    for (const [i, tree] of ring.trees.entries()) {
      const allowed = maxTrunkLean(tree.trunkHeight);
      if (allowed > 0) worstLeanRatio = Math.max(worstLeanRatio, tree.lean / allowed);
      // float32 instance matrices; the same slack `theRoadsCorridorIsTheRoadItDrew` allows.
      if (tree.lean > allowed + 1e-3) {
        wrong.push(
          `seed ${facts.seed}: trestle ${i} on the ${ring.label} ring leans ${tree.lean.toFixed(2)} m ` +
            `on a ${tree.trunkHeight.toFixed(2)} m trunk, past the ${allowed.toFixed(2)} m ` +
            `maxTrunkLean allows (foot ${fmt([tree.footX, tree.footZ])})`,
        );
      }
    }
  }

  // --- 2b. the one feature is the two slices, in order ----------------------
  // `RailRace.ts` commits walk-past then race under RAIL_RACE_FEATURE; each
  // ring above was compared to its own slice, so the registry must hold
  // exactly those slices concatenated or a ring's "claimed" was not what the
  // park claimed. Compared exactly by value — kind, shape and every number,
  // printed at full precision by `key` — not by object identity: a park
  // hydrated from its prebuilt file commits the claims the file recorded,
  // which are equal to the ring's but are not the same objects. Equal objects
  // are equal values, so a solved park is held to exactly what it was.
  const registry = facts.world.groundClaims;
  {
    const union = registry.claimsOf(RAIL_RACE_FEATURE);
    const slices = facts.railRaceSupports.flatMap((ring) => ring.claimed);
    if (union.length !== slices.length || union.some((claim, i) => slices[i] === undefined || key(claim) !== key(slices[i]!))) {
      wrong.push(
        `seed ${facts.seed}: the registry holds ${union.length} "${RAIL_RACE_FEATURE}" claims but the ` +
          `two rings' slices total ${slices.length} (walk-past then race) — the slices a ring was ` +
          'compared to are not the claims the park committed',
      );
    }
  }

  // --- 3. nothing in the registry shares ground it may not -------------------
  const features = registry.committedFeatures();
  let pairs = 0;
  for (let a = 0; a < features.length; a += 1) {
    for (let b = a + 1; b < features.length; b += 1) {
      const featureA = features[a]!;
      const featureB = features[b]!;
      for (const claimA of registry.claimsOf(featureA)) {
        for (const claimB of registry.claimsOf(featureB)) {
          pairs += 1;
          const rule = CLAIM_COMPATIBILITY[claimA.kind][claimB.kind];
          if (rule === true) continue;
          if (!shapesOverlap(claimA.shape, claimB.shape)) continue;
          // `'crossing'` needs a declared crossing, which `allows` knows how to
          // judge; ask it rather than re-deriving the crossing rule here.
          if (rule === 'crossing' && registry.allows(featureA, claimA)) continue;
          wrong.push(
            `seed ${facts.seed}: "${featureA}" claim ${key(claimA)} shares ground with ` +
              `"${featureB}" claim ${key(claimB)}, which ${claimA.kind}×${claimB.kind} forbids — ` +
              'a placer stood on ground the registry should have refused',
          );
        }
      }
    }
  }

  process.stderr.write(
    `  railRaceSupportsAreClaimedAsDrawn seed ${facts.seed}: ${trees} trestles, ${struts} drawn ` +
      `struts rebuilt into claims; worst lean ${(worstLeanRatio * 100).toFixed(0)}% of its ` +
      `limit; ${pairs} registry claim pairs across ${features.length} features checked\n`,
  );
  return wrong;
};

/**
 * **The road's corridor claim covers the whole run the bus drives.**
 *
 * Found on pool seed 14, 6 September 2026: the kerb's claim ran x −14.5 … 14.9
 * (`kerbReach` clips the kerb where the road's inner edge re-enters the park
 * boundary) while the bus drove to x = −22 with its body reaching −29.3, and
 * every one of the five trestle posts `check:swept-bus` found inside the bus
 * stood at x −17 … −20 — past the end of the claimed road. The registry had
 * answered honestly about ground nobody claimed: the trestle placer asked, was
 * allowed, and the bus then drove off the road and through the support.
 *
 * So the rule, measured here on every seed: every point of the bus's run —
 * as wide as the bus, from where its body first appears to where it vanishes,
 * read from the arrival's own owners — lies inside the road's committed
 * corridor claims. Sampled along the run at every `PLAYER_RADIUS`, across it at
 * both edges and the centre; the threshold is the game's (a child's half-width
 * is the finest thing the road is ever asked to carry), not the generator's.
 * A run that leaves the claim is reported with the first metre that does.
 */
const theRoadClaimCoversTheBusRun: Invariant = (facts) => {
  const { claimed } = facts.roadCorridor;
  const run = facts.busRun;
  const corridors = claimed.filter((claim) => claim.kind === 'corridor');
  if (corridors.length === 0) {
    return [`seed ${facts.seed}: the road claimed no corridor, so nothing covers the bus's run`];
  }
  // Asked through the registry's own `distanceOutside` — the one owner of
  // "how far outside a claim's ground is this point" — never a restated
  // point-to-segment here.
  const inside = (x: number, z: number): boolean =>
    corridors.some((claim) => distanceOutside(x, z, claim.shape) <= 0);
  let samples = 0;
  let uncovered = 0;
  let first: readonly [number, number] | null = null;
  for (const { x, z } of run.samples) {
    samples += 1;
    if (inside(x, z)) continue;
    uncovered += 1;
    if (first === null) first = [x, z];
  }
  const length = run.length;
  process.stderr.write(
    `  theRoadClaimCoversTheBusRun seed ${facts.seed}: ${samples} samples along a ` +
      `${length.toFixed(1)} m run, ${uncovered} outside the road's claim\n`,
  );
  if (uncovered === 0) return [];
  return [
    `seed ${facts.seed}: the bus drives ${uncovered} of ${samples} sampled points outside the ` +
      `road's corridor claim, first at ${fmt(first as readonly [number, number])} — the bus ` +
      `leaves the road, and whatever the registry allowed on that ground (a trestle, a tree) ` +
      `the bus then drives through. The claim must cover the run the vehicle drives.`,
  ];
};

/**
 * **The street lamps on the rides' platforms are in nobody's way** (Jim, 26 Dec
 * 2026: *"The rides with raised platforms should have street lamps at the top of
 * the platforms"*). A child, `PLAYER_RADIUS` wide, passes every one of them on
 * each big ride's own ways up and down, stands clear of it where she queues,
 * gets on and is put down, and no car's sweep comes near it. (The Skyride's cars
 * are swept against everything in the park by `cruiserStrikes`.)
 */
const platformLampsAreInNobodysWay: Invariant = (facts) => {
  const complaints: string[] = [];
  const { lampPosts, thrillRides, railRace, coaster } = facts.world;
  const post = 0.23; // the base of a lamp as drawn: the widest it is where she walks
  const need = PLAYER_RADIUS + post;
  // Along the platform, which leans as the ground does out there: a plan distance comes up short by that lean.
  const up = new Vector3();
  const apart = new Vector3();
  const flat = (a: Vector3, b: Vector3): number => {
    const high = apart.subVectors(a, b).dot(upAt(a.x, a.y, a.z, up));
    return Math.abs(high) > 2 ? Infinity : Math.sqrt(Math.max(0, apart.lengthSq() - high * high));
  };
  let closest = Infinity;
  const clear = (lamp: Vector3, at: Vector3, what: string, bar = need): void => {
    const gap = flat(lamp, at);
    closest = Math.min(closest, gap - bar);
    if (gap < bar) complaints.push(`a platform lamp at (${fmt([lamp.x, lamp.z])}) stands ${gap.toFixed(2)} m from ${what}; it must be ${bar.toFixed(2)} m clear`);
  };
  let ways = 0;
  for (const ride of thrillRides) {
    const { place, station } = (ride as unknown as { options: { place: RidePlace; station: StationSpots } }).options;
    const stood = ({ x, z }: { x: number; z: number }): Vector3 => place.world({ x, y: station.floor(x, z), z }, new Vector3());
    const lamps = ride.lampFeet();
    if (lamps.length < 2) complaints.push(`${ride.name}'s platform has ${lamps.length} street lamp(s)`);
    for (const lamp of lamps) {
      for (const [name, way] of [['its way up', station.wayUp], ['its way down', station.wayDown]] as const) {
        for (let i = 1; i < way.length; i += 1) {
          const from = way[i - 1]!;
          const to = way[i]!;
          for (let t = 0; t <= 1; t += 0.05) {
            ways += 1;
            clear(lamp, stood({ x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t }), `${ride.name}: ${name}`);
          }
        }
      }
      for (const spot of station.queue) clear(lamp, stood(spot), `a place in the queue for ${ride.name}`);
      clear(lamp, stood(station.enter), `where she gets on ${ride.name}`);
      clear(lamp, stood(station.leave), `where ${ride.name} puts her down`);
      for (const pose of ride.sweep(0.5)) clear(lamp, pose.position, `the middle of ${ride.name}'s track`, ride.envelope.halfWidth + post);
    }
  }
  if (railRace.lampFeet.length < 4) complaints.push(`the Rail Race's station has ${railRace.lampFeet.length} street lamps`);
  for (const lamp of railRace.lampFeet) clear(lamp, new Vector3(railRace.platform.x, railRace.platform.y, railRace.platform.z), 'where she stands on the Rail Race platform');
  const skyride = coaster.lampFeet();
  if (skyride.length < 4) complaints.push(`the Skyride's platforms have ${skyride.length} street lamps`);
  const boards = coaster.boardingSpot();
  for (const lamp of skyride) if (boards) clear(lamp, boards, 'where she gets on the Skyride');
  const all = thrillRides.flatMap((ride) => ride.lampFeet()).length + railRace.lampFeet.length + skyride.length;
  if (lampPosts.raised.length !== all) complaints.push(`${all} platform lamps are asked for and ${lampPosts.raised.length} stand`);
  process.stderr.write(`[platform lamps] seed ${facts.seed}: ${all} lamps, ${ways} steps of the rides' ways walked past them, the closest ${closest.toFixed(2)} m more than it must be\n`);
  return complaints;
};

/**
 * **The statue has its spotlights, off the paths and with nothing in them**
 * (Jim, 26 Dec 2026). Two, both on the side the camera sees and 120 degrees apart
 * seen from the statue (28 Dec 2026), each on the grass, a child's width from every lamp, pole, bush and tree by it, and
 * looking at the statue.
 */
const theStatueHasItsSpotlights: Invariant = (facts) => {
  const complaints: string[] = [];
  const { statueLights, fountain } = facts.world;
  const middle = new Vector3(facts.world.fountain.statueOccluder.x, facts.world.fountain.statueOccluder.centreY, facts.world.fountain.statueOccluder.z);
  if (statueLights.feet.length !== 2) complaints.push(`${statueLights.feet.length} spotlight(s) round the statue, not two`);
  // Degrees round the statue from the camera's own bearing, which is 45.
  const round = statueLights.feet.map((foot) => ((((Math.atan2(foot.x - fountain.centre.x, foot.z - fountain.centre.z) * 180) / Math.PI - 45 + 540) % 360) - 180));
  const apart = Math.abs(round[1]! - round[0]!);
  if (!(Math.abs(apart - 120) < 1)) complaints.push(`the statue's two lights are ${apart.toFixed(1)} degrees apart, not 120`);
  for (const [i, bearing] of round.entries()) if (!(Math.abs(bearing) < 80)) complaints.push(`statue light ${i} is ${bearing.toFixed(1)} degrees round from the camera: not on the side it sees`);
  const near: (readonly [string, number, number, number])[] = [
    ...facts.lamps.map(([x, z]) => ['a street lamp', x, z, 0.23] as const),
    ...facts.fairyLights.polesDrawn.map(({ name, at }) => [name, at.x, at.z, facts.fairyLights.poleRadius] as const),
    ...facts.world.scenery.bushes.map(({ x, z }) => ['a bush', x, z, 0] as const),
    ...facts.world.scenery.foliageOccluders.map(({ footX, footZ }) => ['a tree', footX, footZ, 0.3] as const),
  ];
  statueLights.feet.forEach((foot, i) => {
    const paving = facts.pavingGap(foot.x, foot.z);
    if (paving < 0.3) complaints.push(`statue light ${i} stands ${paving.toFixed(2)} m from the paving`);
    for (const [what, x, z, radius] of near) {
      const gap = Math.hypot(foot.x - x, foot.z - z) - radius - 0.3;
      if (gap < 0) complaints.push(`statue light ${i} stands in ${what} at (${fmt([x, z])})`);
    }
    const { at, way } = (statueLights as unknown as { lamps: readonly { at: Vector3; way: Vector3 }[] }).lamps[i]!;
    const off = (way.angleTo(middle.clone().sub(at)) * 180) / Math.PI;
    if (off > 8) complaints.push(`statue light ${i} looks ${off.toFixed(1)} degrees past the middle of the statue`);
  });
  process.stderr.write(`[statue lights] seed ${facts.seed}: ${statueLights.feet.length} stand, ${statueLights.feet.map((foot) => Math.hypot(foot.x - fountain.centre.x, foot.z - fountain.centre.z).toFixed(1)).join(', ')} m from the statue, at ${round.map((bearing) => bearing.toFixed(1)).join(' and ')} degrees: ${apart.toFixed(1)} apart\n`);
  return complaints;
};

/**
 * **Whoever stands in a spotlight's beam is lit by it, and nobody else is** (Jim,
 * 28 Dec 2026). Read off the picture of light that every lit thing in the park is
 * shaded from, as its shader reads it: how much of a spotlight's falls there, in
 * its colour half's `w`, between the four texels round the place.
 */
const theSpotlightsLightWhoStandsInThem: Invariant = (facts) => {
  const complaints: string[] = [];
  const { statueLights, fountain, bulbLight } = facts.world;
  const { data, wide, deep, x0, z0, texel } = (bulbLight as unknown as { park: BulbPicture }).park;
  const lit = (x: number, z: number): number => {
    const u = (x - x0) / texel - 0.5, v = (z - z0) / texel - 0.5;
    const i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i + 1 >= wide || j + 1 >= deep) return 0;
    const at = (a: number, b: number): number => DataUtils.fromHalfFloat(data[(b * wide + a) * 4 + 3]!);
    const s = u - i, t = v - j;
    return (at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t;
  };
  const measured: string[] = [];
  statueLights.feet.forEach((foot, i) => {
    const far = Math.hypot(fountain.centre.x - foot.x, fountain.centre.z - foot.z);
    const wx = (fountain.centre.x - foot.x) / far, wz = (fountain.centre.z - foot.z) / far;
    const from = (along: number, across = 0): number => lit(foot.x + wx * along + wz * across, foot.z + wz * along - wx * across);
    const [near, before, wall] = [from(1.5), from(2.4), from(far - fountain.rimRadius)];
    measured.push(`${near.toFixed(2)} at 1.5 m, ${before.toFixed(2)} at 2.4 m, ${wall.toFixed(2)} at the fountain's wall`);
    if (!(before > 0.5)) complaints.push(`2.4 m before statue light ${i} there is ${before.toFixed(3)} of its light`);
    // Within two metres its core is narrower than a texel of the picture, and a little of it is lost there.
    if (!(near > 1.4 * wall && before > 1.4 * wall)) complaints.push(`statue light ${i} is not brighter near it than far off: ${measured.at(-1)}`);
    if (!(wall > 0.15)) complaints.push(`statue light ${i} leaves the fountain's wall dark: ${wall.toFixed(3)}`);
    for (const [where, much] of [['1.5 m behind it', from(-1.5)], ['6 m behind it', from(-6)], ['5 m to its left', from(1, -5)], ['5 m to its right', from(1, 5)], ['at the statue', from(far)], ['behind the statue', from(far + 6)]] as const) {
      if (!(much < 0.005)) complaints.push(`statue light ${i}: ${much.toFixed(3)} of its light falls ${where}`);
    }
  });
  process.stderr.write(`[statue lights] seed ${facts.seed}: ${measured.join('; ')}\n`);
  return complaints;
};

/**
 * **Every bulb wound round a tree lies on that tree, and the tree still stands**
 * (Jim, 26 Dec 2026). Measured against the tree as it is drawn: each bulb is put
 * into every part's own unit shape by the inverse of its drawn matrix, and must be
 * by the skin of one. A tree felled after its lights were hung would leave them in the air.
 */
const woundLightsLieOnTheirTrees: Invariant = (facts) => {
  const complaints: string[] = [];
  const { treeLights, scenery } = facts.world;
  const drawn = (scenery as unknown as { hideableInstances: readonly (readonly { readonly mesh: { readonly geometry: { readonly type: string } }; readonly matrix: Matrix4 }[])[] }).hideableInstances;
  let worst = 0;
  let bulbs = 0;
  const unit = new Vector3();
  const scale = new Vector3();
  for (const { tree, points } of treeLights.wound) {
    const index = scenery.foliageOccluders.indexOf(tree);
    if (index < 0) {
      complaints.push(`the tree at (${fmt([tree.footX, tree.footZ])}) is gone and its fairy lights still hang there`);
      continue;
    }
    if (points.length < 12) complaints.push(`the tree at (${fmt([tree.footX, tree.footZ])}) has only ${points.length} bulbs round it`);
    for (const point of points) {
      bulbs += 1;
      let off = Infinity;
      tree.parts.forEach(({ kind }, k) => {
        const { matrix } = drawn[index]![k]!;
        unit.copy(point).applyMatrix4(matrix.clone().invert());
        scale.setFromMatrixScale(matrix);
        const out = Math.hypot(unit.x, unit.z);
        if (kind === 'round') off = Math.min(off, Math.abs(unit.length() - 1) * scale.x);
        else if (Math.abs(unit.y) <= 0.5) off = Math.min(off, Math.abs(out - (kind === 'cone' ? 0.5 - unit.y : 0.25)) * scale.x);
      });
      worst = Math.max(worst, off);
      if (off > 0.2) complaints.push(`a bulb is ${off.toFixed(2)} m off the tree at (${fmt([tree.footX, tree.footZ])})`);
    }
  }
  if (treeLights.wound.length < 5) complaints.push(`only ${treeLights.wound.length} trees have fairy lights round them`);
  process.stderr.write(`[wound trees] seed ${facts.seed}: ${treeLights.wound.length} of ${scenery.foliageOccluders.length} trees, ${bulbs} bulbs, the furthest ${worst.toFixed(3)} m from its tree\n`);
  return complaints;
};

/**
 * **Every scattered feature actually put something in the park.**
 *
 * This exists because the fairy lights were *absent for months* and nothing
 * said so. The ring's radius (a literal, 13.5) had drifted onto the main
 * loop's inner paving (13.1), so every one of the ten poles tested as standing
 * on a path and was correctly skipped — a generator behaving exactly as
 * designed and producing **zero** of itself. No rule-reading check could see
 * it; `check:park` was green, because a park with no fairy lights is a
 * perfectly walkable park; and every existing invariant here asks whether the
 * things that *are* placed are placed sanely, which is vacuously true of
 * nothing.
 *
 * So this one asks the opposite question, and it asks it of the whole class:
 * **which features can silently place none of themselves?** The world phase
 * (`src/world/worldPhase.ts`) decides seven, and five of them scatter many
 * small things that are individually `optional` — a lamp slot, a pole, a wall
 * run — and so can individually be forgone right down to nothing. Those five
 * are the list below. (The fountain is a single non-optional increment and the
 * rail race refuses rather than forgoes; neither can reach zero unnoticed.)
 *
 * **The thresholds are the weakest honest ones — "at least one" — on purpose.**
 * A real minimum count would be this file measuring the generator's own target
 * rather than the park, and it would turn every future tuning change into a
 * failure. What is being refused here is *silence*, not sparseness. Real
 * numbers go to the coverage line either way, so a feature quietly collapsing
 * from 82 lamps to 3 is visible to a human reading a passing run even though
 * it does not fail.
 *
 * The fairy lights get the extra clause, because they are the case that
 * happened: poles alone are not lights. A cable and its bulbs need **two
 * adjacent** poles, so a ring of ten isolated posts would draw no strings at
 * all, and a child would see no fairy lights in a park whose pole count looked
 * healthy.
 */
const everyScatteredFeaturePlacesSomething: Invariant = (facts) => {
  const counts: readonly (readonly [string, number])[] = [
    ['walls', facts.walls.length],
    ['trees', facts.trees.length],
    ['bushes', facts.bushes.length],
    ['lamps', facts.lamps.length],
    ['fairy poles', facts.fairyLights.poles],
    ['fairy strings', facts.fairyLights.strings],
  ];

  // A passing run must still say what it covered, and with real numbers —
  // CLAUDE.md's "a check that stops covering something must say so on every
  // run". stderr, because vitest's default reporter shows console output from
  // failing tests only, which is exactly the run this line exists for.
  process.stderr.write(
    `  everyScatteredFeaturePlacesSomething seed ${facts.seed}: ` +
      counts.map(([name, n]) => `${name} ${n}`).join(', ') +
      '\n',
  );

  const complaints: string[] = [];

  // **Poles are not lights.** A cable needs two *adjacent* poles, so a park
  // whose poles all stand alone draws nothing while the pole count looks
  // healthy. On the plaza ring that was a theoretical worry; along the path
  // runs it is a real one, because a run long enough for one pole and no more
  // would contribute a post and no cable. Asserting there are more strings
  // than chains is the weakest form of "the poles were actually strung
  // together" that still cannot be satisfied by isolated posts.
  if (facts.fairyLights.poles > 0 && facts.fairyLights.strings === 0) {
    complaints.push(
      `seed ${facts.seed}: the park has ${facts.fairyLights.poles} fairy poles but ${facts.fairyLights.strings} ` +
        `strings between them. Poles are not lights — a cable needs two adjacent poles, so this is a park ` +
        `full of bare posts with a healthy-looking pole count.`,
    );
  }

  for (const [name, n] of counts) {
    if (n > 0) continue;
    complaints.push(
      `seed ${facts.seed}: the park has ${n} ${name}. A feature that places none of itself ` +
        `is invisible to every other check here — they all ask whether what was placed was ` +
        `placed sanely, which is vacuously true of nothing. Either the feature is being ` +
        `refused everywhere it tries, or it was never asked.`,
    );
  }
  return complaints;
};

/**
 * Every drawn vertex under `root`, in the world, instances included — an
 * `InstancedMesh`'s copies each through their own instance matrix, the trap
 * the castle clearance fell into when a vertex walk replaced `Box3`. Skips
 * everything under `skip` (the ferris wheel's turning wheel, say).
 */
function eachDrawnVertex(root: Object3D, skip: Object3D | null, visit: (vertex: Vector3) => void): void {
  const vertex = new Vector3();
  const instance = new Matrix4();
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    for (let up: Object3D | null = object; up; up = up.parent) if (up === skip) return;
    const position = object.geometry.getAttribute('position');
    const copies = object instanceof InstancedMesh ? object.count : 1;
    for (let c = 0; c < copies; c += 1) {
      if (object instanceof InstancedMesh) object.getMatrixAt(c, instance);
      for (let v = 0; v < position.count; v += 1) {
        vertex.fromBufferAttribute(position, v);
        if (object instanceof InstancedMesh) vertex.applyMatrix4(instance);
        visit(vertex.applyMatrix4(object.matrixWorld));
      }
    }
  });
}

/** How far apart two parts of the ferris wheel's way in may stand and still read as one thing. */
const GATE_MEETS = 0.15;
/** How far the wheel may reach into the gate and still be no more than an outline touching it. */
const GATE_BUILT_THROUGH = 0.07;
/** Spacing of the lines laid across each face of the gate to find anything piercing it. */
const GATE_FACE_STEP = 0.05;
/** How much of the pier's front the paving must meet: a child and a pet side by side, with room. */
const PIER_PAVED = 2;
/** The farthest from the booth's window she may be put down after the ride: near enough that both are on her screen. */
const EXIT_NEAR_BOOTH = 6;

/**
 * **The Space Ferris Wheel's way in is part of the wheel, plain to see, and
 * open; and she is put down beside it.**
 *
 * Jim, 17 Dec 2026: *"build the booth into the model of the ferris wheel"*, and
 * *"the path needs to go right up to it"*; 29 Dec: *"a bit hard to find. Move it
 * out a bit and make it bigger. Also check where the player comes out after
 * riding"*, and *"integrated with the ride, but also obvious"*. Measured on the
 * park that was built, off what is drawn:
 *
 * 1. **One thing.** The pier meets the launch pad, and the booth and the gate's
 *    post stand on or against the pier, each within {@link GATE_MEETS}.
 * 2. **As big as any ride's booth, and further out than any leg.** The booth is
 *    drawn at least as wide as the shared ticket booth, and stands beyond the
 *    wheel's feet towards the path.
 * 3. **Nothing of the standing wheel is built through it**: lines laid
 *    {@link GATE_FACE_STEP} apart across every face of every part. Lines, not
 *    vertices — a leg has vertices only at its two ends.
 * 4. **She can walk in.** Her own body, walked by the game's rules from the
 *    plot's doormat along the path, gets up on to the pier, under the name and
 *    on to the target.
 *    The control walks at the booth instead, and must be stopped.
 * 5. **The path runs right up to it**: {@link PIER_PAVED} of the pier's front is
 *    met by paving, and her serving spot stands on it.
 * 6. **Where she gets off** is on that paving, clear for her body, not on the
 *    serving spot, and within {@link EXIT_NEAR_BOOTH} of it. Where the ride's
 *    own code sets her down is what is measured, and the paths' node must be it.
 */
const theFerrisGateIsPartOfTheWheel: Invariant = (facts) => {
  const wrong: string[] = [];
  const say = (what: string): number => wrong.push(`seed ${facts.seed}: ${what}`);
  const kiosk = facts.stalls.find((stall) => stall.id === 'spaceFerrisWheel');
  let root: Object3D = facts.world.anchorPlots.group;
  while (root.parent) root = root.parent;
  const wheel = root.getObjectByName('prop.ferrisWheel');
  const anchor = wheel?.parent?.userData.anchor as { readonly entrance: readonly [number, number] } | undefined;
  const deck = wheel?.getObjectByName('ferris-deck');
  const pier = kiosk?.group.getObjectByName('ferris-pier');
  const exit = facts.ferrisSetsDownAt;
  const node = facts.exits.find(({ id }) => id === 'exit-ferrisWheel');
  const parts = new Map(['ferris-kiosk-booth', 'ferris-kiosk-fins', 'ferris-gate-post', 'ferris-gate-beam', 'ride-sign'].map((name) => [name, kiosk?.group.getObjectByName(name)]));
  const missing = [...Object.entries({ kiosk, wheel, anchor, 'ferris-deck': deck, 'ferris-pier': pier, 'exit-ferrisWheel': node }), ...parts].filter(([, found]) => !found).map(([name]) => name);
  if (!kiosk || !wheel || !anchor || !deck || !pier || !node || missing.length > 0) return [`seed ${facts.seed}: no ${missing.join(', ')} in the built park, so the ferris wheel's way in was not measured`];
  root.updateMatrixWorld(true);

  /** A drawn thing's vertices in the wheel's own frame, and their box. */
  const inWheel = (drawn: Object3D): { points: Vector3[]; box: Box3 } => {
    const points: Vector3[] = [];
    eachDrawnVertex(drawn, null, (vertex) => points.push(wheel.worldToLocal(vertex.clone())));
    return { points, box: new Box3().setFromPoints(points) };
  };
  const planGap = (points: readonly Vector3[], box: Box3): number =>
    Math.min(...points.map((p) => Math.hypot(Math.max(box.min.x - p.x, 0, p.x - box.max.x), Math.max(box.min.z - p.z, 0, p.z - box.max.z))));

  // --- 1. one thing, and 2. how big and how far out -------------------------
  const drawnPier = inWheel(pier);
  const booth = inWheel(parts.get('ferris-kiosk-booth')!);
  const post = inWheel(parts.get('ferris-gate-post')!);
  const gaps = { 'the pier from the launch pad': planGap(drawnPier.points, inWheel(deck).box), 'the booth from the pier': planGap(booth.points, drawnPier.box), "the gate's post from the pier": planGap(post.points, drawnPier.box) };
  for (const [what, gap] of Object.entries(gaps)) if (!(gap <= GATE_MEETS)) say(`${what} is ${gap.toFixed(2)} m, over ${GATE_MEETS} m: beside the ride, not part of it`);
  const size = booth.box.getSize(new Vector3());
  const middle = booth.box.getCenter(new Vector3());
  if (!(Math.min(size.x, size.z) >= TICKET_BOOTH_WIDTH)) say(`the ferris wheel's booth is ${Math.min(size.x, size.z).toFixed(2)} m across, smaller than any other ride's (${TICKET_BOOTH_WIDTH} m)`);
  if (!(booth.box.max.x < FERRIS_BASE_RECT.x0)) say(`the ferris wheel's booth stands in among its feet: its back is at ${booth.box.max.x.toFixed(2)} m, and the feet reach out to ${FERRIS_BASE_RECT.x0.toFixed(2)} m`);

  // --- 3. nothing of the standing wheel through any part of it --------------
  const turning = wheel.getObjectByName('wheel');
  const targets: Object3D[] = [];
  wheel.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    for (let up: Object3D | null = object; up; up = up.parent) if (up === deck.parent || up === turning) return;
    targets.push(object);
  });
  const ray = new Raycaster();
  const from = new Vector3();
  const to = new Vector3();
  const local = new Vector3();
  let lines = 0;
  const pierced: string[] = [];
  for (const [name, part] of parts) {
    const box = new Box3();
    eachDrawnVertex(part!, null, (vertex) => box.expandByPoint(part!.worldToLocal(local.copy(vertex))));
    // Shrunk by the allowance, but never by more than a quarter of a thin part.
    for (const axis of ['x', 'y', 'z'] as const) {
      const inset = Math.min(GATE_BUILT_THROUGH, (box.max[axis] - box.min[axis]) / 4);
      box.min[axis] += inset;
      box.max[axis] -= inset;
    }
    for (const along of ['x', 'y', 'z'] as const) {
      const [a, b] = (['x', 'y', 'z'] as const).filter((axis) => axis !== along) as ['x' | 'y' | 'z', 'x' | 'y' | 'z'];
      for (const [across, fixed] of [[a, b], [b, a]] as const) for (const side of [box.min[fixed], box.max[fixed]]) {
        const count = Math.max(1, Math.ceil((box.max[across] - box.min[across]) / GATE_FACE_STEP));
        for (let k = 0; k <= count; k += 1) {
          from[along] = box.min[along];
          from[across] = box.min[across] + ((box.max[across] - box.min[across]) * k) / count;
          from[fixed] = side;
          to.copy(from);
          to[along] = box.max[along];
          part!.localToWorld(from);
          part!.localToWorld(to);
          ray.far = from.distanceTo(to);
          ray.set(from, to.sub(from).normalize());
          lines += 1;
          const hit = ray.intersectObjects(targets, false)[0];
          if (hit && pierced.length < 4) pierced.push(`'${hit.object.name || (hit.object as Mesh).geometry.type}' through '${name}'`);
        }
      }
    }
  }
  if (lines === 0 || targets.length === 0) say(`${lines} lines against ${targets.length} parts of the wheel: clause 3 measured nothing`);
  if (pierced.length > 0) say(`the ferris wheel is built through its own gate — ${pierced.join('; ')}`);

  // --- 4. the walk in -------------------------------------------------------
  const physics = facts.world.physics;
  const planOf = (lx: number, lz: number): Vector3 => unplaceFromSphere(wheel.localToWorld(new Vector3(lx, 0, lz)));
  const [doorX, doorZ] = anchor.entrance;
  /** Walks her own body through `stops`, up steps as she climbs them: how far it got, metres, of how far, and where it was stopped. */
  const walk = (stops: readonly (readonly [number, number])[]): { got: number; of: number; stoppedAt: readonly [number, number] | null } => {
    // A child of the crowd standing at the doormat is not the gate's doing.
    const theyAreBack = sendTheCrowdAway(physics);
    const walker = new BodyWalker(physics, 'her, walking in to the ferris wheel');
    const [startX, startZ] = stops[0]!;
    walker.stand(startX, groundHeightAt(facts, startX, startZ), startZ);
    let got = 0;
    let of = 0;
    let stoppedAt: readonly [number, number] | null = null;
    stops.slice(1).forEach(([tx, tz], leg) => {
      const [px, pz] = stops[leg]!;
      const span = Math.hypot(tx - px, tz - pz);
      of += span;
      if (stoppedAt) return;
      for (let frame = 0; frame < (span / 0.06) * 1.5; frame += 1) {
        const [dx, dz] = [tx - walker.feet.x, tz - walker.feet.z];
        const left = Math.hypot(dx, dz);
        if (left < 0.1) break;
        walker.step((dx / left) * Math.min(0.06, left), (dz / left) * Math.min(0.06, left), 1 / 60);
      }
      const left = Math.hypot(tx - walker.feet.x, tz - walker.feet.z);
      got += Math.max(0, span - left);
      if (left > 0.3) stoppedAt = [walker.feet.x, walker.feet.z];
    });
    walker.dispose();
    theyAreBack();
    return { got, of, stoppedAt };
  };
  const target = planOf((FERRIS_DECK_RECT.x0 + FERRIS_DECK_RECT.x1) / 2, 0);
  const front = planOf(FERRIS_PIER_X, 0);
  const walkIn = walk([[doorX, doorZ], [front.x, front.z], [target.x, target.z]]);
  if (walkIn.stoppedAt) say(`walking in from the ferris wheel's doormat, she is stopped after ${walkIn.got.toFixed(1)} of ${walkIn.of.toFixed(1)} m, at ${fmt(walkIn.stoppedAt)}`);
  const at = planOf(middle.x, middle.z);
  const walkAtBooth = walk([[doorX, doorZ], [at.x, at.z]]);
  if (!walkAtBooth.stoppedAt) say('the control walked through the ferris booth: clause 4 cannot see a wall');

  // --- 5. the paving, and 6. where she gets off -------------------------------
  const layers = drawnPathLayers(facts);
  if (typeof layers === 'string') return [...wrong, `seed ${facts.seed}: ${layers}`];
  const raster = rasterisePaving(layers, PAVING_CELL);
  const paved = (x: number, z: number): boolean => isPaved(raster, cellOf(raster, x, z));
  let frontPaved = 0;
  for (let lz = drawnPier.box.min.z; lz < drawnPier.box.max.z; lz += 0.05) {
    const p = planOf(drawnPier.box.min.x - PAVING_CELL, lz);
    if (paved(p.x, p.z)) frontPaved += 0.05;
  }
  if (frontPaved < PIER_PAVED) say(`the paving meets ${frontPaved.toFixed(2)} m of the ferris pier's ${(drawnPier.box.max.z - drawnPier.box.min.z).toFixed(1)} m front, less than ${PIER_PAVED} m: the path stops short of the ride`);
  if (!paved(kiosk.standX, kiosk.standZ)) say(`the ferris booth's serving spot ${fmt([kiosk.standX, kiosk.standZ])} is not on the paving`);
  const apart = Math.hypot(exit.x - node.x, exit.z - node.z);
  if (!(apart < 0.05)) say(`the ferris wheel puts her down ${apart.toFixed(2)} m from where the park's paths have its exit`);
  const off = Math.hypot(exit.x - kiosk.standX, exit.z - kiosk.standZ);
  if (!paved(exit.x, exit.z)) say(`the ferris wheel puts her down at ${fmt([exit.x, exit.z])}, off the paving`);
  if (!facts.isStandable(exit.x, exit.z)) say(`the ferris wheel puts her down at ${fmt([exit.x, exit.z])}, where her body does not fit`);
  if (off > EXIT_NEAR_BOOTH || off < WALKABLE_GAP) say(`the ferris wheel puts her down ${off.toFixed(2)} m from its serving spot, not between ${WALKABLE_GAP} and ${EXIT_NEAR_BOOTH} m`);

  process.stderr.write(
    `theFerrisGateIsPartOfTheWheel: seed ${facts.seed}: booth ${size.x.toFixed(2)} by ${size.z.toFixed(2)} m, ${size.y.toFixed(2)} m high, ${(-middle.x).toFixed(2)} m out from the axle's line; ` +
      `${Object.entries(gaps).map(([what, gap]) => `${what} ${gap.toFixed(2)} m`).join(', ')}; ${lines} lines against ${targets.length} parts of the wheel, ${pierced.length} pierced; ` +
      `she walks in ${walkIn.got.toFixed(1)} of ${walkIn.of.toFixed(1)} m (the control ${walkAtBooth.got.toFixed(1)} of ${walkAtBooth.of.toFixed(1)}); ${frontPaved.toFixed(2)} m of the pier's front paved; put down ${off.toFixed(2)} m from the serving spot\n`,
  );
  return wrong;
};

/**
 * **Everything in the park a path can lead to**, for {@link everyPathLeadsToSomething}
 * and {@link everyPathEarnsItsPaving}: what a child can press or walk in at, as
 * the built game lists it (its zones, less the flowers, which grow anywhere),
 * every plot's and stall's way in, the feet of the two stations' stairs, the
 * balloon's stepping stones, the ball pit from each side, the fountain and the gate. Where a ride puts her down is not one: she is
 * there already, and has done with the ride.
 */
function pathUses(facts: ParkFacts): PathUse[] {
  const uses: PathUse[] = facts.world
    .interactZones()
    .filter((zone) => defaultVerb(zone) !== 'Pick')
    .map((zone) => ({ id: zone.id, x: zone.standX, z: zone.standZ }));
  uses.push(...facts.entrances.map(({ id, x, z }) => ({ id, x, z })));
  uses.push(...facts.pathNodes.filter((node) => node.kind === 'gate' || node.kind === 'plaza' || node.id.startsWith('stairs-')).map(({ id, x, z, reach }) => ({ id, x, z, reach })));
  // The ball pit is climbed into from any side, so each side of it is a place to come to.
  const { pitX, pitZ, pitReach } = facts.slideLanding;
  for (let side = 0; side < 8; side += 1) {
    const a = (side / 8) * Math.PI * 2;
    uses.push({ id: 'the ball pit', x: pitX + Math.cos(a) * pitReach, z: pitZ + Math.sin(a) * pitReach });
  }
  let root: Object3D = facts.world.garden.group;
  while (root.parent) root = root.parent;
  root.updateMatrixWorld(true);
  // The stairs up to a ride. She walks in to the Rail Race's under the front landing, so that is part of them.
  const flights: [string, Object3D, number][] = [];
  root.traverse((object) => {
    if (object.name === 'rail-race-station-flight-1') flights.push(["the Rail Race's stairs", object, STATION_LANDING_DEPTH]);
    if (/:stairs (in|out)$/.test(object.name)) flights.push(["a big ride's stairs", object, 0]);
  });
  for (const [id, flight, reach] of flights) {
    // Its lowest tread: the flight's own foundation goes on down into the ground.
    let foot = { up: Infinity, x: 0, z: 0 };
    eachDrawnVertex(flight, null, (vertex) => {
      const up = altitude(Geo.fromWorldVector(vertex));
      if (up > 0.05 && up < foot.up) foot = { up, x: vertex.x, z: vertex.z };
    });
    uses.push({ id, x: foot.x, z: foot.z, reach });
  }
  // The balloon's stones lead on from the paving across the lawn.
  const stones = root.getObjectByName('hotAirBalloon:stones');
  if (stones instanceof InstancedMesh) {
    const at = new Matrix4();
    for (let i = 0; i < stones.count; i += 1) {
      stones.getMatrixAt(i, at);
      const stone = new Vector3().setFromMatrixPosition(at.premultiply(stones.matrixWorld));
      uses.push({ id: "the balloon's stepping stones", x: stone.x, z: stone.z });
    }
  }
  return uses;
}

/**
 * **Every path leads to something.**
 *
 * Jim, 29 Dec 2026: *"There seems to be a remaining path that in the past only
 * led to the old ticket booth but now does nothing"*. {@link noPathEndsNowhere}
 * could not see it: the ribbon did reach its node, the spot on open lawn where
 * the ferris wheel used to put her down. A node is a fact of the graph; a child
 * sees paving that stops in the grass.
 *
 * So this reads the drawn paving alone. Wherever it stops (`pavingTips`),
 * something she can use ({@link pathUses}) must be within {@link LEADS_TO}. A
 * lamp, a wall, a tree or a ride's pylon is not something she can use, and the
 * old path ended by a pylon.
 *
 * The control lays that path again in thought: a ribbon of paint out on to the
 * barest lawn of the park, whose tip must be found, and lead to nothing.
 */
const everyPathLeadsToSomething: Invariant = (facts) => {
  const layers = drawnPathLayers(facts);
  if (typeof layers === 'string') return [layers];
  const raster = rasterisePaving(layers, PURPOSE_CELL);
  const uses = pathUses(facts);
  const nearest = (at: readonly [number, number]): { id: string; off: number } =>
    uses.reduce((best, use) => (offUse(use, at) < best.off ? { id: use.id, off: offUse(use, at) } : best), { id: 'nothing', off: Infinity });
  const wrong: string[] = [];
  const tips = pavingTips(raster).map((at) => ({ at, use: nearest(at) }));
  for (const { at, use } of tips) {
    if (use.off > LEADS_TO) wrong.push(`seed ${facts.seed}: a path stops at ${fmt(at)}, and the nearest thing a child can use, ${use.id}, is ${use.off.toFixed(1)} m off: a path to nothing`);
  }
  if (tips.length < 5) wrong.push(`seed ${facts.seed}: only ${tips.length} ends of paths found: this measured nothing`);

  // The control: 10 m of path, 2.7 m wide, laid across bare lawn.
  const [long, wide] = [Math.round(10 / PURPOSE_CELL), 9];
  let laid: readonly [number, number] | null = null;
  for (let a = 0; a < 400 && !laid; a += 1) {
    const k = cellOf(raster, Math.cos(a * 2.4) * (12 + a * 0.2), Math.sin(a * 2.4) * (12 + a * 0.2));
    const cells = Array.from({ length: (long + 8) * (wide + 8) }, (_, i) => k + (i % (long + 8)) - 4 + (Math.floor(i / (long + 8)) - 4) * raster.cols);
    if (cells.some((c) => c < 0 || c >= raster.lo.length || isPaved(raster, c))) continue;
    const at = cellCentre(raster, k + long - 5 + 4 * raster.cols);
    if (nearest(at).off < LEADS_TO + 5) continue;
    const lo = raster.lo.slice();
    for (let r = 0; r < wide; r += 1) for (let c = 0; c < long; c += 1) lo[k + c + r * raster.cols] = 0;
    laid = at;
    const caught = pavingTips({ ...raster, lo }).some((tip) => Math.hypot(tip[0] - at[0], tip[1] - at[1]) < 2 && nearest(tip).off > LEADS_TO);
    if (!caught) wrong.push(`seed ${facts.seed}: a path laid on bare lawn, ending at ${fmt(at)}, was not found: this cannot tell a path to nothing`);
  }
  if (!laid) wrong.push(`seed ${facts.seed}: no bare lawn to lay the control on: nothing shows that this can tell a path to nothing`);
  process.stderr.write(
    `everyPathLeadsToSomething: seed ${facts.seed}: ${tips.length} ends of paths, ${uses.length} things to lead to: ` +
      `${tips.map(({ at, use }) => `${fmt(at)} ${use.id} ${use.off.toFixed(1)} m`).join('; ')}; the control ${laid ? `at ${fmt(laid)}` : 'not laid'}\n`,
  );
  return wrong;
};

/**
 * **No path is laid beside one that goes there already.** Jim, 29 Dec 2026:
 * *"get an agent looking for other pointless paths"*. The paint of each ribbon
 * is lifted in turn (`needlessRibbons`): something must then be further from the
 * paving, or some walk on it longer by more than a path's breadth, or the average
 * walk by half a metre. Found so in park 5: five desire streets, each a bulge or a second lane at a corner.
 *
 * Every ribbon but the ring is asked. One with no paint of its own is not: there
 * is nothing of it to see. How many of each is said on every run.
 */
const everyPathEarnsItsPaving: Invariant = (facts) => {
  const layers = drawnPathLayers(facts);
  if (typeof layers === 'string') return [layers];
  const surface = layers.find((mesh) => mesh.name === 'path-surface')!;
  const edges = new Map(facts.pathEdges.map((edge) => [edge.name, edge]));
  const { needless, asked, unseen } = needlessRibbons(surface, pathUses(facts), facts.pathNodes, (name) => {
    const edge = edges.get(name);
    return edge && !edge.backbone ? edge.halfWidth * 2 : null;
  });
  const wrong = needless.map(
    ({ name, at, own, saves, mean }) =>
      `seed ${facts.seed}: ${name}, ${own.toFixed(1)} m² of paving round ${fmt(at)}, leads to nothing else and shortens no walk by more than ${saves.toFixed(1)} m, nor the average one by more than ${mean.toFixed(2)} m: the paving beside it goes there already`,
  );
  if (asked.length < 10) wrong.push(`seed ${facts.seed}: only ${asked.length} ribbons asked: this measured nothing`);
  process.stderr.write(`everyPathEarnsItsPaving: seed ${facts.seed}: ${asked.length} ribbons asked, ${needless.length} needless; ${unseen} more lie wholly on other paving and were not asked\n`);
  return wrong;
};

/** A patch of grass smaller than this, square metres, is a slit between two kerbs, not a piece of lawn. */
const LAWN_SEEN = 0.5;

/**
 * **No scrap of lawn is left inside the paving**: grass with a path on every
 * side has room for a child to stand on it, her own radius all round, or it is
 * paved (`procgen/world/lawnScraps.ts`). Jim, 29 Dec 2026, of the tiny square
 * in the path south of park 5's arcade. Read off the paint and its kerbs.
 */
const noScrapOfLawnInThePaving: Invariant = (facts) => {
  const layers = drawnPathLayers(facts);
  if (typeof layers === 'string') return [layers];
  const cell = 0.1;
  const lawns = enclosedLawns(rasterisePaving(layers, cell), cell).filter((lawn) => lawn.area >= LAWN_SEEN);
  process.stderr.write(
    `noScrapOfLawnInThePaving: seed ${facts.seed}: ${lawns.length} small lawns with paving all round: ` +
      `${lawns.map(({ at, area, room }) => `${fmt(at)} ${area.toFixed(1)} m², ${room.toFixed(2)} m clear`).join('; ') || 'none, so this asserted nothing'}\n`,
  );
  // A cell's width of doubt: the generator measured the same patch without a raster.
  return lawns
    .filter((lawn) => lawn.room < PLAYER_RADIUS - cell)
    .map(({ at, area, room }) => `seed ${facts.seed}: ${area.toFixed(1)} m² of grass at ${fmt(at)} is shut in by paving with ${room.toFixed(2)} m clear round its middle, and a child is ${PLAYER_RADIUS} m: a scrap of lawn in the path`);
};

/**
 * **Every booth fits the plot the layout made room for.** Measured on the
 * built park: each booth's drawing (its solid meshes, outlines aside), in the
 * booth's own frame so the planet's lean cannot stretch it, reaches no further
 * from its middle than the `boundingRadius` of the plot the layout placed it
 * on (`stall.<id>`).
 *
 * The rule the Spooky House's rebuild (Jim, 16 Dec 2026: *"model in blender
 * please"*) has to answer to: it became a 7 × 6 m house reaching 5.2 m from
 * its middle, where the booth it replaced had a 3.4 m plot. The park makes
 * room by solving the layout with the house's own plot, and backtracking
 * where that refuses — never by drawing a house over a stall's plot, which a
 * park solved before the change, or a booth drawn larger than its manifest
 * entry, would be. The ferris kiosk has no plot of its own (it is placed by
 * relation to the wheel), so it is named as unmeasured on every run.
 */
const boothsFitTheirPlots: Invariant = (facts) => {
  const wrong: string[] = [];
  const unplotted: string[] = [];
  let worst = { id: '', reach: 0, plot: 0 };
  const toLocal = new Matrix4();
  const point = new Vector3();
  for (const stall of facts.stalls) {
    const plot = facts.plots.find((candidate) => candidate.id === `stall.${stall.id}`);
    if (!plot) {
      unplotted.push(stall.id);
      continue;
    }
    stall.group.updateMatrixWorld(true);
    const groupInverse = new Matrix4().copy(stall.group.matrixWorld).invert();
    let reach = 0;
    stall.group.traverse((object) => {
      if (!(object instanceof Mesh) || !object.castShadow || isOutlineMesh(object)) return;
      const position = object.geometry.getAttribute('position');
      if (!position) return;
      toLocal.multiplyMatrices(groupInverse, object.matrixWorld);
      for (let i = 0; i < position.count; i += 1) {
        point.fromBufferAttribute(position, i).applyMatrix4(toLocal);
        reach = Math.max(reach, Math.hypot(point.x, point.z));
      }
    });
    if (reach === 0) {
      wrong.push(`seed ${facts.seed}: the '${stall.id}' booth has no solid drawn mesh to measure — nothing was measured`);
      continue;
    }
    if (reach / plot.boundingRadius > worst.reach / (worst.plot || 1)) worst = { id: stall.id, reach, plot: plot.boundingRadius };
    if (reach > plot.boundingRadius + 1e-3) {
      wrong.push(
        `seed ${facts.seed}: the '${stall.id}' booth is drawn reaching ${reach.toFixed(3)} m from its middle, ` +
          `and the layout made room for ${plot.boundingRadius.toFixed(3)} m (plot '${plot.id}') — it stands over ` +
          'ground the park gave to something else',
      );
    }
  }
  process.stderr.write(
    `  boothsFitTheirPlots seed ${facts.seed}: ${facts.stalls.length - unplotted.length} booths measured against ` +
      `their plots; closest fit '${worst.id}' ${worst.reach.toFixed(3)} of ${worst.plot.toFixed(3)} m; ` +
      `no plot of their own, so unmeasured: ${unplotted.join(', ') || 'none'}\n`,
  );
  return wrong;
};

/** A child looking for the way onto a ride looks beside it: this far from the ride's drawn edge at most, metres. */
const BOOTH_BESIDE_ITS_RIDE = 4.5;
/** …and this far, walked, from the end of the ride's own path to the booth's window. */
const BOOTH_FROM_ITS_PATH = 10;
/** How high off the ground under it a thing must be to be in the way of a booth's front, out to behind her as she stands at its window. */
const BOOTH_FRONT_LOWEST = 0.35;
/** How far towards the camera a booth's front is looked for from. */
const CAMERA_PITCH = (CAMERA_PITCH_DEGREES * Math.PI) / 180;
const CAMERA_REACH = 18;

/** The ground rides that are got onto at a booth, and the drawn group each ride is. */
const BOOTH_RIDE_GROUPS: Readonly<Record<string, string>> = {
  dodgems: 'anchor:dodgems',
  waterFight: 'anchor:waterFight',
  hotAirBalloon: 'hotAirBalloon:deck',
};

/** The convex hull of some points on the ground, in order round it. */
function hullOnTheGround(points: readonly (readonly [number, number])[]): readonly (readonly [number, number])[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: readonly (readonly [number, number])[]): (readonly [number, number])[] => {
    const out: (readonly [number, number])[] = [];
    for (const p of list) {
      while (out.length > 1) {
        const [a, b] = [out[out.length - 2] as readonly [number, number], out[out.length - 1] as readonly [number, number]];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

/**
 * **A ground ride's ticket booth stands beside its ride, in plain sight.**
 *
 * Jim, 26 Dec 2026: *"A lot of the attractions have stalls that are used to
 * access them quite far from the attraction itself... If there's an entrance it
 * needs to be more obvious like a ticket booth and right next to the attraction
 * itself."* The Dodgems' was 22 m off behind the rink and the Water Fight's 20.
 *
 * Measured off the drawn park: the booth's body to the ride's drawn edge, the
 * end of the ride's path to where she stands at the window, the ground in front
 * of the window and the board, and both as the game's camera sees them. And she
 * can walk all the way round it.
 */
const rideBoothsStandByTheirRides: Invariant = (facts) => {
  const wrong: string[] = [];
  const said: string[] = [];
  let root: Object3D = facts.world.anchorPlots.group;
  while (root.parent) root = root.parent;
  root.updateMatrixWorld(true);
  const scenery: Mesh[] = [];
  root.traverseVisible((object) => {
    // A lamp's pool of light on the grass stands nowhere and hides nothing.
    if (object instanceof Mesh && ![object, object.parent].some((one) => one?.name.startsWith('lamp-ground-glow'))) scenery.push(object);
  });
  const zones = facts.world.interactZones();
  const ray = new Raycaster();
  for (const [id, rideName] of Object.entries(BOOTH_RIDE_GROUPS)) {
    if (id === 'hotAirBalloon' && !facts.world.balloon) {
      said.push('no balloon in this park');
      continue;
    }
    const booth = root.getObjectByName(`stall:${id}`);
    const ride = root.getObjectByName(rideName);
    const zone = zones.find((one) => one.id === `stall:${id}` || one.id === `${id}-booth`);
    if (!booth || !ride || !zone) {
      wrong.push(`seed ${facts.seed}: ${id} has ${!booth ? 'no booth' : !ride ? `no '${rideName}'` : 'nothing to press at its booth'} in the built park`);
      continue;
    }
    // Everything of the booth she goes round, on the ground.
    const body: (readonly [number, number])[] = [];
    const inBooth = new Vector3();
    // Its own size as drawn: how high, how wide, how far forward.
    let tall = 0;
    let half = 0;
    let nose = 0;
    eachDrawnVertex(booth, null, (v) => {
      booth.worldToLocal(inBooth.copy(v));
      tall = Math.max(tall, inBooth.y);
      half = Math.max(half, Math.abs(inBooth.x));
      nose = Math.max(nose, inBooth.z);
      // Its awning too: she and the step she takes do not fit under its edge.
      // Set down on the ground under it, the way the booth leans.
      if (inBooth.y >= KID_HEIGHT + 0.5) return;
      booth.localToWorld(inBooth.setY(0));
      body.push([inBooth.x, inBooth.z]);
    });
    const outline = hullOnTheGround(body);
    const ground: (readonly [number, number])[] = [];
    // Not the plot's hidden placeholder, which is wider than the ride.
    ride.traverseVisible((part) => {
      if (part instanceof Mesh) eachDrawnVertex(part, null, (v) => ground.push([v.x, v.z]));
    });
    if (id === 'waterFight') {
      // Its lawn is painted on the grass, not a mesh of its own (`world/mownLawn.ts`).
      const lawn = (root.getObjectByName('terrain') as Mesh<BufferGeometry, Material> | undefined)?.material.userData['mownLawn'] as [number, number][] | undefined;
      if (!lawn) wrong.push(`seed ${facts.seed}: no mown lawn is painted on the grass at the Water Fight`);
      else ground.push(...lawn);
    }
    const edge = hullOnTheGround(ground);
    const gap = Math.min(...outline.map(([x, z]) => Math.max(0, distanceOutsideHull(x, z, edge))));
    if (!(gap <= BOOTH_BESIDE_ITS_RIDE)) wrong.push(`seed ${facts.seed}: the ${id} booth stands ${gap.toFixed(1)} m from its ride, more than ${BOOTH_BESIDE_ITS_RIDE} m`);

    const anchor = ride.userData.anchor as { readonly entrance: readonly [number, number] } | undefined;
    const walk = anchor ? Math.hypot(anchor.entrance[0] - zone.standX, anchor.entrance[1] - zone.standZ) : 0;
    if (!(walk <= BOOTH_FROM_ITS_PATH)) wrong.push(`seed ${facts.seed}: the ${id} booth's window is ${walk.toFixed(1)} m from where the ride's path ends, more than ${BOOTH_FROM_ITS_PATH} m`);

    // What stands before it, and what comes between it and the camera.
    const mine = new Set<Object3D>();
    booth.traverse((object) => void mine.add(object));
    const middle = booth.getWorldPosition(new Vector3());
    const others = scenery.filter((mesh) => {
      if (mine.has(mesh)) return false;
      if (mesh instanceof InstancedMesh) return true;
      if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
      const sphere = mesh.geometry.boundingSphere?.clone().applyMatrix4(mesh.matrixWorld);
      return sphere !== undefined && sphere.distanceToPoint(middle) < CAMERA_REACH + 4;
    });
    const before = new Set<string>();
    const front = Math.hypot(zone.standX - middle.x, zone.standZ - middle.z) + PLAYER_RADIUS;
    for (const mesh of others) {
      eachDrawnVertex(mesh, null, (v) => {
        if (v.distanceToSquared(middle) > 64) return;
        booth.worldToLocal(inBooth.copy(v));
        if (Math.abs(inBooth.x) < half && inBooth.z > nose && inBooth.z < front && altitudeAt(v.x, v.y, v.z) > BOOTH_FRONT_LOWEST && inBooth.y < tall) before.add(nameOf(mesh));
      });
    }
    if (before.size > 0) wrong.push(`seed ${facts.seed}: ${[...before].join(', ')} within ${front.toFixed(1)} m of the front of the ${id} booth`);
    // The way to the camera, which leans with the planet as the booth does.
    const up = upAt(middle.x, middle.y, middle.z, new Vector3());
    const toCamera = new Vector3(Math.sin(CAMERA_FACING_YAW), 0, Math.cos(CAMERA_FACING_YAW)).projectOnPlane(up).setLength(Math.cos(CAMERA_PITCH)).addScaledVector(up, Math.sin(CAMERA_PITCH));
    let hidden = 0;
    let looked = 0;
    const by = new Set<string>();
    for (let x = 0.1 - half; x < half; x += 0.2) {
      for (let y = 1.2; y < tall; y += 0.2) {
        const face = booth.localToWorld(new Vector3(x, y, nose + 0.05));
        ray.set(face, toCamera);
        ray.far = CAMERA_REACH;
        looked += 1;
        const hit = ray.intersectObjects(others, false)[0];
        if (hit) {
          hidden += 1;
          by.add(nameOf(hit.object));
        }
      }
    }
    if (hidden > 0) wrong.push(`seed ${facts.seed}: ${[...by].join(', ')} between the camera and ${hidden} of ${looked} points on the front of the ${id} booth`);

    // All the way round it, on her own feet.
    const shut: string[] = [];
    const ROUND = 24;
    for (let k = 0; k < ROUND; k += 1) {
      const a = (k / ROUND) * Math.PI * 2;
      // Out on this bearing to where she is just clear of its own outline.
      let [x, z] = [middle.x, middle.z];
      while (distanceOutsideHull(x, z, outline) < PLAYER_RADIUS + 0.1) [x, z] = [x + Math.sin(a) * 0.05, z + Math.cos(a) * 0.05];
      if (!standableOn(facts, x, groundHeightAt(facts, x, z), z)) shut.push(`(${x.toFixed(1)}, ${z.toFixed(1)})`);
    }
    if (shut.length > 0) wrong.push(`seed ${facts.seed}: she cannot stand at ${shut.length} of ${ROUND} places round the ${id} booth: ${shut.join(' ')}`);
    said.push(`${id} ${gap.toFixed(2)} m from its ride, ${walk.toFixed(1)} m from its path's end, ${looked} points looked at`);
  }
  process.stderr.write(`  rideBoothsStandByTheirRides seed ${facts.seed}: ${said.join('; ')}\n`);
  return wrong;
};

function nameOf(object: Object3D): string {
  for (let up: Object3D | null = object; up; up = up.parent) if (up.name) return `'${up.name}'`;
  return 'something unnamed';
}

/** How far a point is outside a convex outline on the ground, metres; negative inside. */
function distanceOutsideHull(x: number, z: number, hull: readonly (readonly [number, number])[]): number {
  let best = Infinity;
  let inside = true;
  hull.forEach(([ax, az], i) => {
    const [bx, bz] = hull[(i + 1) % hull.length] as readonly [number, number];
    const [dx, dz] = [bx - ax, bz - az];
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz));
    if (dx * (z - az) - dz * (x - ax) < 0) inside = false;
  });
  return inside ? -best : best;
}

/**
 * **Every stall is drawn, claimed and solid in the same place, and its counter
 * is still usable there.**
 *
 * This is the invariant a stall's `accommodate` has to answer to. A booth may
 * now **step aside** during the world phase (`world/stallsFeature.ts`) when a
 * feature that needs the space more is refused by it — and a move is three
 * things that must happen together, none of which is derived from the others:
 * the prop's group moves, its solids follow its drawing, and the registry's
 * claims for it are re-committed. Nothing in this codebase derives
 * a collider from a mesh, so a booth a child can see in one place and walk
 * through in another is one forgotten line away, and it would render
 * perfectly, screenshot perfectly and be wrong only when she leant on it.
 *
 * Four clauses, all measured off the built park:
 *
 * 1. **Every stall was measurable.** `facts.stallsMissing` names any booth
 *    with no group in the scene or no interact zone. A shorter list that says
 *    nothing is how a check quietly stops covering something.
 * 2. **Claimed where drawn.** The claims `boothFootprint.ts` produces for the
 *    booth *at the position its own group is drawn at* must all be in the
 *    registry under `stalls`. This is the clause that catches a mesh that
 *    moved without its claim, and a claim that moved without its mesh.
 * 3. **Solid where drawn.** A booth is solid as it is drawn (#891: each part
 *    of its drawing is made solid by the class that draws it, owned
 *    `'booth'`), so this asks where the *drawing* has material. Where it has
 *    a wall across a claimed side's middle, a column on that middle meets one
 *    of the booth's solids; where it is open (the face painter's and the
 *    keychain shop's sides are not walls), each drawn corner post near the
 *    side's ends has a booth solid on its own axis at shoulder height. That
 *    is stricter about the drawing than "every claimed wall is solid", and it
 *    is the clause that catches a mesh that moved without its solid — the
 *    registry cannot see that, because the registry is not the physics world.
 * 4. **The counter is still usable.** The stand point the built interact zone
 *    sends a child to must be somewhere a `PLAYER_RADIUS` body stands, and
 *    must be covered by this booth's own `walkable` claim — `keepOutsFor`'s
 *    rule that a new collider must never cost a child somewhere she is
 *    invited to stand. Thresholds are the game's (`PLAYER_RADIUS`), not the
 *    shift search's.
 *
 * The universal claim-compatibility sweep in
 * `railRaceSupportsAreClaimedAsDrawn` already holds every `stalls` claim
 * against every other feature's, so "nothing else stands in a booth" is not
 * restated here.
 *
 * **Coverage is announced on every run**, to stderr, including the number of
 * booths that actually stepped aside — which is zero on every pool seed today.
 * A seed where none moved proves the resting case and nothing more, and this
 * has to say so rather than let a green line imply it exercised the move.
 */
const stallsAreDrawnClaimedAndSolidTogether: Invariant = (facts) => {
  const wrong: string[] = [];
  for (const missing of facts.stallsMissing) {
    wrong.push(
      `seed ${facts.seed}: stall ${missing} — nothing in the built park to measure it by, so no ` +
        'clause below covers it',
    );
  }
  const physics = facts.world.physics;
  physics.flush();
  const claimed = facts.world.groundClaims.claimsOf('stalls');
  // The registry holds float64 straight from the builder and the scene holds
  // the same numbers through a float32 world matrix; the same slack
  // `railRaceSupportsAreClaimedAsDrawn` allows for exactly that reason.
  const FLOAT32_SLACK = 1e-3;
  const near = (a: number, b: number): boolean => Math.abs(a - b) <= FLOAT32_SLACK;

  let wallsProbed = 0;
  let wallsDrawn = 0;
  let wallsOpen = 0;
  let postsAsked = 0;
  const askedPosts = new Set<object>();
  let moved = 0;
  let worstShift = 0;
  let worstCentreGap = 0;
  for (const stall of facts.stalls) {
    if (stall.steppedAside > 0) moved += 1;
    worstShift = Math.max(worstShift, stall.steppedAside);
    const at = `(${stall.drawnX.toFixed(2)}, ${stall.drawnZ.toFixed(2)})`;
    const box = stall.box;
    const halfDiagonal = Math.hypot(box.halfWidth, Math.max(box.front, -box.back));

    // --- 1. this booth's four claimed walls ------------------------------
    // Found by proximity to where the booth is *drawn*, never by index: the
    // whole question is whether the registry describes the booth that is on
    // screen, so the claims have to be looked up by the drawn position.
    const mine = claimed.filter((claim) => {
      const shape = claim.shape;
      if (claim.kind !== 'footprint' || shape.shape !== 'capsule') return false;
      const midX = (shape.x1 + shape.x2) / 2;
      const midZ = (shape.z1 + shape.z2) / 2;
      return Math.hypot(midX - stall.drawnX, midZ - stall.drawnZ) <= halfDiagonal + FLOAT32_SLACK;
    });
    if (mine.length !== 4) {
      wrong.push(
        `seed ${facts.seed}: the '${stall.id}' booth is drawn at ${at} and the registry holds ` +
          `${mine.length} "stalls" wall claim(s) within its own body, not 4 — the booth and its ` +
          'claim are not in the same place',
      );
      continue;
    }

    // Its four walls are that booth's box: two of the counter's width, two of
    // its depth. Taken from `boothFootprint.ts`'s box, not from a number typed
    // here, so a booth that is resized stays checked.
    const sides = mine
      .map((claim) => {
        const shape = claim.shape as { x1: number; z1: number; x2: number; z2: number };
        return Math.hypot(shape.x2 - shape.x1, shape.z2 - shape.z1);
      })
      .sort((a, b) => a - b);
    const wantSides = [box.front - box.back, box.front - box.back, box.halfWidth * 2, box.halfWidth * 2].sort(
      (a, b) => a - b,
    );
    if (sides.some((side, i) => !near(side, wantSides[i] as number))) {
      wrong.push(
        `seed ${facts.seed}: the '${stall.id}' booth's claimed walls measure ` +
          `${sides.map((v) => v.toFixed(2)).join(', ')} m but its body is ` +
          `${wantSides.map((v) => v.toFixed(2)).join(', ')} m — the registry is describing some ` +
          'other shape than the booth that was drawn',
      );
    }

    // --- 2. drawn where claimed ------------------------------------------
    // The eight endpoints average to the box's centre (each corner appears in
    // two walls), and the box's centre sits `(front + back) / 2` ahead of the
    // booth's own origin — the only offset there is, and it comes off the box
    // rather than being a tolerance somebody tuned.
    let sumX = 0;
    let sumZ = 0;
    for (const claim of mine) {
      const shape = claim.shape as { x1: number; z1: number; x2: number; z2: number };
      sumX += shape.x1 + shape.x2;
      sumZ += shape.z1 + shape.z2;
    }
    const centreGap = Math.hypot(sumX / 8 - stall.drawnX, sumZ / 8 - stall.drawnZ);
    const allowed = Math.abs((box.front + box.back) / 2) + FLOAT32_SLACK;
    worstCentreGap = Math.max(worstCentreGap, centreGap);
    if (centreGap > allowed) {
      wrong.push(
        `seed ${facts.seed}: the '${stall.id}' booth is drawn at ${at} but the middle of its ` +
          `claimed body is ${centreGap.toFixed(3)} m away (at most ${allowed.toFixed(3)} m is its ` +
          'own box offset) — the booth moved and its claim did not, or the claim moved and the ' +
          'booth did not',
      );
    }

    // --- 3. solid where drawn --------------------------------------------
    // **A booth is solid as it is drawn** (#891: each part of its drawing is
    // made solid by the class that draws it, owned `'booth'`), so the question
    // is asked where the drawing has material, not where the claim says a wall
    // is. For each claimed wall:
    //
    // - **Where the drawing has a wall there** (a ray across its middle, at
    //   knee and at shoulder, meets one of the booth's drawn parts), a column
    //   the claim's width and a child's height tall standing on that middle
    //   meets one of the booth's solids. A wall with no solid is a booth she
    //   walks through.
    // - **Where the drawing is open** (the face painter's and the keychain
    //   shop's sides are not walls), there is no wall to ask and the claim is a
    //   keep-out round open air, which is the claim's to hold. What the drawing
    //   does have there is its corner posts, so each drawn post within
    //   {@link STALL_POST_REACH} of the open side's ends is asked: a point on
    //   its own axis at shoulder height must be inside one of the booth's
    //   solids. (At shoulder height, because a post at the end of a counter
    //   stands in the counter's own column, and a column on the ground there is
    //   met by the counter whether the post has a solid or not.)
    //
    // That is stricter about the drawing than "every claimed wall is solid"
    // ever was, and it is what catches a mesh that moved without its solid: a
    // drawn post whose solid stayed where it was built has open air in it.
    const drawnParts: Mesh[] = [];
    stall.group.traverse((object) => {
      if (object instanceof Mesh && object.castShadow && !isOutlineMesh(object)) drawnParts.push(object);
    });
    const posts = drawnPostsOf(stall.group, drawnParts);
    for (const claim of mine) {
      const shape = claim.shape as { x1: number; z1: number; x2: number; z2: number; halfWidth: number };
      wallsProbed += 1;
      const midX = (shape.x1 + shape.x2) / 2;
      const midZ = (shape.z1 + shape.z2) / 2;
      if (drawnWallAt(facts, drawnParts, shape, midX, midZ)) {
        wallsDrawn += 1;
        const blockers = physics.groundBlockers(midX, midZ, shape.halfWidth, KID_HEIGHT);
        if (blockers === null) {
          wrong.push(`seed ${facts.seed}: the '${stall.id}' booth's wall at (${midX.toFixed(2)}, ${midZ.toFixed(2)}) has no ground under it — nothing was measured there`);
        } else if (!blockers.some((c) => physics.infoOf(c)?.owner === 'booth')) {
          wrong.push(
            `seed ${facts.seed}: the '${stall.id}' booth draws a wall at ` +
              `(${shape.x1.toFixed(2)}, ${shape.z1.toFixed(2)})-(${shape.x2.toFixed(2)}, ` +
              `${shape.z2.toFixed(2)}) and none of the booth's own solids stands in a column on its middle ` +
              `(${blockers.length === 0 ? 'open air' : blockers.map((c) => physics.infoOf(c)?.what ?? 'unnamed').join(', ')}) — ` +
              'a child walks straight through the booth she can see',
          );
        }
        continue;
      }
      wallsOpen += 1;
      for (const post of posts) {
        const reach = Math.min(
          Math.hypot(post.foot.x - shape.x1, post.foot.z - shape.z1),
          Math.hypot(post.foot.x - shape.x2, post.foot.z - shape.z2),
        );
        if (reach > STALL_POST_REACH || askedPosts.has(post)) continue;
        askedPosts.add(post);
        postsAsked += 1;
        if (!solidMeets(facts, post.at, (c) => physics.infoOf(c)?.owner === 'booth')) {
          wrong.push(
            `seed ${facts.seed}: the '${stall.id}' booth draws a post at (${post.foot.x.toFixed(2)}, ${post.foot.z.toFixed(2)}) ` +
              `and none of the booth's own solids is where its drawing is, ${STALL_POST_HEIGHT} m up its axis — ` +
              'the post moved without its solid, or never had one',
          );
        }
      }
    }

    // --- 4. the counter is still usable ----------------------------------
    const standAt = `(${stall.standX.toFixed(2)}, ${stall.standZ.toFixed(2)})`;
    if (!standableOn(facts, stall.standX, groundHeightAt(facts, stall.standX, stall.standZ), stall.standZ)) {
      wrong.push(
        `seed ${facts.seed}: the '${stall.id}' booth sends a child to ${standAt} and there is no ` +
          `room for a ${PLAYER_RADIUS} m body there — the counter cannot be used`,
      );
    }
    const standClaimed = claimed.some((claim) => {
      const shape = claim.shape;
      return (
        claim.kind === 'walkable' &&
        shape.shape === 'disc' &&
        Math.hypot(shape.x - stall.standX, shape.z - stall.standZ) <= FLOAT32_SLACK
      );
    });
    if (!standClaimed) {
      wrong.push(
        `seed ${facts.seed}: the '${stall.id}' booth sends a child to ${standAt}, and no "stalls" ` +
          'walkable claim covers it — nothing stops the next placer putting something solid on ' +
          'the one square metre she has to stand in',
      );
    }
  }

  process.stderr.write(
    `  stallsAreDrawnClaimedAndSolidTogether seed ${facts.seed}: ${facts.stalls.length} booths ` +
      `measured (${facts.stallsMissing.length} unmeasurable), ${wallsProbed} claimed walls: ${wallsDrawn} drawn, each asked ` +
      `for a booth solid in a column on its middle; ${wallsOpen} open as drawn, where ${postsAsked} drawn corner post(s) ` +
      `were asked for a solid on their axis; worst drawn-to-claimed gap ` +
      `${worstCentreGap.toFixed(4)} m; ${moved} booth(s) stepped aside` +
      (moved === 0
        ? ' — NO accommodation ran on this seed, so this run proves the resting case only ' +
          '(scripts/check-stall-accommodate.mts is what proves the move)'
        : `, worst ${worstShift.toFixed(2)} m`) +
      '\n',
  );
  return wrong;
};

/**
 * **The park is furnished** — the anti-vacuity floors. A park with no walls,
 * no trees or no lamps would pass every clearance invariant below vacuously;
 * these are the guard against that. They were `expect` calls inside the
 * registration until the root acceptance loop needed to ask the same question
 * of a park it had not yet accepted (`scripts/lib/acceptedPark.mts`), so they
 * are an invariant like every other now — one owner, asked by both.
 */
const theParkIsFurnished: Invariant = (facts) => {
  const complaints: string[] = [];
  const floor = (count: number, above: number, what: string): void => {
    if (!(count > above)) complaints.push(`${what}: ${count}, needs more than ${above}`);
  };
  // A park with no walls, no trees or no lamps would pass every clearance
  // invariant below vacuously. This is the guard against that.
  //
  // Trees get a real floor rather than `> 0`, because thinning the scatter
  // is the cheapest possible way to make a clearance invariant go green and
  // it is not a hypothetical: adding `treesKeepOffWalls` took the canonical
  // seed from 30 trees to 19 until the scatter's attempt budget was raised
  // to buy them back.
  //
  // **This floor cannot catch every thinning, and the number is chosen
  // knowing that.** Measured both ways round — healthy park 26/27/26/30/28
  // across the five seeds, the same park with the budget reverted
  // 19/23/23/27/23 — the two sets *overlap*: seed 11 thinned (27) plants
  // more than the canonical seed healthy (26). So no single floor can
  // separate them everywhere, and any threshold low enough to keep a real
  // park green necessarily lets seed 11's thinning through.
  //
  // 24 is the best a global floor does: it catches 4 of the 5 seeds and
  // still leaves the healthiest-but-lowest real seed two trees of headroom
  // for ordinary seed-to-seed drift. Four suites going red at once is a
  // loud enough signal; running on five seeds is what makes it work, not
  // the cleverness of the number. Raising it to 25 would catch no more and
  // leave one tree of headroom, so it is not worth the false alarms.
  //
  // An anti-vacuity guard, not a placement threshold — the "thresholds come
  // from the game" rule above is about the latter.
  floor(facts.trees.length, 24, 'the park planted almost no trees');
  // Bushes get a floor for the same reason, and they need one more than
  // they used to. The clump count was pinned at exactly 108 by a
  // fill-until-N loop; it is now whatever a fixed budget of candidates
  // passes, which is the price of the scatter being local (see
  // `Scenery.ts`'s `BUSH_BUDGET`). That makes thinning something that can
  // now happen quietly, so it gets a guard.
  //
  // **Two clauses, because a bush count alone cannot tell "no room" from "a
  // thinned scatter"** (Jim, Oct 2026: *"if it runs out of space it is ok to
  // lower the minimum bush count"*). Clumps never refuse each other, so the
  // scatter plants, near enough, its budget times the share of its candidates
  // that land on legal ground — the count is a measure of **legal area**, not
  // of how hard the scatter tried. So the floor is a density against that
  // area, measured by asking the scatter's own gate over a 1 m grid
  // (`facts.bushLegalM2`; `bushScatterLedger` in `Scenery.ts`), plus a low
  // absolute floor so a park with no ground left cannot pass vacuously.
  //
  // Measured on the sixteen supported parks at their recorded restarts
  // (`LGP_SEED=s LGP_PARK_RESTART=r pnpm run -s measure:bush-space`, Oct 2026,
  // `BUSH_BUDGET` 4200; park ~21140 m2 each), as seed/restart: clumps
  // standing, legal m2, clumps per legal m2:
  //
  //   0/8 393 1855 .212    4/7 504 1960 .257    8/4 284 1320 .215   12/0 528 2444 .216
  //   1/2 311 1423 .219    5/0 461 2131 .216    9/3 569 2505 .227   13/2 534 2453 .218
  //   2/5 555 2434 .228    6/5 512 2071 .247   10/3 293 1323 .221   14/6 321 1637 .196
  //   3/2 555 2296 .242    7/3 602 2411 .250   11/4 615 2759 .223   15/5 390 1730 .225
  //
  // and on rejected restarts of seed 11 (r0-r3: 379/1737, 388/1714, 363/1494,
  // 429/1890 — .218-.243). Density sits in .196-.257 everywhere; what differs
  // between parks is only the legal ground, 6-13% of the park. Where it goes:
  // paving (with a bush's 2.15 m reach), plots (bounding radius + 2.5 m +
  // reach), the railway corridor and the canopies of trees — every one a
  // clearance some invariant asks for, none a sampler gap. The candidate
  // refusals tell the same story in the same proportions, so the sampler
  // reaches every region in proportion to its area. The one bush-floor
  // failure the acceptance loop ever recorded (seed 11 restart 0, 175, at an
  // older source) does not reproduce: that park plants 379 today.
  //
  // - **Density > 0.15 per legal m2** — 23% under the thinnest park (.196).
  //   Halving the candidate budget halves it. Proved red, `BUSH_BUDGET` 2100,
  //   against the parks in the table above: 11/4 302 clumps on 2759 m2 =
  //   .109, 4/7 (the densest park) 263 on 1960 = .134, 8/4 132 on 1320 =
  //   .100 — all three red on density, 8/4 on the count too. The flat 180
  //   this replaced let 11/4 and 4/7 through.
  // - **Count > 140** — half the thinnest supported park (seed 8, 284). Below
  //   that a park has under ~650 m2 a bush may stand on, outside anything
  //   measured here, and the bush clearance invariants would be asserting
  //   over almost nothing. **This is headroom, not a need**: no supported park
  //   came near the old 180 either, so lowering it rejected nothing that was
  //   passing and admitted nothing that was failing. The density clause above
  //   is the one doing the work (PR #706 review).
  //
  // Do not raise `BUSH_BUDGET` to pass this, and do not tune it to a park:
  // re-measure, and if the density moved, find out why.
  floor(facts.bushes.length, 140, 'the park planted almost no bushes');
  const bushDensity = facts.bushLegalM2 > 0 ? facts.bushes.length / facts.bushLegalM2 : 0;
  if (!(bushDensity > 0.15)) {
    complaints.push(
      `the bush scatter is thin for its ground: ${facts.bushes.length} clumps on ${facts.bushLegalM2} m2 a clump ` +
        `could legally stand on is ${bushDensity.toFixed(3)} per m2, needs more than 0.15`,
    );
  }
  // Climbable trees get their own floor, separate from the walk-distance
  // invariant, because the two fail differently: the distance check goes
  // red when they are badly spread, this one when there are simply too few.
  // A park could in principle satisfy the walk with four well-placed trees
  // and still feel bare.
  //
  // **This is the primary guard on Jim's complaint**, and it tightened a
  // long way when #216 landed. Measured across the five CI seeds at
  // 43 / 40 / 49 / 48 / 48 — up from 8 / 9 / 12 / 12 / 11 before that PR
  // stopped capping planting at 55 m, and from 1 / 2 / 2 / 3 / 5 under the
  // rule that had Jim hunting for a tree at all.
  //
  // The floor is 25: comfortably below the worst seed (40, so 37% of slack
  // for a park that regenerates), and comfortably *above* both earlier
  // populations, so it fails outright if either the old predicate or the
  // old planting cap comes back. It is deliberately not scaled to the
  // current park — a floor that tracks what the park happens to manage
  // catches nothing.
  //
  // The tree builder now plants to this same number (`CLIMBABLE_TREE_FLOOR`'s
  // floor phase), so this is the safety net it was always meant to be: it
  // fired on 21 of the 202 acceptance tries before (18-24 climbable).
  floor(facts.climbableTrees.length, CLIMBABLE_TREE_FLOOR, 'the park planted almost nothing a child can climb');
  floor(facts.lamps.length, 0, 'the park has no lamps');
  floor(facts.plots.length, 0, 'the park placed no plots');
  floor(facts.exits.length, 0, 'the park has no ride exits');
  return complaints;
};


/**
 * **A child walks from the Library's doormat up its steps and in through its
 * door — and nowhere else gets in, and nowhere does she stand in the stone**
 * (#716).
 *
 * The plot is new procgen (`parkManifest.ts`'s `library`), so it carries its
 * own invariant, measured on the built park: a player-sized body
 * ({@link PLAYER_RADIUS}) is walked as the game walks her, the Rapier
 * character body in the physics world, a frame at her own pace at a time:
 *
 * 1. **She gets in.** From the plot's doormat — where the paths arrive —
 *    straight at the front door's band, the walk crosses it (`bandCrossed`,
 *    the door's own trigger). Anything the seed stood between the doormat and
 *    the door stops her short, and says how far short.
 * 2. **She walks up the steps, never through them.** Up the full width of the
 *    steps — every column's line, every gap between columns, the middle and
 *    either end she can reach — and square at the plinth's sides and back from
 *    the lawn: wherever her centre is over the drawn stone, her feet are on its
 *    top. "Over the stone" is asked **the way the plates ask it**: each top
 *    (`LibraryFrame.surfaceY`) at its own height in the building's leaning
 *    frame, never her plan point read at her feet, which a lean of up to ~22°
 *    shifts off the drawn edge (that reading once blamed a terrain riser that
 *    did not exist). The sampler lifts her onto a surface within
 *    {@link BUILDING_STEP_UP} only, so a riser the ground fell away from leaves
 *    her feet in the stone, and the message carries the riser measured there.
 * 3. **The control, and the other half of "the door is the one way in":**
 *    the same walk from directly behind the building, aimed at the same band,
 *    must *not* get in — the cella's ring is closed. A walk that cannot be
 *    stopped is not measuring the door.
 *
 * Thresholds are the game's own: her radius, the step-up rule, the band; feet
 * "on" the stone means on its top to float noise ({@link LIBRARY_FEET_TOLERANCE}).
 */
const LIBRARY_FEET_TOLERANCE = 1e-3;
/** Where the plumb line onto the Library's drawn stone starts, over her feet: under her head, over any riser she can step. */
const LIBRARY_PLUMB_ABOVE = BUILDING_STEP_UP + 0.2;

const aChildWalksUpTheLibraryStepsAndIn: Invariant = (facts) =>
  withWalker(facts, 'library steps walk', (walker) => libraryWalks(facts, walker));

function libraryWalks(facts: ParkFacts, walker: Walker): string[] {
  const library = facts.world.library;
  const band = library.doorBands()[0];
  if (!band) return ["the Library offers no front door band — this asserts nothing"];
  const frame = library.frame;
  const plan = library.plan;
  const fouls: string[] = [];
  const local = new Vector3();
  const tops = [
    { top: plan.plinthTop, fromZ: plan.plinthBackZ, toZ: plan.stepBackZ },
    { top: plan.stepTop, fromZ: plan.stepBackZ, toZ: plan.stepFrontZ },
  ];
  /** The highest drawn top over a world column, each asked at its own height in the leaning frame — or null. */
  const stoneTop = (x: number, z: number): number | null => {
    let found: number | null = null;
    for (const { top, fromZ, toZ } of tops) {
      if (found !== null && found >= top) continue;
      const y = frame.surfaceY(x, z, top, (lx, lz) => Math.abs(lx) <= plan.plinthHalfX && lz >= fromZ && lz <= toZ);
      if (y !== null) found = top;
    }
    return found;
  };
  interface Walk {
    readonly crossed: boolean;
    readonly short: number;
    readonly deepest: number;
    /** The riser from the ground to the drawn top where her feet went deepest. */
    readonly riser: number;
    readonly steps: number;
    readonly over: number;
    /** Nowhere to stand at the start: the walk was not taken. */
    readonly unstood?: true;
  }
  let unstoodWalks = 0;
  const walkTowards = (fromX: number, fromZ: number, aimX: number, aimZ: number, travel = 40): Walk => {
    const p = walker.body.feet;
    let crossed = false;
    let deepest = 0;
    let riser = 0;
    let over = 0;
    let steps = 0;
    let still = 0;
    const directionX = aimX - fromX;
    const directionZ = aimZ - fromZ;
    const length = Math.hypot(directionX, directionZ);
    if (length < 1e-6) return { crossed, short: 0, deepest, riser, steps, over };
    // Her body, put down on the lawn there: a start with nowhere to stand is a walk not taken.
    if (!walker.stand(fromX, fromZ)) {
      unstoodWalks += 1;
      return { crossed, short: Math.hypot(band.centreX - fromX, band.centreZ - fromZ), deepest, riser, steps, over, unstood: true };
    }
    for (; steps * FINE_STRIDE < travel && !crossed; steps += 1) {
      const fromPX = p.x;
      const fromPZ = p.z;
      walker.walk(directionX, directionZ, FINE_STRIDE);
      if (bandCrossed(band, fromPX, fromPZ, p.x, p.z)) crossed = true;
      still = Math.hypot(p.x - fromPX, p.z - fromPZ) < 1e-3 ? still + 1 : 0;
      if (still > 12) break;
      const top = stoneTop(p.x, p.z);
      if (top === null) continue;
      // Her feet against the stone **as drawn** under her: straight down onto
      // the Library's own solid from just over her head. The Library is bent
      // onto the planet (Jim's 13 cm rule, `geo/warp.ts`) and a top is drawn
      // as straight chords between vertices up to `SPHERE_WARP_MAX_SEGMENT`
      // apart — up to `SPHERE_WARP_CHORD_TOLERANCE` under the curve the plan's
      // height names, by Jim's ruling (*"just an approx curve is fine"*). The
      // drawn top is what she stands on; the plan's is only where to look.
      //
      // Over the plan's stone and not the drawn: her middle is past a drawn
      // edge, which the chords leave a few centimetres inside the plan's
      // (seeds 3, 13, 14, 15: 1–3 cm). She is not over the stone there, so
      // there is nothing under her to sink into — and `over` counts only
      // stone that was really under her, so a walk that never met any is
      // still the foul below.
      const drawn = plumbDown(facts, p.x, p.y + LIBRARY_PLUMB_ABOVE, p.z, (_c, info) => info.what === 'library');
      if (!drawn) continue;
      over += 1;
      // flat-ok: one vertical — plumbDown casts straight down through her own x, z, so this is a length along it
      const sink = drawn.y - p.y;
      if (sink > deepest) {
        deepest = sink;
        // flat-ok: heights in the building's own frame, along its own up
        riser = top - frame.toLocal(p.x, terrainHeight(p.x, p.z), p.z, local).y;
      }
    }
    return { crossed, short: Math.hypot(band.centreX - p.x, band.centreZ - p.z), deepest, riser, steps, over };
  };

  // Up the steps across the whole front, square to the facade, from 2.5 m out.
  const edge = library.shellSolids.edges[0]?.halfThickness ?? 0;
  const reachEnd = plan.plinthHalfX - 2 * edge - PLAYER_RADIUS;
  const columns = plan.columns.map((column) => column.x).sort((a, b) => a - b);
  const across = [0, -reachEnd, reachEnd, ...columns, ...columns.slice(1).map((x, i) => (x + columns[i]!) / 2)];
  let worstClimb = { at: 0, deepest: 0, riser: 0, over: 0 };
  let climbOver = 0;
  for (const x of across) {
    const start = frame.foot(x, plan.stepFrontZ + 2.5);
    const target = frame.foot(x, plan.plinthBackZ);
    const climb = walkTowards(start.x, start.z, target.x, target.z, 6);
    climbOver += climb.over;
    if (climb.deepest > worstClimb.deepest) worstClimb = { at: x, deepest: climb.deepest, riser: climb.riser, over: climb.over };
  }
  if (worstClimb.deepest > LIBRARY_FEET_TOLERANCE) {
    fouls.push(
      `walking straight up the Library's steps ${worstClimb.at.toFixed(2)} m across its front, her feet went ` +
        `${worstClimb.deepest.toFixed(3)} m below the stone she stood over — the riser there measures ` +
        `${worstClimb.riser.toFixed(3)} m (step-up ${BUILDING_STEP_UP} m)`,
    );
  }
  if (climbOver === 0) fouls.push("the climbs up the Library's steps never stood over its stone — they measured nothing of it");

  // Square at the plinth's sides and back, from the lawn: never in the stone.
  let worstSide = { at: '', deepest: 0, riser: 0 };
  let sideWalks = 0;
  for (let z = plan.plinthBackZ + 0.5; z <= plan.stepFrontZ - 0.3 + 1e-9; z += 1) {
    for (const side of [-1, 1]) {
      const start = frame.foot(side * (plan.plinthHalfX + 3), z);
      const target = frame.foot(0, z);
      const walk = walkTowards(start.x, start.z, target.x, target.z, 4.5);
      sideWalks += 1;
      if (walk.deepest > worstSide.deepest) worstSide = { at: `the ${side < 0 ? 'west' : 'east'} side, ${z.toFixed(1)} m along`, deepest: walk.deepest, riser: walk.riser };
    }
  }
  for (let x = -plan.plinthHalfX + 0.5; x <= plan.plinthHalfX - 0.5 + 1e-9; x += 1.5) {
    const start = frame.foot(x, plan.plinthBackZ - 3);
    const target = frame.foot(x, 0);
    const walk = walkTowards(start.x, start.z, target.x, target.z, 4.5);
    sideWalks += 1;
    if (walk.deepest > worstSide.deepest) worstSide = { at: `the back, ${x.toFixed(1)} m across`, deepest: walk.deepest, riser: walk.riser };
  }
  if (worstSide.deepest > LIBRARY_FEET_TOLERANCE) {
    fouls.push(
      `walking at the Library's plinth from the lawn at ${worstSide.at}, her feet went ${worstSide.deepest.toFixed(3)} m ` +
        `below the stone she stood over — the riser there measures ${worstSide.riser.toFixed(3)} m (step-up ${BUILDING_STEP_UP} m)`,
    );
  }

  const front = walkTowards(library.doormat.x, library.doormat.z, band.centreX, band.centreZ);
  if (front.unstood) fouls.push("nowhere to stand on the Library's doormat — the walk in from the path was not taken");
  if (!front.crossed) {
    fouls.push(
      `a child walking from the Library's doormat ${fmt([library.doormat.x, library.doormat.z])} at its door stopped ` +
        `${front.short.toFixed(2)} m short of ${band.what} — something stands between the path and the door`,
    );
  }
  if (front.deepest > LIBRARY_FEET_TOLERANCE) {
    fouls.push(
      `walking up the Library's steps from its doormat her feet went ${front.deepest.toFixed(3)} m below the stone she ` +
        `stood over — the riser there measures ${front.riser.toFixed(3)} m (step-up ${BUILDING_STEP_UP} m)`,
    );
  }
  if (front.over === 0) fouls.push("the walk to the Library's door never stood over its steps — it measured nothing of them");
  const behind = frame.foot(0, plan.plinthBackZ - 3);
  const back = walkTowards(behind.x, behind.z, band.centreX, band.centreZ);
  if (back.unstood) fouls.push("CONTROL: nowhere to stand behind the Library — the walk at its back wall was not taken, so the control said nothing");
  if (back.crossed) {
    fouls.push(`CONTROL: a walk from behind the Library ${fmt([behind.x, behind.z])} reached its door through the back wall — the cella's ring is open`);
  }
  process.stderr.write(
    `  aChildWalksUpTheLibraryStepsAndIn: seed ${facts.seed}, doormat to door in ${front.steps} frames of ${FINE_STRIDE.toFixed(3)} m ` +
      `(${front.over} over the stone, feet at worst ${front.deepest.toFixed(3)} m into it), ${front.crossed ? 'in' : 'NOT in'}; ` +
      `${across.length} climbs across the steps (${climbOver} over the stone), feet at worst ${worstClimb.deepest.toFixed(3)} m into it; ` +
      `${sideWalks} walks at the sides and back, feet at worst ${worstSide.deepest.toFixed(3)} m into it; ` +
      `lean tan ${frame.leanTangent().toFixed(3)}, set ${library.baseSink.toFixed(3)} m; ` +
      `from behind: ${back.crossed ? 'IN (open)' : `stopped ${back.short.toFixed(2)} m short`}; ${unstoodWalks} walk(s) with nowhere to stand at the start\n`,
  );
  return fouls;
}

/**
 * **A child walks from the arcade's doormat in through its coin-door — and
 * from no other bearing does she get into the building** (#791).
 *
 * The plot is new procgen (`parkManifest.ts`'s `arcade`), measured on the
 * built park the library's way: a player-sized body ({@link PLAYER_RADIUS})
 * walked as the game walks her, the Rapier character body in the physics world.
 *
 * 1. **She gets in.** From the doormat — where the paths arrive — straight at
 *    the entry band, the walk crosses it (`bandCrossed`, the door's own
 *    trigger). Anything standing between the doormat and the door stops her
 *    short, and says how far short.
 * 2. **Nowhere else.** From {@link ARCADE_PROBE_BEARINGS} bearings round the
 *    building, 3 m outside its bounding radius, she walks at its middle at two
 *    strides — 5 cm, and {@link PLAYER_LONGEST_STEP}, a sprint on a slow
 *    frame, which a thin face can be tunnelled through at. At no step may her
 *    centre be inside the solid body (the body box less the vestibule, and the
 *    door frame's posts: `ARCADE_BODY`, `ARCADE_VESTIBULE`,
 *    `ARCADE_FRAME_POST`) — the hotel's facade bug, 22 of 48 bearings inside
 *    the shell (CLAUDE.md). Only a walk that starts **in front of the
 *    facade** may cross the band — the sides and the back must never let her
 *    in — and **the straight-on bearing must**: the control, since a probe
 *    that can never cross is not measuring the door.
 *
 *    Not "only the bearings aimed at the mouth": a walk aimed at the middle
 *    from the front at a slant meets the facade and slides along it into the
 *    doorway, which is the door working — what a child walking at the
 *    building at an angle does. The first version of this asserted otherwise
 *    and was wrong about the game, not the game about it: seed 5 restart 12
 *    crossed from every front bearing out to 52.5°, each by sliding, with her
 *    centre never inside the body.
 *
 * Says on every run how many bearings actually reached the building's face,
 * so a seed whose neighbours stop most walks short cannot pass by asserting
 * nothing.
 */
const ARCADE_PROBE_BEARINGS = 48;

const aChildWalksIntoTheArcadeAndNowhereElse: Invariant = (facts) =>
  withWalker(facts, 'arcade walk', (walker) => arcadeWalks(facts, walker));

/** What a walk at a building asks of its shape, in the building's own plan. */
interface WalkedBuilding {
  readonly name: string;
  readonly building: { readonly doormat: { readonly x: number; readonly z: number }; readonly frame: BuildingFrame; doorBands(): PortalBand[] };
  /** The plan z the walks aim at, how far out they start, and how far forward the drawn front comes. */
  readonly middleZ: number;
  readonly reach: number;
  readonly frontZ: number;
  /** How deep a point is inside what is solid (0 outside it). */
  depth(x: number, z: number): number;
  /** How far outside it a point is (0 in it). */
  clear(x: number, z: number): number;
}

/** How deep a point is inside a plan box. */
const inPlanBox = (x: number, z: number, minX: number, maxX: number, minZ: number, maxZ: number): number =>
  Math.max(0, Math.min(x - minX, maxX - x, z - minZ, maxZ - z));

function arcadeWalks(facts: ParkFacts, walker: Walker): string[] {
  const body = ARCADE_BODY;
  const vest = ARCADE_VESTIBULE;
  const post = ARCADE_FRAME_POST;
  return buildingWalks(facts, walker, {
    name: 'arcade',
    building: facts.world.arcade,
    middleZ: (body.minZ + body.maxZ) / 2,
    // 3 m outside the farthest corner of what is solid, measured from the body's middle.
    reach: Math.hypot(body.maxX, (body.maxZ - body.minZ) / 2 + (post.maxZ - body.maxZ)) + 3,
    frontZ: post.maxZ,
    depth: (x, z) => {
      const inBody = inPlanBox(x, z, body.minX, body.maxX, body.minZ, body.maxZ);
      const inVestibule = inPlanBox(x, z, vest.minX, vest.maxX, vest.minZ, vest.maxZ + 1e-6);
      return Math.max(inVestibule > 0 ? 0 : inBody, inPlanBox(x, z, post.minX, post.maxX, post.minZ, post.maxZ), inPlanBox(x, z, -post.maxX, -post.minX, post.minZ, post.maxZ));
    },
    clear: (x, z) => Math.hypot(Math.max(body.minX - x, x - body.maxX, 0), Math.max(body.minZ - z, z - body.maxZ, 0)),
  });
}

/** **The same walks at the planetarium**: in through its porch, and at no bearing into its round wall or the porch's sides. */
const aChildWalksIntoThePlanetariumAndNowhereElse: Invariant = (facts) =>
  withWalker(facts, 'planetarium walk', (walker) =>
    buildingWalks(facts, walker, {
      name: 'planetarium',
      building: facts.world.planetarium,
      middleZ: PLANETARIUM_DRUM_Z,
      reach: PLANETARIUM_PORCH_FRONT_Z - PLANETARIUM_DRUM_Z + 3,
      frontZ: PLANETARIUM_PORCH_FRONT_Z,
      depth: (x, z) => {
        const porch = inPlanBox(x, z, -PLANETARIUM_PORCH_HALF_X, PLANETARIUM_PORCH_HALF_X, 0, PLANETARIUM_PORCH_FRONT_Z);
        const open = inPlanBox(x, z, -PLANETARIUM_DOOR_HALF, PLANETARIUM_DOOR_HALF, PLANETARIUM_LEAVES_Z, PLANETARIUM_PORCH_FRONT_Z + 1);
        return open > 0 ? 0 : Math.max(porch, PLANETARIUM_DRUM_RADIUS - Math.hypot(x, z - PLANETARIUM_DRUM_Z), 0);
      },
      clear: (x, z) => Math.max(0, Math.hypot(x, z - PLANETARIUM_DRUM_Z) - PLANETARIUM_BASE_RADIUS),
    }),
  );

/** **The same walks at the Penguin House**: in through its tunnel, and at no bearing into the igloo or the tunnel's sides. */
const aChildWalksIntoThePenguinHouseAndNowhereElse: Invariant = (facts) =>
  withWalker(facts, 'penguin house walk', (walker) =>
    buildingWalks(facts, walker, {
      name: 'Penguin House',
      building: facts.world.penguinHouse,
      middleZ: PENGUIN_DOME_Z,
      reach: PENGUIN_PORCH_FRONT_Z - PENGUIN_DOME_Z + 3,
      frontZ: PENGUIN_PORCH_FRONT_Z,
      depth: (x, z) => {
        const porch = inPlanBox(x, z, -PENGUIN_PORCH_HALF_X, PENGUIN_PORCH_HALF_X, 0, PENGUIN_PORCH_FRONT_Z);
        const open = inPlanBox(x, z, -PENGUIN_DOOR_HALF, PENGUIN_DOOR_HALF, PENGUIN_LEAVES_Z, PENGUIN_PORCH_FRONT_Z + 1);
        return open > 0 ? 0 : Math.max(porch, PENGUIN_DOME_RADIUS - Math.hypot(x, z - PENGUIN_DOME_Z), 0);
      },
      clear: (x, z) => Math.max(0, Math.hypot(x, z - PENGUIN_DOME_Z) - PENGUIN_BASE_RADIUS),
    }),
  );

function buildingWalks(facts: ParkFacts, walker: Walker, at: WalkedBuilding): string[] {
  const { building, name } = at;
  const band = building.doorBands()[0];
  if (!band) return [`the ${name} offers no front door band — this asserts nothing`];
  const frame = building.frame;
  const fouls: string[] = [];
  const local = new Vector3();
  const toLocal = (x: number, z: number): Vector3 => frame.toLocal(x, terrainHeight(x, z), z, local);
  const depthInSolid = (x: number, z: number): number => {
    const here = toLocal(x, z);
    return at.depth(here.x, here.z);
  };
  const clearOfBody = (x: number, z: number): number => {
    const here = toLocal(x, z);
    return at.clear(here.x, here.z);
  };
  interface Walk {
    readonly crossed: boolean;
    readonly short: number;
    readonly deepest: number;
    readonly nearest: number;
    readonly steps: number;
    /** False for a walk whose start had nowhere to stand. */
    readonly started?: false;
  }
  /** Walks she could not be put down for: a probe that never started is counted, not read as a wall that held. */
  let unstood = 0;
  const walk = (fromX: number, fromZ: number, aimX: number, aimZ: number, stride: number, travel: number): Walk => {
    const p = walker.body.feet;
    const length = Math.hypot(aimX - fromX, aimZ - fromZ);
    let crossed = false;
    let deepest = 0;
    let nearest = Infinity;
    let steps = 0;
    let still = 0;
    if (length < 1e-6) return { crossed, short: 0, deepest, nearest, steps };
    if (!walker.stand(fromX, fromZ)) {
      unstood += 1;
      return { crossed, short: Math.hypot(band.centreX - fromX, band.centreZ - fromZ), deepest, nearest, steps, started: false };
    }
    for (; steps * stride < travel && !crossed; steps += 1) {
      const fromPX = p.x;
      const fromPZ = p.z;
      walker.walk(aimX - fromX, aimZ - fromZ, stride);
      if (bandCrossed(band, fromPX, fromPZ, p.x, p.z)) crossed = true;
      deepest = Math.max(deepest, depthInSolid(p.x, p.z));
      nearest = Math.min(nearest, clearOfBody(p.x, p.z));
      still = Math.hypot(p.x - fromPX, p.z - fromPZ) < 1e-3 ? still + 1 : 0;
      if (still > 12) break;
    }
    return { crossed, short: Math.hypot(band.centreX - p.x, band.centreZ - p.z), deepest, nearest, steps };
  };

  // 1. From the doormat, at the door.
  const front = walk(building.doormat.x, building.doormat.z, band.centreX, band.centreZ, FINE_STRIDE, 20);
  if (front.started === false) fouls.push(`nowhere to stand on the ${name}'s doormat — the walk in from the path was not taken`);
  else if (!front.crossed) {
    fouls.push(
      `a child walking from the ${name}'s doormat ${fmt([building.doormat.x, building.doormat.z])} at its door stopped ` +
        `${front.short.toFixed(2)} m short of ${band.what} — something stands between the path and the door`,
    );
  }

  // 2. Every bearing, both strides.
  const centre = frame.foot(0, at.middleZ);
  const { reach } = at;
  let reachedFace = 0;
  let worst = { deepest: 0, bearing: 0, stride: 0 };
  const sideCrossings: string[] = [];
  let straightOnCrossed = false;
  let sideOrBack = 0;
  for (const stride of [FINE_STRIDE, PLAYER_LONGEST_STEP]) {
    for (let i = 0; i < ARCADE_PROBE_BEARINGS; i += 1) {
      const bearing = (i / ARCADE_PROBE_BEARINGS) * Math.PI * 2;
      // Building-local bearing: 0 is straight out of the door (+Z).
      const startLocalX = Math.sin(bearing) * reach;
      const startLocalZ = at.middleZ + Math.cos(bearing) * reach;
      const start = frame.foot(startLocalX, startLocalZ);
      const result = walk(start.x, start.z, centre.x, centre.z, stride, reach + 2);
      if (result.nearest <= PLAYER_RADIUS + 0.1) reachedFace += 1;
      if (result.deepest > worst.deepest) worst = { deepest: result.deepest, bearing: (bearing * 180) / Math.PI, stride };
      // Only a walk that starts in front of the facade — of the door frame's
      // front — may cross the band; from beside or behind, never.
      const fromTheFront = startLocalZ > at.frontZ;
      if (!fromTheFront) sideOrBack += 1;
      if (i === 0 && result.crossed) straightOnCrossed = true;
      if (result.crossed && !fromTheFront) sideCrossings.push(`${((bearing * 180) / Math.PI).toFixed(1)}° at ${stride.toFixed(3)} m strides`);
    }
  }
  if (worst.deepest > 1e-3) {
    fouls.push(
      `walking at the ${name} from ${worst.bearing.toFixed(1)}° (0° = out of its door) at ${worst.stride.toFixed(3)} m strides, ` +
        `her centre went ${worst.deepest.toFixed(3)} m inside its solid body — its collider has a hole there`,
    );
  }
  if (sideCrossings.length > 0) fouls.push(`the ${name}'s door was crossed by a walk from beside or behind it: ${sideCrossings.join(', ')}`);
  if (sideOrBack === 0) fouls.push(`no probe at the ${name} started beside or behind it — the "nowhere else" clause asserts nothing`);
  if (!straightOnCrossed) {
    fouls.push(`CONTROL: the straight-on probe at the ${name}'s door never crossed ${band.what} — the probe is not measuring the door (or something stands in front of it)`);
  }
  if (reachedFace === 0) fouls.push(`no probe at the ${name} reached its face — this asserts nothing about its walls`);
  if (unstood > ARCADE_PROBE_BEARINGS) fouls.push(`${unstood} of the ${name}'s ${ARCADE_PROBE_BEARINGS * 2 + 1} probes had nowhere to stand at the start — most of this measured nothing`);
  process.stderr.write(
    `  aChildWalksIn: the ${name}, seed ${facts.seed}, doormat to door in ${front.steps} frames of ${FINE_STRIDE.toFixed(3)} m, ${front.crossed ? 'in' : 'NOT in'}; ` +
      `${ARCADE_PROBE_BEARINGS * 2} probes (two strides) from ${reach.toFixed(1)} m out, ${reachedFace} reached its face, ` +
      `deepest into the body ${worst.deepest.toFixed(3)} m; ${sideOrBack} from beside or behind, none of which may cross; ` +
      `straight-on ${straightOnCrossed ? 'in' : 'NOT in'}; ${unstood} probe(s) with nowhere to stand at the start; ` +
      `lean tan ${frame.leanTangent().toFixed(3)}\n`,
  );
  return fouls;
}

/**
 * **Every building's way out is somewhere she can stand, in the park, and walk
 * away from** — on every seed (#789).
 *
 * Jim, 2 December 2026: *"the map should work when inside a building, meaning
 * when selecting from the map the player is instantly outside the building they
 * were in (at the door) and walks to the chosen destination."* The spot she is
 * put on is each building's own `wayOut()` — the one its front door's exit
 * teleports her to — and where the solver stood the building decides it, so it
 * is a fact about each park, not about the code. For every space a building
 * owns (each castle floor, each hotel room, the library, the Reptile House's
 * hall — read from those spaces' own owners), the building `World.buildingOf`
 * names for it must have a way out, and that spot must be:
 *
 * - **in the park** (`spaceAt` says garden), not on a forecourt or in a room;
 * - **clear ground** for a body of her radius (`isStandable`), and left exactly
 *   where it is by the put-down rule every teleport runs (`putDownPlayer`) —
 *   so she never lands inside a collider, nor is quietly moved off the door;
 * - **joined to the rest of the park**: the router can walk her from the gate
 *   to it, so a pick anywhere the gate reaches can be walked to from it;
 * - **at that building's door** — measured against things that do *not* come
 *   from `wayOut()`: the door's own walk-in trigger (`castleEntranceBand`,
 *   `Hotel.towerDoorBand`, `libraryEntryBand`, `reptileEntryBand`,
 *   `arcadeEntryBand` — the band `checkDoorways` and friends walk her in
 *   through) and the door's drawn front (the castle's and the library's steps,
 *   the tower's door recess, Sunny's mouth, the arcade's door frame —
 *   {@link drawnDoorstep}, off the built scene). See
 *   {@link wayOutIsAtItsDoor}. Without this, every clause above holds of a spot
 *   anywhere on open ground: a review moved `Library.wayOut()` 4 m towards its
 *   door, up its steps, and the browser check stayed green, because it pins her
 *   to `wayOut()` itself.
 *
 * A building with no way out on some seed (the Reptile House on a park with no
 * plot for it) is a complaint, never a silent fallback: the map would have to
 * refuse there. `check:served-map-indoors` drives the whole pick, in a browser,
 * on the canonical park; this is the half that runs on every park.
 */
const MAP_DOOR_PUT_DOWN_TOLERANCE = 0.01;

/**
 * The furthest a way out may stand from its door's walk-in trigger and still be
 * "at the door". The largest on the sixteen parks is the library's, 6.2 m: its
 * doormat is on the lawn in front of its steps, where the path arrives
 * (`parkManifest.ts`'s `door.reach` for it — the steps, the spur's paving and
 * the built margin). Eight metres leaves room for a lean and is still a door she
 * can see she came out of; anything further is somewhere else.
 */
const MAP_DOOR_MAX_GAP = 8;

/** How far her facing may turn off the door's own outward axis: none, to float noise. */
const MAP_DOOR_FACING_TOLERANCE = 0.05;

/**
 * **A building's way out is at that building's door** — the clause
 * {@link everyBuildingsWayOutIsUsable} needs so that `wayOut()` cannot drift off
 * the door unnoticed (#794 review). Every number here is read off the door, not
 * off `wayOut()`: the door's walk-in trigger band, in its own frame (`along` its
 * outward axis, `across` it), and the furthest reach along that axis of the mesh
 * that is the door's front. She must be:
 *
 * 1. **out of the trigger**, by her own radius — put down inside it, the next
 *    step would walk her straight back in;
 * 2. **in front of the doorway**: her body inside the opening's width;
 * 3. **at the foot of the door's front, not up it** — her centre no further up
 *    the steps (or into the recess, or the mouth) than her own radius past where
 *    the front's drawn geometry ends. The castle puts her on its bottom tread
 *    (0.37–0.54 m behind the steps' leading edge on the sixteen parks); a spot
 *    moved up the library's steps fails here;
 * 4. **near it**: no further than {@link MAP_DOOR_MAX_GAP} from the trigger;
 * 5. **facing out**, along the trigger's outward axis.
 */
function wayOutIsAtItsDoor(facts: ParkFacts, building: LeavableBuilding, out: WayOut, at: string): string[] {
  const door =
    building === facts.world.building ? { band: castleFrontDoorBand(facts), front: 'entrance-steps' }
    : building === facts.world.hotel ? { band: facts.world.hotel.towerDoorBand(), front: 'tower-door-glow' }
    : building === facts.world.library ? { band: facts.world.library.doorBands()[0] ?? null, front: 'shell-steps' }
    : building === facts.world.reptileHouse ? { band: facts.world.reptileHouse.doorBands()[0] ?? null, front: 'rh-mouth' }
    : building === facts.world.arcade ? { band: facts.world.arcade.doorBands()[0] ?? null, front: 'ext-door-frame' }
    : building === facts.world.planetarium ? { band: facts.world.planetarium.doorBands()[0] ?? null, front: 'planetarium-body' }
    : building === facts.world.penguinHouse ? { band: facts.world.penguinHouse.doorBands()[0] ?? null, front: 'penguin-house-outside' }
    : null;
  if (!door) return [`${at}: no walk-in door is known for this building, so "at its door" is unmeasured`];
  const { band, front } = door;
  if (!band) return [`${at}: its building publishes no walk-in door band, so "at its door" is unmeasured`];
  const doorstep = drawnDoorstep(facts, band, front);
  if (!doorstep) return [`${at}: ${band.what}'s drawn front '${front}' is not in the scene, so "at its door" is unmeasured`];
  const outX = Math.sin(band.yaw);
  const outZ = Math.cos(band.yaw);
  const dx = out.x - band.centreX;
  const dz = out.z - band.centreZ;
  const along = dx * outX + dz * outZ;
  const across = dx * outZ - dz * outX;
  const gap = along - band.halfAlong;
  const frontReach = (doorstep[0] - band.centreX) * outX + (doorstep[1] - band.centreZ) * outZ;
  const turned = Math.abs(Math.atan2(Math.sin(out.facing - band.yaw), Math.cos(out.facing - band.yaw)));
  const complaints: string[] = [];
  if (gap < PLAYER_RADIUS) {
    complaints.push(`${at} is ${gap.toFixed(2)} m out of ${band.what}'s trigger — less than her ${PLAYER_RADIUS} m radius, so her next step walks her back in`);
  }
  if (Math.abs(across) > band.halfAcross - PLAYER_RADIUS) {
    complaints.push(`${at} is ${across.toFixed(2)} m to the side of ${band.what} — her body is not within its ${(2 * band.halfAcross).toFixed(2)} m opening`);
  }
  if (along < frontReach - PLAYER_RADIUS) {
    complaints.push(`${at} is ${(frontReach - along).toFixed(2)} m up ${band.what}'s drawn front ('${front}') — more than her ${PLAYER_RADIUS} m radius, so not at its foot`);
  }
  if (gap > MAP_DOOR_MAX_GAP) {
    complaints.push(`${at} is ${gap.toFixed(2)} m out from ${band.what}'s trigger — further than ${MAP_DOOR_MAX_GAP} m is not at the door`);
  }
  if (turned > MAP_DOOR_FACING_TOLERANCE) {
    complaints.push(`${at} faces ${turned.toFixed(2)} rad off ${band.what}'s outward axis — she would not come out facing the park`);
  }
  return complaints;
}

const everyBuildingsWayOutIsUsable: Invariant = (facts) => {
  const complaints: string[] = [];
  const owned: readonly string[] = [
    ...CASTLE_FLOORS.map((floor) => floor.space),
    ...HOTEL_ROOM_Z.map(([space]) => space),
    SPACE_LIBRARY,
    SPACE_REPTILE_HOUSE,
    SPACE_ARCADE,
    SPACE_PLANETARIUM,
    SPACE_PENGUIN_HOUSE,
  ];
  const spacesOf = new Map<LeavableBuilding, string[]>();
  for (const space of owned) {
    const building = facts.world.buildingOf(space);
    if (!building) {
      complaints.push(`${space}: no building owns it (World.buildingOf), so the map cannot take her out of it`);
      continue;
    }
    spacesOf.set(building, [...(spacesOf.get(building) ?? []), space]);
  }
  for (const [building, spaces] of spacesOf) {
    const name = spaces.join(', ');
    const out = building.wayOut();
    if (!out) {
      complaints.push(`the building of ${name} has no way out into the park on this seed — the map would have to refuse there`);
      continue;
    }
    const at = `the way out of ${name} at ${fmt([out.x, out.z])}`;
    complaints.push(...wayOutIsAtItsDoor(facts, building, out, at));
    const space = spaceAt(out.x, out.z);
    if (space !== SPACE_GARDEN) complaints.push(`${at} is in ${space}, not the park`);
    if (!facts.isStandable(out.x, out.z)) complaints.push(`${at} is not clear ground for a body of her radius`);
    const put = facts.putDownPlayer({ x: out.x, y: out.y, z: out.z, facing: out.facing });
    const moved = Math.hypot(put.x - out.x, put.z - out.z);
    if (moved > MAP_DOOR_PUT_DOWN_TOLERANCE) {
      complaints.push(`${at}: the put-down rule moves her ${moved.toFixed(3)} m to ${fmt([put.x, put.z])} — she would not land at the door`);
    }
    if (!facts.reachableFromEntrance(out.x, out.z)) complaints.push(`${at} cannot be walked to from the gate, so a pick on the map cannot be walked to from it`);
  }
  process.stderr.write(
    `everyBuildingsWayOutIsUsable: ${spacesOf.size} way(s) out for ${owned.length} building space(s) on seed ${facts.seed}\n`,
  );
  if (spacesOf.size === 0) complaints.push('no building owned any space — this asserted nothing');
  return complaints;
};

// --- the countryside past the park (#1019) ----------------------------------
//
// Jim, 21 December 2026: *"Yes the road should continue, as should the trees."*
// The road carries on round the planet from the kerb's two tails and the
// treeline's own tree is planted over the ball (`farScenery.ts`). These read
// all of it back off the built world (`farSceneryFacts.ts`).

/** At most this many worst cases a complaint lists. */
const COUNTRYSIDE_WORST = 3;

/**
 * **No far tree stands over a road** — neither the road round the planet nor
 * the bus's own kerb. Each canopy's spread across the ground, round the ground
 * it stands over, and each trunk's foot, against both roads' drawn triangles,
 * flattened square to the planet's up there: a road under a tree is a bus
 * driving through it.
 */
const noFarTreeStandsOverARoad: Invariant = (facts) => {
  const { trees, complaint } = drawnFarTrees(facts.world);
  if (complaint) return [complaint];
  if (trees.length === 0) return ['no far tree was planted — this asserted nothing'];
  const roads = new DrawnSurface([farRoadMesh(facts.world), kerbMesh(facts.world)]);
  const over: { where: Vector3; by: number; part: string }[] = [];
  let nearest = Infinity;
  const under = new Vector3();
  for (const tree of trees) {
    groundUnder(tree.canopy, under);
    const canopyGap = roads.acrossTheGround(under, tree.canopySpread + 1) - tree.canopySpread;
    const trunkGap = roads.acrossTheGround(groundUnder(tree.bottom, new Vector3()), tree.trunkRadius + 1) - tree.trunkRadius;
    nearest = Math.min(nearest, canopyGap, trunkGap);
    if (canopyGap < 0) over.push({ where: under.clone(), by: -canopyGap, part: 'canopy' });
    if (trunkGap < 0) over.push({ where: tree.bottom.clone(), by: -trunkGap, part: 'trunk' });
  }
  process.stderr.write(
    `noFarTreeStandsOverARoad: ${trees.length} far tree(s) against ${roads.triangles} road triangle(s) on seed ${facts.seed}; ` +
      `nearest any comes to a road ${Number.isFinite(nearest) ? `${nearest.toFixed(2)} m` : 'beyond its own spread and a metre'}\n`,
  );
  return over
    .sort((a, b) => b.by - a.by)
    .slice(0, COUNTRYSIDE_WORST)
    .map((o) => `a far tree's ${o.part} at ${o.where.x.toFixed(1)}, ${o.where.y.toFixed(1)}, ${o.where.z.toFixed(1)} spreads ${o.by.toFixed(2)} m over a road (${over.length} in all)`);
};

/**
 * **No treeline tree stands over the road round the planet.** The treeline
 * gives way to it as it does to the bus's own (`Scenery.ts`'s
 * `partOnTheFarRoad`); this measures each drawn trunk and canopy's spread
 * across the ground against the road's drawn triangles.
 */
const noTreelineTreeStandsOverTheFarRoad: Invariant = (facts) => {
  const parts = drawnTreelineParts(facts.world);
  if (parts.length === 0) return ['no treeline tree was found — this asserted nothing'];
  const road = new DrawnSurface([farRoadMesh(facts.world)]);
  const over: { what: string; by: number }[] = [];
  let nearest = Infinity;
  const under = new Vector3();
  for (const part of parts) {
    const gap = road.acrossTheGround(groundUnder(part.middle, under), part.spread + 1) - part.spread;
    nearest = Math.min(nearest, gap);
    if (gap < 0) over.push({ what: part.what, by: -gap });
  }
  process.stderr.write(
    `noTreelineTreeStandsOverTheFarRoad: ${parts.length} treeline part(s) against ${road.triangles} far-road triangle(s) on seed ${facts.seed}; ` +
      `nearest ${Number.isFinite(nearest) ? `${nearest.toFixed(2)} m` : 'beyond its own spread and a metre'}\n`,
  );
  return over
    .sort((a, b) => b.by - a.by)
    .slice(0, COUNTRYSIDE_WORST)
    .map((o) => `the ${o.what} spreads ${o.by.toFixed(2)} m over the road round the planet (${over.length} in all)`);
};

/**
 * **No far tree grows through another, or through the treeline.** Canopy
 * against canopy, canopy against trunk, and both against each treeline tree's
 * trunk and canopy — every one as the sphere round what is drawn of it, and a
 * trunk as its drawn run and thickness.
 */
const noFarTreeGrowsThroughAnother: Invariant = (facts) => {
  const { trees, complaint } = drawnFarTrees(facts.world);
  if (complaint) return [complaint];
  if (trees.length === 0) return ['no far tree was planted — this asserted nothing'];
  const parts = drawnTreelineParts(facts.world);
  const CELL = 12;
  const key = (p: Readonly<Vector3>, dx = 0, dy = 0, dz = 0): string =>
    `${Math.floor(p.x / CELL) + dx},${Math.floor(p.y / CELL) + dy},${Math.floor(p.z / CELL) + dz}`;
  const grid = new Map<string, number[]>();
  trees.forEach((tree, i) => {
    const k = key(tree.canopy);
    (grid.get(k) ?? grid.set(k, []).get(k)!).push(i);
  });
  const near = (p: Readonly<Vector3>): number[] => {
    const found: number[] = [];
    for (let dx = -1; dx <= 1; dx += 1) for (let dy = -1; dy <= 1; dy += 1) for (let dz = -1; dz <= 1; dz += 1) found.push(...(grid.get(key(p, dx, dy, dz)) ?? []));
    return found;
  };
  const through: { where: Vector3; by: number; what: string }[] = [];
  let pairs = 0;
  trees.forEach((tree, i) => {
    for (const j of near(tree.canopy)) {
      if (j === i) continue;
      const other = trees[j]!;
      if (j > i) {
        pairs += 1;
        const by = tree.canopyRadius + other.canopyRadius - tree.canopy.distanceTo(other.canopy);
        if (by > 0) through.push({ where: tree.canopy, by, what: 'two far canopies' });
      }
      const byTrunk = tree.canopyRadius + other.trunkRadius - toSegment(tree.canopy, other.bottom, other.top);
      if (byTrunk > 0) through.push({ where: tree.canopy, by: byTrunk, what: "a far canopy and another far tree's trunk" });
    }
  });
  let treelineTested = 0;
  for (const part of parts) {
    for (const i of near(part.middle)) {
      const tree = trees[i]!;
      treelineTested += 1;
      const byCanopy = tree.canopyRadius + part.radius - tree.canopy.distanceTo(part.middle);
      if (byCanopy > 0) through.push({ where: tree.canopy, by: byCanopy, what: `a far canopy and the ${part.what}` });
      const byTrunk = part.radius + tree.trunkRadius - toSegment(part.middle, tree.bottom, tree.top);
      if (byTrunk > 0) through.push({ where: tree.bottom, by: byTrunk, what: `a far trunk and the ${part.what}` });
    }
  }
  process.stderr.write(
    `noFarTreeGrowsThroughAnother: ${trees.length} far tree(s), ${pairs} near pair(s), ${parts.length} treeline part(s) with ${treelineTested} far tree(s) near them, on seed ${facts.seed}\n`,
  );
  return through
    .sort((a, b) => b.by - a.by)
    .slice(0, COUNTRYSIDE_WORST)
    .map((t) => `${t.what} overlap by ${t.by.toFixed(2)} m at ${t.where.x.toFixed(1)}, ${t.where.y.toFixed(1)}, ${t.where.z.toFixed(1)} (${through.length} in all)`);
};

/**
 * **The road round the planet stays out of the park.** It leaves from the
 * kerb's two tails and comes back to them; only the kerb reaches the gate. So
 * no corner of it on the park's side of the ball may stand inside the park's
 * outline, or under its wall: every one beyond the wall's outer face.
 */
const theFarRoadStaysOutOfThePark: Invariant = (facts) => {
  const position = farRoadMesh(facts.world).geometry.getAttribute('position');
  const corner = new Vector3();
  let parkSide = 0;
  let nearest = Infinity;
  const inside: { x: number; z: number; by: number }[] = [];
  for (let k = 0; k < position.count; k += 1) {
    corner.fromBufferAttribute(position, k);
    // On the far half of the ball a plan position is not a place in the park.
    if (planetUpAt(corner).y <= 0) continue;
    parkSide += 1;
    const beyondTheWall = -facts.boundary.distanceToEdge(corner.x, corner.z) - facts.masonryHalfWidth;
    nearest = Math.min(nearest, beyondTheWall);
    if (beyondTheWall <= 0) inside.push({ x: corner.x, z: corner.z, by: -beyondTheWall });
  }
  process.stderr.write(
    `theFarRoadStaysOutOfThePark: ${parkSide} of ${position.count} far-road corner(s) on the park's side of the ball on seed ${facts.seed}; ` +
      `the nearest is ${nearest.toFixed(1)} m beyond the wall's outer face\n`,
  );
  if (parkSide === 0) return ["no far-road corner is on the park's side of the ball — this asserted nothing"];
  return inside
    .sort((a, b) => b.by - a.by)
    .slice(0, COUNTRYSIDE_WORST)
    .map((c) => `the road round the planet is ${c.by.toFixed(2)} m inside the park's wall at ${c.x.toFixed(1)}, ${c.z.toFixed(1)} (${inside.length} corner(s) in all)`);
};

/**
 * **The cat bus's road is one closed loop: no end to it anywhere, so none in
 * sight of any eye.** The kerb and the road round the planet together, as
 * drawn, joined where their corners are the same corner: one piece, bounded
 * by exactly two edges — its two sides — with no corner where a side
 * branches. A road with an end is bounded by one edge running round it; a
 * gap at a join, or a missing stretch, makes it two pieces or one edge.
 */
const theCatBusRoadIsOneClosedLoop: Invariant = (facts) => {
  const far = farRoadMesh(facts.world);
  const index = far.geometry.getIndex();
  if (index && far.geometry.drawRange.start + far.geometry.drawRange.count < index.count) {
    return [`the road round the planet draws ${far.geometry.drawRange.count} of ${index.count} indices in a park no camera has drawn — it should draw the whole loop`];
  }
  const shape = roadLoopShape([kerbMesh(facts.world), far]);
  process.stderr.write(
    `theCatBusRoadIsOneClosedLoop: ${shape.triangles} road triangle(s) on seed ${facts.seed}: ${shape.pieces} piece(s), ${shape.edges} bounding edge(s), ${shape.branching} branching corner(s)\n`,
  );
  const complaints: string[] = [];
  if (shape.pieces !== 1) complaints.push(`the bus's road is in ${shape.pieces} pieces, not one: it has a gap`);
  if (shape.edges !== 2) complaints.push(`the bus's road is bounded by ${shape.edges} edge(s), not its two sides: ${shape.edges === 1 ? 'it has ends' : 'it has holes or loose pieces'}`);
  if (shape.branching !== 0) complaints.push(`${shape.branching} corner(s) where the bus's road's edge branches`);
  return complaints;
};

/**
 * **The road round the planet lies on the grass, never under it.** Each road
 * triangle's corners, middle and the middles of its sides, against the grass
 * drawn along the same radial: past the terrain disc's rim the far ground's
 * own triangles (`FarGround.groundRadiusAlong`, a ray against the lattice as
 * drawn), inside it the park's terrain mesh's.
 */
const theFarRoadLiesOnTheDrawnGround: Invariant = (facts) => {
  const ground = facts.world.farScenery.ground;
  const surface = new DrawnSurface([farRoadMesh(facts.world)]);
  const terrainMesh = facts.world.garden.group.getObjectByName('terrain');
  if (!(terrainMesh instanceof Mesh)) return ["the garden has no 'terrain' mesh to measure the road's inner stretches against"];
  const terrain = new DrawnSurface([terrainMesh]);
  const c = surface.corners;
  const sample = new Vector3();
  const direction = new Vector3();
  let measured = 0;
  let insideTheRim = 0;
  let missed = 0;
  let lowest = Infinity;
  let highest = -Infinity;
  const under: { x: number; y: number; z: number; by: number }[] = [];
  const weights = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1 / 3, 1 / 3, 1 / 3], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5]] as const;
  for (let t = 0; t < surface.triangles; t += 1) {
    const o = t * 9;
    for (const [wa, wb, wc] of weights) {
      sample.set(
        c[o]! * wa + c[o + 3]! * wb + c[o + 6]! * wc,
        c[o + 1]! * wa + c[o + 4]! * wb + c[o + 7]! * wc,
        c[o + 2]! * wa + c[o + 5]! * wb + c[o + 8]! * wc,
      );
      planetUpAt(sample, direction);
      let grass = ground.groundRadiusAlong(direction);
      if (!Number.isFinite(grass)) {
        insideTheRim += 1;
        grass = terrain.radiusAlong(sample);
        if (!Number.isFinite(grass)) {
          missed += 1;
          continue;
        }
      }
      measured += 1;
      const above = radiusOf(sample) - grass;
      lowest = Math.min(lowest, above);
      highest = Math.max(highest, above);
      if (above <= 0) under.push({ x: sample.x, y: sample.y, z: sample.z, by: -above });
    }
  }
  process.stderr.write(
    `theFarRoadLiesOnTheDrawnGround: ${measured} point(s) of ${surface.triangles} triangle(s) on seed ${facts.seed} (${insideTheRim} inside the rim, on the terrain mesh), ` +
      `${lowest.toFixed(3)}–${highest.toFixed(3)} m above the grass\n`,
  );
  if (measured === 0) return ['no far-road point was measured — this asserted nothing'];
  const complaints: string[] = [];
  if (missed > 0) complaints.push(`${missed} far-road point(s) have no drawn grass under them at all`);
  return complaints.concat(under
    .sort((a, b) => b.by - a.by)
    .slice(0, COUNTRYSIDE_WORST)
    .map((u) => `the road round the planet is ${u.by.toFixed(3)} m under the grass at ${u.x.toFixed(1)}, ${u.y.toFixed(1)}, ${u.z.toFixed(1)} (${under.length} point(s) in all)`));
};

/**
 * **Every park has its picnic area, and every seat of it can be used** (#1043):
 * the benches the fireworks are watched from are built, all of it inside the
 * wall and off the paths, each bench seat is solid where it is drawn, and she
 * can walk in from the gate to beside every seat and stand there.
 */
const everyParkHasItsPicnicArea: Invariant = (facts) => {
  const area = facts.world.fireworks?.area;
  if (!area) return ['the park has no picnic area, so nobody can watch the fireworks'];
  const complaints: string[] = [];
  const { physics } = facts.world;
  const pieces: Vector3[] = [];
  area.group.updateMatrixWorld(true);
  area.group.traverse((node) => {
    if (node.name.startsWith('fireworksPicnic:')) pieces.push(node.getWorldPosition(new Vector3()));
  });
  if (pieces.length < 8) complaints.push(`only ${pieces.length} pieces of the picnic area are in the scene`);
  for (const piece of pieces) {
    if (!facts.boundary.contains(piece.x, piece.z)) complaints.push(`a piece of the picnic area at ${fmt([piece.x, piece.z])} is outside the wall`);
    const gap = nearestPathClearance(facts, piece.x, piece.z);
    if (gap < PLAYER_RADIUS) complaints.push(`a piece of the picnic area at ${fmt([piece.x, piece.z])} is ${gap.toFixed(2)} m from a path's paving, under ${PLAYER_RADIUS} m`);
  }
  if (area.seats.length < 12) complaints.push(`the picnic area seats only ${area.seats.length}`);
  area.seats.forEach((seat, index) => {
    const at = `picnic seat ${index} at ${fmt([seat.x, seat.z])}`;
    const over = liftFromGround(seat.x, seat.z, 2, new Vector3());
    const under = physics.groundBelow(over.x, over.y, over.z, 3);
    const what = under ? (physics.infoOf(under.collider)?.what ?? 'something') : 'nothing';
    if (!what.startsWith('picnic table bench')) complaints.push(`${at}: straight down onto it is ${what}, not a bench`);
    const { stand } = seat;
    // On the grass, not on the bench: a spot half in a bench is still one she can stand at, up on its seat.
    if (!physics.groundClear(stand.x, stand.z, PLAYER_RADIUS, KID_HEIGHT)) complaints.push(`${at}: she cannot stand beside it at ${fmt([stand.x, stand.z])}`);
    else if (!facts.reachableFromEntrance(stand.x, stand.z, stand.y)) complaints.push(`${at}: she cannot walk there from the gate`);
  });
  return complaints;
};

/** How far a building's own ground may be from one level, metres: less than a kerb. */
const PAD_OFF_LEVEL_MOST = 0.06;

/** **No path is a climb, and no lawn or bank is a cliff** — a pad's edge included: a step there is a slope too steep. */
const theHillsAreGentle: Invariant = (facts) => {
  const fouls: string[] = [];
  const lawn = steepestGround(facts.boundary.maxRadius, (x, z) => facts.boundary.contains(x, z));
  if (lawn.grade > LAWN_GRADE_MOST) {
    fouls.push(`the ground at (${lawn.x}, ${lawn.z}) climbs ${(lawn.grade * 100).toFixed(0)}%, past ${LAWN_GRADE_MOST * 100}%`);
  }
  let pathWorst = 0;
  let metres = 0;
  for (const route of facts.routes) {
    const worst = steepestAlong(route.points);
    metres += route.length;
    pathWorst = Math.max(pathWorst, worst.grade);
    if (worst.grade > PATH_GRADE_MOST) {
      fouls.push(`path '${route.name}' climbs ${(worst.grade * 100).toFixed(1)}% over 2 m at (${fmt([worst.x, worst.z])}), past ${PATH_GRADE_MOST * 100}%`);
    }
  }
  if (lawn.looked === 0 || !(metres > 0)) fouls.push(`nothing was measured: ${lawn.looked} squares of ground, ${metres} m of path`);
  process.stderr.write(
    `[hills] ${lawn.looked} m² of ground, steepest ${(lawn.grade * 100).toFixed(1)}%; ${metres.toFixed(0)} m of path, steepest ${(pathWorst * 100).toFixed(1)}%\n`,
  );
  return fouls;
};

/** **The railway climbs no more than a train takes**, along the bed the trains ride. */
const theRailwayIsGentle: Invariant = (facts) => {
  const { route } = facts.world.train;
  const fouls: string[] = [];
  let worst = 0;
  let offGround = 0;
  for (let d = 0; d < route.length; d += 1) {
    const here = route.pointAt(d, new Vector3()).clone();
    const grade = gradeBetween(here, route.pointAt(d + 2, new Vector3()));
    offGround = Math.max(offGround, Math.abs(overBall(here) - overBall(groundPointAt(here.x, here.z))));
    worst = Math.max(worst, grade);
    if (grade > RAIL_GRADE_MOST) fouls.push(`the railway climbs ${(grade * 100).toFixed(1)}% ${d} m along, past ${RAIL_GRADE_MOST * 100}%`);
  }
  if (offGround > PAD_OFF_LEVEL_MOST) fouls.push(`the railway's bed is ${offGround.toFixed(3)} m off the ground it lies on`);
  if (!(route.length > 0)) fouls.push('the railway has no length: nothing was measured');
  process.stderr.write(`[hills] ${route.length.toFixed(0)} m of railway, steepest ${(worst * 100).toFixed(1)}%, at most ${offGround.toFixed(3)} m off its ground\n`);
  return fouls;
};

/**
 * **Everything big stands on level ground, and its doormat is on that level**:
 * the ground over a plot's whole footprint, and where its path arrives, is one
 * distance from the planet's centre — so nothing is half buried or floating and
 * no door is above or below its path.
 */
const bigThingsStandOnLevelGround: Invariant = (facts) => {
  const fouls: string[] = [];
  let worst = 0;
  const doors = new Map(facts.entrances.map((entrance) => [entrance.id.replace(/^(anchor:|stall:)/, ''), entrance]));
  let doorsSeen = 0;
  for (const plot of facts.plots) {
    const level = overBall(groundPointAt(plot.x, plot.z));
    let off = 0;
    for (let u = -1; u <= 1; u += 0.2) {
      for (let v = -1; v <= 1; v += 0.2) {
        // A round plot's corners are not its own.
        if (plot.halfX === plot.halfZ && Math.hypot(u, v) > 1) continue;
        off = Math.max(off, Math.abs(overBall(groundPointAt(plot.x + u * plot.halfX, plot.z + v * plot.halfZ)) - level));
      }
    }
    worst = Math.max(worst, off);
    if (off > PAD_OFF_LEVEL_MOST) fouls.push(`the ground under '${plot.id}' is ${off.toFixed(2)} m off level`);
    const door = doors.get(plot.id.replace(/^stall\./, ''));
    if (!door) continue;
    doorsSeen += 1;
    const step = Math.abs(overBall(groundPointAt(door.x, door.z)) - level);
    worst = Math.max(worst, step);
    if (step > PAD_OFF_LEVEL_MOST) fouls.push(`where the path reaches '${plot.id}' is ${step.toFixed(2)} m above or below it`);
  }
  if (facts.plots.length === 0 || doorsSeen === 0) fouls.push(`nothing was measured: ${facts.plots.length} plots, ${doorsSeen} doors`);
  process.stderr.write(`[hills] ${facts.plots.length} plots and ${doorsSeen} doors, at most ${worst.toFixed(3)} m off level\n`);
  return fouls;
};

const INVARIANTS: readonly (readonly [string, Invariant])[] = [
  [
    'every scattered feature actually puts something in the park',
    everyScatteredFeaturePlacesSomething,
  ],
  ['no far tree stands over a road', noFarTreeStandsOverARoad],
  ['no treeline tree stands over the road round the planet', noTreelineTreeStandsOverTheFarRoad],
  ['no far tree grows through another, or through the treeline', noFarTreeGrowsThroughAnother],
  ['the road round the planet stays out of the park', theFarRoadStaysOutOfThePark],
  ["the cat bus's road is one closed loop, with no end in sight of any eye", theCatBusRoadIsOneClosedLoop],
  ['the road round the planet lies on the grass, never under it', theFarRoadLiesOnTheDrawnGround],
  // Renamed 14 Sep 2026: it no longer asserts gentleness, so it must not keep
  // saying it does. The gradient ceiling is retired and reported instead; what
  // this refuses now is a terrain that stopped being a sphere, and a park that
  // reaches past its own equator. A test name is a claim like any other.
  [
    'the ground is the sphere it claims to be, and the park fits on it',
    theGroundIsTheSphereItClaimsToBe,
  ],
  ['the hills are gentle: no path is a climb and no bank is a cliff', theHillsAreGentle],
  ['the railway climbs no more than a train takes', theRailwayIsGentle],
  ['every big thing stands on level ground, its door on a level with its path', bigThingsStandOnLevelGround],
  ["the road's corridor claim is the road it drew", theRoadsCorridorIsTheRoadItDrew],
  [
    'every stall is drawn, claimed and solid in the same place, and its counter still works',
    stallsAreDrawnClaimedAndSolidTogether,
  ],
  ["the ferris wheel's gate is part of the wheel, big, open to walk in by, with the path right up to it and her put down beside it", theFerrisGateIsPartOfTheWheel],
  ['every path leads to something', everyPathLeadsToSomething],
  ['no path is laid beside one that goes there already', everyPathEarnsItsPaving],
  ['no scrap of lawn is shut in by the paving', noScrapOfLawnInThePaving],
  ['every booth fits the plot the layout made room for', boothsFitTheirPlots],
  ["a ground ride's ticket booth stands beside it, in plain sight and walkable all round", rideBoothsStandByTheirRides],
  ['every castle corner turret is solid', castleTurretsAreSolid],
  ['every castle tower stands on its own up and meets the ground', castleTowersMeetTheGround],
  ["every thing big enough for Jim's 13 cm rule is warped, with edges short enough to bend", bigThingsAreWarpedOntoThePlanet],
  ['the arrival reaches its end and hands over', theArrivalReachesItsEnd],
  ['every Rail Race support is claimed exactly as it is drawn', railRaceSupportsAreClaimedAsDrawn],
  ["the road's corridor claim covers the whole run the bus drives", theRoadClaimCoversTheBusRun],
  ['the ginormous slide clears the garden on the castle roof', theSlideClearsTheCastleRoofGarden],
  ['nothing stands in the journey lane carriageway', nothingStandsInTheLanesCarriageway],
  ["nothing grows in the lane but the park's own trees", nothingGrowsInTheLaneButTheParksOwnTrees],
  ['no two tap targets crowd each other or a doorway', tapTargetsKeepTheirDistance],
  ['the park really is twice the park', parkAreaIsWhatWasAsked],
  ['every plot stands wholly inside the boundary', plotsStayInsideTheBoundary],
  ['the attractions use the whole park', attractionsUseTheWholePark],
  ['the Land Hotel stands close to the castle', hotelIsCloseToTheCastle],
  ['no two wall runs cross or crowd each other', wallsDoNotClash],
  ['no wall run stands on the railway', wallsClearTheRailway],
  ['every wall run sits on a grid axis and actually borders something', wallsBorderTheGridSensibly],
  ['every wall run goes alongside a path, and some stand flush against one', wallsRunAlongsideAPath],
  ['the loose walls and fences leave the lawns open', wallsLeaveTheLawnsOpen],
  ['no tree stands on the railway', treesClearTheRailway],
  ['no flower grows on the railway', flowersClearTheRailway],
  ['no flower grows into another', flowersClearEachOther],
  ['no entrance prop stands on the railway', entrancePropsClearTheRailway],
  ['the train runs through no plot and no stall', trainClearsEveryPlotAndStall],
  ['the park train keeps its turning circle', trainKeepsItsTurningCircle],
  ['no two plots overlap', plotsDoNotOverlap],
  ['the stations stand well apart', stationsStandWellApart],
  ['every entrance has standable ground', entrancesAreUsable],
  [
    'the park gate arch stands over its gateway, and the gateway stays open',
    theParkGateArchStandsOverItsGateway,
  ],
  ['no two trees interpenetrate', treesDoNotInterpenetrate],
  ['no bush stands on the paving or inside a plot', bushesStandOnOpenGround],
  ['no tree grows into a wall', treesKeepOffWalls],
  ['no bush grows through a wall or out of a tree', bushesGrowThroughNothing],
  ['every path passes near a tree a child can climb', everyPathIsNearAClimbableTree],
  ['no lamp stands in anything', lampsTouchNothing],
  ['every path is lit end to end', everyPathIsLit],
  ['no paved path stops anywhere but a destination', noPathEndsNowhere],
  ['every spur starts on the drawn centre line of the path it branches from', everySpurStartsOnTheDrawnCentreLine],
  ['every plot faces exactly the camera axis', buildingsFaceTheCameraAxis],
  ['every paved path runs on grid axes', pathsRunOnGridAxes],
  ['the grid verdict does not depend on which route object carries the paving', gridAxisVerdictsIgnoreTheCarrier],
  ['every street sits on the shared 12 m lattice', streetsShareLatticeLines],
  ['no path steps aside for nothing', noPathStepsAsideForNothing],
  ['the ring road is one true circle round the statue', ringIsATrueCircleRoundTheStatue],
  ['every place a child can be served is a node in the path graph', everyDestinationIsANode],
  [
    'no two close destinations are left with a wildly disproportionate paved detour',
    detourRatiosStayReasonable,
  ],
  ['every ride exit is clear ground, reachable from the entrance', rideExitsAreUsable],
  ['the Rail Race exit fits the whole party that arrives on it', railRaceExitFitsTheParty],
  ['the Rail Race flies clear of the railway and stands on clear ground', railRaceFliesClear],
  ['every Rail Race duck bar stands over a real trestle leg', duckBarsStandOnRealSupports],
  ['every Rail Race duck bar slows you down where it stands', duckBarsSlowYouWhereTheyStand],
  ['every Rail Race duck bar keeps to its own lane', duckBarsKeepToTheirOwnLane],
  ['the Rail Race duck bars are the layout the plan decided', duckBarsAreTheLayoutThePlanDecided],
  ['the Rail Race finish rainbow clears every rider', finishRainbowClearsEveryRider],
  ['the Rail Race finish rainbow stands on the ground', finishRainbowStandsOnTheGround],
  ['every support meets the track it carries', supportsMeetWhatTheyCarry],
  [
    'every Rail Race trestle forks twice and carries all four tracks',
    railRaceTrestlesCarryEveryTrack,
  ],
  ['the Rail Race sleepers bridge both rails, a metre apart', railRaceSleepersBridgeBothRails],
  [
    'every racer meets the same number of duck bars, and no two bars touch',
    duckBarsAreOnePerLaneAndNeverTouch,
  ],
  ['the Rail Race lanes change places clear of each other and are home at the line', railRaceLanesSwapAndComeHome],
  ['the Sky Cruiser stands on its own supports', skyCruiserStandsOnItsOwnSupports],
  ['the Rail Race camera never runs backwards', raceCameraNeverRunsBackwards],
  ['the Rail Race camera frames the ride as its rig promises', raceCameraFramesTheRide],
  ['her face stays turned to the Rail Race camera all round the lap', riderFaceStaysInView],
  [
    'both Rail Race rings stand outside the park, built to their own size, ' +
      'and only the walk-past one is solid',
    railRaceRingsStandOutsideThePark,
  ],
  [
    'every Rail Race post is solid all the way up a child',
    everyPostIsSolidAllTheWayUpAChild,
  ],
  ["the Rail Race prompt is on its platform, out of reach of the lawn, and a race sets her back down there", railRacePromptIsOnThePlatform],
  ["the path arrives at the foot of the Rail Race station's stairs, and its platform runs from the wall to the track and holds her", railRaceStationStairsMeetThePath],
  ['every doormat in the park can be walked to from the gate', everyDoormatIsReachableFromTheGate],
  ['the drawn paving runs from the gate all the way to every door', drawnPavingReachesEveryDoor],
  ['no drawn paving lies under a building, a booth or the boundary wall', noDrawnPavingUnderASolid],
  ['no drawn paving runs into the ball pit', pavingKeepsOutOfTheBallPit],
  ["the ball pit's floor stays under the lawn round it", theBallPitFloorStaysUnderTheLawn],
  ['the ball pit opens four balls deep, domed, at rest, every ball in the open', theBallPitHeapIsDeepDomedAndClear],
  ["the giant slide's mouth has room ahead of it to land in the balls", theSlideMouthHasRoomToLand],
  ["the giant slide runs out onto the ball pit's floor, a step from it", theSlideRunsOutOnThePitFloor],
  ['every pink ball sits on the end of its garden wall', wallBallsSitOnTheirWalls],
  ['no drawn paving lies outside the park', noDrawnPavingOutsideThePark],
  ["no drawn paving lies inside the railway's fences unless a bridge carries it", noDrawnPavingInTheRailCorridor],
  ["every keychain keyring's stand point is standable and reachable", keychainStallStandIsUsable],
  ['the Sky Cruiser flies clear of the whole park', skyCruiserFliesClearOfThePark],
  ['the Sky Cruiser goes round the big wheel', skyCruiserGoesRoundTheBigWheel],
  ['the Sky Cruiser boards from its station', skyCruiserBoardsFromItsStation],
  ["each ride's lift stands clear, with room at its door", rideLiftsStandClear],
  ['each big ride has its air to itself, and its views', bigRidesHaveTheirAir],
  ['the Sky Cruiser built track turns as gently as it promises', skyCruiserTurnsGently],
  ['the Skyride climbs and dips gently, and floats', skyrideIsGentle],
  [
    'the ginormous slide goes downhill all the way, lands in the ball pit, ' +
      'and never runs back inside the castle',
    theGinormousSlideIsRideable,
  ],
  [
    'the ginormous slide never climbs, measured against the local up',
    theGinormousSlideNeverClimbs,
  ],
  ['nothing stands in the ginormous slide\'s chute', nothingStandsInTheSlide],
  [
    'the ginormous slide stands on legs a child can walk between',
    theGinormousSlideStandsOnSomething,
  ],
  [
    'the ginormous slide leaves the castle over the top of the battlements',
    theGinormousSlideLeavesOverTheBattlements,
  ],
  [
    'the ginormous slide does not clip the castle towers',
    theGinormousSlideMissesTheCastleTowers,
  ],
  [
    "the ginormous slide's cameras cover the whole ride and can see it",
    theSlideTracksideCamerasCanSeeTheRide,
  ],
  ['a child boarding the ginormous slide is put down on the chute', theSlideRiderSitsOnTheChute],
  [
    'a child finishing the ginormous slide lands in the balls, clear of the chute',
    theSlideRiderLandsInTheBalls,
  ],
  ['about half the ginormous slide’s chute is see-through', theChuteIsHalfSeeThrough],
  ['the ginormous slide keeps its air from the Sky Cruiser', theSlideKeepsItsAirFromTheCruiser],
  ['the Sky Cruiser fits through the window it cut in the castle', skyCruiserFitsThroughTheCastle],
  ['the Sky Cruiser always flies through the castle', skyCruiserAlwaysFliesThroughTheCastle],
  [
    'the clearance over the railway covers the train and everyone riding it',
    railwayClearanceCoversTheTrainAndItsRiders,
  ],
  ['every railway crossing has a bridge you can walk to, onto and across', everyBridgeIsWalkableAndReachable],
  [
    'nothing a bridge builds hangs into its own tunnel, measured by ray from the rail',
    nothingHangsIntoTheTunnel,
  ],
  ['every bridge is one closed piece of masonry, bent without a fold', everyBridgeIsOneClosedShell],
  ['a child can walk between any two fairy poles, and none stands on a bridge', fairyPolesStandWalkablyApart],
  ['no fairy-light string doubles back through its neighbour', fairyStringsNeverDoubleBack],
  ['no street lamp on a ride\'s platform is in anybody\'s way', platformLampsAreInNobodysWay],
  ['the statue has its spotlights, clear of the paths and of everything by them', theStatueHasItsSpotlights],
  ['whoever stands in a spotlight is lit by it, and nobody behind it or away from it', theSpotlightsLightWhoStandsInThem],
  ['fairy lights wound round a tree lie on it, and it still stands', woundLightsLieOnTheirTrees],
  [
    'no bridge parapet can be seen through — its outer face reaches the wall top',
    noBridgeParapetCanBeSeenThrough,
  ],
  [
    'every bridge is as wide as its own path, with the rail corridor open beneath',
    bridgesMatchTheirPathAndKeepTheRailClear,
  ],
  ['no path goes under the ground, or under a lawn laid on it', noPathGoesUnderTheGround],
  [
    "the park's own paving rides over every bridge, and none is left in a tunnel",
    theDrawnPathRidesOverEveryBridge,
  ],
  ['every triangle of the drawn paving and its kerb faces the sky', noDrawnPavingFacesTheGround],
  ['no lawn shows through the paving, along a path or where paths meet', noLawnShowsThroughThePaving],
  [
    "every bridge's carried paving has its own masonry under it",
    bridgePavingIsCarriedByItsOwnMasonry,
  ],
  [
    'railway crossings are planned — station-clear, and mostly real bridges',
    crossingsArePlannedAndWalkable,
  ],
  [
    'every crossing on a site the planner proved bridgeable still carries its bridge',
    everyProvenBridgeSiteKeepsItsBridge,
  ],
  ['no drawn path ends in mid-air on a bridge', noDrawnPathEndsStrandedOnABridge],
  [
    "every station's platform is walked where it is drawn, and its bench seat stands the height it is drawn over it",
    stationPlatformsAreWalkedWhereTheyAreDrawn,
  ],
  [
    "wherever she comes down on a standing car of the train, she can walk about on it (reported, not held, until falls follow the planet's local up)",
    everyStandingCarIsWalkedAbout,
  ],
  ['paths meet a bridge only at its two ends, never through its side', pathsMeetBridgesOnlyAtTheirEnds],
  ['no drawn paving stands up on edge as a sheet', noDrawnPavingStandsUpAsASheet],
  [
    'no bridge stands where the crossing planner proved none fits',
    noBridgeStandsWhereNoneWasProven,
  ],
  [
    'the walk in from the gate crosses the railway where the planner planned it to, on a bridge',
    theWalkInFromTheGateCrossesWhereItWasPlannedTo,
  ],
  ['the cat bus is actually in the park, at the gate, with everyone aboard', theCatBusIsInThePark],
  ['every child fits in the cat bus seat they are sitting in', childrenFitTheSeatsTheySitIn],
  ['the boundary wall has a gate you can actually walk through', theGateIsAHoleInTheWall],
  ['the boundary wall closes onto the gate, with no way round the arch', theWallClosesOntoTheGate],
  ['the railway fence stands clear of the boundary wall\'s stone', theRailwayFenceStandsClearOfTheWall],
  ['nothing stands in the gate arch\'s clear span', nothingStandsInTheGateArchSpan],
  ['a child can walk in through the front gate', theWalkInFromTheGateIsWalkable],
  ['a tap on the fountain wades her in, and she can get out', aTapOnTheFountainWadesIn],
  ['the axolotl in the fountain stays in the water', theAxolotlStaysInTheWater],
  ['she and the axolotl are in plain view when she asks it', theAxolotlIsAskedInPlainView],
  ['the road arrives at the park and goes in through the gate', theRoadArrivesAtTheParkAndGoesIn],
  [
    'the bus stop and the walk in from it are clear of trees and bushes',
    theEntranceIsClearEnoughToArriveAt,
  ],
  ['you can see the cat bus she arrives on', nothingPlantedHidesTheArrivingBus],
  ['nothing is planted in the road the cat bus drives', nothingIsPlantedInTheBusRoad],
  ["a child walks up the Library's steps and in through its door, and nowhere else", aChildWalksUpTheLibraryStepsAndIn],
  ["a child walks into the arcade through its coin-door, and from no other bearing", aChildWalksIntoTheArcadeAndNowhereElse],
  ["a child walks into the planetarium through its porch, and from no other bearing", aChildWalksIntoThePlanetariumAndNowhereElse],
  ["a child walks into the Penguin House through its tunnel, and from no other bearing", aChildWalksIntoThePenguinHouseAndNowhereElse],
  ['every park has its picnic area, solid, off the paths, and every seat walked to from the gate', everyParkHasItsPicnicArea],
  ["every building's way out is somewhere she can stand, in the park, and walk away from", everyBuildingsWayOutIsUsable],
];

/**
 * **Every measure a park must pass to be accepted** — the furnished floors and
 * every invariant, in the order the suite runs them. The root acceptance loop
 * (`scripts/lib/acceptedPark.mts`) asks exactly these of every attempt and
 * starts the park again from zero while any complains; the suite below asks
 * them again of the accepted park, as the second line. One list, two askers.
 */
export const PARK_ACCEPTANCE: readonly (readonly [string, Invariant])[] = [
  ['built the park it was asked for', theParkIsFurnished],
  ...INVARIANTS,
];

/** Where the root acceptance loop lives — see the `beforeAll` below. */
const ACCEPTED_PARK_MODULE = '../../scripts/lib/acceptedPark.mts';

/**
 * Where `check:park`'s measures live (`scripts/lib/parkFindings.mts`), imported
 * the same way and for the same reason as {@link ACCEPTED_PARK_MODULE}.
 */
const PARK_FINDINGS_MODULE = '../../scripts/lib/parkFindings.mts';

/** The slice of `scripts/lib/parkFindings.mts` this suite calls. */
interface ParkFindingsApi {
  measureParkFindings(
    park: ParkFacts['headless'],
    ratchetEnforced: boolean,
  ): { readonly regressions: readonly string[]; readonly summary: string; readonly elapsedMs: number };
}

/** The slice of `scripts/lib/acceptedPark.mts` this suite calls. */
interface AcceptedParkApi {
  acceptedRestartOf(seed: number): Promise<{ readonly restart: number; readonly how: string; readonly log: readonly string[] }>;
}

/**
 * Registers every invariant for one seed.
 *
 * The park is built **once** per seed in `beforeAll` and shared: it is a few
 * hundred milliseconds of real `World` construction, and building it per
 * assertion would turn a fast suite into a slow one for no extra proof.
 */
export function registerParkInvariants(seed: number, label = `seed ${seed}`): void {
  describe(label, () => {
    let facts: ParkFacts;

    beforeAll(async () => {
      // **The accepted park, not restart 0.** The root loop
      // (`scripts/lib/acceptedPark.mts`) starts the park again from zero
      // until every entry of `PARK_ACCEPTANCE` passes; this suite then builds
      // that park and asks the same list again — the second line. Said on
      // stderr on every run, so a restart is never silent.
      // Imported through a variable so the test project's typecheck does not
      // follow it into Node-only code (`test/node-env.d.ts` explains why this
      // project has no `@types/node`); {@link AcceptedParkApi} is the slice used.
      const { acceptedRestartOf } = (await import(
        /* @vite-ignore */ ACCEPTED_PARK_MODULE
      )) as AcceptedParkApi;
      const accepted = await acceptedRestartOf(seed);
      process.stderr.write(
        `[accepted park] seed ${seed}: restart ${accepted.restart} (${accepted.how})\n` +
          accepted.log.map((line) => `  ${line.slice(0, 300)}\n`).join(''),
      );
      facts = await buildParkFacts(seed, accepted.restart);
      // 300 s, up from 120: a park build is solver work, and the cruiser's
      // search legitimately runs tens of seconds on an awkward seed (58 s
      // worst measured locally, PR #253's report) — a 2-3x slower CI runner
      // put seed 5 on the old cliff and it began failing roughly every
      // other run, on branches AND on main (both 8 Aug 2026), with no code
      // at fault either time. The ceiling still exists to catch a genuine
      // hang; it just no longer prosecutes an honest solve. The structural
      // fix is the cruiser's own cost, tracked separately.
      //
      // An hour since the root acceptance loop: before this park is built,
      // every restart the seed needs is built and measured in its own
      // process. The ceiling is a hang-catcher, not a budget.
    }, 3_600_000);

    it('built the park it was asked for', () => {
      expect(facts.seed).toBe(seed);
      const complaints = theParkIsFurnished(facts);
      expect(complaints, describeComplaints(complaints)).toHaveLength(0);
    });

    // **`check:park`, on this park, with the ratchet on** — the same measure
    // the acceptance loop asks (`scripts/park-attempt.mts`), so this is its
    // second line exactly as the invariants below are theirs. It is here
    // rather than in a sweep of its own (`check:park-pool`, which built every
    // park again and ran out of its 25-minute job on all sixteen) because this
    // file has already built the park.
    it('check:park finds nothing new on it', async () => {
      const { measureParkFindings } = (await import(/* @vite-ignore */ PARK_FINDINGS_MODULE)) as ParkFindingsApi;
      const park = measureParkFindings(facts.headless, true);
      process.stderr.write(`[check:park] seed ${seed}: ${park.summary} (${Math.round(park.elapsedMs)} ms)\n`);
      expect(park.regressions, park.regressions.join('\n')).toHaveLength(0);
    }, 1_800_000);

    // The one place in this file that asserts. See {@link Invariant}.
    for (const [name, check] of INVARIANTS) {
      it(name, () => {
        const complaints = check(facts);
        expect(complaints, describeComplaints(complaints)).toHaveLength(0);
      });
    }
  });
}

// ------------------------------------------------------------------ helpers

/**
 * How many complaints a failure prints before it starts summarising.
 *
 * A badly-placed park can produce hundreds — `treesDoNotInterpenetrate` used to
 * cap its own message at eight for exactly this reason — and a wall of them
 * buries the first one, which is usually the one worth reading.
 */
const MAX_COMPLAINTS_SHOWN = 8;

/** The failure message for a set of complaints, capped so one bad seed does not bury the console. */
function describeComplaints(complaints: readonly string[]): string {
  const shown = complaints.slice(0, MAX_COMPLAINTS_SHOWN);
  const rest = complaints.length - shown.length;
  return rest > 0 ? `${shown.join('\n')}\n…and ${rest} more` : shown.join('\n');
}

function standableNear(facts: ParkFacts, x: number, z: number): boolean {
  if (facts.isStandable(x, z)) return true;
  const rings = 8;
  for (let i = 0; i < rings; i += 1) {
    const angle = (i / rings) * Math.PI * 2;
    const px = x + Math.cos(angle) * SHORTFALL_TOLERANCE;
    const pz = z + Math.sin(angle) * SHORTFALL_TOLERANCE;
    if (facts.isStandable(px, pz)) return true;
  }
  return false;
}

/**
 * How far `point` is from the paved *surface* of every ribbon but `exclude`'s
 * — zero once it is standing on one of them.
 *
 * The surface rather than the centre line: two ribbons have joined when their
 * paving meets, which is what makes a junction something a child can walk
 * through, and a 3.6 m backbone offers 1.8 m of that on either side.
 */
function distanceToOtherPaving(
  facts: ParkFacts,
  exclude: string,
  point: readonly [number, number],
): number {
  let best = Infinity;
  for (const edge of facts.pathEdges) {
    if (edge.name === exclude) continue;
    for (let i = 0; i < edge.points.length - 1; i += 1) {
      const gap = pointToSegment(point, edge.points[i]!, edge.points[i + 1]!) - edge.halfWidth;
      if (gap < best) best = gap;
    }
  }
  // The plaza is paving too, and a disc rather than a ribbon.
  for (const node of facts.pathNodes) {
    if (node.reach <= 0) continue;
    const gap = Math.hypot(point[0] - node.x, point[1] - node.z) - node.reach;
    if (gap < best) best = gap;
  }
  return Math.max(0, best);
}

/** Is this physics collider one of the crowd (a child or a companion)? */
function isPerson(facts: ParkFacts, c: Collider): boolean {
  const what = facts.world.physics.infoOf(c)?.what ?? '';
  return what.startsWith('child: ') || what.startsWith('companion: ');
}

/**
 * How far `point` is from the nearest solid in the physics world, metres —
 * 0 inside one. Not a sensor (a closure is for routes), not the crowd, and
 * only colliders `accept` takes.
 */
const _gapFrom = new Vector3();
const _gapTo = new Vector3();
function solidGapAt(facts: ParkFacts, point: { x: number; y: number; z: number }, accept: (what: string) => boolean = () => true): number {
  const physics = facts.world.physics;
  physics.flush();
  const hit = physics.world.projectPoint(point, true, physics.R.QueryFilterFlags.EXCLUDE_SENSORS, ASK, undefined, undefined, (c) => !isPerson(facts, c) && accept(physics.infoOf(c)?.what ?? ''));
  if (!hit) return Infinity;
  return hit.isInside ? 0 : _gapFrom.set(hit.point.x, hit.point.y, hit.point.z).distanceTo(_gapTo.set(point.x, point.y, point.z));
}

/**
 * The solids in a column standing on the ground at `(x, z)`, `radius` round
 * and `height` tall (`Physics.groundBlockers`), less the closures (sensors,
 * for routes) and the crowd: what would stop a body standing there. `null`
 * with no ground under it.
 */

/**
 * Could she stand with her feet near `(x, height, z)`: her body dropped onto
 * the floor there (within a step of `height`) fits clear of every solid
 * (`Physics.standingSpot`, the one owner of that question). The crowd are not
 * in the way: they move.
 */
function standableOn(facts: ParkFacts, x: number, height: number, z: number, radius = PLAYER_RADIUS): boolean {
  return facts.world.physics.standingSpot({ radius, height: KID_HEIGHT }, x, height, z, 0, { people: false }) !== null;
}

/**
 * The height of the park's ground — the physics world's own `'ground'`
 * solid — at `(x, z)`, looked for straight down from far above; the terrain's
 * own height where a plumb ray misses it (the ball pit's hole).
 */
function groundHeightAt(facts: ParkFacts, x: number, z: number): number {
  const physics = facts.world.physics;
  physics.flush();
  const hit = physics.world.castRay(new physics.R.Ray({ x, y: 1000, z }, { x: 0, y: -1, z: 0 }), 2000, true, physics.R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, undefined, (c) => physics.infoOf(c)?.what === 'ground');
  return hit ? 1000 - hit.timeOfImpact : terrainHeight(x, z);
}

/** Takes the crowd (the other children, her companions) out of the physics world; what it returns puts them back. */
function sendTheCrowdAway(physics: ParkFacts['world']['physics']): () => void {
  physics.flush();
  const people: Collider[] = [];
  physics.world.forEachCollider((c) => {
    if (c.isEnabled() && c.collisionGroups() === PEOPLE_GROUPS) people.push(c);
  });
  for (const c of people) c.setEnabled(false);
  physics.stepWorld();
  return () => {
    for (const c of people) c.setEnabled(true);
    physics.stepWorld();
  };
}

/**
 * **Her body, walking, in the built park's physics world** — the game's own
 * controller (`CharacterBody`, her size and her rules), for a measure that
 * marches her at something. The crowd (the other children, her companions) is
 * taken out of the world while `run` measures and put back after, in a
 * `finally`: a child of the crowd in the way would stop a march for a reason
 * that is not what is measured. Nothing in the park moves while she walks, so
 * the world is not stepped between her moves.
 */
function withWalker<T>(facts: ParkFacts, what: string, run: (walker: Walker) => T): T {
  const physics = facts.world.physics;
  const theyAreBack = sendTheCrowdAway(physics);
  const body = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, what);
  try {
    return run({
      body,
      stand: (x, z) => {
        const floor = body.floorBelow(x, groundHeightAt(facts, x, z) + 3, z, 6);
        if (!floor) return false;
        body.place(floor.x, floor.y, floor.z);
        return true;
      },
      walk: (dx, dz, stride) => {
        // A frame at her own pace is 1/60 s; a stride over a tenth of a metre is a
        // slow frame, as long as the game ever lets one be (`MAX_FRAME_DELTA`).
        const dt = stride <= PLAYER_MAX_SPEED / 60 + 1e-9 ? 1 / 60 : MAX_FRAME_DELTA;
        const length = Math.hypot(dx, dz) || 1;
        body.velocity.set((dx / length) * (stride / dt), 0, (dz / length) * (stride / dt));
        body.move(dt);
      },
    });
  } finally {
    body.dispose();
    theyAreBack();
  }
}

/** What {@link withWalker} hands its measure. */
interface Walker {
  readonly body: CharacterBody;
  /** Stands her on the ground at `(x, z)`: whether there was somewhere for her to stand. */
  readonly stand: (x: number, z: number) => boolean;
  /** One frame's walk towards `(dx, dz)`, `stride` metres along the ground. */
  readonly walk: (dx: number, dz: number, stride: number) => void;
}

/** Her fine stride, metres: a frame at her own top pace at 60 frames a second. */
const FINE_STRIDE = PLAYER_MAX_SPEED / 60;

/** How near an open claimed side's end a drawn post must stand to be asked about it, metres: a booth's corner post is inside the quad by under half a metre, and one that has moved is still found. */
const STALL_POST_REACH = 1.2;
/** How far up a post's axis it is asked whether it has a solid: over a counter's top, under a post's own, so only the post's solid can answer. */
const STALL_POST_HEIGHT = 1.5;

/** A drawn post of a booth: where it stands, and the point on its axis {@link STALL_POST_HEIGHT} up. */
interface DrawnPost {
  readonly foot: Vector3;
  readonly at: Vector3;
}

const _postMin = new Vector3();
/**
 * **The posts a booth draws**: its tall thin parts standing on the ground — a
 * part at least {@link STALL_POST_HEIGHT} + 0.2 m tall in its own frame and
 * under half a metre across, whose foot is on the booth's floor. The booth's
 * back wall and panels are wide; its counter is not tall; its awning is not
 * on the ground. Read off the drawn meshes themselves.
 */
function drawnPostsOf(group: Object3D, parts: readonly Mesh[]): DrawnPost[] {
  const posts: DrawnPost[] = [];
  for (const mesh of parts) {
    mesh.geometry.computeBoundingBox();
    const box = mesh.geometry.boundingBox!;
    const scale = mesh.scale;
    // flat-ok: the part's own local box, its height in its own frame
    const height = (box.max.y - box.min.y) * scale.y;
    const across = Math.max((box.max.x - box.min.x) * scale.x, (box.max.z - box.min.z) * scale.z);
    if (height < STALL_POST_HEIGHT + 0.2 || across > 0.5) continue;
    // Its foot in the booth's own frame must stand on the booth's floor.
    // flat-ok: the part's own local box, its foot carried into the world by the part's matrix
    const foot = mesh.localToWorld(new Vector3((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2));
    // flat-ok: a height in the booth group's own frame, which leans with the planet as the booth does
    if (group.worldToLocal(_postMin.copy(foot)).y > 0.15) continue;
    // flat-ok: a point up the part's own axis in its own frame, carried into the world by the part's matrix
    const at = mesh.localToWorld(new Vector3((box.min.x + box.max.x) / 2, box.min.y + STALL_POST_HEIGHT / scale.y, (box.min.z + box.max.z) / 2));
    posts.push({ foot, at });
  }
  return posts;
}

const _wallUp = new Vector3();
const _wallNormal = new Vector3();
const _wallOrigin = new Vector3();
const _wallAim = new Vector3();
const _wallRay = new Raycaster();
/**
 * **Does the booth's drawing have a wall across this claimed side's middle?**
 * A ray at knee height and one at shoulder height, from either side, level
 * with the ground there, aimed at the middle: if any meets one of the booth's
 * drawn parts, there is a wall (a counter is met at the knee, a panel or the
 * back wall at both). A side the drawing leaves open meets nothing.
 */
function drawnWallAt(
  facts: ParkFacts,
  parts: readonly Mesh[],
  shape: { readonly x1: number; readonly z1: number; readonly x2: number; readonly z2: number; readonly halfWidth: number },
  midX: number,
  midZ: number,
): boolean {
  const ground = groundHeightAt(facts, midX, midZ);
  upAt(midX, ground, midZ, _wallUp);
  const length = Math.hypot(shape.x2 - shape.x1, shape.z2 - shape.z1) || 1;
  for (const side of [-1, 1] as const) {
    // Across the wall, level with the ground: the plan's normal less its part along up.
    _wallNormal.set(-(shape.z2 - shape.z1) / length, 0, (shape.x2 - shape.x1) / length);
    _wallNormal.addScaledVector(_wallUp, -_wallNormal.dot(_wallUp)).normalize();
    for (const height of [0.45, 1.5]) {
      _wallOrigin.set(midX, ground, midZ).addScaledVector(_wallUp, height).addScaledVector(_wallNormal, side * 0.6);
      _wallAim.copy(_wallNormal).multiplyScalar(-side);
      _wallRay.set(_wallOrigin, _wallAim);
      _wallRay.far = 0.6 + shape.halfWidth + 0.3;
      if (_wallRay.intersectObjects(parts as Mesh[], false).length > 0) return true;
    }
  }
  return false;
}

/** Does a small ball at `point` touch a solid `accept` takes? (A point asked of the physics world, inside a convex solid or on its drawn surface.) */
function solidMeets(facts: ParkFacts, point: Vector3, accept: (c: Collider) => boolean): boolean {
  const physics = facts.world.physics;
  physics.flush();
  let found = false;
  physics.world.intersectionsWithShape(
    { x: point.x, y: point.y, z: point.z },
    { x: 0, y: 0, z: 0, w: 1 },
    new physics.R.Ball(0.04),
    () => {
      found = true;
      return false;
    },
    physics.R.QueryFilterFlags.EXCLUDE_SENSORS,
    ASK,
    undefined,
    undefined,
    accept,
  );
  return found;
}

/** Her middle, for a turret's {@link CastleTurretFact.offAxis}. */
const _axisMiddle = new Vector3();

/** How high a box collider's top stands, world y: its centre plus its half extents turned onto the world's y. */
function topOfBox(c: Collider): number {
  const h = c.halfExtents();
  if (!h) throw new Error('topOfBox: a collider that is not a box');
  const q = c.rotation();
  const r10 = 2 * (q.x * q.y + q.w * q.z);
  const r11 = 1 - 2 * (q.x * q.x + q.z * q.z);
  const r12 = 2 * (q.y * q.z - q.w * q.x);
  return c.translation().y + Math.abs(r10) * h.x + Math.abs(r11) * h.y + Math.abs(r12) * h.z;
}

function fmt(point: readonly [number, number]): string {
  return `${point[0].toFixed(1)}, ${point[1].toFixed(1)}`;
}
