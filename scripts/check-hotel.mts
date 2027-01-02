/**
 * **Does the hotel hold its people up, and stop them walking through the
 * furniture?**
 *
 * ```
 * npm run check:hotel
 * ```
 *
 * Four assertions, one per rule Jim asked for after playing the hotel
 * (7 August 2026), all measured on the **real built park** rather than on the
 * rules that built it:
 *
 * 1. **Nobody falls through the world.** Family QA found all seven hotel
 *    guests at y = −16.4…−16.9 m — the park's raw terrain height out at the
 *    hotel's coordinates — under rooms whose floors are solids at
 *    y = 0. The residents were already using the park's own ground sampler;
 *    what was wrong was where they *asked from*.
 *    `groundNear(physics, x, z, y)` only offers a floor within a step **up**
 *    of `y`, and `NpcCharacter`'s constructor seeds y from `terrainHeight`, so
 *    a body starting 16 m below its own floor is told, correctly, that it has
 *    none — and falls for ever. Fixed by `NpcCharacter.settle(from)` and
 *    `ResidentSpec.floorY`. This is QA's own suggested regression, widened
 *    from the residents to **every** child in the game, because the next one
 *    of these will be somebody else.
 * 2. **Every prop is solid.** Jim: *"the statues and chairs you can clip
 *    through are weird."* One footprint per prop, registered by
 *    `world/hotel/place.ts`, feeds both the physics world and the guest
 *    keep-outs — so this asks the physics world, which is the consumer that
 *    a child actually meets.
 * 3. **…except the beds.** They are platforms you stand on, and a wall round
 *    the edge of one would shove a jumping child back off it. Asserted
 *    explicitly rather than left as an absence, because "we forgot the beds"
 *    and "the beds are deliberately soft" look identical from outside.
 * 4. **Every declared window is built.** Rooms declare windows in
 *    `layout.ts` and `Hotel.glazeWall` clips them to the wall's solid spans,
 *    so a careless number is silently dropped rather than left floating in a
 *    doorway. Silent is the problem: this counts them.
 * 5. **The suite door is locked by collision, not by dialogue** — and the key
 *    genuinely opens it. Jim walked through the "locked" door and fell into
 *    the void: the lock was a trigger, and its own refusal cooldown gated the
 *    check that was the lock.
 * 6. **A player below the floor is caught.** The backstop in `Hotel.update`
 *    stands anyone under y = −2 back in their room — the net under every
 *    doorway bug not written yet.
 *
 * Proven red before it was trusted green: restoring the old settle height
 * fails (1) with all seven residents at −16.5 m; making a chair soft fails
 * (2); making a bed solid fails (3); widening a declared window past its
 * doorway fails (4); removing the lock wall fails (5) with the march 3.00 m
 * past the plane; disabling the backstop fails (6) with the player still at
 * −6 m; registering one flat walk-wedge per stair tread instead of
 * quarter-riser slices fails (14) with a 0.64 m single-stride rise.
 */

import './headless-canvas.mjs';
import { insideSkin, skinsOf, type Skin } from './lib/wallShells.mts';
import { BackSide, Box3, Mesh, type Object3D, Raycaster, SphereGeometry, Vector3 } from 'three';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { hotelKit } from './lib/lateModels.mts';
import { NAV_CELL, NavGrid, MAX_ROUTE_WAYPOINTS } from '../src/world/NavGrid.ts';
import { groundNear } from '../src/world/building/ground.ts';
import { playerNavGrid } from '../src/world/playerLattice.ts';
import { playBoundsAt } from '../src/world/spaceBounds.ts';
import { SHORTFALL_TOLERANCE } from '../src/entities/TapNavigator.ts';
import { circleBoundary } from '../src/world/boundary.ts';
import { HotelCinematic, MIN_SHOT_DISTANCE } from '../src/world/hotel/cinematic.ts';
import { IsoCamera } from '../src/core/IsoCamera.ts';
import { JUMP_APEX_HEIGHT, Player } from '../src/entities/Player.ts';
import { visibleBounds, visibleReachXZ } from '../src/art/style/measure.ts';
import { BED_MATTRESS_TOP, STAIR_RAIL_RADIUS } from '../src/art/models/hotelAssets.ts';
import {
  CAMERA_DISTANCE,
  CAMERA_YAW_DEGREES,
  CAMERA_PITCH_DEGREES,
  HOTEL_PLAY_RADIUS,
  MAX_FRAME_DELTA,
  NPC_RADIUS,
  PLAYER_LONGEST_STEP,
  PLAYER_MAX_SPEED,
  PLAYER_RADIUS,
  PLAYER_SPRINT_MULTIPLIER,
} from '../src/core/constants.ts';
import { BLINK_DURATION } from '../src/art/style/faceLife.ts';
import {
  ROOMS,
  BREAKFAST,
  CORRIDOR,
  DOORWAY_THROUGH_DEPTH,
  GARDEN_FLOOR,
  type HotelRoom,
  HOTEL_FLOORS,
  LOBBY,
  LOBBY_FOYER_GROWTH,
  RECEPTION_ORIGIN_SHIFT,
  LOBBY_HALL_DOOR_X,
  OCEAN_FLOOR,
  SUITE,
  SUITE_BEDSIDE_X,
  SUITE_BEDSIDE_Z,
  BEDSIDE_TABLE_RADIUS,
  SUITE_CRYSTAL_SPOTS,
  SUITE_BED_SPOTS,
  SUITE_BED_HALF_X,
  SUITE_BED_HALF_Z,
  SUITE_DOOR_WIDTH,
  petBedSlots,
  MIDDLE_BEDROOM_INDEX,
  petBedFootprintRadius,
  clearFloorAround,
  doorwayClearanceZones,
  relativeLuminance,
  THEME_FLOOR_CONTRAST_MIN,
  WALL_HALF_DEPTH,
  mezzanineGuardedEdges,
  mezzanineHidesPoint,
  SUITE_WARDROBE,
  SUITE_WARDROBE_FRONT_Z,
  SUITE_WARDROBE_STAND,
  SUITE_WARDROBE_DRESSING_SPOT,
  wardrobeFootprint,
  wardrobeKeepClear,
} from '../src/world/hotel/layout.ts';
import { ceilingName, ceilingOf } from '../src/world/ceilings.ts';
import { isClearOfDoorways } from '../src/world/hotel/place.ts';
import { petBedFit } from '../src/world/hotel/petBedFit.ts';
import { defaultCharacterChoice } from '../src/ui/CharacterCreation.ts';
import { SAVE_VERSION } from '../src/state/save.ts';
import { ZONE_HEIGHT_TOLERANCE, pickInteractZone } from '../src/world/interact.ts';
import { cameraOffset } from '../src/core/cameraRig.ts';
import { segmentsMinusGaps } from '../src/world/wallRuns.ts';
import { BUFFET_TOP, SOFA_SEAT_TOP } from '../src/world/hotel/dressing.ts';
import { spaceAt, SPACE_GARDEN } from '../src/world/spaces.ts';
import { terrainHeight } from '../src/world/terrain.ts';
import { upFor } from '../src/world/up.ts';
import { placedEntry } from '../src/world/parkLayout.ts';
import { TOWER_DOOR_HALF, TOWER_FACADE_ALONG } from '../src/world/hotel/Hotel.ts';
import { StepOut } from '../src/ui/StepOut.ts';
import { CAFE_TABLE_A, CAFE_TABLE_B, TABLE_TOP, RECEPTION_X, RECEPTION_Z, WARDROBE_KIND, STATUE_KINDS, walkedIntoWardrobe } from '../src/world/hotel/interior.ts';
import { saveFlags } from '../src/state/flags.ts';
import { gameStore, walksInParade } from '../src/state/index.ts';
import { shopItem, ALL_CATALOGUE_ITEMS } from '../src/world/building/shops/catalogue.ts';
import { Parade } from '../src/entities/parade/Parade.ts';
// The game's own definition of "that was not a walk", so probe 3d's teleport
// clause jumps by an amount the game agrees is a jump. See its use below.
import { TELEPORT_GAP } from '../src/entities/parade/trail.ts';
import { ACCEPTANCE_SCOPE } from './lib/checkScope.mts';
import { KID_HEIGHT } from '../src/art/models/kidHeight.ts';
import { PEOPLE_GROUPS, SKIN, type Collider } from '../src/physics/Physics.ts';
import { drawnPieces } from '../src/physics/solids.ts';
import type { CharacterBody } from '../src/physics/CharacterBody.ts';
import { BUILDING_STEP_UP } from '../src/core/constants.ts';
import { hotelTowerFindings } from './lib/hotelTower.mts';
import { roomFor, standsAt, Walker, HER } from './lib/bodyProbe.mts';
import { colliderBounds } from './lib/hotelProbe.mts';
import type { DoorFramePartRange } from '../src/art/models/doorFrames.ts';

/** A frame's input with nothing pressed: the hotel reads it every frame it is drawn. */
const NOTHING_PRESSED = { anyPress: false, pointerPress: null, justPressed: () => false, isDown: () => false };

/**
 * **How far BELOW the surface that supports her counts as falling.**
 *
 * **The surfaces are the physics world's solids:** `underfoot` is the first solid under a step over her feet, `column`
 * the first under {@link COLUMN_LOOK} over them (the floor she fell through).
 * The history below is the reasoning, and it carries over: the gated question
 * first, the whole column when nothing is at her feet. One thing the physics
 * world does not have is the terrain showing through a room — a pocket room
 * has nothing under its floor at all — so the "terrain is not a floor here"
 * special case is gone with the sampler that needed it.
 *
 * This replaces `FLOOR_OF_THE_WORLD = -2`, an absolute world `y`, and the
 * replacement is not a tuning change — the old constant had stopped being able
 * to detect a fall at all.
 *
 * On a sphere the ground itself is below −2 m from about **33 m** out, and this
 * clause sweeps `npcs.all` — every outdoor park child, not only hotel
 * residents. Measured on the canonical seed at the park's authored scale, all
 * **19** of its complaints were children who were perfectly fine:
 *
 *   8 children, 38–55 m out, clearance above terrain −0.015 to +0.027 m
 *     — standing on the grass
 *   11 children, 78–83 m out, clearance 1.966 to 2.173 m
 *     — riding in the cat bus (the cluster sits on `cat-bus-trim`'s floor,
 *       top y −12.01, and ~2 m is the height of a bus floor)
 *
 * Its own docblock cites family QA finding all seven hotel residents falling
 * through the world. **That capability was gone**: a real fall was one line
 * among nineteen, indistinguishable from an entire arriving bus-load.
 *
 * ## Why this question, and why it needs no exemptions
 *
 * The honest question is not "is she low" but **"is she below the surface that
 * is holding her up"**, and the physics world is this project's owner of
 * that — it holds castle floors, ramps, landings, moving platforms and the
 * terrain as solids, and this very file asks it five other times.
 * Asking it makes every case fall out without a special case for any of them:
 *
 * | who | y vs its surface | verdict |
 * |---|---|---|
 * | a child on grass | ≈ 0 | fine |
 * | a child on a bus, a deck, a bridge | **above** it | fine |
 * | a child through the floor | far **below** it | **falling** |
 *
 * A rider is *above* her surface, so she is quiet here for the same reason a
 * child on a castle deck is: being held up is what the sign of this number
 * means. Nothing is exempted, which matters — an exemption for "scripted"
 * characters would have hidden the bus dropping its passengers, which is
 * precisely a fall somebody would want to hear about.
 *
 * ## Which surface, though — the one under her feet is not always the one she
 * ## fell through
 *
 * Asking `sample(x, z, at.y)` alone is **not enough, and that version of this
 * clause could not see the very fall the check was written for.** `sample` is
 * ceiling-gated: it only offers a ramp or a platform within `BUILDING_STEP_UP`
 * (0.62 m) **above** `y`. So the instant a child drops more than a knee-height
 * through a platform, *her own floor leaves the sampler's answer*, and what
 * comes back is the ungated fallthrough underneath it. The surface she fell
 * through is by construction the one `sample(x, z, at.y)` will not name.
 *
 * Measured on `d913616`, canonical seed 20260728, all seven hotel residents
 * dropped 3 m through their y = 0 room floors: `sample` answered −220.00 (the
 * terrain, 220 m below a room that does not stand on it), `below` came out
 * **negative**, and all seven were counted into `carried` — "held up by
 * something that is not the ground" — while the run printed `check:hotel OK`.
 * Seven children under the floor, absorbed by the reassuring bucket.
 *
 * So this clause asks **two** questions of the sampler and picks between them:
 *
 * - `underfoot` — `sample(x, z, at.y)`, the gated answer: what she could step
 *   up onto from where she is. This is what "holding her up" means.
 * - `column` — `sample(x, z, ABOVE_EVERY_SURFACE)`, ungated: the **highest**
 *   walkable surface anywhere in her column, including the floor she has
 *   already fallen past.
 *
 * She is judged against `underfoot` when `underfoot` is genuinely at her feet,
 * and against `column` when it is not. That single choice, and not a list of
 * exceptions, is what makes every case come out right:
 *
 * | who | underfoot | judged against | verdict |
 * |---|---|---|---|
 * | a child on grass | at her feet | underfoot, ≈ 0 | fine |
 * | a child on a bus, a deck, a bridge | 2 m below her | column, ≈ −2 | carried |
 * | a child on the ground **under** a bridge deck | at her feet | underfoot, ≈ 0 | **fine** |
 * | a child through a platform | the terrain far below | column = her floor | **falling** |
 *
 * Row three is the reason the gated question is asked first rather than
 * discarded. Judging everybody against `column` alone is simpler and it is
 * wrong: measured on the canonical seed, **67 of 40401 swept garden points
 * (0.17%) have a column top more than 1 m above the ground a body standing
 * there would be offered** — the railway bridge decks, worst 5.09 m at
 * (−24, 36), gated −4.12 / column 0.97. Every child standing on the grass
 * under one of those would be reported as falling. That is nineteen false
 * positives all over again, and this check has already died of those once.
 *
 * ## `carried` cannot be a hiding place any more
 *
 * A body is `carried` only when she is above `column` — above *everything*
 * the physics world holds in her column. A child who has fallen through her
 * floor is by definition **below** her column top, so she can no longer land
 * there; the bucket is now exactly "something the physics world does not hold is
 * holding her up", which is the bus, and which is #633.
 */
const FALLEN_BELOW_SURFACE = 1;

/**
 * How far a body may float above the surface under her before that surface has
 * stopped being what holds her up. A rider sits ~2 m above the terrain.
 */
const CLEAR_OF_SURFACE = 0.25;

/**
 * How far over her feet the **whole column** is looked down from — over any
 * floor she can have fallen through (the hotel's highest is the gallery at
 * 5.44 m; the park's decks a few metres), so `column` finds it.
 */
const COLUMN_LOOK = 60;

/** How long the crowd is run before anybody is asked where they are. */
const SETTLE_SECONDS = 8;

const problems: string[] = [];
/**
 * The failures a park's own decisions made rather than the hotel's code: what
 * the park stood in front of the tower — scenery that stops every march short
 * of the shell, or walls up the doorway. The hotel itself is authored and the
 * same on every park. Under the acceptance scope (`lib/checkScope.mts`) only
 * these fail the run; in CI everything does.
 */
const decisions: string[] = [];
// **A full house** (`CHECK_HOTEL_PETS=n`): the main park built with `n`
// companions owned, so each bedroom is dressed with as many pet beds as it
// holds and probes 31 and 33 measure the floor between them. The save this
// check otherwise starts from owns one companion, and one pet bed a bedroom
// cannot shut a lane: the wedge behind the beds Jim found on 19 Dec 2026 took
// two or more.
const fullHouse = Math.floor(Number(process.env['CHECK_HOTEL_PETS'] ?? 0));
if (fullHouse > 0) {
  const companions = ALL_CATALOGUE_ITEMS.filter((item) => walksInParade(item.kind));
  gameStore.earn(100000);
  let bought = 0;
  for (let i = 0; i < fullHouse; i += 1) {
    const spec = companions[i % companions.length];
    if (spec !== undefined && gameStore.buy(spec).outcome === 'kept') bought += 1;
  }
  gameStore.setCarried(null);
  process.stderr.write(`[CHECK_HOTEL_PETS] the main park is built with ${bought} companion(s) bought (${fullHouse} asked)\n`);
}
const { world, scene } = quietly(() => buildHeadlessPark());
const { npcs, hotel } = world;

// ------------------------------------------------- the physics instruments
//
// Every room here is solid as it is drawn (#891), and these ask the physics
// world — the one a child actually meets — rather than the old engine's
// colliders and walk sampler, which the hotel no longer registers anything
// with. Her body is `bodyProbe.mts`'s: `roomFor` (does a body her size stand
// here?) and `Walker` (her own `CharacterBody`, a stride a frame).
const physics = world.physics;
physics.flush();

// **Red-run hook** (CLAUDE.md: break every check you change and watch it go
// red): `CHECK_HOTEL_REMOVE='hotel balustrade,hotel.bed'` switches off every
// collider whose name contains one of the comma-separated parts, so a clause
// can be shown to fail on a world that lacks what it guards. Unset in CI.
{
  const parts = (process.env['CHECK_HOTEL_REMOVE'] ?? '').split(',').map((part) => part.trim()).filter((part) => part !== '');
  if (parts.length > 0) {
    let off = 0;
    physics.world.forEachCollider((c) => {
      const what = physics.infoOf(c)?.what ?? '';
      if (parts.some((part) => what.includes(part))) {
        c.setEnabled(false);
        off += 1;
      }
    });
    physics.stepWorld();
    process.stderr.write(`[CHECK_HOTEL_REMOVE] ${off} collider(s) switched off for ${parts.join(' | ')}\n`);
  }
}

/**
 * **The surface she would stand on at `(x, z)`, from `y`**: the first solid
 * straight down from one step over it — what she could step up onto from
 * there, or drop onto. `-Infinity` with nothing under her at all.
 */
function floorAt(x: number, z: number, y: number, reach = 40): number {
  return physics.groundBelow(x, y + BUILDING_STEP_UP, z, BUILDING_STEP_UP + reach)?.y ?? -Infinity;
}

/** **Something solid stands where her body would**, feet on the floor at `floorY` — what the old engine's push-out measured as a deflection. */
function blockedAt(x: number, z: number, floorY = 0, radius = PLAYER_RADIUS): boolean {
  return !roomFor(physics, x, z, floorY, radius);
}

/** One body for every march in this file, re-stood at each march's start. */
const walker = new Walker(physics, 'check:hotel');
/** The same body, by a name the blocks that keep a player double called `walker` can still reach. */
const marcher = walker;

/**
 * **What her body is up against** along `(dx, dz)`, by the name it was made
 * under — the one thing a "she stopped short" failure must say, because the
 * distance alone cannot tell a doorframe from a sofa from a seam in the floor.
 */
function stoppedBy(w: Walker, dx: number, dz: number): string {
  const d = Math.hypot(dx, dz) || 1;
  const hit = physics.world.castShape(
    w.body.collider.translation(),
    w.body.collider.rotation(),
    { x: dx / d, y: 0, z: dz / d },
    w.body.collider.shape,
    0,
    0.3,
    true,
    physics.R.QueryFilterFlags.EXCLUDE_SENSORS,
    undefined,
    w.body.collider,
  );
  if (!hit) return 'nothing ahead (stood still or slid)';
  const info = physics.infoOf(hit.collider);
  return info ? `'${info.what}' (${info.owner})` : 'an unlabelled collider';
}

/** Stands {@link marcher} at `(x, z)`: on the floor under `y` in a room, on the ground in the park. */
function standMarcher(x: number, y: number, z: number): Vector3 {
  marcher.stand(x, spaceAt(x, z) === SPACE_GARDEN ? terrainHeight(x, z) + 1 : y, z);
  return marcher.feet;
}

// ---------------------------------------------------------------- 1. falling

const fakeInput = { justPressed: () => false } as never;
const playerPosition = new Vector3(0, 0, 0);
for (let frame = 0; frame < 60 * SETTLE_SECONDS; frame += 1) {
  npcs.update({
    dt: 1 / 60,
    elapsed: frame / 60,
    input: fakeInput,
    playerPosition,
    cameraForward: new Vector3(0, 0, 1),
    frame,
  });
}

// --------------------------------------------- 1a. a control on the instrument
//
// The clause below judges each body against the first solid under her feet,
// or under the whole column when nothing is at her feet. Before it is trusted
// it is run on three bodies whose answer is known: one stood on the lobby's
// floor (held up), one 3 m under it (fallen through) — the very regression
// this clause exists for, made on purpose — and one in the air half a metre
// over it, under the lobby's ceiling (not fallen: she is over her floor). If
// the instrument cannot tell them apart, `check:hotel` goes red naming the
// numbers.

/**
 * **The first thing that stays where it is under `(x, y, z)`**: the solid
 * `groundBelow` finds, past anything that moves — and, with `pastCeilings`,
 * past a room's ceiling (`ceilings.ts`).
 *
 * **A ceiling is over her head, as a bus roof is over a rider.** Since every
 * room got one (10 Dec 2026) the top of an indoor column is its ceiling, never
 * its floor, so a body anywhere under it and not at her feet's surface read
 * as "under the surface" by the ceiling's height. On #906's park 5 (14 Dec
 * 2026) a crowd child, Uma, came through the castle door three frames before
 * the measurement and stood 0.37 m over the mall floor (-6.84 over -7.21),
 * dropping onto it as everyone who comes through that door does — and was
 * reported "5.81 m BELOW the surface", the surface being the mall's ceiling at
 * -1.03. Only the column looks past ceilings: under her feet a ceiling is
 * still a solid she could be stood on. A bus's roof, a lift car or a
 * ride's carriage is a mover, and a rider inside one has it over her head, not
 * under her feet — the column of the 10 park kids on the cat bus at 81 m out
 * ended at its roof 3.8 m above them, and the clause read them as fallen
 * through the world. `-Infinity` with nothing under.
 */
function staticBelow(x: number, y: number, z: number, reach: number, pastCeilings = false): number {
  const from = new Vector3(x, y, z);
  const up = new Vector3();
  let left = reach;
  for (let hops = 0; hops < 16; hops += 1) {
    const hit = physics.groundBelow(from.x, from.y, from.z, left);
    if (!hit) return -Infinity;
    if (!physics.moverOf(hit.collider) && !(pastCeilings && ceilingOf(hit.collider))) return hit.y;
    // Past the mover (or the ceiling): from just under where the ray met it, along the same line down.
    const met = new Vector3(hit.x, hit.y, hit.z);
    left -= from.distanceTo(met) + 0.01;
    upFor(met.x, met.y, met.z, up);
    from.copy(met).addScaledVector(up, -0.01);
    if (left <= 0) return -Infinity;
  }
  return -Infinity;
}

/** How far below the surface holding her up a body at `at` is, and whether that surface is at her feet. */
function belowSurface(at: { readonly x: number; readonly y: number; readonly z: number }): {
  readonly underfoot: number;
  readonly column: number;
  readonly holdsHerUp: boolean;
  readonly below: number;
} {
  // **Over her along her own up, not along world y.** The park is a planet: 81 m
  // out its up leans 21° off world y, and `groundBelow` looks down along that
  // lean, so a ray started 60 m over her in world y comes down 22 m to one side
  // of her and reports whatever hill is there (the 10 park kids on the cat bus
  // at 81 m out were read "3.8 m below the surface" of a hill that was not under
  // them at all).
  const up = upFor(at.x, at.y, at.z, new Vector3());
  const underfoot = staticBelow(at.x + up.x * BUILDING_STEP_UP, at.y + up.y * BUILDING_STEP_UP, at.z + up.z * BUILDING_STEP_UP, BUILDING_STEP_UP + 40);
  const column = staticBelow(at.x + up.x * COLUMN_LOOK, at.y + up.y * COLUMN_LOOK, at.z + up.z * COLUMN_LOOK, COLUMN_LOOK + 40, true);
  const holdsHerUp = underfoot - at.y >= -CLEAR_OF_SURFACE;
  const surface = holdsHerUp ? underfoot : column;
  return { underfoot, column, holdsHerUp, below: surface - at.y };
}
{
  const standing = belowSurface({ x: LOBBY.originX, y: 0, z: LOBBY.originZ });
  const fallen = belowSurface({ x: LOBBY.originX, y: -3, z: LOBBY.originZ });
  if (!standing.holdsHerUp || Math.abs(standing.below) > 0.05) {
    problems.push(
      `CONTROL FAILED: a body stood on the lobby floor reads ${standing.below.toFixed(2)} m below its surface ` +
        `(underfoot ${standing.underfoot.toFixed(2)}, column ${standing.column.toFixed(2)}) — the falling clause cannot see a floor`,
    );
  }
  if (fallen.below <= FALLEN_BELOW_SURFACE) {
    problems.push(
      `CONTROL FAILED: a body 3 m under the lobby floor reads only ${fallen.below.toFixed(2)} m below its surface ` +
        `(underfoot ${fallen.underfoot.toFixed(2)}, column ${fallen.column.toFixed(2)}) — the falling clause cannot see a fall`,
    );
  }
  // In the air under the ceiling: over her floor, so not fallen — and the
  // ceiling really is in her column, or this control asserts nothing.
  const aloft = belowSurface({ x: LOBBY.originX, y: 0.5, z: LOBBY.originZ });
  const columnTop = staticBelow(LOBBY.originX, COLUMN_LOOK, LOBBY.originZ, COLUMN_LOOK + 40);
  if (!(columnTop > aloft.column + 1)) {
    problems.push(
      `CONTROL FAILED: no ceiling over the lobby's middle (column top ${columnTop.toFixed(2)}, past ceilings ${aloft.column.toFixed(2)}) — ` +
        'the in-the-air control below asserts nothing',
    );
  }
  if (aloft.below > FALLEN_BELOW_SURFACE) {
    problems.push(
      `CONTROL FAILED: a body 0.5 m over the lobby floor, under its ceiling at ${columnTop.toFixed(2)}, reads ${aloft.below.toFixed(2)} m below its surface ` +
        `(underfoot ${aloft.underfoot.toFixed(2)}, column ${aloft.column.toFixed(2)}) — the falling clause takes a ceiling for a floor`,
    );
  }
}

let lowest = Infinity;
/** `null` until somebody has been measured — never `-Infinity` in a printed line. */
let worstBelow: number | null = null;
let carried = 0;
for (const character of npcs.all) {
  const at = character.position;
  lowest = Math.min(lowest, at.y);
  const { underfoot, column, holdsHerUp, below } = belowSurface(at);
  if (!Number.isFinite(underfoot) && !Number.isFinite(column)) {
    // Nothing solid anywhere in her column: she is over the void beside a
    // room (a pocket room has nothing under its floor), or under it.
    problems.push(
      `${character.name} has no floor anywhere in her column after ${SETTLE_SECONDS} s — ` +
        `she is at y=${at.y.toFixed(2)} in ${spaceAt(at.x, at.z)} at ` +
        `(${at.x.toFixed(1)}, ${at.z.toFixed(1)})`,
    );
    continue;
  }
  if (worstBelow === null || below > worstBelow) worstBelow = below;
  // Above everything in her column — on a bus, held up by something that is
  // not a solid (a scripted seat). A body *below* her column top can never land here.
  if (below < -CLEAR_OF_SURFACE) carried += 1;
  if (below > FALLEN_BELOW_SURFACE) {
    const surface = holdsHerUp ? underfoot : column;
    problems.push(
      `${character.name} is ${below.toFixed(2)} m BELOW the surface under her after ` +
        `${SETTLE_SECONDS} s — she is at y=${at.y.toFixed(2)} at ` +
        `(${at.x.toFixed(1)}, ${at.z.toFixed(1)}), ${Math.hypot(at.x, at.z).toFixed(1)} m out, ` +
        `and the surface there is ${surface.toFixed(2)} m` +
        `${holdsHerUp ? '' : ` (the highest in her column; the first solid under a step over her feet is ${underfoot.toFixed(2)} m, ` +
          `which is not under her feet)`}. She is falling through the world`,
    );
  }
}
// What this run actually covered, on every run — a fall detector that has
// stopped detecting must say so rather than reporting a confident zero.
process.stderr.write(
  `[hotel fall] ${npcs.all.length} character(s) measured against the solid beneath each; ` +
    `worst was ${worstBelow === null ? 'nothing measured' : `${worstBelow.toFixed(3)} m`} below its own surface ` +
    `(fails over ${FALLEN_BELOW_SURFACE} m); ` +
    `${carried} stood clear of theirs, held up by something that is not a solid or in the air over it — ` +
    `which here means above the HIGHEST solid in their own column (a room's ceiling aside: it is over ` +
    `their heads), so a body that has fallen through a floor cannot be counted among them.\n` +
    `[hotel fall] NOT COVERED: leaving a vehicle. A rider who fell through the bus floor ` +
    `would land on the ground and read as standing on grass. This clause answers "is she ` +
    `under the surface that holds her up", not "is she still in the thing she was riding".\n`,
);
if (npcs.all.length === 0) {
  problems.push('ASSERTS NOTHING: no characters existed to measure, so "nobody fell" is vacuous');
}

// Every resident should also still be in the room they belong to.
for (const resident of hotel.residents) {
  const first = resident.waypoints[0];
  if (!first) {
    problems.push(`${resident.name} has no waypoints at all`);
    continue;
  }
  const room = ROOMS.find((r) => Math.hypot(first.x - r.originX, first.z - r.originZ) < 40);
  if (!room) {
    problems.push(`${resident.name}'s circuit is not in any room`);
    continue;
  }
  for (const point of resident.waypoints) {
    if (blockedAt(point.x, point.z, resident.floorY ?? 0, NPC_RADIUS)) {
      problems.push(
        `${resident.name} has a waypoint inside something solid at ` +
          `(${point.x.toFixed(1)}, ${point.z.toFixed(1)}) — a body ${NPC_RADIUS} m round stood there meets it`,
      );
    }
  }
}

// ------------------------------------------------------- 2/3. solid and soft

// "Solid" is asked of the physics world with her body stood on the room's
// floor (`blockedAt`): something there is in her way.

// The first pet statue where the corridor drew it, by name (`petStatue`), never
// a typed spot: the row's pitch is derived from her width, and a literal here
// went stale the last time it changed.
hotel.hotelRoot.updateMatrixWorld(true);
const firstStatue = new Vector3(NaN, NaN, NaN);
hotel.hotelRoot.getObjectByName(`hotel.petStatue.${STATUE_KINDS[0]}`)?.getWorldPosition(firstStatue);
if (Number.isNaN(firstStatue.x)) problems.push(`no corridor statue named hotel.petStatue.${STATUE_KINDS[0]} to probe`);

const mustBeSolid: readonly [string, number, number][] = [
  // On the axis south of the arch (the imperial relayout) — the walk-through
  // runs entrance → statue medallion → under the arch, and you go round it.
  // z carries `LOBBY_FOYER_GROWTH` and, since 18 Aug 2026's reception-room
  // split, `RECEPTION_ORIGIN_SHIFT` too (both `layout.ts`), same as the
  // statue itself — this literal duplicates `Hotel.ts`'s `STATUE_Z`, which
  // is exactly the "two definitions of one thing" trap CLAUDE.md warns
  // about, but `STATUE_Z` is a private `const` inside `dressLobby` with
  // nothing exported to import instead.
  ['the lobby RiPika statue', LOBBY.originX + 0, LOBBY.originZ + 4.6 + LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT],
  // Reception stands in the entrance foyer now, a few strides inside the
  // front door (issue #270) — imported from `Hotel.ts` rather than typed
  // again beside it, because a second literal here is exactly how the *last*
  // relayout went stale: this line kept the desk's old spot after the desk
  // moved, and it kept passing anyway because that old spot happened to sit
  // inside the staircase's own solid wedge. Probe 13 separately asserts the
  // interact zone is anchored on this same footprint.
  ['the reception desk', LOBBY.originX + RECEPTION_X, LOBBY.originZ + RECEPTION_Z],
  // z carries `LOBBY_FOYER_GROWTH` and `RECEPTION_ORIGIN_SHIFT`, same as the sofa itself.
  ['a lobby sofa', LOBBY.originX + 5.9, LOBBY.originZ + 4.8 + LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT],
  // z carries `LOBBY_FOYER_GROWTH` (−) and `RECEPTION_ORIGIN_SHIFT` (−) with
  // the rest of the hall it stands in.
  ['a lobby crystal column', LOBBY.originX - 11.9, LOBBY.originZ - 6.6 - LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT],
  ['a Floor 12 hedge', GARDEN_FLOOR.originX - 6.4, GARDEN_FLOOR.originZ - 6.4],
  ['a Floor 12 bench', GARDEN_FLOOR.originX + 2.2, GARDEN_FLOOR.originZ + 5.2],
  ['a Floor 33 seaweed clump', OCEAN_FLOOR.originX - 8.4, OCEAN_FLOOR.originZ - 6.4],
  ['a Floor 33 bench', OCEAN_FLOOR.originX + 0, OCEAN_FLOOR.originZ + 5.4],
  // Table b1-a's spot — moved 8 Aug 2026 for the tap-spacing rule; if it
  // moves again, `dressBreakfast`'s table list is the owner to copy from.
  ['a breakfast table', BREAKFAST.originX - 6.4, BREAKFAST.originZ + 6.2],
  ['the buffet counter', BREAKFAST.originX + 1.5, BREAKFAST.originZ - 7.4],
  ['a Floor 50 pet statue', firstStatue.x, firstStatue.z],
  ['a suite bedside table', SUITE.originX + (SUITE_BEDSIDE_X[0] ?? 0), SUITE.originZ + SUITE_BEDSIDE_Z],
];
for (const [what, x, z] of mustBeSolid) {
  if (!blockedAt(x, z)) problems.push(`${what} is not solid — a child walks straight through it`);
}

// A breakfast chair, found the way the game finds one: from the table it was
// built around, so this cannot drift if the layout does.
//
// **Probed 0.4 m beyond the chair's own centre, on purpose.** A chair sits
// 1.05 m from its table, and a player-sized body at the chair's centre is
// already inside the *table's* reach (0.6 + 0.62 = 1.22 m) — so the obvious
// probe passes whether the chair is solid or not, and it did: making the chair
// soft left this check green. That is CLAUDE.md's "green can mean incapable of
// failing", caught by mutating it. Out here the table cannot reach (1.45 m)
// and the chair still can (0.4 m against 0.3 + 0.62), so the answer is about
// the chair.
const chairYaw = 0.34;
const chairX = BREAKFAST.originX - 6.4 + Math.sin(chairYaw) * 1.45;
const chairZ = BREAKFAST.originZ + 6.2 + Math.cos(chairYaw) * 1.45;
if (!blockedAt(chairX, chairZ)) {
  problems.push('a breakfast chair is not solid — Jim asked for exactly this one');
}

// -------------------------------------------- 11. furniture is landable-on
//
// Jim, live play, 7 Aug 2026: *"jumping is also very underpowered in the
// hotel... I can't even jump onto a sofa that's much less tall than my jump —
// I should be able to jump onto any solid item that's not too high."* Root
// cause: every prop went through `place.ts` with the default
// `topHeight = Infinity`, making a 0.5 m sofa an infinitely tall pillar.
//
// Three claims per exemplar prop, each asked of the built world:
//  * solid from the floor (the existing mustBeSolid probes above);
//  * **yielding to feet on its top** — a probe stood at the prop's own top
//    height is not pushed, which is what lets her stand there;
//  * **standable** — her feet, asked the way `Player` asks them
//    (`CharacterBody`: the ground or the top of a solid she is over), come to rest on its top. Since the engine rework there is
//    no plate laid on a prop: the solid's own top is the surface, so this is
//    asked of the solid itself.
// Plus a sweep: no circle collider inside any hotel room may be infinitely
// tall, so the next prop placed cannot regress to a pillar silently.
//
// Proven red before trusted green, on the pre-fix build: the sofa-top probe
// was deflected 1.10 m, the sofa sample said 0.00 m, and the sweep counted
// 76 infinite pillars.
//
// **Since #891, asked of the physics world**, where a solid's top and its
// sides are one shape and cannot fight: "standable" is her body, dropped onto
// the prop anywhere within {@link ON_TOP_REACH} of its middle (`Physics.floorBelow`
// — how most games put a character down), coming to rest on that prop's own
// solid at its top, clear of everything; and the pillar sweep reads every
// prop solid's real top off its own shape. The first spot a ring search finds
// is not enough: at a sofa's middle her body rests on its back's edge.

/** How far from a prop's middle a spot on its top is looked for: a sofa's seat is in front of its back. */
const ON_TOP_REACH = 0.8;

/**
 * Where her body, dropped from over it, comes to rest standing on the solid
 * `kind` near `(x, z)` with her feet from `top` to `top + over` — or `null`.
 * Asked every 0.1 m out to {@link ON_TOP_REACH}, nearest first.
 */
function spotOnTop(x: number, top: number, z: number, kind: string, over = 0.1): { x: number; y: number; z: number } | null {
  for (let ring = 0; ring <= ON_TOP_REACH + 1e-9; ring += 0.1) {
    const samples = ring === 0 ? 1 : Math.max(8, Math.round((ring * Math.PI * 2) / 0.1));
    for (let i = 0; i < samples; i += 1) {
      const angle = (i / samples) * Math.PI * 2;
      const ax = x + Math.cos(angle) * ring;
      const az = z + Math.sin(angle) * ring;
      const landed = physics.floorBelow(HER, ax, top + over + 0.5, az, over + 0.6, { people: false });
      if (!landed || landed.y < top - 0.05 || landed.y > top + over) continue;
      const under = physics.groundBelow(ax, landed.y + 0.05, az, 0.3, { people: false });
      if (under && physics.infoOf(under.collider)?.what === kind) return landed;
    }
  }
  return null;
}

const mustBeMountable: readonly [string, number, number, number, string][] = [
  ['a lobby sofa', LOBBY.originX + 5.9, LOBBY.originZ + 4.8 + LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT, SOFA_SEAT_TOP, 'hotel.sofa'],
  ['the buffet counter', BREAKFAST.originX + 1.5, BREAKFAST.originZ - 7.4, BUFFET_TOP, 'hotel.buffet'],
  ['a breakfast table', BREAKFAST.originX - 6.4, BREAKFAST.originZ + 6.2, 0.74, 'hotel.breakfastTable'],
  // Not a Floor 50 pet plinth, any more: a pet stands on its middle, and no
  // child fits beside one (her radius and the slimmest pet's reach, the
  // bunny's 0.46 m, are more than the plinth's 0.95), so its top was only ever
  // reached by standing inside the pet (review of #801). Probe 34 walks and
  // hops at every statue and holds her out of it.
];
for (const [what, x, z, top, kind] of mustBeMountable) {
  const surface = floorAt(x, z, top);
  if (Math.abs(surface - top) > 0.05) {
    problems.push(
      `${what}'s solid top is at ${surface.toFixed(2)} m where its drawn top is ${top.toFixed(2)} m — ` +
        `she would land on air, or sink into it`,
    );
  }
  if (!spotOnTop(x, top, z, kind)) {
    problems.push(
      `${what} has nowhere on its ${top.toFixed(2)} m top her body fits standing, within ` +
        `${ON_TOP_REACH} m of its middle — she can jump over it but never onto it`,
    );
  }
}

// **No prop is a pillar.** Every prop solid the hotel made, its top read off
// its own shape (`colliderBounds`): nothing a prop is solid as may stand over
// the walls round it.
{
  let measured = 0;
  let pillars = 0;
  for (const { what, solid } of hotel.propSolids) {
    const bounds = solid.collider ? colliderBounds(solid.collider) : null;
    if (!bounds) continue;
    const at = bounds.getCenter(new Vector3());
    const room = ROOMS.find((r) => Math.abs(at.x - r.originX) <= r.halfX + 4 && Math.abs(at.z - r.originZ) <= r.halfZ + 4);
    if (!room) continue;
    const top = bounds.max;
    measured += 1;
    if (top.y > room.wallHeight + 0.01) {
      pillars += 1;
      problems.push(
        `a hotel prop solid ('${what}') at (${at.x.toFixed(1)}, ${at.z.toFixed(1)}) stands ${top.y.toFixed(2)} m tall, over ` +
          `its room's ${room.wallHeight.toFixed(2)} m walls — a pillar, not the prop that is drawn (world/hotel/place.ts)`,
      );
    }
  }
  process.stderr.write(`[hotel pillars] ${measured} prop solid(s) measured top-down; ${pillars} over their room's walls\n`);
  if (measured === 0) problems.push('ASSERTS NOTHING: no hotel prop solid was measured for its top');
}

// Read off `layout.ts` rather than copied: these three pairs used to live here
// as literals, and the day the suite became four rooms every one of them went
// stale at once — six failures about beds that had simply moved.
//
// **A bed is solid, and somewhere to stand** — it used to be the one piece of
// furniture placed soft (a walkable plate with no body), and this clause held
// it soft. Since the engine rework a bed is one filled solid like the sofa: it
// stops a child on the floor and holds still under feet on its mattress. Since
// #891 it is its drawing — the duvet and pillows stand 0.64–0.72 m, over her
// 0.62 m step — so she gets on it by a hop, not a step (Eleri's jumpy-jumpy,
// with no plate laid on top).
for (const [index, spot] of SUITE_BED_SPOTS.entries()) {
  const what = `bed ${index + 1}`;
  const x = SUITE.originX + spot[0];
  const z = SUITE.originZ + spot[1];
  if (!blockedAt(x, z)) {
    problems.push(`${what} is not solid — a child on the floor walks straight through it (see world/hotel/place.ts)`);
  }
  // **On the bed is on its drawn top** (#891): the bed's solid is its
  // drawing, bedding and all — the duvet and pillows stand over the
  // mattress's `BED_MATTRESS_TOP` — so she is on the bed with her feet
  // anywhere from the mattress up to the bed solid's own top.
  const bedSolid = hotel.propSolids
    .filter((prop) => prop.what === 'hotel.bed' && prop.solid.collider)
    .map((prop) => colliderBounds(prop.solid.collider!))
    .find((bounds) => bounds !== null && x >= bounds.min.x && x <= bounds.max.x && z >= bounds.min.z && z <= bounds.max.z);
  if (!bedSolid) {
    problems.push(`${what} has no 'hotel.bed' solid over its spot at (${spot[0]}, ${spot[1]}) — the bed is not solid as drawn`);
  } else if (!spotOnTop(x, BED_MATTRESS_TOP, z, 'hotel.bed', bedSolid.max.y - BED_MATTRESS_TOP + 0.02)) {  // flat-ok: a bed solid's own drawn height, in the suite's flat plate off the planet
    problems.push(
      `${what} has nowhere on it her body fits standing, feet from its ${BED_MATTRESS_TOP} m mattress to its ` +
        `${bedSolid.max.y.toFixed(2)} m drawn top — she can never be on it`,  // flat-ok: a bed solid's own drawn top, said in the message, in the suite's flat plate
    );
  }
  // **A hop gets her onto it** (8 Dec ruling: knee-high is a step, anything
  // taller is a jump — and the bed's solid is its drawing, the duvet and
  // pillows standing 0.64–0.72 m, over her 0.62 m step). Her own body, run at
  // the bed from a body's length past its foot, jumping as she goes, then stood
  // still until she lands: she must come to rest ON it, her feet between its
  // mattress and its drawn top. The walk is asked too, and only said.
  const fromZ = z + SUITE_BED_HALF_Z + PLAYER_RADIUS + 0.6;
  const walked = walker.march({ x, y: 0, z: fromZ }, { x, z }, 0.1, fromZ - z);
  const walkedTo = walked.y;
  for (let settle = 0; settle < 90; settle += 1) walker.step(0, 0);
  const hopped = walker.march({ x, y: 0, z: fromZ }, { x, z }, 0.1, fromZ - z, { jump: true });
  for (let settle = 0; settle < 90; settle += 1) walker.step(0, 0);
  const hoppedTo = walker.feet.y;
  if (bedSolid && (hoppedTo < BED_MATTRESS_TOP - 0.05 || hoppedTo > bedSolid.max.y + 0.05)) {  // flat-ok: a bed solid's own drawn top, in the suite's flat plate
    // What stops her, in numbers: the drawn bed's top along her way in.
    const rises = [0.9, 0.6, 0.3, 0].map((dz) => floorAt(x, z + dz, 1).toFixed(2));
    problems.push(
      `${what} cannot be hopped onto from the floor — run at from its foot, jumping, she comes to rest at ${hoppedTo.toFixed(2)} m ` +
        `(feet ${hopped.y.toFixed(2)} m when the run ended); the bed's solid stands ${rises.join(', ')} m at 0.9, 0.6, 0.3 and 0 m in ` +
        `from its foot's middle and its top is ${bedSolid.max.y.toFixed(2)} m, against her jump's ${JUMP_APEX_HEIGHT.toFixed(2)} m apex`,  // flat-ok: a bed solid's own drawn top, in the suite's flat plate
    );
  }
  if (bedSolid && bedSolid.max.y > JUMP_APEX_HEIGHT) {  // flat-ok: a bed solid's own drawn top, in the suite's flat plate
    problems.push(`${what}'s drawn top is ${bedSolid.max.y.toFixed(2)} m, past her ${JUMP_APEX_HEIGHT.toFixed(2)} m jump — she can no longer hop onto it`);  // flat-ok: a bed solid's own drawn top, in the suite's flat plate
  }
  process.stderr.write(
    `[hotel beds] ${what}: top ${bedSolid ? bedSolid.max.y.toFixed(2) : '?'} m; walking at it she ${walkedTo >= BED_MATTRESS_TOP - 0.05 ? 'steps onto it' : `is held at ${walkedTo.toFixed(2)} m (needs a hop, by ruling)`}; ` +  // flat-ok: a bed solid's own drawn top, in the suite's flat plate
      `a hop lands her at ${hoppedTo.toFixed(2)} m\n`,
  );

  // **Each bed is in its own bedroom**, not in a partition. The suite's
  // internal walls and its beds are two lists in `layout.ts`, and nothing but
  // this stops somebody moving one without the other — which would put a bed
  // half inside a wall, looking almost right from above and unusable from
  // inside. Measured against the built collision world, so it is about where
  // the wall actually went.
  // Asked with her feet just over the mattress, so the bed's own body is
  // jumped clear and only something taller — a partition — can answer.
  const blockedOverMattress = (atZ: number): boolean => !physics.standsClear(HER, x, BED_MATTRESS_TOP + 0.05, atZ, { people: false });
  if (blockedOverMattress(z + 1.3) && blockedOverMattress(z - 1.3)) {
    problems.push(
      `${what} is boxed in at (${spot[0]}, ${spot[1]}) — solid within 1.3 m on both sides, so it ` +
        `is standing in a partition rather than in a bedroom`,
    );
  }
}

// ------------------------------------------ 3b. every pet bed slot is usable
//
// Issue #275: a small pet bed for every pet she owns, one per
// `layout.ts`'s `petBedSlots(count)` slot. `store.ts` puts **no ceiling** on
// how many pets a child can own, so review on #279 found the original
// hand-typed, fixed-length slot list placing every pet past its own length
// at the exact same coordinates as the last slot — identical, overlapping
// bed and pet meshes, not graceful degradation. This checks the function
// itself at several counts, every one of them derived from the generator's
// own real capacity rather than typed: 1 (the fresh-save fallback — which is
// now RiPika's, see probe 16b), 2, the bedroom's whole capacity, and three
// past it (proving the cap degrades by drawing *fewer* beds than requested
// rather than by overlapping two of them) — proving by pure
// geometry, for every count, that no two returned slots coincide or
// overlap, every slot clears the human bed, its bedside table and every
// doorway, and every slot stays on the bedroom's own real floor (derived
// the same way `Hotel.dressPetBeds` derives it — `clearFloorAround`, never
// a hand-typed wall position, so a future move of the bedroom's own walls
// cannot go unnoticed here either).
{
  const doors = doorwayClearanceZones(SUITE, PLAYER_RADIUS);
  const humanBed = SUITE_BED_SPOTS[1] ?? [0, 0];
  const bedsideX = SUITE_BEDSIDE_X[1] ?? 0;
  const PET_BED_FOOTPRINT_RADIUS = petBedFootprintRadius(petBedFit(hotelKit()));
  // The middle bedroom's real capacity, asked of the generator rather than
  // written down here. It used to be the literal 27, which was true only
  // while a pet bed was 1.24 m across; the beds are now sized from the animal
  // that lies in them (`petBedFit.ts`) and a copied number would have gone red
  // for the bed getting *bigger*, which is not a regression. Two beds must
  // still fit, or the walk probe below has nothing to prove.
  const capacity = petBedSlots(petBedFit(hotelKit()), 400).length;
  if (capacity < 2) {
    problems.push(
      `the middle bedroom has room for only ${capacity} pet bed(s) — a child who owns two ` +
        'companions would watch one of them stand about during the nap',
    );
  }

  for (const count of [1, 2, capacity, capacity + 3]) {
    const slots = petBedSlots(petBedFit(hotelKit()), count);
    if (slots.length > count) {
      problems.push(`petBedSlots(${count}) returned ${slots.length} slots — more than asked for`);
      continue;
    }
    if (slots.length < count && count <= capacity) {
      problems.push(
        `petBedSlots(${count}) returned only ${slots.length} slots, short of the bedroom's own ` +
          `${capacity}-slot capacity — a slot generator regression, not real capacity`,
      );
    }
    for (const [index, slot] of slots.entries()) {
      const { x, z } = slot;
      const bounds = { x, z, radius: PET_BED_FOOTPRINT_RADIUS };
      if (!isClearOfDoorways(bounds, doors)) {
        problems.push(
          `petBedSlots(${count})[${index}] at local (${x.toFixed(2)}, ${z.toFixed(2)}) sits ` +
            `inside a doorway's clearance zone — a bed there would leave the hall too narrow to use`,
        );
      }
      // Clear of the bedroom's own real floor — the two partitions either
      // side of it, derived exactly the way `petBedSlots` itself derives
      // them, not a copy of their positions.
      const rect = clearFloorAround(SUITE, 0, z);
      if (x - PET_BED_FOOTPRINT_RADIUS < rect.minX || x + PET_BED_FOOTPRINT_RADIUS > rect.maxX) {
        problems.push(
          `petBedSlots(${count})[${index}] at local (${x.toFixed(2)}, ${z.toFixed(2)}) reaches ` +
            `past the bedroom's own wall (clear floor is ${rect.minX.toFixed(2)}…${rect.maxX.toFixed(2)})`,
        );
      }
      // Clear of the human bed ({@link SUITE_BED_HALF_X}/{@link SUITE_BED_HALF_Z}
      // half-extents) and its bedside table ({@link BEDSIDE_TABLE_RADIUS}),
      // both at z ≈ SUITE_BEDSIDE_Z — the same three numbers `dressSuite`
      // itself places them with, not a fresh copy (review on #279 found this
      // probe's first draft hardcoding its own 0.7/1/0.36).
      const bedDX = Math.max(Math.abs(x - humanBed[0]) - SUITE_BED_HALF_X, 0);
      const bedDZ = Math.max(Math.abs(z - humanBed[1]) - SUITE_BED_HALF_Z, 0);
      if (Math.hypot(bedDX, bedDZ) < PET_BED_FOOTPRINT_RADIUS) {
        problems.push(
          `petBedSlots(${count})[${index}] at local (${x.toFixed(2)}, ${z.toFixed(2)}) overlaps ` +
            `the human bed`,
        );
      }
      if (Math.hypot(x - bedsideX, z - SUITE_BEDSIDE_Z) < PET_BED_FOOTPRINT_RADIUS + BEDSIDE_TABLE_RADIUS) {
        problems.push(
          `petBedSlots(${count})[${index}] at local (${x.toFixed(2)}, ${z.toFixed(2)}) overlaps ` +
            `its bedside table`,
        );
      }
      // Clear of her walk-in wardrobe and the floor in front of it she walks
      // in over (`wardrobeKeepClear`). Probe 35 walks that floor with a body.
      const keep = wardrobeKeepClear();
      const keepDX = Math.max(keep.minX - x, 0, x - keep.maxX);
      const keepDZ = Math.max(keep.minZ - z, 0, z - keep.maxZ);
      if (Math.hypot(keepDX, keepDZ) < PET_BED_FOOTPRINT_RADIUS) {
        problems.push(
          `petBedSlots(${count})[${index}] at local (${x.toFixed(2)}, ${z.toFixed(2)}) stands on her wardrobe ` +
            `or the floor she walks into it over (x ${keep.minX.toFixed(2)}…${keep.maxX.toFixed(2)}, z ${keep.minZ.toFixed(2)}…${keep.maxZ.toFixed(2)})`,
        );
      }
      // Clear of every other slot at this same count — the actual bug #279's
      // review found: every pet past the list's own length landing on top
      // of the last one.
      for (const other of slots.slice(index + 1)) {
        if (Math.hypot(x - other.x, z - other.z) < PET_BED_FOOTPRINT_RADIUS * 2) {
          problems.push(
            `petBedSlots(${count}) has two slots within ${(PET_BED_FOOTPRINT_RADIUS * 2).toFixed(2)} m ` +
              `of each other, at (${x.toFixed(2)}, ${z.toFixed(2)}) and ` +
              `(${other.x.toFixed(2)}, ${other.z.toFixed(2)}) — their beds would overlap`,
          );
        }
      }
    }
  }
}

// ----------------------------- 3c. no pet bed stands in the suite's crystals
//
// In all three bedrooms, not only the middle one 3b measures: the west
// bedroom's first pet bed was laid 0.33 m from the west crystal cluster's
// middle, a 0.84 m bed through a 0.6 m cluster, and a jump onto it left her
// wedged in the crystals (check:solids on #792). Every slot at every count up
// to that bedroom's capacity, against every crystal prop's footprint.
{
  const bedRadius = petBedFootprintRadius(petBedFit(hotelKit()));
  let measured = 0;
  for (const bedIndex of SUITE_BED_SPOTS.keys()) {
    const capacity = petBedSlots(petBedFit(hotelKit()), 400, bedIndex).length;
    for (const count of new Set([1, 2, capacity])) {
      for (const [index, slot] of petBedSlots(petBedFit(hotelKit()), count, bedIndex).entries()) {
        measured += 1;
        for (const [name, crystal] of Object.entries(SUITE_CRYSTAL_SPOTS)) {
          const apart = Math.hypot(slot.x - crystal.x, slot.z - crystal.z);
          if (apart < bedRadius + crystal.radius) {
            problems.push(
              `petBedSlots(${count}, ${bedIndex})[${index}] at local (${slot.x.toFixed(2)}, ${slot.z.toFixed(2)}) is ` +
                `${apart.toFixed(2)} m from the ${name} at (${crystal.x}, ${crystal.z}) — a ${bedRadius.toFixed(2)} m bed ` +
                `through a ${crystal.radius} m crystal prop (${(bedRadius + crystal.radius).toFixed(2)} m apart is touching)`,
            );
          }
        }
      }
    }
  }
  if (measured === 0) problems.push('3c measured no pet-bed slot in any bedroom — it asserts nothing');
}

// ---------------------------------------------------------------- 4. windows

let panes = 0;
let declared = 0;
for (const room of ROOMS) {
  const shell = hotel.hotelRoot.children.find((child) => child.name === `hotel:${room.space}`);
  const built = shell ? shell.children.filter((child) => child.name === 'hotel.window').length : 0;
  const wanted = Object.values(room.windows).reduce((total, wall) => total + wall.at.length, 0);
  panes += built;
  declared += wanted;
  if (built !== wanted) {
    problems.push(
      `${room.space} declares ${wanted} window panes but built ${built} — ` +
        (built < wanted
          ? 'one landed in a doorway or off the end of a wall and was dropped'
          : 'one straddles a doorway and came out as two halves of a window'),
    );
  }
  if (wanted === 0) problems.push(`${room.space} has no windows at all`);
}

// ------------------------------------------------- 5. every room is findable
//
// **A room the position test cannot see does not exist.** Every hotel room is
// its own space at its own far-off origin, and `spaceAt` is the *only* thing
// that turns a coordinate back into a room: `Hotel.currentRoom` asks it, and
// so does the floor pill, the lift's `floors()` and every interact zone.
//
// The trap this closes is specific and was live in this repo until Floor 12
// and Floor 33 landed: the room→origin table existed **twice**, once in
// `spaces.ts`'s `ORIGINS` and once written out again inside `spaceAt` itself.
// A floor added to only one of them builds, lights, furnishes and dresses
// perfectly, and then the lift drops you into a room the game thinks is the
// garden — no pill, no zones, no way back. Nothing else in this check would
// have noticed, because every other assertion here is about geometry.
for (const room of ROOMS) {
  const found = spaceAt(room.originX, room.originZ);
  if (found !== room.space) {
    problems.push(
      `${room.space}'s own origin reports as '${found}' — spaceAt cannot see this room, so the ` +
        `lift lands in it and the game believes she is somewhere else`,
    );
  }
}

// …and every lift button points at a room that is really there.
HOTEL_FLOORS.forEach((floor, index) => {
  if (floor.room.liftFloor !== index && ROOMS.every((room) => room.liftFloor !== index)) {
    problems.push(
      `lift button ${index} ('${floor.name}') is not the lift floor of any room — ` +
        `HOTEL_FLOORS was reordered without fixing the rooms' liftFloor indexes`,
    );
  }
});

// ------------------------------------------- 6. the composition holds her up
//
// The imperial rework's facts, each measured on the built lobby:
//  * the gallery deck and the landing are standable at their own heights;
//  * every flight climbs, tread by tread, and *ends on the level it serves* —
//    reaching the right height in mid-air beside the landing is the exact bug
//    this file caught on the first run after the original stair landed;
//  * the arch under the landing is genuinely open: a walker crosses the whole
//    room on the axis, entrance to north wall, and is never pushed;
//  * the balustrades hold **both ways**: a deck-height body at the rail
//    is held, and nothing of the rail hangs into the room below it.
//
// Since #891 every one of these is asked of the physics world: a surface is
// the first solid under a step over the point (`floorAt`), the walks are
// her own body (`walker`), and the rails are the drawn railing tiles.
//
// Proven red both ways on 9 Aug 2026: removing the banded rails greens the
// walk-through and lets the deck body sail off the edge (held-at-rail probe
// fails); registering them height-agnostic (base −Infinity) holds the deck
// body and *fails the axis march*, which stalls at the arch mouth at
// z ≈ −2.0 local.
const mezzanine = LOBBY.mezzanine;
if (!mezzanine) {
  problems.push('the lobby has no mezzanine — Jim asked for the imperial composition');
} else {
  const { landing, straight } = mezzanine;
  const deckX = LOBBY.originX + (mezzanine.minX + mezzanine.maxX) / 2;
  const deckZ = LOBBY.originZ + (mezzanine.minZ + mezzanine.maxZ) / 2;
  const top = floorAt(deckX, deckZ, mezzanine.height);
  if (Math.abs(top - mezzanine.height) > 0.01) {
    problems.push(
      `the gallery deck is not standable: its solid top is ${top.toFixed(2)} m where the deck is ` +
        `${mezzanine.height.toFixed(2)} m`,
    );
  }
  // On the landing's open stage — between the front balustrade and the
  // straight flight's bottom riser. The landing's *centre* is under the
  // flight, whose first ramp slice answers instead (measured: 3.92).
  const landingX = LOBBY.originX + (landing.minX + landing.maxX) / 2;
  const landingZ = LOBBY.originZ + (landing.maxZ + straight.frontZ) / 2;
  const landingTop = floorAt(landingX, landingZ, landing.height);
  if (Math.abs(landingTop - landing.height) > 0.01) {
    problems.push(
      `the landing is not standable: its solid top is ${landingTop.toFixed(2)} m where it is ` +
        `${landing.height.toFixed(2)} m`,
    );
  }

  // Each curve: every tread standable, each step within one stride of the
  // last, and the top tread ON the landing.
  for (const stair of mezzanine.stairs) {
    const hand = stair.toAngle > stair.fromAngle ? 'right' : 'left';
    const radius = (stair.innerRadius + stair.outerRadius) / 2;
    let previous = 0;
    for (let i = 0; i < stair.treads; i += 1) {
      const angle =
        stair.fromAngle + ((stair.toAngle - stair.fromAngle) * (i + 0.5)) / stair.treads;
      const x = LOBBY.originX + stair.centreX - Math.sin(angle) * radius;
      const z = LOBBY.originZ + stair.centreZ + Math.cos(angle) * radius;
      const height = floorAt(x, z, previous);
      if (height <= previous - 0.01) {
        problems.push(
          `the ${hand} curve's tread ${i} does not rise: its solid top is ${height.toFixed(2)} m, ` +
            `standing on ${previous.toFixed(2)} m — the flight cannot be climbed past here`,
        );
        break;
      }
      previous = height;
    }
    // The last tread's *mid* sits inside its own ramp slices (a quarter or
    // half riser shy of the top — that is the slices working), so the "tops
    // out" claim is made where the flight actually delivers her: one stride
    // past the top tread, on the landing, along the climb direction — the
    // same point the nav connector exits at. This is also the mid-air check:
    // a curve swept about the wrong centre climbs perfectly and its exit
    // point simply is not the landing.
    const sign = Math.sign(stair.toAngle - stair.fromAngle);
    const exitX = stair.centreX - Math.sin(stair.toAngle) * radius - Math.cos(stair.toAngle) * 1.2 * sign;
    const exitZ = stair.centreZ + Math.cos(stair.toAngle) * radius - Math.sin(stair.toAngle) * 1.2 * sign;
    const delivered = floorAt(LOBBY.originX + exitX, LOBBY.originZ + exitZ, previous);
    if (Math.abs(delivered - landing.height) > 0.01) {
      problems.push(
        `the ${hand} curve delivers onto ${delivered.toFixed(2)} m at (${exitX.toFixed(1)}, ` +
          `${exitZ.toFixed(1)}), but the landing is at ${landing.height.toFixed(2)} m — the ` +
          `flight climbs and stops in mid-air beside the landing`,
      );
    }
  }

  // The straight flight: landing to gallery, same tread-by-tread claim.
  {
    let previous = landing.height;
    const run = straight.frontZ - mezzanine.maxZ;
    for (let i = 0; i < straight.treads; i += 1) {
      const z = LOBBY.originZ + straight.frontZ - (run * (i + 0.5)) / straight.treads;
      const x = LOBBY.originX + straight.centreX;
      const height = floorAt(x, z, previous);
      if (height <= previous - 0.01) {
        problems.push(
          `the straight flight's tread ${i} does not rise: its solid top is ${height.toFixed(2)} m, ` +
            `standing on ${previous.toFixed(2)} m`,
        );
        break;
      }
      previous = height;
    }
    // Same delivered-onto claim as the curves: one stride past the top edge,
    // on the gallery deck.
    const delivered = floorAt(LOBBY.originX + straight.centreX, LOBBY.originZ + mezzanine.maxZ - 1.2, previous);
    if (Math.abs(delivered - mezzanine.height) > 0.01) {
      problems.push(
        `the straight flight delivers onto ${delivered.toFixed(2)} m but the gallery is at ` +
          `${mezzanine.height.toFixed(2)} m`,
      );
    }
  }

  // **The arch is a walk-through.** A ground body marched up the doorway
  // crosses the whole room — under the landing, through the colonnade, to
  // the north wall — without being pushed off the line. This is the
  // see-through Jim asked for, as a walk; a naive (height-agnostic)
  // balustrade collider stalls it at the arch mouth, measured before the
  // banded mechanism landed.
  //
  // **Marched at `LOBBY_HALL_DOOR_X`, not the room's own x = 0 axis.** Issue
  // #270's own fix moved the foyer/hall doorway off the promenade axis (that
  // constant's own doc in `layout.ts`), specifically so it would *not* line
  // up with the statue's footprint any more — so a walker on the true axis
  // now meets solid partition, by design, and this probe would be measuring
  // the thing #270 deliberately built rather than a bug. The colonnade
  // itself stays open underneath the whole gallery width, so the walk-through
  // still holds off-axis.
  {
    const AXIS_X = LOBBY.originX + LOBBY_HALL_DOOR_X;
    // Her body is asked for 2 m more than the walk: a body steps and settles
    // on its way and comes up a few centimetres short of a distance asked to
    // the centimetre (measured: 0.87 m short over 26.2 m with nothing in the
    // way, touching only the floor). The north wall ends the walk anyway.
    const probe = walker.march(
      { x: AXIS_X, y: 0, z: LOBBY.originZ + 2 },
      { x: AXIS_X, z: LOBBY.originZ - LOBBY.halfZ + 1.2 },
      0.05,
      2 - (-LOBBY.halfZ + 1.2) + 2,
    );
    const reachedZ = probe.z - LOBBY.originZ;
    if (reachedZ > -LOBBY.halfZ + 2.0) {
      problems.push(
        `a walker on the doorway line is stopped at local z = ${reachedZ.toFixed(2)} — the arch ` +
          `under the landing is not a walk-through (something invisible stands in it)`,
      );
    }
    if (Math.abs(probe.x - AXIS_X) > 0.5) {
      problems.push(
        `a walker on the doorway line is pushed ${(probe.x - AXIS_X).toFixed(2)} m sideways — ` +
          `the arch is not clear on that line`,
      );
    }

    // …and `Hotel.update` must leave her there. The resolver march above
    // passed on 9 Aug 2026 while the LIVE walk reset to the room's origin at
    // z ≈ −7.5 on every attempt: the old solid-mass rescue net still covered
    // the mezzanine rectangle, which the colonnade made honest floor. A
    // frame's update on a player standing in the colonnade must not move her.
    // z carries `LOBBY_FOYER_GROWTH` (−) with the rest of the hall she is
    // standing in — the colonnade this once probed at local z = −9 is now
    // 7 m further north.
    {
      const walker = {
        position: new Vector3(LOBBY.originX, 0, LOBBY.originZ - 9 - LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT),
        riding: false,
        model: { setExpression: () => {} },
        teleportTo(x: number, y: number, z: number) {
          walker.position.set(x, y, z);
        },
      };
      hotel.attachPlayer(walker as never);
      hotel.adoptRestoredPlayer();
      hotel.update({ dt: 1 / 60, elapsed: 0, input: {} } as never);
      const moved = Math.hypot(
        walker.position.x - LOBBY.originX,
        walker.position.z - (LOBBY.originZ - 9 - LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT),
      );
      if (moved > 0.05) {
        problems.push(
          `a frame of Hotel.update moved a walker standing in the colonnade ${moved.toFixed(2)} m ` +
            `(to y=${walker.position.y.toFixed(2)}) — a stale rescue net is teleporting her off ` +
            `her own room's floor`,
        );
      }
    }
  }

  // **Every guarded edge, walked off, at every level.** Not a hand-picked
  // few: `mezzanineGuardedEdges` is the same schedule `Hotel` builds the
  // rails from, so an edge that exists in the room is an edge that is tested
  // here, and adding an edge to the plan without guarding it is a red test.
  //
  // The three spot checks this replaces passed while the landing's **north**
  // edge had no collider at all at landing height: the gallery's balustrade
  // is drawn on that line but banded to its own 4.94 m, so a child on the
  // landing at 3.84 m walked through the rail she could see and fell 3.84 m
  // to the lobby floor. Nothing had ever told the check that edge existed —
  // CLAUDE.md's "a check can pass without checking anything", in the geometry
  // rather than in the assertion.
  //
  // Both directions, as before: the rail must hold a body at its own deck's
  // height, and must not touch a ground body at the same XZ, or the arch
  // stops being a walk-through.
  let railStartsOnProps = 0;
  let railSamples = 0;
  const railsClimbed: string[] = [];
  for (const edge of mezzanineGuardedEdges(mezzanine, STAIR_RAIL_RADIUS)) {
    const length = Math.hypot(edge.x2 - edge.x1, edge.z2 - edge.z1);
    if (length < 0.01) continue;
    // Sample along the span rather than at one point: a rail can be present
    // for most of an edge and absent over the stretch that matters.
    // Stand well clear of the rail to begin with — a body started inside the
    // rail's own fattened zone is already overlapping it, and the resolver
    // may push it *either* way out, which reads as a walk-through that never
    // happened. And keep off the ends, where the room's perimeter walls and
    // the flight's flanks stand.
    const inset = 0.7;
    const usable = length - inset * 2;
    if (usable <= 0) continue;
    const samples = Math.max(1, Math.ceil(usable / 0.9));
    const ux = (edge.x2 - edge.x1) / length;
    const uz = (edge.z2 - edge.z1) / length;
    for (let i = 0; i <= samples; i += 1) {
      const along = inset + (usable * i) / samples;
      const startX = LOBBY.originX + edge.x1 + ux * along - edge.outwardX * 0.9;
      const startZ = LOBBY.originZ + edge.z1 + uz * along - edge.outwardZ * 0.9;
      // A start with a prop under it (a planter on the landing's edge, 0.4 m
      // high) is not "a body at deck height": `stand` puts her on the prop's
      // top, and from there the rail is only 0.5 m above her feet — a step.
      // That is a different question: walked, but a pass over the rail from a
      // prop is reported as a finding below, not failed as a hole in the rail.
      const onProp = !roomFor(physics, startX, startZ, edge.deckHeight);
      if (onProp) railStartsOnProps += 1;
      // Walk her off it the way the game moves her: her own body, many
      // small strides, not one 0.6 m teleport.
      let peak = edge.deckHeight;
      const body = walker.march(
        { x: startX, y: edge.deckHeight, z: startZ },
        { x: startX + edge.outwardX, z: startZ + edge.outwardZ },
        0.06,
        1.8,
        { dt: 1 / 60, each: (feet) => { peak = Math.max(peak, feet.y); } },
      );
      // How far past the edge line she ended up, along the outward normal.
      const past =
        (body.x - (LOBBY.originX + edge.x1)) * edge.outwardX +
        (body.z - (LOBBY.originZ + edge.z1)) * edge.outwardZ;
      if (past > -0.1 && (onProp || peak > edge.deckHeight + 0.2)) {
        // She went up onto something on the deck first (a planter's 0.4 m) and
        // stepped from it onto the rail's 0.9 m top: ruling 8 Dec, she may
        // stand on anything she can get up onto. Said aloud, not failed.
        railsClimbed.push(
          `${edge.what} at (${(startX - LOBBY.originX).toFixed(1)}, ${(startZ - LOBBY.originZ).toFixed(1)}): up to ${(peak - edge.deckHeight).toFixed(2)} m over the deck, ` +
            `then ${past.toFixed(2)} m past the edge and ${(edge.deckHeight - body.y).toFixed(2)} m under it`,
        );
      } else if (past > -0.1) {
        problems.push(
          `${edge.what} lets a body at ${edge.deckHeight.toFixed(2)} m walk ` +
            `${past.toFixed(2)} m past the edge at ` +
            `(${(body.x - LOBBY.originX).toFixed(1)}, ${(body.z - LOBBY.originZ).toFixed(1)}) ` +
            `and ends ${(edge.deckHeight - body.y).toFixed(2)} m under the deck, from ${(edge.deckHeight).toFixed(2)} m ` +
            `(started (${(startX - LOBBY.originX).toFixed(1)}, ${(startZ - LOBBY.originZ).toFixed(1)}), edge (${edge.x1.toFixed(1)}, ${edge.z1.toFixed(1)})–(${edge.x2.toFixed(1)}, ${edge.z2.toFixed(1)}), outward (${edge.outwardX.toFixed(2)}, ${edge.outwardZ.toFixed(2)})) ` +
            `— she falls through a rail she can see`,
        );
        break;
      }
      if (!onProp) railSamples += 1;
    }
    // …and the other direction: the rail must be nothing at all to anyone on
    // the floor below, or the arch stops being a walk-through.
    //
    // Asserted on the **rail itself** rather than by standing a body under
    // it. A body sampled along a 26 m edge meets planters, sofas, columns and
    // the curves' own masonry, all of which are supposed to block it — so
    // that version of the test measured the room's furniture and failed on
    // five edges that were perfectly correct. Here a ray goes straight up
    // from the floor at every sample along the edge (and a hand either side
    // of it), as high as a ground jump puts her head — her height plus the
    // jump's apex — and the first thing it meets must not be a piece of the
    // rail: a railing tile, newel or nosing drawn hanging into that reach
    // would be met by a child below. (That the arch is genuinely walkable end
    // to end is probe 6's axis walk, above.)
    const reach = KID_HEIGHT + JUMP_APEX_HEIGHT;
    for (let i = 0; i <= samples; i += 1) {
      const along = inset + (usable * i) / samples;
      const x = LOBBY.originX + edge.x1 + ux * along;
      const z = LOBBY.originZ + edge.z1 + uz * along;
      let met = '';
      for (const out of [-0.15, 0, 0.15]) {
        const ray = new physics.R.Ray({ x: x + edge.outwardX * out, y: 0.05, z: z + edge.outwardZ * out }, { x: 0, y: 1, z: 0 });
        const hit = physics.world.castRay(ray, reach - 0.05, true);
        const what = hit ? physics.infoOf(hit.collider)?.what ?? '' : '';
        if (hit && /balustrade|nosing/.test(what)) {
          met = `'${what}' ${(0.05 + hit.timeOfImpact).toFixed(2)} m over the floor`;
          break;
        }
      }
      if (met) {
        problems.push(
          `${edge.what}: ${met} at (${(x - LOBBY.originX).toFixed(1)}, ${(z - LOBBY.originZ).toFixed(1)}), within a ` +
            `ground jump's reach (${KID_HEIGHT.toFixed(2)} m tall, apex ${JUMP_APEX_HEIGHT.toFixed(2)} m) — the rail ` +
            `would be an invisible wall under the overhang`,
        );
        break;
      }
    }
  }
  process.stderr.write(
    `[hotel rails] ${railSamples} deck-level walk(s) at the guarded edges held; ${railStartsOnProps} more started on a prop that stands on the deck (judged apart: a rail is not a wall to a body stood 0.4 m up); ` +
      `${railsClimbed.length} of those went over the rail (she may stand on anything she can get up onto, 8 Dec ruling — a FINDING for Jim, not a failure)` +
      `${railsClimbed.length > 0 ? `: ${railsClimbed.slice(0, 3).join('; ')}` : ''}\n`,
  );
  if (railSamples === 0) problems.push('ASSERTS NOTHING: no guarded edge was walked at deck level');
}

// -------------------------------------------- 7. you can stand and look
//
// **Every painting has somewhere to stand in front of it.** "Look!" walks her
// to a point 1.9 m off the wall and then flies the camera in; a picture hung
// behind the buffet, a sofa or a crystal column gives her a stand point inside
// something solid, and the walk simply never arrives — a chip that does
// nothing, which is the worst thing a button can do to a six-year-old.
//
// Asked of the built physics world, at the player's own girth, and taken
// from `Hotel` itself rather than recomputed here so the check cannot agree
// with a stale copy of the arithmetic.
for (const stand of hotel.artworkStands) {
  if (blockedAt(stand.x, stand.z)) {
    problems.push(
      `a painting's viewing spot at (${stand.x.toFixed(1)}, ${stand.z.toFixed(1)}) is inside ` +
        `something solid — "Look!" would walk her into furniture and never arrive`,
    );
  }
}

// …and the five shared canvases really are shared. §7 caps the whole game at
// forty textures; thirteen paintings drawing thirteen of them would be a third
// of the budget spent on wall art nobody asked to be unique.
const distinctArt = new Set(hotel.artworkStands.map((stand) => stand.art));
if (distinctArt.size > 5) {
  problems.push(
    `the hotel hangs ${distinctArt.size} distinct artworks — the budget is five shared canvases ` +
      `(ART_DIRECTION §7 caps the game at forty textures)`,
  );
}

// ------------------------------------------- 8. the windows look somewhere
//
// The view out of a hotel window is fetched from four hundred metres away —
// the camera goes to the tower's real place in the park at this storey's
// proportional height (see `Hotel.windowVantage`). Two things have to hold, and
// neither is obvious from reading the formula:
//
//  * the vantage is **on the tower**, not underground and not above its tip;
//  * a higher floor really does look from higher up, which is the entire
//    reason the hotel has fifty storeys in its fiction.
// The ground the tower stands on: the terrain, which is the same number the
// vantage is measured up from (`Hotel.windowVantage`) — and which the
// crystals, solid as drawn, would answer in its place from above.
const ground = terrainHeight(placedEntry('hotel').x, placedEntry('hotel').z);
let previousStorey = -1;
let previousHeight = -Infinity;
for (const floor of HOTEL_FLOORS) {
  const eye = hotel.windowVantage(floor.room);
  if (eye.y < ground) {
    problems.push(`${floor.name}'s window looks out from ${eye.y.toFixed(1)} m — below the ground`);
  }
  if (eye.y > ground + 28.1) {
    problems.push(
      `${floor.name}'s window looks out from ${eye.y.toFixed(1)} m — above the top of a 28 m tower`,
    );
  }
  if (floor.storey > previousStorey && eye.y <= previousHeight) {
    problems.push(
      `${floor.name} (storey ${floor.storey}) looks out from ${eye.y.toFixed(1)} m, no higher than ` +
        `the floor below it at ${previousHeight.toFixed(1)} m — the storeys are not stacked`,
    );
  }
  previousStorey = floor.storey;
  previousHeight = eye.y;
}

// ------------------------------------------------- 5. the locked suite door

// Jim, live play, 7 Aug 2026: *"if you don't have the key, the corridor to
// your room lets you walk through the door and then fall into a void."* The
// lock was a trigger in `checkDoorways`, and its own refusal cooldown gated
// the very check that was the lock — so a second push walked through the open
// doorway and off the floor slab. Now the lock is the drawn door itself, solid
// until the key turns (#891), and this walks into it the way she did: her own
// body marched at the doorway in 5 cm strides, the world stepped after each.
function marchAtSuiteDoor(): number {
  const startX = CORRIDOR.originX + CORRIDOR.halfX - 3;
  const end = walker.march({ x: startX, y: 0, z: CORRIDOR.originZ }, { x: startX + 6, z: CORRIDOR.originZ }, 0.05, 6);
  return end.x - (CORRIDOR.originX + CORRIDOR.halfX);
}

const keylessReach = marchAtSuiteDoor();
if (keylessReach > -0.5) {
  problems.push(
    `without the key, a march at the suite door reaches ${keylessReach.toFixed(2)} m past ` +
      `the wall plane it should be held at least 0.5 m short of — the door is not locked`,
  );
}

// And the key must actually open it: grant it, let one frame turn the lock,
// and the same march must now pass clean through the doorway.
saveFlags.giveHotelKey();
hotel.update({ dt: 1 / 60, elapsed: 0, input: {} } as never);
const keyedReach = marchAtSuiteDoor();
if (keyedReach < 1) {
  problems.push(
    `with the key, the same march stops ${(-keyedReach).toFixed(2)} m short of the doorway — ` +
      `the suite door never unlocks`,
  );
}

// ------------------------------------- 10. the deck plane has exactly one owner
//
// Jim, live play, 7 Aug 2026: *"the mezzanine level flickers like crazy on
// the floor due to two faces overlapping."* Measured cause: the deck slab's
// top, the gallery's front and side face tops and the final stair tread's top
// were all built at exactly y = 3.2 with overlapping footprints — four
// authors of one plane, so the renderer dithers between them per pixel.
//
// This scans every BoxGeometry mesh in the lobby shell and reports any two
// whose world-space top faces are coplanar (within half a millimetre) in the
// deck's own band *and* overlap in plan by more than a sliver. Scoped to the
// deck band on purpose: wall-corner joins share their (much higher) top edges
// too, and unpicking every T-joint in the hotel is not what Jim reported.
//
// Proven red before trusted green: on the unfixed build it reported five
// pairs, the largest 'both top at y=3.200 m and overlap 3.87 m^2 in plan'.
{
  hotel.hotelRoot.updateMatrixWorld(true);
  const shell = hotel.hotelRoot.children.find((child) => child.name === `hotel:${LOBBY.space}`);
  // Two walking planes now — the landing and the gallery deck — so two bands,
  // each around its own slab top.
  const landingY = LOBBY.mezzanine?.landing.height ?? 0;
  const deckY = LOBBY.mezzanine?.height ?? 0;
  for (const deckBand of [
    [landingY - 0.35, landingY + 0.1],
    [deckY - 0.35, deckY + 0.1],
  ] as const) {
    const tops: { readonly what: string; readonly box: Box3 }[] = [];
    shell?.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      if (object.geometry.type !== 'BoxGeometry') return;
      object.geometry.computeBoundingBox();
      const bounds = object.geometry.boundingBox;
      if (!bounds) return;
      const box = bounds.clone().applyMatrix4(object.matrixWorld);
      if (box.max.y < deckBand[0] || box.max.y > deckBand[1]) return;
      tops.push({ what: object.name || object.parent?.name || 'a box', box });
    });
    for (let a = 0; a < tops.length; a += 1) {
      for (let b = a + 1; b < tops.length; b += 1) {
        const one = tops[a]!;
        const two = tops[b]!;
        if (Math.abs(one.box.max.y - two.box.max.y) > 5e-4) continue;
        const overlapX =
          Math.min(one.box.max.x, two.box.max.x) - Math.max(one.box.min.x, two.box.min.x);
        const overlapZ =
          Math.min(one.box.max.z, two.box.max.z) - Math.max(one.box.min.z, two.box.min.z);
        if (overlapX < 0.03 || overlapZ < 0.03) continue;
        problems.push(
          `mezzanine z-fight: two slab-like faces both top at y=${one.box.max.y.toFixed(3)} m and ` +
            `overlap ${(overlapX * overlapZ).toFixed(2)} m^2 in plan — the deck plane needs one owner`,
        );
      }
    }
  }
}

// ---------------------------------------- 12. no painting hangs over a window
//
// Jim, live play, 7 Aug 2026: *"some paintings overlap the windows and clip
// into them."* Confirmed numerically by QA on the lobby's west wall: painting
// span 3.15–4.85 across a pane spanning 2.3–4.1 at overlapping heights.
// Pictures used to be hung with no knowledge of the glazing; now
// `Hotel.hangOnWalls` asks the same declared-pane authority `glazeWall`
// builds from and slides along the wall to clear the glass.
//
// Measured on the built scene, not the declarations: every 'hotel.artwork'
// group's world box against every 'hotel.window' pane's. Proven red before
// trusted green — pre-fix this reported exactly the lobby overlap above.
{
  hotel.hotelRoot.updateMatrixWorld(true);
  const panes2: Box3[] = [];
  const frames2: Box3[] = [];
  hotel.hotelRoot.traverse((object) => {
    if (object.name === 'hotel.window' && object instanceof Mesh) {
      object.geometry.computeBoundingBox();
      const bounds = object.geometry.boundingBox;
      if (bounds) panes2.push(bounds.clone().applyMatrix4(object.matrixWorld));
    }
    if (object.name === 'hotel.artwork') {
      frames2.push(new Box3().setFromObject(object));
    }
  });
  for (const frame of frames2) {
    for (const pane of panes2) {
      const shrunk = frame.clone().expandByScalar(-0.01);
      if (!shrunk.intersectsBox(pane)) continue;
      const centre = new Vector3();
      shrunk.getCenter(centre);
      problems.push(
        `a painting centred at (${centre.x.toFixed(1)}, ${centre.y.toFixed(1)}, ` +
          `${centre.z.toFixed(1)}) intersects a window pane — it is hung across the glass`,
      );
    }
  }
  if (frames2.length === 0) problems.push('no hotel.artwork groups found — the paintings are gone');
}

// ---------------------- 26. no painting hangs where the mezzanine hides it
//
// Issue #271, Jim: the lobby's paintings could be highlighted and "Look!"ed
// at while actually standing behind the gallery deck from the fixed camera's
// own point of view — the highlight and the interact zone are pure distance,
// with no idea a deck stands between the canvas and the lens. Root cause:
// both were declared on the north wall, and `LOBBY.mezzanine` reaches the
// *whole* width of that wall, so every point on it is permanently in the
// deck's shadow — not a placement mistake `hangOnWalls`' glass-and-doorway
// search would ever have caught, because it had never been taught the deck
// was a third kind of "spoken for".
//
// `Hotel.hangOnWalls`'s `clearOfGlass` now refuses a spot `mezzanineHidesPoint`
// calls hidden, the same way it already refuses one over glass or a doorway
// gap — this probe is the belt to that generator-time brace: it re-asks the
// same question of the **built** `hotel.artworks` list (never the layout
// declarations that produced it), against every room that has a mezzanine.
// Today only the lobby does; the loop is written for whichever room next
// grows one.
//
// Proven red before trusted green: reverting `clearOfGlass`'s mezzanine
// check while leaving the lobby's old north-wall picture declarations in
// place reproduces exactly the two hidden paintings this was written for.
for (const placement of hotel.artworkPlacements) {
  const plan = placement.room.mezzanine;
  if (!plan) continue;
  const localX = placement.x - placement.room.originX;
  const localY = placement.y;
  const localZ = placement.z - placement.room.originZ;
  if (mezzanineHidesPoint(plan, localX, localY, localZ)) {
    problems.push(
      `${placement.room.space}: a painting at local (${localX.toFixed(1)}, ${localY.toFixed(1)}, ` +
        `${localZ.toFixed(1)}) is hidden behind the mezzanine from the fixed camera — it can still ` +
        `be highlighted and "Look!"ed at, but there is never anything to see`,
    );
  }
}

// ------------------------------------------ 9. the close-ups keep their distance
//
// Jim, live play, 7 Aug 2026: the breakfast push-in *"often zooms in to
// inside the characters head"*. The old end pose was offset in **world** axes
// (`+0.9, +0.9`), so a chair facing south-west put the lens ~1.06 m from the
// diner — inside near-plane-plus-head range. Every shot the hotel can produce
// is measured here, exactly as the game would play it, against the machine's
// own MIN_SHOT_DISTANCE — and against the walls of the room it plays in,
// because an end pose outside the room is a camera in the void.
//
// Proven red before trusted green: with the world-axis formula in place this
// reported `shot food-b1-e-0 ends 1.09 m from its subject` — under the 1.10 m
// floor — before the chair-frame fix took it to a uniform 2.2 m.
for (const { id, room, shot } of hotel.cinematicShots) {
  const gap = shot.to.distanceTo(shot.lookAt);
  if (gap < MIN_SHOT_DISTANCE - 1e-6) {
    problems.push(
      `shot ${id} ends ${gap.toFixed(2)} m from its subject — closer than the ` +
        `${MIN_SHOT_DISTANCE.toFixed(2)} m the near plane plus a head needs`,
    );
  }
  const outX = Math.abs(shot.to.x - room.originX) - (room.halfX - 0.2);
  const outZ = Math.abs(shot.to.z - room.originZ) - (room.halfZ - 0.2);
  if (outX > 0 || outZ > 0) {
    problems.push(
      `shot ${id} ends ${Math.max(outX, outZ).toFixed(2)} m outside ${room.space}'s walls at ` +
        `(${shot.to.x.toFixed(1)}, ${shot.to.z.toFixed(1)}) — the camera would sit in a wall or the void`,
    );
  }
  if (shot.to.y < 0.35) {
    problems.push(`shot ${id} ends at y=${shot.to.y.toFixed(2)} m — in the floor`);
  }
}

// …and the machine itself refuses an end pose inside the subject, whatever a
// call site asks for. This is the belt to probe 9's braces: a *future* call
// site with bad arithmetic hits this clamp, not a child's face. Proven red by
// knocking the clamp out of `HotelCinematic.play` — the camera then holds
// 0.05 m from the subject.
{
  const fakeIso = {
    camera: { position: new Vector3(45, 55, 45) },
    focusPoint: new Vector3(0, 0, 0),
    viewHalfHeight: 7.5,
  } as never;
  const cine = new HotelCinematic(fakeIso);
  const subject = new Vector3(5, 1.2, 5);
  cine.play({
    from: new Vector3(8, 1.2, 5),
    to: new Vector3(5.05, 1.2, 5),
    lookAt: subject,
    easeSeconds: 0.01,
    holdSeconds: 0,
  });
  cine.update(1);
  const gap = cine.camera.position.distanceTo(subject);
  if (gap < MIN_SHOT_DISTANCE - 1e-6) {
    problems.push(
      `HotelCinematic accepted an end pose ${gap.toFixed(2)} m from its subject — the ` +
        `MIN_SHOT_DISTANCE clamp is not holding`,
    );
  }
}

// ------------------------------------------------- 6. the void backstop

// The doorway audit above proves the door; this proves the net under
// everything else. A player already 6 m below the corridor's floor — however
// they got there — must be stood back in the room within a frame, not left
// falling for ever.
const fallenPlayer = {
  position: new Vector3(CORRIDOR.originX, -6, CORRIDOR.originZ),
  // A double that is only ever *put* places, never walked: aliasing the two
  // makes every move it makes a teleport, which is exactly what it is — and
  // what `Hotel.checkDoorways`' swept test reads (`Player.previousPosition`).
  get previousPosition() {
    return fallenPlayer.position;
  },
  riding: false,
  model: { setExpression: () => {} },
  teleportTo(x: number, y: number, z: number) {
    fallenPlayer.position.set(x, y, z);
  },
};
hotel.attachPlayer(fallenPlayer as never);
hotel.adoptRestoredPlayer();
hotel.update({ dt: 1 / 60, elapsed: 0, input: {} } as never);
if (fallenPlayer.position.y < 0) {
  problems.push(
    `a player 6 m below the corridor floor is still at y=${fallenPlayer.position.y.toFixed(2)} m ` +
      `after a frame — the void backstop did not catch them`,
  );
}

// ------------------------------------- 13. the signs stand where the things are
//
// Jim, live play, 7 Aug 2026: *"the hotel reception suggests getting a key
// near the staircase."* QA's root cause: the reception zone hardcoded the
// desk's OLD spot (lobby local 5, −6.2 — beside the stair's bottom tread)
// while the desk itself had moved. So: the zone's anchor must stand **on the
// desk's own solid footprint**, asked of the collision world — one owner,
// measured, immune to the desk moving again.
//
// And the "yours" door's sign must actually be able to appear:
// `Selection.selectable` drops any zone whose `actions()` is empty, and the
// door zone deliberately returned [] — a sign that could never be shown.
//
// Proven red before trusted green: pre-fix, the zone anchor deflected 0.00 m
// (open floor beside the staircase) and the door zone offered 0 actions.
{
  fallenPlayer.position.set(LOBBY.originX, 0, LOBBY.originZ);
  const receptionZone = hotel.interactZones().find((zone) => zone.id === 'hotel-reception');
  if (!receptionZone) {
    problems.push('the lobby offers no reception zone at all');
  } else {
    // Solid alone is not proof it is the desk: the stale anchor sat inside
    // the *staircase* wedge, which is also solid — the first draft of this
    // probe passed on the broken build for exactly that reason. So: anchor
    // solid, anchor not on the stair's arc, and the stand spot walkable.
    if (!blockedAt(receptionZone.x, receptionZone.z)) {
      problems.push(
        `the reception zone's anchor at (${receptionZone.x.toFixed(1)}, ` +
          `${receptionZone.z.toFixed(1)}) is open floor, not the desk — its "get your key" sign ` +
          `floats somewhere else`,
      );
    }
    // "Not on a staircase" is radial band AND angular sweep now: the desk in
    // the east bay is radially inside the right arc's band but 90°+ outside
    // its quarter-turn, which is open floor. The radial test alone would
    // false-alarm on every legal spot east of the composition.
    for (const stair of LOBBY.mezzanine?.stairs ?? []) {
      const dx = receptionZone.x - (LOBBY.originX + stair.centreX);
      const dz = receptionZone.z - (LOBBY.originZ + stair.centreZ);
      const toStair = Math.hypot(dx, dz);
      const angle = Math.atan2(-dx, dz);
      const lo = Math.min(stair.fromAngle, stair.toAngle) - 0.35;
      const hi = Math.max(stair.fromAngle, stair.toAngle) + 0.35;
      if (
        toStair > stair.innerRadius - 0.8 &&
        toStair < stair.outerRadius + 0.8 &&
        angle >= lo &&
        angle <= hi
      ) {
        problems.push(
          `the reception zone's anchor is ${toStair.toFixed(1)} m from a curve's centre, inside ` +
            `its sweep — on the staircase, which is QA's "get a key near the staircase" bug exactly`,
        );
      }
    }
    if (
      receptionZone.standX !== undefined &&
      receptionZone.standZ !== undefined &&
      blockedAt(receptionZone.standX, receptionZone.standZ)
    ) {
      problems.push(
        'the reception zone asks her to stand inside something solid — the walk-to never arrives',
      );
    }
  }

  fallenPlayer.position.set(CORRIDOR.originX + CORRIDOR.halfX - 2, 0, CORRIDOR.originZ);
  const doorZone = hotel.interactZones().find((zone) => zone.id === 'hotel-yours-door');
  if (!doorZone) {
    problems.push('the corridor offers no yours-door zone at all');
  } else if ((doorZone.actions?.() ?? []).length === 0) {
    problems.push(
      'the yours-door zone offers no actions — Selection.selectable filters it out, so its ' +
        '"get your key at reception!" sign can never appear',
    );
  }
}

// --------------------------------- 14. the stairs climb at walking pace too
//
// Probe 6 asks each tread "are you standable?" from the tread below — an
// instant query, which is exactly how it stayed green while no real player
// could climb the thing (QA, 8 Aug 2026). A real player's y *damps* onto the
// ground (`Player`'s 0.04 s time constant), so at speed her sampled height
// lags the surface, and once the lag eats the step-up ceiling the next tread
// is never offered. This probe walks the way she walks — a damped y, sprint
// pace — up all **three** flights of the imperial composition: both curves'
// mid-radius spirals from the floor to the landing, and the straight flight
// from the landing to the gallery. The quarter-riser slices are what make
// every march end well; registering one flat wedge per tread fails with the
// march finishing on the floor it started from.
//
// The damp-lag rule is then asserted on the surface itself: no sprint-pace
// stride up any flight may present a full riser at once (the slices present
// a quarter each; a flat wedge presents 0.32–0.64, which the ground damp was
// measured unable to climb). The old "push west across the fan" trap line is
// deliberately gone: it proved a walker could not end up under the flight
// inside the gallery's solid mass's hollow, and the colonnade design has no
// hollow — under the flights is honest walkable floor now, guarded by probe
// 6's walk-through and banded-rail assertions instead.
//
// **Since #891 she climbs as the physics world has her climb**: her own
// `CharacterBody`, stepping up the drawn treads (0.32 m risers, inside her
// 0.62 m step up) as most games' characters climb stairs. The damp lag and
// the quarter-riser slices are gone with the sampler that needed them, so
// the march is her body at sprint pace along the flight's own line, and the
// stride rule is restated as what the physics world needs: no sprint-pace
// stride up a flight may present a rise past her step up
// (`BUILDING_STEP_UP`) — the treads are whole risers now, by design.
{
  const mez = LOBBY.mezzanine;
  if (mez) {
    const dt = 1 / 60;
    const sprint = PLAYER_MAX_SPEED * PLAYER_SPRINT_MULTIPLIER;

    /** Her body walked along `points` (0..1) at sprint pace, steering at the path a stride ahead; where her feet end, in `y`. */
    const dampWalk = (
      points: (s: number) => [number, number],
      metres: number,
      startY: number,
    ): number => {
      const stride = sprint * dt;
      const steps = Math.ceil(metres / stride);
      const [x0, z0] = points(0);
      walker.stand(x0, startY, z0, 1);
      for (let s = 1; s <= steps + 20; s += 1) {
        const [tx, tz] = points(Math.min(1, (s + 1) / steps));
        const feet = walker.feet;
        const dx = tx - feet.x;
        const dz = tz - feet.z;
        const length = Math.hypot(dx, dz);
        if (length < 0.05 && s > steps) break;
        const k = Math.min(stride, length) / (length || 1);
        walker.step(dx * k, dz * k, dt);
      }
      return walker.feet.y;
    };

    /**
     * The surface at `(x, z)` seen from a body's height over `floorHere` —
     * high enough that a rise past her step up is still seen as a rise, not
     * hidden under the ray's start the way a one-step look would hide it.
     */
    const riseFrom = (x: number, z: number, floorHere: number): number =>
      physics.groundBelow(x, floorHere + KID_HEIGHT, z, KID_HEIGHT + 1)?.y ?? -Infinity;

    for (const stair of mez.stairs) {
      const hand = stair.toAngle > stair.fromAngle ? 'right' : 'left';
      const midR = (stair.innerRadius + stair.outerRadius) / 2;
      const arcLength = Math.abs(stair.toAngle - stair.fromAngle) * midR;
      const spiralEnd = dampWalk(
        (t) => {
          const a = stair.fromAngle + (stair.toAngle - stair.fromAngle) * t;
          return [
            LOBBY.originX + stair.centreX - Math.sin(a) * midR,
            LOBBY.originZ + stair.centreZ + Math.cos(a) * midR,
          ];
        },
        arcLength,
        0,
      );
      if (Math.abs(spiralEnd - mez.landing.height) > 0.45) {
        problems.push(
          `sprinting up the ${hand} curve's spiral ends at y=${spiralEnd.toFixed(2)} m, not the ` +
            `landing's ${mez.landing.height.toFixed(2)} m — the flight defeats the ground damp ` +
            `and cannot be climbed`,
        );
      }

      // The damp-lag rule on the surface itself, along three radii; the scan
      // stops where it enters the landing (probe 6 owns the landing's edge).
      let worstStepRise = 0;
      const stride = sprint * dt;
      const sweepSign = Math.sign(stair.toAngle - stair.fromAngle);
      for (const r of [stair.innerRadius + 0.2, midR, stair.outerRadius - 0.2]) {
        let floorHere = 0;
        for (let along = stride; along < arcLength; along += stride) {
          const a = stair.fromAngle + (sweepSign * along) / r;
          if (Math.abs(a - stair.fromAngle) > Math.abs(stair.toAngle - stair.fromAngle)) break;
          const x = LOBBY.originX + stair.centreX - Math.sin(a) * r;
          const z = LOBBY.originZ + stair.centreZ + Math.cos(a) * r;
          const lx = x - LOBBY.originX;
          const lz = z - LOBBY.originZ;
          if (
            lx > mez.landing.minX &&
            lx < mez.landing.maxX &&
            lz > mez.landing.minZ &&
            lz < mez.landing.maxZ
          ) {
            break;
          }
          const next = riseFrom(x, z, floorHere);
          worstStepRise = Math.max(worstStepRise, next - floorHere);
          floorHere = next;
        }
      }
      if (worstStepRise > BUILDING_STEP_UP - 0.02) {
        problems.push(
          `one sprint-pace step up the ${hand} curve raises the floor ` +
            `${worstStepRise.toFixed(2)} m — past her ${BUILDING_STEP_UP} m step up, so she meets it as a wall`,
        );
      }
      process.stderr.write(`[hotel stairs] the ${hand} curve: sprint ends at ${spiralEnd.toFixed(2)} m (landing ${mez.landing.height.toFixed(2)}); worst stride rise ${worstStepRise.toFixed(2)} m\n`);
    }

    // The straight flight, from the landing: the same damped sprint, and the
    // same stride rule along three lanes of its width.
    {
      const { straight } = mez;
      const run = straight.frontZ - mez.maxZ;
      const start = straight.frontZ + 1.0;
      const total = start - (mez.maxZ - 1.0);
      const flightEnd = dampWalk(
        (t) => [LOBBY.originX + straight.centreX, LOBBY.originZ + start - total * t],
        total,
        mez.landing.height,
      );
      if (Math.abs(flightEnd - mez.height) > 0.45) {
        problems.push(
          `sprinting up the straight flight ends at y=${flightEnd.toFixed(2)} m, not the ` +
            `gallery's ${mez.height.toFixed(2)} m — the grand flight defeats the ground damp`,
        );
      }

      let worstStepRise = 0;
      const stride = sprint * dt;
      for (const lane of [
        straight.centreX - straight.walkWidth / 2 + 0.2,
        straight.centreX,
        straight.centreX + straight.walkWidth / 2 - 0.2,
      ]) {
        let floorHere = mez.landing.height;
        for (let along = stride; along < run; along += stride) {
          const z = straight.frontZ - along;
          if (z < mez.maxZ) break;
          const next = riseFrom(LOBBY.originX + lane, LOBBY.originZ + z, floorHere);
          worstStepRise = Math.max(worstStepRise, next - floorHere);
          floorHere = next;
        }
      }
      if (worstStepRise > BUILDING_STEP_UP - 0.02) {
        problems.push(
          `one sprint-pace step up the straight flight raises the floor ` +
            `${worstStepRise.toFixed(2)} m — past her ${BUILDING_STEP_UP} m step up, so she meets it as a wall`,
        );
      }
      process.stderr.write(`[hotel stairs] the straight flight: sprint ends at ${flightEnd.toFixed(2)} m (gallery ${mez.height.toFixed(2)}); worst stride rise ${worstStepRise.toFixed(2)} m\n`);
    }
  }
}

// ------------------------------ 16. a napping child is visibly in bed
//
// Jim, live play, 8 Aug 2026: *"the hotel room beds, once the character gets
// into them, they sort-of vanish — they should lie in a bed visibly with a
// blanket on them."* Measured cause: `Hotel.nap` reclined her twice — the
// shared `'reclined'` ride posture (model root −1.35) **and** a −π/2 pitch on
// the player group — ≈ −167° in all, folding her backwards through the
// mattress: her head ended 0.64 m *below the floor*.
//
// This runs the real thing: a real `Player`, stood at the first suite bed,
// running the bed zone's own Sleep action, ticked frame by frame so the ride
// pose is applied exactly as the game applies it. Then, measured on the posed
// kid and the built bed:
//  * her head is **above the mattress top** and at the pillow end;
//  * a straight-down ray at her head hits *her*, not a blanket — head out;
//  * a straight-down ray over her body hits the bed's nap blanket — tucked in;
//  * **a whole grid of them does**, over the blanket's own footprint — see
//    below;
//  * **her eyes are shut, and stay shut** — likewise;
//  * every pet bed is empty before she naps and has its own pet asleep in it
//    afterwards — probe 16c.
//
// Proven red before trusted green, on the pre-fix build:
//   x a napping child's head is at y=-0.66 m — the mattress top is 0.55 m,
//     so she has vanished into the bed
//   x nothing over the napping child's body says 'blanket' — no blanket mesh
//
// ## The grid, and the eyes — Jim, live play, 21 Aug 2026
//
// *"The player's character doesn't close their eyes when in bed, and clips
// into the sheets."* Both had been green here the whole time, and both for
// the same reason: **one ray over one point is not "under the covers", and a
// call to `setExpression` is not "her eyes are shut".**
//
// The single `firstHit(bedX, bedZ + 0.35)` above hit blanket because the
// blanket's slab happened to be over that one spot. Measured on the same
// build, her chest stood at 1.00 m, her collar at 1.02 m and her shirt hem at
// 1.07 m against a blanket whose top face was 0.97 m — she was through the
// covers at 16 of 91 points on this grid, and the probe could not see any of
// them. So the grid: rays down over the blanket's whole footprint, and none of
// them may reach the child.
//
// The eyes are the same disease. `Hotel.nap` really did call
// `setExpression('blink')`; `Player.animate`'s own blink clock rewrote the
// face from its resting mood within one frame, every frame, so the eyes were
// open for all but the first. Nothing here could have caught it, because
// nothing here ever looked at the face. So: **find the blink texture the way
// the game makes one** — tick her awake until the ordinary blink cycle swaps
// it in, and keep that texture — then assert the face wears exactly that one,
// on every frame of the nap, and goes back to its resting face on waking.
// A held expression and a natural blink are the same texture, so **only a
// count of frames can tell them apart**, never one instant: see the wake probe
// at the end of this block, and #343 for the run of `main` that proved it.
{
  const napCamera = new IsoCamera();
  const napper = quietly(
    () => new Player(physics, napCamera, new Vector3(SUITE.originX, 0, SUITE.originZ)),
  );
  scene.add(napper.group);
  hotel.attachPlayer(napper as never);
  hotel.adoptRestoredPlayer();
  const spot = SUITE_BED_SPOTS[0];
  const bedX = SUITE.originX + (spot?.[0] ?? 0);
  const bedZ = SUITE.originZ + (spot?.[1] ?? 0);
  napper.position.set(bedX, BED_MATTRESS_TOP, bedZ + 1.4);
  napper.group.position.copy(napper.position);

  const bedZone = hotel.interactZones().find((zone) => zone.id === 'hotel-bed-bed-0');
  if (!bedZone) {
    problems.push('the suite offers no zone for bed 0 — Sleep! cannot be reached');
  } else {
    const sleep = bedZone.actions?.()[0];
    if (!sleep) {
      problems.push('bed 0 offers no Sleep action');
    } else {
      // ---- her face, before she sleeps. `napFaceTexture` is whatever the
      // baked face is currently showing (`art/style/faces.ts` swaps
      // `material.map`); the *blink* one is found by watching for the swap
      // the ordinary blink clock makes, rather than being named here.
      const faceTexture = (): unknown => {
        let map: unknown = null;
        napper.model.head.traverse((object: Object3D) => {
          const mesh = object as Mesh & { material?: { map?: unknown } };
          if (mesh.isMesh && mesh.material && 'map' in mesh.material && map === null) {
            map = mesh.material.map;
          }
        });
        return map;
      };
      const tickPlayer = (seconds: number, from: number): void => {
        for (let t = 0; t < seconds; t += 1 / 60) {
          napper.update({
            dt: 1 / 60,
            elapsed: from + t,
            input: { justPressed: () => false, isDown: () => false },
          } as never);
        }
      };
      const restingFace = faceTexture();
      let blinkFace: unknown = null;
      // Two whole blink gaps' worth (`faceLife.ts`: 2.6 s + up to 3.4 s), so a
      // blink is certain rather than likely.
      for (let t = 0; t < 15 && blinkFace === null; t += 1 / 60) {
        tickPlayer(1 / 60, t);
        const now = faceTexture();
        if (now !== restingFace) blinkFace = now;
      }
      if (blinkFace === null) {
        problems.push(
          'a waking child never blinked in 15 s of frames — the face texture never changed, ' +
            'so the eyes-shut check below cannot mean anything',
        );
      }
      if (faceTexture() !== restingFace) tickPlayer(0.5, 15);

      // ---- every pet bed is **empty** until she naps (Jim, 21 Aug 2026).
      // This park owns no pets, so no bed here can ever be occupied — which
      // is itself worth asserting, because an unearned pet bed with a pet in
      // it is the fallback bunny bug all over again. The real occupancy
      // probes, against real owned pets and a real parade, are 16c.
      for (const { asleep, x } of hotel.petBeds) {
        if (asleep) {
          problems.push(
            `a pet bed at local x=${x.toFixed(2)} says it has a pet asleep in it, in a park where ` +
              'the player owns no pets at all — an unearned bed can only ever be empty furniture',
          );
        }
      }

      sleep.run();
      // Long enough for every pet's trot to finish, well inside a nap — which
      // no longer has any fixed length of its own to be "inside" (see below).
      const NAP_FRAMES = 90;
      const noInput = { justPressed: () => false, isDown: () => false };
      let sleepingFaceWrong = 0;
      for (let frame = 0; frame < NAP_FRAMES; frame += 1) {
        const elapsed = 16 + frame / 60;
        hotel.update({ dt: 1 / 60, elapsed, input: noInput } as never);
        napper.update({ dt: 1 / 60, elapsed, input: noInput } as never);
        if (blinkFace !== null && faceTexture() !== blinkFace) sleepingFaceWrong += 1;
      }
      if (sleepingFaceWrong > 0) {
        problems.push(
          `a napping child's eyes were open on ${sleepingFaceWrong} of ${NAP_FRAMES} frames — ` +
            `the face was not the shut-eye texture the blink cycle uses`,
        );
      }
      hotel.hotelRoot.updateMatrixWorld(true);
      napper.group.updateMatrixWorld(true);

      const head = new Vector3();
      napper.model.head.getWorldPosition(head);
      if (head.y < BED_MATTRESS_TOP + 0.1) {
        problems.push(
          `a napping child's head is at y=${head.y.toFixed(2)} m — the mattress top is ` +
            `${BED_MATTRESS_TOP.toFixed(2)} m, so she has vanished into the bed`,
        );
      }
      // The pillow is the −Z end of the bed (halfZ 1.0); "on the pillow" is
      // the outer half-metre of that end, under her head's own plan position.
      if (head.z > bedZ - 0.35 || head.z < bedZ - 1.1 || Math.abs(head.x - bedX) > 0.4) {
        problems.push(
          `a napping child's head is at (${(head.x - bedX).toFixed(2)}, ` +
            `${(head.z - bedZ).toFixed(2)}) bed-local — not on the pillow end (z −1.1…−0.35)`,
        );
      }

      // ---- **the "Z" rises from her head, not her middle** — Jim, 24 Aug
      // 2026: *"make the z coming from the player come from their heads not
      // their middle."* Found by name (`hotel.napGlyph.player`, set apart
      // from a pet bed's own `hotel.napGlyph.pet`) rather than by guessing
      // which mesh is "closest" — a pet bed can stand close enough to the
      // player's own bed that proximity alone would prove nothing. Checked
      // in plan (x/z) only: `y` climbs all through the glyph's rise, so it is
      // never "at" any one height to compare against.
      const glyph = hotel.hotelRoot.getObjectByName('hotel.napGlyph.player');
      if (!glyph) {
        problems.push('no `hotel.napGlyph.player` mesh was built — the Z-glyph position cannot be checked');
      } else {
        const glyphPos = new Vector3();
        glyph.getWorldPosition(glyphPos);
        const distanceFromHead = Math.hypot(glyphPos.x - head.x, glyphPos.z - head.z);
        if (distanceFromHead > 0.3) {
          problems.push(
            `the player's own nap-glyph sits ${distanceFromHead.toFixed(2)} m from her head in ` +
              `plan (glyph at (${glyphPos.x.toFixed(2)}, ${glyphPos.z.toFixed(2)}), head at ` +
              `(${head.x.toFixed(2)}, ${head.z.toFixed(2)})) — it should rise from her head, not her ` +
              'middle',
          );
        }
      }

      // What a straight-down look actually meets: her at the pillow, the
      // blanket over her body.
      const downcast = new Raycaster();
      // The player's name label is a Sprite, and Sprite.raycast wants to know
      // the camera; without one it throws headless.
      downcast.camera = napCamera.camera;
      const isKid = (object: unknown): boolean => {
        let walk = object as { parent?: unknown } | null;
        while (walk) {
          if (walk === napper.group) return true;
          walk = (walk as { parent?: null }).parent ?? null;
        }
        return false;
      };
      const isBlanket = (object: unknown): boolean => {
        let walk = object as { name?: string; parent?: unknown } | null;
        while (walk) {
          if (walk.name === 'hotel.napBlanket') return true;
          walk = (walk as { parent?: null }).parent ?? null;
        }
        return false;
      };
      const firstHit = (x: number, z: number): unknown => {
        downcast.set(new Vector3(x, BED_MATTRESS_TOP + 4, z), new Vector3(0, -1, 0));
        const hits = downcast.intersectObjects([...hotel.hotelRoot.children, napper.group], true);
        return hits[0]?.object ?? null;
      };
      const overHead = firstHit(head.x, head.z);
      if (!overHead || !isKid(overHead)) {
        problems.push(
          'looking straight down at a napping child\'s head does not meet the child — ' +
            'her face is covered or buried',
        );
      }
      const overBody = firstHit(bedX, bedZ + 0.35);
      if (!overBody || !isBlanket(overBody)) {
        problems.push(
          "nothing over the napping child's body says 'blanket' — she is lying on the " +
            'covers, not under them',
        );
      }

      // ---- **the whole of her, under the whole of the covers.** The grid
      // this probe's header is about: the blanket's own built footprint, in
      // both directions, inset a little from its edges so a ray grazing the
      // very lip of the mound is not counted as her sticking out of it.
      const blanket = hotel.hotelRoot.getObjectByName('hotel.napBlanket');
      const blanketBox = blanket ? new Box3().setFromObject(blanket) : null;
      if (!blanketBox || blanketBox.isEmpty()) {
        problems.push('no nap blanket was built for bed 0 — the drape grid has nothing to probe');
      } else {
        const inset = 0.06;
        const minX = blanketBox.min.x + inset;
        const maxX = blanketBox.max.x - inset;
        const minZ = blanketBox.min.z + inset;
        const maxZ = blanketBox.max.z - inset;
        const exposed: string[] = [];
        const STEPS_X = 8;
        const STEPS_Z = 16;
        for (let ix = 0; ix <= STEPS_X; ix += 1) {
          for (let iz = 0; iz <= STEPS_Z; iz += 1) {
            const x = minX + ((maxX - minX) * ix) / STEPS_X;
            const z = minZ + ((maxZ - minZ) * iz) / STEPS_Z;
            if (isKid(firstHit(x, z))) {
              exposed.push(`(${(x - bedX).toFixed(2)}, ${(z - bedZ).toFixed(2)})`);
            }
          }
        }
        if (exposed.length > 0) {
          problems.push(
            `a napping child pokes out through the bedclothes at ${exposed.length} of ` +
              `${(STEPS_X + 1) * (STEPS_Z + 1)} points over the blanket — first few, bed-local: ` +
              `${exposed.slice(0, 6).join(' ')}`,
          );
        }
      }

      // ---- **no timer wakes her.** Jim, 24 Aug 2026: *"make them stay in
      // the bed until the player gets them out (no timer to wake them up)."*
      // The old fixed nap was 2.6 s (156 frames at 60 fps, `NAP_FRAMES` above
      // already covered 90 of them); tick well past that — with no input at
      // all — and she must still be asleep. A big single `dt` used to finish
      // the old countdown in one tick; that trick cannot prove *this*, since
      // proving "no timer" needs the frames actually walked, not skipped.
      const OLD_NAP_FRAMES = 156;
      for (let frame = NAP_FRAMES; frame < OLD_NAP_FRAMES + 120; frame += 1) {
        const elapsed = 16 + frame / 60;
        hotel.update({ dt: 1 / 60, elapsed, input: noInput } as never);
        napper.update({ dt: 1 / 60, elapsed, input: noInput } as never);
      }
      if (!hotel.isNapping) {
        problems.push(
          `a nap ended on its own after ${OLD_NAP_FRAMES + 120} frames of no input at all — naps ` +
            'must run until she wakes herself, never on a timer',
        );
      }

      // ---- **jump wakes her.** `Hotel.update` reads the action directly —
      // `Player` never sees the press at all, since it returns early for the
      // whole time she is riding, this nap included — so a mock
      // `justPressed` answering `true` only for `'jump'` is the real signal,
      // not a stand-in for it.
      if (hotel.isNapping) {
        const jumpPressed = {
          justPressed: (action: string) => action === 'jump',
          isDown: () => false,
        };
        hotel.update({ dt: 1 / 60, elapsed: 999, input: jumpPressed } as never);
        if (hotel.isNapping) {
          problems.push(
            'pressing jump while napping did not wake her — `Hotel.update` should read it directly',
          );
        }
      }
      // ---- **and `wakeNap` itself** — the one door both a tap and a click
      // (`Game.ts`'s `onTap`, checked before anything else it does) actually
      // reach. `Game.ts` has no headless equivalent this park-only script can
      // drive, so calling the same primitive directly is the closest this
      // probe gets to that path; real-browser QA walks the tap and click all
      // the way from a DOM event. The jump press just now already woke her,
      // so this re-arms a fresh nap first — `sleep.run()` is the same "Have a
      // sleep" chip every earlier line in this probe pressed, and `nap()`
      // sets `napping` synchronously, so no frame needs to pass before
      // `wakeNap` has something real to end.
      if (hotel.isNapping) {
        problems.push('nobody re-armed the nap yet, and it is somehow already running');
      }
      sleep.run();
      if (!hotel.isNapping) {
        problems.push('re-arming a nap for the `wakeNap` check below did not start one');
      }
      // Her eyes are held shut by a flag, not by a one-shot call — see
      // `Player.sleeping`. Assert it is *up* while she naps, so the "and it is
      // down again after waking" test below is describing something that was
      // ever true: a `sleeping` that never went up would clear the wake test
      // without checking anything.
      if (!napper.sleeping) {
        problems.push(
          '`Player.sleeping` is false during a nap — the flag that holds a napping child’s ' +
            'eyes shut was never raised, so nothing below can prove it cleared',
        );
      }
      hotel.wakeNap();
      if (hotel.isNapping) {
        problems.push('`Hotel.wakeNap` did not end an in-progress nap');
      }
      // A second call, with nobody napping, must be the harmless no-op both
      // callers rely on — neither `Game.ts`'s `onTap` nor the jump read in
      // `update` checks {@link Hotel.isNapping} before calling it.
      hotel.wakeNap();
      // ---- **and her eyes open again** — asked in a way a blink cannot
      // answer wrongly.
      //
      // This used to be one instant: tick 0.2 s past the wake and fail if the
      // face was wearing `blinkFace`. It could not work, and on 26 August 2026
      // it held `main` red (#343). **A blink and a nap are the same picture** —
      // not by accident but by construction, since a nap holds the eyes shut by
      // resting the face on `'blink'` (`Player.sleeping`). One frame therefore
      // cannot say which of the two put that texture there, and it reported "a
      // woken child still has her eyes shut" whenever an ordinary blink landed
      // on the frame it happened to look at: 3.04% of runs, measured over
      // 200 000 replays of this exact frame timeline, and reproduced at 1
      // failure in 48 real runs of `check:hotel` before the fix.
      //
      // Two questions instead, and a blink can answer neither wrongly:
      //
      //  * **the flag that actually pins the face is down.** `sleeping` is the
      //    mechanism; the texture is only its symptom. The probe just above
      //    proved the flag was *up* through the nap, so this is describing
      //    something that was ever true.
      //  * **her face goes back to its resting one, and stays there.** Counted
      //    over a window far longer than a blink, not sampled at a point: a
      //    blink lasts `BLINK_DURATION` and blinks are `BLINK_GAP_MIN` apart
      //    (`faceLife.ts` owns both numbers — imported here, never copied), so
      //    at most one can interrupt a 2 s window, while a face still pinned to
      //    *anything* — the sleeping blink, or a one-shot expression nothing
      //    ever cleared — misses every frame of it. The two answers are ~113 of
      //    120 and 0 of 120, which is not a threshold anything can drift
      //    across.
      if (napper.sleeping) {
        problems.push(
          '`Player.sleeping` is still true after `Hotel.wakeNap` — the flag that pins a napping ' +
            "child's face to the sleeping one never cleared, so her eyes stay shut wherever she " +
            'walks next',
        );
      }
      const WAKE_WINDOW_FRAMES = 120;
      // One blink, rounded up to whole frames, plus the frame it can be caught
      // part-way through at each end.
      const BLINK_FRAMES = Math.ceil(BLINK_DURATION * 60) + 2;
      let restingAfterWaking = 0;
      let shutAfterWaking = 0;
      let otherAfterWaking = 0;
      for (let frame = 0; frame < WAKE_WINDOW_FRAMES; frame += 1) {
        tickPlayer(1 / 60, 20 + frame / 60);
        const now = faceTexture();
        if (now === restingFace) restingAfterWaking += 1;
        else if (blinkFace !== null && now === blinkFace) shutAfterWaking += 1;
        else otherAfterWaking += 1;
      }
      if (restingAfterWaking < WAKE_WINDOW_FRAMES - BLINK_FRAMES) {
        problems.push(
          `a woken child wore her resting face on only ${restingAfterWaking} of ` +
            `${WAKE_WINDOW_FRAMES} frames (${(WAKE_WINDOW_FRAMES / 60).toFixed(1)} s) after ` +
            `waking — ${shutAfterWaking} shut-eyed, ${otherAfterWaking} on some third face — ` +
            `and one ordinary blink can account for at most ${BLINK_FRAMES} of them, so her face ` +
            'never came back from the nap',
        );
      }
      scene.remove(napper.group);
    }
  }
}

// ------------ 16b. every companion she owns walks into a bed of its own
//
// Jim, live play, 23 Aug 2026, on PR #279's pet beds — the whole report, and
// every clause of it is a probe below:
//
//   *"they don't fit in the bed; furthermore, when the player gets into bed,
//   the pet phases in and out of existence on alternating frames, no smooth
//   animation and then morphs into a totally different pet, who then clips out
//   of the bed and floats half hanging off the edge."*
//
// Four symptoms, one cause: **there were two bodies for every pet.** `Hotel`
// built a `createPet()` stand-in per bed and cut it in at bedtime while
// `Parade` hid the animal the child had been watching. Everything this probe
// asks is a question that could not be asked while that was true — a probe
// reading the hotel's own stand-in cannot tell a bunny standing in for a
// kitten from the kitten, and cannot see the real one flicker at all.
//
// And then, 24 Aug 2026, the bug all of that was still hiding: **on a real
// save the feature did nothing at all.** `Hotel.ownedPets` filtered the
// inventory on `kind === 'pet'`, but the companion every fresh character is
// granted — RiPika, by `defaultCharacterChoice()` — is catalogued
// `kind: 'toy'`. So every bed in every bedroom was built with `uid: null`,
// the nap sent nothing anywhere, and the pet a child watched follow her
// around all day simply stood there while she slept. This probe never saw
// it because it *bought two pets*: a hand-seeded inventory nobody actually
// plays with. **So it now runs twice, and the first cast is the real one** —
// an empty profile put through the very `completeCharacterCreation(
// defaultCharacterChoice())` call `main.ts` makes, nothing bought. Jim's
// ruling on what a bed is for, same day: *"if they follow the character they
// get a bed."*
//
// What each cast owns:
//
//  * **empty until she naps** (Jim, 21 Aug 2026) — no bed has a companion in
//    it before she lies down, and none has one after she gets up;
//  * **a bed in the room she chose** (Jim, 18 Aug 2026: *"the pet didn't get
//    into any bed when I went to sleep"*) — for **every** companion she owns,
//    in **all three** bedrooms, on that bedroom's own real clear floor
//    (`clearFloorAround`, never a hand-typed span);
//  * **it walks there** (23 Aug, round 6) — visible and moving, frame by
//    frame, no single frame covering more ground than a pet could;
//  * **no flicker** — its visibility may not change *at all* across the whole
//    nap, and its bedtime phase may only ever go forwards;
//  * **the right animal** — the body in the bed carries the catalogue id of
//    the companion she actually owns;
//  * **it fits** — its own measured world box sits on the real cushion, in
//    plan on the real bed, entirely inside the real bolster, under the real
//    canopy;
//  * **and it does not lie in its neighbour** — two companions asleep in one
//    bedroom, measured box against measured box (Jim, 24 Aug 2026: *"the beds
//    are also still too small"*).
//
// One fresh headless park per cast (`buildHeadlessPark` again —
// `park-harness.mts`'s own point is to build the real thing, never a model of
// it), with that cast's inventory in the store **before** it is built,
// because `Hotel.ownedCompanions` snapshots the roster once, at construction,
// and never revisits it. Setting the inventory after boot leaves the beds
// built against whatever was there before and proves nothing (an earlier
// round's browser QA lost an afternoon to exactly that).

/**
 * What the pet-bed casts below actually measured, quoted on the terminal at
 * the end — real numbers off the built park, so "it passed" is readable as
 * *what* passed rather than as silence.
 */
const petBedReport = {
  naps: 0,
  /** Closest two sleeping companions ever came to each other, in metres. */
  tightestSleeperGap: Number.POSITIVE_INFINITY,
  /** Least bed a sleeping companion ever had beyond its own nose or tail. */
  tightestRimMargin: Number.POSITIVE_INFINITY,
};

/** One companion a cast expects to find a bed, and a nap, for. */
interface BedCandidate {
  readonly uid: string;
  readonly id: string;
  readonly who: string;
}

/**
 * Back to a completely empty profile — no save, nothing bought, nothing
 * chosen: the state a browser that has never opened this game is in.
 *
 * `hydrate` over an empty `SaveFile` is the game's own path to that (it
 * overlays onto `createInitialState`), so this is not a second idea of what
 * "fresh" means. It matters that each cast starts here: they share one
 * process, and a probe that quietly inherited the previous cast's two pets
 * would be testing a save nobody has.
 */
function emptyProfile(): void {
  gameStore.hydrate({ v: SAVE_VERSION, at: 0, purchases: 0, game: {}, flags: {} });
}

/**
 * The whole of the above, for one cast of companions that is **already in the
 * store**. Builds its own park, so the beds are dressed against that
 * inventory.
 */
function probeCompanionBeds(cast: string, owned: readonly BedCandidate[]): void {
  const { world: walkWorld, scene: walkScene } = quietly(() => buildHeadlessPark());
  const walkHotel = walkWorld.hotel;
  const walkCamera = new IsoCamera();
  const walker = quietly(
    () =>
      new Player(walkWorld.physics, walkCamera, new Vector3(SUITE.originX, 0, SUITE.originZ)),
  );
  walkScene.add(walker.group);
  walkHotel.attachPlayer(walker as never);
  walkHotel.adoptRestoredPlayer();

  const parade = new Parade(walker as never, walkWorld, walkCamera);
  walkScene.add(parade.group);
  // **The route map `Game` hands her parade** (#891), as the #602 probe below wires it: pets are solid posed
  // bodies now and walk their routes round the suite's partitions, as every NPC does; with no router the parade
  // walks the straight line, and the old engine's slide along a wall that carried a pet to its bed is gone. 5 of 6
  // beds (the bunny's three, RiPika's two, the kitten's one: 6 failures, 9 Dec 2026, seed 5) read "began 6.08 m
  // from the bed, ended 5.88 m from it, walking; within 0.65 m: hotel partition" — a pet pressed against the
  // wall it was walking straight at. The building's attach as well: it installs the ground sampler the lattice is baked from.
  walkWorld.building.attachPlayer(walker as never);
  parade.setNavGrid(playerNavGrid({ physics: walkWorld.physics, spaceBounds: () => playBoundsAt(walker.position.x, walker.position.z), routeConnectors: walkWorld.routeConnectors }));
  /** What solids stand within 0.65 m of a stuck pet's feet, by name: what it is pressed against. */
  const touchingNear = (x: number, y: number, z: number): string => {
    const names = new Set<string>();
    const R = walkWorld.physics.R;
    walkWorld.physics.world.intersectionsWithShape(
      { x, y: y + 0.4, z },
      { x: 0, y: 0, z: 0, w: 1 },
      new R.Ball(0.65),
      (collider) => {
        names.add(walkWorld.physics.infoOf(collider)?.what ?? '?');
        return true;
      },
    );
    return names.size > 0 ? `; within 0.65 m: ${[...names].join(', ')}` : '; nothing within 0.65 m';
  };
  // The one wire-up `Game.ts` makes, between the two systems this probe
  // otherwise has no reason to build together.
  walkHotel.petParade = parade;


  // ---- **empty furniture** before anybody naps.
  for (const bed of walkHotel.petBeds) {
    if (bed.asleep) {
      problems.push(
        `${cast}: a pet bed at local x=${bed.x.toFixed(2)} already has a companion asleep in it ` +
          'before the player has napped at all — a child walking in sees a pet in bed while ' +
          'her real one still follows her about (Jim, 21 Aug 2026)',
      );
    }
  }

  // The bed furniture as **built**, so the fit below is measured against
  // real geometry rather than against the constants that placed it: the
  // bolster is the rim a sleeping pet may rest an ear over, and the group
  // box's own top is the canopy it must not go through.
  const petBedRims: { readonly box: Box3; readonly canopyTop: number }[] = [];
  // Every box below is a **world** box, and a room shell carries its
  // room's origin — without this they all come out in room-local metres
  // and silently miss the beds they are describing.
  walkHotel.hotelRoot.updateMatrixWorld(true);
  walkHotel.hotelRoot.traverse((object: Object3D) => {
    if (object.name !== 'hotel.petBed') return;
    const group = new Box3().setFromObject(object);
    let rim: Box3 | null = null;
    object.traverse((part: Object3D) => {
      if (part.name !== 'petbed-bolster') return;
      rim = new Box3().setFromObject(part);
    });
    if (rim) petBedRims.push({ box: rim, canopyTop: group.max.y });
  });
  if (petBedRims.length === 0) {
    problems.push(
      `${cast}: no built pet bed with a \`petbed-bolster\` in it was found in the suite — the ` +
        '"does the pet fit in the bed" probe below is blind',
    );
  }

  /** The built bed whose rim is centred nearest this cushion. */
  const rimAt = (x: number, z: number): { readonly box: Box3; readonly canopyTop: number } | null => {
    let best: { readonly box: Box3; readonly canopyTop: number } | null = null;
    let bestDistance = Infinity;
    for (const candidate of petBedRims) {
      const centre = candidate.box.getCenter(new Vector3());
      const distance = Math.hypot(centre.x - x, centre.z - z);
      if (distance >= bestDistance) continue;
      bestDistance = distance;
      best = candidate;
    }
    return bestDistance <= 0.2 ? best : null;
  };

  // A per-frame step no real pet could take — a bunny at 60 fps covering
  // more than this in one frame is not walking, it teleported.
  const MAX_PLAUSIBLE_STEP = 0.6;
  // How far past the bolster's own rim a sleeping companion may lie:
  // **nothing**, now that `petBedFit.ts` sizes every bed from the longest
  // companion in the catalogue rather than leaving it at the raw asset's
  // 1.35 m. It used to be 0.12 m of tolerated ear and tail, which was the
  // honest number only while every companion (1.47–1.53 m lying) was longer
  // than the bed it slept in — Jim's *"the beds are also still too small"*.
  // A bigger companion the shop gains tomorrow keeps this green by making
  // every bed bigger, which is the whole point: nothing here has to be
  // relaxed for it. Before that fix it caught the 0.90 m of rabbit that hung
  // past the pillow end with nothing under it at all.
  const RIM_OVERHANG_ALLOWED = 0;
  // The cushion is where a sleeping pet rests. Below it is inside the
  // bed's own base — pre-fix, the kitten, the mouse and the puff all had
  // their lowest point *under the floor*.
  const CUSHION_TOLERANCE = 0.05;

  for (const bedIndex of [0, 1, 2] as const) {
    const spot = SUITE_BED_SPOTS[bedIndex];
    if (!spot) {
      problems.push(`${cast}: SUITE_BED_SPOTS has no entry ${bedIndex}`);
      continue;
    }
    const room = clearFloorAround(SUITE, spot[0], spot[1]);
    const bedX = SUITE.originX + spot[0];
    const bedZ = SUITE.originZ + spot[1];

    // ---- **a bed of its own, in this room**, for each pet she owns.
    const bedsHere = walkHotel.petBeds.filter((bed) => bed.bedIndex === bedIndex);
    for (const { uid, who } of owned) {
      const bed = bedsHere.find((candidate) => candidate.uid === uid);
      if (!bed) {
        problems.push(
          `the ${who} has no bed at all in bedroom ${bedIndex} — a child who naps there watches ` +
            'it vanish with nowhere to go, and a different pet get into the one bed that is ' +
            'there (Jim, 23 Aug 2026)',
        );
        continue;
      }
      if (bed.x < room.minX || bed.x > room.maxX || bed.z < room.minZ || bed.z > room.maxZ) {
        problems.push(
          `the ${who}'s bed for bedroom ${bedIndex} is at local (${bed.x.toFixed(2)}, ` +
            `${bed.z.toFixed(2)}), outside that bedroom's own clear floor (x ` +
            `${room.minX.toFixed(2)}…${room.maxX.toFixed(2)}, z ${room.minZ.toFixed(2)}…` +
            `${room.maxZ.toFixed(2)}) — she cannot see a pet go to bed in another room`,
        );
      }
    }

    // She walks in from three metres off and settles by that bedroom's own
    // bed — a real trail, so both pets start a genuine stride away rather
    // than already standing on the spot, which would prove nothing.
    const startX = bedX - 3;
    const standZ = bedZ + 1.4;
    for (let frame = 0; frame < 90; frame += 1) {
      const t = Math.min(1, frame / 60);
      walker.position.set(startX + (bedX - startX) * t, 0, SUITE.originZ + (standZ - SUITE.originZ) * t);
      walker.group.position.copy(walker.position);
      parade.update({ dt: 1 / 60, elapsed: frame / 60 } as never);
      walkWorld.physics.step(1 / 60);
    }

    const bedZone = walkHotel
      .interactZones()
      .find((zone) => zone.id === `hotel-bed-bed-${bedIndex}`);
    const sleep = bedZone?.actions?.()[0];
    if (!sleep) {
      problems.push(`${cast}: bed ${bedIndex} offers no Sleep action — its companions' walk cannot start`);
      continue;
    }
    sleep.run();

    // A nap has no fixed length any more (`Hotel.wakeNap`, issue #279's
    // follow-up), so this has nothing to be "well inside" of — it just has
    // to catch the walk while nobody has woken her, which no input at all
    // (below) guarantees for as many frames as this cares to run. The
    // explicit wake check ("and out again", below) ends it on purpose once
    // the walk itself has been proven.
    type Sample = {
      readonly x: number;
      readonly z: number;
      readonly visible: boolean;
      readonly phase: string | null;
      readonly itemId: string;
    };
    // Ten seconds, as the #602 probe gives it: the window was 130 frames (2.2 s), a straight line's — a pet
    // walking its route round the partitions covers 6 m of floor in a good deal more (9 Dec 2026, seed 5: the
    // bunny 3.28 m short after 130 frames, still walking, 1.37 m and 0.81 m short in the other two bedrooms, all
    // moving, none stuck). "Does it arrive" is asked below; "does it arrive in 2.2 s" was the old line's.
    const NAP_WALK_FRAMES = 600;
    const walkNoInput = { justPressed: () => false, isDown: () => false };
    const samples = new Map<string, Sample[]>(owned.map(({ uid }) => [uid, []]));
    for (let frame = 0; frame < NAP_WALK_FRAMES; frame += 1) {
      const elapsed = frame / 60;
      walkHotel.update({ dt: 1 / 60, elapsed, input: walkNoInput } as never);
      parade.update({ dt: 1 / 60, elapsed } as never);
      // Then the world steps, as `Game` steps it after the parade every frame: a
      // body's query of the world (who is in whose way, `Physics.heldUpBy`; who
      // stands where) reads what the last step left, and with none it read the
      // first frame's for the whole nap (#891).
      walkWorld.physics.step(1 / 60);
      for (const { uid } of owned) {
        const state = parade.petState(uid);
        if (!state) continue;
        samples.get(uid)!.push({
          x: state.x,
          z: state.z,
          visible: state.visible,
          phase: state.bedPhase,
          itemId: state.itemId,
        });
      }
    }

    // Every sleeper's own measured box, kept so the pairwise clearance
    // below can ask the real question: does one companion asleep in this
    // room reach into the next one's bed?
    const sleepers: { readonly who: string; readonly box: Box3 }[] = [];

    for (const { uid, id, who } of owned) {
      const trace = samples.get(uid) ?? [];
      const bed = walkHotel.petBeds.find(
        (candidate) => candidate.bedIndex === bedIndex && candidate.uid === uid,
      );
      if (trace.length === 0 || !bed) {
        problems.push(
          `the ${who}'s own body or its bed in bedroom ${bedIndex} was never found at all — ` +
            'nothing below this line can mean anything',
        );
        continue;
      }
      const goalX = bed.worldX;
      const goalZ = bed.worldZ;

      // ---- **no flicker.** The whole of Jim's *"phases in and out of
      // existence on alternating frames"*. There is one writer of a pet's
      // visibility now, so the honest threshold is not "not too often" —
      // it is **never**: a pet that is out of the bag stays drawn for the
      // entire nap, walk, climb, sleep and all.
      const flickers = trace.filter(
        (sample, index) => index > 0 && sample.visible !== trace[index - 1]!.visible,
      ).length;
      if (flickers > 0) {
        problems.push(
          `the ${who} changed from drawn to not-drawn (or back) ${flickers} time(s) during a ` +
            `single nap in bedroom ${bedIndex} — with one body per pet nothing may toggle its ` +
            'visibility at all, and a toggle is what Jim watched "phase in and out of ' +
            'existence on alternating frames"',
        );
      }
      const neverDrawn = trace.filter((sample) => !sample.visible).length;
      if (neverDrawn > 0) {
        problems.push(
          `the ${who} was not drawn on ${neverDrawn} of ${trace.length} frames of its nap in ` +
            `bedroom ${bedIndex} — the pet she is watching must walk to its bed and stay in ` +
            'view, not be hidden and replaced',
        );
      }

      // ---- **the right animal.** A stand-in of the wrong species in the
      // bed is Jim's *"morphs into a totally different pet"*, and it was
      // un-askable while the hotel built its own.
      const wrong = trace.find((sample) => sample.itemId !== id);
      if (wrong) {
        problems.push(
          `the body in the ${who}'s bed in bedroom ${bedIndex} is a ${wrong.itemId}, not the ` +
            `${id} she owns`,
        );
      }

      // ---- **it walks there**, and the phase only ever goes forwards.
      const order = ['walking', 'climbing', 'asleep'];
      let worstStep = 0;
      let wentBackwards = '';
      for (let index = 1; index < trace.length; index += 1) {
        const previous = trace[index - 1]!;
        const now = trace[index]!;
        if (previous.phase === 'walking' && now.phase === 'walking') {
          worstStep = Math.max(worstStep, Math.hypot(now.x - previous.x, now.z - previous.z));
        }
        const before = order.indexOf(previous.phase ?? '');
        const after = order.indexOf(now.phase ?? '');
        if (before >= 0 && after >= 0 && after < before) {
          wentBackwards = `${previous.phase} → ${now.phase} at frame ${index}`;
        }
      }
      if (worstStep > MAX_PLAUSIBLE_STEP) {
        problems.push(
          `the ${who} covered ${worstStep.toFixed(2)} m in a single frame on its way to bed in ` +
            `bedroom ${bedIndex} — a walk should never jump more than ${MAX_PLAUSIBLE_STEP} m ` +
            'in 1/60 s',
        );
      }
      if (wentBackwards) {
        problems.push(
          `the ${who}'s bedtime went backwards in bedroom ${bedIndex} (${wentBackwards}) — the ` +
            'routine may only ever go walk → climb → asleep',
        );
      }
      const walkFrames = trace.filter((sample) => sample.phase === 'walking').length;
      if (walkFrames < 5) {
        problems.push(
          `the ${who} spent only ${walkFrames} frame(s) walking to its bed in bedroom ` +
            `${bedIndex} — that is the cut Jim reported (23 Aug 2026), not a walk`,
        );
      }
      const walked = trace.filter((sample) => sample.phase === 'walking');
      const first = walked[0];
      const last = walked[walked.length - 1];
      if (first && last) {
        const startDistance = Math.hypot(first.x - goalX, first.z - goalZ);
        const endDistance = Math.hypot(last.x - goalX, last.z - goalZ);
        if (endDistance >= startDistance) {
          problems.push(
            `the ${who} was ${startDistance.toFixed(2)} m from its own bed in bedroom ` +
              `${bedIndex} when the walk started and ${endDistance.toFixed(2)} m away when it ` +
              'ended — it did not get any closer',
          );
        }
      }

      // ---- **asleep in it, and it fits.**
      if (bed.asleep) petBedReport.naps += 1;
      if (!bed.asleep) {
        // Where it got to, so the failure says whether it was slow, stuck or lost.
        const end = trace[trace.length - 1];
        const start = trace[0];
        const where =
          end && start
            ? ` (it began ${Math.hypot(start.x - goalX, start.z - goalZ).toFixed(2)} m from the bed and ` +
              `ended ${Math.hypot(end.x - goalX, end.z - goalZ).toFixed(2)} m from it, ${end.phase ?? 'not napping'}` +
              `${touchingNear(end.x, parade.petState(uid)?.y ?? 0, end.z)})`
            : '';
        problems.push(
          `the ${who}'s own bed in bedroom ${bedIndex} does not have it asleep in it ` +
            `${NAP_WALK_FRAMES} frames into an ongoing nap — it should have settled by now${where}`,
        );
        continue;
      }
      const body = parade.petState(uid);
      const rim = rimAt(goalX, goalZ);
      if (!body || !rim) {
        problems.push(
          `no built bed rim was found under the ${who}'s bed in bedroom ${bedIndex} — the fit ` +
            'below cannot be measured',
        );
        continue;
      }
      body.root.updateMatrixWorld(true);
      const pet = new Box3().setFromObject(body.root);
      sleepers.push({ who, box: pet });
      const rimCentre = rim.box.getCenter(new Vector3());

      // On the cushion: not sunk into the bed's own base, not floating.
      if (
        pet.min.y < bed.spot.cushionTop - 0.01 ||
        pet.min.y > bed.spot.cushionTop + CUSHION_TOLERANCE
      ) {
        problems.push(
          `the ${who} asleep in bedroom ${bedIndex} has its lowest point at y=` +
            `${pet.min.y.toFixed(2)} m against a cushion top of ` +
            `${bed.spot.cushionTop.toFixed(2)} m — it is ` +
            `${pet.min.y < bed.spot.cushionTop ? 'sunk into the bed' : 'floating above it'}`,
        );
      }
      // Under the canopy it is lying beneath.
      if (pet.max.y > rim.canopyTop) {
        problems.push(
          `the ${who} asleep in bedroom ${bedIndex} reaches y=${pet.max.y.toFixed(2)} m, up ` +
            `through its own bed's canopy at ${rim.canopyTop.toFixed(2)} m`,
        );
      }
      // Centred on the bed, not hanging off one end of it.
      for (const axis of ['x', 'z'] as const) {
        const centre = (pet.min[axis] + pet.max[axis]) / 2;
        const drift = Math.abs(centre - rimCentre[axis]);
        if (drift > 0.06) {
          problems.push(
            `the ${who} asleep in bedroom ${bedIndex} is centred ${drift.toFixed(2)} m off its ` +
              `own bed in ${axis} — it is lying half off the edge (Jim, 23 Aug 2026)`,
          );
        }
        const over = Math.max(
          rim.box.min[axis] - pet.min[axis],
          pet.max[axis] - rim.box.max[axis],
        );
        petBedReport.tightestRimMargin = Math.min(petBedReport.tightestRimMargin, -over);
        if (over > RIM_OVERHANG_ALLOWED) {
          problems.push(
            `the ${who} asleep in bedroom ${bedIndex} sticks ${over.toFixed(2)} m past its own ` +
              `bed's bolster in ${axis} (allowed: ${RIM_OVERHANG_ALLOWED} m of ear and tail on ` +
              'the rim) — that is a pet hanging off its bed, not lying in it',
          );
        }
      }
    }

    // ---- **two companions asleep side by side do not overlap.**
    //
    // Jim, 24 Aug 2026, on top of the 23rd's report: *"the beds are also
    // still too small."* Measured on the shipped park, two pets in
    // neighbouring rows of a side bedroom overlapped by ~0.19 m at ear and
    // tail — `PET_BED_PITCH` was 1.3 m, derived from the *bed's* own 1.24 m
    // footprint and never once from the 1.53 m animal that lies in it. This
    // is the only kind of check that can see that: the boxes of the bodies
    // that were really built, in the beds they were really placed in, rather
    // than the constants that spaced them.
    for (const [index, sleeper] of sleepers.entries()) {
      for (const other of sleepers.slice(index + 1)) {
        const gapX = Math.max(
          sleeper.box.min.x - other.box.max.x,
          other.box.min.x - sleeper.box.max.x,
        );
        const gapZ = Math.max(
          sleeper.box.min.z - other.box.max.z,
          other.box.min.z - sleeper.box.max.z,
        );
        const gap = Math.max(gapX, gapZ);
        petBedReport.tightestSleeperGap = Math.min(petBedReport.tightestSleeperGap, gap);
        if (gap < 0) {
          problems.push(
            `${cast}: the ${sleeper.who} and the ${other.who}, asleep in their own beds in ` +
              `bedroom ${bedIndex}, overlap by ${(-gap).toFixed(2)} m — two companions in ` +
              'neighbouring beds are inside one another',
          );
        }
      }
    }

    // ---- **and out again.** No timer to wait out any more, so this ends
    // the nap the same way a tap, a click or the jump key would — through
    // `wakeNap` itself — and every pet then leaves its bed and rejoins the
    // line.
    if (!walkHotel.isNapping) {
      problems.push(`${cast}: bedroom ${bedIndex}'s nap ended on its own before this explicit wake`);
    }
    walkHotel.wakeNap();
    for (let frame = 0; frame < 30; frame += 1) {
      parade.update({ dt: 1 / 60, elapsed: (NAP_WALK_FRAMES + frame) / 60 } as never);
      walkWorld.physics.step(1 / 60);
    }
    for (const { uid, who } of owned) {
      const bed = walkHotel.petBeds.find(
        (candidate) => candidate.bedIndex === bedIndex && candidate.uid === uid,
      );
      if (bed?.asleep) {
        problems.push(
          `the ${who} did not get out of bed in bedroom ${bedIndex} when the nap ended`,
        );
      }
      const state = parade.petState(uid);
      if (!state?.visible || state.bedPhase !== null) {
        problems.push(
          `the ${who} did not rejoin the parade when the nap in bedroom ${bedIndex} ended ` +
            `(drawn ${state?.visible ?? false}, bedtime phase ${state?.bedPhase ?? 'none'})`,
        );
      }
    }
  }
  walkScene.remove(walker.group);
  walkScene.remove(parade.group);
}

// ---- Cast one, and the one that actually matters: a brand-new character,
// straight out of the creator, owning exactly what `main.ts` grants her and
// nothing else. RiPika is a `kind: 'toy'`, which is precisely why this cast
// exists.
{
  emptyProfile();
  gameStore.completeCharacterCreation(defaultCharacterChoice());
  const companions = gameStore
    .get()
    .inventory.filter((item) => walksInParade(item.kind) && item.uid !== gameStore.get().carriedUid);
  if (companions.length === 0) {
    problems.push(
      'a brand-new character walks out of character creation with nothing following her at all ' +
        `(inventory: ${gameStore.get().inventory.map((item) => `${item.id}/${item.kind}`).join(', ') || 'empty'}) — ` +
        'the fresh-save pet-bed probe below has nothing to prove',
    );
  } else {
    probeCompanionBeds(
      'a brand-new character',
      companions.map((item) => ({
        uid: item.uid,
        id: item.id,
        who: shopItem(item.id)?.displayName ?? item.id,
      })),
    );
  }
}

// ---- Cast two: the same child a little later, having bought two pets as
// well, so that "each companion walks to its **own** bed" and "two of them
// asleep side by side do not overlap" are askable at all.
{
  emptyProfile();
  gameStore.earn(1000);
  const bunnySpec = shopItem('pet.bunny');
  const kittenSpec = shopItem('pet.kitten');
  if (!bunnySpec || !kittenSpec) {
    problems.push(
      'the catalogue is missing pet.bunny or pet.kitten — cannot prove two pets walk to their own ' +
        'beds independently',
    );
  } else {
    const bunny = gameStore.buy(bunnySpec);
    const kitten = gameStore.buy(kittenSpec);
    // Buying hands the newest carryable thing straight to her hands; both
    // pets have to be out in the parade for this probe, not carried.
    gameStore.setCarried(null);
    if (bunny.outcome !== 'kept' || kitten.outcome !== 'kept') {
      problems.push(
        `buying the two test pets did not add them to the inventory (bunny: ${bunny.outcome}, ` +
          `kitten: ${kitten.outcome}) — the walk-to-bed probe below cannot mean anything`,
      );
    } else {
      probeCompanionBeds('a character who has bought two pets', [
        { uid: bunny.item.uid, id: bunnySpec.id, who: 'bunny' },
        { uid: kitten.item.uid, id: kittenSpec.id, who: 'kitten' },
      ]);
    }
  }
}

// ------------------------------------- 3c. nobody is left out of the nap
//
// Issue #582, Jim, 6 Sep 2026: *"there should be more pet beds, so that when
// the player goes to sleep, all their pets have somewhere to sleep."*
//
// **The bed count was never the bug.** It has been one bed per companion
// since #275, read from the save. What failed is *which room she is in*: the
// two side bedrooms hold 2 pet beds each against a catalogue offering 12
// companions, and `Hotel.enterSuite` puts her nearest the west bedroom's
// door — so the room she actually naps in is usually a capacity-2 one and a
// child with three pets watched one of them stand about. `Hotel.sendPetsToBed`
// now sends a companion with no bed in that room to its bed in the middle
// bedroom instead (Jim's choice of 6 Sep, from four costed options).
//
// So the question this asks is the child's one — **did every animal I own get
// sent to a bed?** — of `Hotel.petBedsForNapIn`, the single owner of that
// choice, on a real built park per cast, for a nap taken in **each** of the
// three bedrooms. Not of the slot generator: `petBedSlots` can be perfect
// while the room she is standing in still sends nobody, which is precisely
// the shape of the bug.
//
// **It carries its own control.** `old` below is the rule this replaced —
// beds in the napped room and nowhere else. If the two ever agree for a cast
// bigger than a side bedroom holds, this probe has stopped measuring the
// change it exists for and says so, rather than passing on a tautology.
{
  const middleCapacity = petBedSlots(petBedFit(hotelKit()), 400, MIDDLE_BEDROOM_INDEX).length;
  const sideCapacity = petBedSlots(petBedFit(hotelKit()), 400, 0).length;
  // Both widths measured off the same `clearFloorAround` the slot generator
  // uses, never a hand-typed span — a number typed into a coverage note is
  // exactly the copy this repo keeps finding wrong.
  const sideSpot = SUITE_BED_SPOTS[0] ?? [0, 0];
  const middleSpot = SUITE_BED_SPOTS[MIDDLE_BEDROOM_INDEX] ?? [0, 0];
  const sideRect = clearFloorAround(SUITE, sideSpot[0], sideSpot[1]);
  const middleRect = clearFloorAround(SUITE, middleSpot[0], middleSpot[1]);
  const sideWidth = sideRect.maxX - sideRect.minX;
  const middleWidth = middleRect.maxX - middleRect.minX;
  const companionSpecs = ALL_CATALOGUE_ITEMS.filter((item) => walksInParade(item.kind));
  let controlEverBit = false;
  let worstShortfall = 0;

  // Counts that mean something rather than a round number each: one pet, a
  // count a side bedroom cannot hold (the reported bug), the middle
  // bedroom's own whole capacity, and one past it — all asked of the
  // generator, none typed, so a bedroom that changes size re-aims this.
  for (const want of [1, sideCapacity + 1, middleCapacity, middleCapacity + 2]) {
    emptyProfile();
    gameStore.earn(100000);
    let bought = 0;
    for (let i = 0; i < want; i += 1) {
      const spec = companionSpecs[i % companionSpecs.length];
      if (spec !== undefined && gameStore.buy(spec).outcome === 'kept') bought += 1;
    }
    gameStore.setCarried(null);
    if (bought !== want) {
      problems.push(
        `could not give the #582 probe ${want} companions (bought ${bought}) — it cannot mean anything`,
      );
      continue;
    }
    // The park is built *after* the inventory is set, because
    // `Hotel.ownedCompanions` snapshots it once at construction.
    const { world: petWorld } = quietly(() => buildHeadlessPark());
    const petHotel = petWorld.hotel;

    for (const bedIndex of [0, 1, 2]) {
      const sent = petHotel.petBedsForNapIn(bedIndex);
      const shortfall = petHotel.petBedShortfall(bedIndex);
      const old = petHotel.petBeds.filter((bed) => bed.bedIndex === bedIndex && bed.uid !== null).length;
      if (want > sideCapacity && bedIndex !== MIDDLE_BEDROOM_INDEX && sent.length !== old) {
        controlEverBit = true;
      }
      // No two companions may be sent to one bed — two animals easing onto
      // the same cushion is what a child sees, and identity here is the
      // `spot` object itself, exactly as `Parade.petBedPhase` compares it.
      if (new Set(sent.map((entry) => entry.spot)).size !== sent.length) {
        problems.push(
          `a nap in bedroom ${bedIndex + 1} owning ${want} companion(s) sent two of them to the ` +
            'same pet bed',
        );
      }
      // Up to what the middle bedroom holds, **everyone** must get a bed,
      // whichever room she chose. That is the whole of issue #582.
      if (want <= middleCapacity && shortfall !== 0) {
        problems.push(
          `a child owning ${want} companion(s) who naps in bedroom ${bedIndex + 1} leaves ` +
            `${shortfall} of them with no bed at all, though the middle bedroom holds ` +
            `${middleCapacity} — issue #582 is not fixed for that room`,
        );
      }
      worstShortfall = Math.max(worstShortfall, shortfall);
    }
  }

  if (!controlEverBit) {
    problems.push(
      'the #582 control never bit: sending pets to the middle bedroom placed no more of them ' +
        'than the old napped-room-only rule did, at any cast, in either side bedroom — this ' +
        'probe is no longer measuring the change it exists for',
    );
  }

  // Say out loud what this still does *not* cover. Past the middle bedroom's
  // own capacity there is nowhere left to send a companion, and a green line
  // that implied otherwise is how the next agent inherits a false belief.
  console.log(
    `check:hotel — #582 pet-bed overflow: side bedrooms hold ${sideCapacity} pet bed(s) each, the ` +
      `middle one ${middleCapacity}; every companion of a child owning up to ${middleCapacity} of ` +
      `them is sent to a bed whichever of the 3 bedrooms she naps in. **Past ${middleCapacity} ` +
      `companions there is no bed left to send anyone to** — at ${middleCapacity + 2} owned, ` +
      `${worstShortfall} animal(s) stayed standing in the line. The suite has no floor for more: ` +
      `a side bedroom's clear floor is ${sideWidth.toFixed(2)} m wide against the middle one's ` +
      `${middleWidth.toFixed(2)} m, and asking the generator for ${middleCapacity + 2} beds in a ` +
      `side bedroom still returns ${sideCapacity}. So raising it is a layout change, not a ` +
      `packing one.`,
  );
}

// ------------------------- 3d. a pet walks *round* to its bed, never through
//
// Issue #602. Jim, playing the `?pets=5` preview of #592: *"the pets linearly
// zoom into their beds, including through walls - make them use the normal
// pathfinding algo like player and npcs use instead."*
//
// Bedtime is the one moment a companion navigates on its own account, and the
// parade used to point its follow spring straight at the bed's run-up spot.
// Indoors that is not an edge case: a companion with no bed in the room she
// chose is sent to its bed in the **middle** bedroom (#582, probe 3c above),
// so there is always a partition between the animal and where it is going,
// and it slid through. It now walks a `NavGrid` route — the same router the
// player's tap-to-walk and every NPC child use — and this is the probe that
// says so.
//
// **What it measures, and on what.** The drawn body's own world position
// (`Parade.petState`, off `ParadeMember.root`), frame by frame, against the
// **built** physics world's suite partitions (each `'hotel partition'` solid)
// — not the route object, not the target, and not the partition constants
// that placed the walls. A previous agent on this feature got a confident
// wrong answer from a probe that resolved to the *player's* position instead;
// the tell would have been a coordinate identical to hers, so this asserts
// the pets are somewhere she is not before it believes anything else.
//
// **It carries its own control, and the control runs first.** `straightHits`
// below is the *old* behaviour measured on this very geometry: the number of
// partitions the deleted straight line from each animal's start to its bed
// would have crossed. If that is zero the scenario has no wall in it, this
// probe cannot tell a router from a spring, and it fails saying so — a green
// line here has to mean "it went round", never "there was nothing to go
// round".
{
  const sideCapacity = petBedSlots(petBedFit(hotelKit()), 400, 0).length;
  const want = sideCapacity + 1;
  emptyProfile();
  gameStore.earn(100000);
  const specs = ALL_CATALOGUE_ITEMS.filter((item) => walksInParade(item.kind));
  const bought: { readonly uid: string; readonly who: string }[] = [];
  for (let i = 0; i < want; i += 1) {
    const spec = specs[i % specs.length];
    if (!spec) continue;
    const result = gameStore.buy(spec);
    if (result.outcome === 'kept') bought.push({ uid: result.item.uid, who: spec.displayName });
  }
  gameStore.setCarried(null);

  if (bought.length !== want) {
    problems.push(
      `could not give the #602 walk probe ${want} companions (bought ${bought.length}) — a cast ` +
        'bigger than a side bedroom holds is the whole point of it, so it cannot mean anything',
    );
  } else {
    // Built after the inventory: `Hotel.ownedCompanions` snapshots it once.
    const { world: routeWorld, scene: routeScene } = quietly(() => buildHeadlessPark());
    const routeHotel = routeWorld.hotel;
    const routeCamera = new IsoCamera();
    const NAP_BEDROOM = 0;
    const spot = SUITE_BED_SPOTS[NAP_BEDROOM] ?? [0, 0];
    const bedX = SUITE.originX + spot[0];
    const bedZ = SUITE.originZ + spot[1];
    const walker = quietly(
      () => new Player(routeWorld.physics, routeCamera, new Vector3(bedX, 0, bedZ + 1.4)),
    );
    routeScene.add(walker.group);
    // The **building's** attach as well as the hotel's, and not for tidiness:
    // it is what installs `Player.groundSampler`, which is the sampler a
    // `NavGrid` lattice is baked from. Without it the router has no floor to
    // find, silently falls back to the straight line this probe exists to
    // catch, and the check would go green on the bug.
    routeWorld.building.attachPlayer(walker as never);
    routeHotel.attachPlayer(walker as never);
    routeHotel.adoptRestoredPlayer();

    const routeParade = new Parade(walker as never, routeWorld, routeCamera);
    routeScene.add(routeParade.group);
    // Both wire-ups `Game.ts` makes, and only those: the hotel seam, and the
    // route map. The map is **the player's own grid**, from the one owner
    // `Game.ts` builds it from (`playerLattice.ts`) — a companion-sized one
    // was tried in #602 and deleted in #605 (see `petRoute.ts` for the
    // timings), and the parade is handed the same instance the player walks on.
    routeHotel.petParade = routeParade;
    // Her lattice over the space the walker stands in, as `World.spaceBounds` lays it.
    const routeGrid = playerNavGrid({ physics: routeWorld.physics, spaceBounds: () => playBoundsAt(walker.position.x, walker.position.z), routeConnectors: routeWorld.routeConnectors });
    routeParade.setNavGrid(routeGrid);

    // ---- the suite's own **built** partitions, off the physics world (#891).
    // Every partition solid with both ends inside the suite rectangle and a
    // top a companion could never be over, as the line down its long middle.
    // Anything shorter is a ledge, not the thing Jim watched an animal slide
    // through.
    const PARTITION_MIN_TOP = 0.8;
    const partitions: { x1: number; z1: number; x2: number; z2: number }[] = [];
    const insideSuite = (x: number, z: number): boolean =>
      Math.abs(x - SUITE.originX) <= SUITE.halfX + 1 && Math.abs(z - SUITE.originZ) <= SUITE.halfZ + 1;
    routeWorld.physics.world.forEachCollider((collider) => {
      if (routeWorld.physics.infoOf(collider)?.what !== 'hotel partition') return;
      const bounds = colliderBounds(collider);
      if (!bounds || bounds.max.y < PARTITION_MIN_TOP) return;  // flat-ok: a prop solid's own bounds in a room's flat plate off the planet
      const alongX = bounds.max.x - bounds.min.x >= bounds.max.z - bounds.min.z;
      const midX = (bounds.min.x + bounds.max.x) / 2;
      const midZ = (bounds.min.z + bounds.max.z) / 2;
      const [x1, z1, x2, z2] = alongX ? [bounds.min.x, midZ, bounds.max.x, midZ] : [midX, bounds.min.z, midX, bounds.max.z];
      if (!insideSuite(x1, z1) || !insideSuite(x2, z2)) return;
      partitions.push({ x1, z1, x2, z2 });
    });
    if (partitions.length === 0) {
      problems.push(
        'no built suite partition was found in the collision world at all — the #602 walk probe ' +
          'is blind, and would report "no wall was crossed" for a pet crossing every one of them',
      );
    }

    /** Do segments AB and CD properly cross? Sign-of-cross-product, both ways. */
    const side = (ax: number, az: number, bx: number, bz: number, px: number, pz: number): number =>
      (bx - ax) * (pz - az) - (bz - az) * (px - ax);
    const crosses = (
      ax: number, az: number, bx: number, bz: number,
      cx: number, cz: number, dx: number, dz: number,
    ): boolean => {
      const d1 = side(cx, cz, dx, dz, ax, az);
      const d2 = side(cx, cz, dx, dz, bx, bz);
      const d3 = side(ax, az, bx, bz, cx, cz);
      const d4 = side(ax, az, bx, bz, dx, dz);
      return d1 * d2 < 0 && d3 * d4 < 0;
    };
    const partitionsCrossedBy = (ax: number, az: number, bx: number, bz: number): number =>
      partitions.filter((wall) => crosses(ax, az, bx, bz, wall.x1, wall.z1, wall.x2, wall.z2)).length;

    // She walks in and stands by the side bedroom's bed, so the line forms up
    // behind her and every animal starts a genuine stride away.
    for (let frame = 0; frame < 90; frame += 1) {
      const t = Math.min(1, frame / 60);
      walker.position.set(bedX - 3 + 3 * t, 0, SUITE.originZ + (bedZ + 1.4 - SUITE.originZ) * t);
      walker.group.position.copy(walker.position);
      routeParade.update({ dt: 1 / 60, elapsed: frame / 60 } as never);
      routeWorld.physics.step(1 / 60);
    }

    const sent = routeHotel.petBedsForNapIn(NAP_BEDROOM);
    const overflow = sent.filter((entry) => {
      const bed = routeHotel.petBeds.find((candidate) => candidate.spot === entry.spot);
      return bed !== undefined && bed.bedIndex !== NAP_BEDROOM;
    });

    // ---- **the control, before anything is believed.** The deleted straight
    // line, measured on this park's own geometry.
    let straightHits = 0;
    for (const entry of sent) {
      const start = routeParade.petState(entry.uid);
      if (!start) continue;
      straightHits += partitionsCrossedBy(start.x, start.z, entry.spot.runUpX, entry.spot.runUpZ);
    }

    const zone = routeHotel.interactZones().find((z) => z.id === `hotel-bed-bed-${NAP_BEDROOM}`);
    const sleep = zone?.actions?.()[0];
    if (!sleep) {
      problems.push(`#602: bedroom ${NAP_BEDROOM} offers no Sleep action — no walk to measure`);
    } else if (overflow.length === 0) {
      problems.push(
        `#602: a child owning ${want} companions napping in bedroom ${NAP_BEDROOM} had none of ` +
          'them sent to another room, so no animal has a wall between it and its bed — this ' +
          'probe can no longer tell a routed walk from a straight line',
      );
    } else if (straightHits === 0) {
      problems.push(
        `#602: the control never bit — a straight line from each of ${sent.length} companions to ` +
          'its own bed crosses 0 built suite partitions, so "the routed walk crossed none" is a ' +
          'tautology and this probe is measuring nothing',
      );
    } else {
      sleep.run();
      // Ten seconds. A route round through a doorway is a good deal longer
      // than the straight line it replaces, and a pet cut off before it
      // arrives is the failure mode this change had to be watched for — so
      // the window is generous and "did they all get there" is asserted
      // below rather than assumed.
      const WALK_FRAMES = 600;
      const noInput = { justPressed: () => false, isDown: () => false };
      const walked = new Map<string, { x: number; z: number }[]>(
        sent.map((entry) => [entry.uid, []]),
      );
      let everApartFromHer = 0;
      for (let frame = 0; frame < WALK_FRAMES; frame += 1) {
        const elapsed = 2 + frame / 60;
        routeHotel.update({ dt: 1 / 60, elapsed, input: noInput } as never);
        routeParade.update({ dt: 1 / 60, elapsed } as never);
        // Then the world steps, as `Game` steps it after the parade every frame: a
        // body's query of the world (who is in whose way, `Physics.heldUpBy`; who
        // stands where) reads what the last step left, and with none it read the
        // first frame's for the whole nap (#891).
        routeWorld.physics.step(1 / 60);
        for (const entry of sent) {
          const state = routeParade.petState(entry.uid);
          if (!state || state.bedPhase !== 'walking') continue;
          walked.get(entry.uid)!.push({ x: state.x, z: state.z });
          if (Math.hypot(state.x - walker.position.x, state.z - walker.position.z) > 0.01) {
            everApartFromHer += 1;
          }
        }
      }

      // ---- **the instrument is reading the animals, not the child.** The
      // exact fault a previous agent on this feature was caught by: a body
      // handle that silently resolved to the player, whose position was then
      // byte-identical to hers.
      if (everApartFromHer === 0) {
        problems.push(
          '#602: every companion sample sat exactly on the player\'s own position for the whole ' +
            'walk — this probe is reading her body, not theirs, and can prove nothing about pets',
        );
      }

      let routedHits = 0;
      let worstOffender = '';
      let stepsMeasured = 0;
      for (const entry of sent) {
        const path = walked.get(entry.uid) ?? [];
        for (let index = 1; index < path.length; index += 1) {
          const from = path[index - 1]!;
          const to = path[index]!;
          stepsMeasured += 1;
          const hits = partitionsCrossedBy(from.x, from.z, to.x, to.z);
          if (hits === 0) continue;
          routedHits += hits;
          if (!worstOffender) {
            worstOffender =
              `${entry.uid} stepped from (${from.x.toFixed(2)}, ${from.z.toFixed(2)}) to ` +
              `(${to.x.toFixed(2)}, ${to.z.toFixed(2)})`;
          }
        }
      }
      if (routedHits > 0) {
        problems.push(
          `#602: companions walking to bed crossed a built suite partition ${routedHits} time(s) ` +
            `over ${stepsMeasured} measured steps — first: ${worstOffender}. A pet must walk ` +
            'round through the doorway, as the player and every NPC child do',
        );
      }

      // ---- **and every one of them still arrives.** The pace worry: a route
      // is longer than the line it replaced, so a walk that never finishes
      // would look exactly like a walk that never started.
      const stillWalking = sent.filter(
        (entry) => routeParade.petBedPhase(entry.uid, entry.spot) !== 'asleep',
      );
      if (stillWalking.length > 0) {
        // Where each got to and what it is pressed against: slow, stuck or lost.
        const where = stillWalking.map((entry) => {
          const state = routeParade.petState(entry.uid);
          const at = state ? `(${state.x.toFixed(2)}, ${state.z.toFixed(2)})` : 'nowhere';
          const bed = state ? Math.hypot(state.x - entry.spot.runUpX, state.z - entry.spot.runUpZ).toFixed(2) : '?';
          const names = new Set<string>();
          if (state) {
            const R = routeWorld.physics.R;
            routeWorld.physics.world.intersectionsWithShape({ x: state.x, y: (state.y ?? 0) + 0.4, z: state.z }, { x: 0, y: 0, z: 0, w: 1 }, new R.Ball(0.65), (collider) => {
              names.add(routeWorld.physics.infoOf(collider)?.what ?? '?');
              return true;
            });
          }
          return `${entry.uid} ${routeParade.petBedPhase(entry.uid, entry.spot) ?? 'no phase'} at ${at}, ${bed} m from its run-up, within 0.65 m: ${[...names].join(', ') || 'nothing'}`;
        });
        problems.push(
          `#602: ${stillWalking.length} of ${sent.length} companions were still not asleep ` +
            `${(WALK_FRAMES / 60).toFixed(1)} s into the nap — a routed walk is longer than the ` +
            `straight line it replaced, and one that never arrives is its own bug: ${where.join('; ')}`,
        );
      }

      // ================= #605: and the walk *back* to the line =============
      //
      // Jim, on the #602 preview: *"when they get out of bed they warp through
      // walls again - I think this might be a wider bug - the pets should
      // ALWAYS use normal path finding by default to get to where they need to
      // go, including while following the player in a parade formation."*
      //
      // Following was measured first and is **not** the bug: the trail is the
      // ground the player herself covered, and on the built suite companions
      // crossed 0 partitions in 26,180 pet-steps of walking her through every
      // doorway. Getting *back* onto that trail was — a body standing up out of
      // a bed in another room is nowhere near it, and the spring took it there
      // in a straight line through the partition.
      //
      // So this half wakes her, walks her out of this bedroom **on her own
      // routed path** (the same `NavGrid`, so the trail the companions inherit
      // is a real walk and not a line through a wall), and measures the same
      // question of the same drawn bodies. Its control is the same one: the
      // straight line from where each animal stood up to where the line had
      // got to.
      const wakeStart = new Map<string, { x: number; z: number }>();
      for (const entry of sent) {
        const state = routeParade.petState(entry.uid);
        if (state) wakeStart.set(entry.uid, { x: state.x, z: state.z });
      }
      routeHotel.wakeNap();

      // Her own route out of this bedroom, planned on the grid the parade uses,
      // then walked a stride at a time so the trail behind her is real. The
      // goal is the middle bedroom's own bed spot, which is on the far side of
      // at least one partition from where she has been sleeping.
      const awayLocal = SUITE_BED_SPOTS[MIDDLE_BEDROOM_INDEX] ?? [0, 0];
      const walkRoute = new Float32Array(MAX_ROUTE_WAYPOINTS * 2);
      // She gets up and walks off the foot of the bed, to where she stood
      // before lying down, and is routed from there. Not from the floor under
      // the mattress, which is inside the bed and no place on the map, nor
      // from the mattress itself: with the side bedroom's pet beds along one
      // side and the bedside lamp at the other, the way down is off the foot,
      // a 0.64 m drop that a route, held to a step either way, does not take
      // (#891).
      const footX = bedX;
      const footZ = bedZ + 1.4;
      const offTheBed: { x: number; z: number }[] = [];
      {
        const length = Math.hypot(footX - walker.position.x, footZ - walker.position.z);
        const strides = Math.max(1, Math.ceil(length / 0.06));
        for (let index = 1; index <= strides; index += 1) {
          const t = index / strides;
          offTheBed.push({
            x: walker.position.x + (footX - walker.position.x) * t,
            z: walker.position.z + (footZ - walker.position.z) * t,
          });
        }
      }
      const walkLegs = routeGrid.findRoute(
        footX,
        footZ,
        0,
        SUITE.originX + awayLocal[0],
        SUITE.originZ + awayLocal[1] + 1.4,
        0,
        walkRoute,
      );
      if (walkLegs === 0 || !routeGrid.lastRouteReachedGoal) {
        problems.push(
          `#605: the player could not be routed out of the bedroom she napped in (from the foot of its bed, (${footX.toFixed(2)}, ` +
            `${footZ.toFixed(2)}), ${walkLegs} leg(s), goal ` +
            `${routeGrid.lastRouteReachedGoal ? 'reached' : 'not reached'}), so there is no ` +
            'honest trail for the companions to re-form onto and this half of the probe is blind',
        );
      }

      const reformed = new Map<string, { x: number; z: number }[]>(
        sent.map((entry) => [entry.uid, []]),
      );
      const STRIDE = 0.06;
      const REFORM_FRAMES = 900;
      let leg = 0;
      let elapsedWake = 0;
      let offBed = 0;
      for (let frame = 0; frame < REFORM_FRAMES; frame += 1) {
        // Off the bed, then along her own route, one stride a frame, then stand still.
        if (offBed < offTheBed.length) {
          const stride = offTheBed[offBed]!;
          offBed += 1;
          walker.position.set(stride.x, 0, stride.z);
          walker.group.position.copy(walker.position);
        } else if (leg < walkLegs) {
          const legX = walkRoute[leg * 2]!;
          const legZ = walkRoute[leg * 2 + 1]!;
          const dx = legX - walker.position.x;
          const dz = legZ - walker.position.z;
          const gap = Math.hypot(dx, dz);
          if (gap <= STRIDE) {
            walker.position.set(legX, 0, legZ);
            leg += 1;
          } else {
            walker.position.set(
              walker.position.x + (dx / gap) * STRIDE,
              0,
              walker.position.z + (dz / gap) * STRIDE,
            );
          }
          walker.group.position.copy(walker.position);
        }
        elapsedWake = 12 + frame / 60;
        routeHotel.update({ dt: 1 / 60, elapsed: elapsedWake, input: noInput } as never);
        routeParade.update({ dt: 1 / 60, elapsed: elapsedWake } as never);
        routeWorld.physics.step(1 / 60);
        for (const entry of sent) {
          const state = routeParade.petState(entry.uid);
          if (!state) continue;
          reformed.get(entry.uid)!.push({ x: state.x, z: state.z });
        }
      }

      // ---- the control, again, and again before anything is believed: the
      // straight line each animal would have taken from its bed to where the
      // line ended up.
      let wakeStraightHits = 0;
      for (const entry of sent) {
        const from = wakeStart.get(entry.uid);
        const path = reformed.get(entry.uid) ?? [];
        const to = path[path.length - 1];
        if (!from || !to) continue;
        wakeStraightHits += partitionsCrossedBy(from.x, from.z, to.x, to.z);
      }

      let wakeHits = 0;
      let wakeSteps = 0;
      let wakeFirst = '';
      for (const entry of sent) {
        const path = reformed.get(entry.uid) ?? [];
        for (let index = 1; index < path.length; index += 1) {
          const from = path[index - 1]!;
          const to = path[index]!;
          wakeSteps += 1;
          const hits = partitionsCrossedBy(from.x, from.z, to.x, to.z);
          if (hits === 0) continue;
          wakeHits += hits;
          if (!wakeFirst) {
            wakeFirst =
              `${entry.uid} stepped from (${from.x.toFixed(2)}, ${from.z.toFixed(2)}) to ` +
              `(${to.x.toFixed(2)}, ${to.z.toFixed(2)})`;
          }
        }
      }
      if (wakeStraightHits === 0) {
        problems.push(
          `#605: the waking control never bit — the straight line from each of ${sent.length} ` +
            'companions\' beds to where the line ended up crosses 0 built suite partitions, so ' +
            '"they crossed none getting up" is a tautology and this half is measuring nothing',
        );
      } else if (wakeHits > 0) {
        problems.push(
          `#605: companions getting out of bed and re-forming behind her crossed a built suite ` +
            `partition ${wakeHits} time(s) over ${wakeSteps} measured steps — first: ${wakeFirst}. ` +
            'A pet must route back onto the line, not warp through the wall it slept behind',
        );
      }

      // ============ #605: and the leg nobody walks — being *moved* ==========
      //
      // Found by driving the browser rather than this probe, which is why it is
      // here: on `/hotel-suite?pets=5` the deep link put her in the suite at
      // (-613.2, 1380) while all five companion bodies were still standing at
      // the park spawn, (-1.6, 51.6). The suite's nav lattice spans
      // x -630..-570, z 1350..1410 and nothing else, so the animal was not in
      // it at all: `findRoute` honestly answered 0, and the follow spring
      // dragged five animals 640 m across the park and in through the hotel
      // wall. 120 `noRoute` member-frames on every single load.
      //
      // The lattice was built and the sampler installed on every one of those
      // frames, so this was never #608's first-tap stall — the router was asked
      // a question it cannot answer. `Parade.catchUpAfterTeleport` is the fix:
      // she was moved, so her companions are moved with her.
      //
      // Measuring it needs a **jump this game calls a jump**, so the gap comes
      // from `trail.ts` rather than from a 3 written here — the check would
      // otherwise quietly stop exercising a teleport the day that number moves.
      // Says "asserts nothing" unless the clause below actually runs, so a run
      // that skipped it cannot read like a run that passed it.
      let teleportNote = '  moved:   ASSERTS NOTHING — the teleport clause did not run\n';
      const followers = sent.filter((entry) => {
        const state = routeParade.petState(entry.uid);
        return state !== null;
      });
      const noRouteBeforeJump = routeParade.routingStats.noRoute;
      const jumpX = walker.position.x;
      const jumpZ = walker.position.z;
      // Straight back across the suite to the bedroom she napped in — several
      // times `TELEPORT_GAP`, a spot the walker could stand, and with at least
      // one partition between it and where the waking half left her and her
      // line. The lift and the ride set-downs do exactly this: one frame, no
      // crumbs in between.
      const landX = bedX;
      const landZ = bedZ + 1.4;
      const jumped = Math.hypot(landX - jumpX, landZ - jumpZ);
      // How far each animal was from where it is about to be needed, *before*
      // anything catches it up. This is the control: if they were already
      // standing there, "they came with her" is a tautology and proves nothing.
      const strandedBefore = followers.map((entry) => {
        const state = routeParade.petState(entry.uid)!;
        return Math.hypot(state.x - landX, state.z - landZ);
      });
      const worstStranded = strandedBefore.length > 0 ? Math.max(...strandedBefore) : 0;

      if (jumped <= TELEPORT_GAP) {
        problems.push(
          `#605: the teleport clause moved her ${jumped.toFixed(2)} m, which \`trail.ts\` does ` +
            `not count as a teleport (needs more than ${TELEPORT_GAP} m) — it is measuring an ` +
            'ordinary walk and can prove nothing about being moved',
        );
      } else if (followers.length === 0) {
        problems.push(
          '#605: no companion had a drawn body to follow through the teleport — the clause is ' +
            'measuring nothing',
        );
      } else if (worstStranded <= TELEPORT_GAP) {
        problems.push(
          `#605: every companion was already within ${worstStranded.toFixed(2)} m of where she ` +
            'lands, so "they came with her" is true before the teleport happens — the control ' +
            'never bit and this clause is a tautology',
        );
      } else {
        walker.position.set(landX, 0, landZ);
        walker.group.position.copy(walker.position);
        elapsedWake += 1 / 60;
        routeHotel.update({ dt: 1 / 60, elapsed: elapsedWake, input: noInput } as never);
        routeParade.update({ dt: 1 / 60, elapsed: elapsedWake } as never);
        routeWorld.physics.step(1 / 60);

        // **One frame.** Not "they get there eventually" — the whole defect is
        // the frames in between, during which the spring walks them through
        // whatever stands between the two places.
        const strandedAfter = followers.map((entry) => {
          const state = routeParade.petState(entry.uid)!;
          return Math.hypot(state.x - landX, state.z - landZ);
        });
        const worstAfter = Math.max(...strandedAfter);
        // **Half the teleport, and the threshold is scaled to the jump on
        // purpose.** A fixed allowance cannot answer this question: the first
        // draft allowed 12 m for "the queue behind her", and the suite is only
        // 10.65 m across, so a companion left behind *entirely* measured 10.65
        // and passed. Proved by disabling the fix and watching the clause stay
        // green — which is the whole reason for doing that.
        //
        // Halfway is unambiguous because the two populations are not close
        // together. A teleport resets the trail to a single crumb at her feet
        // (`trail.ts`), so every follower's line point *is* her landing spot
        // and one that came with her measures ~0; one left behind measures the
        // whole jump. There is no queue to allow for yet — the line spaces out
        // again only as she walks.
        const allowed = jumped / 2;
        if (worstAfter > allowed) {
          problems.push(
            `#605: one frame after she was moved ${jumped.toFixed(2)} m, a companion is still ` +
              `${worstAfter.toFixed(2)} m away — over half the jump (allowed ` +
              `${allowed.toFixed(2)} m), so it stayed where it was rather than coming with her. ` +
              `They were ${worstStranded.toFixed(2)} m away before. A companion left standing ` +
              'in the space she left walks back through everything in between',
          );
        }
        const noRouteFromJump = routeParade.routingStats.noRoute - noRouteBeforeJump;
        if (noRouteFromJump > 0) {
          problems.push(
            `#605: being moved cost ${noRouteFromJump} member-frame(s) off the line with no route ` +
              'at all — a body outside the lattice of the space she is now in is exactly what ' +
              'the browser measured 120 of on every hotel deep link',
          );
        }
        teleportNote =
          `  moved:   companions ${worstStranded.toFixed(2)} m from her landing spot before a ` +
          `${jumped.toFixed(2)} m teleport, ${worstAfter.toFixed(2)} m one frame after ` +
          `(allowed ${allowed.toFixed(2)}, half the jump); no-route frames it cost: ` +
          `${noRouteFromJump}\n`;
      }

      // ---- **the fallback, said out loud** (#605). A straight line that fires
      // routinely is how this bug hides, so the count is printed on every run
      // whether it is zero or not, and `onLine` is printed beside it because a
      // companion on the player's own trail is *following a route* — hers —
      // rather than falling back to anything.
      const stats = routeParade.routingStats;
      // A "last leg" longer than this is not a last leg, it is the straight
      // line this change exists to delete, reached by a different code path.
      // `TapNavigator.SHORTFALL_TOLERANCE` owns the same idea for the player.
      if (stats.worstLastLeg > SHORTFALL_TOLERANCE) {
        problems.push(
          `#605: a companion finished a route ${stats.worstLastLeg.toFixed(2)} m from its goal ` +
            `and walked the rest in a straight line (allowed: ${SHORTFALL_TOLERANCE} m, the same ` +
            'shortfall the player\'s own tap-to-walk tolerates) — that is long enough to cross ' +
            'something, so the route stopped nowhere near rather than a little short',
        );
      }
      if (stats.noRoute > 0) {
        problems.push(
          `#605: companions spent ${stats.noRoute} member-frame(s) off the player's trail with no ` +
            'route at all — moving on a straight line with no router behind it is the defect ' +
            'this change exists to delete, and a count above zero means it is still happening',
        );
      }

      process.stderr.write(
        `check:hotel — #602/#605 pet walk: ${sent.length} companions (${overflow.length} sent to ` +
          `another bedroom) against ${partitions.length} built suite partitions.\n` +
          `  to bed:  ${routedHits} crossing(s) over ${stepsMeasured} measured steps ` +
          `(control — the straight line this replaced would have crossed ${straightHits})\n` +
          `  waking:  ${wakeHits} crossing(s) over ${wakeSteps} measured steps ` +
          `(control — straight lines from bed to line would have crossed ${wakeStraightHits})\n` +
          teleportNote +
          `  routing: ${stats.onLine} member-frames on the player's own trail, ${stats.routed} ` +
          `walking a planned route (${stats.plans} plans), ${stats.lastLeg} on the last leg of ` +
          `a route that stopped where the lattice could stop it (longest such leg ` +
          `${stats.worstLastLeg.toFixed(2)} m) — all three are routed walks. Off the line with ` +
          `**no route at all**: ${stats.noRoute}, which is the number that hides this bug and ` +
          `is ${stats.noRoute === 0 ? 'zero' : 'NOT ZERO'}\n`,
      );
    }
    routeScene.remove(walker.group);
    routeScene.remove(routeParade.group);
  }
}

// ---- and quote the numbers off the screen, not the ones expected. A pet-bed
// probe that measured nothing at all reads exactly like one that measured
// everything and found it fine, so an `Infinity` here is a failure, not a
// blank.
{
  const fit = petBedFit(hotelKit());
  if (petBedReport.naps === 0 || !Number.isFinite(petBedReport.tightestSleeperGap)) {
    problems.push(
      `the pet-bed probes recorded ${petBedReport.naps} nap(s) and no sleeper-to-sleeper ` +
        'measurement at all — they cannot have been measuring anything',
    );
  } else {
    console.log(
      `check:hotel — pet beds: ${petBedReport.naps} companion naps across 2 casts (a brand-new ` +
        `character's own companion, and a child who bought two pets) × 3 bedrooms; beds built at ` +
        `${fit.scale.toFixed(2)}× (footprint r=${fit.footprintRadius.toFixed(2)} m, pitch ` +
        `${fit.pitch.toFixed(2)} m) for a longest sleeper of ` +
        `${fit.largestSleeper.spanZ.toFixed(2)} m; tightest bolster margin ` +
        `${petBedReport.tightestRimMargin.toFixed(2)} m, closest two sleepers came ` +
        `${petBedReport.tightestSleeperGap.toFixed(2)} m.`,
    );
  }
}


// --------------------------------- 15. the walls abut: no notch at any corner
//
// Jim, live play, 8 Aug 2026: *"the walls don't abut each other properly, they
// stop leaving gaps ... even where they join they don't abut nicely."*
// Measured cause: every wall box stopped at the room's half-extent — the
// perpendicular wall's **centre line** — so at each outer corner the two walls
// each stopped half a thickness short of the other, leaving an empty
// see-through column 0.25 m square, floor to ceiling, on the exact corners the
// iso camera views diagonally. The fix is `world/wallRuns.ts` (shared with the
// castle, which already closed its corners): north/south spans extend past the
// run's ends by the wall half-thickness, east/west butt between them.
//
// This walks the perimeter of every room as built: two fibres per wall — the
// centre line and the outer skin, where the notch lived — sampled every 5 cm,
// skipping declared doorway gaps, and asserts every sample sits inside some
// wall's world box. Walls are found structurally (tall thin boxes on the
// shell), not by name, so the probe cannot be satisfied by naming alone.
//
// Proven red before trusted green: on the pre-fix build it reports all four
// corners open in every room — see the commit message for the run.
//
// **A doorway frame's posts are wall, where they stand** (13 Nov 2026). The
// lobby's south wall is drawn back from the front door by the width of the
// frame's post, and the post stands where the wall's end was
// (`doorFrames.ts`'s `drawnClearOfFrame` — a wall face in a post's face is
// `check:coplanar`'s to refuse). But a frame is **baked into one mesh**, posts,
// lintel and crest together, whose own box is 0.90 m deep and spans the whole
// doorway: too thick to be found as a wall, and, were it thinner, a "wall"
// straight across the door. So this probe read the 0.44 m each side of the
// door as open air — 32 samples, `south at -1.70 … -1.35` and their mirror, on
// both fibres — from the day the frames merged (#743), eager hotel or lazy.
// Nothing a child could walk through: the wall's **collider** was never drawn
// back, and the posts have boxes of their own (`check:doorframes` marches at
// them). So a baked mesh is measured **part by part** — each part's own
// vertices, off the mesh in the scene — and each part is held to the same
// tall-and-thin rule as any other mesh: a post is, a lintel and a crest are
// not.
//
// Proven red with this in place, on seed 5, against this geometry — gap
// ±1.30, post 0.44 wide and 3.50 tall, wall drawn to ±1.74: the frame left off
// the lobby's shell, **32** unwalled (`south at -1.70…`); the wall drawn back
// twice the post's width, **36** (`south at -2.15…`). Green, the report line
// says how many samples only a post walls — 32 of 21688 — so a frame that
// moves shows up as a number that moved.
/** Something wall-like on a room shell, and whether it is one part of a baked mesh. */
interface WallBox {
  /** Is this point inside it? */
  readonly holds: (point: Vector3) => boolean;
  /** One part of a mesh baked from several — a doorway frame's post. */
  readonly bakedPart: boolean;
}

const holdsBox = (box: Box3) => (point: Vector3): boolean => box.containsPoint(point);

/** Tall and thin: what a wall is, to these probes. */
function isWallLike(box: Box3): boolean {
  const height = box.max.y - box.min.y;
  const thickness = Math.min(box.max.x - box.min.x, box.max.z - box.min.z);
  return height >= 1.4 && thickness <= 0.6;
}

/**
 * Every wall-like box on a room shell, found structurally (tall thin boxes),
 * never by name — so no probe using these can be satisfied by naming alone.
 * Shared by probes 15 (perimeter) and 18 (partition ends).
 *
 * A mesh baked from several parts (`userData.doorFrameParts`, the vertex range
 * each part occupies) is measured one part at a time, never as a whole — see
 * above. The ranges only say which vertices are one part; the box is still
 * read off the vertices that are there.
 */
function wallBoxesOf(shell: { traverse(cb: (object: unknown) => void): void }): WallBox[] {
  const wallBoxes: WallBox[] = [];
  const vertex = new Vector3();
  shell.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const parts = object.userData['doorFrameParts'] as readonly DoorFramePartRange[] | undefined;
    // The room's walls are one skin (`world/joinedWalls.ts`), whose box is the
    // whole room: asked what is inside its own drawn faces.
    if (object.name === 'hotel.wall') {
      for (const skin of skinsOf(object)) {
        const grown = skin.box.clone().expandByScalar(1e-3);
        // Within a millimetre: two skins of one room touch in a plane, and a spot on it is in neither.
        const near = [0, 1e-3, -1e-3];
        wallBoxes.push({ holds: (point) => grown.containsPoint(point) && near.some((x) => near.some((z) => insideSkin(skin, point.x + x, point.y, point.z + z))), bakedPart: false });
      }
      return;
    }
    if (parts) {
      const position = object.geometry.getAttribute('position');
      for (const part of parts) {
        const box = new Box3();
        for (let i = part.start; i < part.start + part.count; i += 1) {
          box.expandByPoint(vertex.fromBufferAttribute(position, i).applyMatrix4(object.matrixWorld));
        }
        if (isWallLike(box)) wallBoxes.push({ holds: holdsBox(box.expandByScalar(1e-4)), bakedPart: true });
      }
      return;
    }
    object.geometry.computeBoundingBox();
    const bounds = object.geometry.boundingBox;
    if (!bounds) return;
    const box = bounds.clone().applyMatrix4(object.matrixWorld);
    if (isWallLike(box)) wallBoxes.push({ holds: holdsBox(box.expandByScalar(1e-4)), bakedPart: false });
  });
  return wallBoxes;
}

/** Probe 15's own count, for the report: every perimeter sample it took… */
let perimeterSamples = 0;
/** …and how many of them only a doorway frame's post walls. */
let perimeterSamplesOnPosts = 0;

{
  hotel.hotelRoot.updateMatrixWorld(true);
  const WALL_HALF = 0.25;
  for (const room of ROOMS) {
    const shell = hotel.hotelRoot.children.find((child) => child.name === `hotel:${room.space}`);
    if (!shell) {
      problems.push(`${room.space} has no shell at all`);
      continue;
    }
    const wallBoxes = wallBoxesOf(shell);

    const sides = [
      { side: 'north' as const, along: 'x' as const, cross: -room.halfZ, out: -1 },
      { side: 'south' as const, along: 'x' as const, cross: room.halfZ, out: 1 },
      { side: 'west' as const, along: 'z' as const, cross: -room.halfX, out: -1 },
      { side: 'east' as const, along: 'z' as const, cross: room.halfX, out: 1 },
    ];
    let openings = 0;
    const spots: string[] = [];
    const point = new Vector3();
    for (const { side, along, cross, out } of sides) {
      const gap = room.gaps[side];
      // North and south own the corner columns, so their scan runs past the
      // room's half-extent; east and west butt between them and stop short.
      const reach = along === 'x' ? room.halfX + WALL_HALF - 0.05 : room.halfZ - 0.05;
      for (const fibre of [cross, cross + out * (WALL_HALF / 2)]) {
        for (let t = -reach; t <= reach; t += 0.05) {
          if (gap && t > gap[0] - 0.01 && t < gap[1] + 0.01) continue;
          point.set(
            room.originX + (along === 'x' ? t : fibre),
            1.2,
            room.originZ + (along === 'x' ? fibre : t),
          );
          perimeterSamples += 1;
          const walledBy = wallBoxes.filter(({ holds }) => holds(point));
          if (walledBy.length > 0) {
            if (walledBy.every(({ bakedPart }) => bakedPart)) perimeterSamplesOnPosts += 1;
            continue;
          }
          openings += 1;
          if (spots.length < 4) spots.push(`${side} at ${t.toFixed(2)}`);
        }
      }
    }
    if (openings > 0) {
      problems.push(
        `${room.space}'s perimeter has ${openings} unwalled sample(s) outside its doorways ` +
          `(${spots.join(', ')}…) — walls that stop short of abutting, i.e. a see-through gap`,
      );
    }
  }
}

// ------------------------- 17. the floor-decal ladder keeps its steps apart
//
// Jim, live play, 8 Aug 2026: *"Rugs etc are coplanar with floors, so they
// snap in and out and flicker due to z-buffer rounding."* The camera is
// orthographic (far = CAMERA_DISTANCE·3) and WebGL guarantees only a 16-bit
// depth buffer on the family's phones, so one depth step is ~4.1 mm along the
// view axis — ~6.7 mm of height at the 38° pitch. Any two upward faces closer
// than about two steps and overlapping in plan dither per pixel: measured on
// the pre-fix build, the garden's lawn rug sat *exactly* coplanar with its
// path rug over 5.4 m², the lobby mosaic 10 mm under every rug, the sunburst's
// own discs 8 mm apart, and the lift car's floor at exactly the room plate's
// 0.000.
//
// So: across every room, no two upward faces in the floor band (top ≤ 0.35 m)
// that overlap by more than a hand's area may sit within two depth steps of
// each other. The threshold is derived from the same constants the renderer
// uses, not invented; the fix (`DECAL_STEP` in `hotel/dressing.ts`) spaces the
// ladder at three steps, comfortably clear. Outline shells (back-side
// materials) are not faces a viewer ever sees from above and are skipped.
//
// Proven red before trusted green: 12 problem(s) on the pre-fix build — see
// the commit message for the run.
{
  const DEPTH_STEP = (CAMERA_DISTANCE * 3 - 0.1) / 65536;
  const MIN_DECAL_GAP = (2 * DEPTH_STEP) / Math.sin((CAMERA_PITCH_DEGREES * Math.PI) / 180);
  hotel.hotelRoot.updateMatrixWorld(true);
  for (const room of ROOMS) {
    const shell = hotel.hotelRoot.children.find((child) => child.name === `hotel:${room.space}`);
    if (!shell) continue;
    // Only geometry with a genuinely *flat* top can shimmer plane-on-plane:
    // spheres and cones (tufts, crystals) meet their neighbours along curves,
    // which is ordinary intersection, not a depth fight. Baked assets come in
    // as plain BufferGeometry and are kept — the lift car's floor is one.
    const FLAT_TOPPED = new Set([
      'BoxGeometry',
      'BufferGeometry',
      'CylinderGeometry',
      'ExtrudeGeometry',
      'PlaneGeometry',
      'RingGeometry',
      'ShapeGeometry',
    ]);
    const tops: { readonly what: string; readonly box: Box3; readonly mesh: Mesh }[] = [];
    shell.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      if (!FLAT_TOPPED.has(object.geometry.type)) return;
      const material = object.material as { side?: number } | { side?: number }[];
      const side = Array.isArray(material) ? material[0]?.side : material.side;
      if (side === BackSide) return; // an outline shell, never seen from above
      object.geometry.computeBoundingBox();
      const bounds = object.geometry.boundingBox;
      if (!bounds) return;
      const box = bounds.clone().applyMatrix4(object.matrixWorld);
      if (box.max.y > 0.35 || box.max.y < -0.1) return;
      if (box.max.x - box.min.x < 0.05 || box.max.z - box.min.z < 0.05) return;
      tops.push({ what: object.name || object.parent?.name || object.geometry.type, box, mesh: object });
    });
    const reported = new Set<string>();
    for (let a = 0; a < tops.length; a += 1) {
      for (let b = a + 1; b < tops.length; b += 1) {
        const one = tops[a]!;
        const two = tops[b]!;
        // Two rings of one inlay are concentric annuli: disjoint by
        // construction, coplanar by design, and only their *bounding boxes*
        // overlap (a ring's box includes its own hole).
        if (
          one.mesh.geometry.type === 'RingGeometry' &&
          two.mesh.geometry.type === 'RingGeometry' &&
          one.mesh.parent === two.mesh.parent
        ) {
          continue;
        }
        const gap = Math.abs(one.box.max.y - two.box.max.y);
        if (gap >= MIN_DECAL_GAP) continue;
        const overlapX =
          Math.min(one.box.max.x, two.box.max.x) - Math.max(one.box.min.x, two.box.min.x);
        const overlapZ =
          Math.min(one.box.max.z, two.box.max.z) - Math.max(one.box.min.z, two.box.min.z);
        if (overlapX <= 0 || overlapZ <= 0 || overlapX * overlapZ < 0.05) continue;
        const key = `${room.space}|${one.what}|${two.what}`;
        if (reported.has(key)) continue;
        reported.add(key);
        problems.push(
          `${room.space}: '${one.what}' (top ${one.box.max.y.toFixed(3)} m) and '${two.what}' ` +
            `(top ${two.box.max.y.toFixed(3)} m) overlap ${(overlapX * overlapZ).toFixed(1)} m² ` +
            `${(gap * 1000).toFixed(1)} mm apart — inside the ${(MIN_DECAL_GAP * 1000).toFixed(1)} mm ` +
            `a 16-bit depth buffer can tell apart, so they flicker`,
        );
      }
    }
  }
}

// ------------------- 18. every partition end meets a wall or is a doorway
//
// Jim, looking at the suite bedroom, 8 Aug 2026: *"The dividing walls don't
// go to the edge of the space"* — the two long SuitePartition runs declared
// `from: −9.4` while the suite's west wall stands at −11, leaving a
// free-standing 1.6 m opening at each west end that reads as a wall somebody
// forgot to finish (and whose bare end corner interrupts a slide along the
// partition face). The owner is the partition DATA: the builder cannot know
// that −9.4 "meant" the wall, so a run that should reach a wall must say so,
// and this probe holds every partition end in the hotel to it.
//
// For each declared partition, the built spans (the same `segmentsMinusGaps`
// arithmetic `partitionRoom` uses) are walked and every span end must be one
// of exactly two things: a **declared doorway jamb**, or **abutting a
// perpendicular wall** — proven against the *built* wall boxes by sampling a
// point just past the end, which must land inside some wall (outer wall or a
// crossing partition). Free air past a partition end is the bug.
{
  hotel.hotelRoot.updateMatrixWorld(true);
  const half = SUITE_DOOR_WIDTH / 2;
  const point = new Vector3();
  for (const room of ROOMS) {
    if (!room.partitions || room.partitions.length === 0) continue;
    const shell = hotel.hotelRoot.children.find((child) => child.name === `hotel:${room.space}`);
    if (!shell) continue;
    const wallBoxes = wallBoxesOf(shell);
    for (const [index, run] of room.partitions.entries()) {
      const spans = segmentsMinusGaps(
        run.from,
        run.to,
        run.doors.map((door) => [door - half, door + half] as const),
      );
      for (const [a, b] of spans) {
        if (b - a < 0.05) continue;
        for (const [end, outward] of [
          [a, -1],
          [b, 1],
        ] as const) {
          const jamb = run.doors.some(
            (door) => Math.abs(end - (door - half)) < 0.01 || Math.abs(end - (door + half)) < 0.01,
          );
          if (jamb) continue;
          // Just past the end, halfway up the partition: inside a wall, or open air.
          const t = end + outward * 0.05;
          point.set(
            room.originX + (run.along === 'x' ? t : run.at),
            1.1,
            room.originZ + (run.along === 'x' ? run.at : t),
          );
          if (wallBoxes.some(({ holds }) => holds(point))) continue;
          problems.push(
            `${room.space}: partition ${index} (along ${run.along} at ${run.at}) ends at ` +
              `${end.toFixed(2)} in open air — neither a declared doorway jamb nor abutting a ` +
              `wall, i.e. a dividing wall that stops short of the edge of the space`,
          );
        }
      }
    }
  }
}

// ------------------------------- 19. no rug runs under a wall or partition
//
// Jim, looking at the suite bedroom, 8 Aug 2026: *"The rainbow rug goes
// under the walls."* Measured cause: the hall's rainbow rug was hand-sized —
// 0.8 m core plus six 0.3 m bands is a 2.6 m radius — in a hall whose clear
// width is z ±1.5, so it ran ~1.1 m under both long partitions and surfaced
// in the bedrooms and the lounge as a sliver of someone else's rug against
// the skirting.
//
// The fix has an owner: `layout.ts`'s `clearFloorAround` derives each rug's
// available floor from the partition plan itself, so a rug *cannot* reach a
// wall and a future partition move re-fits the rugs automatically. This
// probe holds the built scene to it: every rug-family group's world box,
// against every wall box (structural, as everywhere else in this file), may
// not overlap in plan by more than a paint line.
{
  hotel.hotelRoot.updateMatrixWorld(true);
  const RUG_NAMES = ['hotel.rug', 'hotel.rug.round', 'hotel.rainbowRug', 'hotel.rainbowRing'];
  for (const room of ROOMS) {
    const shell = hotel.hotelRoot.children.find((child) => child.name === `hotel:${room.space}`);
    if (!shell) continue;
    // By name: a lawn running under the garden's rose arch is the design, not
    // a rug under a wall. Asked of the walls' own drawn skin, at chest height.
    const walls: Skin[] = [];
    shell.traverse((object) => {
      if (object instanceof Mesh && object.name === 'hotel.wall') walls.push(...skinsOf(object));
    });
    if (walls.length === 0) problems.push(`${room.space}: no 'hotel.wall' found — the rug probe is blind`);
    const rugBoxes: { readonly what: string; readonly box: Box3 }[] = [];
    shell.traverse((object) => {
      if (!RUG_NAMES.includes(object.name)) return;
      rugBoxes.push({ what: object.name, box: new Box3().setFromObject(object) });
    });
    for (const rug of rugBoxes) {
      // More than a paint line (2 cm) of it, a hand apart.
      const under: string[] = [];
      for (let x = rug.box.min.x + 0.02; x <= rug.box.max.x - 0.02; x += 0.05) {
        for (let z = rug.box.min.z + 0.02; z <= rug.box.max.z - 0.02; z += 0.05) {
          if (walls.some((wall) => insideSkin(wall, x, 1.1, z))) under.push(`(${(x - room.originX).toFixed(1)}, ${(z - room.originZ).toFixed(1)})`);
        }
      }
      if (under.length === 0) continue;
      problems.push(
        `${room.space}: a '${rug.what}' reaches ${(under.length * 0.05 ** 2).toFixed(2)} m² under a wall, first at ${under[0]} local — ` +
          `rugs must lie on their own room's clear floor (layout.ts clearFloorAround)`,
      );
    }
  }
}

// ---------------------- 20. every floor reads apart from its own walls
//
// Jim, looking at the suite, 8 Aug 2026: *"The walls and floor colours are
// too similar — hard to distinguish."* The rule, its measurement and its
// measured threshold live with the themes (`layout.ts`'s
// `relativeLuminance` / `THEME_FLOOR_CONTRAST_MIN`); this applies it to
// every room so no future theme can go cream-on-cream unnoticed. Proven red
// before trusted green: on the pre-fix palette the suite measured 0.115 and
// the breakfast room 0.009 against good readers at 0.186–0.274.
for (const room of ROOMS) {
  const wall = relativeLuminance(room.theme.wall);
  const floor = relativeLuminance(room.theme.floor);
  const delta = Math.abs(wall - floor);
  if (delta < THEME_FLOOR_CONTRAST_MIN) {
    problems.push(
      `${room.space}: wall luminance ${wall.toFixed(3)} and floor ${floor.toFixed(3)} differ by ` +
        `${delta.toFixed(3)} — under the ${THEME_FLOOR_CONTRAST_MIN} the good-reading floors set, ` +
        `so wall and floor blur together at a glance (layout.ts THEME_FLOOR_CONTRAST_MIN)`,
    );
  }
}

// ------------------- 21. every floor has a bathroom with the manners
//
// Jim, 8 Aug 2026, of the suite's own: *"Add a bathroom using the models and
// rules from the bathroom in the other big building."* Issue #272 widened
// that to every floor: *"every floor needs a bathroom with a toilet, reusing
// the castle's toilet code."* The castle's rules (`building/Toilets.ts`, from
// GAME_DESIGN.md): the pan and basin are the shared factories, using one is
// the two-beat flush-then-wash routine, and a **privacy roof** slides over
// the room while she is in it and lifts at the wash beat — on before she is
// out of sight, never able to trap her.
//
// This probe walks `hotel.bathroomRooms` — the hotel's own list, not a copy
// of it (CLAUDE.md's "one owner; everyone else asks") — so a floor that gains
// a `dress*` method without a bathroom, or loses the one it had, is a probe
// failure rather than a silent gap. The one exception is deliberate:
// `CORRIDOR` (Floor 50) has no rectangle left for a nook of its own (see
// `Hotel.dressCorridor`'s comment — the room is 8 m deep, both crystal
// clusters and the statue row already claim the east wall, and the middle is
// `marchAtSuiteDoor`'s own straight probe to the "yours" door), so this
// probe accepts the suite's bathroom, one door down the same corridor and
// answering to the same "Yours! · Floor 50" lift button, in its place. For
// every floor it checks the built result behaves like the castle's:
//  * the pan and basin are solid (place.ts registered their parts), and the
//    pan is not stood on from the nook's floor: its lid is over a step, her
//    body meets its cistern, and the nook's own lid is lower than her head;
//  * a bathroom zone exists, offers a real action, and its stand spot is
//    walkable;
//  * a player standing in the bathroom is covered by the roof, and the wash
//    beat lifts it while she is still inside.
{
  const bathroomRooms = hotel.bathroomRooms;
  // Every floor a child can actually reach with the lift must lead to a
  // bathroom — but CORRIDOR and SUITE are one floor by the lift's own
  // reckoning (both answer to "Yours! · Floor 50"), so CORRIDOR is covered
  // if SUITE has one, without needing a rectangle of its own.
  const coveredFloors = HOTEL_FLOORS.filter(
    (floor) =>
      bathroomRooms.includes(floor.room) ||
      (floor.room === CORRIDOR && bathroomRooms.includes(SUITE)),
  );
  if (coveredFloors.length < HOTEL_FLOORS.length) {
    const missing = HOTEL_FLOORS.filter((floor) => !coveredFloors.includes(floor));
    problems.push(
      `${missing.length} of ${HOTEL_FLOORS.length} hotel floors have no bathroom reachable ` +
        `from them at all: ${missing.map((floor) => floor.name).join(', ')}`,
    );
  }

  for (const room of bathroomRooms) {
    const fixtures = hotel.bathroomFixtures(room);
    if (!fixtures) {
      problems.push(`${room.space}: bathroomRooms lists it but bathroomFixtures returns nothing`);
      continue;
    }
    const { pan, basin } = fixtures;
    // Solid, asked as "is a body stood here inside something?" — a push from
    // a fitting's exact middle has no direction to go in, and the fittings
    // are several solids each now (`panParts`, `basinParts`).
    if (!blockedAt(pan.x, pan.z)) {
      problems.push(`${room.space}'s bathroom pan is not solid — a child walks straight through it`);
    }
    if (!blockedAt(basin.x, basin.z)) {
      problems.push(`${room.space}'s bathroom basin is not solid — a child walks straight through it`);
    }
    // **Not mountable, now, and by what is drawn** (PR #722): her body
    // (`PLAYER_RADIUS`, 0.62 m round) is wider than the pan's lid and meets
    // the cistern rising 0.6 m behind it, and the nook's lid (`privacyRoofSpan`)
    // is lower than her head would be on it. Asked as the physics world puts
    // a body down: from the nook's floor, within a step, her body does not
    // fit stood on the pan.
    const onPan = physics.standingSpot(HER, pan.x, 0, pan.z, 0, { people: false })?.y ?? 0;
    if (onPan > 0.05) {
      problems.push(`${room.space}'s bathroom pan stands a child on its lid (${onPan.toFixed(2)} m) from the nook's floor — under a lid lower than her head`);
    }

    hotel.attachPlayer(fallenPlayer as never);
    fallenPlayer.position.set(pan.x, 0, pan.z);
    hotel.adoptRestoredPlayer();
    const bathroomZone = hotel
      .interactZones()
      .find((zone) => zone.id === `hotel-bathroom-${room.space}`);
    if (!bathroomZone) {
      problems.push(`${room.space} offers no bathroom zone at all — nothing to tap, no routine to run`);
      continue;
    }
    if ((bathroomZone.actions?.() ?? []).length === 0) {
      problems.push(`${room.space}'s bathroom zone offers no actions — its sign can never appear`);
    }
    if (
      bathroomZone.standX !== undefined &&
      bathroomZone.standZ !== undefined &&
      blockedAt(bathroomZone.standX, bathroomZone.standZ)
    ) {
      problems.push(`${room.space}'s bathroom zone asks her to stand inside something solid`);
    }

    // The privacy roof, driven exactly as the game drives it: she stands in
    // the room, frames pass, the lid covers; the wash beat lifts it while
    // she is still there (the castle's rule, `building/Toilets.ts`).
    const roomShell = hotel.hotelRoot.children.find((child) => child.name === `hotel:${room.space}`);
    let roofGroup: { visible: boolean } | null = null;
    roomShell?.traverse((object) => {
      if (object.name === 'toilet-roof') roofGroup = object;
    });
    if (!roofGroup) {
      problems.push(`${room.space}'s bathroom has no privacy roof — the castle rule it must honour`);
      continue;
    }
    const tick = (seconds: number): void => {
      for (let i = 0; i < Math.ceil(seconds * 60); i += 1) {
        hotel.update({ dt: 1 / 60, elapsed: i / 60, input: NOTHING_PRESSED } as never);
      }
    };
    tick(1.2);
    if (!(roofGroup as { visible: boolean }).visible) {
      problems.push(
        `a child standing in ${room.space}'s bathroom is not covered by the privacy roof — ` +
          'the lid must lead her in',
      );
    }
    const useAction = (bathroomZone.actions?.() ?? [])[0];
    useAction?.run();
    tick(3.0);
    if ((roofGroup as { visible: boolean }).visible) {
      problems.push(
        `${room.space}'s privacy roof is still down after the wash beat — the lid must lift ` +
          'while she washes her hands, not trap her',
      );
    }
    // Out of the room: nothing remembered, the roof stays up.
    fallenPlayer.position.set(room.originX, 0, room.originZ);
    tick(1.0);
    if ((roofGroup as { visible: boolean }).visible) {
      problems.push(`${room.space}'s privacy roof stayed on over an empty bathroom`);
    }
  }
}

// ------------------- 22. the tower is solid from every bearing but the door
//
// Jim, playing, 9 Aug 2026: *"The hotel building is not solid. I can walk
// straight through it."* He was right, and the reason was in the old
// engine's `registerTowerCollision`: the octagon was built by trimming the
// *start* of every sector by the door's arc, so six evenly-spaced 0.32 rad
// gaps stood open round the tower and the "doorway" itself was a 1.43 rad
// hole, nearly four times the door. Since #891 the tower is solid as its
// crystals are drawn.
//
// So this walks up to the building the way a child does, from all round it:
// her own body marched at the centre from 16 m out, on 32 bearings,
// **twice** — once creeping at 5 cm and once at `PLAYER_LONGEST_STEP`, the
// longest stride the loop can hand out, because a gap you cannot walk into
// you may still be able to tunnel into on a stuttering frame.
//
// Every bearing but the doorway's own cone must be stopped outside the shell
// unless it came in **through the doorway** — judged by where the march crossed
// the facade plane, not where it ended. On seed 10 two posts and the jamb's end
// cap steer the 22.5° marches round into the door; the old end-point test read
// that as a hole 5.97 m from the centre, when the shell was closed all along.
// The doorway's cone must let her in, and the count of bearings that actually
// reach the shell is asserted too — otherwise a park that happened to fence
// the tower off with trees would pass this without ever testing the tower.
//
// Proven red before trusted green, on the pre-fix build: **19 of the 64
// marches walked inside the 6.65 m shell**, at nine distinct bearings from 23°
// to 169° off the doorway, and the closest approach was 0.00 m — the middle of
// the tower. It also trips the reach guard ("only 25 of 64 marches reached the
// shell"), because a body that walks straight through a wall never stops
// against it.
// The probe is `lib/hotelTower.mts`'s, one owner with the acceptance loop.
{
  const tower = await hotelTowerFindings({ world });
  problems.push(...tower.code);
  decisions.push(...tower.decisions);
  for (const note of tower.notes) process.stderr.write(note);
}

// -------- 23. every doorway fires on the line she walked, at any stride
//
// Jim, playing, 9 Aug 2026: *"The entry is too hard to trigger… it only
// occasionally triggers the entry if I step into exactly the right point. It
// should trigger precisely when walking through the doors but also reliably."*
//
// `checkDoorways` used to ask `bandContains(band, where she is)` once a frame.
// A door tested that way works only for as long as its band stays deeper than
// a stride — and the band's depth, the wall behind it, the sprint speed and
// the frame clamp are four numbers in four files, none of which knows the
// others exist. It now asks `bandCrossed(band, where she was, where she is)`:
// the same question a swept body asks about walls, of the same segment, so a
// door and a wall stop being two different geometry problems.
//
// This walks every portal in the hotel for real — the built park's own bands,
// her own physics body taking each step (#891), `Hotel.update` driving
// `checkDoorways` — in **both** directions, at four stride lengths, eight
// phases of the frame clock each. Every walk must arrive.
//
// The two longest strides are past what `Loop` clamps a frame to, and they are
// the point: they are here for exactly the reason
// the wall check exists — the wall code already refuses to
// take another file's clamp on trust, because the day somebody shortens a
// band, moves the wall behind it or lifts the clamp, the failure is silent and
// only on the stuttering frames. A doorway is the same geometry pointed the
// other way.
//
// Proven red before trusted green, three ways:
//
//  * `checkDoorways` put back on the point test — **9 of the 128 walks never
//    arrived**, all at the 1.85 m stride, and all three portals whose band is
//    1.2 m deep (the lobby's way out, and the suite pair both ways). A child
//    walked clean through the doorway and out the far side with the door never
//    noticing. The tower's own door survives the point test, because its band
//    is 2.05 m deep and the lobby back wall happens to stop her inside it —
//    which is the coincidence this replaces, not a reason to keep leaning on
//    it.
//  * the tower band fattened to stand 2.5 m proud of the facade — **4 false
//    entries**, so the "walking past does not fire" half is not vacuous.
//  * and, for what Jim actually felt: it is probe 22, the open shell, that
//    made the entry seem to need "exactly the right point" — you could walk in
//    beside the jambs and never touch the band at all.
{
  const plot = placedEntry('hotel');
  const facadeYaw = Math.atan2(plot.entranceX - plot.x, plot.entranceZ - plot.z);
  const alongX = Math.sin(facadeYaw);
  const alongZ = Math.cos(facadeYaw);

  /**
   * A player as `Hotel` reads one: a position, and the line she walked to it.
   * Her body is {@link marcher}: a teleport stands it where she is put, and
   * every stride is its own step, the world stepped after it.
   */
  const walker = {
    position: new Vector3(),
    previousPosition: new Vector3(),
    riding: false,
    model: { setExpression: () => {} },
    teleportTo(x: number, y: number, z: number) {
      walker.position.copy(standMarcher(x, y, z));
      walker.previousPosition.copy(walker.position);
    },
  };
  /** One frame: her body walks `(dx, dz)`, and she is where it ends. */
  const stride = (dx: number, dz: number): void => {
    walker.previousPosition.copy(walker.position);
    marcher.step(dx, dz, MAX_FRAME_DELTA);
    walker.position.copy(marcher.feet);
  };
  hotel.attachPlayer(walker as never);

  /** Frames with nobody moving — how a change of space's cooldown runs off. */
  const settle = (frames: number): void => {
    for (let frame = 0; frame < frames; frame += 1) {
      hotel.update({ dt: MAX_FRAME_DELTA, elapsed: frame / 12, input: NOTHING_PRESSED } as never);
    }
  };

  interface Portal {
    readonly what: string;
    /** Where she sets off from, and which way she walks. */
    readonly startX: number;
    readonly startZ: number;
    readonly dirX: number;
    readonly dirZ: number;
    /** The space she must end up in. */
    readonly arrive: string;
    /** True if she starts indoors — the hotel has to be told she is. */
    readonly indoors: boolean;
    /** How far she should have to walk; twice this is given up as failed. */
    readonly reach: number;
  }

  // Every walk-through portal the hotel has, both ways round. The suite pair
  // needs the key, which section 5 has already granted.
  const portals: Portal[] = [
    {
      what: "the tower's front door, from the park",
      startX: plot.x + alongX * 11,
      startZ: plot.z + alongZ * 11,
      dirX: -alongX,
      dirZ: -alongZ,
      arrive: LOBBY.space,
      indoors: false,
      reach: 6,
    },
    {
      what: 'the lobby, back out to the park',
      startX: LOBBY.originX,
      startZ: LOBBY.originZ + LOBBY.halfZ - 4,
      dirX: 0,
      dirZ: 1,
      arrive: SPACE_GARDEN,
      indoors: true,
      reach: 6,
    },
    {
      what: 'the "yours" door, into the suite',
      startX: CORRIDOR.originX + CORRIDOR.halfX - 4,
      startZ: CORRIDOR.originZ,
      dirX: 1,
      dirZ: 0,
      arrive: SUITE.space,
      indoors: true,
      reach: 6,
    },
    {
      what: 'the suite, back out to the corridor',
      startX: SUITE.originX - SUITE.halfX + 4,
      startZ: SUITE.originZ,
      dirX: -1,
      dirZ: 0,
      arrive: CORRIDOR.space,
      indoors: true,
      reach: 6,
    },
  ];

  /**
   * Put the hotel back to *she is outside*, honestly — by walking her out of
   * the lobby through its own doors, which is the only way out there is.
   * Needed because being outdoors is a fact the hotel holds, not one the
   * walker's coordinates imply, and the probe before this one left a player
   * standing in the suite.
   */
  const standInPark = (): void => {
    walker.teleportTo(LOBBY.originX, 0, LOBBY.originZ + LOBBY.halfZ - 4);
    hotel.adoptRestoredPlayer();
    settle(24);
    for (let frame = 0; frame < 60; frame += 1) {
      if (spaceAt(walker.position.x, walker.position.z) === SPACE_GARDEN) break;
      stride(0, PLAYER_LONGEST_STEP / 2);
      hotel.update({ dt: MAX_FRAME_DELTA, elapsed: frame / 12, input: NOTHING_PRESSED } as never);
    }
  };

  /** One walk at one stride and one phase. Returns the frame she arrived on. */
  const walkThrough = (portal: Portal, step: number, offset: number): number => {
    // Stand her at the start — offset back along her own path by a fraction of
    // a stride, so the samples land at every phase relative to the doorway.
    const x = portal.startX - portal.dirX * offset;
    const z = portal.startZ - portal.dirZ * offset;
    if (!portal.indoors) standInPark();
    walker.teleportTo(x, 0, z);
    if (portal.indoors) hotel.adoptRestoredPlayer();
    settle(24);
    walker.teleportTo(x, 0, z);

    const frames = Math.ceil((portal.reach * 2 + offset) / step) + 4;
    for (let frame = 0; frame < frames; frame += 1) {
      stride(portal.dirX * step, portal.dirZ * step);
      hotel.update({ dt: MAX_FRAME_DELTA, elapsed: frame / 12, input: NOTHING_PRESSED } as never);
      if (spaceAt(walker.position.x, walker.position.z) === portal.arrive) return frame;
    }
    return -1;
  };

  const PHASES = 8;
  const strides = [0.05, PLAYER_LONGEST_STEP / 2, PLAYER_LONGEST_STEP, PLAYER_LONGEST_STEP * 2];
  let walks = 0;
  let missed = 0;
  for (const portal of portals) {
    for (const step of strides) {
      for (let phase = 0; phase < PHASES; phase += 1) {
        walks += 1;
        if (walkThrough(portal, step, (phase / PHASES) * step) < 0) {
          missed += 1;
          problems.push(
            `walking through ${portal.what} in ${step.toFixed(2)} m strides (phase ` +
              `${phase}/${PHASES}) never arrived — the doorway did not notice her going ` +
              `through it (world/tapSpacing.ts bandCrossed, Hotel.checkDoorways)`,
          );
        }
      }
    }
  }

  // …and walking *past* the tower's facade, parallel to it, must not fire.
  // Eight passes at 1 m spacings out from the shell, both ways, at a full
  // stride: a swept test that fired on these would open the hotel every time
  // she walked round the outside of it.
  let falseEntries = 0;
  for (let out = 1; out <= 8; out += 1) {
    for (const direction of [1, -1]) {
      const from = TOWER_FACADE_ALONG + out;
      standInPark();
      // Start 14 m off to one side and walk *across* the doorway's axis, so
      // every pass genuinely goes past the front of the building.
      walker.teleportTo(
        plot.x + alongX * from + alongZ * 14 * direction,
        0,
        plot.z + alongZ * from - alongX * 14 * direction,
      );
      settle(24);
      let entered = false;
      for (let frame = 0; frame < 40 && !entered; frame += 1) {
        stride(-alongZ * PLAYER_LONGEST_STEP * direction, alongX * PLAYER_LONGEST_STEP * direction);
        hotel.update({ dt: MAX_FRAME_DELTA, elapsed: frame / 12, input: NOTHING_PRESSED } as never);
        entered = spaceAt(walker.position.x, walker.position.z) === LOBBY.space;
      }
      if (entered) {
        falseEntries += 1;
        problems.push(
          `walking past the hotel facade ${out} m clear of it, parallel to the doors, entered ` +
            `the lobby — the door fires on somebody who never went through it`,
        );
      }
    }
  }

  console.log(
    `check:hotel — ${walks} walk-throughs of ${portals.length} portals across ` +
      `${strides.length} stride lengths: ${missed} never arrived; ${falseEntries} false entries ` +
      `from walking past the facade.`,
  );
}

// ------------- 24. a room with windows can actually be looked out of
//
// **Built is not offered.** Probe 4 counts panes and probe 8 checks where the
// camera would fly to; between them a room can have all its glass, a vantage
// worked out for it, and no way for a child to ask. That is what happened to
// the lobby: its west wall carries the "Look out" zone, the zone is created
// every frame, its stand spot is clear floor — and `y` is the midpoint of the
// glass, which for a grand room's 1.2–3.6 m glazing is 2.4 m. Every selection
// path drops a zone more than `ZONE_HEIGHT_TOLERANCE` (2.2 m) from the
// player's own `y`, so from the lobby floor at 0 the verb could never appear,
// at any spot in the room. 19 sampled spots along the west wall offered
// nothing but "🏨 Lobby".
//
// So this asks the question the child asks: **standing where the game says to
// stand, on the floor she is on, does `pickInteractZone` hand back the
// window?** It uses the game's own picker rather than re-deriving the rule,
// so it cannot agree with a stale copy of the tolerance.
{
  for (const room of ROOMS) {
    const lookable = (['north', 'west'] as const).filter((side) => {
      const wall = room.windows?.[side];
      return wall && wall.at.length > 0 && wall.lookZone !== false;
    });
    if (lookable.length === 0) continue;
    // **Stand her in the room and tell the hotel so.** Probe 23 walks her out
    // of the building past the facade, which leaves `Hotel.inside` false and
    // `interactZones()` returning nothing at all — this probe used to read
    // that as "the room offers no window" for all six rooms. Ask the public
    // seam rather than inherit whatever the last probe left behind.
    // **Take the player back, and stand her in the room.** Probes 22 and 23
    // attach a `walker` of their own and march it at the building from
    // outside, so by the time this runs the hotel's player is somebody else
    // standing in the park and `interactZones()` returns nothing at all —
    // which this probe read as "no window zone" for all six rooms.
    hotel.attachPlayer(fallenPlayer as never);
    fallenPlayer.position.set(room.originX, 0, room.originZ);
    hotel.adoptRestoredPlayer();
    const zones = hotel.interactZones();
    const windows = zones.filter((zone) => zone.id.startsWith(`hotel-window-${room.space}`));
    if (windows.length === 0) {
      problems.push(
        `${room.space} declares ${lookable.length} lookable window wall(s) and offers no ` +
          `"Look out" zone at all`,
      );
      continue;
    }
    // At least one of them must be selectable from where she actually ends
    // up. The stand spot is where her body really fits nearest it first
    // (`Physics.standingSpot`), because that is where the walk leaves her: a
    // spot nudged a couple of centimetres by a skirting is not a broken stand
    // spot, and demanding a pixel-perfect one failed two rooms whose verb
    // works perfectly well in the game.
    const standing = (zone: (typeof windows)[number]): { x: number; z: number } => {
      const x = zone.standX ?? zone.x;
      const z = zone.standZ ?? zone.z;
      const spot = physics.standingSpot(HER, x, 0, z, 0.5, { people: false }, 0.05);
      return spot ? { x: spot.x, z: spot.z } : { x, z };
    };
    const usable = windows.some((zone) => {
      const at = standing(zone);
      return pickInteractZone(zones, at.x, 0, at.z)?.id === zone.id;
    });
    if (!usable) {
      const shown = windows
        .map((zone) => {
          const at = standing(zone);
          const picked = pickInteractZone(zones, at.x, 0, at.z);
          return (
            `${zone.id} at y=${zone.y.toFixed(2)} m ` +
            `(picker returns ${picked ? picked.id : 'nothing'})`
          );
        })
        .join('; ');
      problems.push(
        `${room.space} has windows but no child standing on its floor can ever be offered ` +
          `"Look outside!" — ${shown}. A zone further than ZONE_HEIGHT_TOLERANCE ` +
          `(${ZONE_HEIGHT_TOLERANCE} m) from her own y is dropped by every selection path`,
      );
    }
  }
}

let occlusionReport = 'occlusion not measured';

// ------------- 25. a child can see herself anywhere in the lobby
//
// **The headline feature led somewhere she could not see herself.** The
// gallery deck is 4.8 m deep and 26 m wide at 5.44 m; at the camera's 38°
// that hid roughly the northern 10 m of a 24.8 m room, and QA walking under
// the arch saw only her pet's head and a sliver of hat. Nothing in the hotel
// had ever faded anything.
//
// `Hotel.updateOverhangCutaway` ghosts the overhang using
// `mezzanineHidesPoint`, which is arithmetic. This probe does **not** re-run
// that arithmetic — it casts a real ray at the **built meshes**, along the
// rig's own view direction, from three heights up her body, exactly the way
// `check:statue-occlusion` does. So the fade's answer and the geometry's
// answer are two independent questions, and the probe fails if the real room
// hides her anywhere the fade would not have fired.
{
  const plan = LOBBY.mezzanine;
  const lobbyShell = hotel.hotelRoot.children.find(
    (child) => child.name === `hotel:${LOBBY.space}`,
  );
  if (!plan || !lobbyShell) {
    problems.push('the lobby has no mezzanine or no shell to measure occlusion against');
  } else {
    hotel.hotelRoot.updateMatrixWorld(true);
    const overhang = lobbyShell.children.find(
      (child) => child.name === 'hotel:lobby/overhang',
    );
    if (!overhang) {
      problems.push(
        'the lobby has no overhang group — nothing can be faded, so a child under the ' +
          'gallery is drawn behind 4.8 m of deck',
      );
    } else {
      const eye = cameraOffset(
        (CAMERA_YAW_DEGREES * Math.PI) / 180,
        (CAMERA_PITCH_DEGREES * Math.PI) / 180,
        CAMERA_DISTANCE,
      );
      const toCamera = new Vector3(eye.x, eye.y, eye.z).normalize();
      const meshes: Object3D[] = [];
      overhang.traverse((node) => {
        if ((node as Mesh).isMesh === true) meshes.push(node);
      });
      const ray = new Raycaster();
      ray.far = 400;
      const PLAYER_HEIGHT = 2.12;
      let sampled = 0;
      let hiddenNotFaded = 0;
      const worst: string[] = [];
      // Every spot on the lobby floor a child can actually stand.
      for (let lx = -LOBBY.halfX + 1; lx <= LOBBY.halfX - 1; lx += 0.5) {
        for (let lz = -LOBBY.halfZ + 1; lz <= LOBBY.halfZ - 1; lz += 0.5) {
          const x = LOBBY.originX + lx;
          const z = LOBBY.originZ + lz;
          if (Math.abs(floorAt(x, z, 0.3)) > 0.05) continue;
          if (blockedAt(x, z)) continue;
          sampled += 1;
          let hidden = false;
          for (const fraction of [1, 0.75, 0.5]) {
            ray.set(new Vector3(x, PLAYER_HEIGHT * fraction, z), toCamera);
            if (ray.intersectObjects(meshes, false).length > 0) {
              hidden = true;
              break;
            }
          }
          if (!hidden) continue;
          // The room really does hide her here. The fade must know it.
          const fades = [1, 0.75, 0.5].some((fraction) =>
            mezzanineHidesPoint(plan, lx, PLAYER_HEIGHT * fraction, lz),
          );
          if (!fades) {
            hiddenNotFaded += 1;
            if (worst.length < 6) worst.push(`(${lx.toFixed(1)}, ${lz.toFixed(1)})`);
          }
        }
      }
      if (sampled === 0) {
        problems.push('no standable lobby floor was sampled for occlusion — the probe is blind');
      }
      if (hiddenNotFaded > 0) {
        problems.push(
          `${hiddenNotFaded} of ${sampled} standable lobby spots hide the player behind the ` +
            `overhang with nothing fading it — she is invisible at ${worst.join(', ')}` +
            `${hiddenNotFaded > worst.length ? ' and more' : ''}`,
        );
      }
      occlusionReport =
        `${sampled} standable lobby spots, ${hiddenNotFaded} where the overhang hides her ` +
        `unfaded`;
    }
  }
}

// -------------- 26. every doorway leaves a real stride of floor past it

// Jim, 18 Aug 2026, on `/hotel-suite`: *"is this a joke? … dumb furniture
// clearly still in the way … non-functional by any degree."* The lounge
// sofa's own placement comment had claimed a clean 0.28 m margin from the
// doorway — true, and useless: `HotelProps.assertDoorwaysClear` (issue #273)
// only ever asked whether a footprint overlapped a thin band hugging the
// wall, sized to keep the *opening* clear. Nothing asked whether a body could
// take a single stride past that band before meeting something solid, so a
// sofa parked just past the band still choked most of the doorway's own
// width — `layout.ts`'s `DOORWAY_THROUGH_DEPTH` is the fix for that gap.
//
// This probe asks that question directly, and **independently of the
// geometry `isClearOfDoorways` checks** — CLAUDE.md's "a check can pass
// without checking anything" the other way round: a bug in the zone math
// itself (exactly what shipped here — a zone too shallow to matter) cannot
// blind a check built from different first principles. It reads the same
// `HotelRoom.gaps`/`.partitions` data `doorwayClearanceZones` is built from,
// but never calls that function: instead it marches her own body (#891) at
// the real physics world, from outside, across several bearings spanning
// each doorway's width, both directions, and asserts she can clear a full
// `DOORWAY_THROUGH_DEPTH` past the wall plane from every one of them — the
// same "probe it from outside, from many bearings" standard the hotel-shell
// bug (9 Aug 2026) forced on the tower's own front door (probe 22).
//
// Proven red first: run this against the pre-fix suite (sofa at z = 3.9,
// TV at `FLOOR_Z + 0.4`) and it reports both doorways short by 0.4–0.6 m.

interface DoorwayCrossing {
  readonly room: string;
  readonly throughAxis: 'x' | 'z';
  /** World coordinate of the wall plane, along `throughAxis`. */
  readonly wallPos: number;
  /** World coordinate of the doorway's own centre, along the other axis. */
  readonly alongCenter: number;
  readonly alongHalfWidth: number;
  /**
   * The gap is a **lift alcove's** (`room.liftZ`): its sliding leaves are
   * shut whenever she can walk up to them, and part only once she is drawn in
   * with her body out of the world (`HotelLift`). Nobody walks through it.
   */
  readonly lift: boolean;
}

/**
 * Every doorway a body can walk through in `room` — outer wall gaps and
 * partition doors alike — as a crossing a probe can be marched at. Kept
 * deliberately separate from `layout.ts`'s `doorwayClearanceZones`: both read
 * `HotelRoom.gaps`/`.partitions`, but this one never calls that function, so
 * a mistake in *its* geometry cannot also be baked into the thing checking
 * it (the same reasoning `park-harness.mts`'s inert `iris` documents for why
 * a headless check has to drive the real thing, not a description of it).
 */
function doorwayCrossings(room: HotelRoom): DoorwayCrossing[] {
  const crossings: DoorwayCrossing[] = [];
  for (const side of ['north', 'south', 'east', 'west'] as const) {
    const gap = room.gaps[side];
    if (!gap) continue;
    const [from, to] = gap;
    if (side === 'north' || side === 'south') {
      crossings.push({
        room: room.space,
        throughAxis: 'z',
        wallPos: room.originZ + (side === 'north' ? -room.halfZ : room.halfZ),
        alongCenter: room.originX + (from + to) / 2,
        alongHalfWidth: (to - from) / 2,
        lift: false,
      });
    } else {
      crossings.push({
        room: room.space,
        throughAxis: 'x',
        wallPos: room.originX + (side === 'west' ? -room.halfX : room.halfX),
        alongCenter: room.originZ + (from + to) / 2,
        alongHalfWidth: (to - from) / 2,
        lift: side === 'west' && room.liftZ !== null,
      });
    }
  }
  for (const run of room.partitions ?? []) {
    const doorHalf = SUITE_DOOR_WIDTH / 2;
    for (const at of run.doors) {
      crossings.push(
        run.along === 'x'
          ? {
              room: room.space,
              throughAxis: 'z',
              wallPos: room.originZ + run.at,
              alongCenter: room.originX + at,
              alongHalfWidth: doorHalf,
              lift: false,
            }
          : {
              room: room.space,
              throughAxis: 'x',
              wallPos: room.originX + run.at,
              alongCenter: room.originZ + at,
              alongHalfWidth: doorHalf,
              lift: false,
            },
      );
    }
  }
  return crossings;
}

/** How far before the wall plane each march starts. */
const CROSSING_APPROACH = 1.0;
// Exactly what `DOORWAY_THROUGH_DEPTH` promises a *body*, not a point: the
// zone keeps every solid footprint's near edge at least `clearance +
// DOORWAY_THROUGH_DEPTH` from the wall, and `clearance` is `PLAYER_RADIUS`
// itself (`place.ts`'s `DOORWAY_CLEARANCE`) — so a body's own centre,
// stopped `PLAYER_RADIUS` short of whatever it meets, can always reach
// `(clearance + DOORWAY_THROUGH_DEPTH) − PLAYER_RADIUS` = `DOORWAY_THROUGH_DEPTH`
// past the wall. Asking for more here would be asking this probe to prove a
// promise the zone never made; asking for less would let furniture creep
// back to where `assertDoorwaysClear` alone already missed it once.
const CROSSING_TARGET = DOORWAY_THROUGH_DEPTH;
const CROSSING_STEP = 0.03;
/** Samples across a doorway's width, inset so a bearing is never aimed at a jamb. */
const CROSSING_BEARINGS = 5;

/**
 * The shortest approach a march may start at instead of
 * {@link CROSSING_APPROACH}: an outer doorway's far side is the void past the
 * room, with only the floor slab's 0.6 m lip to stand on, so a march from out
 * there starts on the lip.
 */
const CROSSING_LIP_APPROACH = 0.4;
/** Marches whose start had no floor to stand her on at either approach — said aloud, never counted as a pass. */
let crossingsUnstood = 0;

/**
 * Marches her body through one doorway crossing, from `sign`'s side, at
 * `offset` from the doorway's own centre. Returns how far past the wall plane
 * she actually got (negative if she never reached it at all), or `null` if
 * there is no floor on that side to start her on.
 */
function marchCrossing(crossing: DoorwayCrossing, sign: 1 | -1, offset: number): number | null {
  const along = crossing.alongCenter + offset;
  const at = (approach: number): { x: number; z: number } =>
    crossing.throughAxis === 'z'
      ? { x: along, z: crossing.wallPos - sign * approach }
      : { x: crossing.wallPos - sign * approach, z: along };
  const approach = [CROSSING_APPROACH, CROSSING_LIP_APPROACH].find((distance) => {
    const start = at(distance);
    return standsAt(physics, start.x, 0, start.z, 0.1);
  });
  if (approach === undefined) return null;
  const start = at(approach);
  const through = at(approach - 10);
  const end = walker.march({ x: start.x, y: 0, z: start.z }, through, CROSSING_STEP, approach + CROSSING_TARGET + 0.3);
  const reachedAt = crossing.throughAxis === 'z' ? end.z : end.x;
  const reached = (reachedAt - crossing.wallPos) * sign;
  if (reached < CROSSING_TARGET - 0.1) {
    // She walks in the +sign direction along the through axis.
    lastStoppedBy = `stopped against ${stoppedBy(walker, crossing.throughAxis === 'x' ? sign : 0, crossing.throughAxis === 'z' ? sign : 0)} at y ${end.y.toFixed(2)}`;
  }
  return reached;
}
let lastStoppedBy = '';

let crossingsChecked = 0;
const crossingFailures: string[] = [];
/** The lift gaps, marched at from inside the room: they are shut, and must stay shut to her body. */
const liftCrossings: { crossing: DoorwayCrossing; sign: 1 | -1; offset: number; reached: number }[] = [];
for (const room of ROOMS) {
  for (const crossing of doorwayCrossings(room)) {
    const usable = crossing.alongHalfWidth - PLAYER_RADIUS;
    const offsets =
      usable <= 0
        ? [0]
        : Array.from({ length: CROSSING_BEARINGS }, (_, i) =>
            usable * (-1 + (2 * i) / (CROSSING_BEARINGS - 1)),
          );
    for (const sign of [1, -1] as const) {
      for (const offset of offsets) {
        const reached = marchCrossing(crossing, sign, offset);
        if (reached === null) {
          crossingsUnstood += 1;
          continue;
        }
        if (crossing.lift) {
          // A lift's doors are shut to her (the car is drawn round her by the
          // portal, never walked into): judged below, not as a doorway.
          liftCrossings.push({ crossing, sign, offset, reached });
          continue;
        }
        crossingsChecked += 1;
        if (reached < CROSSING_TARGET - 0.1) {
          crossingFailures.push(
            `${crossing.room} doorway at ${crossing.throughAxis}=${crossing.wallPos.toFixed(2)} ` +
              `(along ${crossing.alongCenter.toFixed(2)}, offset ${offset.toFixed(2)}, ` +
              `${sign > 0 ? '+' : '-'}${crossing.throughAxis}): a player-sized march only reached ` +
              `${reached.toFixed(2)} m past the wall, short of the ${CROSSING_TARGET.toFixed(2)} m a ` +
              `real stride needs (${lastStoppedBy})`,
          );
        }
      }
    }
  }
}
// **The lifts' doors are shut, and hold her.** A walk at a lift alcove from
// inside its room must stop at the leaves or the architrave, short of the
// wall plane — she is only ever in the car by the portal's own doing. Control:
// with the leaves switched off the same lanes must get past the plane, or the
// leaves are not what holds them and this says nothing about them.
{
  const leaves: Collider[] = [];
  physics.world.forEachCollider((c) => {
    if (physics.infoOf(c)?.what === 'hotel lift door') leaves.push(c);
  });
  const through = liftCrossings.filter((l) => l.reached > 0).length;
  for (const l of liftCrossings) {
    if (l.reached > 0) {
      crossingFailures.push(
        `${l.crossing.room} lift at ${l.crossing.throughAxis}=${l.crossing.wallPos.toFixed(2)} (offset ${l.offset.toFixed(2)}): her body walked ${l.reached.toFixed(2)} m past the wall plane into the lift car through its shut doors`,
      );
    }
  }
  let controlThrough = 0;
  for (const c of leaves) c.setEnabled(false);
  physics.stepWorld();
  try {
    for (const l of liftCrossings) {
      const again = marchCrossing(l.crossing, l.sign, l.offset);
      if (again !== null && again > 0) controlThrough += 1;
    }
  } finally {
    for (const c of leaves) c.setEnabled(true);
    physics.stepWorld();
  }
  if (liftCrossings.length === 0 || leaves.length === 0) {
    problems.push(`ASSERTS NOTHING: ${liftCrossings.length} lift gap march(es), ${leaves.length} lift door solid(s) — the shut-doors clause measured no lift`);
  } else if (controlThrough === 0) {
    problems.push(
      `CONTROL FAILED: with the ${leaves.length} lift door solids switched off, none of ${liftCrossings.length} lanes at the lifts got past the wall plane — the leaves are not what holds her, so "shut" is unmeasured`,
    );
  }
  process.stderr.write(
    `[hotel lifts] ${liftCrossings.length} lane(s) at ${leaves.length / 2} lift door pair(s): ${through} got past the wall plane with the doors shut; control, doors off: ${controlThrough} did\n`,
  );
}
if (crossingsChecked === 0) {
  problems.push('no doorway crossings were built to march at — the probe is blind');
}
process.stderr.write(
  `[hotel doorways] ${crossingsChecked} doorway crossing march(es) measured; ${crossingsUnstood} not marched — ` +
    `no floor to start her on at ${CROSSING_APPROACH} or ${CROSSING_LIP_APPROACH} m out (the void past an outer doorway)\n`,
);
if (crossingFailures.length > 0) {
  // One line per doorway/bearing would drown the report in near-duplicates
  // (five bearings times two directions per doorway); name the doorways,
  // not every bearing that failed at each one.
  const byDoorway = new Set(
    crossingFailures.map((line) => line.slice(0, line.indexOf(':'))),
  );
  problems.push(
    `${crossingFailures.length}/${crossingsChecked} doorway crossing march(es) fell short across ` +
      `${byDoorway.size} doorway(s): ${[...byDoorway].join('; ')}. First: ${crossingFailures[0]}`,
  );
}

// -------------- 27. no piece of furniture sits inside a wall's solid band

// PR #281 review, 18 Aug 2026: the breakfast bathroom's new west partition
// wall overlapped a pre-existing chair at table b1-d by 0.324 m — a real
// child-visible bug (CLAUDE.md's "anything that looks solid must be solid"),
// invisible to every check that ran green. `mustBeSolid`'s "is this one
// chair solid" probe (2/3, above) only ever asks about b1-a; `check:tap-spacing`
// measures interaction zones, not physical footprints. Nothing anywhere asked
// whether one piece of registered hotel furniture physically overlaps a wall,
// so a partition move that happened to graze a chair could only ever be found
// by a reviewer doing the arithmetic by hand — exactly the "check that can't
// fail" gap CLAUDE.md warns about, just never written down as a probe.
//
// **General, not the one instance.** Every round footprint `HotelProps.place`
// made as a real solid — chairs, tables,
// columns, statues, planters, plinths, bedside tables, pet plinths, the lot —
// against every wall the physics world holds there (a room's own outer
// walls and every partition). A wall's *end* can be a rounded cap rather
// than a flat face — the shape that made the b1-d chair's overlap live at a
// partition's corner rather than along either wall's own face, which is
// exactly why the review had to trace it by hand instead of eyeballing a
// wall's straight run. Asking the physics world the real question means
// this probe cannot disagree with what a child's own body would meet.
//
// Scoped to each room by distance from its own origin (`HOTEL_PLAY_RADIUS`,
// the same leash the room's own play boundary already uses) rather than by
// object identity — no collider carries a tag saying which room built it, and
// "is this near this room" is the honest question, not a guess at which prop
// belongs to which list. Rectangular footprints (`addRectangle`, a counter, a
// sofa) are wall-shaped themselves and are deliberately out of scope — the
// reviewer's own suggested shape for this check ("any registered circle
// collider vs any wall collider") is what is implemented here.
//
// Running this exhaustively found more than the one instance: eight
// pre-existing pairs (four lobby crystal clusters/columns against the outer
// wall and a reception-area wall, two suite pieces against a partition and
// the north wall) also register a few centimetres of overlap — and diffing
// against the state of the tree *before* this task's own fix confirms they
// are unchanged by it (same eight, same numbers, on both sides of the b1-d
// fix). Two different severities live inside "overlap", and this probe tells
// them apart the same way the review itself described the real bug — not by
// how much the disc's *edge* pokes in, but by whether the disc's own **centre**
// ends up inside the wall's solid band at all:
//
//  * b1-d's chair: centre 0.226 m from the wall's own line, **inside** its
//    0.25 m half-thickness by 0.024 m — the wall's line passes through the
//    chair's own middle, which is the "roughly half the chair is embedded"
//    the review described, and can only happen when a piece of furniture is
//    placed too close to a wall it was never checked against.
//  * The eight pre-existing pairs: every one has its centre 0.5–0.7 m clear
//    of its wall's line — comfortably outside the half-thickness band — and
//    only the *outer edge* of an oversized, deliberately generic collider
//    (`Hotel.placeProps`'s scatter-prop default, `radius: 0.6`, shared by
//    every crystal/planter regardless of its own visual size — never sized
//    down to the individual model) grazes a few centimetres past the wall's
//    face. Nothing here is a hole a body can walk through, and the mesh
//    itself was never near the wall to begin with.
//
// A **centre** inside a wall's own band is a hard failure — a piece of
// furniture placed there was never checked against the wall at all, which is
// this probe's whole reason to exist. A grazed **edge**, centre still clear,
// is reported as a warning (this file's `check:tap-spacing` sibling already
// has exactly this two-tier pattern for its own "harmless ambiguity" case) —
// visible for a future pass on the scatter-prop radius, but not a reason to
// block a PR that never touched it.
//
// Proven red before trusted green: run against the pre-fix `BREAKFAST.partitions`
// (west wall at local x=8.6, z 5.8–11.3) and this probe reports the breakfast
// room's chair with its centre 0.024 m inside the wall's own band — the exact
// number the review measured by hand.
//
// **Furniture solid as drawn is furniture too, whatever its shape** (#832,
// PR #870's review). A prop registered from its meshes (`HotelProps`'
// `drawn`) is a box, a stack of turned boxes, or
// a round solid of no length — so read as
// circles and walls, the bedside tables dropped out of the furniture
// (3018 pairs → 2846 on seed 5) and their lamp stems became walls, with no
// word said. So the probe reads every solid by kind ({@link HOTEL_SOLID_KINDS}):
// a drawn furniture kind is measured at every shape, its capsules are never
// walls, and **a kind near the rooms that is in none of the lists fails the
// probe**, so the next kind moved onto its drawing is classified rather than
// lost. A drawn solid's edge overlap is the deepest any point of its
// footprint (sampled every {@link DRAWN_EDGE_STEP}) goes into the wall's band;
// a circle keeps the exact arithmetic above. Proven red by moving the suite's
// first bedside table 1.2 m east, onto the partition beside it (local
// x = -8.0): its box, its stem and both its crystal's tiers report their
// centre inside the partition's band, and nothing else does.

// **Since #891, asked of the physics world**: the furniture is every solid
// a prop was made as (`Hotel.propSolids`, any shape — not only the old
// circles), plus the rose arch; the walls are every solid of the
// {@link HOTEL_SOLID_KINDS} walls; a centre is embedded when the middle of
// the furniture's own bounds is inside a wall solid (`containsPoint`), and an
// edge grazes when the two solids interpenetrate (`contactCollider`'s
// negative distance) by more than the tolerance. Every solid near the rooms
// is classified by what it says it is, and one in none of the lists fails.

/** How far inside a wall a furniture solid's *centre* may sit before this probe calls it embedded. */
const FURNITURE_CENTRE_TOLERANCE = 0.005;
/** How far a furniture solid may interpenetrate a wall (centre still clear) before it is even worth a warning. */
const FURNITURE_EDGE_TOLERANCE = 0.02;

/**
 * **Every kind of solid near the hotel's rooms, and what probe 27 makes of
 * it** — by what each says it is (`Physics.infoOf`). Every prop solid is
 * furniture whatever it is called (`Hotel.propSolids`).
 */
const HOTEL_SOLID_KINDS = {
  /** Walls: every solid of these is measured against. */
  walls: ['hotel wall', 'hotel partition', 'hotel stair flank', 'hotel balustrade', 'hotel balustrade newel', 'suite door (locked)'],
  /** Furniture that is not a prop solid: built by its own room, stood on the floor like one. */
  furniture: ['hotel rose arch'],
  /** Neither, and why. */
  neither: {
    'door frame': "a doorway's jambs: part of the wall the doorway is cut in, not a thing stood against it",
    'toilet privacy roof': "a cubicle's roof, stood on the cubicle's own walls over a guest's head, not on the floor",
    'hotel floor': 'the floor everything stands on',
    'hotel gallery deck': 'a floor: the gallery everything up there stands on',
    'hotel landing': 'a floor: the landing',
    'hotel landing nosing': "the landing slab's own edge moulding, part of the floor",
    'hotel stair': 'the treads: a floor that climbs',
    'hotel lift car': "the lift's car, a little room of its own in the alcove",
    'hotel lift frame': 'the architrave the lift doors slide in, cut in the wall',
    'hotel lift door': 'the lift doors, which slide in their own frame',
    [WARDROBE_KIND]: "her wardrobe's own two doors, hung on its case, which is a prop solid and measured as one: probe 35 turns them",
    // Each room's ceiling (`ceilings.ts`, Jim 10 Dec 2026): over every wall top and every prop, never stood against.
    ...Object.fromEntries(ROOMS.map((room) => [ceilingName(room.space), "the room's ceiling: nobody draws it; it stands over every wall top and every prop in the room (ceilings.ts)"])),
  } as Readonly<Record<string, string>>,
} as const;

let furnitureWallPairsChecked = 0;
let furnitureWallUnmeasured = 0;
const furnitureWallEmbeds: string[] = [];
const furnitureWallGrazes: string[] = [];
const unclassifiedHotelKinds = new Set<string>();
const furnitureCounted = { props: 0, other: 0, neither: new Map<string, number>() };
{
  const propColliders = new Set(hotel.propSolids.map(({ solid }) => solid.collider).filter((collider) => collider !== null));
  interface Placed {
    readonly what: string;
    readonly collider: NonNullable<(typeof hotel.propSolids)[number]['solid']['collider']>;
    readonly bounds: Box3;
  }
  const byRoom = new Map<HotelRoom, { walls: Placed[]; furniture: Placed[] }>(ROOMS.map((room) => [room, { walls: [], furniture: [] }]));
  const middle = new Vector3();
  physics.world.forEachCollider((collider) => {
    const info = physics.infoOf(collider);
    if (!info || info.owner !== 'hotel') return;
    const bounds = colliderBounds(collider);
    if (!bounds) return;
    bounds.getCenter(middle);
    const room = ROOMS.find((r) => Math.hypot(middle.x - r.originX, middle.z - r.originZ) < HOTEL_PLAY_RADIUS);
    if (!room) return;
    const lists = byRoom.get(room)!;
    const placed = { what: info.what, collider, bounds };
    if (propColliders.has(collider)) {
      lists.furniture.push(placed);
      furnitureCounted.props += 1;
    } else if ((HOTEL_SOLID_KINDS.furniture as readonly string[]).includes(info.what)) {
      lists.furniture.push(placed);
      furnitureCounted.other += 1;
    } else if ((HOTEL_SOLID_KINDS.walls as readonly string[]).includes(info.what)) {
      lists.walls.push(placed);
    } else if (info.what in HOTEL_SOLID_KINDS.neither) {
      furnitureCounted.neither.set(info.what, (furnitureCounted.neither.get(info.what) ?? 0) + 1);
    } else {
      unclassifiedHotelKinds.add(info.what);
    }
  });

  for (const room of ROOMS) {
    const { walls, furniture } = byRoom.get(room)!;
    for (const piece of furniture) {
      const centre = piece.bounds.getCenter(new Vector3());
      for (const wall of walls) {
        // Far apart in plan by more than a hand: they cannot touch.
        if (!piece.bounds.clone().expandByScalar(0.1).intersectsBox(wall.bounds)) continue;
        furnitureWallPairsChecked += 1;
        const where =
          `${room.space}: '${piece.what}' at local (${(centre.x - room.originX).toFixed(2)}, ` +
          `${(centre.z - room.originZ).toFixed(2)}) vs the '${wall.what}' at local ` +
          `(${((wall.bounds.min.x + wall.bounds.max.x) / 2 - room.originX).toFixed(2)}, ${((wall.bounds.min.z + wall.bounds.max.z) / 2 - room.originZ).toFixed(2)})`;
        // Its middle, at a height inside both: over its own foot, under the wall's top.
        const y = Math.min(piece.bounds.min.y + 0.3, wall.bounds.max.y - 0.05);  // flat-ok: a prop's and a wall's own bounds in a room's flat plate off the planet
        const inside = [0, 1, 2, 3].some((k) => {
          const angle = (k * Math.PI) / 2;
          return wall.collider.containsPoint({ x: centre.x + Math.cos(angle) * FURNITURE_CENTRE_TOLERANCE, y, z: centre.z + Math.sin(angle) * FURNITURE_CENTRE_TOLERANCE });
        });
        if (inside) {
          furnitureWallEmbeds.push(`${where}: its centre is inside the wall`);
          continue;
        }
        let contact: { distance: number } | null = null;
        try {
          contact = piece.collider.contactCollider(wall.collider, FURNITURE_EDGE_TOLERANCE);
        } catch {
          furnitureWallUnmeasured += 1;
          continue;
        }
        if (contact && -contact.distance > FURNITURE_EDGE_TOLERANCE) {
          furnitureWallGrazes.push(`${where}: edge overlaps by ${(-contact.distance).toFixed(3)} m, centre clear`);
        }
      }
    }
  }
}
if (furnitureWallPairsChecked === 0) {
  problems.push('no furniture-vs-wall pairs were checked in the hotel — the probe is blind');
}
if (furnitureWallEmbeds.length > 0) {
  problems.push(
    `${furnitureWallEmbeds.length}/${furnitureWallPairsChecked} furniture-vs-wall pair(s) have a ` +
      `furniture centre embedded inside the wall: ${furnitureWallEmbeds.join('; ')}`,
  );
}
if (unclassifiedHotelKinds.size > 0) {
  problems.push(
    `probe 27 met ${unclassifiedHotelKinds.size} kind(s) of solid near the hotel's rooms it does not know: ${[...unclassifiedHotelKinds].join(', ')} — ` +
      `say in HOTEL_SOLID_KINDS whether each is a wall, furniture, or neither and why, or it is measured as nothing`,
  );
}
process.stderr.write(
  `check:hotel probe 27 measured ${furnitureWallPairsChecked} furniture-vs-wall pairs (bounds within a hand): ${furnitureCounted.props} prop solids and ` +
    `${furnitureCounted.other} other furniture (${HOTEL_SOLID_KINDS.furniture.join(', ')}) against every wall; ${furnitureWallUnmeasured} pair(s) the ` +
    `physics world could not measure an edge overlap for; it does not measure ` +
    `${[...furnitureCounted.neither].map(([kind, n]) => `${n} ${kind}`).join(', ') || 'nothing else'}\n`,
);
for (const graze of furnitureWallGrazes) console.log(`  ~ ${graze}`);

// -------------- 28. the disco ball's beam reaches the lobby's real walls
//
// Issue #307, Jim playing the lobby: *"the disco ball has these horizontal
// supports holding it up that just stop in mid-air - can we extend these out
// to the walls please?"* `Hotel.hangDiscoBall`'s beam used to be a fixed
// 3.2 m × its scale regardless of the room it hung in — 9.6 m in a 26 m-wide
// lobby, both ends floating in open air. The fix (`beamSpan`, computed by the
// caller from `LOBBY.halfX`) is only as good as whatever actually got built,
// so this measures the real mesh against the real wall solids, the same
// discipline probe 27 uses, rather than re-checking the arithmetic that
// produced `beamSpan` in the first place.
{
  hotel.hotelRoot.updateMatrixWorld(true);
  const lobbyShell = hotel.hotelRoot.children.find((child) => child.name === `hotel:${LOBBY.space}`);
  if (!lobbyShell) {
    problems.push('lobby shell not found — the disco-beam probe is blind');
  } else {
    let beamBox: Box3 | null = null;
    lobbyShell.traverse((object) => {
      if (object instanceof Mesh && object.name === 'hotel.discoBeam') {
        beamBox = new Box3().setFromObject(object);
      }
    });
    if (!beamBox) {
      problems.push('no hotel.discoBeam mesh found in the lobby — the probe is blind');
    } else {
      // The real west/east wall lines, read off the wall solids (#891): a
      // `'hotel wall'` box `WALL_HALF_DEPTH` either side of its line is one
      // of the room's own walls — the lift alcove's are thinner — and a run
      // along z is a west or east one. Not a retyped `halfX`.
      let westX = Infinity;
      let eastX = -Infinity;
      physics.world.forEachCollider((collider) => {
        if (physics.infoOf(collider)?.what !== 'hotel wall') return;
        const bounds = colliderBounds(collider);
        if (!bounds) return;
        const thick = bounds.max.x - bounds.min.x;
        if (Math.abs(thick - WALL_HALF_DEPTH * 2) > 0.02 || bounds.max.z - bounds.min.z <= thick) return; // west/east runs only
        const lineX = (bounds.min.x + bounds.max.x) / 2;
        if (Math.hypot(lineX - LOBBY.originX, (bounds.min.z + bounds.max.z) / 2 - LOBBY.originZ) > HOTEL_PLAY_RADIUS) return;
        westX = Math.min(westX, lineX);
        eastX = Math.max(eastX, lineX);
      });
      if (westX === Infinity || eastX === -Infinity) {
        problems.push('no lobby west/east outer wall segments found for the disco-beam probe');
      } else {
        const box = beamBox as Box3;
        const westGap = box.min.x - westX;
        const eastGap = eastX - box.max.x;
        if (westGap > 0.05) {
          problems.push(
            `lobby disco beam's west end stops ${westGap.toFixed(2)} m short of the west wall ` +
              `(beam at x=${box.min.x.toFixed(2)}, wall at x=${westX.toFixed(2)})`,
          );
        }
        if (eastGap > 0.05) {
          problems.push(
            `lobby disco beam's east end stops ${eastGap.toFixed(2)} m short of the east wall ` +
              `(beam at x=${box.max.x.toFixed(2)}, wall at x=${eastX.toFixed(2)})`,
          );
        }
      }
    }
  }
}

// -------------- 29. the lobby's near walls are hidden, not shortened, and still solid
//
// Issue #307, Jim playing the lobby: *"extend the walls upwards, but hide
// them (not transparent) when they are near the camera - on the side where
// they'd be obscuring the room."* `HotelRoom.nearWallsHidden` replaces the
// old `nearWallHeight` shortening hack: every wall now builds at the room's
// real `wallHeight`, and the two the fixed rig looks *through* (south, east)
// render invisible instead. Both halves are worth proving on the built
// scene — a regression could bring back a short wall, or could hide a wall
// without keeping its collision, and either looks identical from a diff.
{
  hotel.hotelRoot.updateMatrixWorld(true);
  const lobbyShell = hotel.hotelRoot.children.find((child) => child.name === `hotel:${LOBBY.space}`);
  if (!lobbyShell) {
    problems.push('lobby shell not found — the hidden-wall probe is blind');
  } else {
    // Along each wall's line, clear of its doorway and its frame, just under
    // the top: inside a skin that is drawn, or one that is not.
    const skins: Skin[] = [];
    lobbyShell.traverse((object) => {
      if (object instanceof Mesh && object.name === 'hotel.wall') skins.push(...skinsOf(object));
    });
    for (const side of ['north', 'south', 'east', 'west'] as const) {
      const alongX = side === 'north' || side === 'south';
      const line = (side === 'north' ? -LOBBY.halfZ : side === 'south' ? LOBBY.halfZ : side === 'east' ? LOBBY.halfX : -LOBBY.halfX);
      const reach = (alongX ? LOBBY.halfX : LOBBY.halfZ) - WALL_HALF_DEPTH - 0.1;
      const gap = LOBBY.gaps[side];
      const shouldBeHidden = side === 'south' || side === 'east';
      let asked = 0;
      let missing = 0;
      let wrong = 0;
      for (let t = -reach; t <= reach; t += 0.1) {
        if (gap && t > gap[0] - 0.6 && t < gap[1] + 0.6) continue;
        const x = LOBBY.originX + (alongX ? t : line);
        const z = LOBBY.originZ + (alongX ? line : t);
        asked += 1;
        const inside = skins.filter((skin) => insideSkin(skin, x, LOBBY.wallHeight - 0.02, z));
        if (inside.length === 0) missing += 1;
        else if (inside.some((skin) => skin.mesh.visible === shouldBeHidden)) wrong += 1;
      }
      if (asked < 50) problems.push(`the ${side} lobby wall was asked about in ${asked} places — the hidden-wall probe is blind`);
      if (missing > 0) problems.push(`the ${side} lobby wall is not built up to the room's full ${LOBBY.wallHeight} m in ${missing} of ${asked} places`);
      if (wrong > 0) problems.push(`the ${side} lobby wall is ${shouldBeHidden ? 'drawn' : 'hidden'} in ${wrong} of ${asked} places, expected ${shouldBeHidden ? 'hidden' : 'drawn'}`);
    }
    // And the solid itself: the hidden south/east runs must still block a
    // body exactly like the drawn north/west ones do. Marched from inside the
    // room straight at the wall's own line — her own body (#891), which needs
    // a floor to start on, and outside a hotel room is the void — 3 m in
    // from the wall and on out 6 m: held, she stops a body's radius short of
    // it; not held, she walks through and on.
    for (const [label, worldX, worldZ, dirX, dirZ] of [
      // South's bearing sits 6 m off-axis, clear of the front door
      // (gaps.south is ±DOOR_HALF = ±1.3 either side of x = 0) — this probe
      // wants the solid run, not the doorway. East, north and west have no
      // gap anywhere near their own axis, so the room's own centre line is
      // fine for them.
      ['south (hidden)', LOBBY.originX + 6, LOBBY.originZ + LOBBY.halfZ - 3, 0, 1],
      ['east (hidden)', LOBBY.originX + LOBBY.halfX - 3, LOBBY.originZ, 1, 0],
      ['north (visible)', LOBBY.originX, LOBBY.originZ - LOBBY.halfZ + 3, 0, -1],
      ['west (visible)', LOBBY.originX - LOBBY.halfX + 3, LOBBY.originZ, -1, 0],
    ] as const) {
      const end = walker.march({ x: worldX, y: 0, z: worldZ }, { x: worldX + dirX * 6, z: worldZ + dirZ * 6 }, 0.03, 6);
      const travelled =
        Math.abs(dirX) > 0 ? Math.abs(end.x - worldX) : Math.abs(end.z - worldZ);
      // 3 cm strides aimed 6 m on, 3 m of it past the wall; stopping short of
      // ~3 m means the wall (and, on the near sides, the door gap it does not
      // cover here — this bearing is clear of every declared doorway)
      // actually held. Stopping well short of the wall would be something
      // else standing in front of it, and then this measured nothing.
      const shortOfWall = 3 - WALL_HALF_DEPTH - PLAYER_RADIUS - 0.25;
      if (travelled < shortOfWall) {
        problems.push(
          `${label} lobby wall march was stopped ${travelled.toFixed(2)} m in, short of the wall ` +
            `(${shortOfWall.toFixed(2)} m) — something else stands in front of it, so the wall was not measured`,
        );
      }
      if (travelled > 3) {
        problems.push(
          `${label} lobby wall did not hold a body marched straight at it — travelled ${travelled.toFixed(2)} m ` +
            `of a possible 6 m`,
        );
      }
    }
  }
}

// ---------- 30. the disco ball doesn't overlap the statue, the chandelier,
// the staircase, or the overhang above it

// Issue #305, 19 Aug 2026: Jim, playing — "the disco ball in the hotel
// lobby overlaps the statue's head." It had hung on the statue's own axis
// since 7 August, and going 3x size that same day is what turned "above
// her" into "through her" — nothing checked the two real meshes against
// each other, so a size change with no position change silently became a
// visual bug nobody caught until a six-year-old's dad walked up to it.
// Moved to `DISCO_Z`, between the two staircase flights (`Hotel.dressLobby`'s
// own comment there has the real numbers this probe re-derives). This is the
// mechanism that keeps it there: it measures the **built** meshes' own
// boxes — the same method that found the new spot — so a future change to
// any of these fixtures' positions or sizes that reintroduces an overlap
// fails loudly instead of shipping unseen (CLAUDE.md: "a mesh a child can
// see... is the same disease as a check that cannot fail").
//
// Scoped to named top-level meshes inside the lobby shell rather than a
// second copy of the arc/offset arithmetic that placed them — asking the
// real geometry is what makes this probe unable to agree with a stale
// comment the way the arithmetic could.
function namedDescendantBox(root: Object3D, name: string): Box3 | undefined {
  let found: Object3D | undefined;
  root.traverse((object) => {
    if (!found && object.name === name) found = object;
  });
  return found ? new Box3().setFromObject(found) : undefined;
}

let discoNeighboursChecked = 0;
const lobbyShellForDisco = hotel.hotelRoot.children.find(
  (child) => child.name === `hotel:${LOBBY.space}`,
);
if (!lobbyShellForDisco) {
  problems.push('probe 30: no lobby shell found to check the disco ball in');
} else {
  lobbyShellForDisco.updateMatrixWorld(true);
  const discoBallBox = namedDescendantBox(lobbyShellForDisco, 'hotel.discoBall');
  const discoNeighbours: readonly (readonly [string, Box3 | undefined])[] = [
    ['the RiPika statue', namedDescendantBox(lobbyShellForDisco, 'prop.ripikaStatue')],
    ['the chandelier', namedDescendantBox(lobbyShellForDisco, 'hotel.chandelier')],
    ['the right stair flight', namedDescendantBox(lobbyShellForDisco, 'hotel.grandStaircase.right')],
    ['the left stair flight', namedDescendantBox(lobbyShellForDisco, 'hotel.grandStaircase.left')],
    ['the straight stair flight', namedDescendantBox(lobbyShellForDisco, 'hotel.straightStaircase')],
    ['the gallery/landing overhang', namedDescendantBox(lobbyShellForDisco, 'hotel:lobby/overhang')],
  ];
  discoNeighboursChecked = discoNeighbours.length;
  if (!discoBallBox) {
    problems.push("probe 30: no mesh named 'hotel.discoBall' found in the lobby to check");
  } else {
    for (const [label, box] of discoNeighbours) {
      if (!box) {
        problems.push(`probe 30: no mesh found for ${label} to check the disco ball against`);
      } else if (discoBallBox.intersectsBox(box)) {
        problems.push(`probe 30: the disco ball's real box overlaps ${label}'s real box`);
      }
    }
  }
}

// ------------------------------------------- 31. every room is reachable throughout
/**
 * **Can she get to all of the room she is standing in?**
 *
 * Jim, 6 September 2026 (issue #583): *"some of the bedroom isn't reachable by
 * clicking on the floor — the near sub-room fails. The player simply does
 * nothing in response to the click."*
 *
 * The suite is one space cut into four sub-rooms by partitions, and the lounge
 * sofa stood so that its footprint and the lounge doorway's own jambs left no
 * channel a `PLAYER_RADIUS` body could pass: the lounge **and** the bathroom
 * behind it were sealed off. Measured on the built collision world, a body
 * needed its centre at `x >= 4.07` to clear the doorway jambs and at
 * `x <= 3.28` to round the sofa's west end — impossible, short by 0.79 m.
 *
 * **Probe 22 (`marchCrossing`) could not see it, and neither could
 * `HotelProps.assertDoorwaysClear`**, because both ask about the *doorway*:
 * the clearance zone reaches `DOORWAY_CLEARANCE + DOORWAY_THROUGH_DEPTH`
 * (1.24 m) past the wall and no further, so a prop parked 1.25 m into a room
 * can seal it while every doorway assertion stays honestly green. That is
 * CLAUDE.md's "a check can pass without checking anything": the sofa had
 * already been moved three times (#273/#278) to satisfy those, and the room it
 * stands in still had no way in.
 *
 * So this asks the whole-room question instead: **from where the player
 * actually enters, is every standable patch of that room's floor reachable?**
 * It is the reachability instrument CLAUDE.md asks for, over every hotel room
 * rather than the one that broke.
 *
 * ## How it measures, and why it is trustworthy
 *
 * - Standability comes from `NavGrid.canStandAt` — the game's **own** lattice,
 *   built from the finished collision world, not a model of it.
 * - Connectivity is a breadth-first flood over those cells using NavGrid's own
 *   neighbour rule (8-connected, and a diagonal only when **both** orthogonals
 *   are free — `NavGrid`'s no-corner-cutting rule), which is fast enough to run
 *   over every room.
 * - **Every cell the flood calls unreachable is then confirmed with a real
 *   `findRoute`**, so a failure is always the game's own router refusing, never
 *   this probe's approximation of it. That is what stops a false alarm here.
 * - The **control runs first**: the entry cell itself must come back reachable
 *   from the flood *and* from `findRoute`. A flood that cannot even find where
 *   she is standing is measuring the wrong thing, and this says so and gives up
 *   on that room rather than reporting a clean, wrong answer.
 *
 * Islands are reported by size and centre, in the room's own local metres, so
 * the failure names the place to go and stand.
 */
/**
 * Pockets of floor that are already cut off, per room, on the day probe 31 was
 * written — and **only** so that the probe can land without hiding what it
 * found.
 *
 * This is the same ratchet `check:coplanar` and `check:swept-bus` use, and it
 * carries their rule: **an entry here means "already wrong before this gate
 * existed", never "acceptable".** A number that goes up is a failure; a number
 * that goes down prints a line telling you to lower it, so an improvement
 * cannot quietly rot back. Nothing was added here to make this branch pass —
 * issue #583's own 347 cells were **fixed**, not declared, and the suite is
 * absent from this list because it now has none.
 *
 * Every one of these is the same disease as #583, smaller: furniture and a wall
 * leaving a gap narrower than the 1.24 m child who has to walk through it. They
 * are recorded rather than fixed here because each is a visible change to a
 * room this ticket was not about, and moving lobby or garden furniture is Jim's
 * call and wants its own eyes on it. Measured islands, at the time of writing:
 *
 * - `hotel.garden` — 3.0 m² at local x 9.85..11.35, z -6.75..-5.75.
 *
 * `hotel.lobby`'s 22 cells (5.6 m² in four nooks round its sofas, its corner
 * planters and the café) went in October 2026, and its entry with them. Ten
 * were the café strip at x -11.75..-10.75, z 9.85..12.35, **fixed** on PR #721
 * — table A stands clear of the wall. The rest went with the engine rework
 * (PR #722): the lattice she walks with (`playerLattice.ts`) climbs a sofa as
 * she does, and this probe had been reading every room's levels a room's width
 * away from the cell it was asking about (a room-local sampler handed to a
 * lattice that asks in world metres) — fixed in the same change.
 *
 * The garden's is not a trap: probe 33 attacks every island with a real
 * child, hopping and walking, and none of them holds her.
 */
const KNOWN_UNREACHABLE_CELLS: Readonly<Record<string, number>> = {
  // 10 floor cells (9 Dec 2026, was 12): the same 3.0 m² patch at local x 9.85..11.35, z -6.75..-5.75.
  'hotel.garden': 10,
  // The lobby's 6 are gone (0 cells now, 9 Dec 2026): the gallery's two outer nooks are cells her body climbs
  // — up a sofa's seat and arm — and the router, which plans walks and now plans them over the sofa's levels,
  // reaches them. Its entry went with them: nothing here is declared, so one cell is a failure.
};

const REACH_CELL = 0.5;
// **Red-run hook for probe 31** (CLAUDE.md: break it and watch it go red): `CHECK_HOTEL_PROVE=pen31` seals a pen of
// four 3 m walls, 2.0 m inside, on open corridor floor — floor a child can see and cannot walk to. Probe 31 must
// then fail in the corridor, even though it now sets tops above a step aside. Unset in CI.
if (process.env['CHECK_HOTEL_PROVE'] === 'pen31') {
  for (const [cx, cz, hx, hz] of [
    [0, -1.15, 1.45, 0.15],
    [0, 1.15, 1.45, 0.15],
    [-1.15, 0, 0.15, 1.45],
    [1.15, 0, 0.15, 1.45],
  ] as const) {
    physics.addStatic(physics.R.ColliderDesc.cuboid(hx, 1.5, hz).setTranslation(CORRIDOR.originX + 5 + cx, 1.5, CORRIDOR.originZ + cz), 'probe 31 control pen');
  }
  physics.stepWorld();
  process.stderr.write('[CHECK_HOTEL_PROVE=pen31] a sealed pen 2.0 m across on the corridor floor at local (5.0, 0.0)\n');
}
let roomsFlooded = 0;
let roomsSkipped = 0;
const reachSummaries: string[] = [];

for (const room of ROOMS) {
  // Where the player is put when she walks in: `Hotel.stepThroughDoor` lands her
  // 1.6 m in from the west wall, on the west gap's own centre line. Derived from
  // the room's own `gaps`, never re-typed — a gap that moves takes this with it.
  const westGap = room.gaps?.west;
  if (!westGap) {
    roomsSkipped += 1;
    reachSummaries.push(`${room.space}: asserts nothing (no west doorway to enter by)`);
    continue;
  }
  const entryLocalX = -room.halfX + 1.6;
  const entryLocalZ = (westGap[0] + westGap[1]) / 2;

  const roomBounds = circleBoundary(HOTEL_PLAY_RADIUS, room.originX, room.originZ);
  // The router she walks with — her own lattice, laid over this room as
  // `World.spaceBounds` lays it when she stands in it (`playerLattice.ts`).
  const grid = playerNavGrid({ physics: world.physics, spaceBounds: () => roomBounds, routeConnectors: world.routeConnectors });

  const sampleAt = (lx: number, lz: number): number =>
    groundNear(world.physics, room.originX + lx, room.originZ + lz, 3);
  // **The lattice's own sampler is a world one.** `sampleAt` above takes room-
  // local metres; this probe used to hand *it* to the lattice, which asks in
  // world metres, so every level was read a room's width away from the cell it
  // was for. It passed only because a one-level room reads the same wrong
  // floor everywhere — and stopped passing the day the lattice began asking
  // the ground under a bed whether the bed is a step (engine-solids).
  const worldSample = (x: number, z: number, y: number): number => groundNear(world.physics, x, z, y);
  const standable = (lx: number, lz: number): boolean =>
    grid.canStandAt(room.originX + lx, room.originZ + lz, sampleAt(lx, lz));

  // The lattice over this room's own floor, in local metres.
  const columns = Math.floor((room.halfX * 2) / REACH_CELL);
  const rows = Math.floor((room.halfZ * 2) / REACH_CELL);
  const localX = (cx: number): number => -room.halfX + (cx + 0.5) * REACH_CELL;
  const localZ = (cz: number): number => -room.halfZ + (cz + 0.5) * REACH_CELL;
  const free = new Uint8Array(columns * rows);
  let freeCells = 0;
  for (let cz = 0; cz < rows; cz += 1) {
    for (let cx = 0; cx < columns; cx += 1) {
      if (standable(localX(cx), localZ(cz))) {
        free[cz * columns + cx] = 1;
        freeCells += 1;
      }
    }
  }

  // CONTROL, before anything below is read: the cell she is actually dropped on
  // must be standable and routable to. If it is not, this probe is measuring
  // something other than the room she walks into.
  const entryCx = Math.round((entryLocalX + room.halfX) / REACH_CELL - 0.5);
  const entryCz = Math.round((entryLocalZ + room.halfZ) / REACH_CELL - 0.5);
  const entryIndex = entryCz * columns + entryCx;
  if (entryCx < 0 || entryCx >= columns || entryCz < 0 || entryCz >= rows || free[entryIndex] !== 1) {
    roomsSkipped += 1;
    problems.push(
      `probe 31 CONTROL FAILED in ${room.space}: the spot the player is dropped on ` +
        `(local ${entryLocalX.toFixed(2)}, ${entryLocalZ.toFixed(2)}) is not a standable lattice cell, ` +
        `so this probe cannot say anything about that room — fix the probe, not the room`,
    );
    continue;
  }

  // Flood, using NavGrid's own neighbour rule: 8-connected, diagonals only when
  // both orthogonals are free (no corner cutting).
  const seen = new Uint8Array(columns * rows);
  const queue = [entryIndex];
  seen[entryIndex] = 1;
  let reachedCount = 0;
  while (queue.length > 0) {
    const at = queue.pop()!;
    reachedCount += 1;
    const cx = at % columns;
    const cz = (at - cx) / columns;
    for (let dz = -1; dz <= 1; dz += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (dx === 0 && dz === 0) continue;
        const nx = cx + dx;
        const nz = cz + dz;
        if (nx < 0 || nx >= columns || nz < 0 || nz >= rows) continue;
        const next = nz * columns + nx;
        if (seen[next] === 1 || free[next] !== 1) continue;
        if (dx !== 0 && dz !== 0) {
          if (free[cz * columns + nx] !== 1 || free[nz * columns + cx] !== 1) continue;
        }
        seen[next] = 1;
        queue.push(next);
      }
    }
  }

  roomsFlooded += 1;

  // **The inside of a prop is not marooned floor.** A solid prop
  // covers the floor under it, so the lattice reads the space under a sofa or
  // a bed as taken and the flood correctly finds it cut off — which is the outcome this repo wants, not a defect. Discount any cell
  // inside a prop's own keep-out disc, so what is left is only floor a child
  // can see and cannot walk to. Discs come from `HotelProps` itself, the same
  // list the guests walk round, rather than from a size threshold that would in
  // time be tuned until it hid a real one.
  const propDiscs = hotel.propKeepOuts.filter((keepOut) => keepOut.room === room);
  const insideAProp = (lx: number, lz: number): boolean =>
    propDiscs.some((disc) => Math.hypot(lx - disc.x, lz - disc.z) <= disc.radius);

  let marooned = 0;
  let insideProps = 0;
  for (let i = 0; i < free.length; i += 1) {
    if (free[i] !== 1 || seen[i] === 1) continue;
    const cx = i % columns;
    if (insideAProp(localX(cx), localZ((i - cx) / columns))) insideProps += 1;
    else marooned += 1;
  }
  if (marooned === 0) {
    reachSummaries.push(
      `${room.space}: all ${freeCells - insideProps} standable cells reachable` +
        (insideProps > 0 ? ` (${insideProps} more are inside a prop's own footprint)` : ''),
    );
    continue;
  }

  // Confirm with the game's own router before calling it a failure, and describe
  // the biggest island by where it is rather than by how many cells it has.
  const routeOut = new Float32Array(MAX_ROUTE_WAYPOINTS * 2);
  const entryWorldY = sampleAt(entryLocalX, entryLocalZ);
  let confirmed = 0;
  let sumX = 0;
  let sumZ = 0;
  let sample: { x: number; z: number } | null = null;
  const topsOver = new Map<string, number>();
  const confirmedCells: { x: number; z: number }[] = [];
  for (let i = 0; i < free.length; i += 1) {
    if (free[i] !== 1 || seen[i] === 1) continue;
    const cx = i % columns;
    const cz = (i - cx) / columns;
    const lx = localX(cx);
    const lz = localZ(cz);
    if (insideAProp(lx, lz)) continue;
    grid.findRoute(
      room.originX + entryLocalX, room.originZ + entryLocalZ, entryWorldY,
      room.originX + lx, room.originZ + lz, sampleAt(lx, lz),
      routeOut,
    );
    if (!grid.lastRouteReachedGoal) {
      // **A top more than a step over the floor is not floor** (9 Dec 2026, seed 5, #891): the lattice now stands
      // on every solid she can stand on (Jim, 8 Dec: *"she may stand on anything she can climb"*), so the cells
      // along every wall and partition — their tops, 3.0-3.2 m and 2.2 m up, 100 % of the ocean's 58 and the
      // corridor's 106 — and the buffet's, the hedges' and the reception desk's read as standable and unreachable.
      // Her walk climbs a step (BUILDING_STEP_UP); the router plans walks, never jumps (an auto-hop is not on
      // her body), so a tap on a top above a step is ignored by design and nobody is cut off from floor. Counted
      // by what they are and said on every run, so a floor lost under a new prop still fails here.
      const over = sampleAt(lx, lz) - entryWorldY;
      if (over > BUILDING_STEP_UP + 1e-3) {
        const under = physics.groundBelow(room.originX + lx, sampleAt(lx, lz) + 0.05, room.originZ + lz, 0.3, { people: false });
        const what = (under ? physics.infoOf(under.collider)?.what : undefined) ?? 'a solid';
        topsOver.set(what, (topsOver.get(what) ?? 0) + 1);
        continue;
      }
      confirmed += 1;
      confirmedCells.push({ x: lx, z: lz });
    }
  }
  const topsNote = topsOver.size === 0 ? '' : ` [+${[...topsOver.values()].reduce((a, b) => a + b, 0)} cells on tops over a step the router does not plan to: ${[...topsOver.entries()].map(([what, n]) => `${what} ${n}`).join(', ')}]`;
  if (confirmed === 0) {
    reachSummaries.push(
      `${room.space}: ${marooned - [...topsOver.values()].reduce((a, b) => a + b, 0)} cells the flood doubted, all reachable by the real router${topsNote}`,
    );
    continue;
  }
  sumX = confirmedCells.reduce((total, cell) => total + cell.x, 0);
  sumZ = confirmedCells.reduce((total, cell) => total + cell.z, 0);
  sample = confirmedCells[0]!;
  const allowed = KNOWN_UNREACHABLE_CELLS[room.space] ?? 0;
  const where =
    `(${(confirmed * REACH_CELL * REACH_CELL).toFixed(1)} m² of floor) that the router cannot reach ` +
    `from where the player walks in at local (${entryLocalX.toFixed(2)}, ${entryLocalZ.toFixed(2)}) — ` +
    `centred on local (${(sumX / confirmed).toFixed(2)}, ${(sumZ / confirmed).toFixed(2)}), ` +
    `e.g. local (${sample!.x.toFixed(2)}, ${sample!.z.toFixed(2)})`;
  if (confirmed > allowed) {
    problems.push(
      `probe 31: ${room.space} has ${confirmed} standable cells ${where}` +
        (allowed > 0 ? `, up from the ${allowed} already declared` : '') +
        `. A child tapping there is ignored: the walk is planned, finds no route, ` +
        `and ends where she stands. See KNOWN_UNREACHABLE_CELLS`,
    );
    reachSummaries.push(`${room.space}: ${confirmed} cells UNREACHABLE (declared ${allowed})${topsNote}`);
  } else if (confirmed < allowed) {
    reachSummaries.push(
      `${room.space}: ${confirmed} cells cut off, DOWN from the ${allowed} declared — ` +
        `lower KNOWN_UNREACHABLE_CELLS to ${confirmed} so it cannot creep back${topsNote}`,
    );
  } else {
    reachSummaries.push(`${room.space}: ${confirmed} cells cut off, as declared — ${where}${topsNote}`);
  }
}


// Coverage, on stderr so it is heard on a passing run too (CLAUDE.md: vitest and
// most reporters swallow stdout from passing checks; this one is a plain script,
// but the same rule keeps the note beside the failures).
process.stderr.write(
  `probe 31 reachability — ${roomsFlooded} room(s) flooded, ${roomsSkipped} asserting nothing:\n` +
    reachSummaries.map((line) => `    ${line}\n`).join(''),
);

// ------------------------------------------- a body, and "can she walk out from here?"
/**
 * **The two probes below ask a real child, not the router.** A `Player` stepped
 * by its own `update`, with a real stick and a real jump, and one question of
 * wherever she ends up: *can she walk to the room's way out from here?*
 *
 * That question is answered by the floor she can walk on, measured — the
 * room's {@link WalkableFloor}: every cell of her own lattice (`playerLattice.ts`)
 * the router reaches from the way out, and then every cell from which a body of
 * her radius walks into those (a swept circle, every 10 cm, at the higher of
 * the two floors, stepping up no more than {@link WALK_STEP_UP}, dropping any
 * height). The second half is
 * what keeps the answer the body's: the router stamps a margin round every
 * solid, so floor a body stands on can be floor the router calls blocked, and
 * the review of 503bd56f found the router's own leniency calling sealed nooks
 * open. Here a spot counts only when her own body gets from it to that floor.
 *
 * **Her floor is what her feet stand on** (PR #722): the room's floor, or the
 * top of a solid under her hop, as she lands on it — nothing marks a floor on
 * a bed or a table. And her step is her body's (#891): she walks up onto a
 * solid within {@link BUILDING_STEP_UP} (a pet bed, an ottoman), so that is the
 * step the floor is joined by. **Every question here is asked of the physics
 * world her body lives in** (`Physics.standsClear`, `Physics.groundBelow`), and
 * she is driven as `Game.tick` drives her: her update, then the world steps.
 */
const WALK_STEP_UP = BUILDING_STEP_UP;
const SWEEP = 0.1;
const trapCamera = new IsoCamera();
const trapBody = quietly(() => new Player(physics, trapCamera, new Vector3(LOBBY.originX, 0, LOBBY.originZ)));
world.building.attachPlayer(trapBody);
hotel.attachPlayer(trapBody as never);
let trapClock = 7000;
/**
 * Holds the stick along `(dx, dz)` for `seconds`; with `hop`, jump is pressed
 * once at 0.05 s. `stopWhen`, asked every `every` frames, ends it early.
 */
function driveBody(seconds: number, dx: number, dz: number, hop = false, stopWhen?: () => boolean, every = 15): void {
  const len = Math.hypot(dx, dz) || 1;
  const moveX = dx || dz ? (dx / len) * trapCamera.right.x + (dz / len) * trapCamera.right.z : 0;
  const moveY = dx || dz ? (dx / len) * trapCamera.forward.x + (dz / len) * trapCamera.forward.z : 0;
  let wasDown = false;
  let frame = 0;
  for (let t = 0; t < seconds; t += 1 / 60) {
    const down = hop && t >= 0.05 && t < 0.15;
    const pressed = down && !wasDown;
    wasDown = down;
    const input = { moveX, moveY, isDown: (key: string) => key === 'jump' && down, justPressed: (key: string) => key === 'jump' && pressed };
    trapClock += 1 / 60;
    trapBody.update({ dt: 1 / 60, elapsed: trapClock, input } as never);
    physics.step(1 / 60);
    frame += 1;
    if (stopWhen && frame % every === 0 && stopWhen()) return;
  }
}
/**
 * Stands her on a spot by hand — raw, on purpose: the put-down rule would
 * rightly refuse a pocket. **Still**: her speed is zeroed too, or the last
 * walk's run carries her off the spot in the settle (probe 34 measured her
 * sliding 0.83 m off a start before this did so).
 */
function standBody(x: number, y: number, z: number): void {
  trapBody.velocity.set(0, 0, 0);
  trapBody.position.set(x, y, z);
  trapBody.previousPosition.copy(trapBody.position);
  trapBody.launch(0);
  driveBody(0.2, 0, 0);
}
/** Her body, as the physics world is asked about it: her radius, her whole height. */
const HER_SHAPE = { radius: PLAYER_RADIUS, height: KID_HEIGHT };
/** The collider of her own body, which every question about where she could be must look past. */
const trapCollider = (trapBody as unknown as { body: CharacterBody }).body.collider;
/**
 * Does her body fit standing on a floor at `y`? Asked with her feet a skin over
 * it, where her body rests on one (`Physics.floorBelow`), past herself and past
 * the people standing about — they are not the room.
 */
function bodyClear(x: number, y: number, z: number): boolean {
  return physics.standsClear(HER_SHAPE, x, y + SKIN, z, { exclude: trapCollider, people: false });
}
/** A body of her radius gets from `(ax, az)` to `(bx, bz)` at height `y` touching nothing solid. */
function sweepClear(ax: number, az: number, bx: number, bz: number, y: number): boolean {
  const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / SWEEP));
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    if (!bodyClear(ax + (bx - ax) * t, y, az + (bz - az) * t)) return false;
  }
  return true;
}
/**
 * **The floor of a hotel room, as her body stands on it**: the physics world's
 * (`feetAt`). It was once the castle's ground sampler, which never held the
 * hotel: outside the castle it answers the terrain, and at the hotel's spaces
 * that is the planet 220 m under the lobby. Every room's lattice stood there,
 * so probe 33's control pen was built 220 m under the floor she walks on and
 * every place she ended "walked out" (down onto a cell from any height): the
 * control came back with no trap (#891). With nothing under her it answers
 * 60 m down, as the planet did: no floor.
 */
const surfaceAt = (x: number, z: number, y: number): number => {
  const feet = feetAt(x, z, y);
  return Number.isFinite(feet) ? feet : y - 60;
};
/**
 * What her feet stand on at `(x, z)`, reached from `y`: the first solid under a
 * point a step over `y` (`Physics.groundBelow`) — a floor, or a top within a
 * step, as her body steps onto it; `-Infinity` with nothing there.
 */
const feetAt = (x: number, z: number, y: number): number =>
  physics.groundBelow(x, y + BUILDING_STEP_UP, z, BUILDING_STEP_UP + 60, { exclude: trapCollider })?.y ?? -Infinity;

/** One floor of one lattice cell: its centre, and the height she stands at there. */
interface FloorCell {
  readonly x: number;
  readonly z: number;
  readonly y: number;
}
/**
 * **The floor of a hotel room a child can walk out from**, and the floor she
 * cannot — see the section header. Built per room, on the room's own bounds.
 */
interface WalkableFloor {
  readonly room: HotelRoom;
  /** Cells she can walk to the way out from. */
  readonly out: FloorCell[];
  /** Cells a body stands on that she cannot walk to the way out from. */
  readonly cut: FloorCell[];
  /** Can she walk to the way out from `(x, y, z)`? */
  readonly walksOut: (x: number, y: number, z: number) => boolean;
  /** Every floor of the nine lattice cells round `(x, z)`, her own included. */
  readonly cellsAround: (x: number, z: number) => FloorCell[];
  /** The way out the floor was measured from. */
  readonly door: { readonly x: number; readonly y: number; readonly z: number };
}
function walkableFloor(room: HotelRoom): WalkableFloor | string {
  const roomBounds = circleBoundary(HOTEL_PLAY_RADIUS, room.originX, room.originZ);
  // Her own lattice, from its one owner, laid over this room as
  // `World.spaceBounds` lays it when she stands in it.
  const grid = playerNavGrid({ physics: world.physics, spaceBounds: () => roomBounds, routeConnectors: world.routeConnectors });
  const way = hotel.openArea(room)[0];
  if (!way) return `${room.space} publishes no way out to measure from`;
  const door = { x: way.x, y: surfaceAt(way.x, way.z, 3), z: way.z };
  const reach = grid.floodFrom(door.x, door.z, door.y);
  if (!reach || !reach.has(door.x, door.z, door.y)) {
    return `the router reaches nothing from ${room.space}'s way out at (${door.x.toFixed(2)}, ${door.z.toFixed(2)}) — the probe cannot measure that room`;
  }
  // The lattice's own cells, keyed by where they sit (the one owner of where a
  // cell is, `forEachCellCentre`), with every floor a body could stand on there:
  // the room's floor or a furniture top under her hop, and a deck over it.
  let offsetX = NaN;
  let offsetZ = NaN;
  const keyOf = (x: number, z: number): string =>
    `${Math.round((x - offsetX) / NAV_CELL)},${Math.round((z - offsetZ) / NAV_CELL)}`;
  const floors = new Map<string, FloorCell[]>();
  const inRoom = (x: number, z: number): boolean =>
    Math.abs(x - room.originX) < room.halfX && Math.abs(z - room.originZ) < room.halfZ;
  grid.forEachCellCentre((x, z) => {
    if (Number.isNaN(offsetX)) {
      offsetX = ((x % NAV_CELL) + NAV_CELL) % NAV_CELL;
      offsetZ = ((z % NAV_CELL) + NAV_CELL) % NAV_CELL;
    }
    if (!inRoom(x, z)) return;
    const low = surfaceAt(x, z, 3);
    const high = surfaceAt(x, z, room.wallHeight + 1);
    // The top of whatever stands on that floor, if it is under her hop: her feet's
    // own rule asked from a step under the hop's height, so its reach ends there.
    const top = feetAt(x, z, low + JUMP_APEX_HEIGHT - BUILDING_STEP_UP);
    const ground = top > low + 0.05 && top <= low + JUMP_APEX_HEIGHT ? [low, top] : [low];
    const levels = high > 3 && high - low > 2 ? [...ground, high] : ground;
    const cells = levels.filter((y) => Number.isFinite(y) && bodyClear(x, y, z)).map((y) => ({ x, z, y }));
    if (cells.length > 0) floors.set(keyOf(x, z), cells);
  });
  const floorKey = (cell: FloorCell): string => `${keyOf(cell.x, cell.z)}@${cell.y.toFixed(2)}`;
  const outKeys = new Set<string>();
  const queue: FloorCell[] = [];
  for (const cells of floors.values()) {
    for (const cell of cells) {
      if (grid.canStandAt(cell.x, cell.z, cell.y) && reach.has(cell.x, cell.z, cell.y)) {
        outKeys.add(floorKey(cell));
        queue.push(cell);
      }
    }
  }
  // Every cell her body walks from into that floor joins it.
  while (queue.length > 0) {
    const at = queue.pop()!;
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        if (dx === 0 && dz === 0) continue;
        for (const next of floors.get(keyOf(at.x + dx * NAV_CELL, at.z + dz * NAV_CELL)) ?? []) {
          if (outKeys.has(floorKey(next))) continue;
          if (at.y > next.y + WALK_STEP_UP) continue;
          if (!sweepClear(next.x, next.z, at.x, at.z, Math.max(at.y, next.y))) continue;
          outKeys.add(floorKey(next));
          queue.push(next);
        }
      }
    }
  }
  const out: FloorCell[] = [];
  const cut: FloorCell[] = [];
  for (const cells of floors.values()) for (const cell of cells) (outKeys.has(floorKey(cell)) ? out : cut).push(cell);
  const cellsAround = (x: number, z: number): FloorCell[] => {
    const around: FloorCell[] = [];
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) around.push(...(floors.get(keyOf(x + dx * NAV_CELL, z + dz * NAV_CELL)) ?? []));
    }
    return around;
  };
  // Through a doorway, or off the edge of the room's floor, is out of this
  // room: the game's own doorway band takes her on from there, and none of it
  // runs here, where only her body is stepped.
  const walksOut = (x: number, y: number, z: number): boolean =>
    !inRoom(x, z) ||
    y < door.y - 1 ||
    cellsAround(x, z).some(
      // Up onto it by no more than a step, or down onto it from any height — the flood's own rule.
      (cell) => cell.y - y <= WALK_STEP_UP && outKeys.has(floorKey(cell)) && sweepClear(x, z, cell.x, cell.z, Math.max(y, cell.y)),  // flat-ok: two floors of one room, a flat plate off the planet
    );
  return { room, out, cut, walksOut, cellsAround, door };
}
/** How long she tries to walk out of a spot, each of {@link WALK_OUT_WAYS} ways. */
const WALK_OUT_SECONDS = 3;
/**
 * **The ways she tries to walk out: the eight the arrow keys give** — each key
 * and each pair, along the camera's own ground axes (`trapCamera.right`,
 * `.forward`), as `Player` maps them. A stick can aim between them, and the
 * keys cannot, so a spot she leaves only at an in-between angle is a trap for
 * a child at a keyboard. It was sixteen evenly spaced headings, and that is how
 * the wedge behind two corridor statues on f8cc85b9 passed: at 67.5° she slid
 * out over a plinth's step, where none of the keys' eight moved her out.
 */
const WALK_OUT_KEYS: readonly (readonly [number, number])[] = [
  [0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1],
];
const WALK_OUT_WAYS = WALK_OUT_KEYS.length;
/** How often she presses jump on a hop out, seconds: down again as soon as she has landed from the last. */
const HOP_OUT_EVERY = 0.5;
/**
 * Can she get out of `(x, y, z)` — the keys' eight ways, 3 s each, walking,
 * then the same eight hopping all the way, out as soon as she is on floor
 * that walks out? Returns the way (0-7 walks, 8-15 hops), or -1.
 *
 * **A hop is a way out** (#891). The old engine hopped her over anything
 * knee-high on its own, so a walk was every way out a child had. Her body
 * does not: a low wall is a jump, as in any game, and a pocket she can jump
 * out of is somewhere she presses a button, not somewhere she is stuck.
 */
function walkOutOf(floor: WalkableFloor, x: number, y: number, z: number): number {
  const isOut = (): boolean => floor.walksOut(trapBody.position.x, trapBody.position.y, trapBody.position.z);
  for (let w = 0; w < 2 * WALK_OUT_WAYS; w += 1) {
    standBody(x, y, z);
    // Right and up on the keys, into the world along the camera's ground axes.
    const [right, up] = WALK_OUT_KEYS[w % WALK_OUT_WAYS]!;
    const dx = right * trapCamera.right.x + up * trapCamera.forward.x;
    const dz = right * trapCamera.right.z + up * trapCamera.forward.z;
    let out = false;
    if (w < WALK_OUT_WAYS) {
      driveBody(WALK_OUT_SECONDS, dx, dz, false, () => (out = isOut()));
    } else {
      for (let t = 0; t < WALK_OUT_SECONDS && !out; t += HOP_OUT_EVERY) driveBody(HOP_OUT_EVERY, dx, dz, true, () => (out = isOut()));
    }
    if (out || isOut()) return w;
  }
  return -1;
}

/** `cells` grouped into connected patches: lattice neighbours whose floors are within `rise` of each other. */
function patchesOf(floor: WalkableFloor, cells: readonly FloorCell[], rise: number): FloorCell[][] {
  const member = new Set(cells);
  const seen = new Set<FloorCell>();
  const patches: FloorCell[][] = [];
  for (const cell of cells) {
    if (seen.has(cell)) continue;
    const patch: FloorCell[] = [];
    const stack = [cell];
    seen.add(cell);
    while (stack.length > 0) {
      const at = stack.pop()!;
      patch.push(at);
      for (const next of floor.cellsAround(at.x, at.z)) {
        // flat-ok: a hotel room is its own flat space off the sphere; two neighbouring cells' floors in it
        if (!member.has(next) || seen.has(next) || Math.abs(next.y - at.y) > rise) continue;
        seen.add(next);
        stack.push(next);
      }
    }
    patches.push(patch);
  }
  return patches;
}

// **The people standing about, out of the world while her body measures the
// rooms** (probes 32–34), and back after: everyone is solid (#891), so a guest
// stood in the corridor stops her as a wall would — and a guest is not the
// room. The same as `world/fountainHop.ts` does, by the one owner of who is a
// person (`PEOPLE_GROUPS`); her own body stays.
const peopleAway = (() => {
  physics.flush();
  const people: Collider[] = [];
  physics.world.forEachCollider((c) => {
    if (c !== trapCollider && c.isEnabled() && c.collisionGroups() === PEOPLE_GROUPS) people.push(c);
  });
  for (const c of people) c.setEnabled(false);
  physics.stepWorld();
  process.stderr.write(`probes 32–34: ${people.length} people's bodies out of the world while her body measures the rooms\n`);
  return {
    restore(): void {
      for (const c of people) c.setEnabled(true);
      physics.stepWorld();
    },
  };
})();

// ---------------------------- 32. a hop gets her onto a café table, and every way off it is a way out
/**
 * **The way out over the table** (Jim, 17 October 2026: *"if she could jump on
 * the table it'd be easy to get out anyway"*), and the way off it.
 *
 * The lobby café's table A stood close enough to the west wall that the strip
 * behind it was a pocket a walking child could not leave — main's "Leave
 * breakfast" put her in it from `lobby-a-1` and `lobby-b-1`. The put-down rule
 * (`world/dismount.ts`) never puts her there now, and since QA on PR #721 found
 * she still got in by hopping — 3 of 7 hops at table A from the room, and
 * walking off the table's north end — the table stands clear of the wall
 * (`Hotel.ts`'s `CAFE_TABLE_A`), so the strip is floor she walks out of. A hop
 * still has to get her *onto* a table, and every way *off* one has to leave
 * her somewhere she can walk out of. With a real `Player` on the built lobby:
 *
 * - **(a)** from the floor beside table A, the stick toward its middle and
 *   jump pressed once, she lands on its top, at `TABLE_TOP`;
 * - **(b)** stood on each table's top, walking off it each of eight ways for
 *   2 s ends where she can walk to the lobby's way out (probe 33's
 *   {@link WalkableFloor}, the body's answer).
 *
 * The tables are the ones `Hotel.ts` stands (`CAFE_TABLE_A`, `CAFE_TABLE_B`),
 * never typed here.
 */
{
  const tables = [CAFE_TABLE_A, CAFE_TABLE_B].map((table) => ({ x: table.x, z: table.z, radius: 0.6 }));
  const tableA = tables[0]!;
  const lobbyFloor = walkableFloor(LOBBY);
  if (!hotel.propKeepOuts.some((disc) => disc.room === LOBBY && Math.hypot(disc.x - tableA.x, disc.z - tableA.z) < 1e-6 && disc.radius === tableA.radius)) {
    problems.push(`probe 32: no 0.6 m prop stands at CAFE_TABLE_A, local (${tableA.x}, ${tableA.z.toFixed(2)}) — the probe cannot find what it measures`);
  } else if (typeof lobbyFloor === 'string') {
    problems.push(`probe 32: ${lobbyFloor}`);
  } else {
    const local = (): string =>
      `(${(trapBody.position.x - LOBBY.originX).toFixed(2)}, ${trapBody.position.y.toFixed(2)}, ${(trapBody.position.z - LOBBY.originZ).toFixed(2)})`;
    // (a) The hop: from the floor beside table A's north edge, where no chair
    // stands, the stick toward its middle, jump pressed once, the stick let go
    // after a moment — a child aiming at the table, not running past it. Held
    // on, a hop carries her clean over a 1.2 m table, so a few holds are tried
    // and one has to land her on the top.
    const fromZ = LOBBY.originZ + tableA.z + tableA.radius + PLAYER_RADIUS + 0.05;
    let landed = '';
    let onTop = false;
    const holds = [0.1, 0.2, 0.3, 0.4];
    for (const hold of holds) {
      standBody(LOBBY.originX + tableA.x, 0, fromZ);
      driveBody(hold, 0, -1, true);
      driveBody(1.5, 0, 0);
      landed = local();
      const onTable =
        Math.hypot(trapBody.position.x - LOBBY.originX - tableA.x, trapBody.position.z - LOBBY.originZ - tableA.z) < tableA.radius;
      if (onTable && Math.abs(trapBody.position.y - TABLE_TOP) <= 0.02) {
        onTop = true;
        landed = `${landed} (the stick held ${hold} s)`;
        break;
      }
    }
    if (!onTop) {
      problems.push(
        `probe 32: no hop at café table A from beside it, local (${tableA.x.toFixed(2)}, ${(fromZ - LOBBY.originZ).toFixed(2)}), ` +
          `with the stick held ${holds.join(', ')} s, lands her on its ${TABLE_TOP} m top — the last ended at ${landed}`,
      );
    }
    // (b) Every way off each table's top.
    const stuck: string[] = [];
    let walksOff = 0;
    for (const table of tables) {
      for (let k = 0; k < 8; k += 1) {
        const heading = (k / 8) * Math.PI * 2;
        standBody(LOBBY.originX + table.x, TABLE_TOP, LOBBY.originZ + table.z);
        driveBody(2, Math.sin(heading), Math.cos(heading));
        walksOff += 1;
        const end = trapBody.position.clone();
        if (lobbyFloor.walksOut(end.x, end.y, end.z)) continue;
        if (walkOutOf(lobbyFloor, end.x, end.y, end.z) >= 0) continue;
        stuck.push(`off the table at local (${table.x.toFixed(2)}, ${table.z.toFixed(2)}) heading ${(heading * 180 / Math.PI).toFixed(0)}°, she ends at ${local()} and cannot walk out`);
      }
    }
    if (stuck.length > 0) problems.push(`probe 32: ${stuck.length} of ${walksOff} walks off a café table leave her stuck:\n      ${stuck.join('\n      ')}`);
    process.stderr.write(
      `probe 32: a hop at café table A from beside it lands at ${landed}; ${walksOff} walks off the two tables' tops, ${stuck.length} stuck\n`,
    );
  }
}

// ------------------------------- 33. no pocket she can get into and cannot walk out of
/**
 * **Wherever she can get to in a hotel room, she can walk back out of.** QA on
 * PR #721, 17 October 2026: hopping from the room landed her behind the café's
 * tables, walking off a table's north end dropped her there too, and once in,
 * walking eight ways never got her out — and on a phone, where the hop button
 * has no direction, nothing she could do there did. Jim, the day it was filed:
 * *"We need it to not do this in specifics, but also in general."*
 *
 * So, in every hotel room: every **pocket** — floor a body stands on that she
 * cannot walk to the way out from ({@link WalkableFloor}'s `cut`, grouped into
 * connected patches) — is attacked by a real child: from the floor round it
 * (up to {@link ENTRY_STARTS} spots within {@link ENTRY_REACH} m, spread round
 * it), the stick held toward it seven ways, walking and with one hop, 2 s
 * each. Every furniture top she can stand on is walked off eight ways too —
 * that is how the café strip was entered. Wherever any of that leaves her on
 * floor that does not walk out, she then tries to walk out, sixteen ways, 3 s
 * each. **A pocket she gets into and cannot walk out of fails.**
 *
 * The control runs first, on the built lobby: a pen of four walls (0.8 m: over
 * her step, which she would walk up, and under her hop) on open floor must
 * come back as a pocket she hops into and cannot walk out of. If it does not, the instrument is measuring
 * something else, and the probe says so rather than reporting clean.
 */
{
  const ENTRY_REACH = 3;
  const ENTRY_STARTS = 12;
  const ENTRY_SECONDS = 2;
  /** Over her jump's apex, how much higher a pocket may stand than a start and still be attacked from it: a lattice cell's floor is read to a skin, and a landing can bounce. */
  const REACH_SLACK = 0.25;
  /** How long the stick is held through an edge hop: a hop's whole flight, and a little on the far side. */
  const EDGE_HOP_SECONDS = 1;
  interface Attack {
    readonly pockets: number;
    /** Pockets with no floor that walks out within reach and under them by no more than her hop: never attacked. */
    readonly overHerReach: number;
    readonly cells: number;
    readonly tops: number;
    readonly edgeHops: number;
    readonly tries: number;
    readonly endedCut: number;
    readonly traps: string[];
    /** Where each trap left her. */
    readonly trapEnds: { readonly x: number; readonly z: number }[];
  }
  const localOf = (room: HotelRoom, x: number, y: number, z: number): string =>
    `(${(x - room.originX).toFixed(2)}, ${y.toFixed(2)}, ${(z - room.originZ).toFixed(2)})`;
  /** Every way into `floor`'s pockets and off its tops; `near` keeps only the pockets within `nearReach` m of a point. */
  const attack = (floor: WalkableFloor, near: { x: number; z: number } | null, nearReach = 3): Attack => {
    const { room } = floor;
    const cut = floor.cut.filter((cell) => !near || Math.hypot(cell.x - near.x, cell.z - near.z) < nearReach);
    // The pockets: connected patches of cut floor, one level each.
    const pockets = patchesOf(floor, cut, WALK_STEP_UP);
    let tries = 0;
    let endedCut = 0;
    let overHerReach = 0;
    const traps: string[] = [];
    const trapEnds: { x: number; z: number }[] = [];
    const judge = (what: string): void => {
      tries += 1;
      const end = trapBody.position.clone();
      if (floor.walksOut(end.x, end.y, end.z)) return;
      endedCut += 1;
      if (walkOutOf(floor, end.x, end.y, end.z) >= 0) return;
      const clear = physics.standsClear(HER_SHAPE, end.x, end.y, end.z, { exclude: trapCollider, people: false });
      // What she is among, by name, so the pocket can be found in the hotel's own code.
      const among = new Set<string>();
      physics.world.intersectionsWithShape(
        { x: end.x, y: end.y + HER_SHAPE.height / 2, z: end.z },
        { x: 0, y: 0, z: 0, w: 1 },
        new physics.R.Capsule(Math.max(0, HER_SHAPE.height / 2 - HER_SHAPE.radius), HER_SHAPE.radius + 0.05),
        (other) => {
          if (other.handle !== trapCollider.handle) among.add(physics.infoOf(other)?.what ?? '?');
          return true;
        },
      );
      traps.push(`${what} ends at local ${localOf(room, end.x, end.y, end.z)} (her body ${clear ? 'clear of' : 'touching'} every solid; within 5 cm: ${[...among].join(', ') || 'nothing'}), and no walk or hop of ${WALK_OUT_WAYS} ways each gets her out`);
      trapEnds.push({ x: end.x, z: end.z });
    };
    for (const pocket of pockets) {
      const cx = pocket.reduce((sum, cell) => sum + cell.x, 0) / pocket.length;
      const cz = pocket.reduce((sum, cell) => sum + cell.z, 0) / pocket.length;
      // Starts: floor that walks out, within reach of the pocket, spread round it by bearing.
      // **And not under it by more than her hop**: nothing lifts her higher
      // than her jump's apex (#891 — off her feet she takes no step), so a
      // walk or a hop from a floor further down than that never ends in the
      // pocket. A deck over the room (the lobby's) is all such pockets.
      const lowest = pocket.reduce((low, cell) => Math.min(low, cell.y), Infinity);
      const candidates = floor.out
        // flat-ok: a hotel room is its own flat space off the sphere; a pocket's floor against a floor round it, in it
        .filter((cell) => lowest - cell.y <= JUMP_APEX_HEIGHT + REACH_SLACK)
        .filter((cell) => pocket.some((p) => Math.hypot(p.x - cell.x, p.z - cell.z) <= ENTRY_REACH))
        .map((cell) => ({ cell, bearing: Math.atan2(cell.x - cx, cell.z - cz), distance: Math.hypot(cell.x - cx, cell.z - cz) }))
        .sort((a, b) => a.bearing - b.bearing || a.distance - b.distance);
      if (candidates.length === 0) overHerReach += 1;
      const step = Math.max(1, candidates.length / ENTRY_STARTS);
      const starts: FloorCell[] = [];
      for (let i = 0; i < candidates.length && starts.length < ENTRY_STARTS; i += step) starts.push(candidates[Math.floor(i)]!.cell);
      for (const start of starts) {
        const toward = Math.atan2(cx - start.x, cz - start.z);
        for (let k = -3; k <= 3; k += 1) {
          const heading = toward + (k * Math.PI) / 8;
          for (const hop of [false, true]) {
            standBody(start.x, start.y, start.z);
            driveBody(ENTRY_SECONDS, Math.sin(heading), Math.cos(heading), hop);
            judge(`${hop ? 'a hop' : 'a walk'} from local ${localOf(room, start.x, start.y, start.z)} heading ${(heading * 180 / Math.PI).toFixed(0)}°`);
          }
        }
      }
    }
    // Every furniture top she stands on, walked off eight ways: one cell of each
    // patch of floor raised above the way out's own, and under her hop.
    const raised = floor.out.filter(
      (cell) => cell.y > floor.door.y + 0.2 && cell.y < floor.door.y + JUMP_APEX_HEIGHT && (!near || Math.hypot(cell.x - near.x, cell.z - near.z) < nearReach),
    );
    const tops = patchesOf(floor, raised, 0.05);
    for (const top of tops) {
      const cell = top[0]!;
      for (let k = 0; k < 8; k += 1) {
        const heading = (k / 8) * Math.PI * 2;
        standBody(cell.x, cell.y, cell.z);
        driveBody(ENTRY_SECONDS, Math.sin(heading), Math.cos(heading));
        judge(`walking off the top at local ${localOf(room, cell.x, cell.y, cell.z)} heading ${(heading * 180 / Math.PI).toFixed(0)}°`);
      }
    }
    // **Every edge of the floor, hopped at.** A pocket can be finer than this
    // lattice — the wedge behind two corridor statues (re-review of f8cc85b9)
    // is about 0.28 × 0.32 m of room for her centre, so no cell centre lands in
    // it and the walks above are never aimed at it — but a hop at its mouth
    // puts her in it. So from every cell of floor that walks out, toward every
    // neighbouring cell that is not such floor, a hop with the stick held on.
    const outAt = new Set(floor.out.map((cell) => `${Math.round(cell.x * 100)},${Math.round(cell.z * 100)}`));
    let edgeHops = 0;
    for (const cell of floor.out) {
      if (near && Math.hypot(cell.x - near.x, cell.z - near.z) >= nearReach) continue;
      for (let dx = -1; dx <= 1; dx += 1) {
        for (let dz = -1; dz <= 1; dz += 1) {
          if (dx === 0 && dz === 0) continue;
          if (outAt.has(`${Math.round((cell.x + dx * NAV_CELL) * 100)},${Math.round((cell.z + dz * NAV_CELL) * 100)}`)) continue;
          edgeHops += 1;
          const len = Math.hypot(dx, dz);
          standBody(cell.x, cell.y, cell.z);
          driveBody(EDGE_HOP_SECONDS, dx / len, dz / len, true);
          driveBody(0.5, 0, 0);
          judge(`a hop from local ${localOf(room, cell.x, cell.y, cell.z)} heading ${((Math.atan2(dx, dz) * 180) / Math.PI).toFixed(0)}°`);
        }
      }
    }
    return { pockets: pockets.length, overHerReach, cells: cut.length, tops: tops.length, edgeHops, tries, endedCut, traps, trapEnds };
  };

  // CONTROL, before any room is read: a pen she hops into and cannot get out of.
  let controlled = false;
  const lobbyFloor = walkableFloor(LOBBY);
  if (typeof lobbyFloor === 'string') {
    problems.push(`probe 33 CONTROL could not run: ${lobbyFloor}`);
  } else {
    // Big enough inside that a hop over its wall comes down inside it: she runs
    // at full speed within a fifth of a second (`PLAYER_ACCELERATION`) and a
    // hop carries her five metres and more, so a pen a hop clears in one is a
    // pen she is never in (#891: measured, a 2.4 m pen caught her 0 times in
    // 287 tries, and the control "passed" on a trap elsewhere in the lobby).
    const PEN_HALF = 2.5;
    const PEN_WALL = 0.15;
    // Over all she can reach from the floor — her hop's apex: off her feet she
    // takes no step, and nothing steeper than she climbs lifts her past her
    // jump (#891) — so she cannot jump out, and under her reach from the block
    // beside it, the one way in. (It was her apex and a step, 2.0 m, when a
    // step could be taken in the air: from the 0.5 m block that is 1.78 m of
    // reach against it, and the control's one way in was gone.)
    const PEN_TOP = JUMP_APEX_HEIGHT + 0.2;
    // The block: a step up from the floor, against the pen's -Z wall outside.
    const BLOCK_TOP = 0.5; // a step, under BUILDING_STEP_UP: she walks up onto it
    const BLOCK_HALF_X = 0.9;
    const BLOCK_HALF_Z = 0.7;
    // Open floor for it: a spot whose every cell under the pen, the block and
    // half a metre round them walks out, at the way out's own floor.
    const SIDE_CELLS = Math.ceil((PEN_HALF + 2 * PEN_WALL + 0.5) / NAV_CELL);
    const BLOCK_CELLS = Math.ceil((PEN_HALF + 3 * PEN_WALL + 2 * BLOCK_HALF_Z + 0.5) / NAV_CELL);
    // flat-ok: the lobby is its own flat space off the sphere; a cell's floor against the way out's, in it
    const atDoorFloor = (cell: FloorCell): boolean => Math.abs(cell.y - lobbyFloor.door.y) < 0.05;
    const open = new Set(lobbyFloor.out.filter(atDoorFloor).map((cell) => `${cell.x.toFixed(2)},${cell.z.toFixed(2)}`));
    const spot = lobbyFloor.out.find((cell) => {
      if (!atDoorFloor(cell)) return false;
      for (let dx = -SIDE_CELLS; dx <= SIDE_CELLS; dx += 1) {
        for (let dz = -BLOCK_CELLS; dz <= SIDE_CELLS; dz += 1) {
          if (!open.has(`${(cell.x + dx * NAV_CELL).toFixed(2)},${(cell.z + dz * NAV_CELL).toFixed(2)}`)) return false;
        }
      }
      return true;
    });
    if (!spot) {
      problems.push(`probe 33 CONTROL could not run: no ${(2 * SIDE_CELLS * NAV_CELL).toFixed(1)} × ${((SIDE_CELLS + BLOCK_CELLS) * NAV_CELL).toFixed(1)} m of open floor in the lobby to stand the pen and its block on`);
    } else {
      const c = PEN_HALF + PEN_WALL;
      // Four walls in the world her body lives in, which is the world the
      // router is laid from: the pen is a pocket to both.
      const R = physics.R;
      const penY = spot.y + PEN_TOP / 2;
      // The walls' thickness is a half-width, so the solids' half-extents are it.
      const penHalf = c + PEN_WALL;
      const penSolids = [
        R.ColliderDesc.cuboid(penHalf, PEN_TOP / 2, PEN_WALL).setTranslation(spot.x, penY, spot.z - c),
        R.ColliderDesc.cuboid(penHalf, PEN_TOP / 2, PEN_WALL).setTranslation(spot.x, penY, spot.z + c),
        R.ColliderDesc.cuboid(PEN_WALL, PEN_TOP / 2, penHalf).setTranslation(spot.x - c, penY, spot.z),
        R.ColliderDesc.cuboid(PEN_WALL, PEN_TOP / 2, penHalf).setTranslation(spot.x + c, penY, spot.z),
      ].map((desc) => physics.addStatic(desc, 'probe 33 control pen'));
      // The block: a top to walk up onto, and her body's floor.
      const blockZ = spot.z - c - PEN_WALL - BLOCK_HALF_Z;
      penSolids.push(physics.addStatic(R.ColliderDesc.cuboid(BLOCK_HALF_X, BLOCK_TOP / 2, BLOCK_HALF_Z).setTranslation(spot.x, spot.y + BLOCK_TOP / 2, blockZ), 'probe 33 control block'));
      physics.stepWorld();
      const penned = walkableFloor(LOBBY);
      const found = typeof penned === 'string' ? null : attack(penned, { x: spot.x, z: spot.z }, PEN_HALF + 1);
      // Only a trap inside the pen is the control's: one elsewhere in the lobby is the rooms' business, below.
      const inPen = found ? found.trapEnds.filter((end) => Math.abs(end.x - spot.x) < c && Math.abs(end.z - spot.z) < c).length : 0;
      for (const solid of penSolids) physics.remove(solid);
      physics.stepWorld();
      if (!found || inPen === 0) {
        problems.push(
          `probe 33 CONTROL FAILED: a pen of ${PEN_TOP.toFixed(2)} m walls round local ${localOf(LOBBY, spot.x, spot.y, spot.z)}, a ${BLOCK_TOP} m block outside its -Z wall, ` +
            `came back with ${found ? `${found.pockets} pocket(s), ${found.tries} tries, ${found.endedCut} ending in it, no trap in the pen (${found.traps.length} elsewhere)` : 'no floor measured'} — ` +
            'the instrument cannot see a trap it was handed, so nothing it says about the rooms means anything',
        );
      } else {
        controlled = true;
        process.stderr.write(
          `probe 33 control: a pen of ${PEN_TOP.toFixed(2)} m walls round local ${localOf(LOBBY, spot.x, spot.y, spot.z)}, a ${BLOCK_TOP} m block outside its -Z wall to hop in from — ` +
            `${found.pockets} pocket, ${found.tries} tries, ${inPen} trapped her in the pen (e.g. ${found.traps[0]})\n`,
        );
      }
    }
  }

  const trapSummaries: string[] = [];
  if (controlled) {
    for (const room of ROOMS) {
      const floor = walkableFloor(room);
      if (typeof floor === 'string') {
        problems.push(`probe 33: ${floor}`);
        continue;
      }
      const attackStarted = performance.now();
      const found = attack(floor, null);
      trapSummaries.push(
        `${room.space}: ${found.pockets} pocket(s) of floor she cannot walk out of (${(found.cells * NAV_CELL * NAV_CELL).toFixed(2)} m²; ` +
          `${found.overHerReach} of them over her hop from every floor in reach, not attacked), ` +
          `${found.tops} top(s) to walk off, ${found.edgeHops} hop(s) at its edges; ${found.tries} tries, ${found.endedCut} ended off the floor that walks out, ` +
          `${found.traps.length} trapped her (${((performance.now() - attackStarted) / 1000).toFixed(0)} s)`,
      );
      if (found.traps.length > 0) {
        problems.push(
          `probe 33: ${room.space} has a pocket she gets into and cannot walk out of — ${found.traps.length} way(s) in, e.g.\n      ` +
            found.traps.slice(0, 6).join('\n      '),
        );
      }
    }
  }
  process.stderr.write(
    `probe 33 pockets — ${controlled ? `${trapSummaries.length} room(s) attacked` : 'ASSERTS NOTHING: the control failed'}:\n` +
      trapSummaries.map((line) => `    ${line}\n`).join('') +
      '    (a pocket is aimed at only where a body fits at a lattice cell\'s centre; a nook narrower than that is reached ' +
      'only by the walks aimed at its neighbours and the hops at every edge)\n',
  );
}

/**
 * Probe 34: **a corridor statue is solid as drawn, whichever way she comes at
 * it** (review of #801).
 *
 * The plinth was each statue's only solid, and at 0.4 m it is under the step
 * she walks up, so she stepped onto the puff's plinth and stood 0.83 m from its
 * axis, inside the puff. With a real `Player` on the built corridor, for every
 * statue found by name in the drawn corridor (`hotel.petStatue.<kind>`, built by
 * `petStatue`), never typed here:
 *
 * - **the pet as drawn**: how far it reaches from its axis (`visibleReachXZ` on
 *   the figure stood on the plinth — the drawing, not the collider) and its
 *   drawn top;
 * - **she walks at its axis** from 2 m out, and **hops at it** from 1.75 m
 *   out (onto the plinth, as the review did), on five bearings across the open
 *   side, ±30° (the wall is behind it, and the gaps between plinths are
 *   narrower than she is), the stick held toward the axis for 2 s;
 * - on **every frame**, no point of the pet as drawn is inside her body (her
 *   capsule, `PLAYER_RADIUS` round, feet to `KID_HEIGHT`) by more than 2 cm
 *   for the solver's give. Her body stops against the statue's collider, which
 *   follows the drawing (#891), so the pet's widest reach is not where she is
 *   stopped on a side it does not reach to — what is asked is whether the
 *   drawing is ever inside her;
 * - **every hop ends somewhere she can walk away from**: at a statue, and
 *   **into every gap between two statues**, from its mouth — walked up to it,
 *   then a hop with the stick held on into it, straight and ±15°. The re-review
 *   of f8cc85b9 found the gap: 1.10 m between two plinths' solids, and she is
 *   1.24 m wide, so one hop put her in the wedge behind it, against the wall,
 *   where no walk moved her at all. "Walk away" is probe 33's answer
 *   (`walkOutOf`): onto floor that walks out to the room's way out;
 * - **the pet stays inside its footprint**: the drawn pet's reach is no more
 *   than the keep-out disc `HotelProps` registered for it, the footprint
 *   doorways and guests keep clear of.
 *
 * **The control, first**: the same marches aimed at open floor 1.6 m into the
 * corridor in front of each statue must arrive within 0.1 m of it, so a statue
 * stopping her is the statue's doing, not a march that never got there. And
 * every march must start where it says: a start with something on it puts her
 * down elsewhere, and that march is not the one described. Both caught the
 * first draft: she was stood on her start still carrying the last march's
 * speed, and slid as far as 0.83 m off it.
 */
{
  const STATUE_PREFIX = 'hotel.petStatue.';
  const GIVE = 0.02;
  const corridorShell = hotel.hotelRoot.children.find((child) => child.name === `hotel:${CORRIDOR.space}`);
  const statues: { kind: string; x: number; z: number; reach: number; top: number; points: Vector3[] }[] = [];
  /**
   * The pet's own drawn vertices, in the world: what must never be inside her.
   * The pieces a solid is made from (`drawnPieces`, the one owner): the body as
   * drawn, without its ink outline, which is a line round the drawing.
   */
  const drawnPoints = (figure: Object3D): Vector3[] => {
    const points: Vector3[] = [];
    for (const { geometry, matrix } of drawnPieces(figure)) {
      const position = geometry.getAttribute('position');
      for (let i = 0; i < position.count; i += 1) points.push(new Vector3().fromBufferAttribute(position, i).applyMatrix4(matrix));
    }
    return points;
  };
  corridorShell?.updateMatrixWorld(true);
  corridorShell?.traverse((object) => {
    if (!object.name.startsWith(STATUE_PREFIX)) return;
    const figure = object.children.find((child) => !(child instanceof Mesh));
    if (!figure) return;
    const at = object.getWorldPosition(new Vector3());
    statues.push({
      kind: object.name.slice(STATUE_PREFIX.length),
      x: at.x,
      z: at.z,
      reach: visibleReachXZ(figure),
      top: figure.position.y + visibleBounds(figure).top,
      points: drawnPoints(figure),
    });
  });
  if (statues.length !== STATUE_KINDS.length) {
    problems.push(
      `probe 34: found ${statues.length} corridor statue(s) named ${STATUE_PREFIX}<kind> where STATUE_KINDS has ${STATUE_KINDS.length} — ` +
        'the probe cannot find what it measures',
    );
  } else {
    const corridorFloor = walkableFloor(CORRIDOR);
    if (typeof corridorFloor === 'string') problems.push(`probe 34: ${corridorFloor}`);
    /** Hops that left her somewhere no walk gets her out of. */
    const stranded: string[] = [];
    let judged = 0;
    /** After a hop: can she walk away from where it put her (probe 33's `walkOutOf`)? */
    const walksAway = (what: string): void => {
      if (typeof corridorFloor === 'string') return;
      judged += 1;
      const { x, y, z } = trapBody.position.clone();
      if (corridorFloor.walksOut(x, y, z) || walkOutOf(corridorFloor, x, y, z) >= 0) return;
      stranded.push(`${what} leaves her at /spawn?pos=${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)}, and no walk or hop of ${WALK_OUT_WAYS} ways each gets her out`);
    };
    /**
     * How near a statue's top her feet may be and still count as over it, metres:
     * a march only counts the frames her feet are under its top less this, so a
     * hop that grazes the top is a hop over it, not an approach.
     */
    const OVER_THE_TOP = 0.15;
    const bearings = [-30, -15, 0, 15, 30].map((degrees) => (degrees * Math.PI) / 180);
    const marches = [
      { how: 'walks', from: 2, hop: false },
      { how: 'hops', from: 1.75, hop: true },
    ] as const;
    /** Where {@link march}'s closest frame had her, as a link that stands her there. */
    let closestAt = '';
    /** The march's worst frame for the drawing: how far a drawn point came inside her body, how many did, and where she was. */
    let deepest = -Infinity;
    let deepestCount = 0;
    let deepestAt = '';
    /** How far inside her capsule `point` is (positive inside), her feet at `feet`. */
    const into = (point: Vector3, feet: Vector3): number => {
      const low = feet.y + PLAYER_RADIUS;
      const high = feet.y + KID_HEIGHT - PLAYER_RADIUS;
      const y = Math.min(high, Math.max(low, point.y)); // flat-ok: the hotel corridor is its own flat space off the sphere; her capsule stands along +y
      return PLAYER_RADIUS - Math.hypot(point.x - feet.x, point.y - y, point.z - feet.z);  // flat-ok: a distance from her body to a drawn point in an interior's flat plate
    };
    /** One march at (`tx`, `tz`) from `from` m out along `bearing`: the closest her centre came on any frame her feet were under `under`. */
    /** Marches whose start was not where she was stood: something was there, so the march is not the one described. */
    const misplaced: string[] = [];
    const march = (tx: number, tz: number, bearing: number, from: number, hop: boolean, under: number, drawn: readonly Vector3[] = []): number => {
      const startX = tx + Math.sin(bearing) * from;
      const startZ = tz + Math.cos(bearing) * from;
      standBody(startX, 0, startZ);
      const off = Math.hypot(trapBody.position.x - startX, trapBody.position.z - startZ);
      if (off > 0.05) {
        misplaced.push(`local (${(startX - CORRIDOR.originX).toFixed(2)}, ${(startZ - CORRIDOR.originZ).toFixed(2)}) put her ${off.toFixed(2)} m away`);
      }
      let closest = Infinity;
      closestAt = 'never under';
      deepest = -Infinity;
      deepestCount = 0;
      deepestAt = 'never';
      const look = (): boolean => {
        const gap = Math.hypot(trapBody.position.x - tx, trapBody.position.z - tz);
        const { x, y, z } = trapBody.position;
        if (y < under && gap < closest) {
          closest = gap;
          closestAt = `/spawn?pos=${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)}`;
        }
        let worst = -Infinity;
        let count = 0;
        for (const point of drawn) {
          const depth = into(point, trapBody.position);
          if (depth > GIVE) count += 1;
          if (depth > worst) worst = depth;
        }
        if (worst > deepest) {
          deepest = worst;
          deepestCount = count;
          deepestAt = `/spawn?pos=${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)}`;
        }
        return false;
      };
      look();
      driveBody(2, -Math.sin(bearing), -Math.cos(bearing), hop, look, 1);
      return closest;
    };
    // The control: open floor 1.6 m in front of each statue.
    let controlWorst = 0;
    let controlWorstLine = 'none';
    for (const statue of statues) {
      for (const bearing of bearings) {
        for (const { how, from, hop } of marches) {
          const closest = march(statue.x, statue.z + 1.6, bearing, from, hop, Infinity);
          if (closest > controlWorst) {
            controlWorst = closest;
            controlWorstLine =
              `she ${how} at open floor 1.6 m in front of the ${statue.kind} statue from ${from} m out on a bearing of ` +
              `${((bearing * 180) / Math.PI).toFixed(0)}° and gets no nearer than ${closest.toFixed(2)} m, closest at ${closestAt}`;
          }
        }
      }
    }
    const controlled = controlWorst <= 0.1 && misplaced.length === 0;
    if (controlWorst > 0.1) {
      problems.push(
        `probe 34 CONTROL FAILED: ${controlWorstLine}, so a march stopping short of a statue would say nothing about the statue`,
      );
    }
    const inside: string[] = [];
    let worstMargin = Infinity;
    let worstLine = 'none';
    let counted = 0;
    for (const statue of statues) {
      for (const bearing of bearings) {
        for (const { how, from, hop } of marches) {
          counted += 1;
          const closest = march(statue.x, statue.z, bearing, from, hop, statue.top - OVER_THE_TOP, statue.points);
          const margin = -deepest;
          const line =
            `she ${how} at the ${statue.kind} statue from ${from} m out on a bearing of ${((bearing * 180) / Math.PI).toFixed(0)}° ` +
            `and comes within ${closest.toFixed(3)} m of its axis; the pet's drawing comes ${(deepest * 100).toFixed(1)} cm into her body ` +
            `at worst (${deepestCount} of its ${statue.points.length} drawn points past the ${GIVE * 100} cm give)`;
          if (margin < worstMargin) {
            worstMargin = margin;
            worstLine = line;
          }
          if (deepest > GIVE) inside.push(`${line} — inside the ${statue.kind}, at ${deepestAt}`);
          if (hop) {
            driveBody(0.5, 0, 0);
            walksAway(`a hop at the ${statue.kind} statue from ${from} m out on a bearing of ${((bearing * 180) / Math.PI).toFixed(0)}°`);
          }
        }
      }
    }
    // Into every gap between two statues, from its mouth: walked up to it, then
    // a hop with the stick held on into it.
    const row = [...statues].sort((a, b) => a.x - b.x);
    let gapHops = 0;
    let narrowest = Infinity;
    for (let i = 0; i + 1 < row.length; i += 1) {
      const a = row[i]!;
      const b = row[i + 1]!;
      const midX = (a.x + b.x) / 2;
      const midZ = (a.z + b.z) / 2;
      // The gap between the two solids, measured: from the middle, out along
      // the row each way until a body of no size meets something solid.
      let half = 0;
      for (; half < 3; half += 0.005) {
        if (!physics.standsClear({ radius: 0.005, height: 0.02 }, midX + half, 0.1, midZ, { exclude: trapCollider, people: false })) break;
      }
      narrowest = Math.min(narrowest, 2 * half);
      for (const lean of [-15, 0, 15].map((degrees) => (degrees * Math.PI) / 180)) {
        gapHops += 1;
        standBody(midX, 0, midZ + 1.4);
        driveBody(1.5, Math.sin(lean), -Math.cos(lean));
        driveBody(1.5, Math.sin(lean), -Math.cos(lean), true);
        driveBody(0.5, 0, 0);
        walksAway(
          `a hop into the gap between the ${a.kind} and ${b.kind} statues (${(2 * half).toFixed(2)} m between their solids, she is ` +
            `${(2 * PLAYER_RADIUS).toFixed(2)} m wide) from its mouth, leaning ${((lean * 180) / Math.PI).toFixed(0)}°`,
        );
      }
    }
    // The pet inside its footprint: the keep-out disc `HotelProps` registered at
    // each statue, against the drawn pet's reach.
    const overhangs: string[] = [];
    for (const statue of statues) {
      const disc = hotel.propKeepOuts.find(
        (keepOut) =>
          keepOut.room === CORRIDOR &&
          Math.hypot(CORRIDOR.originX + keepOut.x - statue.x, CORRIDOR.originZ + keepOut.z - statue.z) < 0.01,
      );
      if (!disc) overhangs.push(`the ${statue.kind} statue has no keep-out registered at its own spot`);
      else if (statue.reach > disc.radius + 1e-6) {
        overhangs.push(`the ${statue.kind} reaches ${statue.reach.toFixed(3)} m from its axis, past its ${disc.radius.toFixed(3)} m footprint`);
      }
    }
    if (overhangs.length > 0) problems.push(`probe 34: a statue's pet is wider than its footprint — ${overhangs.join('; ')}`);
    if (stranded.length > 0) {
      problems.push(`probe 34: ${stranded.length} of ${judged} hops at the corridor statues strand her:\n      ${stranded.join('\n      ')}`);
    }
    if (inside.length > 0) {
      problems.push(`probe 34: ${inside.length} of ${counted} marches at a corridor statue put her inside the pet:\n      ${inside.join('\n      ')}`);
    }
    if (misplaced.length > 0) {
      problems.push(`probe 34: ${misplaced.length} march(es) could not start where they say — ${misplaced.slice(0, 4).join('; ')}`);
    }
    process.stderr.write(
      `probe 34 statues — ${controlled ? `${statues.length} statues, ${counted} marches (a walk and a hop on ${bearings.length} bearings each)` : 'ASSERTS NOTHING: the control failed'}; ` +
        `closest: ${worstLine}; control: marches at open floor came within ${controlWorst.toFixed(3)} m of it; ` +
        `${gapHops} hops into the ${row.length - 1} gaps (narrowest ${narrowest.toFixed(2)} m between solids, she is ${(2 * PLAYER_RADIUS).toFixed(2)} m wide); ` +
        `${judged} hops judged, ${stranded.length} stranded her; every pet inside its footprint: ${overhangs.length === 0 ? 'yes' : 'NO'}\n`,
    );
  }
}

/**
 * Probe 35: **her walk-in wardrobe** (Jim, 16 Dec 2026) — solid as drawn, a
 * floor she walks into and back out of, and no floor of her room lost to it
 * but its own. With a real `Player` on the built suite:
 *
 * - **solid as drawn**: she walks, and hops, from the open floor in front of
 *   it at eight places on it — both doors' tips and middles, the clothes, the
 *   rail's two ends and its west wall — and on every frame no point of it as
 *   drawn is inside her body by more than 2 cm;
 * - **its doors**: shut, she cannot walk or hop in; with the game's frames
 *   played they open as she comes, walking or running, without stopping her,
 *   shut behind her once she is out, and are never inside her by more than
 *   2 cm on the way; they wait for anybody stood where they swing; and from
 *   where she is left when she is done, no way she pushes leaves her stuck;
 * - **walks in, and out**: from in front of it, where `/hotel-wardrobe`
 *   stands her (`SUITE_WARDROBE_STAND`), she walks north into it, and
 *   `walkedIntoWardrobe` — the game's own question — says so exactly once;
 *   then she walks south, out past its doors, and it does not say so again;
 * - **dressed, and out**: where she is dressed, and where "All done!" leaves
 *   her (`SUITE_WARDROBE_DRESSING_SPOT`, Jim's 21 Dec camera scene), stands
 *   clear of it as drawn; from there she walks south out past its doors and
 *   `walkedIntoWardrobe` never says she walked in; and its floor walks out to
 *   the suite's way out;
 * - **its floor is her room's**: the floor between its walls walks out to
 *   the suite's way out (`walkableFloor`, probe 33's instrument). **Control**:
 *   a board across its mouth must make that same floor not walk out, or the
 *   instrument cannot tell a sealed wardrobe from an open one;
 * - **it takes no floor but its own**: every cell of the suite that walks out
 *   with the wardrobe's colliders switched off still walks out with them on,
 *   unless it is under the wardrobe or within her radius and a cell of it —
 *   so no doorway, bed or seat she is invited to is cut off by it.
 *   **Control**: with the wardrobe off, a board across the middle bedroom's
 *   doorway must lose floor by this same count, or it cannot see a loss.
 *
 * Red runs: `CHECK_HOTEL_REMOVE='hotel wardrobe'` (drawn, and not solid),
 * `CHECK_HOTEL_PROVE=wardrobe-doors` (its doors do not turn, and stand open
 * where they should be shut), `CHECK_HOTEL_PROVE=wardrobe-leave` (she is left
 * where she was dressed, as she was at first), `CHECK_HOTEL_PROVE=wardrobe-shut` (a board across its mouth, counted as
 * part of it) and `CHECK_HOTEL_PROVE=wardrobe-spill` (a wall from its west
 * door to the bedroom's south partition, counted as part of it).
 */
{
  const GIVE = 0.02;
  const W = SUITE_WARDROBE;
  const foot = wardrobeFootprint();
  const halfW = W.width / 2;
  const railZ = W.backZ + W.panel + W.rail / 2;
  const world2 = (lx: number, lz: number): { x: number; z: number } => ({ x: SUITE.originX + lx, z: SUITE.originZ + lz });
  const local = (x: number, z: number): string => `local (${(x - SUITE.originX).toFixed(2)}, ${(z - SUITE.originZ).toFixed(2)})`;
  const stand = world2(SUITE_WARDROBE_STAND.x, SUITE_WARDROBE_STAND.z);
  const floorY = surfaceAt(stand.x, stand.z, 3);
  const { R } = physics;
  const proof = process.env['CHECK_HOTEL_PROVE'];
  if (proof === 'wardrobe-shut') {
    const mouth = world2(W.x, SUITE_WARDROBE_FRONT_Z + 0.05);
    physics.addStatic(R.ColliderDesc.cuboid(halfW, W.height / 2, 0.05).setTranslation(mouth.x, floorY + W.height / 2, mouth.z), WARDROBE_KIND);
    physics.stepWorld();
    process.stderr.write(`[CHECK_HOTEL_PROVE=wardrobe-shut] a board across the wardrobe's mouth at ${local(mouth.x, mouth.z)}\n`);
  }
  if (proof === 'wardrobe-spill') {
    const southWall = clearFloorAround(SUITE, foot.minX, foot.maxZ + 0.5).maxZ;
    const length = southWall - foot.maxZ;
    const middle = world2(foot.minX + 0.05, foot.maxZ + length / 2);
    physics.addStatic(R.ColliderDesc.cuboid(0.05, W.height / 2, length / 2).setTranslation(middle.x, floorY + W.height / 2, middle.z), WARDROBE_KIND);
    physics.stepWorld();
    process.stderr.write(`[CHECK_HOTEL_PROVE=wardrobe-spill] a wall from the west door's tip to the partition at ${local(middle.x, middle.z)}\n`);
  }

  // All but the doors' own section is measured with them open, as she finds them.
  const doors = hotel.wardrobeDoors;
  if (!doors) problems.push('probe 35: her wardrobe has no doors');
  doors?.set(true);
  physics.stepWorld();
  const suiteShell = hotel.hotelRoot.children.find((child) => child.name === `hotel:${SUITE.space}`);
  const parts: Object3D[] = [];
  suiteShell?.updateMatrixWorld(true);
  suiteShell?.traverse((object) => {
    if (object.name.startsWith('hotel.wardrobe.')) parts.push(object);
  });
  const points: Vector3[] = [];
  for (const { geometry, matrix } of drawnPieces(parts)) {
    const position = geometry.getAttribute('position');
    for (let i = 0; i < position.count; i += 1) points.push(new Vector3().fromBufferAttribute(position, i).applyMatrix4(matrix));
  }
  const colliders: ReturnType<typeof physics.addStatic>[] = [];
  physics.world.forEachCollider((collider) => {
    if (physics.infoOf(collider)?.what === WARDROBE_KIND) colliders.push(collider);
  });

  if (parts.length === 0 || colliders.length === 0) {
    problems.push(
      `probe 35: found ${parts.length} drawn piece(s) named hotel.wardrobe.* in ${SUITE.space} and ${colliders.length} collider(s) ` +
        `that say they are '${WARDROBE_KIND}' — the probe cannot find what it measures`,
    );
  } else {
    // ---- solid as drawn
    const into = (point: Vector3, feet: Vector3): number => {
      const low = feet.y + PLAYER_RADIUS;
      const high = feet.y + KID_HEIGHT - PLAYER_RADIUS;
      const y = Math.min(high, Math.max(low, point.y)); // flat-ok: the hotel suite is its own flat space off the sphere; her capsule stands along +y
      return PLAYER_RADIUS - Math.hypot(point.x - feet.x, point.y - y, point.z - feet.z); // flat-ok: her body to a drawn point in an interior's flat plate
    };
    const targets: readonly (readonly [string, number, number])[] = [
      ['the west door tip', W.x - halfW + W.door / 2, foot.maxZ],
      ['the west door middle', W.x - halfW + W.door / 2, (SUITE_WARDROBE_FRONT_Z + foot.maxZ) / 2],
      ['the east door tip', W.x + halfW - W.door / 2, foot.maxZ],
      ['the east door middle', W.x + halfW - W.door / 2, (SUITE_WARDROBE_FRONT_Z + foot.maxZ) / 2],
      ['the clothes', W.x, railZ],
      ['the rail\'s west end', W.x - halfW + W.panel + 0.15, railZ],
      ['the rail\'s east end', W.x + halfW - W.panel - 0.15, railZ],
      ['its west wall', W.x - halfW, (W.backZ + SUITE_WARDROBE_FRONT_Z) / 2],
    ];
    const startZ = clearFloorAround(SUITE, W.x, foot.maxZ + 0.5).maxZ - PLAYER_RADIUS - 0.4;
    const starts = [-1.8, -0.9, 0, 0.9].map((dx) => world2(W.x + dx, startZ));
    const inside: string[] = [];
    let marched = 0;
    let skipped = 0;
    let worst = -Infinity;
    let worstLine = 'none';
    for (const start of starts) {
      if (!bodyClear(start.x, floorY, start.z)) {
        skipped += targets.length * 2;
        continue;
      }
      for (const [name, tx, tz] of targets) {
        const target = world2(tx, tz);
        for (const hop of [false, true]) {
          standBody(start.x, floorY, start.z);
          marched += 1;
          let deepest = -Infinity;
          let deepestCount = 0;
          let deepestAt = '';
          const look = (): boolean => {
            let worstHere = -Infinity;
            let count = 0;
            for (const point of points) {
              const depth = into(point, trapBody.position);
              if (depth > GIVE) count += 1;
              if (depth > worstHere) worstHere = depth;
            }
            if (worstHere > deepest) {
              deepest = worstHere;
              deepestCount = count;
              const { x, y, z } = trapBody.position;
              deepestAt = `/spawn?pos=${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)}`;
            }
            return false;
          };
          look();
          driveBody(2, target.x - start.x, target.z - start.z, hop, look, 1);
          const line =
            `she ${hop ? 'hops' : 'walks'} from ${local(start.x, start.z)} at ${name} and its drawing comes ` +
            `${(deepest * 100).toFixed(1)} cm into her body (${deepestCount} point(s) past ${GIVE * 100} cm), deepest at ${deepestAt}`;
          if (deepest > worst) {
            worst = deepest;
            worstLine = line;
          }
          if (deepest > GIVE) inside.push(line);
        }
      }
    }
    if (marched === 0) problems.push(`probe 35: none of the ${starts.length} starts in front of the wardrobe is clear floor — it asserts nothing about its solids`);
    if (inside.length > 0) {
      problems.push(`probe 35: ${inside.length} of ${marched} marches at her wardrobe put her inside it as drawn:\n      ${inside.slice(0, 6).join('\n      ')}`);
    }

    // ---- walks in, and out
    standBody(stand.x, floorY, stand.z);
    let firedIn = 0;
    let deepestIn = Infinity;
    driveBody(1.5, 0, -1, false, () => {
      if (walkedIntoWardrobe(trapBody)) firedIn += 1;
      deepestIn = Math.min(deepestIn, trapBody.position.z - SUITE.originZ);
      return false;
    }, 1);
    let firedOut = 0;
    driveBody(1.5, 0, 1, false, () => {
      if (walkedIntoWardrobe(trapBody)) firedOut += 1;
      return false;
    }, 1);
    const outZ = trapBody.position.z - SUITE.originZ;
    if (firedIn !== 1) {
      problems.push(
        `probe 35: walking north into her wardrobe from where "All done!" leaves her (${local(stand.x, stand.z)}), ` +
          `walkedIntoWardrobe said so ${firedIn} time(s), not once — she got as far as local z ${deepestIn.toFixed(2)}, ` +
          `its doors' tips are at ${foot.maxZ.toFixed(2)} and its front at ${SUITE_WARDROBE_FRONT_Z.toFixed(2)}`,
      );
    }
    if (firedOut !== 0) problems.push(`probe 35: walking back out of her wardrobe, walkedIntoWardrobe said she walked in ${firedOut} time(s)`);
    if (outZ <= foot.maxZ) {
      problems.push(`probe 35: walking south out of her wardrobe for 1.5 s she ends at local z ${outZ.toFixed(2)}, not past its doors' tips (${foot.maxZ.toFixed(2)})`);
    }

    // ---- dressed, and out: where "All done!" leaves her, inside it facing out.
    const dressing = world2(SUITE_WARDROBE_DRESSING_SPOT.x, SUITE_WARDROBE_DRESSING_SPOT.z);
    const dressingFeet = new Vector3(dressing.x, floorY, dressing.z);
    let dressedInto = -Infinity;
    for (const point of points) dressedInto = Math.max(dressedInto, into(point, dressingFeet));
    if (dressedInto > GIVE) {
      problems.push(
        `probe 35: where she is dressed and "All done!" leaves her (${local(dressing.x, dressing.z)}), her wardrobe as drawn comes ` +
          `${(dressedInto * 100).toFixed(1)} cm into her body`,
      );
    }
    standBody(dressing.x, floorY, dressing.z);
    let firedLeaving = 0;
    driveBody(2.5, 0, 1, false, () => {
      if (walkedIntoWardrobe(trapBody)) firedLeaving += 1;
      return false;
    }, 1);
    const leftZ = trapBody.position.z - SUITE.originZ;
    if (firedLeaving !== 0) {
      problems.push(`probe 35: walking out of her wardrobe from where she is dressed, walkedIntoWardrobe said she walked in ${firedLeaving} time(s)`);
    }
    if (leftZ <= foot.maxZ) {
      problems.push(
        `probe 35: walking south for 2.5 s from where she is dressed (${local(dressing.x, dressing.z)}) she ends at local z ` +
          `${leftZ.toFixed(2)}, not past its doors' tips (${foot.maxZ.toFixed(2)})`,
      );
    }

    // ---- its doors
    if (doors) {
      const dead = proof === 'wardrobe-doors';
      const leaves = parts.filter((part) => part.name.startsWith('hotel.wardrobe.door-'));
      const corners = leaves.map((leaf) => {
        const position = (leaf as Mesh).geometry.getAttribute('position');
        return Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i));
      });
      const at = new Vector3();
      const leafInto = (): number => {
        let deep = -Infinity;
        leaves.forEach((leaf, i) => {
          leaf.updateWorldMatrix(true, false);
          for (const corner of corners[i]!) deep = Math.max(deep, into(at.copy(corner).applyMatrix4(leaf.matrixWorld), trapBody.position));
        });
        return deep;
      };
      const walk = (dz: number, seconds: number, sprint: boolean, dx = 0, stopAtDoor = false): number => {
        let deep = -Infinity;
        for (let t = 0; t < seconds; t += 1 / 60) {
          const input = { moveX: dx * trapCamera.right.x + dz * trapCamera.right.z, moveY: dx * trapCamera.forward.x + dz * trapCamera.forward.z, isDown: (key: string) => sprint && key === 'sprint', justPressed: () => false };
          trapClock += 1 / 60;
          trapBody.update({ dt: 1 / 60, elapsed: trapClock, input } as never);
          if (!dead) doors.update(1 / 60, [trapBody.position]);
          physics.step(1 / 60);
          // As the game does (`Game.openWardrobe`): walked in, she is stood where she is dressed.
          if (walkedIntoWardrobe(trapBody)) {
            if (stopAtDoor) return Infinity;
            const spot = world2(SUITE_WARDROBE_DRESSING_SPOT.x, SUITE_WARDROBE_DRESSING_SPOT.z);
            standBody(spot.x, floorY, spot.z);
            dz = 0;
          }
          deep = Math.max(deep, leafInto());
        }
        return deep;
      };
      const faults: string[] = [];
      let shutWalks = 0;
      for (const dx of [-1.6, -0.8, 0, 0.8, 1.6]) {
        for (const hop of [false, true]) {
          const from = world2(W.x + dx, SUITE_WARDROBE_FRONT_Z + 1.2);
          doors.set(dead);
          standBody(from.x, floorY, from.z);
          driveBody(1.5, 0, -1, hop);
          shutWalks += 1;
          const z = trapBody.position.z - SUITE.originZ;
          if (z < SUITE_WARDROBE_FRONT_Z + PLAYER_RADIUS - GIVE) faults.push(`shut, she ${hop ? 'hops' : 'walks'} in at ${dx} m across, to local z ${z.toFixed(2)} (its front is ${SUITE_WARDROBE_FRONT_Z.toFixed(2)})`);
        }
      }
      const inside = world2(SUITE_WARDROBE_DRESSING_SPOT.x, SUITE_WARDROBE_DRESSING_SPOT.z);
      const dressedAt = { x: inside.x, y: floorY, z: inside.z, facing: 0, reach: 0, out: stand };
      // From where she is left, a push any of the eight ways moves her, or takes her back in.
      const leftAt = proof === 'wardrobe-leave' ? inside : stand;
      const ways: string[] = [];
      for (let k = 0; k < 8; k += 1) {
        const a = (k * Math.PI) / 4;
        doors.set(proof === 'wardrobe-leave');
        standBody(leftAt.x, floorY, leftAt.z);
        const back = walk(Math.cos(a), 3, false, Math.sin(a), true) === Infinity;
        const went = Math.hypot(trapBody.position.x - leftAt.x, trapBody.position.z - leftAt.z); // flat-ok: along the suite's flat floor
        ways.push(back ? 'in again' : `${went.toFixed(1)} m`);
        const held = trapBody.position.z - SUITE.originZ < foot.maxZ;
        if (!back && (went < 0.6 || held)) faults.push(`from where she is left, pushing ${Math.round((a * 180) / Math.PI)}° off straight out she ends ${went.toFixed(2)} m away at ${local(trapBody.position.x, trapBody.position.z)}`);
      }
      let live = 0;
      let nearest = -Infinity;
      for (const dx of [-1.1, 0, 1.1]) {
        for (const sprint of [false, true]) {
          doors.set(false);
          const from = world2(W.x + dx, startZ);
          standBody(from.x, floorY, from.z);
          live += 1;
          const how = `${sprint ? 'running' : 'walking'} at ${dx} m across`;
          let deep = walk(-1, 2.5, sprint);
          const inZ = trapBody.position.z - SUITE.originZ;
          if (inZ > SUITE_WARDROBE_FRONT_Z - 1) faults.push(`${how}, she got only to local z ${inZ.toFixed(2)}: its doors kept her out`);
          if (doors.open !== 1) faults.push(`${how}, with her inside its doors stand ${doors.open.toFixed(2)} open`);
          const out = new StepOut(trapBody, dressedAt, 1.5);
          while (!out.done) {
            out.update(1 / 60);
            deep = Math.max(deep, walk(0, 1 / 60, false));
          }
          deep = Math.max(deep, walk(0, 1, false));
          const outAt = trapBody.position.z - SUITE.originZ;
          if (outAt < foot.maxZ) faults.push(`${how}, she came out only to local z ${outAt.toFixed(2)}`);
          if (doors.open !== 0) faults.push(`${how}, a second after she has walked out of it its doors stand ${doors.open.toFixed(2)} open`);
          nearest = Math.max(nearest, deep);
          if (deep > GIVE) faults.push(`${how}, a door came ${(deep * 100).toFixed(1)} cm into her`);
        }
      }
      // Somebody else in the way: a pet's worth of body where the west door swings.
      doors.set(true);
      const pet = new Mesh(new SphereGeometry(0.3));
      const spot = world2(W.x - 1, SUITE_WARDROBE_FRONT_Z + 0.9);
      pet.position.set(spot.x, floorY + 0.35, spot.z);
      pet.updateMatrixWorld(true);
      const petBody = physics.movingSolid(pet, 'smooth', 'probe 35 pet');
      physics.stepWorld();
      walk(0, 1, false);
      const waited = doors.open;
      physics.setMoverEnabled(petBody, false);
      physics.stepWorld();
      walk(0, 1, false);
      if (waited !== 1) faults.push(`with a pet where a door swings, the doors went to ${waited.toFixed(2)} open`);
      if (doors.open !== 0) faults.push(`with that pet gone, its doors stand ${doors.open.toFixed(2)} open`);
      if (faults.length > 0) problems.push(`probe 35: ${faults.length} thing(s) wrong with her wardrobe's doors:\n      ${faults.slice(0, 8).join('\n      ')}`);
      process.stderr.write(`[probe 35 doors] ${shutWalks} marches at them shut, ${live} walks in and out as they open and shut (nearest ${(nearest * 100).toFixed(1)} cm into her), a pet in the way; from where she is left, eight ways: ${ways.join(', ')}: ${faults.length} wrong\n`);
      doors.set(true);
      physics.stepWorld();
    }

    // ---- walking into its doorway opens it, from any way in, at any stride.
    // Jim, 20 Dec 2026: *"more sensitive to walking into it so that it is
    // easier to trigger"*. A body is marched at the doorway (the line between
    // its doors' tips) from bearings either side of straight in, aimed across
    // its width, walking and running, at 1/60 s, 1/30 s and the longest frame.
    // Every walk must open it by the time her middle is DOORWAY_DEPTH past the
    // tips. Before the band reached out past the tips, none did: it started
    // 0.3 m inside the front, 2.3 m in between the doors.
    {
      const DOORWAY_DEPTH = 0.4;
      const tipsZ = world2(W.x, foot.maxZ).z;
      const between = W.width / 2 - W.panel - W.door - PLAYER_RADIUS;
      const strides = [
        { name: 'walking, 1/60 s frames', dt: 1 / 60, sprint: false },
        { name: 'running, 1/60 s frames', dt: 1 / 60, sprint: true },
        { name: 'running, 1/30 s frames', dt: 1 / 30, sprint: true },
        { name: `running, ${MAX_FRAME_DELTA.toFixed(3)} s frames`, dt: MAX_FRAME_DELTA, sprint: true },
      ];
      let walks = 0;
      let blocked = 0;
      let deepest = -Infinity;
      const late: string[] = [];
      for (const stride of strides) {
        for (const degrees of [-60, -45, -30, -15, 0, 15, 30, 45, 60]) {
          for (const across of [-0.8, -0.4, 0, 0.4, 0.8]) {
            const angle = (degrees * Math.PI) / 180;
            const dx = Math.sin(angle);
            const dz = -Math.cos(angle);
            const aim = world2(W.x + across * between, foot.maxZ);
            const startX = aim.x - dx * 2;
            const startZ = aim.z - dz * 2;
            if (!bodyClear(startX, floorY, startZ)) {
              blocked += 1;
              continue;
            }
            standBody(startX, floorY, startZ);
            const input = {
              moveX: dx * trapCamera.right.x + dz * trapCamera.right.z,
              moveY: dx * trapCamera.forward.x + dz * trapCamera.forward.z,
              isDown: (key: string) => stride.sprint && key === 'sprint',
              justPressed: () => false,
            };
            let depth = Number.NaN;
            for (let t = 0; t < 2.5 && Number.isNaN(depth); t += stride.dt) {
              trapClock += stride.dt;
              trapBody.update({ dt: stride.dt, elapsed: trapClock, input } as never);
              physics.step(stride.dt);
              if (walkedIntoWardrobe(trapBody)) depth = tipsZ - trapBody.position.z;
            }
            walks += 1;
            if (Number.isNaN(depth) || depth > DOORWAY_DEPTH) {
              late.push(
                `${stride.name}, ${degrees}° off straight in, aimed ${(across * between).toFixed(2)} m across: ` +
                  (Number.isNaN(depth) ? `never opened, ended at ${local(trapBody.position.x, trapBody.position.z)}` : `opened ${depth.toFixed(2)} m past the doors' tips`),
              );
            } else {
              deepest = Math.max(deepest, depth);
            }
          }
        }
      }
      process.stderr.write(
        `[probe 35 doorway] ${walks} walks at her wardrobe's doorway (${blocked} starts not clear floor); ` +
          `${walks - late.length} opened it with her middle at most ${DOORWAY_DEPTH} m past the doors' tips, the deepest ${deepest.toFixed(2)} m\n`,
      );
      if (walks < 60) problems.push(`probe 35: only ${walks} walks at her wardrobe's doorway had clear floor to start from — it asserts too little`);
      if (late.length > 0) {
        problems.push(
          `probe 35: ${late.length} of ${walks} walks into her wardrobe's doorway did not open it by ${DOORWAY_DEPTH} m past its doors' tips:\n      ${late.slice(0, 6).join('\n      ')}`,
        );
      }
    }

    // ---- reachability: its floor is her room's, and it takes none but its own
    const enabledBefore = colliders.map((collider) => collider.isEnabled());
    const wardrobeSolid = (on: boolean): void => {
      colliders.forEach((collider, index) => collider.setEnabled(on && enabledBefore[index]!));
      physics.stepWorld();
    };
    const keyOf = (cell: { x: number; z: number; y: number }): string => `${cell.x.toFixed(2)},${cell.z.toFixed(2)},${cell.y.toFixed(1)}`;
    const nearWardrobe = (x: number, z: number): boolean => {
      const lx = x - SUITE.originX;
      const lz = z - SUITE.originZ;
      const grow = PLAYER_RADIUS + NAV_CELL;
      return lx > foot.minX - grow && lx < foot.maxX + grow && lz > foot.minZ - grow && lz < foot.maxZ + grow;
    };
    const lostFrom = (before: WalkableFloor, after: WalkableFloor): FloorCell[] => {
      const kept = new Set(after.out.map(keyOf));
      return before.out.filter((cell) => !kept.has(keyOf(cell)) && !nearWardrobe(cell.x, cell.z));
    };
    const inner = world2(W.x, (railZ + W.rail / 2 + PLAYER_RADIUS + SUITE_WARDROBE_FRONT_Z) / 2);
    const board = (x: number, z: number, halfX: number, halfZ: number): ReturnType<typeof physics.addStatic> => {
      const solid = physics.addStatic(R.ColliderDesc.cuboid(halfX, 1.5, halfZ).setTranslation(x, floorY + 1.5, z), 'probe 35 control board');
      physics.stepWorld();
      return solid;
    };
    const unboard = (solid: ReturnType<typeof physics.addStatic>): void => {
      physics.remove(solid);
      physics.stepWorld();
    };

    const withIt = walkableFloor(SUITE);
    wardrobeSolid(false);
    const without = walkableFloor(SUITE);
    // Control: a board across the middle bedroom's doorway, the wardrobe off.
    const bedX = SUITE_BED_SPOTS[MIDDLE_BEDROOM_INDEX]?.[0] ?? 0;
    const clear = clearFloorAround(SUITE, bedX, (foot.minZ + foot.maxZ) / 2);
    const doorway = doorwayClearanceZones(SUITE, PLAYER_RADIUS)
      .filter((zone) => zone.minX < bedX && zone.maxX > bedX && zone.maxZ > clear.maxZ - 1 && zone.minZ < clear.maxZ + 1.5)
      .sort((a, b) => Math.abs((a.minZ + a.maxZ) / 2 - clear.maxZ) - Math.abs((b.minZ + b.maxZ) / 2 - clear.maxZ))[0];
    let doorControlLost = -1;
    if (doorway && typeof without !== 'string') {
      const at = world2((doorway.minX + doorway.maxX) / 2, (doorway.minZ + doorway.maxZ) / 2);
      const solid = board(at.x, at.z, (doorway.maxX - doorway.minX) / 2, 0.15);
      const boarded = walkableFloor(SUITE);
      unboard(solid);
      if (typeof boarded !== 'string') doorControlLost = lostFrom(without, boarded).length;
    }
    wardrobeSolid(true);
    // Control: a board across the wardrobe's mouth, the wardrobe on.
    const mouth = world2(W.x, SUITE_WARDROBE_FRONT_Z + 0.05);
    const seal = board(mouth.x, mouth.z, halfW, 0.05);
    const sealed = walkableFloor(SUITE);
    unboard(seal);
    const sealedWalksOut = typeof sealed === 'string' ? true : sealed.walksOut(inner.x, floorY, inner.z);

    if (typeof withIt === 'string' || typeof without === 'string') {
      problems.push(`probe 35: ${typeof withIt === 'string' ? withIt : without}`);
    } else if (doorControlLost <= 0) {
      problems.push(
        `probe 35 CONTROL FAILED: a board across the middle bedroom's doorway (${doorway ? `x ${doorway.minX.toFixed(2)}…${doorway.maxX.toFixed(2)}` : 'none found'}) ` +
          `lost ${doorControlLost} cell(s) of floor by this probe's count, so a count of 0 for the wardrobe says nothing`,
      );
    } else if (sealedWalksOut) {
      problems.push(
        `probe 35 CONTROL FAILED: with a board across the wardrobe's mouth, the floor inside it at ${local(inner.x, inner.z)} ` +
          'still walks out, so this probe cannot tell a sealed wardrobe from an open one',
      );
    } else {
      const lost = lostFrom(without, withIt);
      const innerOut = withIt.walksOut(inner.x, floorY, inner.z);
      const standOut = withIt.walksOut(stand.x, floorY, stand.z);
      const dressedOut = withIt.walksOut(dressing.x, floorY, dressing.z);
      if (!innerOut) problems.push(`probe 35: the floor inside her wardrobe at ${local(inner.x, inner.z)} does not walk out to the suite's way out — she cannot get in, or cannot get out`);
      if (!standOut) problems.push(`probe 35: the floor in front of her wardrobe at ${local(stand.x, stand.z)}, where /hotel-wardrobe stands her, does not walk out to the suite's way out`);
      if (!dressedOut) problems.push(`probe 35: the floor where she is dressed, ${local(dressing.x, dressing.z)}, where "All done!" leaves her, does not walk out to the suite's way out`);
      if (lost.length > 0) {
        problems.push(
          `probe 35: her wardrobe cuts ${lost.length} cell(s) of her room's floor off from its way out, away from the wardrobe itself — e.g. ` +
            lost.slice(0, 5).map((cell) => `${local(cell.x, cell.z)} y ${cell.y.toFixed(2)}`).join('; '),
        );
      }
      process.stderr.write(
        `probe 35 wardrobe — ${marched} marches at it (${skipped} skipped: start not clear), worst ${(worst * 100).toFixed(1)} cm into her: ${worstLine}; ` +
          `walked in: said ${firedIn}×, out: ${firedOut}×, ended at local z ${outZ.toFixed(2)}; ` +
          `dressed at ${local(dressing.x, dressing.z)}: ${(Math.max(0, dressedInto) * 100).toFixed(1)} cm into her, walked out to local z ${leftZ.toFixed(2)} (said in ${firedLeaving}×), walks out: ${dressedOut ? 'yes' : 'NO'}; ` +
          `inside walks out: ${innerOut ? 'yes' : 'NO'} (control, mouth boarded: ${sealedWalksOut ? 'yes' : 'no'}); ` +
          `${without.out.length} → ${withIt.out.length} cells walk out without → with it, ${lost.length} lost away from it ` +
          `(control, bedroom doorway boarded: ${doorControlLost} lost)\n`,
      );
    }
  }
}

// The people back, now her body has measured the rooms without them.
peopleAway.restore();

// ----------------------------------------------------------------- report

console.log(
  `check:hotel — ${npcs.all.length} children (${hotel.residents.length} of them hotel residents), ` +
    `lowest foot at y=${lowest.toFixed(2)} m after ${SETTLE_SECONDS} s; ` +
    `${mustBeSolid.length + 1} props solid, 3 beds solid and hopped onto; ` +
    `${panes}/${declared} declared window panes built; ${occlusionReport}; ` +
    `${perimeterSamples} perimeter wall samples, ${perimeterSamplesOnPosts} of them walled by a ` +
    `doorway frame's post alone; ` +
    `${crossingsChecked} doorway crossing marches, ${crossingFailures.length} fell short; ` +
    `${furnitureWallPairsChecked} furniture-vs-wall pairs, ${furnitureWallEmbeds.length} embedded, ` +
    `${furnitureWallGrazes.length} grazed (warnings); ` +
    `lobby disco beam and near-wall hide/collision probes ran; ` +
    `disco ball checked against ${discoNeighboursChecked} lobby fixtures; ` +
    `${roomsFlooded} room(s) flood-filled for whole-room reachability.`,
);

if (ACCEPTANCE_SCOPE) {
  for (const problem of problems) {
    console.log(`  CODE (outside acceptance: fixed at cause, never restarted around) ${problem}`);
  }
}
const failing = [...decisions, ...(ACCEPTANCE_SCOPE ? [] : problems)];
if (failing.length > 0) {
  for (const problem of failing) console.error(`  ✗ ${problem}`);
  console.error(`check:hotel FAILED — ${failing.length} problem(s)`);
  process.exit(1);
}
console.log('check:hotel OK');
