/**
 * **Anything solid is somewhere she can land, and nothing she can land on is a
 * way out** — asked of her body on the physics world (#891).
 *
 * ```
 * node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/check-solids.mts
 * ```
 *
 * Jim: *"anything should be jumpable with no special 'floor' being marked to
 * make it so."* Since #891 every solid is a collider built from what is drawn
 * (`physics/solids.ts`), and she is a capsule with a character controller
 * (`physics/CharacterBody.ts`): she walks up what is no taller than her step
 * (`BUILDING_STEP_UP`), jumps onto what is within her jump, and is never
 * inside anything. Every clause here asks **her body** — the real `Player`,
 * frame by frame, with the world stepped as `Game.tick` steps it
 * (`scripts/realPlayer.mts`), or her capsule asked of the physics world
 * where a clause measures the body alone — and nothing else:
 *
 * 1. **Real tops.** Every collider in every space has a finite extent and a
 *    top no higher over its floor than anything in the park stands.
 * 2. **Tops where they are drawn.** Wherever the census stood her on a solid,
 *    the drawn top is under her feet (`lib/drawnTops.mts`).
 * 3. **The precedents land, and her own movement is the instrument.** She
 *    walks or jumps onto a castle bench, a hotel sofa, a library cushion and a
 *    banquet table; and, as controls, onto a test block a metre tall and *not*
 *    onto one 1.6 m tall.
 * 4. **The census.** Everywhere she can reach, walking and jumping, chains
 *    included (`lib/solidReach.mts`), in the park and inside every building,
 *    grouped by what she stands on with a deep link to one of each. A roof
 *    she reaches is hers to reach, reported on stderr, never failed (Jim, 12
 *    Dec 2026: *"not to spoil fun or exploration — if somewhere is physically
 *    reachable, the default is just to let the character reach it"*): what a
 *    roof must not be is a trap, or a top over nothing drawn, and those are
 *    the clauses below and clause 2. No other escape is reached — an
 *    enclosure, the far side of the park's edge, off a building's own
 *    floor — **no landing leaves her body inside anything**, and from every
 *    point along the railway she gets off it again. *That every place she
 *    reaches she gets back from* is **retired** (Jim, 12 Dec 2026; #899): its
 *    controls (`stranded`, `trap`, `jump-doors`, a walled hollow) did not go
 *    red, so a green said nothing; every run says so on stderr.
 * 5. **Marches.** Every kind of solid the engine rework added is walked at
 *    from sixteen bearings, a short stride and the longest frame's stride, and
 *    her body never goes into one.
 * 6. **Headroom.** Every top she reached has room for all of her over it.
 * 7. **The boundary at height.** Her body pushed at the park's edge from the
 *    grass to ten metres up never gets past it.
 * 8. **The train.** Through `Game`'s own wiring — a real `Player` and her
 *    real `Parade` with three pets out, the world stepped every frame — the
 *    train stops at least her own width short of anyone on the line, waits,
 *    goes on once they have gone, and takes her all the way round and lets
 *    her off.
 * 9. **Along the tops, and up the low walls.** Walking the length of every
 *    wall top and rim she reaches, nothing throws her off; and walking into
 *    every face of a low wall, she steps up it where it is no taller than her
 *    step, is held at it where it is taller, never stopped dead at a step,
 *    and gets the same answer on every frame clock. A step-high face where
 *    another solid stands in her step's way — anywhere her body would be,
 *    lifted to the top and carried on along her walk out to her radius
 *    (0.62 m), and with it taken out the same walk steps her up — is crowded,
 *    not refused: counted and printed, not asked. `low-step` proves a real
 *    stop stays red through that test.
 * 10. **Spawns.** A teleport with no height (`/spawn?pos=x,z`) never stands
 *    her on a roof.
 * 11. **Steps.** Pushing into a top she steps up onto steps her up or holds
 *    her at its face — never shuttles her.
 * 12. **Tunnels.** She walks the line under every bridge, both ways: through,
 *    never inside anything, her head never through its soffit; a jump under
 *    the arch is capped by the drawn arch and nothing lower.
 * 13. **The train is solid.** She bumps its sides, its nose and its tail,
 *    standing and moving, and is never inside it; stands and jumps on it, and
 *    it waits until she steps off; no put-down beside it, nor any drop into a
 *    slot beside it, leaves her inside it, and she walks on from the slot;
 *    under a station canopy everything she wears fits, and a hop is capped by
 *    the canopy with her head never through it; she steps up onto a station's
 *    bench, and a shove there moves her no more than the shove.
 *
 * And where only the jet pack takes her, said on stderr and asserted nowhere:
 * she flies out the way she flew in.
 *
 * Every clause is proved red by `SOLIDS_PROVE=<name>` (see {@link PROVE}),
 * which breaks the one thing the clause is for and must turn it red, and the
 * coverage of every clause is said on stderr on every run.
 */
import './headless-canvas.mjs';
import { Object3D, Quaternion, Vector3 } from 'three';
import { isOutdoors, upFor } from '../src/world/up.ts';
import { buildHeadlessPark } from './park-harness.mts';
import { layTerrainGround } from './realPlayer.mts';
import { onTheTrain, PLAYER_SEPARATION } from '../src/entities/npc/NpcSystem.ts';
import type { NpcCharacter } from '../src/entities/npc/NpcCharacter.ts';
import { indexDrawnTops, SOFT_TOPPED, softTopped } from './lib/drawnTops.mts';
import {
  CELL,
  census,
  everyCollider,
  extentOf,
  floorOfSpace,
  getsBack,
  Girl,
  HER,
  insideOf,
  isPerson,
  pointsOf,
  roomOver,
  runAndJump,
  standOnFloor,
  standsOn,
  type Census,
  type CensusCost,
  type Stand,
  type What,
} from './lib/solidReach.mts';
import type { FrameContext } from '../src/core/types.ts';
import { JUMP_APEX_HEIGHT, Player, type RideHolder } from '../src/entities/Player.ts';
import { Parade } from '../src/entities/parade/Parade.ts';
import { IsoCamera } from '../src/core/IsoCamera.ts';
import { gameStore } from '../src/state/index.ts';
import { shopItem } from '../src/world/building/shops/catalogue.ts';
import { CARRIAGE_BODY_HALF_WIDTH, CAR_FLOOR_Y } from '../src/world/train/trainDimensions.ts';
import { CAR_GAP, CARRIAGE_LENGTH, LOCO_LENGTH } from '../src/world/train/trainModel.ts';
import { DWELL_SECONDS, TRAIN_STOPS_SHORT } from '../src/world/train/ParkTrain.ts';
import { Physics, SLIDER_GROUPS, type Collider } from '../src/physics/Physics.ts';
import { BUILDING_STEP_UP, HOTEL_PLAY_RADIUS, JUMP_SPEED, MAX_FRAME_DELTA, NPC_RADIUS, PARADE_MEMBER_RADIUS, PLAYER_LONGEST_STEP, PLAYER_MAX_SPEED, PLAYER_RADIUS } from '../src/core/constants.ts';
import { GROUND_SPHERE_RADIUS } from '../src/world/parkSize.ts';
import { KID_HEIGHT } from '../src/art/models/kidHeight.ts';
import { TALLEST_CHILD_HEIGHT } from '../src/art/models/kid.ts';
import { SPACE_GARDEN, spaceAt } from '../src/world/spaces.ts';
import { GARDEN_PLAY_BOUNDARY, circleBoundary, type ParkBoundary } from '../src/world/boundary.ts';
import { ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z } from '../src/world/entrance/layout.ts';
import { CASTLE_FLOORS, floorX, floorZ } from '../src/world/building/floors.ts';
import { castleFloorBounds } from '../src/world/building/floorBounds.ts';
import { LIFT_DOOR_MAX_Z, LIFT_DOOR_MIN_Z, LIFT_STAND_X, ROOF_PARAPET_THICKNESS } from '../src/world/building/layout.ts';
import { LOBBY, ROOMS, hotelDoorBands } from '../src/world/hotel/layout.ts';
import { BEDSIDE_KIND } from '../src/world/hotel/interior.ts';
import { ROOF_GUARD_SOLID } from '../src/world/building/Shell.ts';
import { LIBRARY_ARRIVAL, LIBRARY_ORIGIN_X, LIBRARY_ORIGIN_Z } from '../src/world/library/layout.ts';
import { REPTILE_ARRIVAL_X, REPTILE_ARRIVAL_Z, REPTILE_HOUSE_ORIGIN_X, REPTILE_HOUSE_ORIGIN_Z } from '../src/world/reptileHouse/layout.ts';
import { bandContains, bandCrossed, type PortalBand } from '../src/world/tapSpacing.ts';
import { CEILING_HAT_CLEARANCE, CEILING_SUFFIX, ceilingOf, ceilingUnderside } from '../src/world/ceilings.ts';
import { PARK_SEED_ASKED } from '../src/world/parkManifest.ts';
import { FENCE_OFFSET, PLATFORM_LENGTH } from '../src/world/train/clearance.ts';
import { altitudeAt as outdoorsAltitudeAt, planetRadiusAt, terrainHeight, yAtRadius } from '../src/world/terrain.ts';
import { FOOT_HALF_WIDTH } from '../src/world/measuredTop.ts';
import { CharacterBody, DEFAULT_RULES } from '../src/physics/CharacterBody.ts';
import { onRailRaceStationPlatform } from '../src/world/railRace/station.ts';

/**
 * **The red proofs.** Each breaks one thing and must turn its clause red, in
 * the part (`--part`) that clause runs in. A proof that adds a solid adds a
 * collider to the physics world before anything is measured; none edits the
 * check's own bookkeeping.
 *
 * - `knife-everywhere` (core): every face of a low wall counted as a knife-edge first level, so none is asked whether it is climbed — clause 9 says
 *   it asked none (`walkedSteps > 0` is red): the exemption cannot swallow the clause silently.
 * - `no-ceilings` (core): every room's ceiling (`ceilings.ts`) taken out of the world — the hotel corridor's statues reach its wall top again and the census
 *   stands her on 153 wall tops (clause 4's one-way: 88 places outside the walls; clause 2's walls).
 * - `low-ceilings` (core): every room's ceiling (`ceilings.ts`) put in 1.5 m lower than it was built — clause 14 must find her hat through it from the
 *   places the census stood her (the reptile hall's: her hat at Noodle's coils is 0.31 m under the slab as built, 1.19 m through it 1.5 m lower).
 * - `wide-kerb` (core): a 6 m length of the castle roof garden's parapet kerb made 0.4 m wider inwards than it is drawn, in the battlement's own name — clause 2
 *   must find her standing 0.4 m past the drawn kerb with nothing drawn under her: the overreaching collider the clause exists to find, which it could not see
 *   at all on the kerb before 10 Dec (`drawnTops.mts` had dropped the kerb from what is drawn as "ground": 66 places, none of them real).
 * - `high-lid` (core): the lagoon's filled enclosure given a block 0.5 m over its lid — clause 2 must find her 0.5 m over the drawn wall's top, which the lid
 *   allowance (`lidOf`) does not forgive.
 * - `infinite` (core): a pillar by the gate a thousand kilometres tall —
 *   clause 1.
 * - `new-roof` (core): a step kinded `proof: a garage roof`, named like a roof
 *   and in neither list — clause 4a.
 * - `too-tall` (core): a block over the precedent castle bench, two metres
 *   over its seat, past her reach — clause 3 cannot land on the bench.
 * - `soft-block` (core): in the mall, a 1 m block the census's questions see
 *   and her body does not (a slide's collision groups) — clause 4's landings
 *   must find her body inside it.
 * - `ghost` (core): the station bench her body passes through (its collider
 *   on a slide's collision groups) — clause 5's marches walk into it.
 * - `no-bounds` (core): the park's edge taken away — every boundary collider
 *   removed — clause 7.
 * - `bounce-back` (core): her walk thrown back 0.3 m every frame she is held
 *   at a face — clause 11 must find her shuttled.
 * - `tall-top` (park): a block round a station bench half a metre over its
 *   drawn seat — clause 2 finds her standing on air.
 * - `low-exhibit` (park): a step by the gate carrying the kind of an
 *   exhibit — clause 4's enclosure line must find her on it. (`low-roof`,
 *   `reptile-roof`, `every-roof` and `shell-roof` proved the roof line red;
 *   since 12 Dec a roof reached is reported, not failed, and they went with
 *   it.)
 * - `open-edge` (park): the park's edge taken away for 25 m either side of the
 *   gate — clause 4 must find her past it.
 * - `sealed-line` (park): every railway fence bay and post given a twin four
 *   metres taller — off the line there is then no way but along it, so the
 *   line's clause must find points she cannot get off it from.
 * - `no-headroom` (park): a canopy hung 1 m over a top she reached — clause 6.
 * - `auto-hop` (park): an auto-hop put back — a jump pressed for her whenever
 *   the floor a step ahead of her is not where her feet are — clause 9's walks
 *   along the tops must find her hopped off.
 * - `tall-step` (park): her step made 1.0 m — clause 9 must find her walked up
 *   a face taller than `BUILDING_STEP_UP`.
 * - `low-step` (park, and line for clause 13): her step made 0.2 m — clause 9
 *   must find her stopped dead at a face a step high, and clause 13 off a
 *   station's bench.
 * - `clock-step` (park): her step 0.62 m on a fast frame and 0.2 m on a slow
 *   one — clause 9 must find a face that gets two answers.
 * - `spawn-highest` (park): a spawn asked from the highest thing over the
 *   spot, as it was — clause 10.
 * - `walled-tunnels` (line): a wall from the ground to the deck across both
 *   mouths of every tunnel — clause 12 must find her stopped under a bridge.
 * - `low-vault` (line): a solid ceiling under each tunnel's arch, 0.35 m under
 *   where her head reaches at the top of a jump — clause 12's standing jumps
 *   must find a ceiling under the drawn soffit.
 * - `train-ignores-her`, `train-ignores-pets`, `train-ignores-npcs` (line):
 *   the train no longer looking out for her, for her line, or for the crowd —
 *   clause 8 must find it run into each.
 * - `platform-holds-train` (line): her platform counted as the line — clause
 *   8's every-station case must find it never leaving a station she stands at.
 * - `pets-count-aboard` (line): her companion counted as standing while it
 *   rides beside her — clause 8's ride must find the train never leaving.
 * - `pets-stay-out` (line): no backpack — clause 8's ride must find her line
 *   left on the track.
 * - `child-left-on-line` (line): the crowd never takes a child off the line —
 *   clause 8's child, let go, must find the train standing for them for good.
 * - `ghost-train` (line): the train's colliders on a slide's collision groups,
 *   so her body passes through them — clause 13 must find her inside it.
 * - `frozen-train` (line): the train's colliders never posed again after
 *   clause 8 — clause 13 must find her walking through it where it has gone.
 * - `train-ignores-on-top` (line): the train blind to anybody higher than its
 *   floor — clause 13 must find it leaving with her standing on it.
 * - `train-blind-mid-jump` (line): her height in the train's lookout taken
 *   where she is drawn, not where she stands — clause 13's jumping on it must
 *   find it pulling away under her.
 * - `train-ignores-her-line` (line): her and her line out of the train's
 *   lookout — clause 13's drops beside it must find it moving while she is
 *   beside it.
 * - `no-hold` (line): the check's own hold on the train never told to it —
 *   the control on the hold itself: clause 13's drops must find it gone.
 * - `riders-ghosts` (line): a child riding with no body in the world —
 *   clause 13's riders are solid must find her inside one.
 * - `riders-push-her` (line): a rider in the crowd's push-apart again —
 *   clause 13's riders are solid must find a shove from one.
 * - `put-down-in-train` (line): her put-down from a ride asked as a plain
 *   placement, nowhere else — clause 13 must find a put-down leaving her inside
 *   the train.
 * - `soft-canopy` (line): the low canopy of clause 13's hop switched off as
 *   she starts to hop, so her head goes through where it was — clause 13's hop
 *   must find her head through it.
 * - `low-canopy` (line): every station canopy built 1.2 m lower — clause 13
 *   must find a hat through it.
 * - `shove-throws` (line): the crowd's shove fifteen times as strong — clause
 *   13's shove onto a station's bench must find her thrown clear.
 * - `held-on-top` (park): once she is up on a low wall in clause 9, held where she
 *   stands for a fifth of a second and then let go on over its end — a stop, not
 *   a walk over it: clause 9 must say so.
 * - `pushed-round` (park): once she is up on a low wall in clause 9, put down on the
 *   ground past its end to go on from there — she went round it, not over it:
 *   clause 9 must say so.
 * - `enclosures-shut` (core): the 9 Dec ruling taken away — the five enclosures she
 *   may climb into are failures again, so the reptile house's clause must go red.
 */
/**
 * **How high a point is over the ground — in the space it is in.** `terrain.ts`'s
 * `altitudeAt` is the sphere's answer, and its own doc says "outdoors only":
 * inside a building (real coordinates 600-1700 m from the park's origin, where
 * up leans 35-56 degrees on the sphere and is plain +Y in the room, `world/up.ts`)
 * it is meaningless — the shop counter's 1.04 m plank over a floor a metre in
 * front of it read 0.28 m, and clause 9 called the counter "a low wall she is
 * stopped at dead" (9 Dec 2026, seed 5: `altitudeAt` 0.279 / 0.235 against y
 * -5.751 over -6.791). Indoors a height is its y.
 */
const altitudeAt = (x: number, y: number, z: number): number => (isOutdoors(x, z) ? outdoorsAltitudeAt(x, y, z) : y);
const PROVE = process.env['SOLIDS_PROVE'] ?? '';
const PROOFS = [
  'infinite', 'new-roof', 'too-tall', 'soft-block', 'ghost', 'no-bounds', 'bounce-back',
  'tall-top', 'low-exhibit', 'open-edge', 'sealed-line',
  'no-headroom', 'auto-hop', 'tall-step', 'low-step', 'clock-step', 'spawn-highest', 'walled-tunnels', 'low-vault',
  'train-ignores-her', 'train-ignores-pets', 'train-ignores-npcs', 'platform-holds-train', 'pets-count-aboard', 'pets-stay-out', 'child-left-on-line',
  'ghost-train', 'frozen-train', 'train-ignores-on-top', 'train-blind-mid-jump', 'train-ignores-her-line', 'no-hold', 'riders-ghosts', 'riders-push-her',
  'put-down-in-train', 'soft-canopy', 'low-canopy', 'shove-throws', 'enclosures-shut', 'held-on-top', 'pushed-round', 'knife-everywhere', 'no-ceilings', 'low-ceilings', 'wide-kerb', 'high-lid',
] as const;
if (PROVE && !(PROOFS as readonly string[]).includes(PROVE)) {
  console.error(`check:solids: SOLIDS_PROVE is one of ${PROOFS.join(', ')}, not '${PROVE}'`);
  process.exit(2);
}
/** Her jumps are simulated at this frame rate (`SOLIDS_FPS`, default 60). */
const CENSUS_FPS = Number(process.env['SOLIDS_FPS'] ?? 60);
/** `SOLIDS_SKIP_CENSUS=1` skips clause 4 and everything measured over what it reached — for working on the other clauses; never in the chain. */
const SKIP_CENSUS = process.env['SOLIDS_SKIP_CENSUS'] === '1';
/**
 * `SOLIDS_NO_AIR_STEP=1` — a question for whoever owns her body, never in the
 * chain: her controller's step turned off while she is in the air (rising, or
 * not on her feet), so the census says what she reaches when a jump can never
 * be stepped up onto a top. Said on stderr whenever it is on.
 */
const NO_AIR_STEP = process.env['SOLIDS_NO_AIR_STEP'] === '1';
/** And `SOLIDS_SPACES=park,library` runs the census over the spaces whose names hold one of those words (never in the chain). */
const ONLY_SPACES = (process.env['SOLIDS_SPACES'] ?? '').split(',').map((word: string) => word.trim()).filter(Boolean);

/**
 * **Which part of the check this run is: `--part=core`, `--part=park` or
 * `--part=line`** — or every clause, with no `--part`. The chain runs the three
 * as three steps, so that each fits a CI shard on its own:
 *
 * - `core` (`check:solids`): clauses 1, 3, 4a, 5, 7, and the census (4, with
 *   2, 6, 9, 11 and 14 over what it reached) inside every building — the
 *   castle's floors, the hotel's rooms, the library, the reptile house.
 * - `park` (`check:solids-park`): the census of the park, with 2, 6, 9, 11 and
 *   14 over what it reached and the jet pack's report; and 10, the park's
 *   roofs asked of a spawn.
 * - `line` (`check:solids-line`): the railway — 12 (under its bridges), 8 and
 *   13 (its train). None of the three asks anything of a census, so they are
 *   the one cut that costs no second census.
 *
 * `park` and `line` were one part until 13 Dec 2026: 19m08s of a shard's 26m20s
 * watchdog on main (run 49128913452: the census 8m07s, clause 2 3m58s, clause
 * 9 2m44s, 8 and 13 3m51s), and a runner 1.2x slower ran it out (49132767836).
 */
const PARTS = ['core', 'park', 'line'] as const;
type Part = (typeof PARTS)[number];
const PART_ASKED = process.argv.find((arg: string) => arg.startsWith('--part='))?.slice('--part='.length) ?? null;
if (PART_ASKED !== null && !(PARTS as readonly string[]).includes(PART_ASKED)) {
  console.error(`check:solids: --part is one of ${PARTS.join(', ')}, not '${PART_ASKED}'`);
  process.exit(2);
}
/** Does this run do `part`'s clauses? */
const inPart = (part: Part): boolean => PART_ASKED === null || PART_ASKED === part;
const STEP_OF: Readonly<Record<Part, string>> = { core: 'check:solids', park: 'check:solids-park', line: 'check:solids-line' };

let failures = 0;
function say(ok: boolean, line: string): void {
  console.log(`  ${ok ? '✓' : '✗'} ${line}`);
  if (!ok) failures += 1;
}
function note(line: string): void {
  process.stderr.write(`check:solids — ${line}\n`);
}
/** A census's spend, for a coverage line. */
function costLine(cost: CensusCost): string {
  const s = (ms: number): string => `${(ms / 1000).toFixed(0)} s`;
  return `flood ${s(cost.floodMs)} over ${cost.cellsAsked} cells asked, aiming ${s(cost.candidatesMs)} at ${cost.candidates} spots, ${cost.runs} runs of hers in ${s(cost.runsMs + cost.escapeMs)} (${cost.escapeRuns} of them at getting back; ${cost.doorCrossings} went through a door on the way — an exit, not a landing), ${cost.frames} frames`;
}
const f2 = (n: number): string => n.toFixed(2);
const at3 = (p: { x: number; y: number; z: number }): string => `(${f2(p.x)}, ${f2(p.y)}, ${f2(p.z)})`;
const seed = PARK_SEED_ASKED;

if (PART_ASKED !== null) {
  note(`this is --part=${PART_ASKED}: the rest of the check is ${PARTS.filter((part) => part !== PART_ASKED).map((part) => `${STEP_OF[part]} (--part=${part})`).join(' and ')}, run as their own steps`);
}

if (NO_AIR_STEP) {
  // Her step is her body's own now (`CharacterBody.stepUp`), taken only from
  // the floor she stands on: there is no step in the air left to turn off.
  note('SOLIDS_NO_AIR_STEP=1 asks nothing any more: her step is only ever taken from the floor (CharacterBody.stepUp) — this run is the game');
}
/**
 * **A height taken in one column, re-expressed in another at the same distance
 * from the planet's centre** — so two tops read in neighbouring columns compare
 * as the planet's up compares them, not as world `y` does. Indoors, where up is
 * `+Y`, or for a height that is not a place, it is the same height.
 */
function carriedTo(fromX: number, fromZ: number, y: number, toX: number, toZ: number): number {
  if (!Number.isFinite(y) || spaceAt(fromX, fromZ) !== SPACE_GARDEN || spaceAt(toX, toZ) !== SPACE_GARDEN) return y;
  const carried = yAtRadius(toX, toZ, planetRadiusAt(fromX, y, fromZ));
  return Number.isFinite(carried) ? carried : y;
}

const park = buildHeadlessPark();
const world = park.world;
const physics = world.physics;
const R = physics.R;
physics.flush();

// ---------------------------------------------------------------------------
// What she stands on, by kind
// ---------------------------------------------------------------------------
/**
 * **The escapes, by what she stands on** (the brief: out of the park, onto the
 * railway, into an enclosure, over a ride's fence, onto a roof). Each is
 * asserted as the place itself, never as a guard's top: a guard stood on but
 * not passed has guarded, and is reported, not failed.
 */
const ROOF_KINDS: Readonly<Record<string, string>> = {
  'arcade roof': "the arcade's roof",
  'castle roof deck': "the castle's roof",
  'library roof': "the library's roof",
  'reptile house roof': "the reptile house's roof",
  'spooky house roof': "the Spooky House's roof",
  'roof pavilion': "the roof garden pavilion's roof",
  'roof turret': "a roof garden turret's top",
  'toilet privacy roof': "a hotel bathroom nook's roof",
};
/**
 * **A building's shell, as drawn, is one solid** (#891: `Physics.solid` of the
 * building's whole exterior): its walls, its roof and the steps to its door
 * are one collider, kinded by the building. Stood on more than
 * {@link SHELL_ROOF_LIFT} over the ground she is on its roof; lower, on its
 * steps or its plinth, which she may.
 */
const SHELL_KINDS: Readonly<Record<string, string>> = {
  library: "the library's roof",
  'library skirt': "the library's roof",
  'reptile house': "the reptile house's roof",
  arcade: "the arcade's roof",
  'hotel tower': "the hotel's roof",
  'castle tower': "a castle tower's roof",
};
/** How high over the floor of its space a stand on a building's shell is its roof, metres: higher than any step up to a door. */
const SHELL_ROOF_LIFT = 1.8;
/**
 * **Open-air canopies are ordinary tops** (Jim, 19 Oct 2026, of a stall's
 * awning reached by a jump from a tall garden wall and from a bridge's
 * parapet: *"yes this is fine"*). Reaching one is reported on stderr, never
 * failed. A teleport with no height still never stands her on one (clause
 * 10): she arrives on the floor.
 */
const CANOPY_KINDS: Readonly<Record<string, string>> = {
  'stall awning': "a stall's awning",
  'the stall awning': "the reptile house stall's awning, indoors over its counter",
  "the chips stall's awning": "the chips stall's awning, over its counter",
  "the chips stall's parasol": "the parasol over the chips stall's table",
  'stall parasol': "the keychain cart's parasol",
  'station canopy': "a station's canopy",
  'bus shelter canopy': "the bus shelter's canopy",
};
/** Named like a roof and not one, with the reason. */
const NOT_ROOF_KINDS: Readonly<Record<string, string>> = {
  'roof trough': "a trough of shrubs standing on the roof garden's floor, the floor she walks",
  'castle roof battlement': "the roof garden's parapet: a guard",
  [ROOF_GUARD_SOLID]: "the wall over the roof garden's parapet, from the merlons' tops up past anything she can launch herself to: nothing to stand on, and not meant to be",
  'station canopy post': "a post under a station's roof, its top under the roof",
  'picnic basket lid': "the lid of the hamper on the fireworks' picnic blanket, on the grass: it covers a basket, not a place",
  'the grown-up on the roof garden': "a person standing on the roof garden's floor (the second player's way in: `Building.placeGrownUp`), named for where he stands: a body, not a cover over anything",
};
/** Is this the solid of an exhibit's habitat — standing on it is standing over the animals? */
const isEnclosure = (kind: string): boolean => /'s enclosure$/.test(kind);
/** The five enclosures Jim said to let her into (9 Dec 2026): reached by a rock or a palm trunk beside the rim, listed on stderr. */
const ENCLOSURES_SHE_MAY_ENTER = new Set(["iguanaRocks's enclosure", "snakeGrove's enclosure", "nursery's enclosure", "noodle's enclosure", "lagoon's enclosure"]);
/** Guards whose top she may stand on without getting past them: reported, never failed. */
const PERCH_KINDS: Readonly<Record<string, string>> = {
  'railway fence': 'the railway',
  'railway fence post': 'the railway',
  'railway bridge': 'the drop beside a bridge',
  'boundary wall': 'the edge of the park',
  'boundary pillar cap': 'the edge of the park',
  'castle roof battlement': "the drop off the castle's roof garden",
};
/** The park's edge, as colliders: what clause 7 pushes her at. */
const BOUNDARY_KINDS = new Set(['boundary wall', 'park edge (not drawn)', 'boundary pillar', 'boundary pillar cap']);
/** The train's own bodies: away from everything before clause 8, and clause 13's to ask. */
const TRAIN_KINDS = new Set(['train carriage', 'train engine']);
const ROOFISH = /\b(roof|canopy|awning|parasol|turret|pavilion|lid)\b/i;

/** What a stand on `on`, with her feet at `at`, escapes to — or null. */
function roofAt(on: What, at: Stand): string | null {
  if (on.what in ROOF_KINDS) return ROOF_KINDS[on.what]!;
  const shell = SHELL_KINDS[on.what];
  if (shell && altitudeAt(at.x, at.y, at.z) - altitudeAt(at.x, floorOfSpace(at.x, at.z), at.z) > SHELL_ROOF_LIFT) return shell;
  return null;
}

// ---------------------------------------------------------------------------
// The physics world, as the check holds it
// ---------------------------------------------------------------------------
const colliders = everyCollider(physics);
/** Colliders of a kind (their `what`). */
const ofKind = (kind: string | ((what: string) => boolean)): What[] => colliders.filter((c) => (typeof kind === 'string' ? c.what === kind : kind(c.what)));
const trainColliders = colliders.filter((c) => TRAIN_KINDS.has(c.what)).map((c) => c.collider!);
const crowdColliders = colliders.filter((c) => c.what.startsWith('child: ')).map((c) => c.collider!);
const _upQ = new Quaternion();
const _yawQ = new Quaternion();
// flat-ok: a box's own axis in its own frame, turned onto up.
const _Y = new Vector3(0, 1, 0);
/**
 * **A block stood on the floor of its space**, plumb along up at its middle:
 * `halfX` by `halfZ` in plan, turned `yaw` about up, from `lift0` to `lift1`
 * metres over the floor. A proof's, or a control's.
 */
function addBlock(what: string, x: number, z: number, halfX: number, halfZ: number, lift0: number, lift1: number, yaw = 0, groups?: number): Collider {
  const floor = floorOfSpace(x, z);
  const up = upFor(x, floor, z, new Vector3());
  _upQ.setFromUnitVectors(_Y, up);
  _yawQ.setFromAxisAngle(_Y, yaw);
  const q = _upQ.clone().multiply(_yawQ);
  const mid = new Vector3(x, floor, z).addScaledVector(up, (lift0 + lift1) / 2);
  const desc = R.ColliderDesc.cuboid(halfX, (lift1 - lift0) / 2, halfZ).setTranslation(mid.x, mid.y, mid.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
  if (groups !== undefined) desc.setCollisionGroups(groups);
  const collider = physics.addStatic(desc, what);
  physics.stepWorld();
  return collider;
}
/** A wall from `(ax, az)` to `(bx, bz)`, `half` thick either side, from `lift0` to `lift1` over the floor at its middle. */
function addWall(what: string, ax: number, az: number, bx: number, bz: number, half: number, lift0: number, lift1: number): Collider {
  const length = Math.hypot(bx - ax, bz - az);
  return addBlock(what, (ax + bx) / 2, (az + bz) / 2, length / 2 + half, half, lift0, lift1, Math.atan2(-(bz - az), bx - ax));
}
/** The convex hull of `points` as a solid. */
function addHull(what: string, points: readonly Vector3[], groups?: number): Collider | null {
  const flat = new Float32Array(points.length * 3);
  points.forEach((p, i) => flat.set([p.x, p.y, p.z], i * 3));
  const desc = R.ColliderDesc.convexHull(flat);
  if (!desc) return null;
  if (groups !== undefined) desc.setCollisionGroups(groups);
  const collider = physics.addStatic(desc, what);
  physics.stepWorld();
  return collider;
}
/** `collider`'s points carried `by` metres along up (at each point). */
const raisedPoints = (points: readonly Vector3[], by: number): Vector3[] => points.map((p) => p.clone().addScaledVector(upFor(p.x, p.y, p.z, new Vector3()), by));
/** Where her body stands on the floor of its space at `(x, z)` exactly, or null. */
const standsHere = (x: number, z: number): Stand | null => standOnFloor(physics, x, z, 0);
/**
 * **Somewhere clear to build a proof**: the nearest middle to `(x, z)`, on
 * rings out to `reach`, with her body standing clear on the floor at every
 * metre of a square `half` metres round it.
 */
function clearPatch(x: number, z: number, half: number, reach = 24, inside: (x: number, z: number) => boolean = () => true): { x: number; z: number } | null {
  for (let r = 3; r <= reach; r += 1) {
    const n = Math.max(8, Math.round(r * 2));
    for (let i = 0; i < n; i += 1) {
      const cx = x + Math.cos((i / n) * Math.PI * 2) * r;
      const cz = z + Math.sin((i / n) * Math.PI * 2) * r;
      let clear = true;
      for (let dx = -half; dx <= half && clear; dx += 1) for (let dz = -half; dz <= half && clear; dz += 1) if (!inside(cx + dx, cz + dz) || !standsHere(cx + dx, cz + dz)) clear = false;
      if (clear) return { x: cx, z: cz };
    }
  }
  return null;
}
/**
 * **The crowd and the train out of everybody's way** for every clause before
 * 8: the census is of where she can get to, not of where a child of the crowd
 * happened to be standing when the park was built, and the train stands
 * wherever the park was built with it until clause 8 first runs it. Clause 8
 * puts both back.
 */
const wasEnabled = new Map<Collider, boolean>();
function crowdAndTrain(on: boolean): void {
  for (const collider of [...trainColliders, ...crowdColliders]) {
    if (!on) wasEnabled.set(collider, collider.isEnabled());
    collider.setEnabled(on ? wasEnabled.get(collider) ?? true : false);
  }
  physics.stepWorld();
}
crowdAndTrain(false);
note(`${trainColliders.length} train bodies (its engine and carriages) and ${crowdColliders.length} children of the crowd are out of the world for every clause before 8 — the census is of the park, not of where they stood when it was built; clause 8 puts them back, and clause 13 asks the train, standing and moving`);

// ---------------------------------------------------------------------------
// The spaces
// ---------------------------------------------------------------------------
interface SpaceRun {
  readonly name: string;
  readonly start: Stand;
  readonly bounds: ParkBoundary;
  /** Cells the census may walk and jump to: its space, its bounds, and not through a door (each takes her to another space). */
  readonly inSpace: (x: number, z: number) => boolean;
  readonly link: (stand: Stand) => string;
}
/** The deep link into each hotel room (`main.ts`'s list); the corridor has none of its own. */
const HOTEL_ROOM_LINKS: Readonly<Record<string, string>> = {
  'hotel.breakfast': '/hotel-bathroom',
  'hotel.garden': '/hotel-bathroom-garden',
  'hotel.ocean': '/hotel-bathroom-ocean',
  'hotel.suite': '/hotel-suite',
};
/**
 * **Every door in the world**: crossing one takes her to another space
 * (`Building.checkDoorways` and its like), so a census stops at it — what is
 * past a door is the other space's to census, and in a headless world there
 * is nobody at the door to send her through. The castle's front door out in
 * the park opens onto its courtyard, which is the castle's mall by the door.
 */
const DOORS: readonly PortalBand[] = [
  ...world.building.doorBands(),
  world.hotel.towerDoorBand(),
  ...ROOMS.flatMap((room) => hotelDoorBands(room)),
  ...world.library.doorBands(),
  ...world.reptileHouse.doorBands(),
  ...world.arcade.doorBands(),
  ...world.planetarium.doorBands(),
  ...world.penguinHouse.doorBands(),
];
const throughADoor = (x: number, z: number): boolean => DOORS.some((band) => bandContains(band, x, z));
/** A band is on her storey when its floor is within this of her feet (a lift alcove on another floor shares the plan). */
const DOOR_STOREY = 2.5;
const yaw = (dx: number, dz: number): number => Math.round((Math.atan2(dx, dz) * 180) / Math.PI);
/** How far past the park's edge the park's census looks, metres: past it is out of the park, and asserted. */
const PAST_THE_EDGE = 4;
function space(name: string, x: number, z: number, bounds: ParkBoundary, link: (s: Stand) => string, slack = 0): SpaceRun {
  const id = spaceAt(x, z);
  const inSpace = (px: number, pz: number): boolean => spaceAt(px, pz) === id && bounds.distanceToEdge(px, pz) > -slack && !throughADoor(px, pz);
  // Its way in, or — a way in standing in its own doorway — the nearest place her body stands clear of every door.
  let start = standOnFloor(physics, x, z, 3) ?? { x, y: floorOfSpace(x, z), z };
  for (let r = 0.5; !inSpace(start.x, start.z) && r <= 8; r += 0.5) {
    for (let i = 0; i < 16; i += 1) {
      const a = (i / 16) * Math.PI * 2;
      const s = standOnFloor(physics, x + Math.cos(a) * r, z + Math.sin(a) * r, 0);
      if (s && inSpace(s.x, s.z)) {
        start = s;
        break;
      }
    }
  }
  return { name, start, bounds, inSpace, link };
}
const spaceRuns: SpaceRun[] = [
  space('the park', ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z, GARDEN_PLAY_BOUNDARY, (s) => `/spawn?pos=${s.x.toFixed(1)},${s.y.toFixed(2)},${s.z.toFixed(1)}&facing=${yaw(-s.x, -s.z)}&seed=${seed}`, PAST_THE_EDGE),
  ...CASTLE_FLOORS.map((floor) =>
    space(
      `the castle's ${floor.name.replace(/^The /, '').toLowerCase()}`,
      floorX(floor, LIFT_STAND_X),
      floorZ(floor, (LIFT_DOOR_MIN_Z + LIFT_DOOR_MAX_Z) / 2),
      castleFloorBounds(floor),
      (s: Stand) => `/castle?deck=${floor.index}&at=${(s.x - floor.originX).toFixed(1)},${(s.z - floor.originZ).toFixed(1)}&seed=${seed}`,
    ),
  ),
  space("the hotel's lobby", LOBBY.originX, LOBBY.originZ + 8, circleBoundary(60, LOBBY.originX, LOBBY.originZ), () => `/hotel?seed=${seed}`),
  // Every other room of the hotel, each from its own way in, in the play
  // bounds the game gives it (PR #722's review).
  ...ROOMS.filter((room) => room !== LOBBY).map((room) => {
    const way = world.hotel.openArea(room)[0] ?? { x: room.originX, z: room.originZ };
    const link = HOTEL_ROOM_LINKS[room.space] ?? '/hotel';
    return space(`the hotel's ${room.space.replace(/^hotel\./, '')} room`, way.x, way.z, circleBoundary(HOTEL_PLAY_RADIUS, room.originX, room.originZ), () => `${link}?seed=${seed}`);
  }),
  space('the library', LIBRARY_ORIGIN_X + LIBRARY_ARRIVAL.x, LIBRARY_ORIGIN_Z + LIBRARY_ARRIVAL.z, circleBoundary(60, LIBRARY_ORIGIN_X, LIBRARY_ORIGIN_Z), (s) => `/library?at=${(s.x - LIBRARY_ORIGIN_X).toFixed(1)},${(s.z - LIBRARY_ORIGIN_Z).toFixed(1)}&seed=${seed}`),
  space('the reptile house', REPTILE_HOUSE_ORIGIN_X + REPTILE_ARRIVAL_X, REPTILE_HOUSE_ORIGIN_Z + REPTILE_ARRIVAL_Z, circleBoundary(70, REPTILE_HOUSE_ORIGIN_X, REPTILE_HOUSE_ORIGIN_Z), (s) => `/reptile-house?at=${(s.x - REPTILE_HOUSE_ORIGIN_X).toFixed(1)},${(s.z - REPTILE_HOUSE_ORIGIN_Z).toFixed(1)}&seed=${seed}`),
];
const theParkRun = spaceRuns[0]!;
const theMall = spaceRuns[1]!;
/** The census's spaces in this part: the park in `park`, every building in `core`. */
const spacesInPart = spaceRuns.filter((run) => (run === theParkRun ? inPart('park') : inPart('core')));
const runOf = (x: number, z: number): SpaceRun | undefined => spaceRuns.find((run) => spaceAt(run.start.x, run.start.z) === spaceAt(x, z));

// ---------------------------------------------------------------------------
// The proofs that add a solid, before anything is measured
// ---------------------------------------------------------------------------
{
  const gate = theParkRun.start;
  /** A step a child walks onto, 0.4 m, near the gate, carrying the kind of an escape. */
  const stepNearGate = (kind: string, around = 0, of = 1): void => {
    const a = (around / of) * Math.PI * 2;
    const spot = clearPatch(gate.x + Math.cos(a) * 4, gate.z + Math.sin(a) * 4, 1, 12, theParkRun.inSpace);
    if (!spot) return say(false, `proof ${PROVE}: nowhere clear by the gate for a step kinded '${kind}'`);
    addBlock(kind, spot.x, spot.z, 0.7, 0.7, -0.2, 0.4);
  };
  if (PROVE === 'no-ceilings') {
    // The ceilings (`ceilings.ts`, Jim 10 Dec 2026) out of every room: a jump from the corridor statues reaches its wall top again.
    let taken = 0;
    for (const c of colliders) {
      if (!c.collider || !c.what.endsWith(CEILING_SUFFIX)) continue;
      physics.remove(c.collider);
      taken += 1;
    }
    physics.stepWorld();
    note(`proof ${PROVE}: ${taken} ceilings taken out of the physics world`);
  }
  if (PROVE === 'low-ceilings') {
    // Every room's ceiling put back 1.5 m lower, over the same footprint: her hat reaches through it from the places she stands.
    const LOWER = 1.5;
    let lowered = 0;
    for (const c of colliders) {
      if (!c.collider || !c.what.endsWith(CEILING_SUFFIX)) continue;
      const at = c.collider.translation();
      c.collider.setTranslation({ x: at.x, y: at.y - LOWER, z: at.z });
      lowered += 1;
    }
    physics.stepWorld();
    note(`proof ${PROVE}: ${lowered} ceilings put back ${LOWER} m lower`);
  }
  if (PROVE === 'wide-kerb') {
    // The roof garden's parapet kerb is the one 'castle roof battlement' mesh solid a half metre high (the curtain wall under it is the other, 18 m).
    const kerb = colliders.find((c) => c.collider && c.what === 'castle roof battlement' && c.collider.shapeType() === physics.R.ShapeType.TriMesh && extentOf(c.collider).maxY - extentOf(c.collider).minY < 1);
    if (!kerb) say(false, `proof ${PROVE}: no kerb found among the castle roof battlement solids`);
    else {
      const e = extentOf(kerb.collider!);
      // The north run of the ring, in the middle of it: 0.6 m of stone, 6 m long, and 0.4 m more of the same height on its inner side.
      const x = (e.minX + e.maxX) / 2;
      const z = e.minZ + ROOF_PARAPET_THICKNESS + 0.2;
      physics.addStatic(physics.R.ColliderDesc.cuboid(3, (e.maxY - e.minY) / 2, 0.2).setTranslation(x, (e.minY + e.maxY) / 2, z), 'castle roof battlement');
      physics.stepWorld();
      note(`proof ${PROVE}: the kerb's solid 0.4 m wider inwards than drawn at (${x.toFixed(1)}, ${z.toFixed(1)}), 6 m long`);
    }
  }
  if (PROVE === 'high-lid') {
    const lagoon = colliders.find((c) => c.collider && c.what === "lagoon's enclosure");
    if (!lagoon) say(false, `proof ${PROVE}: no lagoon enclosure solid`);
    else {
      const e = extentOf(lagoon.collider!);
      physics.addStatic(physics.R.ColliderDesc.cuboid(2.5, 0.25, 1.5).setTranslation(e.x, e.maxY + 0.25, (e.minZ + e.maxZ) / 2), "lagoon's enclosure");
      physics.stepWorld();
      note(`proof ${PROVE}: a block 0.5 m over the lagoon's lid (${e.maxY.toFixed(2)}) at (${e.x.toFixed(1)}, ${((e.minZ + e.maxZ) / 2).toFixed(1)})`);
    }
  }
  if (PROVE === 'infinite') addBlock('proof: a pillar with no top', gate.x + 4, gate.z, 0.4, 0.4, -0.2, 1e6);
  if (PROVE === 'new-roof') stepNearGate('proof: a garage roof');
  if (PROVE === 'soft-block') {
    const spot = clearPatch(theMall.start.x, theMall.start.z, 1, 20, theMall.inSpace);
    if (spot) addBlock('proof: a block her body passes through', spot.x, spot.z, 0.6, 0.6, -0.2, 1.0, 0, SLIDER_GROUPS);
  }
  if (PROVE === 'tall-top') {
    // A prop made too tall: a block round a station bench's seat, half a metre over it.
    const seat = ofKind('station bench').map((c) => ({ c, e: extentOf(c.collider!) })).sort((a, b) => a.e.maxY - b.e.maxY)[0];
    if (seat) addHull('station bench', [...pointsOf(seat.c.collider!), ...raisedPoints(pointsOf(seat.c.collider!), 0.5)]);
  }
  if (PROVE === 'low-exhibit') stepNearGate("proof's enclosure");
  if (PROVE === 'open-edge') {
    for (const c of colliders) if (BOUNDARY_KINDS.has(c.what) && Math.hypot(extentOf(c.collider!).x - gate.x, extentOf(c.collider!).z - gate.z) < 25) physics.remove(c.collider!);
    physics.stepWorld();
  }
  // **A fence raised above her jump** — the line's own control: every bay and
  // post of the railway's fence twinned four metres taller. Off the line there
  // is then no way but along it to a platform or a crossing, so the line's
  // clause must find points she cannot leave.
  if (PROVE === 'sealed-line') {
    for (const c of [...ofKind('railway fence'), ...ofKind('railway fence post')]) addHull(c.what, [...pointsOf(c.collider!), ...raisedPoints(pointsOf(c.collider!), 4)]);
  }
}

// ---------------------------------------------------------------------------
// 1. Real tops
// ---------------------------------------------------------------------------
/** No solid stands higher than this over the floor of its space, metres: the tallest thing in any park is a fraction of it. */
const REAL_TOP_LIMIT = 200;
if (inPart('core')) {
  console.log('1. REAL TOPS — every solid in every space has a finite extent and a real top:');
  const bad: string[] = [];
  let measured = 0;
  let tallest = { what: '', over: 0 };
  for (const c of everyCollider(physics)) {
    if (isPerson(c.collider!)) continue;
    measured += 1;
    const e = extentOf(c.collider!);
    const finite = [e.minX, e.maxX, e.minY, e.maxY, e.minZ, e.maxZ].every(Number.isFinite);
    const over = finite ? altitudeAt(e.x, e.maxY, e.z) - altitudeAt(e.x, floorOfSpace(e.x, e.z), e.z) : Infinity;
    if (!finite || over > REAL_TOP_LIMIT) bad.push(`${c.owner}: ${c.what} at (${e.x.toFixed(1)}, ${e.z.toFixed(1)}), ${finite ? `its top ${over.toFixed(0)} m over its floor` : 'not finite'}`);
    else if (over > tallest.over && c.what !== 'ground' && !BOUNDARY_KINDS.has(c.what)) tallest = { what: `${c.owner}: ${c.what}`, over };
  }
  say(bad.length === 0, `${measured} solids, every one a finite body with its top under ${REAL_TOP_LIMIT} m over its floor: ${bad.length} not${bad.length ? ` — ${bad.slice(0, 6).join('; ')}` : ''}`);
  note(`clause 1 measured every collider in the physics world (${measured}, the people left out — they are bodies, not solids); the tallest over its floor is ${tallest.what} at ${tallest.over.toFixed(1)} m`);
}

// ---------------------------------------------------------------------------
// 3. The precedents land
// ---------------------------------------------------------------------------
/** Is `collider` the first solid straight down at `(x, z)` from well over it? */
function topIs(p: Physics, collider: Collider, x: number, z: number, over: number): boolean {
  const hit = p.groundBelow(x, over, z, 40);
  return hit !== null && hit.collider === collider;
}
/**
 * **Her own walk and jump at a solid**: walked straight at it (what is no
 * higher than a step she walks up onto), then a sprint at a point just inside
 * its near edge, jumping at several distances. Where she came to rest on it,
 * or null.
 */
function landsOn(girl: Girl, target: Collider, from: Stand): Stand | null {
  const e = extentOf(target);
  const walked = girl.real;
  girl.place(from);
  for (let f = 0; f < 240; f += 1) {
    const dx = e.x - walked.position.x;
    const dz = e.z - walked.position.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.1) break;
    // Easing off as she arrives, so she stops on a cushion rather than walking off its far side.
    const ease = Math.min(1, d / 1.2);
    walked.step(1 / 60, (dx / d) * ease, (dz / d) * ease, false);
  }
  for (let f = 0; f < 30; f += 1) girl.step(1 / 60, { dx: 0, dz: 0 });
  if (girl.on().collider === target) return girl.feet;
  const dx = e.x - from.x;
  const dz = e.z - from.z;
  const d = Math.hypot(dx, dz);
  let edge = -1;
  for (let t = 0; t <= d; t += 0.02) {
    if (topIs(girl.physics, target, from.x + (dx / d) * t, from.z + (dz / d) * t, e.maxY + 5)) {
      edge = t;
      break;
    }
  }
  if (edge < 0) return null;
  const aim = { x: from.x + (dx / d) * (edge + 0.3), z: from.z + (dz / d) * (edge + 0.3) };
  for (const jumpAt of [PLAYER_RADIUS + 0.9, PLAYER_RADIUS + 1.6, PLAYER_RADIUS + 0.4, PLAYER_RADIUS + 2.2]) {
    const landed = runAndJump(girl, from, aim, jumpAt, 60);
    if (landed && landed.on.collider === target) return landed;
  }
  return null;
}
/** The census's girl: one real `Player`, for every clause before 8. */
const girl = new Girl(physics, ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z);
/** Of a solid's top, how high over the floor of its space, metres. */
const heightOf = (collider: Collider): number => {
  const e = extentOf(collider);
  return altitudeAt(e.x, e.maxY, e.z) - altitudeAt(e.x, floorOfSpace(e.x, e.z), e.z);
};
if (PROVE === 'too-tall') {
  const bench = ofKind('deck bench')[0];
  if (bench) addHull('proof: the bench two metres taller', [...pointsOf(bench.collider!), ...raisedPoints(pointsOf(bench.collider!), 2)]);
}
if (inPart('core')) {
  console.log('\n3. PRECEDENTS — her own walk and jump bring her down on what was always landable:');
  const precedents: { what: string; kind: string }[] = [
    { what: 'a castle bench', kind: 'deck bench' },
    { what: 'a hotel sofa', kind: 'hotel.sofa' },
    { what: 'a library cushion', kind: 'cushion-1' },
    { what: 'a banquet table', kind: 'banquet table' },
  ];
  for (const precedent of precedents) {
    const solid = ofKind(precedent.kind)[0];
    if (!solid) {
      say(false, `${precedent.what}: no '${precedent.kind}' in the built park — the precedent this control stands on is gone`);
      continue;
    }
    const e = extentOf(solid.collider!);
    let landedOn: Stand | null = null;
    let ranFrom: Stand | null = null;
    for (let i = 0; i < 8 && !landedOn; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      const from = standsHere(e.x + Math.cos(a) * (e.reach + 3.2), e.z + Math.sin(a) * (e.reach + 3.2));
      if (from) {
        ranFrom = from;
        landedOn = landsOn(girl, solid.collider!, from);
      }
    }
    const over = ranFrom ? altitudeAt(e.x, e.maxY, e.z) - altitudeAt(ranFrom.x, ranFrom.y, ranFrom.z) : Number.NaN;
    say(landedOn !== null, `${precedent.what} (its top ${over.toFixed(2)} m over the floor she ran from): ${landedOn ? `her walk or a sprint and a hop stands her on it at y ${f2(landedOn.y)}` : 'no run at it from any side came down on it'}`);
  }
  // The instrument can say yes and can say no, on a world built for it.
  const test = new Physics();
  // Run-ups of 11 m to each block: her jump no longer steps up mid-air (5c32515a), so a 1.0 m
  // block is landed on only from a sprint at it — from 3.4 m short, as this control stood her
  // before, she had no speed at the take-off and the instrument said "NOT" to a block she lands on.
  layTerrainGround(test, -22, 30, -8, 8, 0.5);
  const block = (x: number, height: number): Collider => {
    const floor = terrainHeight(x, 0);
    const up = upFor(x, floor, 0, new Vector3());
    const q = new Quaternion().setFromUnitVectors(_Y, up);
    const mid = new Vector3(x, floor, 0).addScaledVector(up, height / 2 - 0.1);
    return test.addStatic(R.ColliderDesc.cuboid(0.6, height / 2 + 0.1, 0.6).setTranslation(mid.x, mid.y, mid.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }), 'control block');
  };
  const low = block(0, 1.0);
  // Beyond her reach: her running jump lands on a top up to 1.7 m (scripts/physics/jump-reach.mts, 9 Dec), so 2.4 m is well out of it.
  const high = block(20, 2.4);
  test.stepWorld();
  const testGirl = new Girl(test, -12, 0);
  const lowOn = landsOn(testGirl, low, { x: -12, y: terrainHeight(-12, 0), z: 0 });
  const highOn = landsOn(testGirl, high, { x: 8, y: terrainHeight(8, 0), z: 0 });
  say(lowOn !== null, `CONTROL: a 1.0 m block is landed on${lowOn ? ` (at y ${f2(lowOn.y)})` : ' — NOT, so this instrument cannot say yes'}`);
  say(highOn === null, `CONTROL: a 2.4 m block is not${highOn ? ` — she stood on it at y ${f2(highOn.y)}, so this instrument cannot say no` : ''}`);
}

// ---------------------------------------------------------------------------
// 4a. Roofs, by name
// ---------------------------------------------------------------------------
/**
 * **A kind named like a roof must be one of the roofs above, or say here why it
 * is not** — so a roof added later cannot be missing from the census (PR
 * #722's review: a step kinded `reptile house roof` stayed green).
 */
if (inPart('core')) {
  console.log('\n4a. ROOFS — every kind named like a roof is one the census reports, or says why not:');
  const kinds = [...new Set(everyCollider(physics).map((c) => c.what))].filter((kind) => ROOFISH.test(kind));
  const unclassified = kinds.filter((kind) => !(kind in ROOF_KINDS) && !(kind in CANOPY_KINDS) && !(kind in NOT_ROOF_KINDS));
  say(
    unclassified.length === 0,
    `${kinds.length} kinds named like a roof in the built park and its buildings: ${kinds.filter((kind) => kind in ROOF_KINDS).length} roofs the census reports, ${kinds.filter((kind) => kind in CANOPY_KINDS).length} open-air canopies (ordinary tops), ${kinds.filter((kind) => kind in NOT_ROOF_KINDS).length} not roofs, with their reasons${unclassified.length ? ` — and ${unclassified.length} neither: ${unclassified.join(', ')}` : ''}`,
  );
  note(`clause 4a: and ${Object.keys(SHELL_KINDS).length} building shells (${Object.keys(SHELL_KINDS).join(', ')}) are a roof wherever she stands on one more than ${SHELL_ROOF_LIFT} m over the ground — their walls, roof and door steps are one solid`);
}

// ---------------------------------------------------------------------------
// 4. The census
// ---------------------------------------------------------------------------
/** What a floor is: where she stands that is the floor of somewhere, not a top she got up onto. Clause 2 measures tops. */
const FLOOR_KINDS = new Set([
  'ground', 'castle floor', 'hotel floor', 'library floor', 'reptile hall floor', 'castle plaza', 'castle courtyard floor', 'library den floor',
  'dodgems rink', 'ball pit floor', 'station platform', 'railway bridge', 'ferris deck', 'castle lift car floor', 'hotel gallery deck', 'hotel landing',
]);
/** A stand on a solid, and where: what clauses 2, 6, 9 and 11 measure. */
interface TopStand {
  readonly space: SpaceRun;
  readonly at: Stand;
  readonly on: What;
  readonly how: 'walk' | 'jump';
}
const allTops: TopStand[] = [];
const censuses: { run: SpaceRun; result: Census }[] = [];
/**
 * `SOLIDS_DRAWN=feet-only` asks clause 2 only under her feet, as before 9 Dec
 * (red: a capsule resting on an edge has its feet in the air; see clause 2).
 */
const DRAWN_FEET_ONLY = process.env['SOLIDS_DRAWN'] === 'feet-only';
if (DRAWN_FEET_ONLY) process.stderr.write('check:solids clause 2: SOLIDS_DRAWN=feet-only — the drawn top asked only under her feet, as before 9 Dec\n');
if (PROVE === 'soft-block') note(`proof ${PROVE} is in ${theMall.name}: run it with --part=core`);
if (SKIP_CENSUS) {
  note('clause 4 (the census) SKIPPED by SOLIDS_SKIP_CENSUS=1 — this run says nothing about what she can reach');
} else if (spacesInPart.length) {
  console.log('\n4. THE CENSUS — where she can get to, walking and jumping, chains included, and that she gets back:');
  const route = world.train.route;
  const rail = new Vector3();
  const runs = ONLY_SPACES.length ? spacesInPart.filter((run) => ONLY_SPACES.some((word: string) => run.name.includes(word))) : spacesInPart;
  if (runs.length < spaceRuns.length) {
    const others = spaceRuns.filter((run) => !runs.includes(run));
    note(
      `clause 4 ran over ${runs.length} of ${spaceRuns.length} spaces (${[PART_ASKED !== null ? `--part=${PART_ASKED}` : '', ONLY_SPACES.length ? `SOLIDS_SPACES=${ONLY_SPACES.join(',')}` : ''].filter(Boolean).join(', ')}) — it says nothing about ${others.map((run) => `${run.name}${spacesInPart.includes(run) ? '' : ` (${STEP_OF[run === theParkRun ? 'park' : 'core']}'s)`}`).join(', ')}`,
    );
  }
  for (const run of runs) {
    const t0 = performance.now();
    const result = census({
      girl,
      start: run.start,
      inSpace: run.inSpace,
      fps: CENSUS_FPS,
      crossesDoor: (ax, az, bx, bz, y) => DOORS.some((band) => Math.abs(band.y - y) < DOOR_STOREY && bandCrossed(band, ax, az, bx, bz)),
    });
    censuses.push({ run, result });
    // What she stood on, by kind, with a link to one of each.
    const byKind = new Map<string, { walk: number; jump: number; example: Stand }>();
    // One stand on each solid per metre, for the clauses measured over what she reached.
    const seen = new Set<string>();
    for (const stand of result.stands) {
      const kind = stand.on.what;
      let entry = byKind.get(kind);
      if (!entry) byKind.set(kind, (entry = { walk: 0, jump: 0, example: stand.at }));
      entry[stand.how] += 1;
      if (!stand.on.collider || FLOOR_KINDS.has(kind)) continue;
      const key = `${stand.on.collider.handle}:${Math.round(stand.at.x)},${Math.round(stand.at.z)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      allTops.push({ space: run, at: stand.at, on: stand.on, how: stand.how });
    }
    const tops = allTops.filter((t) => t.space === run).length;
    console.log(`  ${run.name}: ${result.flood.nodes.length} places half a metre apart she stands, ${result.home.size} of them home (walked to and back), ${result.landings} landings that opened new ground, ${tops} metre-squares of ${new Set(allTops.filter((t) => t.space === run).map((t) => t.on.collider)).size} solids stood on, ${((performance.now() - t0) / 1000).toFixed(0)} s`);
    note(`clause 4, ${run.name}: ${costLine(result.cost)}`);
    for (const [kind, entry] of [...byKind].sort((a, b) => b[1].walk + b[1].jump - (a[1].walk + a[1].jump)).slice(0, 40)) {
      console.log(`    ${String(entry.walk + entry.jump).padStart(6)}  ${kind.padEnd(34)} [walk ${entry.walk}, jump ${entry.jump}]  ${run.link(entry.example)}`);
    }
    // Roofs and enclosures: the places themselves. A roof is hers to reach
    // (Jim, 12 Dec 2026, in the header): said, never failed — a trap on one is
    // the get-back clauses' below, standing over nothing drawn is clause 2's.
    const roofs = result.stands.filter((s) => roofAt(s.on, s.at) !== null);
    if (roofs.length) note(`${run.name}: ${roofs.length} place(s) on a roof — reachable, so hers (Jim, 12 Dec 2026), asserted only as every place is (gets back, drawn under her): ${[...new Set(roofs.map((s) => `${roofAt(s.on, s.at)} (${s.on.what})`))].join(', ')}, e.g. ${run.link(roofs[0]!.at)}`);
    const canopies = result.stands.filter((s) => s.on.what in CANOPY_KINDS);
    if (canopies.length) note(`${run.name}: ${canopies.length} place(s) on an open-air canopy — ordinary tops (Jim, 19 Oct 2026), not escapes: ${[...new Set(canopies.map((s) => CANOPY_KINDS[s.on.what]))].join(', ')}, e.g. ${run.link(canopies[0]!.at)}`);
    const exhibits = result.stands.filter((s) => isEnclosure(s.on.what));
    // Jim, 9 Dec 2026: five reptile-house enclosures she can still climb into by a rock or a palm trunk beside the
    // rim — *"let her in"*: reported on stderr, not failed; the other nine must stay shut, and a pocket she gets into
    // and cannot get out of is still a failure (the one-way clauses below). So: only an enclosure outside the five
    // named is a failure. (`SOLIDS_PROVE=enclosures-shut` takes the ruling away: the five are failures again.)
    const reached = new Set(exhibits.map((s) => s.on.what));
    const strangers = [...reached].filter((what) => PROVE === 'enclosures-shut' || !ENCLOSURES_SHE_MAY_ENTER.has(what));
    const welcome = [...reached].filter((what) => !strangers.includes(what));
    say(
      strangers.length === 0,
      `${run.name}: no enclosure reached but the five she may climb into (Jim, 9 Dec 2026)${strangers.length ? ` — ${exhibits.filter((s) => strangers.includes(s.on.what)).length} places in: ${strangers.join(', ')}, e.g. ${run.link(exhibits.find((s) => strangers.includes(s.on.what))!.at)}` : ''}`,
    );
    if (welcome.length > 0) note(`${run.name}: ${exhibits.filter((s) => welcome.includes(s.on.what)).length} place(s) in ${welcome.length} of the ${ENCLOSURES_SHE_MAY_ENTER.size} enclosures she may climb into by a rock or a palm trunk (Jim, 9 Dec 2026): ${welcome.join(', ')}, e.g. ${run.link(exhibits.find((s) => welcome.includes(s.on.what))!.at)}`);
    const perched = result.stands.filter((s) => s.on.what in PERCH_KINDS);
    if (perched.length) {
      const byPerch = new Map<string, Stand[]>();
      for (const s of perched) byPerch.set(s.on.what, [...(byPerch.get(s.on.what) ?? []), s.at]);
      note(`${run.name}: guards stood on but not passed — ${[...byPerch].map(([kind, at]) => `${kind} ×${at.length}, e.g. ${run.link(at[0]!)}`).join('; ')}`);
    }
    if (run === theParkRun) {
      // Out of the park: a body wholly past its edge, not stood on the wall that is it.
      //
      // **Past the edge in the planet's metres, as clause 7 asks it**
      // (`insideTheEdge`), not her x and z against the edge's line in plan:
      // the leash stands along up and up leans, so 9 m up on the Rail Race
      // station's top landing (#946) a place held well inside it read up to
      // 3 m "out" in plan — 18 of them on seed 5. And **the platform is the
      // one floor out there** (`onRailRaceStationPlatform`, clause 7's own
      // exemption): walled round, it is where she waits for the race.
      const past = result.stands.filter((s) => insideTheEdge(s.at) < -PLAYER_RADIUS && !(s.on.what in PERCH_KINDS));
      const platform = past.filter((s) => onRailRaceStationPlatform(s.at, world.railRace.pier));
      const out = past.filter((s) => !onRailRaceStationPlatform(s.at, world.railRace.pier));
      note(`the park: ${platform.length} place(s) past the edge are out on the Rail Race station's platform, walled round — the one floor out there, not counted as out${platform.length ? `, e.g. ${run.link(platform[0]!.at)}` : ''}`);
      say(out.length === 0, `the park: nowhere past its edge (her census looks ${PAST_THE_EDGE} m out)${out.length ? ` — ${out.length}: e.g. on ${out[0]!.on.what} ${(-insideTheEdge(out[0]!.at)).toFixed(2)} m out at ${run.link(out[0]!.at)}` : ''}`);
    } else {
      // Off the edge of a space: a drop to well below where she started.
      // Somewhere she walks to and back from is the space's own floor, however low (the castle's plaza round its deck).
      const below = result.stands.filter((s) => altitudeAt(s.at.x, s.at.y, s.at.z) < altitudeAt(run.start.x, run.start.y, run.start.z) - 1.5 && !result.isHome(s.at.x, s.at.z, s.at.y));
      say(below.length === 0, `${run.name}: nowhere off its own floor${below.length ? ` — ${below.length}: e.g. on ${below[0]!.on.what} at y ${below[0]!.at.y.toFixed(1)}, ${run.link(below[0]!.at)}` : ''}`);
    }
    // **The line, open** (Jim, 19 Oct 2026: she may hop its fence onto the
    // track and back). So what matters is the way back off it: from every
    // point along it, on the track bed, she gets off it again. Every point,
    // not only those the census happened to land her on.
    if (run === theParkRun) {
      const LINE_STEP = 2.4;
      let points = 0;
      let home = 0;
      let withCensus = 0;
      let searched = 0;
      const trapped: string[] = [];
      const t4b = performance.now();
      for (let d = 0; d < route.length; d += LINE_STEP) {
        route.pointAt(d, rail);
        const at = physics.standingSpot(HER, rail.x, rail.y, rail.z, 1.2, { people: false });
        if (!at) continue;
        points += 1;
        if (result.isHome(at.x, at.z, at.y)) home += 1;
        else if (result.getsBackFrom(at.x, at.z, at.y)) withCensus += 1;
        else {
          searched += 1;
          if (!getsBack(girl, at, result.getsBackFrom, run.inSpace, 20, CENSUS_FPS)) trapped.push(`${run.link(at)} (${d.toFixed(0)} m round the loop)`);
        }
      }
      say(
        points > 0 && trapped.length === 0,
        `the line: from every one of ${points} points along it, ${LINE_STEP} m apart on the track bed, she gets off it again (${home} walking, ${withCensus} by the ways back her census found, ${searched} by her own search)${trapped.length ? ` — ${trapped.length} with no way off: ${trapped.slice(0, 6).join('; ')}` : ''}`,
      );
      note(`clause 4, the line: ${points} points along it asked in ${((performance.now() - t4b) / 1000).toFixed(0)} s`);
    }
    // **Every place she gets to, she gets back from** — RETIRED (Jim, 12 Dec
    // 2026; #899): its controls did not go red. Said on every run, never asserted.
    const stuck = result.away.filter((group) => !group.escaped);
    note(`${run.name}: clause 4's "she gets back from every place she reaches" is RETIRED (#899, Jim 12 Dec 2026) — its controls did not go red, so it asserts nothing; ${result.away.length} one-way group(s) found, ${stuck.length} the census did not get her out of${stuck.length ? `, e.g. ${run.link(stuck[0]!.entry)}` : ''}`);
    // Never inside anything: the character controller keeps her a skin clear
    // of everything, and every landing is asked.
    say(
      result.inside.length === 0,
      `${run.name}: no landing of her ${result.cost.runs} run-and-jumps leaves her body inside anything${result.inside.length ? ` — ${result.inside.length}: ${result.inside.slice(0, 6).map((w) => `${w.how} came down at ${run.link(w.at)} inside ${w.in}`).join('; ')}` : ''}`,
    );
  }
  note(
    `clause 4 simulated her jumps at ${CENSUS_FPS} fps. A faster frame rate jumps a shade higher in the limit (${JUMP_APEX_HEIGHT.toFixed(4)} m); ` +
      `her character body integrates gravity exactly, so the frame rate moves her apex by no more than a frame's rounding. SOLIDS_FPS=120 runs the census at 120 fps`,
  );
  note(`clause 4 censused seed ${PARK_SEED_ASKED}'s park and nothing else: the other shipped parks are not censused by this run (LGP_SEED=<n> asks for another)`);
}

// ---------------------------------------------------------------------------
// Where only the jet pack takes her — said, not asserted
// ---------------------------------------------------------------------------
/**
 * **Somewhere only the jet pack takes her is not a trap: she flies out the way
 * she flew in.** Every top under the open sky the pack can set her down on
 * that her census does not get back from is reported here, and asserted
 * nowhere: a place she can walk or jump to is the census's, and a place she
 * has to fly to, she can fly from.
 */
{
  const parkCensus = censuses.find((c) => c.run === theParkRun)?.result;
  if (parkCensus) {
    const STEP = 1;
    const cells = new Map<string, Stand & { on: string }>();
    const keyOf = (i: number, j: number): string => `${i},${j}`;
    const box = GARDEN_PLAY_BOUNDARY.maxRadius;
    for (let x = -box; x <= box; x += STEP) {
      for (let z = -box; z <= box; z += STEP) {
        if (spaceAt(x, z) !== SPACE_GARDEN || GARDEN_PLAY_BOUNDARY.distanceToEdge(x, z) < PLAYER_RADIUS) continue;
        // Where the pack sets her down from high above: the highest thing she fits on.
        const spot = physics.floorBelow(HER, x, terrainHeight(x, z) + 120, z, 140, { people: false });
        if (!spot || !physics.standsClear(HER, spot.x, spot.y, spot.z, { people: false }) || roomOver(physics, spot) < Infinity) continue;
        if (parkCensus.getsBackFrom(spot.x, spot.z, spot.y)) continue;
        cells.set(keyOf(Math.round(x / STEP), Math.round(z / STEP)), { ...spot, on: standsOn(physics, spot).what });
      }
    }
    const seenCells = new Set<string>();
    const pockets: { at: Stand; n: number; on: string }[] = [];
    let besideTheWalk = 0;
    for (const key of cells.keys()) {
      if (seenCells.has(key)) continue;
      seenCells.add(key);
      const stack = [key];
      let n = 0;
      let lowest = cells.get(key)!;
      let offTheEdge = false;
      while (stack.length) {
        const k = stack.pop()!;
        const cell = cells.get(k)!;
        n += 1;
        if (cell.y < lowest.y) lowest = cell;
        const [i, j] = k.split(',').map(Number) as [number, number];
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const nk = keyOf(i + di, j + dj);
          const next = cells.get(nk);
          if (next && Math.abs(altitudeAt(next.x, next.y, next.z) - altitudeAt(cell.x, cell.y, cell.z)) <= BUILDING_STEP_UP) {
            if (!seenCells.has(nk)) {
              seenCells.add(nk);
              stack.push(nk);
            }
            continue;
          }
          // Ground she gets back from, a step down or less beside it: she steps or drops straight off.
          if (!offTheEdge && parkCensus.flood.around((i + di) * STEP, (j + dj) * STEP, CELL).some((index) => parkCensus.back.has(index) && parkCensus.flood.nodes[index]!.y <= cell.y + BUILDING_STEP_UP)) offTheEdge = true;
        }
      }
      if (offTheEdge) besideTheWalk += 1;
      else pockets.push({ at: lowest, n, on: lowest.on });
    }
    pockets.sort((a, b) => b.n - a.n);
    const byOn = new Map<string, number>();
    for (const pocket of pockets) byOn.set(pocket.on, (byOn.get(pocket.on) ?? 0) + 1);
    const link = (at: Stand): string => `/spawn?pos=${at.x.toFixed(1)},${at.y.toFixed(2)},${at.z.toFixed(1)}&seed=${PARK_SEED_ASKED}`;
    note(
      `the jet pack: ${cells.size} places (${STEP} m apart) under the open sky it can set her down on that her census does not get back from — ${besideTheWalk} clusters she steps or drops straight off, and ${pockets.length} pockets she does not: ${[...byOn].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([on, k]) => `${k} on ${on}`).join(', ')}; the largest ${pockets.slice(0, 4).map((p) => `${p.n} on ${p.on} at ${link(p.at)}`).join('; ')}. She flies out the way she came; asserted nowhere`,
    );
  }
}

// ---------------------------------------------------------------------------
// 2. Tops where they are drawn — at every place the census stood her on a solid
// ---------------------------------------------------------------------------
if (spacesInPart.length && !SKIP_CENSUS) {
  console.log('\n2. DRAWN TOPS — where she stands on a solid, its drawn top is under her feet:');
  // Every building's inside is hidden while she is in the park; the census
  // stood her in each, so each is measured as drawn while she is there.
  const drawn = indexDrawnTops(park.scene, [world.building.interiorRoot, world.hotel.hotelRoot, world.library.roomRoot, world.reptileHouse.hallRoot]);
  /** Her feet: two feet a stance apart, and half a foot beyond that. The drawn top under her is the one nearest her feet within that. */
  const FEET = 0.14 + FOOT_HALF_WIDTH;
  /** Leaves are not what she stands on (the planters ruling). */
  const FOLIAGE = /^(bushes|tree-canopies|tree-cones|treeline-tree)(\[|$)/;
  const underFeet = (x: number, z: number, from: number): { y: number; name: string } | null => {
    let best: { y: number; name: string } | null = null;
    const d = FEET * Math.SQRT1_2;
    for (const [dx, dz] of [[0, 0], [FEET, 0], [-FEET, 0], [0, FEET], [0, -FEET], [d, d], [-d, d], [d, -d], [-d, -d]] as const) {
      const hit = drawn.topAt(x + dx, z + dz, from - 1.2, 2, 1.2 + 0.4, FOLIAGE);
      // Carried to her own column, so the comparison is in her one column.
      const y = hit ? carriedTo(x + dx, z + dz, hit.y, x, z) : Number.NaN;
      if (hit && (!best || Math.abs(y - from) < Math.abs(best.y - from))) best = { y, name: hit.name };
    }
    return best;
  };
  const TOLERANCE = 0.15;
  /**
   * **Tops accepted over what is drawn, one name at a time** — each with the
   * most it may stand over the drawing and why. Printed on every run, with
   * what was found; past its `most` it fails like any other.
   *
   * - `hotel.petStatue.ripika` (11 Dec 2026, ruled by Jim's coordinator): the
   *   statue's pet is one hull (`hotel/interior.ts`, `petStatue`), and it
   *   roofs the V between RiPika's ears: one place a metre, 0.40 m over her
   *   drawn head. Harmless, and a child would hardly ever stand there. Every
   *   split tried was worse — the triangles, a hull per mesh, per built part,
   *   and the body's hull plus one per ear all put her 0.97 m over the drawing
   *   at 2 places. `most` is 0.45 m, so a new fault on the statue cannot hide
   *   in it. Proved red the same day with `most` 0.35 m on seed 5: "✗ … 1
   *   more than 0.15 m off the drawn top … hotel.petStatue.ripika ×1: … she
   *   stands 0.40 m over the drawn hotel.petStatue.ripika", exit 1; at 0.45 m,
   *   exit 0 with "1 place(s) accepted …, the highest 0.40 m".
   */
  const ACCEPTED_OVER: Readonly<Record<string, { readonly most: number; readonly why: string }>> = {
    'hotel.petStatue.ripika': { most: 0.45, why: 'hull roofs the V between the ears; per-part hulls measured worse, 0.97 m' },
  };
  const accepted = new Map<string, number[]>();
  /**
   * **A filled enclosure's lid.** An open enclosure's wall (the lagoon's, the iguanas', the snake grove's) is solid as a *hull*
   * (`exhibits.ts`, `buildWall`): the wall shrink-wrapped, the ground inside filled to its top, **on purpose** — a ring of its own triangles is a pit
   * 1.45 m deep she can drop into over a rim and cannot jump out of (measured 10 Dec 2026, seed 5, `SOLIDS_SPACES=reptile`: the three of them as
   * their own triangles put 101 + 19 + 1 places into clause 4's one-way). Jim, 9 Dec, of the five enclosures she can climb into by a rock or a palm
   * trunk beside the rim: *"let her in"*. What she stands on in them is that lid, level with the wall's drawn top and over nothing drawn (the water is
   * 1.16 m under it): so for those five, **her feet on the lid are asked at the drawn wall's top** (`DrawnTopIndex.highestOf`: the kit's wall mesh of
   * that enclosure, and not the banyan or the rocks that stand in its group), not at a drawn surface under her. A lid raised past the wall, or a hull that stands any other height, is
   * red (`SOLIDS_PROVE=high-lid`).
   */
  const lidOf = (kind: string, y: number): number | null => {
    if (!ENCLOSURES_SHE_MAY_ENTER.has(kind)) return null;
    const rim = drawn.highestOf(new RegExp(`^rc-[\\w-]*wall<enclosure:${kind.replace(/'s enclosure$/, '')}<`));
    return rim !== null && Math.abs(y - rim) <= TOLERANCE ? rim : null; // flat-ok: her feet and the drawn wall top in this one space's flat
  };
  let lids = 0;
  /**
   * **Where her body touches the solid she stands on**: the point of it nearest her bottom sphere's middle
   * (`Collider.projectPoint` — her capsule is a round bottom on a stalk), when that sphere is within a few
   * centimetres of resting on it. Her feet are the sphere's lowest point and her middle is over its middle, so
   * on a narrow top (an ear's tip, a crate's corner, a battlement's crenel edge) her feet hang in the air beside
   * the surface she rests on, a tolerance's worth or a half metre off its drawn top *under her feet* (RiPika's
   * statue: feet 0.79 m over the drawn pet, resting on the tips of two ears). Asked there, at the contact, the
   * drawn surface is within the tolerance of the contact (any facing: a body against a crate's side, in a crenel or on a corner
   * touches no 'top'), or its top is under it (in a small disc round it) or it is not. Failing that, as before 10 Dec: any column of the solid within her radius, eight
   * bearings at five radii, whose solid top has its drawn top (the tips of ears and crates' corners fall between them).
   */
  const CONTACT_SLACK = 0.1;
  const CONTACT_DISC = 0.05;
  const RINGS = [0.2, 0.3, 0.4, 0.5, 0.6];
  const _restUp = new Vector3();
  /** The surface she touches is drawn there: some drawn triangle within the tolerance of the contact point, a face, an edge or a corner. */
  const drawnNear = (x: number, y: number, z: number): boolean => drawn.nearestSurface(x, y, z, TOLERANCE, FOLIAGE) !== null;
  const drawnWithin = (x: number, z: number, y: number): boolean => {
    for (let k = -1; k < 8; k += 1) {
      const a = (k / 8) * Math.PI * 2;
      const px = k < 0 ? x : x + Math.cos(a) * CONTACT_DISC;
      const pz = k < 0 ? z : z + Math.sin(a) * CONTACT_DISC;
      const top = drawn.topAt(px, pz, y - 1.2, 2, 1.2 + 0.4, FOLIAGE);
      if (top && Math.abs(top.y - y) <= TOLERANCE) return true; // flat-ok: both in this one column
    }
    return false;
  };
  const restsOnDrawn = (at: Stand, solid: Collider): number | null => {
    const up = upFor(at.x, at.y, at.z, _restUp);
    const centre = { x: at.x + up.x * PLAYER_RADIUS, y: at.y + up.y * PLAYER_RADIUS, z: at.z + up.z * PLAYER_RADIUS };
    const near = solid.projectPoint(centre, false);
    // flat-ok: a 3-D distance between two points (her bottom sphere's middle and the nearest of the solid), not a height
    const gap = Math.hypot(near.point.x - centre.x, near.point.y - centre.y, near.point.z - centre.z);
    if (gap <= PLAYER_RADIUS + CONTACT_SLACK && (drawnNear(near.point.x, near.point.y, near.point.z) || drawnWithin(near.point.x, near.point.z, near.point.y))) return Math.hypot(near.point.x - at.x, near.point.z - at.z); // flat-ok: both in this one column
    for (const r of RINGS) {
      for (let k = 0; k < 8; k += 1) {
        const a = (k / 8) * Math.PI * 2;
        const x = at.x + Math.cos(a) * r;
        const z = at.z + Math.sin(a) * r;
        const from = { x: x + up.x * 1.5, y: at.y + up.y * 1.5, z: z + up.z * 1.5 };
        const hit = physics.world.castRay(new R.Ray(from, { x: -up.x, y: -up.y, z: -up.z }), 3, true, undefined, undefined, undefined, undefined, (c) => c.handle === solid.handle);
        if (!hit) continue;
        const top = from.y - up.y * hit.timeOfImpact;
        const drawnTop = drawn.topAt(x, z, top - 1.2, 2, 1.2 + 0.4, FOLIAGE);
        if (drawnTop && Math.abs(drawnTop.y - top) <= TOLERANCE) return r; // flat-ok: both in this one column
      }
    }
    return null;
  };
  let perches = 0;
  let furthestPerch = 0;
  let measured = 0;
  let foliage = 0;
  const off: { kind: string; line: string }[] = [];
  for (const { space, at, on } of allTops) {
    const kind = on.what;
    if (softTopped(kind)) {
      foliage += 1;
      continue;
    }
    const hit = underFeet(at.x, at.z, at.y);
    if ((!hit || Math.abs(at.y - hit.y) > TOLERANCE) && on.collider && !DRAWN_FEET_ONLY) { // flat-ok: her feet and the drawn top in her one column
      const off = restsOnDrawn(at, on.collider);
      if (off !== null) {
        perches += 1;
        furthestPerch = Math.max(furthestPerch, off);
        measured += 1;
        continue;
      }
    }
    if (!hit) {
      if (lidOf(kind, at.y) !== null) {
        lids += 1;
        measured += 1;
        continue;
      }
      off.push({ kind, line: `${kind} in ${space.name}: she stands at y ${f2(at.y)} with nothing drawn under her, ${space.link(at)}` });
      continue;
    }
    measured += 1;
    const delta = at.y - hit.y; // flat-ok: both in her one column, her feet and the drawn top under them
    if (Math.abs(delta) > TOLERANCE && lidOf(kind, at.y) !== null) {
      lids += 1;
      continue;
    }
    const allowed = ACCEPTED_OVER[kind];
    if (delta > TOLERANCE && allowed && delta <= allowed.most) {
      accepted.set(kind, [...(accepted.get(kind) ?? []), delta]);
      continue;
    }
    if (Math.abs(delta) > TOLERANCE) off.push({ kind, line: `${kind} in ${space.name}: she stands ${delta > 0 ? `${f2(delta)} m over` : `${f2(-delta)} m sunk into`} the drawn ${hit.name.split('<')[0]}, ${space.link(at)}` });
  }
  for (const [kind, { most, why }] of Object.entries(ACCEPTED_OVER)) {
    const found = accepted.get(kind) ?? [];
    note(
      `clause 2 EXCEPTION ${kind}: ${found.length} place(s) accepted over its drawn top, ` +
        (found.length ? `the highest ${f2(Math.max(...found))} m` : 'none found this run, so the exception covers nothing') +
        ` (accepted up to ${most} m, failed past it): ${why}`,
    );
  }
  const byKind = new Map<string, string[]>();
  for (const entry of off) byKind.set(entry.kind, [...(byKind.get(entry.kind) ?? []), entry.line]);
  say(
    off.length === 0,
    `${measured} places she stood on a solid (one a metre per solid), measured against the drawn scene: ${off.length} more than ${TOLERANCE} m off the drawn top${off.length ? `, by kind:\n      ${[...byKind].map(([k, lines]) => `${k} ×${lines.length}: ${lines[0]}`).join('\n      ')}` : ''}`,
  );
  note(`clause 2: ${perches} of the places she stood on a solid were her body resting on its edge, her feet off its top — its drawn top there where her body rests on it, at the point of it her body touches, or on any column of it within ${RINGS[RINGS.length - 1]} m of her middle (the furthest ${furthestPerch.toFixed(2)} m)`);
  note(`clause 2: ${lids} of the places she stood on a solid were on the lid of one of the five enclosures she may climb into, level with its drawn wall's top and over nothing drawn (a filled hull, by design: never a pit)`);
  note(`clause 2 measured ${measured} of ${allTops.length} places she stood on a solid; ${foliage} were foliage-topped by ruling (${Object.entries(SOFT_TOPPED).map(([k, why]) => `${k}: ${why}`).join('; ')}); floors (${[...FLOOR_KINDS].join(', ')}) are not tops and are not measured here`);
}

// ---------------------------------------------------------------------------
// 5. Marches at the new solids
// ---------------------------------------------------------------------------
if (inPart('core')) {
  console.log('\n5. MARCHES — walked at from sixteen bearings, at a 5 cm stride and at the longest frame\'s sprint:');
  /** The kinds the engine rework made solid that had no collider at all before it. */
  const NEW_KINDS = [
    'dodgems post', 'ferris deck', 'ferris deck rail', 'paddling pool rim', 'water fight sprinkler', 'bus shelter bench', 'station bench', 'crate', 'woodpile',
    'roof trough', 'throne dais', 'throne', 'throne back', 'armour on its plinth', 'treasure chest', 'fireside bench',
    // Solid as drawn since #870: the table, its lamp's stem, and the crystal.
    BEDSIDE_KIND,
  ];
  if (PROVE === 'ghost') {
    // A station bench drawn and never solid to her: her body passes through it, as through a slide's own body.
    for (const c of ofKind('station bench')) c.collider!.setCollisionGroups(SLIDER_GROUPS);
    physics.stepWorld();
  }
  let marches = 0;
  const into: string[] = [];
  const missing: string[] = [];
  for (const kind of NEW_KINDS) {
    const all = ofKind(kind);
    if (all.length === 0) {
      missing.push(kind);
      continue;
    }
    for (const solid of all.slice(0, 3)) {
      const target = solid.collider!;
      const e = extentOf(target);
      const base = floorOfSpace(e.x, e.z);
      for (let i = 0; i < 16; i += 1) {
        const a = (i / 16) * Math.PI * 2;
        const out = e.reach + PLAYER_RADIUS + 1.5;
        const from = standsHere(e.x + Math.cos(a) * out, e.z + Math.sin(a) * out);
        // Only from ground she could be standing on, on the solid's own floor.
        if (!from || Math.abs(altitudeAt(from.x, from.y, from.z) - altitudeAt(from.x, base, from.z)) > 0.7) continue;
        for (const stride of [0.05, PLAYER_LONGEST_STEP]) {
          marches += 1;
          const sprint = stride > 0.5;
          const dt = sprint ? MAX_FRAME_DELTA : stride / PLAYER_MAX_SPEED;
          girl.place(from);
          let deepest = 0;
          for (let t = 0; t < 3; t += dt) {
            const p = girl.real.position;
            const dx = e.x - p.x;
            const dz = e.z - p.z;
            if (Math.hypot(dx, dz) < 0.05) break;
            girl.step(dt, { dx, dz, sprint });
            const inside = insideOf(physics, girl.feet, 0, girl.collider, (c) => c === target)[0];
            if (inside) deepest = Math.max(deepest, inside.depth);
          }
          if (deepest > 0.07) into.push(`${kind} at (${e.x.toFixed(1)}, ${e.z.toFixed(1)}), ${((a * 180) / Math.PI).toFixed(0)}° at ${stride.toFixed(2)} m a frame: ${f2(deepest)} m into it`);
        }
      }
    }
  }
  say(marches > 0 && into.length === 0, `${marches} marches at ${NEW_KINDS.length - missing.length} new kinds of solid: ${into.length} got her body into one${into.length ? `:\n      ${into.slice(0, 8).join('\n      ')}` : ''}`);
  if (missing.length) note(`clause 5: no ${missing.join(', ')} in this park (a seed may not build one), so none was marched at`);
}

// ---------------------------------------------------------------------------
// 6. Headroom
// ---------------------------------------------------------------------------
if (spacesInPart.length && !SKIP_CENSUS) {
  console.log('\n6. HEADROOM — every top she reached has room for all of her:');
  if (PROVE === 'no-headroom') {
    const victim = allTops.find((t) => t.space === theParkRun);
    if (victim) addBlock('proof: a low canopy', victim.at.x, victim.at.z, 0.5, 0.5, altitudeAt(victim.at.x, victim.at.y, victim.at.z) - altitudeAt(victim.at.x, floorOfSpace(victim.at.x, victim.at.z), victim.at.z) + 1.0, altitudeAt(victim.at.x, victim.at.y, victim.at.z) - altitudeAt(victim.at.x, floorOfSpace(victim.at.x, victim.at.z), victim.at.z) + 1.5);
  }
  const cramped = allTops.filter((t) => insideOf(physics, t.at, 0.02, girl.collider).length > 0);
  say(cramped.length === 0, `${allTops.length} places she stood on a solid: ${cramped.length} with something in the room her body takes over it${cramped.length ? ` — e.g. on ${cramped[0]!.on.what}, ${insideOf(physics, cramped[0]!.at, 0.02, girl.collider).map((w) => w.what).join(', ')} in it, ${cramped[0]!.space.link(cramped[0]!.at)}` : ''}`);
}

// ---------------------------------------------------------------------------
// 14. Ceilings
// ---------------------------------------------------------------------------
if (spacesInPart.length && !SKIP_CENSUS) {
  console.log('\n14. CEILINGS — her hat is under each one that passes through a solid, from every place the census stood her:');
  /**
   * A ceiling (`ceilings.ts`) is a slab nobody draws, over every wall top and every solid in its room — except the solids its plan names as **out of
   * her reach**, which the slab passes through (the reptile hall's three ribs, whose crowns stand 0.9 m up into it). That name is a claim, and this is
   * what measures it: **her highest hat is a jump from the highest place the census stood her under the slab, and it clears the underside by a hat's
   * clearance** — so nothing the slab is inside is anywhere she can touch, and no jump of hers ends against nothing. The places are the census's own
   * (every place she walks to or lands on, in the space) and her jump's apex is her own (`JUMP_APEX_HEIGHT`).
   *
   * Asserted of the ceilings that pass through something. Of every other ceiling it is a note, not an assertion: a room's ceiling is allowed to meet her
   * hat from a place she was never meant to stand (the hotel garden: she climbs to feet 2.07 m up the bathroom nook's stair, and a jump from there puts her
   * hat 0.69 m through its 4.78 m slab — seed 5, 10 Dec 2026, with the planter back in the room), and what keeps her off the wall tops is clauses 4, 6 and
   * 9, not this.
   */
  const slabs: { ceiling: NonNullable<ReturnType<typeof ceilingOf>>; minX: number; maxX: number; minZ: number; maxZ: number }[] = [];
  physics.world.forEachCollider((collider: Collider) => {
    const ceiling = ceilingOf(collider);
    if (!ceiling) return;
    const e = extentOf(collider);
    slabs.push({ ceiling, minX: e.minX, maxX: e.maxX, minZ: e.minZ, maxZ: e.maxZ });
  });
  const reach = JUMP_APEX_HEIGHT + KID_HEIGHT;
  const untouched: string[] = [];
  let measuredSlabs = 0;
  let asserted = 0;
  for (const { ceiling, minX, maxX, minZ, maxZ } of slabs) {
    const underside = ceilingUnderside(ceiling.collider);
    let highest: { y: number; how: string } | null = null;
    let places = 0;
    const consider = (at: Stand, how: string): void => {
      if (at.x < minX || at.x > maxX || at.z < minZ || at.z > maxZ || at.y > underside) return;
      places += 1;
      if (!highest || at.y > highest.y) highest = { y: at.y, how };
    };
    for (const { result } of censuses) {
      for (const node of result.flood.nodes) consider(node, 'a place she walks to');
      for (const stand of result.stands) consider(stand.at, `a place she ${stand.how === 'jump' ? 'lands on' : 'walks to'}, on ${stand.on.what}`);
    }
    if (!highest) {
      untouched.push(ceiling.space);
      continue;
    }
    measuredSlabs += 1;
    const best: { y: number; how: string } = highest;
    const hat = best.y + reach;
    const margin = underside - hat;
    const line = `${ceiling.space}: her hat is highest ${hat.toFixed(2)} m, a jump from ${best.how} at y ${best.y.toFixed(2)} (of ${places} places under it); the underside is ${underside.toFixed(2)} m — ${margin >= 0 ? `${margin.toFixed(2)} m clear` : `${(-margin).toFixed(2)} m THROUGH it`} (a hat's clearance is ${CEILING_HAT_CLEARANCE} m)`;
    if (ceiling.passesThrough.length > 0) {
      asserted += 1;
      say(margin >= CEILING_HAT_CLEARANCE, `${line}; it passes through ${ceiling.passesThrough.join(', ')}`);
    } else {
      note(`clause 14 (not asserted: it passes through nothing): ${line}`);
    }
  }
  say(slabs.length > 0, `${slabs.length} ceilings in the world${PROVE === 'no-ceilings' ? ' (SOLIDS_PROVE=no-ceilings took them out)' : ''}: ${measuredSlabs} have census places under them in this run, ${asserted} of them pass through a solid named out of her reach and are asserted`);
  if (untouched.length) note(`clause 14 measured nothing under: ${untouched.join(', ')} — no census ran there in this run${ONLY_SPACES.length || PART_ASKED !== null ? ` (${[PART_ASKED !== null ? `--part=${PART_ASKED}` : '', ONLY_SPACES.length ? `SOLIDS_SPACES=${ONLY_SPACES.join(',')}` : ''].filter(Boolean).join(', ')})` : ''}`);
}

// ---------------------------------------------------------------------------
// 7. The boundary at height
// ---------------------------------------------------------------------------
/** Where `feet` stands over the grass, found by dropping along the local up (a few fixed-point steps; up changes slowly). */
function groundUnder(feet: { readonly x: number; readonly y: number; readonly z: number }): { x: number; z: number } {
  let x = feet.x;
  let z = feet.z;
  for (let i = 0; i < 12; i += 1) {
    const ground = terrainHeight(x, z);
    const up = upFor(x, ground, z, new Vector3());
    const height = planetRadiusAt(feet.x, feet.y, feet.z) - planetRadiusAt(x, ground, z); // along up: the radial line through the ground point
    x = feet.x - up.x * height;
    z = feet.z - up.z * height;
  }
  return { x, z };
}
/**
 * **How far her body is inside the park's edge, in the planet's own metres**:
 * the edge stood up along up is the face through the planet's middle and the
 * edge's tangent where it passes nearest her, and this is her lowest point of
 * width — the middle of her bottom sphere, nearest that face of all of her,
 * because every line of her stands along up from the same middle — measured
 * square to it. Her radius is the room she needs from it.
 *
 * Not her place on the grass against the edge in plan, which is what this
 * clause asked until 9 Dec: out here the ground leans 23-26 degrees, so a
 * metre across it is 0.90 m in plan, and a body held a skin off the leash
 * (0.63 m from its face, measured) read 0.54-0.57 m "from the edge" — 83 of
 * 256 pushes "got past" it, every one held where it should be.
 */
function insideTheEdge(feet: { readonly x: number; readonly y: number; readonly z: number }): number {
  const under = groundUnder(feet);
  const gap = GARDEN_PLAY_BOUNDARY.distanceToEdge(under.x, under.z);
  // The edge's nearest point in plan, and its tangent there.
  const e = 0.05;
  const gx = (GARDEN_PLAY_BOUNDARY.distanceToEdge(under.x + e, under.z) - GARDEN_PLAY_BOUNDARY.distanceToEdge(under.x - e, under.z)) / (2 * e);
  const gz = (GARDEN_PLAY_BOUNDARY.distanceToEdge(under.x, under.z + e) - GARDEN_PLAY_BOUNDARY.distanceToEdge(under.x, under.z - e)) / (2 * e);
  const g = Math.hypot(gx, gz) || 1;
  const bx = under.x - (gx / g) * gap;
  const bz = under.z - (gz / g) * gap;
  const lifted = (x: number, z: number): Vector3 => new Vector3(x, terrainHeight(x, z) + GROUND_SPHERE_RADIUS, z); // from the planet's middle
  const edge = lifted(bx, bz);
  const along = lifted(bx - (gz / g) * 0.5, bz + (gx / g) * 0.5).sub(lifted(bx + (gz / g) * 0.5, bz - (gx / g) * 0.5));
  const face = new Vector3().crossVectors(edge, along).normalize();
  // Her bottom sphere's middle, from the planet's middle.
  const up = upFor(feet.x, feet.y, feet.z, new Vector3());
  const middle = new Vector3(feet.x, feet.y + GROUND_SPHERE_RADIUS, feet.z).addScaledVector(up, PLAYER_RADIUS);
  // Signed, positive on the park's side: the side a point 5 m in from the edge is on (in is up the gradient).
  const parkSide = Math.sign(lifted(bx + (gx / g) * 5, bz + (gz / g) * 5).dot(face));
  return parkSide * middle.dot(face);
}
if (inPart('core')) {
  console.log('\n7. THE BOUNDARY AT HEIGHT — her body pushed at the park\'s edge never gets past it, from the grass to ten metres up:');
  if (PROVE === 'no-bounds') {
    for (const c of everyCollider(physics)) if (BOUNDARY_KINDS.has(c.what)) physics.remove(c.collider!);
    physics.stepWorld();
  }
  // `SOLIDS_EDGE=plan` asks it the way it was asked until 9 Dec, on the grass in plan (red: see insideTheEdge).
  const IN_PLAN = process.env['SOLIDS_EDGE'] === 'plan';
  if (IN_PLAN) process.stderr.write('check:solids clause 7: SOLIDS_EDGE=plan — her place on the grass against the edge in plan, not in the planet\'s metres\n');
  // Her body, moved by the character controller with no gravity: held at a height, pushed outward.
  const body = new CharacterBody(physics, HER, 'check:solids: her body at the edge', DEFAULT_RULES);
  let pushes = 0;
  let unplaced = 0;
  let nearest = Infinity;
  const out: string[] = [];
  const onPlatform: string[] = [];
  for (let i = 0; i < 64; i += 1) {
    const a = (i / 64) * Math.PI * 2;
    let r = 20;
    while (GARDEN_PLAY_BOUNDARY.distanceToEdge(Math.cos(a) * r, Math.sin(a) * r) > 1.5 && r < 400) r += 0.5;
    for (const lift of [0, 1.5, 4, 10]) {
      // From somewhere her body fits, inward from there.
      let from = r;
      const feetAt = (at: number): Stand => {
        const x = Math.cos(a) * at;
        const z = Math.sin(a) * at;
        const up = upFor(x, terrainHeight(x, z), z, new Vector3());
        return { x: x + up.x * (lift + 0.05), y: terrainHeight(x, z) + up.y * (lift + 0.05), z: z + up.z * (lift + 0.05) };
      };
      let p = feetAt(from);
      while (!physics.standsClear(HER, p.x, p.y, p.z, { people: false }) && from > r - 12) p = feetAt((from -= 0.25));
      if (!physics.standsClear(HER, p.x, p.y, p.z, { people: false })) {
        unplaced += 1;
        continue;
      }
      pushes += 1;
      body.place(p.x, p.y, p.z);
      for (let k = 0; k < 40; k += 1) {
        body.velocity.set(Math.cos(a) * 9, 0, Math.sin(a) * 9);
        body.vUp = 0;
        body.move(1 / 30, 0);
      }
      // Her place on the grass **under her along her own up**, not her x, z: out
      // here up leans (26 degrees at r = 97 m), and so does the edge's leash —
      // a 30 m-high wall stood along up — so at 10 m up both sit 4 m further
      // out in plan. Asked of her raw x, z, a body held *properly* by the wall
      // read 4 m past the edge: 192 of 256 "got past" it, with the leash
      // there and every ray hitting it at every lift.
      const gap = IN_PLAN ? GARDEN_PLAY_BOUNDARY.distanceToEdge(groundUnder(body.feet).x, groundUnder(body.feet).z) : insideTheEdge(body.feet);
      // The one place past the edge she may be: out on the Rail Race station's
      // platform, walled round (`station.ts`). Counted, and said, below.
      if (gap < PLAYER_RADIUS - 0.05 && onRailRaceStationPlatform(body.feet, world.railRace.pier)) {
        onPlatform.push(`${((a * 180) / Math.PI).toFixed(0)}° at ${lift} m up`);
        continue;
      }
      nearest = Math.min(nearest, gap);
      if (gap < PLAYER_RADIUS - 0.05) out.push(`${((a * 180) / Math.PI).toFixed(0)}° at ${lift} m up: her middle ${gap.toFixed(2)} m from the edge, at ${at3(body.feet)}`);
    }
  }
  body.dispose();
  say(pushes > 0 && out.length === 0, `${pushes} bodies pushed 12 m outward at 64 bearings, from the grass to 10 m up: ${out.length} got past the edge${out.length ? ` — ${out.slice(0, 6).join('; ')}` : ''}`);
  process.stderr.write(
    `check:solids clause 7: ${onPlatform.length} push(es) ended past the edge on the Rail Race station's platform, held by its walls — not counted as getting past${onPlatform.length ? ` (${onPlatform.join('; ')})` : ''}\n`,
  );
  note(`clause 7: the nearest her middle came to the edge was ${nearest.toFixed(2)} m inside it (her radius ${PLAYER_RADIUS}); ${unplaced} of ${64 * 4} bearing-heights had no room for her within 12 m of the edge and pushed nothing`);
}

// ---------------------------------------------------------------------------
// Her step, as a proof breaks it
// ---------------------------------------------------------------------------
/** Her body's step made `height` (its rules: the step is her body's own, `CharacterBody.stepUp`): what `tall-step`, `low-step` and `clock-step` break. */
function setStep(body: CharacterBody, height: number): void {
  const inside = body as unknown as { rules: typeof DEFAULT_RULES };
  if (inside.rules.stepHeight === height) return;
  inside.rules = { ...inside.rules, stepHeight: height };
}
/** The step a proof gives her on a frame `dt` long, or null for her own. */
const brokenStep = (dt: number): number | null =>
  PROVE === 'tall-step' ? 1.0 : PROVE === 'low-step' ? 0.2 : PROVE === 'clock-step' ? (dt < 1 / 45 ? BUILDING_STEP_UP : 0.2) : null;
/** One frame of the census's girl, with the step a proof gives her, and — for `auto-hop` — a jump pressed for her where the floor ahead is not her own. */
function stepHer(g: Girl, dt: number, dx: number, dz: number, sprint = false): void {
  const step = brokenStep(dt);
  if (step !== null) setStep(g.body, step);
  let jump = false;
  if (PROVE === 'auto-hop' && !g.airborne && Math.hypot(dx, dz) > 1e-9) {
    const feet = g.feet;
    const d = Math.hypot(dx, dz);
    const ahead = physics.floorBelow(HER, feet.x + (dx / d) * 0.5, feet.y + BUILDING_STEP_UP, feet.z + (dz / d) * 0.5, BUILDING_STEP_UP + 1.5, { people: false, exclude: g.collider });
    jump = !ahead || Math.abs(planetRadiusAt(ahead.x, ahead.y, ahead.z) - planetRadiusAt(feet.x, feet.y, feet.z)) > 0.1;
  }
  g.step(dt, { dx, dz, sprint, jump });
}

/** A long, thin solid's line: its middle, its long axis, how far it reaches along it, and its half-width — the principal axis of its points in plan. */
interface WallLine { readonly cx: number; readonly cz: number; readonly ux: number; readonly uz: number; readonly half: number; readonly halfWidth: number }
function wallLine(collider: Collider): WallLine {
  const points = pointsOf(collider);
  const mx = points.reduce((s, p) => s + p.x, 0) / points.length;
  const mz = points.reduce((s, p) => s + p.z, 0) / points.length;
  let xx = 0;
  let xz = 0;
  let zz = 0;
  for (const p of points) {
    xx += (p.x - mx) ** 2;
    xz += (p.x - mx) * (p.z - mz);
    zz += (p.z - mz) ** 2;
  }
  const angle = 0.5 * Math.atan2(2 * xz, xx - zz);
  const ux = Math.cos(angle);
  const uz = Math.sin(angle);
  let t0 = Infinity;
  let t1 = -Infinity;
  let s0 = Infinity;
  let s1 = -Infinity;
  for (const p of points) {
    const t = (p.x - mx) * ux + (p.z - mz) * uz;
    const s = -(p.x - mx) * uz + (p.z - mz) * ux;
    t0 = Math.min(t0, t);
    t1 = Math.max(t1, t);
    s0 = Math.min(s0, s);
    s1 = Math.max(s1, s);
  }
  const tm = (t0 + t1) / 2;
  const sm = (s0 + s1) / 2;
  return { cx: mx + ux * tm - uz * sm, cz: mz + uz * tm + ux * sm, ux, uz, half: (t1 - t0) / 2, halfWidth: (s1 - s0) / 2 };
}
/** A solid low and long enough to walk along and to walk into: a wall, a rim, a coping, a fence. */
const isWall = (line: WallLine): boolean => line.half >= 0.75 && line.halfWidth <= 0.6 && line.half > 2 * line.halfWidth;
/** Where her body stands on `collider`'s top at `(x, z)`, if it fits there. */
function onTopAt(collider: Collider, x: number, z: number): Stand | null {
  const e = extentOf(collider);
  const top = physics.floorBelow(HER, x, e.maxY + 1.5, z, e.maxY - e.minY + 3, { people: false });
  if (!top || standsOn(physics, top).collider !== collider || !physics.standsClear(HER, top.x, top.y, top.z, { people: false })) return null;
  return top;
}

/**
 * **A face's first level — how much of it holds her middle, and how high it is**: walking in from the face line `(fx, fz)` along
 * `(ix, iz)`, the length over which her body rests on `collider` at one height (within a centimetre of where the
 * run began), from where it first rests on it. A plain top is as deep as it is — a bench's 0.5 m, a wall's 0.3.
 * A sofa's seat is **a few centimetres**: her body is 1.24 m round and the seat 0.68 m deep in front of the back,
 * so she rests on its front edge with her back against the backrest, and from there on, over the back's front
 * edge, her resting height is a ramp (the round of her bottom sphere on the ridge), no level at all.
 */
function firstLevel(collider: Collider, fx: number, fz: number, ix: number, iz: number, depth = 1.2): { width: number; y: number } {
  let level: number | null = null;
  let width = 0;
  for (let d = 0; d <= depth; d += 0.01) {
    const at = onTopAt(collider, fx + ix * d, fz + iz * d);
    if (!at) {
      if (level !== null) break;
      continue;
    }
    const alt = altitudeAt(at.x, at.y, at.z);
    if (level === null) level = alt;
    if (Math.abs(alt - level) > 0.012) break;
    width += 0.01;
  }
  return { width, y: level ?? Number.NaN };
}

// ---------------------------------------------------------------------------
// 9. Along the tops, and up the low walls
// ---------------------------------------------------------------------------
/**
 * **She walks the length of every wall top and rim she reaches and nothing
 * throws her off** (QA on PR #722: an auto-hop threw her a metre and a half up
 * and off a garden wall's top), **and walking into a low wall she steps up it
 * where it is no taller than her step, and is held at it where it is** — her
 * character controller's step, `BUILDING_STEP_UP` — never stopped dead at a
 * step, never walked up more, and the same on every frame clock.
 *
 * **A wall whose top is narrower than a foot is an edge, not a step** (`measuredTop.ts`'s `FOOT_HALF_WIDTH`: a fence's rail — she hops it, she does not
 * climb it, Jim 19 Oct): its faces are asked the other way round, held at every height and clock and never put up on it. And **a face is met from the
 * ground**: a contact that is itself the top of a guard (`PERCH_KINDS`: the next rail or post of the same fence) is walking along it, not up a face.
 * (10 Dec 2026: the railway fence's 'stopped her dead' x6 — 170 faces of it on one seed — were both: 87 began on the fence itself, and the rest were a
 * 9 cm rail read as a 0.06-0.56 m step because the ground rises under her toward it.)
 */
if (spacesInPart.length && !SKIP_CENSUS) {
  console.log('\n9. ALONG THE TOPS — the length of every wall top she reaches, and into every face of a low wall:');
  // The librarian owl stands behind her desk, in the lane of the desk's back face: walked into from there, the face was
  // sometimes her body (a person, stepped up onto: 'on nothing', 0.47 m up, at 2 of 12 clocks) and not the desk.
  // Clause 9 asks about low walls, not people: she is out of the world for it and back after.
  const owlBody = world.library.owl.solid.body;
  const owlWas = owlBody.isEnabled();
  owlBody.setEnabled(false);
  physics.stepWorld();
  const dt = 1 / CENSUS_FPS;
  const walls = new Map<Collider, { line: WallLine; space: SpaceRun }>();
  for (const t of allTops) {
    if (walls.has(t.on.collider!)) continue;
    const line = wallLine(t.on.collider!);
    if (isWall(line)) walls.set(t.on.collider!, { line, space: t.space });
  }
  let walks = 0;
  let thrown = 0;
  let fellOff = 0;
  const firstThrown: string[] = [];
  const firstFell: string[] = [];
  for (const [wall, { line, space }] of walls) {
    for (const sign of [1, -1]) {
      // From as near one end as her body stands on it, to as near the other.
      let t0 = -line.half * sign;
      let from: Stand | null = null;
      while (t0 * sign <= line.half && !(from = onTopAt(wall, line.cx + line.ux * t0, line.cz + line.uz * t0))) t0 += 0.1 * sign;
      let t1 = line.half * sign;
      let to: Stand | null = null;
      while ((t1 - t0) * sign >= 0.5 && !(to = onTopAt(wall, line.cx + line.ux * t1, line.cz + line.uz * t1))) t1 -= 0.1 * sign;
      if (!from || !to || (t1 - t0) * sign < 0.5) continue;
      walks += 1;
      girl.place(from);
      const frames = Math.ceil((t1 - t0) * sign / (PLAYER_MAX_SPEED * 0.5) / dt) + Math.ceil(1 / dt);
      for (let f = 0; f < frames; f += 1) {
        const p = girl.real.position;
        const dx = to.x - p.x;
        const dz = to.z - p.z;
        if (Math.hypot(dx, dz) < 0.2) break;
        const was = girl.airborne;
        stepHer(girl, dt, dx, dz);
        if (!was && girl.airborne && girl.real.insides.verticalVelocity > JUMP_SPEED * 0.5) {
          thrown += 1;
          if (firstThrown.length < 4) firstThrown.push(`along ${physics.infoOf(wall)?.what} in ${space.name} from ${space.link(from)}: thrown up at ${at3(girl.feet)}`);
          break;
        }
        if (!was && girl.airborne) {
          fellOff += 1;
          if (firstFell.length < 3) firstFell.push(`${physics.infoOf(wall)?.what} in ${space.name} at ${space.link(girl.feet)}`);
          break;
        }
      }
    }
  }
  say(walks > 0 && thrown === 0, `${walks} walks along ${walls.size} wall tops and rims she reaches, end to end: ${thrown} threw her up off it${firstThrown.length ? ` — ${firstThrown.join('; ')}` : ''}`);
  note(`clause 9: of ${walks} walks along a top, ${fellOff} stepped off its side before its end${firstFell.length ? ` (e.g. ${firstFell.join('; ')})` : ''} — a fall, not a throw: a narrow top she drifts off is not asserted here`);

  // **Every face of every low wall in these spaces, both sides, every metre.**
  const ids = new Set(spacesInPart.map((run) => spaceAt(run.start.x, run.start.z)));
  const low: { wall: Collider; line: WallLine }[] = [];
  for (const c of everyCollider(physics)) {
    if (!c.collider || isPerson(c.collider) || TRAIN_KINDS.has(c.what) || c.what.startsWith('proof')) continue;
    const e = extentOf(c.collider);
    if (!ids.has(spaceAt(e.x, e.z)) || !runOf(e.x, e.z)?.inSpace(e.x, e.z)) continue;
    const over = heightOf(c.collider);
    if (over < 0.1 || over > JUMP_APEX_HEIGHT + 0.2) continue;
    const line = wallLine(c.collider);
    if (isWall(line)) low.push({ wall: c.collider, line });
  }
  type Outcome = 'up' | 'steps' | 'stopped' | 'crowded' | 'other';
  let jitterSeed = 1;
  const jitter = (): number => {
    jitterSeed = (jitterSeed * 1103515245 + 12345) & 0x7fffffff;
    return jitterSeed / 0x7fffffff;
  };
  const CLOCKS: readonly { name: string; clock: () => number; phase: number }[] = [
    { name: '60 fps', clock: () => 1 / 60, phase: 0 },
    { name: '60 fps, 4 cm on', clock: () => 1 / 60, phase: 0.037 },
    { name: '60 fps, 7 cm on', clock: () => 1 / 60, phase: 0.071 },
    { name: '30 fps', clock: () => 1 / 30, phase: 0 },
    { name: '120 fps', clock: () => 1 / 120, phase: 0 },
    { name: 'a jittered clock', clock: () => 1 / (45 + jitter() * 30), phase: 0 },
  ];
  /**
   * One walk in at a face from `from` along `(dx, dz)`: up onto it or over it, held at it, or something else, in 2 s.
   * Up onto it is up onto **its top there** (`top`, within {@link SHELF}): a solid of several tops — a sofa, its seat
   * 0.5 m and its back 0.92 m — stood on by its seat is a step taken onto a shelf of it, and she is held at the rest
   * (9 Dec: the lobby's sofas "walked her up" a 0.88 m face 6 times — every one onto the seat).
   */
  const SHELF = 0.1;
  /** A first level within a step of her feet that holds her middle for less than this is a knife-edge: climbed or held, either (a sofa's seat). */
  const KNIFE = 0.25;
  /** Did the last {@link walkIn} go over the wall across its end? For the note of which faces were so. */
  let overAnEnd = false;
  const walkIn = (wall: Collider, line: WallLine, from: Stand, dx: number, dz: number, clock: () => number, sprint: boolean, nx: number, nz: number, top: number, step: boolean, askCrowd = true): Outcome => {
    girl.place(from);
    overAnEnd = false;
    // From when she is first up on this wall: the way she has come on along her walk, the least of her pace in any
    // frame of it, whether her feet have been on nothing else, and whether her middle has been over the wall itself.
    let up = false;
    let comeOn = 0;
    let keptOn = true;
    let onlyOnIt = true;
    let middleOver = false;
    let heldFor = PROVE === 'held-on-top' ? 0.2 : 0;
    const sideOf = (x: number, z: number): number => (x - line.cx) * nx + (z - line.cz) * nz;
    const startSide = sideOf(from.x, from.z);
    // **By steps, or in one**: the most she rose in a single frame with her feet on something at both ends of it
    // — a step her controller takes. A wall taller than a step has no such frame; a staircase of two (a sofa's seat,
    // then its back) has two, each no more than her step: climbed by steps, not walked up in one ('steps').
    let snap = 0;
    let before = altitudeAt(girl.real.position.x, girl.real.position.y, girl.real.position.z);
    let wasGrounded = !girl.airborne;
    const climbed = (): Outcome => (snap > BUILDING_STEP_UP + 0.02 ? 'up' : 'steps');
    for (let elapsed = 0; elapsed < 2; ) {
      const step = clock();
      elapsed += step;
      const holding = up && heldFor > 0;
      if (holding) heldFor -= step;
      const heldAt = holding ? { ...girl.feet } : null;
      stepHer(girl, step, dx, dz, sprint);
      // Put back where she was: letting go of the stick is no stop, she runs on across a table's end (0.4 m) by herself.
      if (heldAt) girl.place(heldAt);
      const p = girl.real.position;
      const cameOn = p.x * dx + p.z * dz;
      if (up && cameOn - comeOn < 0.5 * PLAYER_MAX_SPEED * step) keptOn = false;
      comeOn = cameOn;
      const now = altitudeAt(p.x, p.y, p.z);
      if (!girl.airborne && wasGrounded) snap = Math.max(snap, now - before);
      before = now;
      wasGrounded = !girl.airborne;
      if (girl.airborne) continue;
      const onIt = girl.on().collider === wall;
      if (onIt && now >= top - SHELF) return climbed();
      if (up && !onIt) onlyOnIt = false;
      if (onIt && Math.abs(sideOf(p.x, p.z)) <= line.halfWidth) middleOver = true;
      if (onIt && !up) {
        up = true;
        if (PROVE === 'pushed-round') {
          const end = Math.sign((p.x - line.cx) * line.ux + (p.z - line.cz) * line.uz) * (line.half + PLAYER_RADIUS + 0.2);
          const beside = sideOf(p.x, p.z);
          const round = standsHere(line.cx + line.ux * end + nx * beside, line.cz + line.uz * end + nz * beside);
          if (round) girl.place(round);
          comeOn = girl.real.position.x * dx + girl.real.position.z * dz;
        }
      }
      if (sideOf(p.x, p.z) * startSide < 0 && Math.abs(sideOf(p.x, p.z)) > line.halfWidth + 0.05) {
        // **Past its end she went round it, not over it**: held at the face, she slid along it and off its end. A
        // face asked near an end has her body overlapping the end (the asks run to 0.8 of the half-length, nearer the
        // end than her radius), and pressed into it there she drifts along it — a corner's normal turns her, and on
        // the park's rim, where the planet's up leans 25° from the world's, so does the face's. At one frame clock in
        // six she reached the end and came round: the shop counter in the castle's mall (606.4, 594.2) and a garden
        // wall's coping on park 5 (85.7, 31.1), each 'up' at a 120 fps sprint and 'stopped' at the other eleven
        // (13 Dec 2026). The face never put her up; it held her.
        //
        // **Unless she crossed the wall on top of it.** Up on it near its end she hangs half over that end, and her round
        // body rests lower on the edge than its top (0.15 m, a picnic table's end), so she never reads as at its top; at
        // 30 fps at a sprint she ran up onto the table, across its end and off the far side and was called stopped (30 Dec
        // 2026, seed 5). It is over it only if she stood on this wall with her middle over it, stood on nothing else from
        // getting up to its far side, and came on at half her walk or better in every frame of that. Held on top
        // (`SOLIDS_PROVE=held-on-top`) or put round its end (`pushed-round`), she is still 'stopped'.
        if (Math.abs((p.x - line.cx) * line.ux + (p.z - line.cz) * line.uz) > line.half) {
          if (!(up && middleOver && onlyOnIt && keptOn)) return 'stopped';
          overAnEnd = true;
          return climbed();
        }
        return climbed();
      }
    }
    const p = girl.real.position;
    // On a lower shelf of it, held at the rest: stopped at the face, not up it.
    const held = (!girl.airborne && girl.on().collider === wall) || Math.abs(sideOf(p.x, p.z)) < line.halfWidth + PLAYER_RADIUS + 0.15;
    if (!held) return 'other';
    // **Held at a step, and the step there not the wall's to give**: another solid stands where her step would put
    // her body — the post a wooden wall's end butts into, 5 cm proud of its face; the finial on a coping's end. A
    // face crowded by something else, not a step she was refused (11 Dec 2026: two of clause 9's six 'stopped her
    // dead').
    //
    // **Where her step would put her body**: lifted where she stands to the level she steps onto and carried on the
    // way she walks out to her radius — her step goes up, on by her walk, then on at the edge until it is under her
    // (`CharacterBody.stepUp`). Asked only 5 cm on, the stone finial on the end of the coping at (52.4, 52.8) on seed
    // 5 — clear of her body 5 cm on, 0.1 m into it 0.2 m on — read as the step refusing her: 'stopped her dead'.
    //
    // **And it is crowded only if it is what stops her**: those solids taken out, the same walk in steps her up. A
    // body lifted to a coping's top and carried 0.6 m on also grazes the wall it sits on and the coping beside it,
    // so a sweep alone called eleven faces crowded that her step, made too short (`SOLIDS_PROVE=low-step`), was
    // refused at with nothing in its way. Taken out, a real refusal still refuses: it stays 'stopped'.
    if (step && askCrowd) {
      const feet = girl.feet;
      const lift = top - altitudeAt(feet.x, feet.y, feet.z) + 0.02;
      const inTheWay = new Set<Collider>();
      if (lift > 0) {
        const up = upFor(feet.x, feet.y, feet.z, _liftUp);
        const samples = Math.ceil(HER.radius / CROWD_SAMPLE);
        for (let k = 1; k <= samples; k += 1) {
          const on = Math.min(k * CROWD_SAMPLE, HER.radius);
          const raised = { x: feet.x + up.x * lift + dx * on, y: feet.y + up.y * lift, z: feet.z + up.z * lift + dz * on };
          for (const w of insideOf(physics, raised, 0.01, girl.collider)) if (w.collider && w.collider !== wall) inTheWay.add(w.collider);
        }
      }
      if (inTheWay.size) {
        for (const c of inTheWay) c.setEnabled(false);
        physics.stepWorld();
        const without = walkIn(wall, line, from, dx, dz, clock, sprint, nx, nz, top, step, false);
        for (const c of inTheWay) c.setEnabled(true);
        physics.stepWorld();
        if (without === 'up' || without === 'steps') return 'crowded';
      }
    }
    return 'stopped';
  };
  const _liftUp = new Vector3();
  /**
   * **How high a face she is held at stands over the floor she is held on** — the measure her step takes
   * (`CharacterBody.stepUp`: what she lands on against the floor she stood on, along one up), taken by the
   * check, not by her: a ray straight down her up onto `wall`, just inside its face from where her walk in left
   * her (her radius and a hand on, along her walk). `null` if that ray does not meet `wall`.
   *
   * **Why the face is asked again where she stands, not only where the contact was stood**: the contact is a
   * body dropped beside the face in plan, and there it can be wrong in two ways she is not (13 Dec 2026, park 5,
   * five 'stopped her dead' that were not steps):
   * - **held up by the face itself**: dropped a few centimetres off a coping, her body came to rest on its edge
   *   0.09-0.50 m over the ground, and her middle was over the ground, so `standsOn` (a slimmer body) said
   *   'ground' and the rise was measured from up there — 0.54-0.56 m where she, on the ground, meets 0.65-1.03 m;
   * - **under a leaning up**: on the park's rim the planet's up leans 25° from the world's, and `onTopAt`'s drop
   *   from over the wall came down the far side, its body resting on the coping's far edge — a 'top' 0.44-0.55 m
   *   up where the face she meets is 0.69 m.
   * Everywhere else the two agree, and a step she is refused reads under her step here too, so it still fails.
   */
  const heldRise = (wall: Collider, dx: number, dz: number): number | null => {
    const feet = girl.feet;
    const up = upFor(feet.x, feet.y, feet.z, new Vector3());
    const on = HER.radius + 0.1;
    const rise = JUMP_APEX_HEIGHT + 0.5;
    const hit = physics.groundBelow(feet.x + dx * on + up.x * rise, feet.y + up.y * rise, feet.z + dz * on + up.z * rise, rise + 0.5, { people: false });
    if (!hit || hit.collider !== wall) return null;
    return altitudeAt(hit.x, hit.y, hit.z) - altitudeAt(feet.x, feet.y, feet.z);
  };
  /** Faces held at as steps that, from where she was held, stand no lower than her step's band: each with its reading. */
  const tallerHeld = new Map<string, string>();
  /** Every face she went over across the wall's end, never at its full height: once 'stopped', now 'up'. */
  const crossedEnds = new Map<string, string>();
  /** How far apart, along her walk, her lifted body is asked whether another solid crowds her step. */
  const CROWD_SAMPLE = 0.05;
  /** A point's worth of body, for the floor straight under her middle. */
  const POINT = { radius: 0.02, height: 0.05 } as const;
  let faces = 0;
  let stepFaces = 0;
  let wallFaces = 0;
  let edgeFaces = 0;
  let onAGuard = 0;
  let onItsEdge = 0;
  let crowdedFaces = 0;
  const crowded: string[] = [];
  const edgeStood: string[] = [];
  let noRoom = 0;
  let blocked = 0;
  let runUpSteps = 0;
  let walkedSteps = 0;
  let stairs = 0;
  let runClimbs = 0;
  const stoppedAt: string[] = [];
  /** Every face that stopped her dead; `stoppedAt` keeps the first six to show. */
  let stoppedFaces = 0;
  const walkedUp: string[] = [];
  const unsteady: string[] = [];
  for (const { wall, line } of low) {
    const nx = -line.uz;
    const nz = line.ux;
    const n = Math.min(4, Math.max(1, Math.round(line.half * 2)));
    for (let k = 0; k <= n; k += 1) {
      const t = -line.half * 0.8 + (line.half * 1.6 * k) / n;
      for (const side of [1, -1]) {
        const ex = line.cx + line.ux * t;
        const ez = line.cz + line.uz * t;
        // Where her body meets the face, and a run-up behind it.
        const contact = standsHere(ex + nx * side * (line.halfWidth + PLAYER_RADIUS + 0.03), ez + nz * side * (line.halfWidth + PLAYER_RADIUS + 0.03));
        const from = standsHere(ex + nx * side * (line.halfWidth + PLAYER_RADIUS + 1.2), ez + nz * side * (line.halfWidth + PLAYER_RADIUS + 1.2));
        if (!contact || !from) {
          blocked += 1;
          continue;
        }
        // **The face is met from the ground, not from the guard's own top.** The highest floor in the contact's column is sometimes a neighbouring
        // piece of the same fence (a rail, a post), and walking from the top of one into the next is walking along a guard's top (the walks above),
        // not stepping up its face: 87 of the 170 railway-fence faces clause 9 once called 'stopped dead' began on the fence itself (10 Dec 2026, seed 5).
        if (standsOn(physics, contact).what in PERCH_KINDS) {
          onAGuard += 1;
          continue;
        }
        const top = onTopAt(wall, ex, ez);
        if (!top) {
          noRoom += 1;
          continue;
        }
        // **The face is the first level she meets**, not the highest top over it: a sofa's front is its seat (0.5 m) and then
        // its back (0.92), two steps; its arms' ends 0.64 m. A plain wall's first level is its top.
        const level = firstLevel(wall, ex + nx * side * line.halfWidth, ez + nz * side * line.halfWidth, -nx * side, -nz * side);
        // **Where her body there rests on the wall itself, over the floor under her middle.** On ground falling away
        // from a wall, under an up that leans with the planet, her body a hand's breadth off the face in plan rests on
        // the wall's own edge: copings 0.85 m over the ground read 0.38-0.45 m 'over where she meets it', measured
        // from halfway up them, and were asked as steps (11 Dec 2026: three of clause 9's six 'stopped her dead').
        // Anywhere else her resting height stays the measure: on a slope it is where she touches the ground, as it
        // is for her step (`CharacterBody.stepUp`'s floor).
        const restsOnIt = standsOn(physics, contact).collider === wall;
        const under = restsOnIt ? (physics.floorBelow(POINT, contact.x, contact.y + 0.05, contact.z, 3, { people: false }) ?? contact) : contact;
        if (restsOnIt) onItsEdge += 1;
        const contactAlt = altitudeAt(under.x, under.y, under.z);
        const topAlt = altitudeAt(top.x, top.y, top.z);
        const firstAlt = Number.isFinite(level.y) && level.y < topAlt - SHELF ? level.y : topAlt;
        const rise = firstAlt - contactAlt;
        // **A top narrower than a foot is an edge, not a ledge** (`measuredTop.ts`, `FOOT_HALF_WIDTH`: *"a fence's rail, a post's cap, a panel's edge: she can
        // jump over them, not stand on them"*, 17 Oct 2026). The railway fence's rail is 9 cm of box 0.57-0.67 m up, and the ground she meets it from rises and
        // falls under it, so by height alone its faces read 0.06-0.56 m: 'a step'. It is not one — it is a fence, hopped, not stepped on (Jim, 19 Oct) — so a
        // face of such a wall is asked the other way round: she is held at it at every height and clock, and never put up on it.
        const edge = line.halfWidth < FOOT_HALF_WIDTH;
        const want: 'step' | 'wall' | 'edge' | null = edge
          ? rise > 0.05 && Math.abs(rise - BUILDING_STEP_UP) >= 0.05 ? 'edge' : null
          : rise <= BUILDING_STEP_UP - 0.05 && rise > 0.05 ? 'step' : rise >= BUILDING_STEP_UP + 0.05 ? 'wall' : null;
        if (!want) continue;
        faces += 1;
        if (want === 'step') stepFaces += 1;
        else if (want === 'edge') edgeFaces += 1;
        else wallFaces += 1;
        // **A face whose first level, within a step of her feet, holds her middle for under {@link KNIFE} is a knife-edge**: a
        // sofa's seat (her body 1.24 m round, the strip in front of the back 0.68 m: she rests on its front edge, and then
        // the ridge of the back is a ramp). Whether she gets on at a walk or a sprint is a coin-flip of the frame clock; she
        // may climb it or be held at it, and never be thrown or skip a step (the faces taller than her step below).
        const knife = PROVE === 'knife-everywhere' || (firstAlt < topAlt && level.width < KNIFE && firstAlt - contactAlt <= BUILDING_STEP_UP);
        if (knife) runUpSteps += 1;
        else if (want === 'step') walkedSteps += 1;
        const where = `${physics.infoOf(wall)?.what} at (${ex.toFixed(1)}, ${ez.toFixed(1)}), ${rise.toFixed(2)} m over where she meets it, from /spawn?pos=${from.x.toFixed(1)},${from.z.toFixed(1)}&seed=${seed}`;
        // One answer per speed: a run at a face may climb it and a walk be held, on every frame clock alike.
        const classes: Record<'walk' | 'sprint', Set<string>> = { walk: new Set(), sprint: new Set() };
        let crowdedBy = '';
        const stoppedHere: string[] = [];
        for (const { name, clock, phase } of CLOCKS) {
          for (const sprint of [false, true]) {
            const start = { x: from.x + nx * side * phase, y: from.y, z: from.z + nz * side * phase };
            const outcome = walkIn(wall, line, start, -nx * side, -nz * side, clock, sprint, nx, nz, want === 'step' ? firstAlt : topAlt, want === 'step' && !knife);
            if (overAnEnd && !crossedEnds.has(`${where}, ${sprint ? 'a sprint' : 'a walk'}`)) crossedEnds.set(`${where}, ${sprint ? 'a sprint' : 'a walk'}`, name);
            if (outcome === 'crowded' && !crowdedBy) crowdedBy = `${where} (${name}${sprint ? ', a sprint' : ''})`;
            const stoodOn = outcome === 'up' || outcome === 'steps';
            classes[sprint ? 'sprint' : 'walk'].add(want === 'edge' ? (stoodOn ? 'up' : 'held') : outcome === 'steps' ? 'up' : outcome);
            if (want === 'edge' && stoodOn && edgeStood.length < 6 && !edgeStood.some((w) => w.startsWith(where))) edgeStood.push(`${where} (${name}${sprint ? ', a sprint' : ''})`);
            if (want === 'step' && outcome === 'stopped' && !knife && !stoppedHere.length) {
              const heldUnder = heldRise(wall, -nx * side, -nz * side);
              // Turned aside along the wall, the ray down onto it can miss it on one clock (the dodgems' round barrier, a
              // sprint, 26 Dec 2026): no reading at all. Another clock's, of the same face, answers for it; with none, it fails.
              if (heldUnder === null && tallerHeld.has(where)) continue;
              if (heldUnder !== null && heldUnder >= BUILDING_STEP_UP - 0.05) {
                // Held at a face that, from where she stands at it, is no step: misjudged from the contact, not refused.
                if (!tallerHeld.has(where)) tallerHeld.set(where, `${where}: ${heldUnder.toFixed(2)} m over the floor she is held on (${name}${sprint ? ', a sprint' : ''})`);
              } else stoppedHere.push(`${where} (${name}${sprint ? ', a sprint' : ''})${heldUnder === null ? '' : `, ${heldUnder.toFixed(2)} m over the floor she is held on`}`);
            }
            if (want === 'wall' && outcome === 'up' && walkedUp.length < 6 && !walkedUp.some((w) => w.startsWith(where))) walkedUp.push(`${where} (${name}${sprint ? ', a sprint' : ''})`);
            if (want === 'wall' && outcome === 'steps') stairs += 1;
          }
        }
        const answers = (speed: 'walk' | 'sprint'): string => [...classes[speed]].join(' / ');
        // A step crowded by another solid on any clock is not this wall's to answer for: counted and printed, not asked.
        if (crowdedBy) {
          crowdedFaces += 1;
          if (crowded.length < 6) crowded.push(crowdedBy);
          continue;
        }
        if (stoppedHere.length) stoppedFaces += 1;
        if (stoppedHere.length && stoppedAt.length < 6) stoppedAt.push(stoppedHere[0]!);
        if (knife) { /* a coin-flip foothold: climbed or held, counted above */ } else if (classes.walk.size > 1 || classes.sprint.size > 1) unsteady.push(`${where}: at a walk ${answers('walk')}, at a sprint ${answers('sprint')}`);
        else if (classes.walk.size === 1 && classes.sprint.size === 1 && answers('walk') !== answers('sprint')) runClimbs += 1;
      }
    }
  }
  owlBody.setEnabled(owlWas);
  physics.stepWorld();
  if (low.length === 0) note(`clause 9: no low wall in ${spacesInPart.map((run) => run.name).join(', ')}, so its faces half asserts nothing in this part`);
  else {
    say(stepFaces > 0 && walkedSteps > 0 && stoppedFaces === 0, `${stepFaces} faces of ${low.length} low walls no taller than her step (${BUILDING_STEP_UP} m), both sides, walked into at a walk and a sprint on ${CLOCKS.length} frame clocks (${walkedSteps} asked at a walk and a sprint, ${runUpSteps} faces whose first step-high level holds her middle for under ${KNIFE * 100} cm — a sofa's seat — are climbed or held, either, and never thrown): ${stoppedFaces} stopped her dead${stoppedAt.length ? ` — ${stoppedFaces > stoppedAt.length ? `the first ${stoppedAt.length}: ` : ''}${stoppedAt.join('; ')}` : ''}`);
    say(wallFaces > 0 && walkedUp.length === 0, `${wallFaces} faces taller than her step and within her jump, walked into the same way: ${walkedUp.length} walked her up or over in one step (${stairs} climbed by steps, none more than her step: a staircase, a sofa's seat then its back)${walkedUp.length ? ` — ${walkedUp.join('; ')}` : ''}`);
    say(edgeStood.length === 0, `${edgeFaces} faces of walls whose top is narrower than a foot (${FOOT_HALF_WIDTH * 2} m: a fence's rail, an edge and not a ledge), walked into at a walk and a sprint on ${CLOCKS.length} frame clocks: ${edgeStood.length} put her up on one${edgeStood.length ? ` — ${edgeStood.join('; ')}` : ''}${edgeFaces === 0 ? ' (none in this part: this asserts nothing here)' : ''}`);
    say(unsteady.length === 0, `every one of ${faces} faces got one answer on every frame clock at each speed (${runClimbs} where a run climbs and a walk is held): ${unsteady.length} did not${unsteady.length ? ` — ${unsteady.slice(0, 6).join('; ')}` : ''}`);
    note(`clause 9: ${tallerHeld.size} face(s) asked as steps, where she was held, stand no lower than her step's band over the floor she is held on (${BUILDING_STEP_UP - 0.05} m), so were not refused steps${tallerHeld.size ? ` — ${[...tallerHeld.values()].slice(0, 6).join('; ')}` : ''}`);
    note(`clause 9: ${crossedEnds.size} face(s) at a speed were walked over across the wall's end, standing on it and never held${crossedEnds.size ? ` — ${[...crossedEnds].map(([face, clock]) => `${face} (${clock})`).join('; ')}` : ''}`);
    note(`clause 9: ${crowdedFaces} step-high face(s) where she was held and her step there was blocked by another solid were not asked${crowded.length ? ` (e.g. ${crowded.join('; ')})` : ''}; ${onItsEdge} face point(s) met with her body resting on the wall's own edge were measured from the floor under her middle`);
    note(`clause 9: ${onAGuard} face point(s) met from the top of a guard (${Object.keys(PERCH_KINDS).join(', ')}) were not asked: that is walking along a guard, not up a face; ${noRoom} face point(s) with no room for her body on the wall's top there (a wall to her, not a step) and ${blocked} where she cannot stand at the face or behind it were not walked into; faces within 5 cm of her step either way are not asked which they are`);
  }
}

// ---------------------------------------------------------------------------
// 10. Spawned with no height
// ---------------------------------------------------------------------------
/**
 * **`/spawn?pos=x,z` stands her on the floor or a step's top, never a roof**
 * (QA on PR #722: the station-bench link stood her on the station's awning).
 * Every roof and canopy of the park, all over its top, through
 * `Player.teleport`'s own rule.
 */
if (inPart('park')) {
  console.log('\n10. SPAWNS — a teleport with no height never stands her on a roof:');
  if (PROVE === 'spawn-highest') {
    (Player.prototype as unknown as { teleport(x: number, z: number, facing?: number): void }).teleport = function (this: Player, x: number, z: number, facing?: number) {
      const highest = physics.floorBelow(HER, x, terrainHeight(x, z) + 200, z, 400, { people: false });
      this.teleportTo(x, highest?.y ?? terrainHeight(x, z), z, facing);
    };
  }
  let asked = 0;
  let onRoof = 0;
  const firstOn: string[] = [];
  const roofsAsked = new Set<string>();
  for (const roof of everyCollider(physics)) {
    const kind = roof.what;
    if (!(kind in ROOF_KINDS || kind in CANOPY_KINDS || kind in SHELL_KINDS) || !roof.collider) continue;
    const e = extentOf(roof.collider);
    if (spaceAt(e.x, e.z) !== SPACE_GARDEN) continue;
    for (let x = e.minX; x <= e.maxX; x += 0.5) {
      for (let z = e.minZ; z <= e.maxZ; z += 0.5) {
        // Where it is the top thing there, and — a building's shell — its roof.
        const hit = physics.groundBelow(x, e.maxY + 5, z, e.maxY - e.minY + 10);
        if (!hit || hit.collider !== roof.collider) continue;
        if (kind in SHELL_KINDS && roofAt(roof, hit) === null) continue;
        asked += 1;
        roofsAsked.add(kind);
        girl.real.player.teleport(x, z);
        physics.step(0);
        if (girl.on().collider === roof.collider) {
          onRoof += 1;
          if (firstOn.length < 3) firstOn.push(`${kind} at /spawn?pos=${x.toFixed(1)},${z.toFixed(1)}&seed=${seed}`);
        }
      }
    }
  }
  say(asked > 0 && onRoof === 0, `${asked} spawn points over ${roofsAsked.size} kinds of roof (${[...roofsAsked].join(', ')}): ${onRoof} stood her on one${firstOn.length ? ` — ${firstOn.join('; ')}` : ''}`);
}

// ---------------------------------------------------------------------------
// 11. Steps
// ---------------------------------------------------------------------------
/**
 * **Pushing into a step-high top steps her up it, or holds her still at its
 * face — never shuttles her** (QA on PR #722: the reptile house's foyer log
 * threw her 0.6 m in and out eight times a second). Every top she walked up
 * onto, from eight bearings.
 */
if (spacesInPart.length && !SKIP_CENSUS) {
  console.log('\n11. STEPS — walking into a step-high top steps her up or holds her, never shuttles her:');
  const dt = 1 / CENSUS_FPS;
  let pushes = 0;
  let shuttled = 0;
  let steppedUp = 0;
  const firstShuttle: string[] = [];
  const asked = new Set<Collider>();
  for (const { space, on, how } of allTops) {
    const solid = on.collider!;
    if (how !== 'walk' || asked.has(solid)) continue;
    asked.add(solid);
    const e = extentOf(solid);
    const top = heightOf(solid);
    if (top < 0.05 || top > BUILDING_STEP_UP + 0.05) continue; // flat-ok: `top` is `heightOf` — already an altitude over the solid's own floor
    for (let k = 0; k < 8; k += 1) {
      const a = (k / 8) * Math.PI * 2;
      const ux = Math.cos(a);
      const uz = Math.sin(a);
      // From a body's width outside its edge on this bearing, walking in.
      let edge = 0;
      while (edge < e.reach + 0.1 && topIs(physics, solid, e.x + ux * edge, e.z + uz * edge, e.maxY + 2)) edge += 0.05;
      const from = standsHere(e.x + ux * (edge + PLAYER_RADIUS + 0.4), e.z + uz * (edge + PLAYER_RADIUS + 0.4));
      if (!from) continue;
      pushes += 1;
      girl.place(from);
      const inward: number[] = [];
      let onTop = 0;
      for (let f = 0; f < Math.ceil(2 / dt); f += 1) {
        const before = girl.feet;
        stepHer(girl, dt, -ux, -uz);
        // `bounce-back`: thrown back 0.3 m every frame she is held at the face.
        if (PROVE === 'bounce-back' && !girl.airborne && Math.hypot(girl.feet.x - before.x, girl.feet.z - before.z) < 0.2 * PLAYER_MAX_SPEED * dt) girl.real.player.nudge(ux * 0.3, uz * 0.3);
        inward.push(-((girl.feet.x - from.x) * ux + (girl.feet.z - from.z) * uz));
        onTop = !girl.airborne && girl.on().collider === solid ? onTop + dt : 0;
        if (onTop >= 0.2) break;
      }
      if (onTop >= 0.2) {
        steppedUp += 1;
        continue;
      }
      const tail = inward.slice(-Math.ceil(0.75 / dt));
      let swings = 0;
      let extreme = tail[0] ?? 0;
      let rising: boolean | null = null;
      for (const at of tail) {
        if (rising !== false && at < extreme - 0.05) {
          if (rising === true) swings += 1;
          rising = false;
          extreme = at;
        } else if (rising !== true && at > extreme + 0.05) {
          if (rising === false) swings += 1;
          rising = true;
          extreme = at;
        } else if ((rising === true && at > extreme) || (rising === false && at < extreme)) extreme = at;
      }
      if (swings >= 3) {
        shuttled += 1;
        if (firstShuttle.length < 4) firstShuttle.push(`${on.what} in ${space.name} from ${space.link(from)}: ${swings} swings in her last 0.75 s of pushing`);
      }
    }
  }
  say(pushes > 0 && shuttled === 0, `${pushes} pushes into the tops she steps up onto, 8 bearings each: ${steppedUp} stood her on the top, ${pushes - steppedUp - shuttled} walked her across it or held her at its face, ${shuttled} shuttled her${firstShuttle.length ? ` — ${firstShuttle.join('; ')}` : ''}`);
}

/** The line's tunnels, as stretches of the loop: clause 12's, for clause 8's stop in a tunnel. */
let tunnelsOnLine: readonly { readonly from: number; readonly to: number }[] = [];
// ---------------------------------------------------------------------------
// 12. The line under every bridge
// ---------------------------------------------------------------------------
/**
 * **She walks the line under every bridge, both ways** (Jim, 19 Oct 2026:
 * *"they should have a modelled tunnel"*): through, never inside anything,
 * her head never through the soffit (`Bridge.soffitYAt`, the drawn arch's one
 * owner); and a standing jump under the arch is capped by the drawn arch,
 * never by something under it.
 */
if (inPart('line')) {
  console.log('\n12. TUNNELS — the line under every bridge, both ways:');
  const route = world.train.route;
  const bridges = world.train.bridges;
  const at = new Vector3();
  const along = new Vector3();
  const TUNNEL_STEP = 0.25;
  const inTunnel = (d: number): boolean => {
    route.pointAt(d, at);
    return bridges.some((bridge) => bridge.soffitYAt(at.x, at.z) !== null);
  };
  const n = Math.ceil(route.length / TUNNEL_STEP);
  let start = 0;
  while (start < n && inTunnel(start * TUNNEL_STEP)) start += 1;
  const tunnels: { from: number; to: number }[] = [];
  let open: number | null = null;
  for (let k = 0; k <= n; k += 1) {
    const d = (start + k) * TUNNEL_STEP;
    const inside = inTunnel(route.wrap(d));
    if (inside && open === null) open = d;
    if (!inside && open !== null) {
      tunnels.push({ from: open, to: d });
      open = null;
    }
  }
  tunnelsOnLine = tunnels;
  // Her jump on open ground, as the instrument for the jumps under the arch: how high her feet rise, at 60 fps.
  const jumpRise = (from: Stand): { rose: number; headOver: number; top: number } => {
    girl.place(from);
    const takeOff = planetRadiusAt(from.x, from.y, from.z);
    let rose = 0;
    let top = from.y;
    let headOver = -Infinity;
    for (let f = 0; f < 120 && (f < 2 || girl.airborne); f += 1) {
      girl.step(1 / 60, { dx: 0, dz: 0, jump: f === 0 });
      const p = girl.feet;
      top = Math.max(top, p.y);
      rose = Math.max(rose, planetRadiusAt(p.x, p.y, p.z) - takeOff);
      const soffit = bridges.map((bridge) => bridge.soffitYAt(p.x, p.z)).find((y) => y !== null) ?? null;
      if (soffit !== null) headOver = Math.max(headOver, p.y + KID_HEIGHT - soffit); // flat-ok: her head and the drawn soffit in one column
    }
    return { rose, headOver, top };
  };
  const openGround = standsHere(ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z) ?? theParkRun.start;
  const apex = jumpRise(openGround).rose;
  if (PROVE === 'walled-tunnels') {
    for (const tunnel of tunnels) {
      for (const d of [tunnel.from - 0.5, tunnel.to + 0.5]) {
        route.pointAt(route.wrap(d), at);
        route.tangentAt(route.wrap(d), along);
        addBlock('proof: a wall across the tunnel', at.x, at.z, 0.2, 4, -0.5, 6, Math.atan2(-along.z, along.x));
      }
    }
  }
  if (PROVE === 'low-vault') {
    for (const tunnel of tunnels) {
      for (let d = tunnel.from; d <= tunnel.to; d += 0.5) {
        route.pointAt(route.wrap(d), at);
        route.tangentAt(route.wrap(d), along);
        const ground = physics.standingSpot(HER, at.x, at.y, at.z, 1, { people: false });
        if (!ground) continue;
        const lift = altitudeAt(at.x, ground.y, at.z) - altitudeAt(at.x, floorOfSpace(at.x, at.z), at.z) + KID_HEIGHT + apex - 0.35;
        addBlock('proof: a low vault', at.x, at.z, 0.3, 1.6, lift, lift + 0.3, Math.atan2(-along.z, along.x));
      }
    }
  }
  const failed: string[] = [];
  let walks = 0;
  for (const tunnel of tunnels) {
    for (const dir of [1, -1]) {
      walks += 1;
      const from = dir > 0 ? tunnel.from - 6 : tunnel.to + 6;
      const goal = tunnel.to - tunnel.from + 12;
      route.pointAt(route.wrap(from), at);
      const stand = physics.standingSpot(HER, at.x, at.y, at.z, 1.5, { people: false });
      const link = `/spawn?pos=${at.x.toFixed(1)},${at.z.toFixed(1)}&seed=${seed}`;
      const where = `the tunnel at ${route.wrap(tunnel.from).toFixed(1)}–${route.wrap(tunnel.to).toFixed(1)} m round the loop, walked ${dir > 0 ? 'with' : 'against'} the train from ${link}`;
      if (!stand) {
        failed.push(`${where}: nowhere her body stands on the line there`);
        continue;
      }
      girl.place(stand);
      let last = route.distanceNear(stand.x, stand.z);
      let travelled = 0;
      let worstInside = 0;
      let worstHead = -Infinity;
      for (let f = 0; f < 60 * 15 && travelled < goal; f += 1) {
        route.tangentAt(last, along);
        girl.step(1 / 60, { dx: along.x * dir, dz: along.z * dir });
        const p = girl.feet;
        const now = route.distanceNear(p.x, p.z);
        let moved = route.forwardGap(last, now);
        if (moved > route.length / 2) moved -= route.length;
        travelled += moved * dir;
        last = now;
        worstInside = Math.max(worstInside, girl.inside(0)[0]?.depth ?? 0);
        for (const bridge of bridges) {
          const soffit = bridge.soffitYAt(p.x, p.z);
          if (soffit !== null) worstHead = Math.max(worstHead, p.y + KID_HEIGHT - soffit); // flat-ok: her head and the drawn soffit in one column
        }
      }
      if (travelled < goal - 0.5) failed.push(`${where}: stopped after ${travelled.toFixed(1)} of ${goal.toFixed(1)} m, at ${at3(girl.feet)}`);
      else if (worstInside > 0.03) failed.push(`${where}: ${worstInside.toFixed(2)} m inside something on the way`);
      else if (worstHead > 0.02) failed.push(`${where}: her head ${worstHead.toFixed(2)} m through the soffit`);
    }
  }
  say(tunnels.length > 0 && failed.length === 0, `${tunnels.length} tunnel(s) under ${bridges.length} bridge(s), walked both ways along the line's middle: ${failed.length} stopped, inside something or through the soffit${failed.length ? ` — ${failed.slice(0, 6).join('; ')}` : ''}`);
  {
    const bad: string[] = [];
    let jumps = 0;
    let capped = 0;
    let nearest = Infinity;
    const side = new Vector3();
    for (const tunnel of tunnels) {
      for (let d = tunnel.from; d <= tunnel.to + 1e-9; d += 0.5) {
        route.pointAt(route.wrap(d), at);
        route.tangentAt(route.wrap(d), along);
        side.set(along.z, 0, -along.x).normalize();
        for (const offset of [-1, 0, 1]) {
          const x = at.x + side.x * offset;
          const z = at.z + side.z * offset;
          const soffitHere = bridges.map((bridge) => bridge.soffitYAt(x, z)).find((y) => y !== null) ?? null;
          if (soffitHere === null) continue;
          // On the track bed under the arch, exactly here — not the bridge's deck over it.
          const stand = physics.standingSpot(HER, x, at.y, z, 0, { people: false });
          if (!stand) continue;
          jumps += 1;
          const { rose, headOver, top } = jumpRise(stand);
          const link = `/spawn?pos=${x.toFixed(1)},${z.toFixed(1)}&seed=${seed}`;
          nearest = Math.min(nearest, soffitHere - (stand.y + apex + KID_HEIGHT)); // flat-ok: her head and the drawn soffit in one column
          if (headOver > 0.02) bad.push(`at ${link}: her head ${headOver.toFixed(2)} m through the soffit`);
          else if (rose < apex - 0.02) {
            capped += 1;
            const under = soffitHere - (top + KID_HEIGHT); // flat-ok: her head and the drawn soffit in one column
            if (under > 0.05) bad.push(`at ${link}: something ${under.toFixed(2)} m under the drawn soffit capped her jump at ${rose.toFixed(2)} m`);
          }
        }
      }
    }
    say(
      tunnels.length > 0 && jumps > 0 && bad.length === 0,
      `standing jumps under every bridge (${jumps}, every 0.5 m along each tunnel, on the line's middle and a metre either side; her jump rises ${apex.toFixed(3)} m on open ground): her head never through the drawn soffit, and ${capped} capped — each by the drawn arch, never a solid under it${bad.length ? ` — ${bad.slice(0, 6).join('; ')}` : ''}`,
    );
    if (capped === 0 && jumps > 0) note(`clause 12: no standing jump under a bridge reached the drawn soffit here (her head at the top of a jump came no nearer than ${nearest.toFixed(2)} m under it), so the jumps assert only that nothing solid caps her under it`);
  }
  if (tunnels.length === 0) note("clause 12: this park's line runs under no bridge, so the clause asserts nothing here");
}

// ---------------------------------------------------------------------------
// 8. The train stops for anyone on the line — and never keeps her aboard
// ---------------------------------------------------------------------------
/**
 * **On the line ahead of the train, it stops short of anyone, waits, and goes
 * on once they have gone** (Jim, 19 Oct 2026: *"make the fence around the
 * track back to its old height, and make the train stop if anyone is in front
 * of it"*) — **and with her pets out she can ride it all the way round and get
 * off** (Jim, 19 Oct 2026: *"all the pets except one jump into her backpack on
 * getting on any ride, then one rides on the seat alongside the player"*).
 *
 * Driven through `Game`'s own wiring and nothing else: a real `Player` with
 * three pets out in a real `Parade`, introduced to the park by the two calls
 * `Game` makes (`World.attachPlayer`, `World.attachParade`), ticked in
 * `Game`'s order (her, the world, her line). The train is told of nobody here:
 * it looks out for her and her line itself, and for the crowd through
 * `World`'s own wiring.
 *
 * Her, standing just past its nose while it waits at a station, then on the
 * loop well ahead of it, then gone; her line, left on the line behind her as
 * she steps up onto a platform; her, in a tunnel; a child of the crowd; and
 * the ride: she boards with her line out, it leaves, goes all the way round,
 * stands at a stop and offers "Get off", she takes it, and it goes on. Its
 * nose must stand at least **her own width** (`2 × PLAYER_RADIUS`, the game's
 * measure of her, not the train's own `TRAIN_STOPS_SHORT`) short of anybody's
 * body, stand still while they are there, and pass the spot once they have
 * left.
 *
 * Every frame is `Game`'s, the physics world's step included: the train's
 * engine and carriages are moving solids posed from its drawn cars, and her
 * body is moved by her own character controller.
 */
/** Nobody touching anything — the real `Player`'s input, still. */
const STILL_INPUT = {
  moveX: 0,
  moveY: 0,
  moveAmount: 0,
  manualMoveActive: false,
  isDown: (_key: string): boolean => false,
  justPressed: (_key: string): boolean => false,
  setMouseCaptureActive: (): void => {},
  setNavigationMove: (): void => {},
  setNavigationSprint: (): void => {},
};
/** The stick held along world `(dx, dz)`, through the camera's ground basis, as a thumb holds it. */
function walkAlong(camera: IsoCamera, dx: number, dz: number): typeof STILL_INPUT {
  const length = Math.hypot(dx, dz) || 1;
  const r = camera.right;
  const f = camera.forward;
  const ux = dx / length;
  const uz = dz / length;
  const det = r.x * f.z - f.x * r.z;
  return { ...STILL_INPUT, moveX: (ux * f.z - f.x * uz) / det, moveY: (r.x * uz - ux * r.z) / det, moveAmount: 1, manualMoveActive: true };
}
/** The first solid straight down at `(x, z)` from `from`: the floor a hand puts somebody on. */
const floorAt = (x: number, z: number, from: number): number => physics.groundBelow(x, from, z, Math.max(4, from - terrainHeight(x, z) + 4))?.y ?? terrainHeight(x, z);
if (inPart('line')) {
  // The census's girl out of the world, and the crowd and the train back in it.
  girl.body.setEnabled(false);
  crowdAndTrain(true);
  console.log('\n8. THE TRAIN — it stops short of anyone on the line, waits, goes on once they have gone, and with her pets out takes her all the way round and lets her off:');
  const train = world.train;
  // The red train, the one this clause follows; the blue-and-yellow one runs
  // the same loop half a lap away, stopping for her the same way (Jim, 19 Dec 2026).
  const red = train.trains[0]!;
  const route = train.route;
  // Her line, three of them, out — the hotel is built already, so they have no
  // beds here; nothing below sleeps.
  gameStore.earn(1000);
  for (const id of ['pet.bunny', 'pet.kitten', 'pet.mouse']) {
    const spec = shopItem(id);
    if (spec) gameStore.buy(spec);
  }
  gameStore.setCarried(null);
  const camera = new IsoCamera();
  const player = new Player(physics, camera, new Vector3(ENTRANCE_PLAYER_X, 0, ENTRANCE_PLAYER_Z));
  park.scene.add(player.group);
  world.attachPlayer(player);
  const parade = new Parade(player, world, camera);
  park.scene.add(parade.group);
  world.attachParade(parade);
  // **Her waiting on a platform is off until the ride case**, which asks it
  // (as clause 13 has it off, and why). Stood on Sunny Side's platform to see
  // the red train leave, she was still there when the blue-and-yellow one came
  // in and took her, and every case after was asked of a child in her seat: the
  // red train "-117.95 m short of her", half the 235 m loop (main's CI, 26 Dec 2026).
  const waitsForTheRide = train.platformWait;
  train.platformWait = null;
  /** Her body, as her `Player` moves it. */
  const herBody = (player as unknown as { body: CharacterBody }).body;
  const trainSet = new Set<Collider>(trainColliders);
  const isTrain = (c: Collider): boolean => trainSet.has(c);
  // The proofs' breaks, each of one thing the clause is for.
  if (PROVE === 'train-ignores-her') {
    const lookingOut = train as unknown as { lookout(): Iterable<{ radius: number }> };
    const looked = lookingOut.lookout.bind(train);
    lookingOut.lookout = function* () {
      for (const body of looked()) if (body.radius !== PLAYER_RADIUS) yield body;
    } as never;
  }
  // M5, as the review named it: her line never introduced to the train.
  if (PROVE === 'train-ignores-pets') (train as unknown as { parade: unknown }).parade = null;
  if (PROVE === 'platform-holds-train') {
    // Her platform counted as the line: wherever she stands on one, she reads
    // as standing on the line's middle, and the train waits for her there.
    const looking = train as unknown as { nearLine(x: number, y: number, z: number): { at: number; lateral: number; onPlatform: boolean } | null };
    const nearLine = looking.nearLine.bind(train);
    looking.nearLine = (x, y, z) => {
      const near = nearLine(x, y, z);
      if (near && near.onPlatform && x === player.position.x && z === player.position.z) near.lateral = 0;
      return near;
    };
  }
  if (PROVE === 'train-ignores-npcs') world.npcs.onTheLine = function* () {};
  if (PROVE === 'child-left-on-line') (world.npcs as unknown as { offTheLine: () => void }).offTheLine = () => {};
  if (PROVE === 'pets-count-aboard') {
    // Her companion counted as standing while it rides beside her.
    (Parade.prototype as unknown as { standing: () => Iterable<Readonly<Vector3>> }).standing = function* (this: { members: { root: { visible: boolean; position: Vector3 } }[] }) {
      for (const member of this.members) if (member.root.visible) yield member.root.position;
    };
  }
  if (PROVE === 'pets-stay-out') {
    // No backpack: every ride treated as no ride, so her line walks the track behind the train.
    (Parade.prototype as unknown as { embark: (holder: RideHolder) => void }).embark = function (this: { aboard: unknown }, holder: RideHolder) {
      this.aboard = { holder, ride: 'not a ride', companion: null, stays: true };
    };
  }
  if (player.riding) player.letGo(); // the cat bus she arrives on
  const MARGIN = 2 * PLAYER_RADIUS;
  const at = new Vector3();
  const clock = { dt: 1 / 60, elapsed: 0, frame: 0, input: STILL_INPUT as unknown as FrameContext['input'], playerPosition: player.position, cameraForward: camera.forward };
  /** Hooks a clause hangs on every frame, after the world's update and before the physics step. */
  const everyFrame: (() => void)[] = [];
  /** `Game`'s frame, in `Game`'s order: her, the world (the train among it), her line, and the physics world's step. */
  const play = (seconds: number, input: unknown = STILL_INPUT, dt = 1 / 60, each?: () => boolean | void, before?: () => void): void => {
    for (let t = 0; t < seconds - 1e-9; t += dt) {
      clock.dt = dt;
      clock.elapsed += dt;
      clock.frame += 1;
      clock.input = input as FrameContext['input'];
      before?.();
      player.update(clock as unknown as FrameContext);
      world.update(clock as unknown as FrameContext);
      parade.update(clock as unknown as FrameContext);
      for (const hook of everyFrame) hook();
      physics.step(dt);
      if (each?.() === true) return;
    }
  };
  /** Stood on the track bed `d` round the loop, by a hand (a check's own placement: the put-down rule keeps her off the line). */
  const standOnLine = (d: number): void => {
    route.pointAt(route.wrap(d), at);
    player.position.set(at.x, floorAt(at.x, at.z, at.y + 0.5) + 0.02, at.z);
    player.launch(0);
    play(0.5);
  };
  /** How far a body's edge is in front of the nose, metres: negative once the nose is past it. */
  const edgeAhead = (x: number, z: number, radius: number): number => {
    let ahead = route.forwardGap(red.noseDistance(), route.distanceNear(x, z));
    if (ahead > route.length / 2) ahead -= route.length;
    return ahead - radius;
  };
  /** The train run for `seconds`: the nearest its nose came to her body, how long it stood, how far it went. */
  const drive = (seconds: number, dt = 1 / 60): { nearest: number; stood: number; moved: number } => {
    let nearest = Infinity;
    let stood = 0;
    let moved = 0;
    play(seconds, STILL_INPUT, dt, () => {
      moved += red.runningSpeed * dt;
      if (red.runningSpeed === 0) stood += dt;
      nearest = Math.min(nearest, edgeAhead(player.position.x, player.position.z, PLAYER_RADIUS));
    });
    return { nearest, stood, moved };
  };
  /**
   * Everybody the train would stand for just now — she, her line and the crowd
   * — for a failure message: who, where, how far off the line's middle, how far
   * ahead of the nose (negative: alongside it or behind).
   */
  const onTheLineNow = (): string => {
    const found: string[] = [];
    const scratch = new Vector3();
    const describe = (who: string, x: number, y: number, z: number, radius: number): void => {
      if (!train.onTheLine(x, y, z, radius)) return;
      route.pointAt(route.distanceNear(x, z), scratch);
      found.push(`${who} at (${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}), ${Math.hypot(x - scratch.x, z - scratch.z).toFixed(2)} m off its middle, ${edgeAhead(x, z, radius).toFixed(1)} m ahead of the nose`);
    };
    if (!player.riding) describe('she', player.position.x, player.position.y, player.position.z, PLAYER_RADIUS);
    for (const p of parade.standing()) describe('a companion', p.x, p.y, p.z, PARADE_MEMBER_RADIUS);
    for (const body of world.npcs.onTheLine()) describe('a child of the crowd', body.x, body.y, body.z, body.radius);
    return found.length > 0 ? found.join('; ') : 'nobody';
  };
  /** The deck a station's chip stands her on: its own floor under the stand spot, from under its canopy. */
  const standOf = (stop: { standX: number; standZ: number }): Stand => ({ x: stop.standX, y: floorAt(stop.standX, stop.standZ, terrainHeight(stop.standX, stop.standZ) + 1.5), z: stop.standZ });
  const teleportToStand = (stop: { standX: number; standZ: number }): void => {
    const s = standOf(stop);
    player.teleportTo(s.x, s.y, s.z);
  };
  // train's reach beside a platform (`PLATFORM_AHEAD`, `PLATFORM_BESIDE`) is
  // what says a child on the platform is not in its way: a child of the crowd
  // idling at a platform's edge once held it there for minutes.
  {
    const stations = train.stations;
    const first = red.stoppedAt();
    const stayed: string[] = [];
    const held: string[] = [];
    let asked = 0;
    for (let k = 0; k < stations.length; k += 1) {
      const index = ((first ?? 0) + k) % stations.length;
      const station = stations[index]!;
      // Until it stands at this one (the first: now, in its first dwell).
      play(300, STILL_INPUT, 1 / 30, () => red.stoppedAt() === index && red.runningSpeed === 0);
      if (player.riding) throw new Error(`check:solids clause 8: she is aboard a train before ${station.name} is asked, so the case would ask nothing`);
      if (red.stoppedAt() !== index) {
        held.push(`${station.name}: it never came to stand there (its nose at ${red.noseDistance().toFixed(1)} m round, moving ${red.runningSpeed.toFixed(2)})`);
        continue;
      }
      asked += 1;
      standOnLine(red.noseDistance() + 2.2 + PLAYER_RADIUS);
      const waiting = drive(14);
      if (!(waiting.nearest >= MARGIN && waiting.stood > 10)) stayed.push(`${station.name}: it stays ${waiting.nearest.toFixed(2)} m short of her and stands ${waiting.stood.toFixed(1)} s of 14`);
      // Up onto the platform where the chip stands her; her line catches her up.
      teleportToStand(station);
      let leftIn = -1;
      let t = 0;
      const from = red.noseDistance();
      play(20, STILL_INPUT, 1 / 30, () => {
        t += 1 / 30;
        if (route.forwardGap(from, red.noseDistance()) > 1) leftIn = t;
        return leftIn >= 0;
      });
      if (leftIn < 0) {
        const near = [...parade.standing()].filter((p) => train.onTheLine(p.x, p.y, p.z, PARADE_MEMBER_RADIUS)).length;
        held.push(`${station.name}: with her on its platform at (${station.standX.toFixed(1)}, ${station.standZ.toFixed(1)}) it never left in 20 s (${near} of her line on the line)`);
      }
      // Off the platform before the red train is waited for at the next one: the
      // other train calls here too, and she would get on it.
      player.teleportTo(ENTRANCE_PLAYER_X, terrainHeight(ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z), ENTRANCE_PLAYER_Z);
    }
    say(asked === stations.length && stayed.length === 0, `at every station (${asked} of ${stations.length}): on the line 2.2 m past its nose as it waits, the train stays at least her own width (${MARGIN.toFixed(2)} m) short of her and stands the 14 s${stayed.length ? ` — ${stayed.join('; ')}` : ''}`);
    say(asked === stations.length && held.length === 0, `at every station: up on the platform where its chip stands her, with her line about her, it leaves${held.length ? ` — ${held.join('; ')}` : ''}`);
  }
  // Out on the loop, well ahead of it: it brakes, stands, waits.
  standOnLine(red.noseDistance() + 20 + PLAYER_RADIUS);
  const spot = route.distanceNear(player.position.x, player.position.z);
  const coming = drive(20);
  say(coming.nearest >= MARGIN && coming.stood > 3, `on the loop: 20 m ahead of it, the train comes on ${coming.moved.toFixed(1)} m and stops ${coming.nearest.toFixed(2)} m short of her (${MARGIN.toFixed(2)} asked), standing ${coming.stood.toFixed(1)} s`);
  // She leaves the line: it goes on past where she stood.
  player.teleportTo(ENTRANCE_PLAYER_X, terrainHeight(ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z), ENTRANCE_PLAYER_Z);
  drive(12);
  let past = route.forwardGap(red.noseDistance(), spot);
  if (past > route.length / 2) past -= route.length;
  say(past < -2, `once she has gone, it goes on: its nose ${(-past).toFixed(1)} m past where she stood`);

  // **Her line, left on the line behind her.** Out on the loop ahead of the
  // train she walks along the track, then hops its fence out of the
  // corridor and stands there; her line follows her trail, so the animals at
  // its back are still down on the track bed while she waits beyond the fence.
  //
  // **Walked onto the line, never put on it.** She steps down off a
  // platform's open edge — the one gap in the railway's fence (`fence.ts`) —
  // and walks out along the track with her line behind her. Stood on the line
  // by a hand, as this case once was, her line had nowhere off the railway to
  // come out of her backpack, and a companion is never put down on the
  // railway (`ParadeMember.keepOff`, #895): all three waited in her backpack,
  // and the case asserted nothing. On main's park they had been put down on
  // the line beside her — the bug #895 fixed.
  //
  // **Ahead of the train as it stands where the check holds it**, never as it
  // stands at whichever station it reached next. A station's stop need not
  // leave her a walk: on #909's park 5 (a 226 m loop) the two stations are
  // 20 m apart with a bridge 20 m past the second, so from either stop every
  // stretch with room past the fence was under the train, behind it, or
  // beyond the bridge — no walk at all with its nose anywhere from 172 to
  // 224 m round, and both stops (178.9 m at Bluebell Halt, 199.2 m at Sunny
  // Side) are in there. The case asked nothing of her line. So the case
  // finds the place round the loop for the train's nose that gives her the
  // shortest walk, runs the train there with nobody on the line, and holds it
  // standing there by the check's own body on the line just ahead of its nose
  // (`keepClearOf`, the way the train waits for anybody — clause 13 holds it
  // the same way) until she is out over the fence; then lets it go to come
  // up to her line.
  {
    const herLine =(): { x: number; y: number; z: number }[] => [...parade.standing()].map((p) => ({ x: p.x, y: p.y, z: p.z }));
    /** Clear of every platform and bridge for the walk out over the fence, going `way` along the line from `d`. */
    const clearAt = (d: number, way: 1 | -1): boolean => {
      for (let k = -2; k <= 12; k += 1) {
        route.pointAt(route.wrap(d + way * k), at);
        if (train.stations.some((station) => station.covers(at.x, at.z)) || train.bridges.some((bridge) => bridge.covers(at.x, at.z))) return false;
      }
      return true;
    };
    /**
     * The way square off the line at `d` on the side away from the park's
     * middle (`side` 1) or towards it (-1): the line's normal there — on a
     * stretch running out from the middle, "away from the middle" would be
     * along the track.
     */
    const outward = (d: number, side: 1 | -1): { x: number; z: number; fromX: number; fromZ: number } => {
      route.pointAt(route.wrap(d), at);
      const fromX = at.x;
      const fromZ = at.z;
      route.tangentAt(route.wrap(d), at);
      const away = Math.sign(at.z * fromX - at.x * fromZ) || 1;
      return { x: at.z * away * side, z: -at.x * away * side, fromX, fromZ };
    };
    /**
     * **Room to walk on** beyond the fence, square off the line: her line
     * follows her trail off the track only as far as she walks, so she needs
     * ground to walk onto — every 0.5 m out to 4 m past the fence (her last
     * companion trails 3.2 m behind her, and is on the line inside 1.52 m of
     * its middle) clear of every solid and inside the park. On seeds 0, 6 and 14 the side away from
     * the middle had a wall or a bush a metre past the fence, she stopped
     * there, and her line stood on the track for good.
     */
    const roomOut = (d: number, side: 1 | -1): boolean => {
      const out = outward(d, side);
      // From a metre past the fence: its bays are chords, nearer the line's
      // middle than FENCE_OFFSET round a bend, and solid 0.18 m either side.
      for (let r = FENCE_OFFSET + 1; r <= FENCE_OFFSET + 4; r += 0.5) {
        const x = out.fromX + out.x * r;
        const z = out.fromZ + out.z * r;
        if (!standsHere(x, z) || GARDEN_PLAY_BOUNDARY.distanceToEdge(x, z) < PLAYER_RADIUS) return false;
      }
      return true;
    };
    /** She hops out 0.6 s on along the line from `d`, going `way`. */
    const ALONG = 0.6 * PLAYER_MAX_SPEED;
    const sideAt = (d: number, way: 1 | -1): 1 | -1 | null => (roomOut(d + way * ALONG, 1) ? 1 : roomOut(d + way * ALONG, -1) ? -1 : null);
    // Where she walks the line from and to: off the end of a platform, either
    // way along the line from it, to the nearest place clear of platforms and
    // bridges with room past the fence to walk on, and no bridge over the walk.
    // Every metre of it ahead of its nose and short of its tail coming round
    // again; where she hops out 30 m ahead or more, as ever, and less than half
    // the loop round, past which a place reads as behind it (`edgeAhead`: asked
    // 150 m round a 212 m loop, her line stood "48 m behind" a train that had
    // not come at all). The platform need not be that near: on main's park 5
    // (a 156 m loop, two stations) the only one not under the train is 89 m
    // ahead, and she walks back from it towards the train.
    interface LineWalk { station: (typeof train.stations)[number]; way: 1 | -1; to: number; walk: number }
    /** Room past the fence to hop out onto, clear of platforms and bridges, at `to` going `way` — the same wherever the train is, so asked once. */
    const roomy = new Map<string, boolean>();
    const roomyAt = (to: number, way: 1 | -1): boolean => {
      const key = `${to.toFixed(3)} ${way}`;
      let room = roomy.get(key);
      if (room === undefined) roomy.set(key, (room = clearAt(to, way) && sideAt(to, way) !== null));
      return room;
    };
    /**
     * **Every walk the case can ask with the train's nose standing `nose` m
     * round the loop**, shortest first — and in `refused`, given, why each
     * platform end gave none.
     */
    const walksFrom = (nose: number, refused?: string[]): LineWalk[] => {
      /** How far ahead of its nose `d` is, metres. */
      const aheadOf = (d: number): number => route.forwardGap(nose, route.wrap(d));
      const inWindow = (d: number, least: number): boolean => aheadOf(d) >= least && aheadOf(d) <= route.length / 2 - 25;
      /** Ahead of its nose and short of its tail: not under it, not where it comes round to next. */
      const clearOfTrain = (d: number): boolean => aheadOf(d) >= 5 && aheadOf(d) <= route.length - (LOCO_LENGTH + 3 * CARRIAGE_LENGTH + 3 * CAR_GAP) - 10;
      const walks: LineWalk[] = [];
      for (const station of train.stations) {
        for (const way of [1, -1] as const) {
          const near = station.distance - way * (PLATFORM_LENGTH / 2);
          const end = station.distance + way * (PLATFORM_LENGTH / 2);
          const named = `${station.name} ${way > 0 ? 'on' : 'back'}`;
          if (!clearOfTrain(near) || !clearOfTrain(end)) {
            refused?.push(`${named}: its platform ${aheadOf(near).toFixed(0)}–${aheadOf(end).toFixed(0)} m ahead, by the train`);
            continue;
          }
          let why = 'no clear stretch with room past the fence in 80 m';
          for (let k = 2; k <= 80; k += 2) {
            const to = route.wrap(end + way * k);
            route.pointAt(route.wrap(end + way * k), at);
            const bridged = train.bridges.some((bridge) => bridge.covers(at.x, at.z));
            route.pointAt(route.wrap(end + way * (k - 1)), at);
            if (bridged || train.bridges.some((bridge) => bridge.covers(at.x, at.z))) {
              why = `a bridge ${k} m on`;
              break;
            }
            if (!clearOfTrain(to)) {
              why = `up to the train ${k} m on (${aheadOf(to).toFixed(0)} m ahead)`;
              break;
            }
            if (inWindow(to, 30) && inWindow(to + way * (ALONG + 2), 30) && roomyAt(to, way)) {
              walks.push({ station, way, to, walk: k + PLATFORM_LENGTH / 2 });
              why = '';
              break;
            }
          }
          if (why) refused?.push(`${named}: ${why}`);
        }
      }
      return walks.sort((a, b) => a.walk - b.walk);
    };
    // Where the train stands: every metre round the loop asked, and the one
    // whose worst walk within 2 m either side is shortest — the nose comes to
    // stand within a metre or so of where it is held — nearest ahead of it on a tie.
    const shortest = (nose: number): number => walksFrom(nose)[0]?.walk ?? Infinity;
    const nowAt = red.noseDistance();
    let standAt: number | null = null;
    let standWorst = Infinity;
    for (let j = 0; j < Math.floor(route.length); j += 1) {
      // From 45 m on, so a tie goes to a place it reaches without a lap.
      const nose = route.wrap(nowAt + 45 + j);
      let worst = 0;
      for (let k = -2; k <= 2 && worst < standWorst; k += 1) worst = Math.max(worst, shortest(nose + k));
      if (worst < standWorst) {
        standWorst = worst;
        standAt = nose;
      }
    }
    /** The check's own body holding the train standing, while it is set: told to the train the way the crowd is. */
    let lineHold: Vector3 | null = null;
    if (PROVE !== 'no-hold') train.keepClearOf(() => (lineHold ? [{ x: lineHold.x, y: lineHold.y, z: lineHold.z, radius: NPC_RADIUS }] : []));
    let heldAt = Number.NaN;
    if (standAt !== null) {
      // Round with nobody on the line until its nose is 15-45 m short of the place, moving; then held there.
      const place = standAt;
      play(240, STILL_INPUT, 1 / 30, () => {
        const gap = route.forwardGap(red.noseDistance(), place);
        return gap > 15 && gap < 45 && red.runningSpeed > 1;
      });
      route.pointAt(route.wrap(place + TRAIN_STOPS_SHORT + NPC_RADIUS), at);
      lineHold = new Vector3(at.x, floorAt(at.x, at.z, at.y + 0.5), at.z);
      // Standing there, not at a station on the way to it.
      const there = (): boolean => Math.min(route.forwardGap(red.noseDistance(), place), route.forwardGap(place, red.noseDistance())) < 5;
      let still = 0;
      play(60, STILL_INPUT, 1 / 30, () => (still = red.runningSpeed === 0 && there() ? still + 1 / 30 : 0) > 1);
      heldAt = red.noseDistance();
    }
    /** Why each platform end gave no walk where the train stands, for the message when none did. */
    const refused: string[] = [];
    const starts = walksFrom(red.noseDistance(), refused);
    /**
     * **Walked along the line's middle, going `way`, to `to`** — steered a
     * frame at a time at the middle 1.5 m on from where she is, so she follows
     * it round a bend: down off the platform's edge first, from its stand
     * point, wherever she starts beside the line. False if she is not there in
     * `most` seconds.
     */
    const walkLineTo = (to: number, way: 1 | -1, most: number): boolean => {
      for (let t = 0; t < most; t += 1 / 30) {
        const here = route.distanceNear(player.position.x, player.position.z);
        const left = way > 0 ? route.forwardGap(here, to) : route.forwardGap(to, here);
        if (left < 0.25 || left > route.length / 2) return true;
        route.pointAt(route.wrap(here + way * 1.5), at);
        play(1 / 30, walkAlong(camera, at.x - player.position.x, at.z - player.position.z), 1 / 60);
      }
      return false;
    };
    // Out over the fence with a hop, square across the line, on the side with
    // room to walk on (away from the park's middle where there is) — at the
    // next such place along when a hop meets a post (seed 4).
    let beyond = 0;
    let outX = 0;
    let outZ = 0;
    let tries = 0;
    let lineWalk = '';
    for (const start of starts) {
      tries += 1;
      const side = sideAt(start.to, start.way) ?? 1;
      // On the platform where its chip stands her, her line formed up behind her there.
      teleportToStand(start.station);
      play(1, STILL_INPUT, 1 / 30);
      const outOnPlatform = parade.lineNow().out;
      const reached = walkLineTo(start.to, start.way, 40);
      lineWalk = `from ${start.station.name}'s platform (${outOnPlatform} of her line out there), ${start.walk.toFixed(0)} m along the line ${start.way > 0 ? 'the way the train goes' : 'towards the train'}${reached ? '' : ', and she did NOT get there in 40 s'}`;
      route.tangentAt(route.distanceNear(player.position.x, player.position.z), at);
      play(0.6, walkAlong(camera, at.x * start.way, at.z * start.way));
      const out = outward(route.distanceNear(player.position.x, player.position.z), side);
      outX = out.x;
      outZ = out.z;
      const hop = { ...walkAlong(camera, outX, outZ), justPressed: (key: string) => key === 'jump', isDown: (key: string) => key === 'jump' };
      play(1 / 60, hop);
      play(0.45, walkAlong(camera, outX, outZ));
      play(1);
      route.pointAt(route.distanceNear(player.position.x, player.position.z), at);
      beyond = Math.hypot(player.position.x - at.x, player.position.z - at.z);
      if (beyond >= FENCE_OFFSET + 0.4) break;
    }
    // She is out over the fence (or gave up): the train let go, to come up to her line.
    const heldFor = Number.isNaN(heldAt) ? 0 : route.forwardGap(heldAt, red.noseDistance());
    lineHold = null;
    /** How far the nose stood from the place it was held for, metres either way. */
    const heldOff = standAt === null || Number.isNaN(heldAt) ? Infinity : Math.min(route.forwardGap(standAt, heldAt), route.forwardGap(heldAt, standAt));
    const onLine = herLine().filter((p) => train.onTheLine(p.x, p.y, p.z, PARADE_MEMBER_RADIUS));
    if (standAt === null) say(false, `her line on the line: nowhere round the loop could the train stand with a walk along the line ahead of it from a platform's end, clear of platforms and bridges, to room past the fence — the case asks nothing of her line (a ${route.length.toFixed(0)} m loop; with its nose ${red.noseDistance().toFixed(1)} m round: ${refused.join('; ')})`);
    else if (heldOff > 2 || heldFor > 0.05) say(false, `her line on the line: the train did not stand where the check held it — held for its nose ${standAt.toFixed(1)} m round, it stood at ${heldAt.toFixed(1)} and went on ${heldFor.toFixed(2)} m while she walked — so the case asks nothing of her line`);
    else if (starts.length === 0) say(false, `her line on the line: nowhere less than half the loop ahead of the train, a walk along the line from a platform's end, clear of platforms and bridges, has room past the fence to walk on — the case asks nothing of her line (its nose ${red.noseDistance().toFixed(1)} m round a ${route.length.toFixed(0)} m loop; ${refused.join('; ')})`);
    else if (beyond < FENCE_OFFSET + 0.4) say(false, `her line on the line: she did not get out over the fence in ${tries} tries (${beyond.toFixed(2)} m from the line's middle; the last walked ${lineWalk}), so the case asks nothing of her line`);
    else if (onLine.length === 0) say(false, `her line on the line: none of her ${herLine().length} companions was left on the line behind her (she walked ${lineWalk}), so the case asserts nothing`);
    else {
      // Until the train has come up to the nearest of them and stood there.
      // They are held in her line for it: left to themselves most wander off
      // the track within seconds (#1057), and the train might have nobody to
      // stop for. How many do is noted below; that all do once she walks on is asked.
      const minds = (parade as unknown as { members: { wander: { formUp(): void } }[] }).members;
      let nearest = Infinity;
      let stood = 0;
      play(90, STILL_INPUT, 1 / 30, () => {
        for (const pet of minds) pet.wander.formUp();
        let gap = Infinity;
        for (const p of herLine()) if (train.onTheLine(p.x, p.y, p.z, PARADE_MEMBER_RADIUS)) gap = Math.min(gap, edgeAhead(p.x, p.z, PARADE_MEMBER_RADIUS));
        nearest = Math.min(nearest, gap);
        stood = gap < 10 && red.runningSpeed === 0 ? stood + 1 / 30 : 0;
        return stood > 4;
      });
      say(nearest >= MARGIN && nearest < 10 && stood > 3, `her line on the line: the train held standing with its nose ${heldAt.toFixed(1)} m round a ${route.length.toFixed(0)} m loop, she walked ${lineWalk}; ${onLine.length} of her companions left on the track behind her as she hopped the fence, the train comes up and stops ${nearest.toFixed(2)} m short of the nearest (${MARGIN.toFixed(2)} asked), standing ${stood.toFixed(1)} s`);
      let offIn = 0;
      let left = Infinity;
      play(20, STILL_INPUT, 1 / 30, () => {
        offIn += 1 / 30;
        left = herLine().filter((p) => train.onTheLine(p.x, p.y, p.z, PARADE_MEMBER_RADIUS)).length;
        return left === 0;
      });
      note(`left to themselves as she stands, ${left} of her companions still on the line after ${offIn.toFixed(1)} s (asserts nothing: one with no way over the fence waits there for her to walk on)`);
      // She walks on; her line follows her off the line, over the fence, and the train goes by.
      const spot = route.distanceNear(player.position.x, player.position.z);
      const walkedFrom = { x: player.position.x, z: player.position.z };
      play(4, walkAlong(camera, outX, outZ));
      const walked = Math.hypot(player.position.x - walkedFrom.x, player.position.z - walkedFrom.z);
      let past = false;
      play(40, STILL_INPUT, 1 / 30, () => {
        const ahead = route.forwardGap(spot, red.noseDistance());
        return (past = ahead > 2 && ahead < route.length / 2);
      });
      say(past, `once her line has followed her off it, the train goes on past where they stood${past ? '' : ` — it never did in 40 s (she walked ${walked.toFixed(2)} m on from (${walkedFrom.x.toFixed(2)}, ${walkedFrom.z.toFixed(2)}) to (${player.position.x.toFixed(2)}, ${player.position.z.toFixed(2)}); moving ${red.runningSpeed.toFixed(2)}; on the line: ${onTheLineNow()})`}`);
    }
  }

  // In a tunnel: her on the line under a bridge, the train coming up to it.
  const tunnel = tunnelsOnLine[0];
  if (!tunnel) note('clause 8: this park\'s line runs under no bridge, so the stop in a tunnel asserts nothing here');
  else {
    const mid = route.wrap((tunnel.from + tunnel.to) / 2);
    // Run it round, with nobody on the line, until it is 15-30 m short of the tunnel.
    player.teleportTo(ENTRANCE_PLAYER_X, terrainHeight(ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z), ENTRANCE_PLAYER_Z);
    play(240, STILL_INPUT, 1 / 30, () => {
      const gap = route.forwardGap(red.noseDistance(), mid);
      return gap > 15 && gap < 30 && red.runningSpeed > 1;
    });
    standOnLine(mid);
    const inTunnel = drive(20);
    say(inTunnel.nearest >= MARGIN && inTunnel.stood > 3, `in a tunnel: under the bridge at ${route.wrap(tunnel.from).toFixed(1)}–${route.wrap(tunnel.to).toFixed(1)} m round the loop, the train stops ${inTunnel.nearest.toFixed(2)} m short of her (${MARGIN.toFixed(2)} asked), standing ${inTunnel.stood.toFixed(1)} s`);
    player.teleportTo(ENTRANCE_PLAYER_X, terrainHeight(ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z), ENTRANCE_PLAYER_Z);
    play(12, STILL_INPUT, 1 / 30);
  }
  // A child of the crowd on the line ahead, through World's own wiring.
  const kid = world.npcs.all.find((character) => !((character.driver as { trainSeat?: number | null }).trainSeat ?? null));
  if (!kid) say(false, 'a child of the crowd: the headless park has no child in its crowd to stand on the line');
  else {
    const d = route.wrap(red.noseDistance() + 20 + NPC_RADIUS);
    route.pointAt(d, at);
    let nearest = Infinity;
    let stood = 0;
    const kidY = floorAt(at.x, at.z, at.y + 0.5);
    play(
      20,
      STILL_INPUT,
      1 / 60,
      () => {
        if (red.runningSpeed === 0) stood += 1 / 60;
        nearest = Math.min(nearest, edgeAhead(at.x, at.z, NPC_RADIUS));
      },
      // Stood there and held there, every frame before the crowd moves.
      () => {
        kid.position.set(at.x, kidY, at.z);
        kid.setCarriedPose(at.x, at.z);
      },
    );
    say(nearest >= MARGIN && stood > 3, `a child of the crowd: 20 m ahead of it, through World's own wiring, the train stops ${nearest.toFixed(2)} m short of them (${MARGIN.toFixed(2)} asked), standing ${stood.toFixed(1)} s`);
    // **Then let go of them**: nobody puts a child back on the line, and the
    // crowd must get them off it (`NpcSystem.offTheLine`, the only thing that
    // does) — or the train stands there for ever, and with her aboard on the
    // loop there is no "Get off" until it comes to a station (PR #722's
    // review: this case once held the child there every frame and never asked
    // whether the train went on).
    const spot = route.distanceNear(at.x, at.z);
    let passedIn = -1;
    let t = 0;
    play(30, STILL_INPUT, 1 / 30, () => {
      t += 1 / 30;
      const ahead = route.forwardGap(spot, red.noseDistance());
      if (ahead > 2 && ahead < route.length / 2) passedIn = t;
      return passedIn >= 0;
    });
    const kidLine = train.downOnTheLine(kid.position.x, kid.position.y, kid.position.z, NPC_RADIUS);
    say(passedIn >= 0 && passedIn < 20, `a child of the crowd, let go: the crowd gets them off the line and the train goes on past where they stood — ${passedIn >= 0 ? `in ${passedIn.toFixed(1)} s` : `it never did in 30 s (the child at (${kid.position.x.toFixed(2)}, ${kid.position.y.toFixed(2)}, ${kid.position.z.toFixed(2)}), ${kidLine ? 'still down on the line' : 'off the line'}; the train moving ${red.runningSpeed.toFixed(2)}; on the line: ${onTheLineNow()})`}`);
    kid.position.set(ENTRANCE_PLAYER_X + 3, terrainHeight(ENTRANCE_PLAYER_X + 3, ENTRANCE_PLAYER_Z), ENTRANCE_PLAYER_Z);
  }

  // **The ride** — the blocker this replaced: with a pet out, the train once
  // never left the platform with her aboard, and she could not get off.
  {
    train.platformWait = waitsForTheRide;
    const before = parade.lineNow().out;
    // She steps onto a platform and the train takes her when it comes in
    // (`PlatformWait`): there is no chip to press any more.
    const platform = train.interactZones()[0];
    if (platform) teleportToStand(platform);
    let boarded = false;
    if (platform) play(240, STILL_INPUT, 1 / 30, () => (boarded = player.riding));
    if (!boarded) say(false, 'the ride: the train never took her from the platform she stood on in 240 s');
    else {
      play(0.5, STILL_INPUT, 1 / 30);
      const aboard = parade.lineNow();
      let last = red.noseDistance();
      let travelled = 0;
      let leftIn = -1;
      let offered = false;
      let t = 0;
      play(240, STILL_INPUT, 1 / 30, () => {
        t += 1 / 30;
        travelled += route.forwardGap(last, red.noseDistance());
        last = red.noseDistance();
        if (leftIn < 0 && travelled > 1) leftIn = t;
        if (travelled < route.length - 1) return false;
        return (offered = train.interactZones().some((z) => z.actions?.().some((action) => action.label === 'Get off')));
      });
      if (offered) train.interactZones().find((z) => z.actions?.().some((action) => action.label === 'Get off'))?.actions?.().find((action) => action.label === 'Get off')?.run();
      const off = !player.riding;
      play(2, STILL_INPUT, 1 / 30);
      const back = parade.lineNow();
      const stuck = [...parade.standing()].filter((p) => train.onTheLine(p.x, p.y, p.z, PARADE_MEMBER_RADIUS) || insideOf(physics, p, 0.05, null, undefined, { radius: PARADE_MEMBER_RADIUS, height: 1.55 }).length > 0);
      const leaving = red.noseDistance();
      play(15, STILL_INPUT, 1 / 30);
      const goneOn = route.forwardGap(leaving, red.noseDistance());
      say(
        aboard.out === Math.min(1, before) && aboard.seated === Math.min(1, before) && leftIn >= 0 && leftIn < 15 && travelled >= route.length - 1 && offered && off && back.out === before && back.seated === 0 && stuck.length === 0 && goneOn > 2,
        `the ride, with her ${before} pets out: aboard, ${aboard.seated} beside her and ${before - aboard.out} in her backpack; it left in ${leftIn < 0 ? 'never' : `${leftIn.toFixed(1)} s`}, went ${travelled.toFixed(0)} of its ${route.length.toFixed(0)} m lap and ${offered ? 'offered "Get off" at a stop' : 'never offered "Get off"'}; ${off ? 'she got off' : 'she could NOT get off'}, ${back.out} of ${before} back out (${stuck.length} on the line or in something), and it went on ${goneOn.toFixed(1)} m without her`,
      );
    }
  }
  note(`clause 8 drove the park's own train ${clock.elapsed.toFixed(0)} s through Game's own wiring — a real Player on her own body, a real Parade with her three pets out, World.attachPlayer and World.attachParade, ticked in Game's order with the physics world stepped last — with her own width (${MARGIN.toFixed(2)} m) asked of every stop`);

  // -------------------------------------------------------------------------
  // 13. The train is solid
  // -------------------------------------------------------------------------
  /**
   * **She bumps the train, stands on it, and is never inside it** (Jim, 19 Oct
   * 2026: *"also solid trains"*). Its engine and carriages are moving solids
   * in the physics world, posed from the drawn cars at every step
   * (`Physics.movingSolid`); her body is moved by her character controller,
   * which never puts her inside anything. With the same real `Player` and
   * wiring as clause 8:
   *
   * - **Walking into it standing**: from its platform at every carriage, at
   *   both stations, and along the line at its nose and its tail — she bumps
   *   it or steps up onto it, never inside it, never through it.
   * - **Standing on it**: at places on it beside a platform she fits, it waits
   *   twenty seconds with nobody else holding it, she steps off onto the
   *   platform, and it goes once she has gone.
   * - **Riders are solid**: walking, hopping and dropping at a child riding,
   *   her body never inside theirs, and no shove from the crowd's push-apart.
   * - **Jumping on it**: out on the loop, on the tops of it she fits on, a jump
   *   each time she lands, and it never moves.
   * - **Walking into it moving**: from a platform as it pulls in, never inside
   *   it beyond a frame's contact, never through it.
   * - **Put down beside it**: every exit asked inside it, in the slot beyond it
   *   and between its cars, puts her where nothing holds her.
   * - **Dropped into a slot beside it**: the far side of every carriage and the
   *   gaps between its cars — never inside anything, on her feet, walking out
   *   again, and the train standing while she is beside it.
   * - **Under a station's canopy**: everything she wears fits; hopping, she
   *   hops, her head never through it.
   * - **A station's bench**: she steps up onto its seat and stays, and a
   *   child's shove moves her no more than the shove.
   */
  console.log('\n13. THE TRAIN IS SOLID — she bumps it, stands on it, and is never inside it:');
  // **Her waiting on a platform is off for this clause** (`world/platformWait.ts`, 17 Dec 2026). The clause
  // asks the train's body; stood on a platform beside it standing, the wait takes her aboard before she
  // reaches its side, and every case after is then asked of a child in her seat (CI on #939: 9 clauses
  // red, the deepest "inside it" her own seat). In the game she meets the standing train on foot once she
  // has got off it, when boarding is locked until it pulls out. The wait itself is clause 8's and
  // check:exits' to ask.
  const herWait = train.platformWait;
  train.platformWait = null;
  note("clause 13: her waiting on a platform is off for the clause — it asks the train's body, and the wait would seat her before she reached its side; clause 8 and check:exits ask the wait");
  // The proofs' breaks, each of one thing the clause is for.
  if (PROVE === 'ghost-train') {
    for (const c of trainColliders) c.setCollisionGroups(SLIDER_GROUPS);
    physics.stepWorld();
  }
  if (PROVE === 'frozen-train') {
    // Every car's solid left where clause 8 left it: posed from a copy of its pose, never again from the car.
    for (const c of trainColliders) {
      const mover = physics.moverOf(c);
      if (!mover) continue;
      const frozen = new Object3D();
      frozen.matrixAutoUpdate = false;
      mover.object.updateWorldMatrix(true, false);
      frozen.matrix.copy(mover.object.matrixWorld);
      (mover as unknown as { object: Object3D }).object = frozen;
    }
  }
  if (PROVE === 'train-ignores-on-top') {
    const looking = train as unknown as { nearLine(x: number, y: number, z: number): { at: number } | null };
    const nearLine = looking.nearLine.bind(train);
    const floor = new Vector3();
    looking.nearLine = (x, y, z) => {
      const near = nearLine(x, y, z);
      if (!near) return near;
      route.pointAt(near.at, floor);
      return y > floor.y + CAR_FLOOR_Y ? null : near;
    };
  }
  if (PROVE === 'riders-push-her') (world.npcs as unknown as { walledOff(character: unknown): boolean }).walledOff = () => false;
  if (PROVE === 'riders-ghosts') {
    // A child riding with no body in the world.
    everyFrame.push(() => {
      for (const character of world.npcs.all) if (onTheTrain(character)) character.body.setEnabled(false);
    });
  }
  if (PROVE === 'train-ignores-her-line') {
    // Her and her line out of its lookout (the crowd still counted): the
    // drops beside it must find it pulling away from her.
    const looking = train as unknown as { lookout(): Iterable<{ radius: number }> };
    const looked = looking.lookout.bind(train);
    looking.lookout = function* () {
      for (const body of looked()) if (body.radius !== PLAYER_RADIUS && body.radius !== PARADE_MEMBER_RADIUS) yield body;
    } as never;
  }
  if (PROVE === 'train-blind-mid-jump') {
    // Her in the lookout where she is drawn, not where she stands (the radius
    // is hers alone: her line's and the crowd's are other numbers).
    const looking = train as unknown as { lookout(): Iterable<{ x: number; y: number; z: number; radius: number }> };
    const looked = looking.lookout.bind(train);
    looking.lookout = function* () {
      for (const body of looked()) yield body.radius === PLAYER_RADIUS ? { ...body, x: player.position.x, y: player.position.y, z: player.position.z } : body;
    } as never;
  }
  /**
   * **Holding it standing**, while a test needs it to stand still rather than
   * to decide to: a child-sized body on the line just ahead of its nose,
   * told to the train the way the crowd is (`keepClearOf`) — it waits for it
   * as it waits for anybody (clause 8). `null` lets it go. The check's own
   * body, not a child of the crowd (#805: a child's own pose put her back on
   * her bench every frame, and the train saw nobody ahead).
   */
  let holdAt: Vector3 | null = null;
  if (PROVE !== 'no-hold') train.keepClearOf(() => (holdAt ? [{ x: holdAt.x, y: holdAt.y, z: holdAt.z, radius: NPC_RADIUS }] : []));
  const hold = (on: boolean): void => {
    if (!on) {
      holdAt = null;
      return;
    }
    // Just inside where the train already stands for a child there, so it
    // has no way left to creep up while a case is measured against it.
    route.pointAt(route.wrap(red.noseDistance() + TRAIN_STOPS_SHORT + NPC_RADIUS - 0.02), at);
    holdAt = new Vector3(at.x, floorAt(at.x, at.z, at.y + 0.5), at.z);
  };
  /** How deep her body is inside any piece of the train, metres: 0 when nothing of it holds her. */
  const insideTrain = (): number => insideOf(physics, player.position, 0, herBody.collider, isTrain)[0]?.depth ?? 0;
  /** How deep her body is inside anything at all but a person, and what. */
  const insideAnything = (): { depth: number; what: string } => {
    const deepest = insideOf(physics, player.position, 0, herBody.collider)[0];
    return deepest ? { depth: deepest.depth, what: deepest.what } : { depth: 0, what: 'nothing' };
  };
  /** Is she stood up on the train — her body's ground one of its solids? */
  const upOnIt = (): boolean => herBody.grounded && herBody.ground !== null && trainSet.has(herBody.ground);
  /** Is she down at the line's own level — on the track bed, not up on a carriage? */
  const downOnTrack = (p: Vector3): boolean => {
    route.pointAt(route.distanceNear(p.x, p.z), at);
    return p.y < at.y + 0.3;
  };
  /** Which side of the line she is on, seen from a station's platform: positive is the platform's side. */
  const sideOf = (p: Vector3, station: { standX: number; standZ: number }): number => {
    route.pointAt(route.distanceNear(p.x, p.z), at);
    const tx = station.standX - at.x;
    const tz = station.standZ - at.z;
    const length = Math.hypot(tx, tz) || 1;
    return ((p.x - at.x) * tx + (p.z - at.z) * tz) / length;
  };
  const lineGap = (p: Vector3): number => {
    route.pointAt(route.distanceNear(p.x, p.z), at);
    return Math.hypot(p.x - at.x, p.z - at.z);
  };
  const herAt = (): string => `${at3(player.position)}${player.isAirborne ? ' in the air' : ''}`;
  /** Every solid within 5 cm of her body where she is, by name, her own collider aside — said with every walk that could not get away. */
  const roundHerNow = (): string => {
    const p = player.position;
    const up = upFor(p.x, p.y, p.z, new Vector3());
    const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), up); // flat-ok: her capsule is built along +Y, turned onto the local up
    const half = HER.height / 2;
    const names = new Set<string>();
    physics.world.intersectionsWithShape(
      { x: p.x + up.x * half, y: p.y + up.y * half, z: p.z + up.z * half },
      { x: turn.x, y: turn.y, z: turn.z, w: turn.w },
      new physics.R.Capsule(Math.max(0, half - HER.radius), HER.radius + 0.05),
      (collider) => {
        if (collider.handle !== herBody.collider.handle) names.add(physics.infoOf(collider)?.what ?? 'a solid');
        return true;
      },
    );
    return [...names].join(', ') || 'nothing';
  };
  /**
   * What stops her walking `(dx, dz)` from where she stands: her body swept a
   * metre that way, the first thing it meets, and how high its top is over
   * her feet there — a wall over her step is a wall, one under it is a step
   * she was refused.
   */
  const inHerWay = (dx: number, dz: number): string => {
    const length = Math.hypot(dx, dz);
    if (length < 1e-6) return 'no way asked';
    const p = player.position;
    const up = upFor(p.x, p.y, p.z, new Vector3());
    const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), up); // flat-ok: her capsule is built along +Y, turned onto the local up
    const half = HER.height / 2;
    const hit = physics.world.castShape(
      { x: p.x + up.x * half, y: p.y + up.y * half, z: p.z + up.z * half },
      { x: turn.x, y: turn.y, z: turn.z, w: turn.w },
      { x: dx / length, y: 0, z: dz / length },
      new physics.R.Capsule(Math.max(0, half - HER.radius), HER.radius),
      0.01,
      1,
      false,
      physics.R.QueryFilterFlags.EXCLUDE_SENSORS,
      undefined,
      herBody.collider,
    );
    if (!hit) return 'nothing in her way for a metre';
    const w = hit.witness1;
    // The top of the thing she met, and nothing else: the first solid of any kind down from 3 m over it
    // was a station's canopy, and read as a carriage "2.92 m over her feet" (#909, seed 5, Bluebell Halt).
    const met = hit.collider.handle;
    const ray = physics.world.castRay(new R.Ray({ x: w.x + up.x * 3, y: w.y + up.y * 3, z: w.z + up.z * 3 }, { x: -up.x, y: -up.y, z: -up.z }), 4, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, undefined, (c: Collider) => c.handle === met);
    const top = ray ? { x: w.x + up.x * (3 - ray.timeOfImpact), y: w.y + up.y * (3 - ray.timeOfImpact), z: w.z + up.z * (3 - ray.timeOfImpact) } : null;
    // flat-ok: one component of the 3-D offset, dotted with the local up
    const over = top ? (top.x - p.x) * up.x + (top.y - p.y) * up.y + (top.z - p.z) * up.z : NaN;
    // flat-ok: one component of the 3-D offset, dotted with the local up
    return `in her way ${hit.time_of_impact.toFixed(2)} m on: ${physics.infoOf(hit.collider)?.what ?? 'a solid'}, met ${((w.x - p.x) * up.x + (w.y - p.y) * up.y + (w.z - p.z) * up.z).toFixed(2)} m over her feet, its top there ${Number.isNaN(over) ? '?' : over.toFixed(2)} m over them`;
  };
  /** Off to the gate, her line with her, between two cases: nothing of hers left by the train to hold it. */
  const awayWithHerLine = (): void => {
    player.teleportTo(ENTRANCE_PLAYER_X, terrainHeight(ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z), ENTRANCE_PLAYER_Z);
    play(0.5);
  };
  /**
   * **Her line onto her shelf, or back out** — so that in the cases that
   * ask what *she* holds, she is alone with the train (PR #742's review: with
   * her pets out, "jumping on it" stayed green with her own fix reverted).
   */
  const herLineOut = (out: boolean): void => {
    for (const item of gameStore.get().inventory) if (item.paradeable) gameStore.setFollowing(item.uid, out);
    // The store tells its subscribers in a microtask, and this loop never
    // yields to one: the parade is told now, as Game's frame would have.
    (parade as unknown as { sync(state: unknown): void }).sync(gameStore.get());
    play(1, STILL_INPUT, 1 / 30);
    const line = parade.lineNow().out;
    if (out ? line === 0 : line !== 0) say(false, `her line ${out ? 'back out of' : 'into'} her backpack: ${line} of it out — the cases below would not be asked as they say`);
  };
  /** Where the train is, how fast, and everybody it looks out for near its line, for a failure message. */
  const whereItIs = (): string => {
    const looking = train as unknown as { lookout(): Iterable<{ x: number; y: number; z: number; radius: number }>; nearLine(x: number, y: number, z: number): { at: number; lateral: number; onPlatform: boolean } | null };
    const near: string[] = [];
    for (const body of looking.lookout()) {
      const on = looking.nearLine(body.x, body.y, body.z);
      if (on && on.lateral < 2.5) near.push(`a body of radius ${body.radius.toFixed(2)} at ${at3(body)}, ${on.at.toFixed(1)} m round, ${on.lateral.toFixed(2)} m off its middle${on.onPlatform ? ' on a platform' : ''}`);
    }
    return `its nose at ${red.noseDistance().toFixed(1)} m round, moving ${red.runningSpeed.toFixed(2)}, stopped at ${red.stoppedAt() ?? 'no station'}; she is at ${herAt()}${player.riding ? ', riding' : ''}; near its line: ${near.join('; ') || 'nobody'}`;
  };
  const span = LOCO_LENGTH + 3 * CARRIAGE_LENGTH + 3 * CAR_GAP;
  const carsNow = (): number[] => {
    const front = red.noseDistance();
    return [front - LOCO_LENGTH / 2, ...[0, 1, 2].map((i) => front - LOCO_LENGTH / 2 - (LOCO_LENGTH / 2 + CAR_GAP + CARRIAGE_LENGTH / 2 + i * (CARRIAGE_LENGTH + CAR_GAP)))];
  };
  const carNames = ['the engine', 'carriage 1', 'carriage 2', 'carriage 3'];
  const _down = new Vector3();
  /**
   * The first of the train's solids straight down through `(x, y, z)` — a point at the rails' level — from 8 m
   * over it along up, past everything else (a canopy over it). **Over it along up, never world y**: the ray
   * goes down along up, and from 8 m up world y at 11° it came down 1.5 m to the side of the point asked —
   * past the carriage's side, which is 0.8 m from its middle (#895, seed 5).
   */
  const trainUnder = (x: number, y: number, z: number, reach = 12): { x: number; y: number; z: number; collider: Collider } | null => {
    physics.flush();
    const up = upFor(x, y, z, _down);
    const fromX = x + up.x * 8;
    const fromY = y + up.y * 8;
    const fromZ = z + up.z * 8;
    const hit = physics.world.castRay(new R.Ray({ x: fromX, y: fromY, z: fromZ }, { x: -up.x, y: -up.y, z: -up.z }), reach, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, undefined, isTrain);
    if (!hit) return null;
    const t = hit.timeOfImpact;
    return { x: fromX - up.x * t, y: fromY - up.y * t, z: fromZ - up.z * t, collider: hit.collider };
  };
  // Standing at a station: wait for it to come in to one.
  play(240, STILL_INPUT, 1 / 30, () => red.stoppedAt() !== null);
  const stopped = red.stoppedAt();
  const station = stopped === null ? null : (train.stations[stopped] ?? null);
  type Stop = NonNullable<typeof station>;
  if (!station) say(false, `the solid train: it never stood at a station in 240 s — ${whereItIs()}`);
  else {
    hold(true);
    // Let it come up to the child holding it and stand, before anything is measured against where it is.
    play(4, STILL_INPUT, 1 / 30);
    const nose = red.noseDistance();
    const tail = nose - span;
    // --- walking into it standing, from the platform at each carriage, at both stations (#805) ---
    const walkInAt = (stop: Stop): void => {
      const bumped: string[] = [];
      let asked = 0;
      let steppedUp = 0;
      for (const centre of carsNow().slice(1)) {
        // Square off the line at the carriage's middle, on the platform's side: straight at its side.
        route.pointAt(route.wrap(centre), at);
        const lineX = at.x;
        const lineZ = at.z;
        route.tangentAt(route.wrap(centre), at);
        const towards = Math.sign(at.z * (stop.standX - lineX) - at.x * (stop.standZ - lineZ)) || 1;
        const outX = at.z * towards;
        const outZ = -at.x * towards;
        const fromX = lineX + outX * 2.6;
        const fromZ = lineZ + outZ * 2.6;
        if (!stop.covers(fromX, fromZ)) continue;
        asked += 1;
        player.teleportTo(fromX, floorAt(fromX, fromZ, terrainHeight(fromX, fromZ) + 1.5), fromZ);
        play(0.3);
        let deepest = 0;
        let deepestAt = '';
        let through = '';
        let over = false;
        const noseBefore = red.noseDistance();
        play(2.5, walkAlong(camera, -outX, -outZ), 1 / 60, () => {
          const inside = insideTrain();
          if (inside > deepest) {
            deepest = inside;
            deepestAt = `${inside.toFixed(3)} m at ${herAt()}`;
          }
          if (upOnIt()) over = true;
          const her = route.distanceNear(player.position.x, player.position.z);
          const alongside = route.forwardGap(route.wrap(red.noseDistance() - span), her) <= span;
          if (!over && !through && alongside && downOnTrack(player.position) && sideOf(player.position, stop) < 0) through = `${herAt()}, ${lineGap(player.position).toFixed(2)} m off its middle`;
        });
        if (over) steppedUp += 1;
        if (through || deepest > 0.03) bumped.push(`at the carriage ${route.wrap(centre).toFixed(1)} m round: ${through ? `through to its far side at ${through}, ` : ''}${deepest.toFixed(2)} m inside it (from /spawn?pos=${fromX.toFixed(2)},${fromZ.toFixed(2)}&seed=${seed}, the train moved ${route.forwardGap(noseBefore, red.noseDistance()).toFixed(2)} m${deepestAt ? `; deepest ${deepestAt}` : ''})`);
      }
      say(asked > 0 && bumped.length === 0, `walking into it standing at ${stop.name}, from the platform at ${asked} carriage(s): she bumps its side or steps up onto it (${steppedUp} did) — never inside it, never through it${bumped.length ? ` — ${bumped.join('; ')}` : ''}`);
    };
    walkInAt(station);
    // --- and along the line at its nose and its tail ---
    // **From inside the room the other train leaves**, never from inside the
    // other train. The blue-and-yellow one runs the same loop and holds back
    // `TRAIN_KEEPS_BACK` (5 m) behind this one (#954), so "6 m behind its
    // tail" stood her a metre inside the other's engine, pinned there between
    // the two (CI on #948: "its tail: 0.64 m inside it"). She starts half the
    // room out, and never further than the 6 m she always started at.
    const others = train.trains.filter((other) => other !== red);
    // Pulled up behind this one, not still rolling up to it: the room is
    // measured now and stood in seconds from now.
    play(30, STILL_INPUT, 1 / 30, () => others.every((other) => other.runningSpeed === 0));
    const roomAhead = Math.min(Infinity, ...others.map((other) => route.forwardGap(red.noseDistance(), other.tailDistance())));
    const roomBehind = Math.min(Infinity, ...others.map((other) => route.forwardGap(other.noseDistance(), red.tailDistance())));
    const outFrom = (room: number): number => Math.min(6, room / 2);
    note(
      `clause 13, walking into it along the line: ${roomAhead.toFixed(1)} m clear ahead of its nose and ${roomBehind.toFixed(1)} m behind its tail ` +
        `before the other train — she starts ${outFrom(roomAhead).toFixed(1)} m and ${outFrom(roomBehind).toFixed(1)} m out`,
    );
    if (outFrom(roomAhead) < 2 || outFrom(roomBehind) < 2) say(false, `walking into it along the line: under 2 m to start from at an end before the other train (${roomAhead.toFixed(1)} m ahead, ${roomBehind.toFixed(1)} m behind) — the walk would not be a walk`);
    const ends: string[] = [];
    for (const [label, start, toward] of [['its nose', nose + outFrom(roomAhead), -1], ['its tail', tail - outFrom(roomBehind), 1]] as const) {
      route.pointAt(route.wrap(start), at);
      player.position.set(at.x, floorAt(at.x, at.z, at.y + 0.5) + 0.02, at.z);
      player.launch(0);
      play(0.5);
      route.tangentAt(route.wrap(start), at);
      // At its end she stops against it, or slides round its corner into the corridor beside it — never into it.
      let deepest = 0;
      let deepestIn = '';
      play(3, walkAlong(camera, at.x * toward, at.z * toward), 1 / 60, () => {
        const inside = insideTrain();
        if (inside > deepest) {
          deepest = inside;
          deepestIn = insideAnything().what;
        }
      });
      if (deepest > 0.03) ends.push(`${label}: ${deepest.toFixed(2)} m inside it (${deepestIn}), at ${herAt()}; ${whereItIs()}`);
    }
    say(ends.length === 0, `walking into it along the line: at its nose and its tail she is never inside it${ends.length ? ` — ${ends.join('; ')}` : ''}`);
    // And at the other station, the train let go to it and held there — she off to the gate first.
    awayWithHerLine();
    hold(false);
    play(240, STILL_INPUT, 1 / 30, () => {
      const now = red.stoppedAt();
      return now !== null && train.stations[now] !== station;
    });
    const otherAt = red.stoppedAt();
    const other = otherAt === null ? null : (train.stations[otherAt] ?? null);
    if (!other || other === station) say(false, `walking into it standing: it never stood at a second station in 240 s — ${whereItIs()}`);
    else {
      hold(true);
      play(4, STILL_INPUT, 1 / 30);
      walkInAt(other);
    }
    // --- standing on it, and jumping on it: tops of it she fits on ---
    interface Spot extends Stand { readonly what: string; readonly car: number }
    /**
     * Places on the train her body fits standing — beside `stop`'s platform,
     * or anywhere when it is `null` — with `room` over her, at least `inset`
     * metres in from the edge of the top she stands on, all round: up to
     * `perCar` tops a quarter of a metre apart in height on each car, nearest
     * its middle first (the engine's boiler, cab roof and funnel rim; a
     * carriage's floor, seats and rim). A child riding takes the room.
     */
    const spotsAt = (stop: Stop | null, room: number, inset = 0, perCar = 3): Spot[] => {
      route.pointAt(stop?.distance ?? 0, at);
      const acrossX0 = (stop?.standX ?? at.x) - at.x;
      const acrossZ0 = (stop?.standZ ?? at.z) - at.z;
      const across = Math.hypot(acrossX0, acrossZ0) || 1;
      const acrossX = acrossX0 / across;
      const acrossZ = acrossZ0 / across;
      const cars = carsNow();
      const spots: Spot[] = [];
      const tangent = new Vector3();
      const rails = new Vector3();
      for (let car = 0; car < cars.length; car += 1) {
        const half = (car === 0 ? LOCO_LENGTH : CARRIAGE_LENGTH) / 2;
        const centre = route.wrap(cars[car]!);
        route.pointAt(centre, at);
        route.tangentAt(centre, tangent);
        const cx = at.x;
        const cz = at.z;
        const railY = at.y;
        const samples: { along: number; side: number }[] = [];
        for (let along = -half; along <= half + 1e-9; along += 0.1) for (let side = -0.9; side <= 0.9 + 1e-9; side += 0.1) samples.push({ along, side });
        samples.sort((a, b) => Math.hypot(a.along, a.side) - Math.hypot(b.along, b.side));
        const bands = new Set<number>();
        for (const { along, side } of samples) {
          if (bands.size >= perCar) break;
          const x = cx + tangent.x * along + tangent.z * side;
          const z = cz + tangent.z * along - tangent.x * side;
          const top = trainUnder(x, railY, z);
          if (!top) continue;
          route.pointAt(route.distanceNear(x, z), rails);
          const lift = altitudeAt(top.x, top.y, top.z) - altitudeAt(rails.x, rails.y, rails.z);
          const band = Math.round(lift / 0.25);
          if (bands.has(band)) continue;
          let inFromEdge = true;
          for (let b = 0; inFromEdge && inset > 0 && b < 8; b += 1) {
            const bearing = (b / 8) * Math.PI * 2;
            const near = trainUnder(x + Math.cos(bearing) * inset, railY, z + Math.sin(bearing) * inset);
            if (!near || Math.abs(planetRadiusAt(near.x, near.y, near.z) - planetRadiusAt(top.x, top.y, top.z)) > 0.05) inFromEdge = false;
          }
          if (!inFromEdge) continue;
          // Beside the platform: straight off it there, she is on it.
          if (stop && !stop.covers(x + acrossX * 2.2, z + acrossZ * 2.2)) continue;
          // **And on the platform's side of the car**, 0.4 m or more off the
          // line's middle towards it: straight off a rim on the far side is the ballast, and 2.2 m across
          // from it still found the platform's edge, so stepping off onto the
          // platform meant crossing the carriage through its riders' seats. At
          // Sunny Side (#895, seed 5) a child riding there, Kiko, stood in her
          // way across carriage 2, and she could not step off.
          if (stop && (x - cx) * acrossX + (z - cz) * acrossZ < 0.4) continue;
          // Her body let down onto the top from 0.3 m over it along up (never world y: `floorBelow`
          // sweeps along up, and from 0.3 m up world y at 11° her middle came down 6 cm to its side).
          const over = upFor(top.x, top.y, top.z, new Vector3());
          const feet = physics.floorBelow(HER, top.x + over.x * 0.3, top.y + over.y * 0.3, top.z + over.z * 0.3, 0.6, { exclude: herBody.collider });
          if (!feet) continue;
          // **And standing on it** — her feet down on this top, under her middle, not held up off it by
          // something else within her radius. Her body is 1.24 m across: over a carriage's rim by its end
          // the bench back's top corner, 0.28 m higher and 0.46 m to her side, met her first, and she was
          // perched on that corner with her middle over the ballast (#895, seed 5, Sunny Side: in the air
          // for all 20 s, "NOT on it"). A perch on an edge up her side is not a place she stands.
          if ((feet.x - top.x) * over.x + (feet.y - top.y) * over.y + (feet.z - top.z) * over.z > 0.03) continue; // flat-ok: the 3-D offset from the top to her feet, dotted with the local up
          const on = standsOn(physics, feet).collider;
          if (!on || !isTrain(on) || !physics.standsClear(HER, feet.x, feet.y, feet.z, { exclude: herBody.collider }) || roomOver(physics, feet) < room) continue;
          bands.add(band);
          spots.push({ what: `${carNames[car]} (its top ${lift.toFixed(2)} m over the rails)`, car, x: feet.x, y: feet.y, z: feet.z });
        }
      }
      return spots;
    };
    const standings: string[] = [];
    const askedOn: string[] = [];
    /** Who stood where she stepped down, each time she waited to step off again. */
    const waitedFor: string[] = [];
    /** Places a child of the crowd sat down on, between the list and her being put there. */
    const takenSince: string[] = [];
    let stop: Stop = other && other !== station ? other : station;
    const passedBy: string[] = [];
    for (let stops = 0; stops < 2; stops += 1) {
      for (const spot of spotsAt(stop, KID_HEIGHT + 0.1)) {
        hold(true);
        play(1, STILL_INPUT, 1 / 30);
        if (!physics.standsClear(HER, spot.x, spot.y, spot.z, { exclude: herBody.collider })) {
          takenSince.push(`${spot.what} at ${stop.name}`);
          continue;
        }
        // Up on it as a jump from its platform puts her: **let down onto the
        // top by her own body**, from a skin over where the cast stood her —
        // never stood at the cast's answer. The cast (`floorBelow`) stops her
        // a skin off what it meets, and at a point that is not where her body
        // rests: on carriage 2's lantern (the top of its 0.1 m ball, #909's
        // park 5, Bluebell Halt) it stood her 9.41 mm off the ball, 0.59 mm
        // inside the skin her controller keeps, and from inside it the
        // controller's sweep refused every level walk that closed on the ball
        // — she could not step off towards the platform at all. Landed there
        // by her own body she rests 10.005 mm off it and walks straight off.
        const overSpot = upFor(spot.x, spot.y, spot.z, new Vector3()).multiplyScalar(herBody.rules.skin);
        player.position.set(spot.x + overSpot.x, spot.y + overSpot.y, spot.z + overSpot.z);
        player.launch(0);
        play(0.5);
        hold(false);
        const onIt = upOnIt();
        const standFrom = red.noseDistance();
        play(20, STILL_INPUT, 1 / 30);
        const stood = route.forwardGap(standFrom, red.noseDistance());
        askedOn.push(`${spot.what} at ${stop.name}`);
        if (!onIt || stood > 0.01) standings.push(`${spot.what} at ${stop.name}: ${onIt ? '' : `she was NOT on it (at ${herAt()}), `}it moved ${stood.toFixed(2)} m in 20 s`);
        // Held again while she steps off, so it waits for the next place.
        hold(true);
        route.pointAt(stop.distance, at);
        // **And when someone stands where she steps down, she waits for them**
        // and steps off again, up to three times a second apart: a child of the
        // crowd boarding beside her carriage stood on the platform's edge just
        // below her for a second (#895, seed 5, Sunny Side: Kiko, gone 0.5 s
        // after her walk), and she is a child stepping off a train, not a
        // battering ram. Who she waited for is in the line.
        let offIt = false;
        for (let tries = 0; tries < 3 && !offIt; tries += 1) {
          if (tries > 0) {
            waitedFor.push(`${spot.what} at ${stop.name}: ${roundHerNow()}`);
            play(1, STILL_INPUT, 1 / 30);
          }
          play(1.2, walkAlong(camera, stop.standX - at.x, stop.standZ - at.z));
          play(0.5);
          offIt = !upOnIt() && sideOf(player.position, stop) > CARRIAGE_BODY_HALF_WIDTH + PLAYER_RADIUS - 0.05;
        }
        if (!offIt) standings.push(`${spot.what} at ${stop.name}: she could NOT step off onto the platform (at ${herAt()}, ${sideOf(player.position, stop).toFixed(2)} m on the platform's side of the line, round her: ${roundHerNow()}; ${inHerWay(stop.standX - player.position.x, stop.standZ - player.position.z)})`);
      }
      if (askedOn.some((s) => s.includes(stop.name))) break;
      passedBy.push(stop.name);
      // Nowhere at this stop: on to the next, and look there.
      teleportToStand(stop);
      hold(false);
      play(60, STILL_INPUT, 1 / 30, () => red.stoppedAt() === null);
      play(240, STILL_INPUT, 1 / 30, () => red.stoppedAt() !== null);
      const next = red.stoppedAt() === null ? null : (train.stations[red.stoppedAt()!] ?? null);
      if (!next) break;
      stop = next;
      hold(true);
      play(4, STILL_INPUT, 1 / 30);
    }
    // --- riders are solid: she is never inside a child riding, nor pushed by one ---
    // "The player is not a ghost", for a child riding: each child's own body
    // (`NpcCharacter`'s moving capsule) sits in the seat, solid to her as the
    // carriage is. At a car beside the platform with a child riding in it, she
    // walks at the child from the platform, along the car pressed into its
    // side and back; hops at the child; hops along the train's top from the
    // next carriage; is dropped onto the car's middle from as low over it as
    // her body is clear, and hops at the child from wherever that left her.
    // Every frame her body's surface stays a skin clear of every child's
    // riding, and no shove from the crowd's push-apart reaches her while only
    // riders are near her (`Player.nudge`, watched).
    {
      const SKIN = 0.02;
      const seatCar = (character: NpcCharacter): number => {
        const seat = (character.driver as { trainSeat?: number | null }).trainSeat;
        return seat === null || seat === undefined ? -1 : Math.floor(seat / 2) + 1;
      };
      // A child's solid is her body (`NpcCharacter.body`, a `CrowdBody` over a `CharacterBody`, #891) — not the `solid` the crowd had before it.
      const riderSolid = (character: NpcCharacter): Collider | null => (character.body.enabled ? character.body.body.collider : null);
      /** The distance between her body's surface and the nearest child riding's, metres: negative is inside. */
      const nearestRider = (): { gap: number; who: string } => {
        let gap = Infinity;
        let who = 'nobody';
        for (const character of world.npcs.all) {
          if (!onTheTrain(character)) continue;
          const solid = riderSolid(character);
          const contact = solid ? herBody.collider.contactCollider(solid, 10) : null;
          const d = contact ? contact.distance : Infinity;
          if (d < gap) {
            gap = d;
            who = character.name;
          }
        }
        return { gap, who };
      };
      const herNudge = player.nudge;
      let watching = false;
      let shoves = 0;
      let walkingShoves = 0;
      let worstShove = '';
      let worstShoveBy = 0;
      player.nudge = (dx: number, dz: number, fromASeat?: boolean): void => {
        const p = player.position;
        if (watching && !world.npcs.all.some((character) => !onTheTrain(character) && Math.hypot(character.position.x - p.x, character.position.z - p.z) < PLAYER_SEPARATION + 0.05)) {
          shoves += 1;
          if (!player.isStandingStill) walkingShoves += 1;
          const by = Math.hypot(dx, dz);
          if (by > worstShoveBy) {
            worstShoveBy = by;
            const { gap, who } = nearestRider();
            worstShove = `${by.toFixed(3)} m at ${herAt()}, ${gap.toFixed(2)} m from ${who}${player.isStandingStill ? ', standing' : ', walking'}`;
          }
        }
        herNudge.call(player, dx, dz, fromASeat);
      };
      let asked = '';
      let frames = 0;
      let closest = Infinity;
      const walks: string[] = [];
      const walk = (what: string, seconds: number, input: unknown): void => {
        let nearest = Infinity;
        let nearestAt = '';
        play(seconds, input, 1 / 60, () => {
          frames += 1;
          const { gap, who } = nearestRider();
          if (gap < nearest) {
            nearest = gap;
            nearestAt = `${gap.toFixed(3)} m from ${who} at ${herAt()}`;
          }
        });
        closest = Math.min(closest, nearest);
        walks.push(`${what} ${nearestAt || 'NOT MEASURED'}`);
      };
      /** The stick held along `(dx, dz)` with a jump each time she lands. */
      const hopAlong = (dx: number, dz: number): typeof STILL_INPUT => ({ ...walkAlong(camera, dx, dz), justPressed: (key: string) => key === 'jump' && !player.isAirborne, isDown: (key: string) => key === 'jump' });
      /** Her feet as low over `(x, z)` as her body is clear, from `from` up — where a jump that came down there was. */
      const clearOver = (x: number, from: number, z: number): Stand | null => {
        for (let lift = 0.05; lift < 5; lift += 0.1) {
          const up = upFor(x, from, z, new Vector3());
          const s = { x: x + up.x * lift, y: from + up.y * lift, z: z + up.z * lift };
          if (physics.standsClear(HER, s.x, s.y, s.z, { exclude: herBody.collider })) return s;
        }
        return null;
      };
      let dropped = '';
      let at13: Stop | null = stop;
      for (let stops = 0; stops < 3 && !asked && at13; stops += 1) {
        const here: Stop = at13;
        const cars = carsNow();
        for (let car = 1; car < cars.length && !asked; car += 1) {
          const rider = world.npcs.all.find((character) => onTheTrain(character) && seatCar(character) === car);
          if (!rider) continue;
          const centre = route.wrap(cars[car]!);
          route.pointAt(centre, at);
          const lineX = at.x;
          const lineY = at.y;
          const lineZ = at.z;
          route.tangentAt(centre, at);
          const tx = at.x;
          const tz = at.z;
          const towards = Math.sign(tz * (here.standX - lineX) - tx * (here.standZ - lineZ)) || 1;
          const outX = tz * towards;
          const outZ = -tx * towards;
          const rx = rider.position.x;
          const rz = rider.position.z;
          const fromX = rx + outX * 2.6;
          const fromZ = rz + outZ * 2.6;
          if (!here.covers(fromX, fromZ)) continue;
          asked = `${rider.name} riding in ${carNames[car]} at ${here.name}`;
          hold(true);
          const fromY = floorAt(fromX, fromZ, terrainHeight(fromX, fromZ) + 1.5);
          player.teleportTo(fromX, fromY, fromZ);
          play(0.3);
          watching = true;
          walk('at the child from the platform:', 2.5, walkAlong(camera, -outX, -outZ));
          walk('along the car, pressed into its side:', 1.5, walkAlong(camera, tx - outX * 0.5, tz - outZ * 0.5));
          walk('back along it:', 3, walkAlong(camera, -tx - outX * 0.5, -tz - outZ * 0.5));
          player.teleportTo(fromX, fromY, fromZ);
          play(0.3);
          walk('hopping at the child from the platform:', 2.5, hopAlong(-outX, -outZ));
          // Up on the train: along its top at the child from the next carriage, where nobody rides in that one.
          const next = [car - 1, car + 1].find((o) => o >= 1 && o < cars.length && !world.npcs.all.some((character) => onTheTrain(character) && seatCar(character) === o));
          const nextAt = next === undefined ? null : (() => {
            route.pointAt(route.wrap(cars[next]!), at);
            const top = trainUnder(at.x, at.y, at.z);
            return top ? clearOver(top.x, top.y, top.z) : null;
          })();
          if (!nextAt) walks.push(`along the top from the next carriage: NOT ASKED, ${next === undefined ? 'a child rides in each beside it' : 'no room for her over its middle'}`);
          else {
            player.position.set(nextAt.x, nextAt.y, nextAt.z);
            player.launch(0);
            play(0.5);
            const along = Math.sign((rx - nextAt.x) * tx + (rz - nextAt.z) * tz) || 1;
            walk(`hopping along the top from ${carNames[next!]}'s middle:`, 3, hopAlong(tx * along, tz * along));
          }
          // Dropped onto its middle from as low as her body is clear over it, and let go.
          const middle = trainUnder(lineX, lineY, lineZ);
          const over = middle ? clearOver(middle.x, middle.y, middle.z) : null;
          if (!over) dropped = 'dropped onto its middle: NOT ASKED, no room for her anywhere over it';
          else {
            player.position.set(over.x, over.y, over.z);
            player.launch(0);
            walk(`dropped onto its middle from ${(over.y - (middle?.y ?? over.y)).toFixed(2)} m over it:`, 3, STILL_INPUT);
            dropped = `dropped onto its middle, she came to rest ${upOnIt() ? 'up on the train' : 'off it'} at ${herAt()}`;
            // And at the child from wherever that left her.
            walk('hopping at the child from where the drop left her:', 2, hopAlong(rx - player.position.x, rz - player.position.z));
          }
          watching = false;
        }
        if (asked) break;
        // No child riding beside this platform: on to the next stop, and look there.
        teleportToStand(here);
        hold(false);
        play(60, STILL_INPUT, 1 / 30, () => red.stoppedAt() === null);
        play(240, STILL_INPUT, 1 / 30, () => red.stoppedAt() !== null);
        at13 = red.stoppedAt() === null ? null : (train.stations[red.stoppedAt()!] ?? null);
        if (at13) {
          hold(true);
          play(4, STILL_INPUT, 1 / 30);
        }
      }
      player.nudge = herNudge;
      if (!asked) note('clause 13: no child rode in a car beside a platform at the three stops asked, so riders are solid asserted nothing on this seed');
      say(!asked || closest >= -SKIN, `riders are solid: ${asked || 'NO CHILD RIDING beside a platform, so nothing asked'}${asked ? ` — her body's surface and theirs never nearer than −${SKIN} m (inside), over ${frames} frames: the nearest she came ${walks.join('; ')}; ${dropped}` : ''}`);
      say(!asked || shoves === 0, `a child riding never pushes her: ${asked ? `${shoves} shoves from the crowd's push-apart with only riders near her, over all of that, ${walkingShoves} of them while she was walking` : 'NO CHILD RIDING, so nothing asked'}${worstShove ? `, the worst ${worstShove}` : ''}`);
    }
    // Nobody left holding it, her line with her at the gate: it goes on.
    hold(false);
    awayWithHerLine();
    const leftFrom = red.noseDistance();
    play(20, STILL_INPUT, 1 / 30);
    const leftBy = route.forwardGap(leftFrom, red.noseDistance());
    const onCarriage = askedOn.some((s) => s.startsWith('carriage'));
    const passed = passedBy.length ? ` (nowhere at ${passedBy.join(', ')})` : '';
    if (!askedOn.some((s) => s.startsWith('the engine'))) note('clause 13: nowhere on the engine had room for her beside a platform at either stop asked, so standing on it at a platform was asked of the carriages only (jumping on it, below, asks the engine out on the loop)');
    say(onCarriage && standings.length === 0 && leftBy > 2, `standing on it: ${askedOn.length} places on it she fits — ${askedOn.join('; ') || 'NONE'}${passed} — it waits 20 s at every one and she steps off onto the platform${onCarriage ? '' : ' (NO CARRIAGE ASKED)'}${takenSince.length ? ` (${takenSince.length} taken by a child riding there by the time she was put up: ${takenSince.join('; ')})` : ''}, and with her gone it went on ${leftBy.toFixed(1)} m in 20 s${waitedFor.length ? ` (she waited to step off ${waitedFor.length} time(s), round her: ${waitedFor.join('; ')})` : ''}${standings.length ? ` — ${standings.join('; ')}` : ''}`);
    // --- jumping on it, out on the loop: room over every top for a whole jump ---
    {
      const lineDir = new Vector3();
      /** Clear of every platform beside the line and every bridge over it, along the whole train, and moving. */
      const openLine = (): boolean => {
        for (let k = -2; k <= span + 4; k += 1) {
          const along = route.wrap(red.noseDistance() - k);
          route.pointAt(along, at);
          route.tangentAt(along, lineDir);
          for (const side of [-2.2, 0, 2.2]) {
            const x = at.x + lineDir.z * side;
            const z = at.z - lineDir.x * side;
            if (train.stations.some((s) => s.covers(x, z)) || train.bridges.some((b) => b.covers(x, z))) return false;
          }
        }
        return red.runningSpeed > 0.5;
      };
      herLineOut(false);
      const jumpings: string[] = [];
      const askedJumps: string[] = [];
      let highestFeet = 0;
      // **Stopped where the engine has room over it for her jump**, not wherever it first ran clear of the stations
      // and bridges: a tree's crown or a ride over the line there leaves no top of the engine with a jump's headroom,
      // and the engine is then never asked. Where it stopped was the end of everything the check had driven before
      // this clause, so any change upstream moved it (11 Dec 2026: a clause 9 edit stopped it under something, and
      // 'NOTHING ON THE ENGINE ASKED' went red with nothing about the train changed). Held and let go again, on to the
      // next clear stretch, up to five times; how many were passed over is printed.
      // Each top asked at least 5 cm in from its edge (Jim, 6 Dec 2026, on #842): whether she lands on a top, not on its exact edge.
      const jumpRoom = KID_HEIGHT + JUMP_APEX_HEIGHT + 0.1;
      let spots: Spot[] = [];
      let passedOver = 0;
      let ranClear = false;
      for (;;) {
        play(240, STILL_INPUT, 1 / 30, openLine);
        if (!openLine()) break;
        ranClear = true;
        hold(true);
        play(4, STILL_INPUT, 1 / 30);
        spots = spotsAt(null, jumpRoom, 0.05);
        if (spots.some((spot) => spot.what.startsWith('the engine')) || passedOver >= 5) break;
        passedOver += 1;
        hold(false);
        play(20, STILL_INPUT, 1 / 30);
      }
      note(`clause 13, jumping on it: ${passedOver} clear stretch(es) of the loop passed over with no top of the engine having room for her jump`);
      if (!ranClear) say(false, `jumping on it: it never ran clear of every station and bridge in 240 s — ${whereItIs()}`);
      else {
        for (const spot of spots) {
          hold(true);
          play(0.5, STILL_INPUT, 1 / 30);
          player.position.set(spot.x, spot.y, spot.z);
          player.launch(0);
          play(0.5);
          hold(false);
          const onIt = upOnIt();
          const jumping = { ...STILL_INPUT, justPressed: (key: string) => key === 'jump' && !player.isAirborne };
          const jumpFrom = red.noseDistance();
          let jumps = 0;
          let wasUp = false;
          let feet = 0;
          let inside = 0;
          const rails = new Vector3();
          play(12, jumping, 1 / 60, () => {
            if (player.isAirborne && !wasUp) jumps += 1;
            wasUp = player.isAirborne;
            route.pointAt(route.distanceNear(player.position.x, player.position.z), rails);
            feet = Math.max(feet, altitudeAt(player.position.x, player.position.y, player.position.z) - altitudeAt(rails.x, rails.y, rails.z));
            inside = Math.max(inside, insideTrain());
          });
          play(1);
          const jumped = route.forwardGap(jumpFrom, red.noseDistance());
          highestFeet = Math.max(highestFeet, feet);
          askedJumps.push(spot.what);
          if (!onIt || jumps < 5 || jumped > 0.01 || inside > 0.03) jumpings.push(`${spot.what}: ${onIt ? '' : 'she was NOT on it; '}${jumps} jumps, her feet up to ${feet.toFixed(2)} m over the rails, ${inside.toFixed(2)} m inside it at the deepest, it moved ${jumped.toFixed(2)} m in 12 s`);
        }
        hold(false);
        awayWithHerLine();
        const onEngineTop = askedJumps.some((what) => what.startsWith('the engine'));
        const onCarriageTop = askedJumps.some((what) => what.startsWith('carriage'));
        say(
          onEngineTop && jumpings.length === 0 && highestFeet > 2.1,
          `jumping on it: out on the loop, her line in her backpack so nothing but her holds it, at ${askedJumps.length} tops she fits on — ${askedJumps.join('; ') || 'NONE'} — a jump each time she lands for 12 s, her feet up to ${highestFeet.toFixed(2)} m over the rails: it never moves and she is never inside it${onEngineTop ? '' : ' (NOTHING ON THE ENGINE ASKED)'}${onCarriageTop ? '' : ' (no carriage free of riders this time: the engine only)'}${jumpings.length ? ` — ${jumpings.join('; ')}` : ''}`,
        );
      }
      herLineOut(true);
    }
  }
  // --- walking into it moving: from a platform as it pulls in ---
  {
    const coming = train.stations.find((s) => s.index !== red.stoppedAt()) ?? null;
    if (!coming) say(false, 'walking into it moving: no other station to meet it at');
    else {
      teleportToStand(coming);
      play(0.5);
      // Until its engine has passed her, its carriages coming by her, still moving.
      let movingBy = false;
      play(240, STILL_INPUT, 1 / 30, () => (movingBy = route.forwardGap(coming.distance, red.noseDistance()) < route.length / 2 && route.forwardGap(coming.distance, red.noseDistance()) > 2 && red.runningSpeed > 0.3));
      route.pointAt(coming.distance, at);
      let deepest = 0;
      let through = '';
      let slidPast = 0;
      let lastNose = red.noseDistance();
      let wentOver = false;
      play(6, walkAlong(camera, at.x - coming.standX, at.z - coming.standZ), 1 / 60, () => {
        deepest = Math.max(deepest, insideTrain());
        const her = route.distanceNear(player.position.x, player.position.z);
        const alongside = route.forwardGap(route.wrap(red.noseDistance() - span), her) <= span;
        // Up on it on the way (a step from this platform) is over it, not through it.
        if (upOnIt()) wentOver = true;
        if (!wentOver && !through && alongside && downOnTrack(player.position) && sideOf(player.position, coming) < 0) {
          through = `at ${herAt()}, ${lineGap(player.position).toFixed(2)} m off its middle, ${route.forwardGap(her, red.noseDistance()).toFixed(2)} m behind its nose, its speed ${red.runningSpeed.toFixed(2)}`;
        }
        const moved = route.forwardGap(lastNose, red.noseDistance());
        lastNose = red.noseDistance();
        if (moved > 1e-4 && lineGap(player.position) < CARRIAGE_BODY_HALF_WIDTH + PLAYER_RADIUS + 0.05) slidPast += moved;
      });
      // Against its side as it slides by, she is in contact — a frame's walk
      // into it and a frame of its travel at the deepest — and never through it.
      const CONTACT = (PLAYER_MAX_SPEED + 4) / 60;
      say(movingBy && deepest <= CONTACT && !through, `walking into it moving: from ${coming.name} as its carriages come by her${movingBy ? '' : ' (it never came by moving — NOTHING ASKED)'}, she is never inside it beyond contact (${deepest.toFixed(2)} m at the deepest, ${CONTACT.toFixed(2)} allowed) and never through it; it slid ${slidPast.toFixed(2)} m past her side${wentOver ? ', and she stepped up onto it' : ''}${through ? ` — THROUGH it ${through}` : ''}`);
      awayWithHerLine();
      teleportToStand(coming);
      play(15, STILL_INPUT, 1 / 30);
    }
  }
  // --- put down beside it, and dropped into a slot beside it ---
  // `lateral` metres square off the line at `d` round it, on the side away
  // from the platform of the station it stands at. Square to the line, not
  // along the way to the platform: the two are the same only where the line
  // is straight, and seed 5's Bluebell Halt stands on a 14.5 m radius curve,
  // where "away from the platform" from carriage 3 ran mostly *along* the
  // line — the "slot beyond carriage 3" was 0.40 m off the line's middle,
  // over the carriage itself, not beside it.
  const farSide = (station: { standX: number; standZ: number }, d: number, lateral: number, target: Vector3): Vector3 => {
    route.pointAt(route.wrap(d), target);
    const tangent = route.tangentAt(route.wrap(d), new Vector3());
    const across = Math.hypot(tangent.x, tangent.z) || 1;
    let nx = tangent.z / across;
    let nz = -tangent.x / across;
    if ((station.standX - target.x) * nx + (station.standZ - target.z) * nz > 0) {
      nx = -nx;
      nz = -nz;
    }
    return target.set(target.x + nx * lateral, target.y, target.z + nz * lateral);
  };
  play(240, STILL_INPUT, 1 / 30, () => red.stoppedAt() !== null);
  const standing = red.stoppedAt() === null ? null : (train.stations[red.stoppedAt()!] ?? null);
  if (!standing) say(false, `put down beside it: it never stood at a station again — ${whereItIs()}`);
  else {
    hold(true);
    play(4, STILL_INPUT, 1 / 30);
    const nose = red.noseDistance();
    const centres = [0, 1, 2].map((i) => nose - LOCO_LENGTH / 2 - (LOCO_LENGTH / 2 + CAR_GAP + CARRIAGE_LENGTH / 2 + i * (CARRIAGE_LENGTH + CAR_GAP)));
    const gaps = [nose - LOCO_LENGTH - CAR_GAP / 2, ...[0, 1].map((i) => nose - LOCO_LENGTH - CAR_GAP - (i + 1) * CARRIAGE_LENGTH - i * CAR_GAP - CAR_GAP / 2)];
    const far = (d: number, lateral: number): Vector3 => farSide(standing, d, lateral, new Vector3());
    const exits = [
      ...centres.map((d) => ({ what: `inside the carriage ${route.wrap(d).toFixed(1)} m round`, at: far(d, 0) })),
      ...centres.map((d) => ({ what: `in the slot beyond the carriage ${route.wrap(d).toFixed(1)} m round`, at: far(d, 1.3) })),
      ...gaps.map((d) => ({ what: `between two cars ${route.wrap(d).toFixed(1)} m round`, at: far(d, 0) })),
    ];
    // `put-down-in-train`: the rule asked as a plain placement, nowhere else.
    const ownPutDown = (Player.prototype as unknown as { putDown: unknown }).putDown;
    if (PROVE === 'put-down-in-train') {
      (Player.prototype as unknown as { putDown: (exit: { x: number; y: number; z: number }) => unknown }).putDown = function (this: { lastPutDown: unknown }, exit) {
        const spot = { x: exit.x, y: exit.y, z: exit.z, floor: exit.y, moved: 0, found: true };
        this.lastPutDown = spot;
        return spot;
      };
    }
    const badPuts: string[] = [];
    for (const exit of exits) {
      const x = exit.at.x;
      const z = exit.at.z;
      player.endRide({ x, y: terrainHeight(x, z), z });
      // The spot the rule chose, as chosen, and a second later.
      const putAt = insideAnything();
      play(1);
      const later = insideAnything();
      if (putAt.depth > 0.03) badPuts.push(`${exit.what}: put down ${putAt.depth.toFixed(2)} m inside ${putAt.what}, at ${herAt()}`);
      else if (later.depth > 0.03) badPuts.push(`${exit.what}: a second later ${later.depth.toFixed(2)} m inside ${later.what}, at ${herAt()}`);
    }
    (Player.prototype as unknown as { putDown: unknown }).putDown = ownPutDown;
    say(badPuts.length === 0, `put down beside it: ${exits.length} exits asked inside it, in the slot beyond it and between its cars at ${standing.name} — none puts her inside anything, as put down or a second later${badPuts.length ? ` — ${badPuts.join('; ')}` : ''}`);
    hold(false);
    awayWithHerLine();
    const badDrops: string[] = [];
    herLineOut(false);
    const fromNose = [
      ...[0, 1, 2].map((i) => ({ what: `the slot beyond carriage ${i + 1}`, back: LOCO_LENGTH + CAR_GAP + CARRIAGE_LENGTH / 2 + i * (CARRIAGE_LENGTH + CAR_GAP), lateral: 1.3 })),
      { what: 'the gap between the engine and carriage 1', back: LOCO_LENGTH + CAR_GAP / 2, lateral: 0 },
      ...[0, 1].map((i) => ({ what: `the gap between carriages ${i + 1} and ${i + 2}`, back: LOCO_LENGTH + CAR_GAP + (i + 1) * CARRIAGE_LENGTH + i * CAR_GAP + CAR_GAP / 2, lateral: 0 })),
    ];
    const lineDirOf = new Vector3();
    let dropsAsked = 0;
    for (const drop of fromNose) {
      play(240, STILL_INPUT, 1 / 30, () => red.stoppedAt() !== null && red.runningSpeed === 0);
      // Through its dwell held by a child ahead of it, so that once she is
      // dropped nothing but her holds it: it would leave this instant, and
      // must not while she is beside it (PR #722's review).
      hold(true);
      play(DWELL_SECONDS + 1, STILL_INPUT, 1 / 30);
      hold(false);
      const here = red.stoppedAt() === null ? null : (train.stations[red.stoppedAt()!] ?? null);
      if (!here) {
        badDrops.push(`${drop.what}: the train never stood at a station to drop her beside — ${whereItIs()}`);
        continue;
      }
      dropsAsked += 1;
      const d = route.wrap(red.noseDistance() - drop.back);
      route.tangentAt(d, lineDirOf);
      const { x, z } = farSide(here, d, drop.lateral, at);
      // Dropped from as low over the spot as her body is clear, a metre over the ground at the least: a jump that came down there.
      let from: Stand | null = null;
      for (let lift = 1.2; lift < 6 && !from; lift += 0.1) {
        const y = terrainHeight(x, z) + lift;
        if (physics.standsClear(HER, x, y, z, { exclude: herBody.collider })) from = { x, y, z };
      }
      if (!from) {
        badDrops.push(`${drop.what} at ${here.name}: nowhere over (${x.toFixed(2)}, ${z.toFixed(2)}) her body is clear to drop from`);
        continue;
      }
      player.position.set(from.x, from.y, from.z);
      player.launch(0);
      let lastNose = red.noseDistance();
      let movedBeside = 0;
      let movedFirst = '';
      let deepest = { depth: 0, what: 'nothing' };
      let landedIn = -1;
      let t = 0;
      // The whole ten seconds: the train is asked all the while.
      play(10, STILL_INPUT, 1 / 60, () => {
        t += 1 / 60;
        const inside = insideAnything();
        if (inside.depth > deepest.depth) deepest = inside;
        if (landedIn < 0 && !player.isAirborne) landedIn = t;
        // Beside it — between its nose and its tail, on the line — it must stand.
        const moved = route.forwardGap(lastNose, red.noseDistance());
        lastNose = red.noseDistance();
        const her = route.distanceNear(player.position.x, player.position.z);
        const beside = route.forwardGap(route.wrap(red.noseDistance() - span), her) <= span + PLAYER_RADIUS;
        const stands = player.feetSurfaceAt(new Vector3());
        if (moved > 1e-4 && beside && (upOnIt() || train.downOnTheLine(stands.x, stands.y, stands.z, PLAYER_RADIUS))) {
          if (!movedFirst) movedFirst = `${t.toFixed(2)} s: she at ${herAt()}, standing at ${at3(stands)}; ${whereItIs()}`;
          movedBeside += moved;
        }
      });
      // And she walks out of it: along the line either way, or straight off it either side.
      const rested = player.position.clone();
      let walkedOut = 0;
      for (const [dx, dz] of [[lineDirOf.x, lineDirOf.z], [-lineDirOf.x, -lineDirOf.z], [lineDirOf.z, -lineDirOf.x], [-lineDirOf.z, lineDirOf.x]] as const) {
        player.position.copy(rested);
        player.launch(0);
        play(0.3);
        const before = player.position.clone();
        play(2, walkAlong(camera, dx, dz));
        walkedOut = Math.max(walkedOut, Math.hypot(player.position.x - before.x, player.position.z - before.z));
        if (walkedOut >= 1) break;
      }
      const where = `${drop.what} at ${here.name} (/spawn?pos=${x.toFixed(2)},${z.toFixed(2)}&seed=${seed}), dropped from ${altitudeAt(from.x, from.y, from.z).toFixed(2)} m`;
      if (deepest.depth > 0.03) badDrops.push(`${where}: ${deepest.depth.toFixed(2)} m inside ${deepest.what}`);
      else if (landedIn < 0 && walkedOut < 1) badDrops.push(`${where}: never on her feet in 10 s, resting at ${at3(rested)}, and a walk of 2 s from there takes her ${walkedOut.toFixed(2)} m`);
      // Held in the air between the fence and the carriage, and free the moment
      // she walks: not a trap, and nobody has got her in there by playing
      // (#1157, coordinator's ruling, 26 Dec 2026). Said on every run.
      else if (landedIn < 0) note(`clause 13, #1157: ${where}: never on her feet in 10 s, resting at ${at3(rested)}, but a walk of 2 s from there takes her ${walkedOut.toFixed(2)} m out — NOT failed`);
      else if (movedBeside > 0.01) badDrops.push(`${where}: the train moved ${movedBeside.toFixed(2)} m while she was beside it (first at ${movedFirst})`);
      else if (walkedOut < 1) badDrops.push(`${where}: from ${at3(rested)} no walk of 2 s either way along the line or off it took her a metre (${walkedOut.toFixed(2)} m at the most; round her at the end of the last walk: ${roundHerNow()})`);
      awayWithHerLine();
    }
    herLineOut(true);
    say(dropsAsked === fromNose.length && badDrops.length === 0, `dropped into a slot beside it, her line in her backpack: ${dropsAsked} of ${fromNose.length} drops — the far side of every carriage and the gaps between its cars — each once its dwell is over, with nothing but her to hold it: never inside anything, on her feet or free to walk (#1157), walking a metre out of it in 2 s, and the train standing all the while she is beside it${badDrops.length ? ` — ${badDrops.join('; ')}` : ''}`);
  }
  // --- under a station's canopy: everything she wears fits, and hopping she hops ---
  {
    const canopies = ofKind('station canopy').map((c) => c.collider!);
    const _upHat = new Vector3();
    if (PROVE === 'low-canopy') {
      // Every station canopy 1.2 m lower along up than it was built — a roof derived 1.2 m too low for the
      // tallest hat. (It was "a slab under every canopy, 2.5 m over the platform": the clause looks down from
      // the canopy to what is under it, so the slab became "what is under it", her feet were sought on top
      // of the slab, no body stood clear there, and the proof stayed green over a hat through a roof.)
      for (const canopy of canopies) {
        const t = canopy.translation();
        upFor(t.x, t.y, t.z, _upHat);
        canopy.setTranslation({ x: t.x - _upHat.x * 1.2, y: t.y - _upHat.y * 1.2, z: t.z - _upHat.z * 1.2 });
      }
      physics.stepWorld();
    }
    const hatsThrough: string[] = [];
    const hatSamples = { platform: 0, top: 0, tightest: Infinity, tightestOnTop: Infinity, onTrain: 0 };
    /** Her feet at a place under the canopy that takes up `e`: is there room over them for the tallest hat? */
    const stoodUnder = (e: { readonly x: number; readonly z: number }, feet: Stand, on: string | undefined): void => {
      const headroom = roomOver(physics, feet);
      if (!Number.isFinite(headroom)) return;
      const onTop = on !== 'station platform';
      if (onTop) hatSamples.top += 1;
      else hatSamples.platform += 1;
      if (onTop) hatSamples.tightestOnTop = Math.min(hatSamples.tightestOnTop, headroom);
      hatSamples.tightest = Math.min(hatSamples.tightest, headroom);
      if (headroom < TALLEST_CHILD_HEIGHT && hatsThrough.length < 4) hatsThrough.push(`under the station canopy at (${e.x.toFixed(1)}, ${e.z.toFixed(1)}), at /spawn?pos=${feet.x.toFixed(2)},${feet.y.toFixed(2)},${feet.z.toFixed(2)}&seed=${seed}, feet on ${on}: ${headroom.toFixed(2)} m of room against the tallest child's ${TALLEST_CHILD_HEIGHT.toFixed(2)}`);
    };
    // And along the top of each bench, on purpose: of a bench she stands only on
    // its back, 0.1 m thick, between the canopy's posts, and it is under the
    // canopy along its own up, not straight down. Whether the grid below met it
    // was luck: 0 places on seed 5 once the hills had moved it (30 Dec 2026).
    for (const { collider } of ofKind('station bench')) {
      const half = (collider! as unknown as { halfExtents(): { x: number; y: number; z: number } }).halfExtents();
      const at = collider!.translation();
      const turn = collider!.rotation();
      upFor(at.x, at.y, at.z, _upHat);
      for (let along = -half.z; along <= half.z; along += 0.1) {
        const top = new Vector3(0, half.y, along).applyQuaternion(_yawQ.set(turn.x, turn.y, turn.z, turn.w)).add(at).addScaledVector(_upHat, 0.05);
        const feet = physics.floorBelow(HER, top.x, top.y, top.z, 0.3, { people: false });
        if (feet && physics.standsClear(HER, feet.x, feet.y, feet.z, { people: false })) stoodUnder(at, feet, 'station bench');
      }
    }
    for (const canopy of canopies) {
      const e = extentOf(canopy);
      for (let x = e.minX; x <= e.maxX; x += 0.2) {
        for (let z = e.minZ; z <= e.maxZ; z += 0.2) {
          // Under the canopy itself: the first thing straight down from over it is it.
          const roof = physics.groundBelow(x, e.maxY + 1, z, e.maxY - e.minY + 2);
          if (!roof || roof.collider !== canopy) continue;
          // What is under it, past it: the platform, its bench, or the train standing there.
          upFor(x, roof.y, z, _upHat);
          const under = physics.groundBelow(x, roof.y - _upHat.y * 0.02, z, 8, { exclude: canopy });
          if (!under) continue;
          if (isTrain(under.collider)) {
            hatSamples.onTrain += 1;
            continue;
          }
          // Where her feet can be: her body standing clear there.
          const feet = physics.floorBelow(HER, under.x, under.y + 0.05, under.z, 0.3, { people: false });
          if (!feet || !physics.standsClear(HER, feet.x, feet.y, feet.z, { people: false })) continue;
          stoodUnder(e, feet, physics.infoOf(under.collider)?.what);
        }
      }
    }
    if (hatSamples.onTrain > 0) note(`clause 13: ${hatSamples.onTrain} places under a station canopy were up on the train standing there, and are not in "nothing she wears goes through a canopy": the train moves on (PR #742 lists it as a gap)`);
    say(
      hatSamples.platform > 0 && hatSamples.top > 0 && hatsThrough.length === 0,
      `nothing she wears goes through a station's canopy: under every one (${canopies.length}), ${hatSamples.platform} places her body stands on the platform and ${hatSamples.top} on something on it, the tallest child the park builds (${TALLEST_CHILD_HEIGHT.toFixed(2)} m, hat and hair) fits under its underside — the least room ${hatSamples.tightest.toFixed(2)} m, on something on the platform ${hatSamples.tightestOnTop.toFixed(2)} m${hatSamples.top ? '' : ' (NOTHING ON THE PLATFORM SAMPLED)'}${hatsThrough.length ? ` — ${hatsThrough.join('; ')}` : ''}`,
    );

    // Hopping under a canopy: a jump each time she lands, capped by it — she
    // hops on, and her head never goes through it. Under every station's
    // canopy where it caps her jump, and under one as low as Sunny Side's
    // once was over its bench, 0.07 m over her head, on open ground by the
    // gate — this check's own, for the stations' are tall enough now for
    // every hat.
    const low = clearPatch(ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z - 4, 2, 20, theParkRun.inSpace);
    const lowCanopy = low ? addBlock("check:solids' own canopy 0.07 m over her head", low.x, low.z, 1.5, 1.5, KID_HEIGHT + 0.07, KID_HEIGHT + 0.27) : null;
    const hopUnder: { name: string; collider: Collider }[] = [...canopies.map((c) => ({ name: `the station canopy at (${extentOf(c).x.toFixed(1)}, ${extentOf(c).z.toFixed(1)})`, collider: c })), ...(lowCanopy ? [{ name: "a canopy 0.07 m over her head by the gate (this check's own)", collider: lowCanopy }] : [])];
    const hops: string[] = [];
    let askedHere = 0;
    // Her line in her backpack: pets are solid to her (#891), and a pet at her feet is a thing she lands on
    // and is shoved by — this asks what the CANOPY does to her hop.
    herLineOut(false);
    for (const { name, collider } of hopUnder) {
      const e = extentOf(collider);
      // The lowest room over her under it, where her body stands clear and it caps her jump.
      let found: (Stand & { room: number }) | null = null;
      for (let x = e.minX; x <= e.maxX; x += 0.2) {
        for (let z = e.minZ; z <= e.maxZ; z += 0.2) {
          const roof = physics.groundBelow(x, e.maxY + 1, z, e.maxY - e.minY + 2);
          if (!roof || roof.collider !== collider) continue;
          // Where her feet can be under it: what is straight under the roof there, and her body let down onto it
          // from 5 cm over (as the canopy clause above finds hers). It was dropped from "the roof's TOP less her
          // height less 7 cm", which is the roof's underside only for a roof of no thickness: under the check's own
          // slab (0.2 m thick, 0.07 m over her head) that started her body 0.23 m up, inside the slab, and under a
          // roof the 0.16 m thick of a station's it started her within a skin of nothing she could stand on —
          // `floorBelow` answers null for a body already touching or overlapping — so the clause found "nowhere
          // under it" under every canopy and asked NOTHING (9 Dec 2026, seed 5).
          upFor(x, roof.y, z, _upHat);
          const below = physics.groundBelow(x, roof.y - _upHat.y * 0.02, z, 12, { exclude: collider });
          if (!below) continue;
          const feet = physics.floorBelow(HER, below.x, below.y + 0.05, below.z, 0.3, { people: false });
          if (!feet || !physics.standsClear(HER, feet.x, feet.y, feet.z, { people: false }) || train.onTheLine(feet.x, feet.y, feet.z, PLAYER_RADIUS)) continue;
          const on = standsOn(physics, feet).collider;
          if (on && isTrain(on)) continue;
          const room = roomOver(physics, feet);
          if (room > KID_HEIGHT + 0.02 && room < KID_HEIGHT + JUMP_APEX_HEIGHT - 0.3 && (!found || room < found.room)) found = { ...feet, room };
        }
      }
      if (!found) {
        note(`clause 13: ${name} has nowhere under it where it caps her jump`);
        continue;
      }
      askedHere += 1;
      // Put there raw, not through the put-down rule: the rule drops her body onto the floor from a step
      // (0.62 m) above the exit, and a roof 0.05 m over her head is inside that body at the start — so the
      // rule, rightly, will not stand her under it and moved her 1.46 m out (9 Dec 2026, seed 5: the check's
      // own slab at (-0.55, 51.84), put down at (-0.67, 50.43), 1.0 m clear of it, and "hopping under a
      // canopy" hopped in the open, 1.28 m up, her head 1.24 m "through" a roof 1 m away). The spot is one her
      // body stands clear in (`standsClear`, above); this asks what the roof does to her jump.
      player.position.set(found.x, found.y, found.z);
      player.previousPosition.copy(player.position);
      player.launch(0);
      play(1);
      const from = player.position.clone();
      const underIt = Math.hypot(from.x - found.x, from.z - found.z);
      if (underIt > 0.1) hops.push(`${name}: put at (${found.x.toFixed(2)}, ${found.z.toFixed(2)}) and found ${underIt.toFixed(2)} m from there after a second — not under it`);
      const hopping = { ...STILL_INPUT, justPressed: (key: string) => key === 'jump' && !player.isAirborne };
      let jumps = 0;
      let wasUp = false;
      let rose = 0;
      let inside = 0;
      const base = altitudeAt(from.x, from.y, from.z);
      // `soft-canopy`: the roof gone as she starts to hop, so her head goes through where it was. (It was the
      // roof on her collision groups' wrong side; her body's own casts ask every solid whatever its groups, so
      // it still held her at 0.04 m and the proof stayed green over a roof that was not there.)
      if (PROVE === 'soft-canopy') {
        collider.setEnabled(false);
        physics.stepWorld();
      }
      play(8, hopping, 1 / 60, () => {
        if (player.isAirborne && !wasUp) jumps += 1;
        wasUp = player.isAirborne;
        rose = Math.max(rose, altitudeAt(player.position.x, player.position.y, player.position.z) - base);
        inside = Math.max(inside, insideAnything().depth);
      });
      const moved = Math.hypot(player.position.x - from.x, player.position.z - from.z);
      const headThrough = rose + KID_HEIGHT - found.room;
      const line = `${name} at (${found.x.toFixed(2)}, ${found.z.toFixed(2)}), ${(found.room - KID_HEIGHT).toFixed(2)} m over her head: ${jumps} hops, rising ${rose.toFixed(2)} m, her head ${headThrough > 0 ? `${headThrough.toFixed(2)} m through it` : `${(-headThrough).toFixed(2)} m under it`} at the top, ${inside.toFixed(2)} m inside anything at the deepest, moved ${moved.toFixed(2)} m`;
      // How far she moved is reported, not asked: a child of the crowd may nudge her as she hops.
      hops.push(jumps < 10 || headThrough > 0.02 || inside > 0.03 ? line : `ok: ${line}`);
    }
    if (lowCanopy) {
      physics.remove(lowCanopy);
      physics.stepWorld();
    }
    herLineOut(true);
    const bad = hops.filter((line) => !line.startsWith('ok: '));
    say(askedHere > 0 && lowCanopy !== null && bad.length === 0, `hopping under a canopy: under ${askedHere} canopies, a jump each time she lands for 8 s, capped by the canopy — she hops on, her head never through it, never inside anything — ${hops.map((line) => line.replace(/^ok: /, '')).join('; ') || 'NOWHERE ASKED'}`);
    awayWithHerLine();
  }
  // --- up onto a station's bench ---
  // Walking at its seat from the platform, she steps up onto it and stands
  // there (QA on PR #722: the back met her step first and stopped her), and a
  // child's shove as she steps up moves her no more than the shove.
  {
    const benchSolids = ofKind('station bench').map((c) => c.collider!);
    // A bench is its seat (the lower solid) and its back; the seat is what she steps up onto.
    const seats = benchSolids.filter((c) => benchSolids.every((other) => other === c || Math.hypot(extentOf(other).x - extentOf(c).x, extentOf(other).z - extentOf(c).z) > 1.2 || heightOf(other) >= heightOf(c)));
    const onBench: string[] = [];
    let benchFails = 0;
    /** The crowd's shove, as `NpcSystem.separateFromPlayer` gave her on the default park. */
    const SHOVE = 0.04;
    let stepShoves = 0;
    let upShoves = 0;
    let worstShove = 0;
    let worstShoveAt = '';
    // Her line in her backpack: the crowd's shove is `player.nudge` below, asked explicitly, and a pet
    // formed up on the platform with her (solid since #891) stood in her way and under her feet — she
    // 'stepped up' onto the kitten, was shoved 0.8 m off the platform and walked 13 m past the bench, so
    // 1 of 2 walks 'never rose' (9 Dec 2026, seed 5; ground = 'companion: Little Kitten').
    herLineOut(false);
    // The train and the crowd out of the way, as for every clause before 8: this asks what the BENCH does
    // to a child walking at it, and a train dwelling at the platform (it is wherever the clauses before this
    // one left its clock) overhangs the deck with its eaves — no spot in front of the bench then holds her
    // 2.12 m, so the clause walked nobody ("0 of 0 walks") on the day the hop clause above began to run.
    crowdAndTrain(false);
    if (PROVE === 'low-step') setStep(herBody, 0.2);
    if (PROVE === 'shove-throws') {
      const nudge = player.nudge.bind(player);
      player.nudge = (dx: number, dz: number, fromASeat?: boolean) => nudge(dx * 15, dz * 15, fromASeat);
    }
    for (const seat of seats) {
      const e = extentOf(seat);
      const stop = train.stations.reduce((best, s) => (Math.hypot(s.standX - e.x, s.standZ - e.z) < Math.hypot(best.standX - e.x, best.standZ - e.z) ? s : best));
      const isBench = (c: Collider | null): boolean => c !== null && benchSolids.includes(c);
      const upOn = (): boolean => herBody.grounded && isBench(herBody.ground);
      // Square at its front (towards the line), and a little either side of square.
      route.tangentAt(stop.distance, at);
      const tx = at.x;
      const tz = at.z;
      route.pointAt(route.distanceNear(e.x, e.z), at);
      const front = Math.sign((at.x - e.x) * tz - (at.z - e.z) * tx) || 1;
      const nx = tz * front;
      const nz = -tx * front;
      let tried = 0;
      let stood = 0;
      let last = '';
      for (let k = 0; k < 5; k += 1) {
        const turn = ((k - 2) * Math.PI) / 12;
        const ux = nx * Math.cos(turn) - nz * Math.sin(turn);
        const uz = nx * Math.sin(turn) + nz * Math.cos(turn);
        // From the platform a stride clear of it, on the platform's own level.
        let from: Stand | null = null;
        for (let r = e.reach + PLAYER_RADIUS; r <= e.reach + 2.5 && !from; r += 0.05) {
          const x = e.x + ux * r;
          const z = e.z + uz * r;
          if (!stop.covers(x, z)) continue;
          // Where her body rests on the deck there, let down onto it from a hand over the drawn plate — not
          // "the plate's height + 1 cm": the plate is the drawn deck's own sampler, and at Bluebell Halt it
          // reads 1-2 mm under the collider's top, so a body stood 10 mm over it was 8 mm over the real
          // deck, inside the 9 mm that `standsClear` asks, at every spot in front of that bench — "0 of 0
          // walks" (9 Dec 2026, seed 5).
          const deck = stop.surfaceYAt(x, z);
          const rest = physics.floorBelow(HER, x, deck + 0.1, z, 0.5, { people: false });
          if (rest && physics.standsClear(HER, rest.x, rest.y, rest.z, { people: false })) from = { x: rest.x, y: rest.y, z: rest.z };
        }
        if (!from) continue;
        tried += 1;
        player.teleportTo(from.x, from.y, from.z);
        play(0.5);
        let wasUp = false;
        let rise = -Infinity;
        let shoves = 0;
        const shove = (where: string): void => {
          const bx = player.position.x;
          const bz = player.position.z;
          player.nudge(-uz * SHOVE, ux * SHOVE);
          const moved = Math.hypot(player.position.x - bx, player.position.z - bz);
          if (moved > worstShove) {
            worstShove = moved;
            worstShoveAt = `(${bx.toFixed(2)}, ${bz.toFixed(2)}), ${where}`;
          }
        };
        play(2.5, walkAlong(camera, -ux, -uz), 1 / 60, () => {
          rise = Math.max(rise, player.position.y - stop.surfaceYAt(player.position.x, player.position.z));
          // At the step: on her feet short of the seat and within 0.3 m of its face — three frames at her
          // walking pace (0.09 m a frame). It was "within 5 cm", the frames her body spent against the seat
          // while the old resolver stepped her; her body now steps up the frame it meets the seat and is
          // never in or against it for one (the first shove of the walk: 0 of 10 walks had such a frame, "a
          // walk never got there", 9 Dec 2026, seed 5). A shove on each of the first three such frames.
          const axis = { x: player.position.x, y: player.position.y + 0.25, z: player.position.z };
          const face = seat.projectPoint(axis, true).point;
          // flat-ok: one straight-line distance in 3-D from her axis to the seat's nearest point, not a height
          if (shoves < 3 && !player.isAirborne && !upOn() && Math.hypot(face.x - axis.x, face.y - axis.y, face.z - axis.z) <= PLAYER_RADIUS + 0.3) {
            shoves += 1;
            stepShoves += 1;
            shove('at the step, her body within 0.3 m of the seat');
          }
          if (!upOn()) return false;
          upShoves += 1;
          shove('just up on the seat');
          return (wasUp = upOn());
        });
        // And let go there, she stays on it: no bounce back off, no carry on over its back.
        if (wasUp) {
          play(1.5);
          wasUp = upOn();
        }
        if (wasUp) stood += 1;
        else last = `from /spawn?pos=${from.x.toFixed(2)},${from.z.toFixed(2)}&seed=${seed} her feet rose ${rise.toFixed(2)} m over the platform, its seat ${heightOf(seat).toFixed(2)} m over the ground; she ended at ${herAt()}`;
      }
      if (tried === 0 || stood < tried) benchFails += 1;
      onBench.push(`the bench at (${e.x.toFixed(1)}, ${e.z.toFixed(1)}): ${stood} of ${tried} walks at its front from the platform stepped her up onto its seat and left her standing there${stood < tried && last ? ` — e.g. ${last}` : ''}`);
    }
    if (PROVE === 'low-step') setStep(herBody, BUILDING_STEP_UP);
    crowdAndTrain(true);
    herLineOut(true);
    say(seats.length > 0 && benchFails === 0, `up onto a station's bench: walking at it from the platform, she steps up onto its seat and stands there — ${onBench.join('; ') || 'NO BENCH FOUND'}`);
    say(
      stepShoves > 0 && upShoves > 0 && worstShove <= SHOVE + 0.01,
      `shoved onto a station's bench: a ${SHOVE.toFixed(2)} m shove along its face ${stepShoves} times at the step and ${upShoves} times just up on the seat — each moves her no more than the shove, at the most ${worstShove.toFixed(3)} m${worstShove > SHOVE + 0.01 ? ` at ${worstShoveAt}: thrown clear` : ''}${stepShoves === 0 || upShoves === 0 ? ' — A WALK NEVER GOT THERE, so this asked nothing of it' : ''}`,
    );
    awayWithHerLine();
  }
  note(`clause 13 walked her at the park's own train through Game's own wiring: ${trainColliders.length} moving solids, every one of them the train's own`);
  train.platformWait = herWait;
}

console.log(failures ? `\n${failures} clause(s) FAILED.` : '\ncheck:solids OK');
process.exit(failures ? 1 : 0);
