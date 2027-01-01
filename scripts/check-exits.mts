/**
 * **Every way the game puts her down passes the one rule — and every exit leaves
 * her somewhere she can walk out of.**
 *
 * ```
 * pnpm run check:exits
 * ```
 *
 * Jim, 17 October 2026: *"at leaving breakfast on the ground floor of the hotel,
 * it is possible to get soft-locked so that the player is stuck between the
 * breakfast table and the wall"*, and of the fix: *"when we choose a point to
 * put the player down, we need to check the reachability of the location, not
 * make it breakfast-specific."* Reproduced in a real browser on `main`
 * (58165723): sit at the lobby café's chair `lobby-a-1`, eat, press "Leave
 * breakfast" — `Hotel.standUp` ended the ride on the seat, the resolver escorted
 * her out of chair and table into the strip between the tables and the west
 * wall, and neither the arrow keys nor a tap could get her out of it.
 *
 * The fix is one rule, `world/dismount.ts`'s `putDown`, run by `Player`
 * inside the only three methods that ever place her (`endRide`, `teleportTo`,
 * `teleport`). Since #891 the rule is the way most games put a character
 * down — drop her body onto the floor the exit names and see whether it fits,
 * else the nearest spot within reach where it does — and it no longer floods
 * for a way out: **whether she can get away is asked of her body**, by this
 * check, on every put-down it makes. This check holds all of that to account,
 * on the real built park:
 *
 * 1. **The rule's own clauses**, on small physics worlds built here: an open
 *    spot is left exactly where it is (the control); a spot inside a collider
 *    is moved clear of it by no more than her body needs; a stool within a
 *    step is stood on and a crate over a step is not; a crate's top she is put
 *    on is left alone; nowhere within reach says so; and a put-down's time is
 *    bounded.
 * 1b. **The walk-out instrument** — her real `Player`, on her own body, the
 *    physics stepped after her every frame as `Game.tick` steps it: from where
 *    she was put she must get {@link WALK_AWAY} m away, walking or jumping, one
 *    of eight ways, and on no frame of any walk may a solid be more than a
 *    skin into her body. Controls on benches of its own first — open floor and
 *    a knee-high ring walk out, a waist-high ring only jumps out, a sealed
 *    pocket, three boxes she only just fits and a crate in a sealed pit are
 *    trapped — or nothing below means anything.
 * 2. **The way out.** "She can get to the way out" is first the router's own
 *    whole-space flood (`NavGrid.floodFrom` — what a tap can reach) from where
 *    she stands to the space's way out (`World.openAreaAt`'s first point: the
 *    arrival a door or lift lands her on); where the router says no, her body
 *    is asked, and its answer stands. Controls first, for both. **And the rule
 *    agrees with the router**: across a sample of every space — every cell of
 *    every railway bridge, every stair point, a stride of every room's top
 *    surfaces — every spot the router could stand on and walk out of, her body
 *    clear there, is one the rule leaves where it is.
 * 3. **Every placement, enumerated from the source.** Every call that places
 *    her (`.endRide(`, `.teleportTo(`, `.teleport(`) and every ride that takes
 *    her (`.beginRide(`) outside `Player.ts`, listed by file and line; and no
 *    other code in `src/` writes her position — read from the source, so a new
 *    one cannot slip past.
 * 4. **Every exit, entered and left.** In every space — the park, each castle
 *    floor, each hotel room, the Reptile House, the library, the arcade — every interact
 *    zone's every action is pressed from its own stand spot, and every one that
 *    takes her (`player.riding`) is an exit: left by its own "leave" chip where
 *    it has one, by `Player.letGo` otherwise, then asked: did the put-down rule
 *    place her, and can she walk out? The booths' world rides and the cat bus are
 *    boarded the way the game boards them. Every placement the game makes on
 *    the way — a door, a lift, a space's arrival — is asked the same.
 * 5. **"Next day", from everywhere.** From every space, never checked in,
 *    mid-ride and mid-flight, the ☰ menu's "Next day" must end with her laid in
 *    the middle bedroom's bed with her pets asleep in theirs — a real parade,
 *    built and wired as `Game` builds it — and then awake in her suite, not
 *    riding, not flying, on tomorrow morning's clock, able to walk to the
 *    suite's door, her pets up and at her heels. For the child who never
 *    checked in, the key it gives her must do its one job: she walks out to
 *    the corridor and back into her suite. The `/hotel-cafe` link is driven
 *    too: sat at `lobby-a-1`, then left by its own "Leave breakfast".
 * 4c. **Her companions on every ride** (Jim, 19 Oct 2026: *"all the pets except
 *    one jump into her backpack on getting on any ride, then one rides on the
 *    seat alongside the player"*). Three pets out; on every holder she is
 *    boarded onto, anywhere in this check, her line is asked a moment in: the
 *    front of it in the seat beside her (or carried down the chute, or in the
 *    ferris car's own chair) and the rest in her backpack, or — for a chair, a
 *    nap, a view, a climb — all of it still out, as each holder declares
 *    (`RideHolder.companion`). After every exit, all of them back out, none
 *    still riding, none inside anything, none on the railway.
 * 4d. **Every ride, ridden to its end**: the Rail Race, the Sky Cruiser and the
 *    ferris wheel to their own finish, the cat bus to the gate, and the train
 *    a whole lap and off at a stop by its own chip — the blocker it was: with a
 *    pet out, the train once never left the platform and she could not get off.
 * 6. **Coverage.** Every call site found in (3) must have been driven by (4) or
 *    (5), or be named in {@link NOT_DRIVEN} with the reason; one that is neither
 *    fails. Coverage notes go to stderr, so a passing run says what it covered.
 *
 * Red on the old breakfast: with the rule bypassed (`putDownSpot`, as it was
 * then, returning the spot it was given) and `standUp` ending on the seat as
 * it did, (4) failed on `lobby-a-1` and `lobby-b-1` — see the PR for the
 * transcript and geometry. On #891's rule the same breakfast is held by (1b):
 * a put-down that leaves her body walled in cannot walk {@link WALK_AWAY} m.
 *
 * And 4c/4d are proved red by `EXITS_PROVE=<name>`:
 *
 * - `pets-stay-out`: no backpack — every ride taken as no ride, so her line
 *   walks behind her wherever a ride takes her, the train included (the
 *   blocker as it was): 4c must find her line out on every ride, and 4d the
 *   train never leaving the platform with her aboard.
 * - `pets-stay-in`: her line never comes back out of her backpack when she
 *   gets off — 4c's every exit must find it missing.
 * - `pets-count-aboard`: her companion counted as standing on the line while
 *   it rides beside her — 4d's train must never leave with her aboard.
 * - `seat-says-backpack`: the breakfast chair says her line goes in her
 *   backpack, as a seat that forgot to say `'not a ride'` once did — 4c must
 *   find it against `NOT_RIDES`, whatever the chair declares.
 * - `bus-lets-go-early`: the cat bus lets her companion out of its seat as she
 *   starts walking, as it did before PR #742's QA, while she is still outside
 *   the park's bounds — 4c's stepping off must find it flung.
 * - `pet-stays-choosing`: a pet sent to the pets' wardrobe is never called
 *   back — "Next day" (5) must find it still away from her.
 * - `host-in-doorway`: Keeb-Kerb stood in his own doorway instead of beside it.
 * - `bus-in-backpack`: the cat bus with no seat for her companion, as it was
 *   before PR #722's follow-up — 4c must find a ride with nobody beside her.
 * - `companions-in`: the park pocket control with her line left in the pocket
 *   with her, as it stood when #891 first ran it — a pet touching her from the
 *   first frame shoves her out through the pocket's wall, so the control
 *   "pocketed" must go red.
 * - `count-falling`: the body search counts a walk that ends with her still
 *   falling as a place, as it did before (#891) — the ledge control must go
 *   red (a fall past the way out read as reaching it).
 *   `EXITS_STOP_AFTER=controls` stops the run once the instrument controls have
 *   spoken, for iterating on them (about 20 s instead of 11 minutes);
 *   `EXITS_STOP_AFTER=sweep` once the off-the-lattice sweep (2c) has, with the
 *   longest walk frame so far — whose message names the walk's start as an
 *   `EXITS_TRACE=x,z,heading` to follow it frame by frame.
 *   `EXITS_PETS_TRACE=1` prints, for every Next day whose pets did not follow,
 *   her three pets every 0.2 s of the walk (where, their targets, their routes
 *   and the trail's length) and at 1 s and 3 s their own contacts with plan
 *   boxes and her lattice's levels under their targets, on stderr (a
 *   question, never in the chain).
 */
import './headless-canvas.mjs';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { Quaternion, Vector3 } from 'three';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { JUMP_APEX_HEIGHT, PLAYER_PUT_DOWN, Player } from '../src/entities/Player.ts';
import { groundNear } from '../src/world/building/ground.ts';
import { IsoCamera } from '../src/core/IsoCamera.ts';
import { putDown, SEARCH_REACH, WALK_AWAY } from '../src/world/dismount.ts';
import { PEOPLE_GROUPS, Physics, SKIN, type Collider } from '../src/physics/Physics.ts';
import type { CharacterBody } from '../src/physics/CharacterBody.ts';
import { NAV_CELL } from '../src/world/NavGrid.ts';
import { KEEB_HOUSE_ARCH_FRONT_Z } from '../src/world/keebHouse/dimensions.ts';
import { KEEB_HOUSE_DOOR_REACH } from '../src/world/keebHouse/layout.ts';
import { playerNavGrid } from '../src/world/playerLattice.ts';
import { altitudeAt, terrainHeight } from '../src/world/terrain.ts';
import { upFor } from '../src/world/up.ts';
import { localToWorld } from '../src/world/spaceOrigins.ts';
import { BUILDING_STEP_UP, DAY_LENGTH_SECONDS, DAY_START_TIME, IRIS_CLOSE_SECONDS, PARADE_MEMBER_RADIUS, PLAYER_MAX_SPEED, PLAYER_RADIUS, PLAYER_SPRINT_MULTIPLIER } from '../src/core/constants.ts';
import {
  BREAKFAST,
  CORRIDOR,
  GARDEN_FLOOR,
  HOTEL_FLOORS,
  hotelDoorBands,
  LOBBY,
  MIDDLE_BEDROOM_INDEX,
  OCEAN_FLOOR,
  ROOMS,
  SUITE,
  SUITE_BED_SPOTS,
} from '../src/world/hotel/layout.ts';
import { bandContains, type PortalBand } from '../src/world/tapSpacing.ts';
import type { LiftPanelSource } from '../src/world/building/liftRide.ts';
import { CASTLE_FLOORS } from '../src/world/building/floors.ts';
import { SLIDE_TOP_SPOT, toRoom } from '../src/world/penguinHouse/layout.ts';
import { SPACE_ARCADE, SPACE_GARDEN, SPACE_LIBRARY, SPACE_PENGUIN_HOUSE, SPACE_PLANETARIUM, SPACE_REPTILE_HOUSE, spaceAt, type SpaceId } from '../src/world/spaces.ts';
import { TreeClimbing } from '../src/world/TreeClimbing.ts';
import { ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z } from '../src/world/entrance/layout.ts';
import { gameStore } from '../src/state/index.ts';
import { saveFlags } from '../src/state/flags.ts';
import { PRIMARY_ACTION, type InteractZone } from '../src/world/interact.ts';
import { colliderBounds } from '../src/physics/colliderOutline.ts';
import { Parade } from '../src/entities/parade/Parade.ts';
import type { RideHolder } from '../src/entities/Player.ts';
import { FLUME_CIRCUIT, FLUME_MARKS } from '../src/world/flume/circuit.ts';
import { FLUME_FLOOR } from '../src/world/flume/dimensions.ts';
import { FLUME_PLOT_CENTRE } from '../src/world/flume/plot.ts';
import { RidePlace } from '../src/world/thrillRide/frame.ts';
import { shopItem } from '../src/world/building/shops/catalogue.ts';
import { WornJetpack } from '../src/entities/WornJetpack.ts';
import { StepOut } from '../src/ui/StepOut.ts';

/**
 * **Which part of the check this run is: `--part=places`, `--part=rides` or
 * `--part=ends`** — or every clause, with no `--part`. The chain runs the three
 * as three steps on three shards, so that each fits its clock: whole, it ran
 * out 26m24s on 26 Dec 2026, on the park grown to 1.54 times its ground.
 *
 * - `places` (`check:exits`): the rule's own clauses, the router (2b), off the
 *   lattice (2c), her line beside her (2d), every door (4a) and every exit in
 *   every space (4).
 * - `rides` (`check:exits-rides`): the booth rides boarded and let go, the
 *   slide, every lift, the train, the tree, the tortoise, the backstops and
 *   the links (4b).
 * - `ends` (`check:exits-ends`): every ride ridden to its own end (4d), and
 *   Next day from everywhere (5).
 *
 * The instrument's controls, the source (3) and her body on every walk run in
 * all three: each part proves its own instrument. **The coverage (6) is not
 * weaker for the cut**: a place this check drives is held to the part named for
 * it in {@link DRIVEN_IN}, which must drive it, and a place no part is named
 * for fails all three.
 */
const PARTS = ['places', 'rides', 'ends'] as const;
type Part = (typeof PARTS)[number];
const PART_ASKED = process.argv.find((arg: string) => arg.startsWith('--part='))?.slice('--part='.length) ?? null;
if (PART_ASKED !== null && !(PARTS as readonly string[]).includes(PART_ASKED)) {
  console.error(`check:exits: --part is one of ${PARTS.join(', ')}, not '${PART_ASKED}'`);
  process.exit(2);
}
/** Does this run do `part`'s clauses? */
const inPart = (part: Part): boolean => PART_ASKED === null || PART_ASKED === part;
if (PART_ASKED !== null) process.stderr.write(`check:exits — this is --part=${PART_ASKED}: the rest of the check is --part=${PARTS.filter((part) => part !== PART_ASKED).join(' and --part=')}, run as their own steps\n`);

const problems: string[] = [];
const notes: string[] = [];
const fail = (line: string): void => {
  problems.push(line);
};
const say = (line: string): void => {
  process.stderr.write(`${line}\n`);
};

// ------------------------------------------------------------------ 1. the rule's clauses

/** Her body, as the put-down asks after it: `Player`'s own put-down shape. */
const HER = { radius: PLAYER_PUT_DOWN.radius, height: PLAYER_PUT_DOWN.height };

/**
 * A floor of the bench's own: 60 m square, its top at y = 0, as triangles —
 * the way the game's floors are made (`physics/solids.ts` builds a drawn
 * floor as its own mesh).
 *
 * **Not a box.** A box this big is a floor Rapier answers loosely: on a 60 m
 * slab, `Physics.floorBelow` puts her feet a skin over it and
 * `Physics.standsClear` then calls her body *not* clear there — it needs her
 * 1–5 mm higher, by where she stands (measured 8 Dec 2026: clear from 0.011 m
 * at (3.3, -2.1), 0.015 m at the origin; a 0.1 m-thick slab worse) — so the
 * put-down found nowhere to stand on open floor. Triangles answer to the
 * millimetre. Reported; not this check's to fix.
 */
function slab(physics: Physics): void {
  const h = 30;
  const vertices = new Float32Array([-h, 0, -h, h, 0, -h, -h, 0, h, h, 0, h]);
  physics.addStatic(physics.R.ColliderDesc.trimesh(vertices, new Uint32Array([0, 2, 1, 1, 2, 3])), 'floor');
}
/**
 * A world of the rule's own: {@link slab}, and whatever a clause stands on it.
 * Solids here are the physics' own shapes — the put-down asks nothing else
 * (`world/dismount.ts`).
 */
function bench(): Physics {
  const physics = new Physics();
  slab(physics);
  return physics;
}
/** A box standing on the floor (or on `base`): centre `(x, z)`, half-sizes, `height` tall. */
function box(physics: Physics, x: number, z: number, halfX: number, halfZ: number, height: number, what = 'box', base = 0): void {
  physics.addStatic(physics.R.ColliderDesc.cuboid(halfX, height / 2, halfZ).setTranslation(x, base + height / 2, z), what);
}
/**
 * Four walls round a hollow middle — a pocket of floor, built as one on
 * purpose: `half` to each wall's middle, `thickness` thick, `height` tall.
 */
function walledRing(physics: Physics, x: number, z: number, half: number, thickness: number, height: number): void {
  const t = thickness / 2;
  box(physics, x, z - half, half + t, t, height, 'wall');
  box(physics, x, z + half, half + t, t, height, 'wall');
  box(physics, x - half, z, t, half + t, height, 'wall');
  box(physics, x + half, z, t, half + t, height, 'wall');
}
/**
 * A round pit: `segments` wall panels on a circle, `inner` from `(x, z)` to
 * their inner faces, `thickness` thick, `height` tall, meeting at their
 * corners. Round so that nowhere inside is further than `inner` less her
 * radius from its middle — a square's corners reach further.
 */
function roundPit(physics: Physics, x: number, z: number, inner: number, thickness: number, height: number, segments = 16): void {
  const halfLength = (inner + thickness) * Math.tan(Math.PI / segments) + 0.05;
  for (let i = 0; i < segments; i += 1) {
    const angle = (i / segments) * Math.PI * 2;
    const r = inner + thickness / 2;
    const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -angle); // flat-ok: a bare bench is flat — its own +Y is its up
    physics.addStatic(
      physics.R.ColliderDesc.cuboid(thickness / 2, height / 2, halfLength)
        .setTranslation(x + Math.cos(angle) * r, height / 2, z + Math.sin(angle) * r)
        .setRotation({ x: turn.x, y: turn.y, z: turn.z, w: turn.w }),
      'pit wall',
    );
  }
}
/**
 * Walls she cannot get over: twice the most she can climb in one go, a jump
 * with a step up on top of it (the character controller steps up mid-air as
 * well as on the ground).
 */
const SEALED = 2 * (JUMP_APEX_HEIGHT + BUILDING_STEP_UP);
/** The rule, asked of a bench as `Player` asks it. */
function ruleOn(physics: Physics, exit: { x: number; y: number; z: number; facing?: number }): ReturnType<typeof putDown> {
  physics.stepWorld();
  return putDown(physics, exit, PLAYER_PUT_DOWN);
}
const f2 = (v: number): string => v.toFixed(2);
/**
 * The most one put-down may cost, ms of CPU: the rule's worst search (every
 * ring to its reach, nothing fitting) measured 4.6–5.4 ms on an M4 Pro, 8 Dec
 * 2026; this is about five times that, for a slower runner. A put-down
 * happens once, at a door or a ride's end, never every frame.
 */
const PUT_DOWN_MS_LIMIT = 25;

{
  // (a) CONTROL: an open spot is handed back where it was given, her feet on
  // the floor (a skin over it, where her body stands).
  {
    const physics = bench();
    const exit = { x: 3.3, y: 0, z: -2.1, facing: 1 };
    const spot = ruleOn(physics, exit);
    if (!spot.found || spot.moved !== 0 || Math.hypot(spot.x - exit.x, spot.z - exit.z) > SKIN || Math.abs(spot.y - exit.y) > 2 * SKIN) { // flat-ok: the rule's own bench is flat, one column
      fail(
        `rule (a) control: an open spot on empty floor was not left alone — asked (3.30, 0, -2.10), ` +
          `got (${spot.x.toFixed(3)}, ${spot.y.toFixed(3)}, ${spot.z.toFixed(3)}) moved ${spot.moved.toFixed(3)} found=${spot.found}`,
      );
    }
    notes.push(`rule (a) open spot: left at (3.30, ${spot.y.toFixed(3)}, -2.10), moved ${spot.moved}`);
  }

  // (c) Inside a collider — a 0.6 m round post, 1.5 m tall, on the spot —
  // moves her clear of it, by no more than her body needs.
  {
    const physics = bench();
    physics.addStatic(physics.R.ColliderDesc.cylinder(0.75, 0.6).setTranslation(5, 0.75, 5), 'post');
    const spot = ruleOn(physics, { x: 5, y: 0, z: 5 });
    const from = Math.hypot(spot.x - 5, spot.z - 5);
    const clear = physics.standsClear(HER, spot.x, spot.y, spot.z);
    if (!spot.found || !clear || from < 0.6 + HER.radius - 0.02 || from > 0.6 + HER.radius + 0.3) {
      fail(`rule (c) inside a collider: asked (5, 5) in a 0.6 m post, got (${f2(spot.x)}, ${f2(spot.z)}) ${f2(from)} m from its axis, clear=${clear} found=${spot.found}`);
    }
    notes.push(`rule (c) inside a collider: moved ${f2(spot.moved)} m (her radius and the post's, ${f2(0.6 + HER.radius)}), clear=${clear}`);
  }

  // (s) Inside a hollow drawn solid — a closed box of triangles, 5 m across
  // and 3 m tall, its floor sunk 5 cm, the exit named on the floor at its
  // middle — she is put outside it (#906). Inside, her body fits and touches
  // nothing and can walk 1.5 m, so only the rule's shell question can refuse
  // it: on #906's park 5 the rule stood her inside a hotel spire and the
  // Reptile House's head. CONTROL, on the same bench: with the shell question
  // answering "no shell" she must be left inside, or this clause could not
  // tell the rule from a bench where nothing is inside anything.
  {
    const shellBench = (): Physics => {
      const physics = bench();
      const [cx, cz, h, top, bottom] = [2, 2, 2.5, 3, -0.05];
      const v: number[] = [];
      for (const y of [bottom, top]) for (const [dx, dz] of [[-h, -h], [h, -h], [h, h], [-h, h]] as const) v.push(cx + dx, y, cz + dz);
      // Bottom, top, then the four sides: twelve triangles, closed.
      const faces = [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 4, 5, 0, 5, 1, 1, 5, 6, 1, 6, 2, 2, 6, 7, 2, 7, 3, 3, 7, 4, 3, 4, 0];
      physics.addStatic(physics.R.ColliderDesc.trimesh(new Float32Array(v), new Uint32Array(faces)), 'a hollow shell');
      return physics;
    };
    const inside = (spot: { x: number; z: number }): boolean => Math.abs(spot.x - 2) < 2.5 && Math.abs(spot.z - 2) < 2.5;
    const physics = shellBench();
    const spot = ruleOn(physics, { x: 2, y: 0, z: 2 });
    if (!spot.found || inside(spot)) {
      fail(`rule (s) inside a hollow shell: asked its middle (2, 2), got (${f2(spot.x)}, ${f2(spot.z)}) found=${spot.found} — wanted outside its 5 m box`);
    }
    const control = shellBench();
    control.shellRound = (): null => null;
    const unasked = ruleOn(control, { x: 2, y: 0, z: 2 });
    if (!inside(unasked)) {
      fail(`rule (s) CONTROL: with the shell question off the rule still put her outside the shell, at (${f2(unasked.x)}, ${f2(unasked.z)}) — this clause cannot see the shell question`);
    }
    notes.push(
      `rule (s) inside a hollow shell: put ${inside(spot) ? 'INSIDE it' : 'outside it'} at (${f2(spot.x)}, ${f2(spot.z)}), moved ${f2(spot.moved)} m; ` +
        `control, the shell question off: ${inside(unasked) ? 'left inside' : 'put OUTSIDE'} at (${f2(unasked.x)}, ${f2(unasked.z)})`,
    );
  }

  // (e) A seat within a step of the floor the exit names is where her body
  // comes to rest — the same as walking onto it: a 0.42 m stool, exit naming
  // the floor at its middle. And (e2) a top more than a step over the named
  // floor is not its floor: a 0.9 m crate, exit naming the floor at its
  // middle, puts her beside it, on the floor.
  {
    const physics = bench();
    physics.addStatic(physics.R.ColliderDesc.cylinder(0.21, 0.3).setTranslation(-4, 0.21, 4), 'stool');
    const spot = ruleOn(physics, { x: -4, y: 0, z: 4 });
    // Straight up onto it: no further across than a skin — across the ground
    // *as up leans*, which is what `moved` is. The bench is the park's own
    // sphere, whose up leans by where it is (1.5° at (-4, 4)), so a straight
    // 0.42 m rise reads as 0.011 m across it on the world's flat xz plane —
    // a centimetre of the lean, not of the rule: the metre the xz plane asked
    // here was the lean's, and tipped over the one-skin line the day the
    // rest height settled at 0.430. `moved` is 0 for a body let straight down
    // onto it. Proved red on 9 Dec 2026 (seed 5) by putting the rule's spot
    // 0.25 m aside at the right height: got (-3.758, 0.430, 4.008), 0.249 m
    // across, where unmutated it reads (-4.008, 0.430, 4.008), 0 m.
    const across = spot.moved;
    if (!spot.found || across > SKIN || Math.abs(spot.y - 0.42) > 2 * SKIN) {
      fail(`rule (e) a stool within a step: got (${spot.x.toFixed(3)}, ${spot.y.toFixed(3)}, ${spot.z.toFixed(3)}), ${across.toFixed(3)} m across — wanted on its top, 0.42 m, where she would step up to`);
    }
    notes.push(`rule (e) a 0.42 m stool, the floor named under it: stood on its top at ${spot.y.toFixed(3)} m, ${across.toFixed(3)} m across`);
  }
  {
    const physics = bench();
    box(physics, 4, -4, 0.6, 0.6, 0.9, 'crate');
    const spot = ruleOn(physics, { x: 4, y: 0, z: -4 });
    const beside = Math.max(Math.abs(spot.x - 4), Math.abs(spot.z + 4));
    if (!spot.found || Math.abs(spot.y) > 2 * SKIN || beside < 0.6 + HER.radius - 0.02) {
      fail(`rule (e2) a crate over a step is not the floor: got (${f2(spot.x)}, ${spot.y.toFixed(3)}, ${f2(spot.z)}) found=${spot.found} — wanted beside it on the floor`);
    }
    notes.push(`rule (e2) a 0.9 m crate, the floor named under it: put beside it on the floor (${spot.y.toFixed(3)} m), moved ${f2(spot.moved)} m`);
  }

  // (i) A spot on a solid's top is a place she may be put down (#722): a
  // 0.9 m crate on open floor — more than a step up — and the exit names its
  // top. Her body fits on it, so it is left exactly where it is; she gets
  // down by walking off its edge (the instrument's controls below walk her
  // off it).
  const CRATE_TOP = 0.9;
  {
    const physics = bench();
    box(physics, 0, 0, 0.6, 0.6, CRATE_TOP, 'crate');
    const spot = ruleOn(physics, { x: 0, y: CRATE_TOP, z: 0 });
    if (!spot.found || spot.moved !== 0 || Math.abs(spot.y - CRATE_TOP) > 2 * SKIN) {
      fail(
        `rule (i) a crate's top: asked (0, ${CRATE_TOP}, 0) on a ${CRATE_TOP} m crate on open floor, got ` +
          `(${f2(spot.x)}, ${f2(spot.y)}, ${f2(spot.z)}) moved ${f2(spot.moved)} found=${spot.found} — her body fits on it, so it must be left alone`,
      );
    }
    notes.push(`rule (i) a crate's top: left at (0, ${spot.y.toFixed(3)}, 0), moved ${spot.moved}`);
  }

  // (n) Nowhere her body fits within reach — the spot asked for is the middle
  // of a solid block 10 m across — says so, and hands back the spot as given
  // with `found` false: never a spot inside anything.
  {
    const physics = bench();
    box(physics, 0, 0, 5, 5, SEALED, 'block');
    const warn = console.warn;
    let warned = 0;
    console.warn = (): void => {
      warned += 1;
    };
    const spot = ruleOn(physics, { x: 0, y: 0, z: 0 });
    console.warn = warn;
    if (spot.found || warned !== 1) fail(`rule (n) nowhere within reach: found=${spot.found}, ${warned} warning(s) — wanted found=false and one warning`);
    notes.push(`rule (n) nowhere within ${SEARCH_REACH} m (inside a 10 m block): found=${spot.found}, ${warned} warning`);
  }

  // (f) The cost bound, now a time bound: the worst search the rule can make
  // — every ring out to its reach asked, nothing fitting (the block above) —
  // and a maze of near-misses, each timed. A put-down happens at a door or a
  // ride's end, once; it must stay well inside a frame's worth of a hitch.
  {
    const worst = bench();
    box(worst, 0, 0, 5, 5, SEALED, 'block');
    worst.stepWorld();
    const maze = bench();
    for (let i = -4; i <= 4; i += 1) box(maze, 0, i * 2 + 0.3, 9, 0.1, SEALED, 'maze wall');
    maze.stepWorld();
    const warn = console.warn;
    console.warn = (): void => {};
    // On this thread's own CPU clock (`process.threadCpuUsage`, as
    // `check:nav-frame` times route-finding): a busy machine descheduling the
    // check does not count against the rule. Wall time on a loaded machine
    // read 46 ms for the same search that costs 5.
    const time = (physics: Physics, x: number, z: number): number => {
      let best = Infinity;
      for (let i = 0; i < 5; i += 1) {
        const cpu = process.threadCpuUsage();
        putDown(physics, { x, y: 0, z }, PLAYER_PUT_DOWN);
        const used = process.threadCpuUsage(cpu);
        best = Math.min(best, (used.user + used.system) / 1000);
      }
      return best;
    };
    const worstMs = time(worst, 0, 0);
    const mazeMs = time(maze, 0.1, 0.3);
    console.warn = warn;
    if (worstMs > PUT_DOWN_MS_LIMIT || mazeMs > PUT_DOWN_MS_LIMIT) {
      fail(`rule (f) cost: the worst search took ${worstMs.toFixed(1)} ms and the maze ${mazeMs.toFixed(1)} ms — over ${PUT_DOWN_MS_LIMIT} ms`);
    }
    notes.push(`rule (f) cost bound: the worst search (nothing fits within reach) ${worstMs.toFixed(1)} ms, a maze of near-misses ${mazeMs.toFixed(1)} ms (limit ${PUT_DOWN_MS_LIMIT} ms)`);
  }
}

// ------------------------------------------------------------------ the park

// **Her pets**, three of them, bought before the park is built: the hotel dresses
// a pet bed for each companion she owns from the inventory, once, as it is
// built — as it does for a child who already has them.
//
// Keeb-Kerb last (#799), so it is the newest: the front of her line, the one
// that rides beside her on every ride below while the other two go in her
// backpack. It is the widest pet, and it sleeps in a bed here like the rest.
// It replaced the mouse, a recipe pet like the other two.
gameStore.earn(1000);
const PETS: { readonly uid: string; readonly who: string }[] = [];
for (const [id, who] of [['pet.bunny', 'bunny'], ['pet.kitten', 'kitten'], ['pet.keebKerb', 'Keeb-Kerb']] as const) {
  const spec = shopItem(id);
  const bought = spec ? gameStore.buy(spec) : null;
  if (!bought || bought.outcome !== 'kept') fail(`the ${who} could not be bought — Next day's pets cannot be checked`);
  else PETS.push({ uid: bought.item.uid, who });
}
// Buying hands the newest thing to her hands; both walk in her parade instead.
gameStore.setCarried(null);
/**
 * How near her a pet must be, three seconds after she gets up, to be at her
 * heels: a companion back in her line walks within a few metres of her.
 */
const PET_HEEL_REACH = 4;
/** How far past its own place in her line a companion may be and still be following her: a stride and its spring's lag. */
const PET_LINE_SLACK = 1.5;
/** How long a booth ride may run before it must have come to its own end, seconds: the ferris wheel's ninety and its card. */
const RIDE_TO_END_SECONDS = 240;
/** How long the train may take to go all the way round and offer "Get off" at a stop: a lap at cruise and two dwells, twice over. */
const TRAIN_LAP_SECONDS = 240;
/** How long a train standing at a platform may take to leave once nothing is in its way: its dwell, and a margin. */
const TRAIN_LEAVES_SECONDS = 15;

const { world, scene } = quietly(() => buildHeadlessPark());
const { physics } = world;
const camera = new IsoCamera();
const player = quietly(() => new Player(physics, camera, new Vector3(ENTRANCE_PLAYER_X, 0, ENTRANCE_PLAYER_Z)));
scene.add(player.group);
// Every placement, recorded where it came from — the first frame outside Player.ts.
// **And every frame of `src/` it came through**: a call that only hands her on
// (`ParkTrain.endRide` → the train she is on → its `alight`) is a placement
// site too, and driven when a placement passed through it — the first frame
// alone named only the last hand, so a delegating site read "never driven"
// however often it ran.
const PLACEMENTS = ['endRide', 'teleportTo', 'teleport', 'beginRide'] as const;
type Placement = (typeof PLACEMENTS)[number];
const driven = new Map<string, number>();
const placedBy = new Map<string, Placement>();
/** Every `src/` frame of `stack` outside Player.ts, innermost first, as `src/…ts:line`. */
function callerSites(stack: string | undefined): string[] {
  const found: string[] = [];
  for (const line of (stack ?? '').split('\n').slice(1)) {
    const match = /\((?:file:\/\/)?([^()]*?\/src\/[^():]+\.ts):(\d+):\d+\)|at (?:file:\/\/)?([^\s()]*?\/src\/[^():]+\.ts):(\d+):\d+/.exec(line);
    if (!match) continue;
    const file = match[1] ?? match[3] ?? '';
    const lineNo = match[2] ?? match[4] ?? '';
    if (file.endsWith('/src/entities/Player.ts')) continue;
    const site = `${file.slice(file.indexOf('/src/') + 1)}:${lineNo}`;
    if (!found.includes(site)) found.push(site);
  }
  return found;
}
/** The slowest single placement (endRide/teleportTo/teleport). */
const slowest = { ms: 0, site: '' };
/**
 * Where she stood the instant the last put-down returned, and whether in the
 * air — what "she stands where the rule put her" is asked of, so that nothing
 * the world does in the frames after (a child walking into her) can be
 * mistaken for the rule.
 */
const placed = { x: 0, z: 0, airborne: false };
let putDownCount = 0;
let putDownMsTotal = 0;
for (const name of PLACEMENTS) {
  const original = (player as unknown as Record<string, (...args: unknown[]) => unknown>)[name]!.bind(player);
  (player as unknown as Record<string, unknown>)[name] = (...args: unknown[]) => {
    const limit = Error.stackTraceLimit;
    Error.stackTraceLimit = 40; // deep enough to see every hand a placement came through
    const through = callerSites(new Error().stack);
    Error.stackTraceLimit = limit;
    const site = through[0] ?? null;
    if (site) placedBy.set(site, name);
    for (const each of through) driven.set(each, (driven.get(each) ?? 0) + 1);
    const before = player.putDowns;
    const t0 = performance.now();
    const result = original(...args);
    const ms = performance.now() - t0;
    if (player.putDowns !== before) {
      Object.assign(placed, { x: player.position.x, z: player.position.z, airborne: player.isAirborne });
      putDownCount += 1;
      putDownMsTotal += ms;
      if (ms > slowest.ms) Object.assign(slowest, { ms, site: site ?? "this check's own placement" });
    }
    return result;
  };
}

world.attachPlayer(player as never);
// Her pets' parade, built and wired as `Game` does: one parade, introduced to
// the park in `Game`'s one call (`World.attachParade`), routed by her own
// router (below, once it exists).
// `bus-in-backpack` (see the header): the cat bus's own word changed before
// her line first meets it, since she is aboard it before this check's first frame.
if (process.env['EXITS_PROVE'] === 'bus-in-backpack') {
  const holder = (world.entrance.arrival as unknown as { holder: { companion: unknown } } | null)?.holder;
  if (!holder) throw new Error('bus-in-backpack: no cat bus to change');
  holder.companion = 'in her backpack';
}
const parade = new Parade(player as never, world, camera);
scene.add(parade.group);
world.attachParade(parade);
/** The red proofs (see the header): each breaks one thing 4c or 4d is for. */
const PROVE = process.env['EXITS_PROVE'] ?? '';
const PROOFS = ['pets-stay-out', 'pets-stay-in', 'pets-count-aboard', 'seat-says-backpack', 'bus-in-backpack', 'bus-lets-go-early', 'companions-in', 'count-falling', 'host-in-doorway', 'pet-stays-choosing'];
if (PROVE && !PROOFS.includes(PROVE)) throw new Error(`EXITS_PROVE=${PROVE} is no proof this check knows (${PROOFS.join(', ')})`);
if (PROVE === 'bus-lets-go-early') {
  const arrival = world.entrance.arrival as unknown as { companionSeatPose(seat: unknown): boolean; playerPose: { walking: boolean } } | null;
  if (!arrival) throw new Error('bus-lets-go-early: no cat bus to change');
  const pose = arrival.companionSeatPose.bind(arrival);
  arrival.companionSeatPose = (seat) => (arrival.playerPose.walking ? false : pose(seat));
}
if (PROVE === 'seat-says-backpack') {
  // A holder's own word changed, the way a forgotten declaration once read:
  // the breakfast chair saying the backpack.
  // On her own, as the placement recorder above wraps it: the instance's own `beginRide`.
  const begin = player.beginRide.bind(player);
  const changed = 'a breakfast chair';
  const swapped = new Map<RideHolder, RideHolder>();
  player.beginRide = (holder: RideHolder): void => {
    if (holder.holding !== changed) return begin(holder);
    if (!swapped.has(holder)) swapped.set(holder, { holding: holder.holding, letGo: () => holder.letGo(), companion: 'in her backpack' });
    return begin(swapped.get(holder)!);
  };
}
if (PROVE === 'pet-stays-choosing') parade.callPetBack = () => undefined;
if (PROVE === 'pets-stay-out') {
  (Parade.prototype as unknown as { embark: (holder: RideHolder) => void }).embark = function (this: { aboard: unknown }, holder: RideHolder) {
    this.aboard = { holder, ride: 'not a ride', companion: null, stays: true };
  };
}
if (PROVE === 'pets-stay-in') {
  (Parade.prototype as unknown as { disembark: () => void }).disembark = function (this: { aboard: unknown }) {
    this.aboard = null;
  };
}
if (PROVE === 'pets-count-aboard') {
  (Parade.prototype as unknown as { standing: () => Iterable<unknown> }).standing = function* (this: { members: { root: { visible: boolean; position: unknown } }[] }) {
    for (const member of this.members) if (member.root.visible) yield member.root.position;
  };
}
// The trees are `Game`'s system, not `World`'s; built here as `Game` builds them.
const hudStub = { setPrompt(): void {} };
const trees = new TreeClimbing(player, world.npcs, hudStub as never, world.scenery.climbableTrees);
// The booths' chips board their rides as `Game` wires them — `World.boardStallRide`.
world.stalls.onEnter = (stallId: string) => {
  world.boardStallRide(stallId);
};
/**
 * **The floor at `(x, z)`** — the walk sampler's answer in the park, and in every
 * other space the space's own floor plate. The interiors' floors, steps and
 * the castle's decks are physics solids since #891 and the sampler no longer
 * holds them: asked, it answers with the terrain 600 m off across the planet
 * (-220 m under the hotel), and every `teleportTo` with that height found
 * "nowhere her body fits" and put her at the room's arrival instead — a door
 * walk that started 13 m from its door, a lift call from outside its band. The
 * same single owner as `Player.teleport`'s (`floorOfSpaceAt`, private).
 */
const sample = (x: number, z: number, y: number): number => {
  const space = spaceAt(x, z);
  if (space === SPACE_GARDEN) return groundNear(world.physics, x, z, y);
  return localToWorld(space, x, 0, z)?.y ?? groundNear(world.physics, x, z, y);
};
/**
 * **Where her body stands at `(x, z)` on the surface the walk sampler says is
 * there** — dropped from a step above it onto whatever is within a step (a
 * bench, a bed, a sofa is a floor of hers too), a skin over it; the surface
 * itself where nothing catches her body.
 */
function feet(x: number, z: number, from: number): number {
  return stand(x, z, from).y;
}
/**
 * The same, as the point her body stands on: dropped along up, which leans
 * out in the park, so it lands a little way across from `(x, z)` on a slope —
 * and the put-down asked at `(x, z)` with the height from there would be
 * asked about a point she cannot stand on.
 */
function stand(x: number, z: number, from: number): { x: number; y: number; z: number } {
  const y = sample(x, z, from);
  return world.physics.floorBelow(HER, x, y + BUILDING_STEP_UP, z, 2 * BUILDING_STEP_UP, { people: false }) ?? { x, y, z };
}

let elapsed = 1000;
/** Nobody touching anything — with the input system's setters a ride may call on it. */
const still = {
  moveX: 0,
  moveY: 0,
  moveAmount: 0,
  manualMoveActive: false,
  isDown: () => false,
  justPressed: () => false,
  // The hotel telly's channel keys, read while she sits at it (`SuiteTv`).
  keyJustPressed: () => false,
  setMouseCaptureActive: (): void => {},
  setNavigationMove: (): void => {},
  setNavigationSprint: (): void => {},
};
/**
 * **The fireworks' iris**, as `Game` wires it: the cut comes once it has shut, not in the frame it was asked for. Cut at
 * once, her pets were sent to their places by the bench before the parade had seen her taken there from across the park,
 * and one was asked about on its walk over the railway.
 */
const irises: { readonly cut: () => void; readonly at: number }[] = [];
if (world.fireworks) world.fireworks.onShowChange = (_on, cut) => irises.push({ cut, at: elapsed + IRIS_CLOSE_SECONDS });
function tick(seconds: number, input = still): void {
  const dt = 1 / 30;
  for (let t = 0; t < seconds - 1e-9; t += dt) {
    elapsed += dt;
    const context = { dt, elapsed, frame: Math.round(elapsed * 30), input, playerPosition: player.position, cameraForward: camera.forward };
    player.update(context as never);
    world.update(context as never);
    // `Game`'s systems, in `Game`'s order: the parade, then the trees.
    parade.update(context as never);
    trees.update(context as never);
    while (irises[0] && irises[0].at <= elapsed) irises.shift()!.cut();
    // And the physics catches up, as `Game.tick` ends every frame.
    world.physics.step(dt);
    watchCompanions(dt);
  }
}

// ------------------------------------------------------------------ 4c. her companions on every ride (the watch)

/** How many of her line were out the last frame she stood on her own feet — what each ride must give back. */
/** `null` until she has stood on her own feet once: the cat bus has her before the first frame here, her whole line with her. */
let lineOnFoot: number | null = null;
/** The holder that has her now, how long it has, and whether her line has been asked about it. */
let boarding: { holder: RideHolder; riding: number; asked: boolean; lineBefore: number } | null = null;
/** Every holder her line was asked about, once each by name, with the answer. */
const companionsAsked = new Map<string, string>();
/**
 * Rides boarded with her line waiting in her backpack for room (a put-down
 * with no room for them leaves it so), by holder, with how many waited. Her
 * companion is still seated beside her, and must be drawn there: a seat needs
 * no room (`ParadeMember.seatedFromBackpack`). Seated while waiting, it once
 * rode the whole way at pop 0, unseen.
 */
const boardedWaiting = new Map<string, number>();
/** Her whole line into her backpack, waiting for room — as a put-down with no room for them leaves it. How many went. */
function lineWaits(): number {
  const members = (parade as unknown as { members: { waiting: boolean; waitForItsPlace(): void }[] }).members;
  for (const member of members) member.waitForItsPlace();
  return members.filter((member) => member.waiting).length;
}
/**
 * **Every holder that is a seat, not a ride** — by the name it gives
 * (`RideHolder.holding`). Nothing carries her anywhere in one, and each place
 * looks after her line itself (their beds, their table), so her whole line
 * stays out. Every holder not named here is a ride: one of her line rides
 * beside her, the rest in her backpack. A new seat is added here by hand, on
 * purpose: this list, not the holder's own declaration, is what is checked.
 */
const NOT_RIDES: ReadonlySet<string> = new Set([
  'a breakfast chair',
  'an ice chair',
  // Stood at: her pets wait round her while the penguins are fed.
  'the fish bucket',
  'a hotel bed',
  'a painting',
  'a seat at the banquet',
  'a story cushion',
  'a tree',
  'a window view',
  // A show, watched from a bench: her pets sit on the grass in front of it.
  'the fireworks',
  'the keychain rack',
  // Stood at, in the arcade: her line waits round her.
  'the claw machine',
  // Her pets watch it with her, in a row in front of it (#1006).
  'the telly sofa',
]);
/** How long into a ride her line is asked: past the poof into her backpack, and the companion's first frame in its seat. */
const COMPANIONS_ASKED_AFTER = 0.3;
/** Every frame: when a holder takes her, her line is asked once she has been on it {@link COMPANIONS_ASKED_AFTER}. */
function watchCompanions(dt: number): void {
  watchSteppingOff(dt);
  const holder = player.rideHolder;
  if (!holder) {
    boarding = null;
    lineOnFoot = parade.lineNow().out;
    return;
  }
  if (!boarding || boarding.holder !== holder) boarding = { holder, riding: 0, asked: false, lineBefore: lineOnFoot ?? PETS.length };
  boarding.riding += dt;
  if (!boarding.asked && boarding.riding >= COMPANIONS_ASKED_AFTER) {
    boarding.asked = true;
    companionsAboard(holder, boarding.lineBefore);
  }
}
// ------------------------------------------------- 4c. her companion stepping off
/**
 * **Off its seat, her companion stays by her** — on every ride, from the
 * frame it leaves the seat beside her (as she gets off, or as the ride stops
 * seating it while she walks to its door) for {@link STEP_OFF_SECONDS}: never
 * further than {@link STEP_OFF_REACH} from her across the ground, never more
 * than {@link STEP_OFF_RISE} over her feet. Getting off the cat bus once threw
 * it 14 m off and 4.5 m up in one frame (QA on PR #742).
 */
const STEP_OFF_SECONDS = 3;
/** Her line's first place is a stride or two behind her; this is several. */
const STEP_OFF_REACH = 4;
/** A hop down off a seat, and a hop's height; a fling is metres. */
const STEP_OFF_RISE = 1.5;
let wasSeated = false;
let steppingOff: { what: string; left: number; far: number; high: number; moved: boolean; watched: number } | null = null;
const herLast = new Vector3();
/** Everywhere she has been since the seat was left, a frame at a time. */
const herWay: Vector3[] = [];
/** Every ride her companion stepped off, with the furthest and highest it got from her. */
const steppedOff = new Map<string, string>();
/** This check has moved her, or her line, itself: what follows is not her companion stepping off anything. */
function movedOn(): void {
  if (!steppingOff || steppingOff.moved) return;
  steppingOff.watched = STEP_OFF_SECONDS - steppingOff.left;
  steppingOff.left = 0;
  steppingOff.moved = true;
}
function watchSteppingOff(dt: number): void {
  const seated = parade.lineNow().seated > 0;
  const her = player.position;
  // Her own move out of the ride, on the frame its seat is left, is the ride
  // putting her down — the very thing asked about — not this check.
  const leftNow = wasSeated && !seated;
  const jumped = leftNow ? 0 : Math.hypot(her.x - herLast.x, her.z - herLast.z);
  const aboard = herLast.clone();
  herLast.copy(her);
  if (leftNow) steppingOff = { what: player.rideHolder?.holding ?? boarding?.holder.holding ?? 'a ride just left', left: STEP_OFF_SECONDS, far: 0, high: -Infinity, moved: false, watched: STEP_OFF_SECONDS };
  // Her way begins where she sat: the ride puts her down outside its door while
  // her companion is still in the car beside where she was.
  if (leftNow) herWay.splice(0, herWay.length, aboard);
  wasSeated = seated;
  if (!steppingOff) return;
  // This check moving her on (a walk-away, Next day, the next exit) ends the
  // window: from there her line catches up with a teleport of hers, which is
  // not her companion stepping off anything.
  if (jumped > 1) movedOn();
  const companion = parade.companionAt(0);
  if (companion && !steppingOff.moved) {
    const at = companion.root.position;
    // **From her way, not from where she has got to**: this check walks her off at once, and a companion trotting
    // 4.2 m behind her down a lift's stairs is following her, not thrown (5 rides over by 0.07-0.21 m, or a flight
    // of stairs up, main's CI, 26 Dec 2026). One thrown is far from everywhere she has been.
    herWay.push(player.position.clone());
    let from = player.position;
    let least = Infinity;
    for (const p of herWay) {
      const d = p.distanceToSquared(at);
      if (d < least) [least, from] = [d, p];
    }
    steppingOff.far = Math.max(steppingOff.far, Math.hypot(at.x - from.x, at.z - from.z));
    // Leaping over somebody in its way (`ParadeMember.leapOver`), as high as a child is tall, is its own doing and
    // no fling: asked again once it is down, and how far off it is asked all along.
    if (!companion.leaping) steppingOff.high = Math.max(steppingOff.high, altitudeAt(at.x, at.y, at.z) - altitudeAt(from.x, from.y, from.z));
  }
  steppingOff.left -= dt;
  if (steppingOff.left > 0) return;
  const { what, far, high, moved, watched } = steppingOff;
  // How long each was actually watched, said where a passing run shows it.
  if (moved) process.stderr.write(`check:exits — 4c: her companion off ${what} was watched ${watched.toFixed(2)} s of ${STEP_OFF_SECONDS} before this check moved her on; what it asserts covers those ${watched.toFixed(2)} s only\n`);
  steppingOff = null;
  const ok = far <= STEP_OFF_REACH && high <= STEP_OFF_RISE;
  steppedOff.set(what, `${what}: off its seat, her companion ${far.toFixed(2)} m from her way at the furthest and ${high.toFixed(2)} m over it at the highest in ${moved ? `${watched.toFixed(2)} s, when this check moved her on` : `${STEP_OFF_SECONDS} s`}${ok ? '' : ' — FLUNG'}`);
  if (!ok) fail(`her companion stepping off ${what}: ${far.toFixed(2)} m from her (${STEP_OFF_REACH} allowed) and ${high.toFixed(2)} m over her feet (${STEP_OFF_RISE} allowed) within ${STEP_OFF_SECONDS} s of leaving its seat`);
}

/**
 * **Her line, a moment into a ride** — what the holder declares
 * (`RideHolder.companion`), asked of the parade that owns the bodies.
 */
function companionsAboard(holder: RideHolder, before: number): void {
  const ride = holder.companion;
  const line = parade.lineNow();
  let ok: boolean;
  let wanted: string;
  // **What it is, asked of this list — never of its own declaration.** A seat
  // that declared itself a ride (or forgot to say) stowed her whole line with
  // every check green, because this took each holder's word for what it was.
  const isRide = !NOT_RIDES.has(holder.holding);
  if (isRide !== (ride !== 'not a ride') || ride === 'in her backpack') {
    ok = false;
    wanted = isRide
      ? `one of her line beside her on ${holder.holding} — a ride (Jim, 19 Oct 2026: "one rides on the seat alongside the player"), declared ${typeof ride === 'object' ? 'a seat beside her' : `'${ride}'`}`
      : `all of her line still out — ${holder.holding} is a seat, not a ride (NOT_RIDES), declared ${typeof ride === 'object' ? 'a seat beside her' : `'${ride}'`}`;
  } else if (ride === 'not a ride') {
    ok = line.out === before && line.seated === 0;
    wanted = `all ${before} of her line still out — not a ride`;
  } else if (typeof ride === 'object') {
    ok = before === 0 ? line.out === 0 : line.out === 1 && line.seated === 1 && line.unseen === 0;
    wanted = 'one out, drawn in its seat beside her, the rest in her backpack';
  } else if (ride === 'carried by the ride') {
    ok = before === 0 ? line.out === 0 : line.out === 1 && line.unseen === 0;
    wanted = 'one out, drawn, carried down the chute behind her, the rest in her backpack';
  } else if (ride === 'every one carried by the ride') {
    ok = line.out === before && line.seated === before && line.unseen === 0;
    wanted = `all ${before} of her line out, each in a seat of its own under its own chute (jumping out of the hot air balloon)`;
  } else if (ride === 'each after her, by the ride') {
    ok = line.out === before && line.seated === 0;
    wanted = `all ${before} of her line out, to come down after her one at a time`;
  } else if (ride === 'drawn by the ride') {
    ok = line.out === 0 && world.ferrisWheel.companionsAboard === (before === 0 ? 0 : 1);
    wanted = `none of her line out, and ${before === 0 ? 'nobody' : 'her companion'} in the car's own chair (it seats ${world.ferrisWheel.companionsAboard})`;
  } else {
    ok = line.out === 0;
    wanted = 'all of her line in her backpack — no room beside her';
  }
  const waited = boardedWaiting.has(holder.holding) ? `, boarded with ${boardedWaiting.get(holder.holding)} of her line waiting in her backpack` : '';
  const verdict = `${holder.holding}${waited}: ${line.out} of her ${before} out, ${line.seated} in a seat, ${line.unseen} riding unseen — ${ok ? 'as declared' : `WANTED ${wanted}`}`;
  if (!companionsAsked.has(holder.holding) || !ok || waited) companionsAsked.set(holder.holding, verdict);
  if (!ok) fail(`her companions on ${holder.holding}${waited}: ${line.out} of her ${before} out, ${line.seated} in a seat beside her, ${line.unseen} riding with her unseen — wanted ${wanted}`);
}
/**
 * **Off the ride, all of them back out with her** — none still riding, none
 * inside anything (`deepestSolidOverlap` at a companion's own size, the
 * put-down rule's tolerance), none on the railway (the train's own answer).
 * A companion in a bed or at the pets' table is where its routine put it, and
 * is not asked where it stands.
 *
 * **Open: the reptile house's tortoise walks into a pet stood on its lap**, and
 * whether one stands there turns on where it had pottered to. Counted on 29 Dec
 * 2026: main b0fe337d9, 0 of 4 whole runs (three with the start moved on a
 * little) and 0 of 180 rides alone, but 1 of 60 with a pet put by the lap's
 * first bend as she hopped off; the ferris booth's branch, red on its commit
 * 105086f43 and green on the next, with no pet or tortoise code changed.
 */
function companionsBack(what: string, before: number): void {
  const line = parade.lineNow();
  if (line.seated > 0 || line.sliding > 0) fail(`${what}: ${line.seated + line.sliding} of her line still riding after she got off`);
  if (line.out < before) fail(`${what}: only ${line.out} of the ${before} of her line out before the ride came back out of her backpack`);
  for (let slot = 0; slot < line.out; slot += 1) {
    const member = parade.companionAt(slot);
    if (!member) continue;
    const state = parade.petState(member.uid);
    if (state && state.bedPhase !== null) continue;
    // Still in her backpack, till she has walked its place out: it stands nowhere.
    if (member.waiting) continue;
    const at = member.root.position;
    upFor(at.x, at.y, at.z, _insideUp);
    const lift = 2 * SKIN;
    const inside = !physics.standsClear(COMPANION_INSIDE, at.x + _insideUp.x * lift, at.y + _insideUp.y * lift, at.z + _insideUp.z * lift, { people: false });
    if (inside) fail(`${what}: ${member.displayName} came back out inside something, at (${at.x.toFixed(2)}, ${at.y.toFixed(2)}, ${at.z.toFixed(2)})${member.waiting ? ', waiting in her backpack' : ''}, she at (${player.position.x.toFixed(2)}, ${player.position.y.toFixed(2)}, ${player.position.z.toFixed(2)}); round it (within 5 cm): ${around(world.physics, at, 0.05)}`);
    if (world.train.onTheLine(at.x, at.y, at.z, PARADE_MEMBER_RADIUS)) fail(`${what}: ${member.displayName} came back out on the railway, at (${at.x.toFixed(2)}, ${at.z.toFixed(2)})`);
  }
}
/** How tall a companion stands — the tallest walks 1.53 m (`PET_RENDER_HEIGHT`, the puff and the snakes). */
const COMPANION_HEIGHT = 1.55;
/** A companion's own size less two skins: what `standsClear` (which inflates by a skin) calls inside something. */
const COMPANION_INSIDE = { radius: PARADE_MEMBER_RADIUS - 2 * SKIN, height: COMPANION_HEIGHT - 4 * SKIN };

// ------------------------------------------------------------------ 1b. the walk-out instrument

/**
 * **Can she get away from here on her own body?** A real `Player`, stood at
 * `(x, y, z)` and stepped by its own `update`, then `alongside` (in the
 * park, her parade), then the physics (as `Game.tick` steps them), the stick held each of eight ways for
 * {@link WALK_OUT_SECONDS} — walking, and then, if walking did not get her
 * `enough`, the same eight ways jumping every time she lands. The farthest
 * she gets from the spot, across the ground.
 *
 * This is what replaced the put-down rule's own reachability flood (#891):
 * the rule now only finds where her body fits, and this asks the body whether
 * it can leave — the body's answer, not the router's, so it cannot share the
 * router's blind spots (the review of 503bd56f found the router's start rule
 * calling sealed nooks open, and every instrument that asked only the router
 * agreed with it).
 *
 * Every frame of every walk also asks **whether she is inside anything**
 * (`Physics.standsClear` at her body's feet, people aside) and how far the
 * frame moved her: nothing but her own walk may move her, so no frame may
 * carry her further than {@link FRAME_REACH}. Both are collected for every
 * walk in the check and asserted at the end.
 *
 * `enough`, when given, stops at the first walk that gets that far — the
 * sweep's question is only "can she get {@link WALK_AWAY} m?".
 */
interface WalkOut {
  /** The farthest she got, and the farthest walking alone got. */
  readonly farthest: number;
  readonly walking: number;
  /** Frames her body was inside something, the first of them, and the longest frame. */
  readonly inside: number;
  readonly firstInside: string;
  readonly largestFrame: number;
  /** Where that frame was: the heading, the moment, and from and to. */
  readonly largestAt: string;
}
/** How long each way is held, seconds. */
const WALK_OUT_SECONDS = 2.5;
const WALK_OUT_DT = 1 / 30;
const _walkUp = new Vector3();
/**
 * The most one frame of walking may move her, along her own ground (her rise
 * along her up is not a walk: see {@link walkOut}): a sprint's frame, and a
 * margin for her step's nudge onto an edge (`CharacterBody.stepUp`).
 */
const FRAME_REACH = PLAYER_MAX_SPEED * PLAYER_SPRINT_MULTIPLIER * WALK_OUT_DT + 0.15;
function bodyOf(who: Player): CharacterBody {
  return (who as unknown as { body: CharacterBody }).body;
}
/**
 * Her body less two skins all round, on the same middle: what a solid must
 * reach into for her to be **inside** it. `Physics.standsClear` asks with up
 * to a skin's extra round whatever it is given, so a solid has to come more
 * than a skin into her real body to count — past the contact skin the
 * character controller keeps her at, where every wall she leans on and every
 * floor she stands on already is.
 */
const INSIDE = { radius: HER.radius - 2 * SKIN, height: HER.height - 4 * SKIN };
const _insideUp = new Vector3();
/**
 * **What is round her body** with her feet at `feet` — every solid within
 * `slack` of it, by name (her own collider aside): for a failure message, so
 * a child stuck or a body inside something says what it is stuck in.
 */
function around(physics: Physics, feet: { readonly x: number; readonly y: number; readonly z: number }, slack: number, own?: CharacterBody): string {
  const up = upFor(feet.x, feet.y, feet.z, new Vector3());
  const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), up); // flat-ok: her capsule is built along +Y, turned onto the local up
  const shape = new physics.R.Capsule(Math.max(0, HER.height / 2 - HER.radius), HER.radius + slack);
  const names: string[] = [];
  physics.world.intersectionsWithShape(
    { x: feet.x + (up.x * HER.height) / 2, y: feet.y + (up.y * HER.height) / 2, z: feet.z + (up.z * HER.height) / 2 },
    { x: turn.x, y: turn.y, z: turn.z, w: turn.w },
    shape,
    (collider) => {
      if (collider.handle !== own?.collider.handle) names.push(physics.infoOf(collider)?.what ?? `collider ${collider.handle}`);
      return true;
    },
  );
  return names.length > 0 ? [...new Set(names)].join(', ') : 'nothing';
}
// `standsClear` inflates what it is asked by a skin, so INSIDE (her less two skins)
// is probed at her less ONE skin: `around` must name what that probe sees, at
// `-SKIN`. Named at `-2 * SKIN` it saw a smaller body and said "in nothing" for
// every solid 1-2 skins deep (8 Dec: 9 of 20 "inside something" walks).
function insideAnything(physics: Physics, feet: { readonly x: number; readonly y: number; readonly z: number }): boolean {
  upFor(feet.x, feet.y, feet.z, _insideUp);
  const lift = 2 * SKIN;
  return !physics.standsClear(INSIDE, feet.x + _insideUp.x * lift, feet.y + _insideUp.y * lift, feet.z + _insideUp.z * lift, { people: false });
}
/** `EXITS_TRACE=x,z[,heading index]` — every frame of the walk-outs that start within 0.3 m of (x, z), on stderr (a question, never in the chain). */
const TRACE = process.env['EXITS_TRACE'] ? process.env['EXITS_TRACE'].split(',').map(Number) : null;
/**
 * `EXITS_TRACE_FAR=1` — every frame of any walk-out that moves her further
 * than {@link FRAME_REACH}, on stderr, split by what moved her: her own move
 * (and which of the body's own moves inside it went far), her companions'
 * frame, and the world's step (pushed out of something, carried by her
 * ground) — with the frames before it. A question, never in the chain.
 */
const TRACE_FAR = process.env['EXITS_TRACE_FAR'] === '1';
const farMoves: string[] = [];
const farHooked = new WeakSet<object>();
/** Wraps the body's own moves, once, to say which of them moved her far on a frame (`EXITS_TRACE_FAR`). */
function hookFarMoves(body: CharacterBody): void {
  if (farHooked.has(body)) return;
  farHooked.add(body);
  const own = body as unknown as Record<string, (...args: unknown[]) => unknown> & { feet: Vector3 };
  for (const name of ['stepUp', 'slideAlong', 'leavePerch', 'walkFlat', 'sweep', 'snapDown', 'pushOut', 'carryOn']) {
    const original = own[name];
    if (typeof original !== 'function') continue;
    own[name] = (...args: unknown[]): unknown => {
      const before = own.feet.clone();
      const result = original.apply(body, args);
      const went = own.feet.distanceTo(before);
      if (went > 0.05) farMoves.push(`${name} ${went.toFixed(3)} m to (${own.feet.x.toFixed(3)}, ${own.feet.y.toFixed(3)}, ${own.feet.z.toFixed(3)})`);
      return result;
    };
  }
}
const farRing: string[] = [];
const traceLines: string[] = [];
let traced = false;
let traceAfter = 0;
function walkOut(who: Player, physics: Physics, x: number, y: number, z: number, enough = Infinity, alongside?: (context: never) => void, putThere?: () => void): WalkOut {
  const body = bodyOf(who);
  let farthest = 0;
  let walking = 0;
  let inside = 0;
  let firstInside = '';
  let largestFrame = 0;
  let largestAt = '';
  for (const jumping of [false, true]) {
    for (let k = 0; k < 8 && farthest < enough; k += 1) {
      const heading = (k * Math.PI) / 4;
      const stick = stickAlong(Math.sin(heading), Math.cos(heading));
      const input = jumping ? { ...stick, justPressed: (key: string) => key === 'jump' } : stick;
      who.position.set(x, y, z);
      who.previousPosition.copy(who.position);
      who.launch(0);
      for (let t = 0; t < WALK_OUT_SECONDS && farthest < enough; t += WALK_OUT_DT) {
        const px = who.position.x;
        const py = who.position.y;
        const pz = who.position.z;
        elapsed += WALK_OUT_DT;
        const context = { dt: WALK_OUT_DT, elapsed, frame: Math.round(elapsed * 30), input, playerPosition: who.position, cameraForward: camera.forward } as never;
        if (TRACE_FAR) {
          hookFarMoves(body);
          farMoves.length = 0;
        }
        who.update(context);
        const afterOwn = TRACE_FAR ? `her move to (${f2(body.feet.x)}, ${f2(body.feet.y)}, ${f2(body.feet.z)}) [${farMoves.join('; ')}]` : '';
        // Put back on her spot for each heading, as a placement: once her body
        // is there, what walks with her comes with her and forms up round it,
        // never left standing where she is put.
        if (t === 0) putThere?.();
        alongside?.(context);
        const afterLine = TRACE_FAR ? `after her line (${f2(body.feet.x)}, ${f2(body.feet.y)}, ${f2(body.feet.z)})` : '';
        if (TRACE_FAR) farMoves.length = 0;
        physics.step(WALK_OUT_DT);
        // The frame she was stood there in is the stand, not a walk. And her
        // walk is along her own ground: what the frame moved her along her up
        // is a step's or a jump's rise, and her up leans off the world's y away
        // from the park's middle (14.5° where the slide's landing walks out at
        // its pit's rim), so measured in the world's x and z a 0.51 m step up
        // there read as 0.13 m more walking.
        upFor(px, py, pz, _walkUp);
        const dx = who.position.x - px;
        const dy = who.position.y - py; // flat-ok: one component of the frame's 3-D move, whose part along her up is taken off next
        const dz = who.position.z - pz;
        const rise = dx * _walkUp.x + dy * _walkUp.y + dz * _walkUp.z;
        const frameMetres = Math.hypot(dx - _walkUp.x * rise, dy - _walkUp.y * rise, dz - _walkUp.z * rise);
        if (t > 0 && frameMetres > largestFrame) {
          largestFrame = frameMetres;
          largestAt =
            `walking out from (${f2(x)}, ${f2(y)}, ${f2(z)}) [EXITS_TRACE=${x.toFixed(2)},${z.toFixed(2)},${k}], heading ${k * 45}°${jumping ? ', jumping' : ''}, ${t.toFixed(2)} s in, ` +
            `from (${f2(px)}, ${f2(py)}, ${f2(pz)}) to (${f2(who.position.x)}, ${f2(who.position.y)}, ${f2(who.position.z)}); ` +
            `the physics' own share of it: pushed out of something (${f2(body.pushed.x)}, ${f2(body.pushed.y)}, ${f2(body.pushed.z)}), carried by her ground (${f2(body.carried.x)}, ${f2(body.carried.y)}, ${f2(body.carried.z)}); ` +
            `round her: ${around(physics, body.feet, 0.05, body)}`;
        }
        if (TRACE_FAR) {
          const line =
            `FAR t ${t.toFixed(3)} k ${k}${jumping ? ' jump' : ''} start (${f2(x)}, ${f2(y)}, ${f2(z)}): ${frameMetres.toFixed(3)} m, from (${px.toFixed(3)}, ${py.toFixed(3)}, ${pz.toFixed(3)}); ` +
            `${afterOwn}; ${afterLine}; the step [${farMoves.join('; ')}] pushed (${f2(body.pushed.x)}, ${f2(body.pushed.y)}, ${f2(body.pushed.z)}) carried (${f2(body.carried.x)}, ${f2(body.carried.y)}, ${f2(body.carried.z)}) ` +
            `to (${who.position.x.toFixed(3)}, ${who.position.y.toFixed(3)}, ${who.position.z.toFixed(3)}); grounded ${body.grounded}; round her: ${around(physics, body.feet, 0.05, body)}`;
          if (t === 0) farRing.length = 0;
          farRing.push(line);
          if (farRing.length > 6) farRing.shift();
          if (t > 0 && frameMetres > FRAME_REACH) {
            console.error(`FAR ---- a frame of ${frameMetres.toFixed(3)} m (EXITS_TRACE_FAR):`);
            for (const each of farRing) console.error(each);
          }
        }
        farthest = Math.max(farthest, Math.hypot(who.position.x - x, who.position.z - z));
        const feet = body.feet;
        if (TRACE && Math.hypot(x - TRACE[0]!, z - TRACE[1]!) < 0.3 && (TRACE[2] === undefined || TRACE[2] === k)) {
          console.error(
            `TRACE t ${t.toFixed(3)} k ${k}${jumping ? ' jump' : ''} start (${x.toFixed(2)}, ${z.toFixed(2)}): from (${px.toFixed(3)}, ${pz.toFixed(3)}) to (${feet.x.toFixed(3)}, ${feet.y.toFixed(3)}, ${feet.z.toFixed(3)}) ` +
              `pushed (${body.pushed.x.toFixed(3)}, ${body.pushed.y.toFixed(3)}, ${body.pushed.z.toFixed(3)}) carried (${body.carried.x.toFixed(3)}, ${body.carried.y.toFixed(3)}, ${body.carried.z.toFixed(3)}) velocity (${body.velocity.x.toFixed(2)}, ${body.velocity.z.toFixed(2)}) grounded ${body.grounded} ` +
              `inside ${insideAnything(physics, feet)}; round her: ${around(physics, feet, 0.05, body)}; her line: ${parade.lineNow().out} out`,
          );
        } else if (TRACE) {
          traceLines.push(
            `TRACE t ${t.toFixed(3)} k ${k}${jumping ? ' jump' : ''} start (${x.toFixed(2)}, ${z.toFixed(2)}): from (${px.toFixed(3)}, ${pz.toFixed(3)}) to (${feet.x.toFixed(3)}, ${feet.y.toFixed(3)}, ${feet.z.toFixed(3)}) ` +
              `pushed (${body.pushed.x.toFixed(3)}, ${body.pushed.y.toFixed(3)}, ${body.pushed.z.toFixed(3)}) carried (${body.carried.x.toFixed(3)}, ${body.carried.y.toFixed(3)}, ${body.carried.z.toFixed(3)}) velocity (${body.velocity.x.toFixed(2)}, ${body.velocity.z.toFixed(2)}) ` +
              `inside ${insideAnything(physics, feet)}; round her: ${around(physics, feet, 0.05, body)}`,
          );
          if (traceLines.length > 12) traceLines.shift();
          if (traceAfter > 0) {
            console.error(traceLines[traceLines.length - 1]);
            traceAfter -= 1;
          } else if (!traced && insideAnything(physics, feet) && Math.hypot(feet.x - TRACE[0]!, feet.z - TRACE[1]!) < 1) {
            traced = true;
            for (const line of traceLines) console.error(line);
            traceAfter = 4;
          }
        }
        if (insideAnything(physics, feet)) {
          inside += 1;
          firstInside ||= `(${feet.x.toFixed(2)}, ${feet.y.toFixed(2)}, ${feet.z.toFixed(2)}) heading ${k * 45}°${jumping ? ', jumping' : ''}, in ${around(physics, feet, -SKIN, body)}`;
        }
      }
    }
    if (!jumping) walking = farthest;
    if (farthest >= enough) break;
  }
  who.position.set(x, y, z);
  who.previousPosition.copy(who.position);
  who.launch(0);
  return { farthest, walking, inside, firstInside, largestFrame, largestAt };
}


/**
 * **The instrument's controls, on benches of its own** — a real `Player` on a
 * world with nothing in it but a floor and the case. Before anything below is
 * read: open floor and a knee-high ring must say "out" by walking, a waist-high
 * ring "out" by jumping only, and four walls she cannot jump, a box she only
 * just fits in and a crate in a sealed pit "trapped" — or the instrument
 * cannot tell them apart and nothing below means anything.
 *
 * The sealed cases are also where the put-down rule's old clauses went: the
 * rule no longer floods for a way out, and puts her down in each of them
 * exactly where asked, because her body fits there (said on every run). That
 * no exit in the game does so is this instrument's to show, on every put-down
 * the check makes.
 */
{
  interface Case {
    readonly what: string;
    readonly build: (physics: Physics) => void;
    readonly at: { x: number; y: number; z: number };
    readonly wanted: 'walks out' | 'jumps out' | 'trapped';
  }
  const cases: Case[] = [
    { what: 'open floor', build: () => {}, at: { x: 0, y: 0, z: 0 }, wanted: 'walks out' },
    { what: 'a knee-high ring (0.40 m)', build: (p) => walledRing(p, 0, 0, 1.6, 0.4, 0.4), at: { x: 0, y: 0, z: 0 }, wanted: 'walks out' },
    { what: 'a waist-high ring (1.00 m)', build: (p) => walledRing(p, 0, 0, 1.6, 0.4, 1), at: { x: 0, y: 0, z: 0 }, wanted: 'jumps out' },
    { what: `a sealed pocket (${f2(SEALED)} m walls, 2.4 m inside)`, build: (p) => walledRing(p, 0, 0, 1.6, 0.4, SEALED), at: { x: 0, y: 0, z: 0 }, wanted: 'trapped' },
    ...[0.66, 0.72, 0.8].map((innerHalf): Case => ({
      what: `a sealed box ${(innerHalf * 2).toFixed(2)} m inside`,
      build: (p) => walledRing(p, 0.2, 0, innerHalf + 0.1, 0.2, SEALED),
      at: { x: 0.2, y: 0, z: 0 },
      wanted: 'trapped',
    })),
    { what: "a 0.90 m crate's top, on open floor", build: (p) => box(p, 0, 0, 0.6, 0.6, 0.9, 'crate'), at: { x: 0, y: 0.9, z: 0 }, wanted: 'walks out' },
    {
      // Room to get down beside the crate (1.3 m from its sides to the wall,
      // her body is 1.24 m across) and nowhere in the pit 1.5 m from its middle.
      what: "a 0.90 m crate's top, in a sealed round pit 3.4 m across",
      build: (p) => {
        roundPit(p, 0, 0, 1.7, 0.4, 0.9 + SEALED);
        box(p, 0, 0, 0.4, 0.4, 0.9, 'crate');
      },
      at: { x: 0, y: 0.9, z: 0 },
      wanted: 'trapped',
    },
  ];
  // The "inside anything" probe's own control: her feet on open floor are in
  // nothing; stood with her middle 0.3 m into a post's side (a solid
  // 0.3 m into her body), and with her feet 5 cm down into the floor, she is
  // inside something — or "inside on 0 frames" below could never be anything else.
  {
    const physics = bench();
    physics.addStatic(physics.R.ColliderDesc.cylinder(0.75, 0.3).setTranslation(0, 0.75, 0), 'post');
    physics.stepWorld();
    const open = insideAnything(physics, { x: 5, y: SKIN, z: 5 });
    const intoPost = insideAnything(physics, { x: 0.3 + HER.radius - 0.3, y: SKIN, z: 0 });
    const intoFloor = insideAnything(physics, { x: 5, y: -0.05, z: 5 });
    const resting = insideAnything(physics, { x: 0.3 + HER.radius + SKIN, y: SKIN, z: 0 });
    if (open || resting || !intoPost || !intoFloor) {
      fail(
        `instrument CONTROL: the "inside anything" probe says open floor ${open}, leaning on a post ${resting}, ` +
          `0.3 m into a post ${intoPost}, 5 cm into the floor ${intoFloor} — wanted false, false, true, true`,
      );
    }
    notes.push(`instrument controls, on benches: the inside probe — open floor ${open}, leaning on a post ${resting}, 0.3 m into it ${intoPost}, 5 cm into the floor ${intoFloor}`);
    physics.dispose();
  }
  const verdicts: string[] = [];
  for (const c of cases) {
    const physics = new Physics();
    slab(physics);
    c.build(physics);
    physics.stepWorld();
    const who = quietly(() => new Player(physics, camera, new Vector3(c.at.x, c.at.y, c.at.z)));
    who.teleportTo(c.at.x, c.at.y, c.at.z);
    const spot = who.lastPutDown;
    // The instrument is asked of the case's own spot, her body stood on it as
    // the rule stands a body: the rule itself refuses a spot she cannot walk
    // away from (#895), so in the trapped cases it puts her outside, and the
    // instrument would never be asked about a pocket at all.
    const stood = physics.standingSpot(HER, c.at.x, c.at.y, c.at.z, 0);
    const placedAt = stood ? new Vector3(stood.x, stood.y, stood.z) : new Vector3(c.at.x, c.at.y, c.at.z);
    physics.step(0);
    const walked = walkOut(who, physics, placedAt.x, placedAt.y, placedAt.z);
    const said = walked.walking >= WALK_AWAY ? 'walks out' : walked.farthest >= WALK_AWAY ? 'jumps out' : 'trapped';
    verdicts.push(
      `${c.what}: the rule ${spot && spot.moved > 0 ? `puts her ${f2(spot.moved)} m off` : 'leaves her where asked'}; from the spot itself ${said} ` +
        `(walking ${f2(walked.walking)} m, jumping too ${f2(walked.farthest)} m; inside anything on ${walked.inside} frames)`,
    );
    if (said !== c.wanted) fail(`instrument CONTROL: ${c.what} — the walk-out says "${said}", wanted "${c.wanted}" (walking ${f2(walked.walking)} m, with jumps ${f2(walked.farthest)} m)`);
    if (walked.inside > 0) fail(`instrument CONTROL: ${c.what} — her body was inside something on ${walked.inside} frames, first at ${walked.firstInside}`);
    // A Player is torn down with her world: nothing else holds this one.
    physics.dispose();
  }
  notes.push(`instrument controls, on benches: ${verdicts.join('; ')}`);
}

// ------------------------------------------------------------------ 2. the instrument

/** The router, exactly as `Game` builds it, from its one owner — following the play bounds of the space she is in. */
const router = playerNavGrid(world);
parade.setNavGrid(router);
/** The rule, asked for a spot exactly as `Player` asks it. */
function putDownAt(x: number, y: number, z: number): ReturnType<typeof putDown> {
  return putDown(world.physics, { x, y, z }, PLAYER_PUT_DOWN, { exclude: bodyOf(player).collider });
}
/** The space's way out: its open area's first point — the arrival a door or lift lands her on. */
function wayOut(x: number, z: number): { x: number; z: number } | null {
  return world.openAreaAt(x, z)[0] ?? null;
}
/**
 * **Can she get from where she stands to the way out of the space she is in?**
 * The router first — a tap's route, cheap, and it says yes almost everywhere.
 * Where it says no, her body is asked ({@link bodyReaches}), and its answer
 * stands: the router's lattice is built from the physics world's shapes, a
 * coarser reading than the casts her body makes (#891), and the measured case that made
 * this so — the hotel.garden painting's put-down, where the router said
 * "cannot reach" and her body walked to 0.32 m of the way out — would
 * otherwise fail the check for the router's mistake. Each such case is listed
 * in the report.
 */
function walksOut(): { out: boolean; why: string } {
  const p = player.position;
  const door = wayOut(p.x, p.z);
  if (!door) return { out: false, why: `no way out known for ${spaceAt(p.x, p.z)}` };
  const routed = routerWalksOut(door);
  if (routed.out) return routed;
  const reached = bodyReaches(p.clone(), door);
  if (reached <= REACHED) {
    routerWrong.push(`${spaceAt(p.x, p.z)} at (${f2(p.x)}, ${f2(p.y)}, ${f2(p.z)}): ${routed.why}; her body got to ${f2(reached)} m of it`);
    return { out: true, why: '' };
  }
  return { out: false, why: `${routed.why}, and her body got no nearer than ${f2(reached)} m in ${BODY_SEARCH_PLACES} places` };
}
/** The router's answer alone: can its lattice flood from her feet reach the way out? */
function routerWalksOut(door: { x: number; z: number }): { out: boolean; why: string } {
  const p = player.position;
  const flood = router.floodFrom(p.x, p.z, p.y);
  if (!flood) return { out: false, why: 'the router has no lattice where she stands' };
  const doorY = sample(door.x, door.z, p.y + 3);
  const out = flood.has(door.x, door.z, doorY) || nearAnyReached(flood, door);
  return { out, why: out ? '' : `the router cannot reach the way out at (${door.x.toFixed(1)}, ${door.z.toFixed(1)})` };
}
/** Near enough the way out to be on it: her own radius. */
const REACHED = PLAYER_RADIUS;
/** How many places her body may stand in, on its way to a way out, before the search gives up. */
const BODY_SEARCH_PLACES = 400;
/** Where the router said "cannot reach" and her body went there. */
const routerWrong: string[] = [];
/** How long a walk's end may take to come down onto something before it counts as falling, seconds: a jump's whole flight, with room. */
const COME_TO_REST = 0.6;
/**
 * **How near her body gets to `door` from `from`**, walking and jumping:
 * nearest-first over the places she comes to rest, from each a short walk
 * (0.4 s, then 0.4 s to stop) each of eight ways, with and without a jump,
 * stopping at {@link REACHED} or after {@link BODY_SEARCH_PLACES} places.
 * The real `Player` and the physics, as {@link walkOut} steps them; she is
 * stood back where she was after.
 *
 * **Only where she comes to rest.** A walk that ends with her still falling
 * ({@link COME_TO_REST} after it) is no place, and is neither measured nor
 * walked on from: nearness is across the ground, and a body falling past the
 * way out is not at it. It once was — put down on the lip of the Reptile
 * House's floor slab outside its south wall (#891), she walked off into the
 * void, and her body "got to 0.60 m of" the way out while falling past it,
 * 20 m under the floor, three runs in a row green. The ledge control below
 * holds the search to this, and `EXITS_PROVE=count-falling` counts the falls
 * again.
 */
function bodyReaches(from: Vector3, door: { x: number; z: number }, jumps: readonly boolean[] = [false, true]): number {
  const dt = 1 / 30;
  const hold = (input: typeof still, seconds: number): void => {
    for (let t = 0; t < seconds; t += dt) {
      elapsed += dt;
      const context = { dt, elapsed, frame: Math.round(elapsed * 30), input, playerPosition: player.position, cameraForward: camera.forward } as never;
      player.update(context);
      alongside(context);
      world.physics.step(dt);
    }
  };
  const away = (p: Vector3): number => Math.hypot(p.x - door.x, p.z - door.z);
  const key = (p: Vector3): string => `${Math.round(p.x / 0.4)},${Math.round(p.y / 0.3)},${Math.round(p.z / 0.4)}`;
  const seen = new Set<string>([key(from)]);
  const open: Vector3[] = [from.clone()];
  let best = away(from);
  let places = 0;
  while (open.length > 0 && best > REACHED && places < BODY_SEARCH_PLACES) {
    open.sort((a, b) => away(a) - away(b));
    const at = open.shift()!;
    places += 1;
    for (let k = 0; k < 8 && best > REACHED; k += 1) {
      for (const jump of jumps) {
        const stick = stickAlong(Math.sin((k * Math.PI) / 4), Math.cos((k * Math.PI) / 4));
        player.position.copy(at);
        player.previousPosition.copy(at);
        player.launch(0);
        hold(jump ? { ...stick, justPressed: (name: string) => name === 'jump' } : stick, 0.4);
        hold(still, 0.4);
        for (let t = 0; t < COME_TO_REST && player.isAirborne; t += dt) hold(still, dt);
        if (player.isAirborne && PROVE !== 'count-falling') continue;
        const now = player.position.clone();
        best = Math.min(best, away(now));
        if (!seen.has(key(now))) {
          seen.add(key(now));
          open.push(now);
        }
      }
    }
  }
  player.position.copy(from);
  player.previousPosition.copy(from);
  player.launch(0);
  return best;
}
/**
 * **Her companions out of the world, for the one thing that must be hers alone.**
 * The pocket control below asks whether the *instrument* can say "trapped"; with
 * her line formed up inside the pocket with her — a pet's capsule touching hers
 * from the first frame — her body was moved 2.4 m in that one frame, out through
 * a 0.4 m wall and a 3 m-high pocket (trace, 8 Dec: first frame (-1.60, 45.60)
 * to (-1.10, 47.98), pocket wall at z 47.0-47.4, three pets within 0.8 m of
 * her start). That is the controller shoving her out of a touch it starts in
 * (#891, reported: a game-body question, not this instrument's), and it makes a
 * sealed pocket read "out". So the control runs without them, **and says so**;
 * the walks in the real park keep them, because they are the park's.
 */
function withoutCompanions<T>(run: () => T): { value: T; taken: number } {
  const own = bodyOf(player).collider;
  const taken: Collider[] = [];
  if (process.env['EXITS_PROVE'] === 'companions-in') return { value: run(), taken: 0 };
  world.physics.world.forEachCollider((c) => {
    if (c !== own && c.isEnabled() && c.collisionGroups() === PEOPLE_GROUPS && `${world.physics.infoOf(c)?.what}`.startsWith('companion')) taken.push(c);
  });
  for (const c of taken) c.setEnabled(false);
  companionsAside = true;
  world.physics.stepWorld();
  try {
    return { value: run(), taken: taken.length };
  } finally {
    companionsAside = false;
    for (const c of taken) c.setEnabled(true);
    world.physics.stepWorld();
  }
}
/** Every walk-out in the park, and what they saw: the shortest, the ones that needed a jump, any frame inside anything, the longest frame. */
let walksWatched = 0;
const nearest = { walked: Infinity, what: '' };
const neededJumps: string[] = [];
const insideOnWalks: string[] = [];
const largestWalkFrame = { metres: 0, what: '' };
/** Folds one walk-out into the tallies above. */
function noteWalk(what: string, walked: WalkOut): void {
  walksWatched += 1;
  if (walked.inside > 0) insideOnWalks.push(`${what}: inside something on ${walked.inside} frame(s), first at ${walked.firstInside}`);
  if (walked.largestFrame > largestWalkFrame.metres) Object.assign(largestWalkFrame, { metres: walked.largestFrame, what: `${what}: ${walked.largestAt}` });
}
/**
 * What walks with her on a walk-out in the park: her companions, as `Game`
 * steps her parade after her every frame. Solid to her (#891), and they
 * follow her — frozen where they stood, a pet at her heels would be a wall
 * she never meets in the game. Everyone else stands where they were: a
 * walk-out does not run the world (doors, rides, zones), only her and hers.
 *
 * **One solid that yields to her is stepped too: the Sky Cruiser's exit
 * gate** (`Coaster.swingGate`), which swings open as she walks up to it off
 * the exit platform, where every ride puts her down. Frozen shut, it walled
 * her in on a platform the game lets her walk off: both of the ride's
 * put-downs read "trapped" (her body no nearer than 93.6 m to the way out,
 * seed 5, 17 Dec 2026). Only the gate — the ride's own update would also seat
 * her on the entry platform mid-walk.
 */
function alongside(context: never): void {
  // Not while {@link withoutCompanions} has them out: the parade's own update
  // switches each member's body back on every frame.
  if (!companionsAside) parade.update(context);
  world.coaster.swingGate((context as { dt: number }).dt);
}
let companionsAside = false;
/** Her line formed up behind her where a walk-out puts her (not while {@link withoutCompanions} has them out). */
function formUpWithHer(): void {
  if (companionsAside) return;
  // Her line put down behind her in one frame, for the next heading: read as a companion thrown 4.21 m off the
  // Skyride's entry lift, which had been 2.46 m from her at the furthest (26 Dec 2026).
  movedOn();
  parade.formUpAroundHer();
}
/** Her walk-out from where she stands in the park, through `walkOut`. */
function walkAway(x: number, y: number, z: number, enough = Infinity, what = ''): number {
  const walked = walkOut(player, world.physics, x, y, z, enough, alongside, formUpWithHer);
  noteWalk(what || `(${f2(x)}, ${f2(y)}, ${f2(z)})`, walked);
  if (walked.walking < WALK_AWAY && walked.farthest >= WALK_AWAY) neededJumps.push(`${what}: walking ${f2(walked.walking)} m, jumping ${f2(walked.farthest)} m`);
  return walked.farthest;
}
function judgeWalkAway(what: string): void {
  const p = player.position.clone();
  const walked = walkAway(p.x, p.y, p.z, Infinity, what);
  if (walked < nearest.walked) Object.assign(nearest, { walked, what });
  if (walked < WALK_AWAY) {
    fail(
      `${what}: from (${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)}) she gets at most ${walked.toFixed(2)} m on her own body ` +
        `— eight ways, walking and jumping, ${WALK_OUT_SECONDS} s each; she must get ${WALK_AWAY} m. Round her (within 5 cm): ${around(world.physics, p, 0.05, bodyOf(player))}`,
    );
  }
}
/** Her body, asked whether it is inside anything where she stands now (people aside), during a walk the world runs. */
function watchInside(what: string): void {
  const feet = bodyOf(player).feet;
  if (insideAnything(world.physics, feet)) {
    insideOnWalks.push(`${what}: inside something at (${feet.x.toFixed(2)}, ${feet.y.toFixed(2)}, ${feet.z.toFixed(2)}) — ${around(world.physics, feet, -2 * SKIN, bodyOf(player))}`);
  }
}
/** The way out's own cell may sit inside a stamp; a reached cell within one cell of it counts. */
function nearAnyReached(flood: { forEachCell: (visit: (x: number, z: number) => void) => void }, door: { x: number; z: number }): boolean {
  let near = false;
  flood.forEachCell((x, z) => {
    if (!near && Math.hypot(x - door.x, z - door.z) <= NAV_CELL * 1.5) near = true;
  });
  return near;
}

function releaseEverywhere(): void {
  world.building.releasePlayer();
  world.hotel.releasePlayer();
  world.reptileHouse.releasePlayer();
  world.library.releasePlayer();
  world.arcade.releasePlayer();
  world.planetarium.releasePlayer();
  world.penguinHouse.releasePlayer();
}
interface SpaceVisit {
  readonly name: string;
  readonly space: SpaceId;
  enter(): void;
}
/** Every space the game has, and how a child gets into each — its own door or arrival. */
const SPACES: SpaceVisit[] = [
  {
    name: 'the park',
    space: SPACE_GARDEN,
    enter: () => {
      releaseEverywhere();
      player.teleportTo(ENTRANCE_PLAYER_X, sample(ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z, 50), ENTRANCE_PLAYER_Z, Math.PI);
    },
  },
  ...CASTLE_FLOORS.map((floor) => ({
    name: `castle: ${floor.name}`,
    space: floor.space,
    enter: () => {
      releaseEverywhere();
      world.building.enterCastleSpawn(floor.index);
    },
  })),
  ...ROOMS.map((room) => ({
    name: `hotel: ${room.space}`,
    space: room.space,
    enter: () => {
      releaseEverywhere();
      const door = world.hotel.openArea(room)[0] ?? { x: room.originX, z: room.originZ };
      // A restored save's way in, in `Game`'s own order: `Player` is built
      // standing there, the hotel adopts her (the room's bounds), and then she
      // is put down there — under the room's bounds, not the last space's.
      player.position.set(door.x, 0, door.z);
      player.previousPosition.copy(player.position);
      world.hotel.adoptRestoredPlayer();
      player.teleportTo(door.x, 0, door.z, Math.PI / 2);
    },
  })),
  {
    name: 'the Reptile House',
    space: SPACE_REPTILE_HOUSE,
    enter: () => {
      releaseEverywhere();
      world.reptileHouse.requestEnter();
    },
  },
  {
    name: 'the library',
    space: SPACE_LIBRARY,
    enter: () => {
      releaseEverywhere();
      world.library.requestEnter();
    },
  },
  {
    name: 'the arcade',
    space: SPACE_ARCADE,
    enter: () => {
      releaseEverywhere();
      world.arcade.requestEnter();
    },
  },
  {
    name: 'the planetarium',
    space: SPACE_PLANETARIUM,
    enter: () => {
      releaseEverywhere();
      world.planetarium.requestEnter();
    },
  },
  {
    name: 'the Penguin House',
    space: SPACE_PENGUIN_HOUSE,
    enter: () => {
      releaseEverywhere();
      world.penguinHouse.requestEnter();
    },
  },
];

function settle(): void {
  if (player.riding) player.letGo();
  tick(0.1);
}

// ------------------------------------------------------------------ 4d. the cat bus, ridden to the gate
// She arrives on it, as a new child does — `World.attachPlayer` put her aboard
// (`ArrivalSequence.attachPlayer`) before her parade was built, and the parade
// sent her line into her backpack as it was (no room beside her: every other
// seat is a child's). Ridden to its own hand-over at the gate, then: all of
// them back out with her.
{
  if (player.riding && player.rideHolder?.holding === 'the cat bus') {
    const startedAt = player.putDowns;
    let t = 0;
    for (; t < 60 && player.riding; t += 0.5) tick(0.5);
    if (player.riding) fail('the cat bus: still riding 60 s in — it never handed her over at the gate');
    else if (player.putDowns === startedAt) fail('the cat bus: handed her over at the gate without the put-down rule');
    else {
      tick(1);
      companionsBack(`the cat bus, ridden to the gate (${t.toFixed(0)} s)`, PETS.length);
      notes.push(`the cat bus: ridden to the gate in ${t.toFixed(0)} s, her ${PETS.length} pets in her backpack the whole way and out again with her`);
    }
  } else {
    notes.push('the cat bus: she was not aboard as the check began, so its ride to the gate asserts nothing');
  }
}

// CONTROLS on the instrument, before anything below is read.
{
  const park = SPACES[0]!;
  settle();
  park.enter();
  tick(0.3);
  const atDoor = routerWalksOut(wayOut(player.position.x, player.position.z)!);
  if (!atDoor.out) {
    fail(`instrument CONTROL: from the park's own way out the router says "trapped" (${atDoor.why}) — it measures nothing`);
  }
  // Four walls round her, on open floor 6 m into the park: solids she cannot
  // jump, stood round it — the router must say trapped in them, and her
  // body's walk-out must too and free without them, in the park as on its
  // benches. One pocket for both: the router is laid over the physics world
  // (#891), so a pocket in any other register is one it cannot see. Stood
  // along the park's up there, as everything drawn in the park stands: up
  // leans 12° at this spot, and a wall left plumb to the world's y leans
  // back from her by as much — a 78° slope, which holds her up for a jump
  // (`CharacterBody`'s `HELD_UP`) and which she climbs by jumping off it
  // again and again (measured: feet 7 m up a 3.8 m wall). A drawn wall is
  // not that.
  const cx = ENTRANCE_PLAYER_X;
  const cz = ENTRANCE_PLAYER_Z - 6;
  const physics = world.physics;
  const floorY = feet(cx, cz, 50);
  const up = upFor(cx, floorY, cz, new Vector3());
  const lean = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), up); // flat-ok: the pocket is built along +Y, turned onto the local up
  const solids = [
    [0, -1.6, 1.8, 0.2],
    [0, 1.6, 1.8, 0.2],
    [-1.6, 0, 0.2, 1.8],
    [1.6, 0, 0.2, 1.8],
  ].map(([dx, dz, hx, hz]) => {
    const centre = new Vector3(dx!, -1 + (SEALED + 1) / 2, dz!).applyQuaternion(lean).add(new Vector3(cx, floorY, cz));
    return physics.addStatic(
      physics.R.ColliderDesc.cuboid(hx!, (SEALED + 1) / 2, hz!)
        .setTranslation(centre.x, centre.y, centre.z)
        .setRotation({ x: lean.x, y: lean.y, z: lean.z, w: lean.w }),
      'control pocket',
    );
  });
  physics.stepWorld();
  // Put there raw — the rule would (rightly) refuse the pocket.
  player.position.set(cx, floorY, cz);
  const inPocket = routerWalksOut(wayOut(cx, cz)!);
  if (inPocket.out) fail('instrument CONTROL: from inside four walls the router says "out" — it cannot say "trapped", so it proves nothing');
  const door = wayOut(cx, cz)!;
  const sealedIn = withoutCompanions(() => ({
    walk: walkOut(player, physics, cx, floorY, cz, Infinity, alongside),
    reach: bodyReaches(new Vector3(cx, floorY, cz), door),
  }));
  const pocketed = sealedIn.value.walk;
  const pocketedReach = sealedIn.value.reach;
  for (const solid of solids) physics.remove(solid);
  physics.stepWorld();
  const openFloor = withoutCompanions(() => ({
    walk: walkOut(player, physics, cx, floorY, cz, Infinity, alongside),
    reach: bodyReaches(new Vector3(cx, floorY, cz), door),
  }));
  const freed = openFloor.value.walk;
  const freedReach = openFloor.value.reach;
  // A ledge over nothing, 30 m up, 2.5 m from the way out: every walk off it
  // falls past the way out long before she lands, so the only places she comes
  // to rest are on the ledge, and the search must say "cannot reach".
  const toLedge = new Vector3(cx - door.x, 0, cz - door.z).normalize();
  const ledgeAt = new Vector3(door.x + toLedge.x * 2.5, feet(door.x, door.z, 50), door.z + toLedge.z * 2.5).addScaledVector(up, 30);
  const ledge = physics.addStatic(
    physics.R.ColliderDesc.cuboid(0.8, 0.1, 0.8)
      .setTranslation(ledgeAt.x, ledgeAt.y - 0.1 * up.y, ledgeAt.z)
      .setRotation({ x: lean.x, y: lean.y, z: lean.z, w: lean.w }),
    'control ledge',
  );
  physics.stepWorld();
  const offLedge = withoutCompanions(() => bodyReaches(ledgeAt.clone(), door));
  const ledgeReach = offLedge.value;
  physics.remove(ledge);
  physics.stepWorld();
  if (ledgeReach <= REACHED) fail(`instrument CONTROL: her body on a ledge 30 m over the ground 2.5 m from the way out got to ${f2(ledgeReach)} m of it — the body search counts a fall past the way out as reaching it`);
  if (pocketed.farthest >= WALK_AWAY) fail(`instrument CONTROL: her body walled in on the park's floor got ${f2(pocketed.farthest)} m — the walk-out cannot say "trapped" there`);
  if (freed.farthest < WALK_AWAY) fail(`instrument CONTROL: her body on the same floor with the walls gone got only ${f2(freed.farthest)} m — the walk-out cannot say "out" there`);
  if (pocketedReach <= REACHED) fail(`instrument CONTROL: her body walled in got to ${f2(pocketedReach)} m of the park's way out — the body search cannot say "cannot reach"`);
  if (freedReach > REACHED) fail(`instrument CONTROL: her body with the walls gone got no nearer the park's way out than ${f2(freedReach)} m — the body search cannot say "reached"`);
  if (process.env['EXITS_STOP_AFTER'] === 'controls') {
    for (const problem of problems) console.error(`  ✗ ${problem}`);
    console.error(`check:exits stopped after the instrument controls (EXITS_STOP_AFTER=controls): ${problems.length} problem(s)`);
    process.exit(problems.length > 0 ? 1 : 0);
  }
  notes.push(
    `instrument controls: way out → the router says out=${atDoor.out}; walled pocket → out=${inPocket.out}; her body walled in on the park's floor → ${f2(pocketed.farthest)} m, ` +
      `nearest the way out ${f2(pocketedReach)} m; the walls gone → ${f2(freed.farthest)} m, nearest the way out ${f2(freedReach)} m; ` +
      `a ledge 30 m up, 2.5 m from the way out → nearest it ${f2(ledgeReach)} m, standing ` +
      `(her ${sealedIn.taken} companion(s) out of the world for these two, as a pet touching her from the first frame shoved her out through the pocket's wall)`,
  );
}

// ------------------------------------------------------------------ 2b. the rule agrees with the router

/**
 * **Wherever the router can walk her out of, the rule leaves her exactly as
 * asked.** The rule's clause 4 claims to be the router's own answer to "can she
 * walk out of here?", and this holds it to that across a sample of real points
 * in every space — every cell of every railway bridge's deck and ramps, every
 * point of every declared stair, and a stride of every space's cells at each
 * of their top surfaces (the lobby's gallery, the castle's decks — and the top
 * of whatever she stands on there, by her feet's own sampler: a bench, a bed, a
 * sofa within a step is a level of her lattice). A point is in the sample when
 * the router could stand there (`canStandAt`), her body is clear there by the
 * resolver's own test, her whole height asked, the soft boundary leaves her
 * alone, and the router's flood from the space's way out reaches it. Every one
 * of those must come back from the rule unmoved.
 */
const TOP = 500;
const AGREE_STRIDE = 3;
/**
 * **A settle, not a move**: out in the park, where up leans, the put-down
 * raises the exit a step straight up the world's y and then drops her body
 * along the leaning up (`dismount.ts`, `putDown`'s first `floorBelow`), so on
 * a sloped deck the floor it names is the floor a few centimetres across, and
 * the spot it hands back sits a centimetre off the one asked (measured 8 Dec
 * 2026: about 0.01 m on the railway bridges' 31° ramps, 192 of 296 bridge
 * points). Reported as a fault in the rule, not this check's to fix; said on
 * every run. A move of the rule's own — to another ring of its search — is a
 * quarter of a metre or more, so two skins tells the two apart.
 */
const SETTLE = 2 * SKIN;
let agreeAsked = 0;
let agreeSettled = 0;
let agreeWorstSettle = 0;
const agreeMoved: string[] = [];
const agreeBySpace: string[] = [];
for (const visit of inPart('places') ? SPACES : []) {
  settle();
  visit.enter();
  tick(0.3);
  const door = wayOut(player.position.x, player.position.z);
  if (!door) continue;
  const doorY = sample(door.x, door.z, player.position.y + 3);
  const fromDoor = router.floodFrom(door.x, door.z, doorY);
  if (!fromDoor) {
    fail(`router agreement: no flood from ${visit.name}'s way out — the clause cannot ask anything there`);
    continue;
  }
  const points: { x: number; y: number; z: number; what: string }[] = [];
  let column = 0;
  router.forEachCellCentre((x, z, blocked) => {
    column += 1;
    if (blocked || spaceAt(x, z) !== visit.space) return;
    const onBridge = world.routeBridgeCovers(x, z);
    const strided = Math.round(x / NAV_CELL) % AGREE_STRIDE === 0 && Math.round(z / NAV_CELL) % AGREE_STRIDE === 0;
    if (visit.space === SPACE_GARDEN ? !onBridge : !strided) return;
    points.push({ ...stand(x, z, TOP), what: onBridge ? 'a bridge' : 'a top surface' });
  });
  for (const connector of world.routeConnectors()) {
    for (const point of connector.points) {
      if (spaceAt(point.x, point.z) === visit.space) points.push({ x: point.x, y: point.y, z: point.z, what: 'a stair' });
    }
  }
  let asked = 0;
  let moved = 0;
  for (const point of points) {
    if (!router.canStandAt(point.x, point.z, point.y)) continue;
    if (!world.physics.standsClear(HER, point.x, point.y, point.z, { exclude: bodyOf(player).collider })) continue;
    if (!fromDoor.has(point.x, point.z, point.y)) continue;
    asked += 1;
    const spot = putDownAt(point.x, point.y, point.z);
    if (spot.found && spot.moved > 0 && spot.moved <= SETTLE) {
      agreeSettled += 1;
      agreeWorstSettle = Math.max(agreeWorstSettle, spot.moved);
    } else if (spot.moved > 0 || !spot.found) {
      moved += 1;
      agreeMoved.push(
        `${visit.name}, ${point.what} at (${point.x.toFixed(2)}, ${point.y.toFixed(2)}, ${point.z.toFixed(2)}): ` +
          `moved ${spot.moved.toFixed(2)} m to (${spot.x.toFixed(2)}, ${spot.z.toFixed(2)})${spot.found ? '' : ', found nothing'}`,
      );
    }
  }
  agreeAsked += asked;
  agreeBySpace.push(`${visit.name}: ${asked} points the router walks out of, ${moved} moved`);
}
if (inPart('places') && agreeAsked < 200) fail(`router agreement: only ${agreeAsked} points asked — too few to mean anything`);
if (agreeMoved.length > 0) {
  fail(
    `router agreement: the rule moved ${agreeMoved.length} of ${agreeAsked} points the router walks her out of exactly as given:\n      ` +
      agreeMoved.slice(0, 12).join('\n      ') +
      (agreeMoved.length > 12 ? `\n      … and ${agreeMoved.length - 12} more` : ''),
  );
}
notes.push(
  `router agreement: ${agreeAsked} points, ${agreeMoved.length} moved; ${agreeSettled} settled by under ${SETTLE} m ` +
    `(the worst ${agreeWorstSettle.toFixed(4)} m — the rule's straight-up raise against the park's leaning up, a fault in dismount.ts) — ${agreeBySpace.join('; ')}`,
);

// ------------------------------------------------------------------ 2d. put down, her line beside her

/**
 * **Put down somewhere, her line forms up beside her, not inside her** (#801).
 * A teleport leaves the trail one crumb long, and a line sampling a one-crumb
 * trail stood every companion on her feet, hidden inside her body, until she
 * had walked their whole spacing: `/spawn?pos=0,30&pet=keebKerb` showed her
 * alone for 25 s with Keeb-Kerb and RiPika both 0.0 m from her. Every space is
 * entered by being put there, so each one is asked: the companion standing
 * nearest her must be clear of her body — her radius and its own.
 *
 * A companion in a bed or at the pets' table is where its routine put it, as
 * in {@link companionsBack}, and is not asked.
 */
const BESIDE_HER = PLAYER_RADIUS + PARADE_MEMBER_RADIUS;
const linesBeside: string[] = [];
let linesUnasked = 0;
const _besideUp = new Vector3();
const _overHer = new Vector3();
function lineBesideHer(what: string): void {
  const line = parade.lineNow();
  const p = player.position;
  let nearest = Infinity;
  let who = '';
  for (let slot = 0; slot < line.out; slot += 1) {
    const member = parade.companionAt(slot);
    if (!member) continue;
    const state = parade.petState(member.uid);
    if (state && state.bedPhase !== null) continue;
    if (member.waiting) continue; // in her backpack, not in her line yet
    const at = member.root.position;
    // Leaping over her to its place, its feet above her head: not inside her.
    // By the up of the room they are in: a room's floor is level, the park's is not.
    if (_overHer.subVectors(at, p).dot(upFor(p.x, p.y, p.z, _besideUp)) > bodyOf(player).shape.height) continue;
    const from = Math.hypot(at.x - p.x, at.z - p.z);
    if (from < nearest) {
      nearest = from;
      who = member.displayName;
    }
  }
  if (nearest === Infinity) {
    linesUnasked += 1;
    return;
  }
  linesBeside.push(`${what} ${who} ${nearest.toFixed(2)} m`);
  if (nearest < BESIDE_HER) {
    fail(
      `put down in ${what}: ${who} stood ${nearest.toFixed(2)} m from her feet, inside her rather than in her line ` +
        `(${BESIDE_HER.toFixed(2)} m wanted: her radius and its own)`,
    );
  }
}

// ------------------------------------------------------------------ 2c. off the lattice, still free

/**
 * **Wherever the rule puts her that the router could not stand her on, she can
 * still walk away** — the review of 503bd56f's own sweep. Would-be exits at
 * floor level over every space, each asked of the rule; every one it accepts
 * on a spot `canStandAt` refuses (a cell the lattice stamps beside furniture,
 * a sliver between two props) is walked away from by the body, eight ways: at
 * least {@link WALK_AWAY} m.
 *
 * Only the edges are swept: a cell within {@link SWEEP_BAND} cells of a cell
 * she cannot stand on *and* of one she can. An exit out on open floor is
 * accepted where it is, on the lattice, and has nothing to say here; an exit
 * in the void beyond a room's walls has nowhere to go. **That exemption is
 * asserted, not assumed**: an exit the rule finds nowhere for must be off the
 * floor she walks from her arrival (the router's own flood), or it is a trap
 * and fails. Each one is counted on every run, said to be off her floor, and
 * not walked from. Every third cell of an
 * interior's band, every sixth of the park's: about 10,600 exits on seed 5,
 * and at that density it finds 503bd56f's sealed nooks — five exits in the
 * Reptile House and the park put where she walks at most 0.10–0.28 m.
 */
const SWEEP_BAND = 3;
let sweepAsked = 0;
let sweepOffLattice = 0;
let sweepHopeless = 0;
const sweepBySpace: string[] = [];
for (const visit of inPart('places') ? SPACES : []) {
  settle();
  visit.enter();
  tick(0.3);
  const arrival = player.position.clone();
  // **Where she is, not where the visit meant her to be.** A walk-away that
  // ended at a slide's mouth once carried her out of the next room into the
  // park, and the sweep went on calling the park's floor that room's.
  if (player.riding || spaceAt(arrival.x, arrival.z) !== visit.space) {
    fail(
      `off the lattice: the sweep could not stand her in ${visit.name} — she is in ${spaceAt(arrival.x, arrival.z)}` +
        `${player.riding ? ', riding' : ''}, at (${arrival.x.toFixed(2)}, ${arrival.y.toFixed(2)}, ${arrival.z.toFixed(2)})`,
    );
    continue;
  }
  lineBesideHer(visit.name);
  // The floor she arrived on, carried across the space: the highest surface at
  // or below her own feet, so a dais she was spawned on does not lift the
  // whole floor 1.2 m into the air (the castle mall's spawn does).
  const floorAt = (x: number, z: number): number =>
    visit.space === SPACE_GARDEN ? terrainHeight(x, z) : sample(x, z, arrival.y + 0.05);
  const cellKey = (x: number, z: number): string => `${Math.round(x / NAV_CELL)},${Math.round(z / NAV_CELL)}`;
  const standable = new Set<string>();
  const refused = new Set<string>();
  const cells: { x: number; z: number }[] = [];
  router.forEachCellCentre((x, z, blocked) => {
    if (spaceAt(x, z) !== visit.space) return;
    cells.push({ x, z });
    if (!blocked && router.canStandAt(x, z, floorAt(x, z))) standable.add(cellKey(x, z));
    else refused.add(cellKey(x, z));
  });
  const within = (set: Set<string>, x: number, z: number): boolean => {
    for (let dx = -SWEEP_BAND; dx <= SWEEP_BAND; dx += 1) {
      for (let dz = -SWEEP_BAND; dz <= SWEEP_BAND; dz += 1) if (set.has(cellKey(x + dx * NAV_CELL, z + dz * NAV_CELL))) return true;
    }
    return false;
  };
  const stride = visit.space === SPACE_GARDEN ? 6 : 3;
  const points = cells.filter(
    (cell) =>
      Math.round(cell.x / NAV_CELL) % stride === 0 &&
      Math.round(cell.z / NAV_CELL) % stride === 0 &&
      within(standable, cell.x, cell.z) &&
      within(refused, cell.x, cell.z),
  );
  let asked = 0;
  let offLattice = 0;
  // The rule says so when nothing within reach passes; the count is reported
  // here instead, rather than one line per hopeless exit into a wall.
  const warn = console.warn;
  let hopeless = 0;
  console.warn = (): void => {};
  // The floor she walks from where she came in. An exit with nowhere within
  // reach is exempt only off it: beyond a room's walls, where nothing puts her.
  const herFloor = router.floodFrom(arrival.x, arrival.z, arrival.y);
  if (!herFloor) fail(`off the lattice: the router has no floor from her arrival in ${visit.name}, so no exit with nowhere to go can be shown off it`);
  for (const point of points) {
    const y = floorAt(point.x, point.z);
    const spot = putDownAt(point.x, y, point.z);
    asked += 1;
    if (!spot.found) {
      hopeless += 1;
      if (herFloor?.has(point.x, point.z, y)) {
        fail(
          `off the lattice: ${visit.name}, an exit at (${point.x.toFixed(2)}, ${y.toFixed(2)}, ${point.z.toFixed(2)}) on the floor ` +
            `she walks from her arrival has no clear spot within reach — a trap, not the void beyond a wall`,
        );
      }
      continue;
    }
    // Open floor she walks from her arrival needs no walk: the router stands
    // her there and walks her to the door. Anywhere else — off the router's
    // lattice, or on a piece of it her arrival does not reach — her body is
    // asked to get away.
    if (router.canStandAt(spot.x, spot.z, spot.y) && herFloor?.has(spot.x, spot.z, spot.y)) continue;
    offLattice += 1;
    const walked = walkAway(spot.x, spot.y, spot.z, WALK_AWAY, `off the lattice, ${visit.name}`);
    if (walked < WALK_AWAY) {
      fail(
        `off the lattice: ${visit.name}, an exit at (${point.x.toFixed(2)}, ${y.toFixed(2)}, ${point.z.toFixed(2)}) is put down at ` +
          `(${spot.x.toFixed(2)}, ${spot.y.toFixed(2)}, ${spot.z.toFixed(2)}), where the router cannot stand her, and she walks ` +
          `at most ${walked.toFixed(2)} m from there`,
      );
    }
  }
  console.warn = warn;
  // Back where she came in, before anything ticks: the last walk-away leaves
  // her on whatever spot it was judging, and that may be a ride's mouth.
  player.teleportTo(arrival.x, arrival.y, arrival.z);
  if (asked < 50) fail(`off the lattice: only ${asked} would-be exits in ${visit.name} — too few to mean anything`);
  sweepAsked += asked;
  sweepOffLattice += offLattice;
  sweepBySpace.push(`${visit.name}: ${asked} exits, ${offLattice} put off the lattice, ${hopeless} with nowhere within reach`);
  sweepHopeless += hopeless;
}
notes.push(
  `off the lattice: ${sweepAsked} would-be exits, ${sweepOffLattice} put where the router cannot stand her, each walked away from; ` +
    `${sweepHopeless} with nowhere within reach, every one off the floor she walks from her arrival (the void beyond a wall), so not walked from — ` +
    sweepBySpace.join('; '),
);
if (process.env['EXITS_STOP_AFTER'] === 'sweep') {
  for (const problem of problems) console.error(`  ✗ ${problem}`);
  console.error(
    `check:exits stopped after the off-the-lattice sweep (EXITS_STOP_AFTER=sweep): ${problems.length} problem(s); ` +
      `the longest walk frame so far ${largestWalkFrame.metres.toFixed(3)} m (${largestWalkFrame.what || 'none'}), allowed ${FRAME_REACH.toFixed(2)} m`,
  );
  process.exit(problems.length > 0 || largestWalkFrame.metres > FRAME_REACH ? 1 : 0);
}
// Said on every run, so a sweep with no line out cannot pass as one that asked.
process.stderr.write(
  `check:exits — 2d: put down in ${linesBeside.length} of ${SPACES.length} spaces with her line out, its nearest companion at least ` +
    `${BESIDE_HER.toFixed(2)} m from her feet (${linesBeside.join('; ')})` +
    `${linesUnasked > 0 ? `; ${linesUnasked} with none of her line out, which asks nothing` : ''}\n`,
);

// ------------------------------------------------------------------ 3. the source

const SRC = new URL('../src/', import.meta.url).pathname;
function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sourceFiles(path) : path.endsWith('.ts') ? [path] : [];
  });
}
/** A source line with its comment cut off; `''` for a comment line. */
function codeOf(line: string): string {
  const trimmed = line.trim();
  if (trimmed.startsWith('*') || trimmed.startsWith('/*') || trimmed.startsWith('//')) return '';
  const cut = line.indexOf('//');
  return cut >= 0 ? line.slice(0, cut) : line;
}
const sites = new Map<string, Placement>();
/**
 * Each site's name in `NOT_DRIVEN` (6): its file and its own code — never its
 * line number, which moves with every edit above it in a 6,000-line file. A
 * line that occurs more than once in its file is told apart by its order, `#2`.
 */
const siteKeys = new Map<string, string>();
const writes: string[] = [];
for (const file of sourceFiles(SRC)) {
  const name = relative(new URL('../', import.meta.url).pathname, file);
  if (name === 'src/entities/Player.ts') continue;
  const seen = new Map<string, number>();
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, index) => {
      const code = codeOf(line);
      for (const placement of PLACEMENTS) {
        if (!new RegExp(`\\.${placement}\\(`).test(code)) continue;
        const site = `${name}:${index + 1}`;
        const text = code.trim();
        const nth = (seen.get(text) ?? 0) + 1;
        seen.set(text, nth);
        sites.set(site, placement);
        siteKeys.set(site, `${name}: ${text}${nth > 1 ? ` #${nth}` : ''}`);
      }
      // Anything else that writes her position — a receiver named for her.
      if (/\b(?:player|this\.player|napper|walker)\??\.(?:position|previousPosition)\.(?:set|copy|add|sub|setX|setY|setZ|addScaledVector|lerp|applyMatrix4)\(|\b(?:player|this\.player)\??\.position\.[xyz]\s*(?:[-+*/]?=)(?!=)/.test(code)) {
        writes.push(`${name}:${index + 1}: ${line.trim()}`);
      }
    });
}
if (writes.length > 0) {
  fail(`${writes.length} line(s) in src/ write her position without the put-down rule:\n      ${writes.join('\n      ')}`);
}

interface ExitRecord {
  readonly what: string;
  readonly holding: string;
  readonly left: string;
  readonly space: SpaceId;
  readonly moved: number;
  readonly ms: number;
}
const exits: ExitRecord[] = [];
const arrivals: string[] = [];

// ------------------------------------------------------------------ 5. Next day (the helper; run first keyless, the rest after 4)

const suiteBed = SUITE_BED_SPOTS[MIDDLE_BEDROOM_INDEX];
const nextDays: string[] = [];
function nextDayFrom(label: string, setUp: () => void): void {
  settle();
  setUp();
  const dayBefore = gameStore.get().world.dayCount;
  const wasRiding = player.riding;
  const holdingBefore = player.rideHolder?.holding ?? '?';
  // As `Game.nextDay` does it: let go of whatever has her, then the world's own.
  player.letGo();
  if (!world.nextDay()) {
    fail(`Next day from ${label}: refused (riding=${player.riding})`);
    return;
  }
  // **Next day ends 4c's window, and opens none.** From mid-ride it lets go of
  // the ride and lays her in bed between two frames, so on her first frame in
  // bed 4c saw her companion leave its ride seat, named it a step-off from "a
  // hotel bed", and measured her line being put to bed in the suite as a fling
  // — passing or failing on which pet happened to lead her line. Her companion
  // off that ride is 4c's on the ride's own exits (4, 4d), not here.
  if (wasSeated) {
    wasSeated = false;
    process.stderr.write(`check:exits — 4c: Next day from ${label} put her companion seated on ${holdingBefore} to bed with her; that is not a step-off, so 4c does not watch it here\n`);
  }
  const hadKey = saveFlags.hasHotelKey();
  let laidInBed = false;
  let petsAbed = false;
  for (let t = 0; t < 6 && (player.riding || !laidInBed); t += 0.1) {
    tick(0.1);
    if (player.sleeping && suiteBed) {
      const bx = SUITE.originX + suiteBed[0];
      const bz = SUITE.originZ + suiteBed[1];
      if (Math.hypot(player.position.x - bx, player.position.z - bz) < 1.2) laidInBed = true;
      if (petsInTheirBeds()) petsAbed = true;
    }
  }
  const { dayCount, timeOfDay } = gameStore.get().world;
  const space = spaceAt(player.position.x, player.position.z);
  const expectedTime = DAY_START_TIME + 6 / DAY_LENGTH_SECONDS;
  const clauses: string[] = [];
  if (player.riding) clauses.push(`still riding (${player.rideHolder?.holding ?? '?'})`);
  if (space !== SUITE.space) clauses.push(`woke in ${space}, not ${SUITE.space}`);
  if (dayCount !== dayBefore + 1) clauses.push(`day ${dayBefore} → ${dayCount}, not ${dayBefore + 1}`);
  if (timeOfDay < DAY_START_TIME || timeOfDay > expectedTime + 0.01) {
    clauses.push(`the clock reads ${timeOfDay.toFixed(3)}, not the morning (${DAY_START_TIME} plus the seconds since)`);
  }
  if (!laidInBed) clauses.push('she was never lying in the middle bedroom’s bed');
  if (player.isFlying) clauses.push('still flying');
  if (!petsAbed) clauses.push(`her pets were never all asleep in their own beds while she slept (${petsNow()})`);
  const out = walksOut();
  if (!out.out) clauses.push(`cannot walk to the suite's door — ${out.why}`);
  judgeWalkAway(`Next day from ${label}: waking`);
  const following = petsFollowHer();
  if (following) clauses.push(following);
  // The key's one job, for a child who had none: the suite's own door out has
  // no lock, and the corridor's door back in has (`Hotel.suiteLock`) — so
  // without it she would be shut out of her own suite the moment she stepped
  // out of it.
  if (!hadKey) {
    const home = outAndBackIn();
    if (home !== SUITE.space) {
      clauses.push(`locked out of her own suite: she walked out to the corridor, and its door would not let her back in (left in ${home})`);
    }
  }
  if (clauses.length > 0) fail(`Next day from ${label}${wasRiding ? ' (mid-ride)' : ''}: ${clauses.join('; ')}`);
  nextDays.push(
    `${label}${wasRiding ? ' (mid-ride)' : ''}: ` +
      (clauses.length > 0
        ? 'FAILED'
        : `awake in the suite, day ${dayCount}; her ${PETS.length} pets asleep in their beds, then at her heels` +
          (hadKey ? '' : '; out to the corridor and back in, with the key it gave her')),
  );
}
/** Every pet she owns asleep in its own bed in the middle bedroom, as the hotel's beds report it. */
function petsInTheirBeds(): boolean {
  const beds = world.hotel.petBeds;
  return PETS.every((pet) => beds.some((bed) => bed.uid === pet.uid && bed.bedIndex === MIDDLE_BEDROOM_INDEX && bed.asleep));
}
/** Where her pets are now, for a failure message. */
function petsNow(): string {
  return PETS.map((pet) => {
    const state = parade.petState(pet.uid);
    if (!state) return `the ${pet.who}: not in the parade`;
    const away = Math.hypot(state.x - player.position.x, state.z - player.position.z);
    const place = parade.followDistance(pet.uid) ?? 0;
    return `the ${pet.who}: ${state.bedPhase ?? 'up'}, ${away.toFixed(1)} m from her (${Math.max(PET_HEEL_REACH, place + PET_LINE_SLACK).toFixed(1)} allowed: its place ${place.toFixed(2)} m back)`;
  }).join(', ');
}
/** An errand's longest: it gives up walking there after 15 s, and looks and is admired for 4 (`hotel/petWardrobe.ts`). */
const PET_ERRAND_SECONDS = 20;
/** And it is about her again within this long of that. */
const PET_BACK_SECONDS = 20;
/** How many mornings one of them was off choosing its clothes. */
let petErrands = 0;
/**
 * **Up, and her pets come with her**: she walks for three seconds toward the
 * suite's door, and every pet must be out of its bed and at her heels.
 */
function petsFollowHer(): string | null {
  const door = hotelDoorBands(SUITE).find((band) => band.kind === 'corridor-door');
  if (!door) return 'the suite has no corridor door to walk toward';
  const from = player.position.clone();
  const petsTrace: string[] = []; // EXITS_PETS_TRACE
  const snap = (when: string): void => { // EXITS_PETS_TRACE
    const pa = parade as unknown as { trail: { travelled: number; size: number }; routes: Map<string, { index: number; length: number; planned: boolean; goalX: number; goalZ: number; points: Float32Array }>; members: { uid: string; offset: number; target: { x: number; z: number }; waiting: boolean; body: { body: CharacterBody } | null }[] };
    const members = pa.members;
    const routeOf = (uid: string): string => { const r = pa.routes.get(uid); if (!r) return 'no route'; const pts: string[] = []; for (let i = 0; i < r.length; i += 1) pts.push(`${f2(r.points[i * 2]!)},${f2(r.points[i * 2 + 1]!)}`); return `route ${r.index}/${r.length}${r.planned ? '' : ' unplanned'} goal (${f2(r.goalX)}, ${f2(r.goalZ)}) [${pts.join(' ')}]`; };
    if (when === 't 3.0' || when === 't 1.0') for (const pet of PETS) { // EXITS_PETS_TRACE: its own shape's contacts, with their plan boxes
      const m = members.find((c) => c.uid === pet.uid) as unknown as { asideFor: number; body: { body: CharacterBody; shape: { radius: number; height: number } } | null } | undefined;
      const b = m?.body;
      if (!b) continue;
      const f = b.body.feet;
      const sh = new world.physics.R.Capsule(Math.max(0, b.shape.height / 2 - b.shape.radius), b.shape.radius + 0.03);
      const hits: string[] = [];
      world.physics.world.intersectionsWithShape({ x: f.x, y: f.y + b.shape.height / 2, z: f.z }, { x: 0, y: 0, z: 0, w: 1 }, sh, (c) => {
        if (c.handle === b.body.collider.handle) return true;
        const bb = new Float64Array(4);
        const ok = colliderBounds(c, bb);
        hits.push(`${world.physics.infoOf(c)?.what ?? c.handle}${ok ? ` x ${f2(bb[0]!)}..${f2(bb[2]!)} z ${f2(bb[1]!)}..${f2(bb[3]!)}` : ''}`);
        return true;
      });
      const tg = (m as unknown as { target: { x: number; z: number } }).target;
      const lv = router.levelsAt(tg.x, tg.z);
      petsTrace.push(`${when} ${pet.who} its target (${f2(tg.x)}, ${f2(tg.z)}): lattice levels [${lv.map(f2).join(', ')}]; ` + lv.map((y) => { const fl = world.physics.floorBelow(b.shape, tg.x, y + 0.3, tg.z, 0.8, { exclude: b.body.collider }); return `at ${f2(y)}: floor ${fl ? f2(fl.y) : 'none'}, its body clear ${fl ? world.physics.standsClear(b.shape, fl.x, fl.y, fl.z, { exclude: b.body.collider }) : '-'}, hers clear ${fl ? world.physics.standsClear(HER, fl.x, fl.y, fl.z, { exclude: b.body.collider }) : '-'}`; }).join('; '));
      petsTrace.push(`${when} ${pet.who} r ${f2(b.shape.radius)} h ${f2(b.shape.height)} feet (${f2(f.x)}, ${f2(f.y)}, ${f2(f.z)}) aside ${f2(m.asideFor)} held ${world.physics.heldUpBy(b.body.collider) ? 'yes' : 'no'} grounded ${b.body.grounded} own contacts [${hits.join('; ')}]`);
    }
    petsTrace.push(`${when} trail travelled ${f2(pa.trail.travelled)} crumbs ${pa.trail.size}; offsets ${members.map((m) => f2(m.offset)).join(' ')}; ` + PETS.map((pet) => `${pet.who} ${routeOf(pet.uid)}; y ${f2(members.find((c) => c.uid === pet.uid)?.body?.body.feet.y ?? NaN)}`).join(' | '));
    petsTrace.push(`${when} her (${f2(player.position.x)}, ${f2(player.position.z)}): ` + PETS.map((pet) => { const st = parade.petState(pet.uid); const m = members.find((c) => c.uid === pet.uid); const b = m?.body?.body; return st ? `${pet.who} (${f2(st.x)}, ${f2(st.z)}) ${st.bedPhase ?? 'up'}${st.visible ? '' : ' HIDDEN'} ${f2(Math.hypot(st.x - player.position.x, st.z - player.position.z))} m, target (${f2(m?.target.x ?? NaN)}, ${f2(m?.target.z ?? NaN)})${b ? ` touching [${around(world.physics, b.feet, 0.03, b)}]` : ''}` : `${pet.who} none`; }).join('; '));
  };
  snap('start');
  let tk = 0; // EXITS_PETS_TRACE
  for (let t = 0; t < 3; t += 0.1) {
    tick(0.1, stickAlong(door.centreX - player.position.x, door.centreZ - player.position.z));
    tk += 1;
    if (tk % 2 === 0) snap(`t ${(tk / 10).toFixed(1)}`);
  }
  // At her heels, or at its own place in her line: she catches wild pets in
  // the roof garden on the way through (4), and her line is as long as she has
  // companions out.
  const withHer = (pet: (typeof PETS)[number]): boolean => {
    const state = parade.petState(pet.uid);
    const reach = Math.max(PET_HEEL_REACH, (parade.followDistance(pet.uid) ?? 0) + PET_LINE_SLACK);
    return state !== null && state !== undefined && state.bedPhase === null && Math.hypot(state.x - player.position.x, state.z - player.position.z) <= reach;
  };
  // All but one: she is still in her bedroom, where one pet at a time goes off
  // to the pets' wardrobe to choose its clothes (`hotel/petWardrobe.ts`). That
  // one must leave the stand for her by itself once its errand is over.
  const errands = (world.hotel as unknown as { interior: { petWardrobe: { busy: string | null } | null } | null }).interior?.petWardrobe;
  const lagging = PETS.filter((pet) => !withHer(pet));
  const choosing = lagging.find((pet) => pet.uid === errands?.busy);
  if (choosing) {
    for (let t = 0; t < PET_ERRAND_SECONDS && errands?.busy === choosing.uid; t += 0.1) tick(0.1);
    // Back by her bed, eleven metres from the stand, she waits for it. Pets
    // stroll about her bedroom while she stands, so what it owes her is to
    // leave the stand and to be no further off than it may stroll
    // (`PetWander.leash`); at her heels is for when she walks.
    const stand = parade.petState(choosing.uid)!;
    const leash = (parade as unknown as { members: readonly { uid: string; wander: { leash: number } }[] }).members.find(({ uid }) => uid === choosing.uid)!.wander.leash;
    const backWithHer = (): boolean => {
      const now = parade.petState(choosing.uid);
      return !!now && now.bedPhase === null && Math.hypot(now.x - stand.x, now.z - stand.z) > 1 && Math.hypot(now.x - player.position.x, now.z - player.position.z) <= leash;
    };
    for (let t = 0; t < 3; t += 0.1) tick(0.1, stickAlong(from.x - player.position.x, from.z - player.position.z));
    for (let t = 0; t < PET_BACK_SECONDS && !backWithHer(); t += 0.1) tick(0.1);
    petErrands += 1;
    if (backWithHer()) lagging.splice(lagging.indexOf(choosing), 1);
  }
  if (lagging.length > 0 && process.env['EXITS_PETS_TRACE'] === '1') for (const line of petsTrace) process.stderr.write(`PETSTRACE ${line}\n`); // EXITS_PETS_TRACE
  return lagging.length === 0 ? null : `her pets did not get up and follow her${choosing ? `, the ${choosing.who} ${PET_BACK_SECONDS} s after its errand to choose its clothes` : ''} (${petsNow()})`;
}
/** Out of the suite by its own door, then back by the corridor's: the space she ends in. */
function outAndBackIn(): SpaceId {
  const out = hotelDoorBands(SUITE).find((band) => band.kind === 'corridor-door');
  const back = hotelDoorBands(CORRIDOR).find((band) => band.kind === 'suite-portal');
  if (!out || !back) return spaceAt(player.position.x, player.position.z);
  for (const sign of [1, -1] as const) {
    if (spaceAt(...startOf(out, sign)) === SUITE.space) crossBand(out, sign);
  }
  if (spaceAt(player.position.x, player.position.z) !== CORRIDOR.space) return spaceAt(player.position.x, player.position.z);
  for (const sign of [1, -1] as const) {
    if (spaceAt(...startOf(back, sign)) === CORRIDOR.space) crossBand(back, sign);
  }
  return spaceAt(player.position.x, player.position.z);
}
// ------------------------------------------------------------------ 4a. doors, both ways

/** The stick held along world (dx, dz), through the camera's ground basis, as a thumb holds it. */
function stickAlong(dx: number, dz: number): typeof still {
  const len = Math.hypot(dx, dz) || 1;
  return {
    ...still,
    moveX: (dx / len) * camera.right.x + (dz / len) * camera.right.z,
    moveY: (dx / len) * camera.forward.x + (dz / len) * camera.forward.z,
    moveAmount: 1,
    manualMoveActive: true,
  };
}
const jumpOnce = { ...still, justPressed: (key: string) => key === 'jump' };

/** Every doorway band the game publishes — the ones `check:tap-spacing` holds taps clear of. */
function everyBand(): PortalBand[] {
  return [
    world.hotel.towerDoorBand(),
    ...world.building.doorBands(),
    ...world.reptileHouse.doorBands(),
    ...world.library.doorBands(),
    ...world.arcade.doorBands(),
    ...world.planetarium.doorBands(),
    ...world.penguinHouse.doorBands(),
    ...ROOMS.flatMap((room) => hotelDoorBands(room).filter((band) => band.kind !== 'lift')),
  ];
}

/** Where a walk across `band` starts on its `sign` side: 1.6 m short of it. */
function startOf(band: PortalBand, sign: 1 | -1): [number, number] {
  return [
    band.centreX - sign * Math.sin(band.yaw) * (band.halfAlong + 1.6),
    band.centreZ - sign * Math.cos(band.yaw) * (band.halfAlong + 1.6),
  ];
}

/**
 * Walk her across `band` from its `sign` side — stood 1.6 m short of it, the
 * stick held through it, the way every door is used — until the space she is
 * in changes or three seconds pass. True when the door placed her (a change
 * of space, a refusal's step back): something besides the walk to its start.
 */
function crossBand(band: PortalBand, sign: 1 | -1): boolean {
  const [startX, startZ] = startOf(band, sign);
  // Past an arrival's cooldown (`SpaceManager.settling`, 0.9 s): no doorway
  // fires in it, which is the point of it, and a walk through one inside it
  // walks off the end of the room's floor instead.
  tick(1.2);
  // Stood on the ground at the start, looked for from just over the ground
  // there — never from where the last visit left her. In the park that was the
  // gate, and on the park solved for seed 5 with the 8 m ball pit (#906) the
  // library stands 5 m below it: looked for from the gate's height, the start
  // inside its door found its roof (a solid at y -4.11) before its floor
  // (-11.10), and the walk "against" the door began with her body in the roof
  // (feet at -4.72) — 31 frames "inside something", none of them hers. Indoors the
  // sampler answers from the space's own floor and the height is not used.
  const lookFrom = spaceAt(startX, startZ) === SPACE_GARDEN ? terrainHeight(startX, startZ) + 1 : player.position.y + 1;
  player.teleportTo(startX, sample(startX, startZ, lookFrom), startZ);
  tick(0.1);
  const before = player.putDowns;
  const from = spaceAt(player.position.x, player.position.z);
  const walking = `walking ${sign > 0 ? 'along' : 'against'} ${band.what} from ${from}`;
  for (let t = 0; t < 3 && spaceAt(player.position.x, player.position.z) === from; t += 0.1) {
    tick(0.1, stickAlong(sign * Math.sin(band.yaw), sign * Math.cos(band.yaw)));
    watchInside(walking);
  }
  tick(0.3);
  watchInside(walking);
  walksWatched += 1;
  return player.putDowns !== before;
}

/** Door walks that ended short of the door, and what was round her there. */
const stoppedShort: string[] = [];
/**
 * Walk across one band, from 1.6 m short of it on each side that lies in this
 * space, holding the stick through it — the way every door is used. Whatever
 * the door does with her (a change of space, a refusal), every put-down it
 * makes is asked whether she can walk out.
 */
function walkAcross(visit: SpaceVisit, band: PortalBand): void {
  for (const sign of [1, -1] as const) {
    if (spaceAt(...startOf(band, sign)) !== visit.space) continue;
    settle();
    visit.enter();
    const from = visit.space;
    if (!crossBand(band, sign)) {
      // Nothing placed her: she walked on past it (a doorway within a space),
      // or never got there. Said, with what stopped her, when she was stood
      // at the start as asked and ended short of the band's far side — a
      // door she could not reach places nothing, and is only otherwise seen
      // as a call site this check never drove (6).
      const along = (player.position.x - band.centreX) * sign * Math.sin(band.yaw) + (player.position.z - band.centreZ) * sign * Math.cos(band.yaw);
      const start = player.lastPutDown;
      if (along < band.halfAlong && start?.found && start.moved < 0.3) {
        stoppedShort.push(
          `${band.what}, walking ${sign > 0 ? 'along' : 'against'} it from ${from}: stopped ${f2(band.halfAlong - along)} m short of its far side, ` +
            `at (${f2(player.position.x)}, ${f2(player.position.z)}) — started (${f2(startOf(band, sign)[0])}, ${f2(startOf(band, sign)[1])}), ` +
            `band centre (${f2(band.centreX)}, ${f2(band.centreZ)}) ${f2(band.halfAlong)} along x ${f2(band.halfAcross)} across, yaw ${f2(band.yaw)}` +
            ` — round her: ${around(world.physics, player.position, 0.05, bodyOf(player))}`,
        );
      }
      continue;
    }
    const to = spaceAt(player.position.x, player.position.z);
    const out = walksOut();
    arrivals.push(`${band.what}, walked ${sign > 0 ? 'along' : 'against'} it from ${from}: now in ${to}, out=${out.out}`);
    if (!out.out) fail(`${band.what}: walked through from ${from}, put down in ${to} unable to walk out — ${out.why}`);
    judgeWalkAway(`${band.what}, walked through from ${from}`);
  }
}

// **Keyless, first** — the key is only ever given, never taken back. The
// suite's own door refuses her, by a step back (`Hotel.refuseSuite`), a
// put-down like any other; and then "Next day" must give her the key, or the
// lock on the corridor's door would shut her out of the suite she woke in the
// moment she stepped out of it.
if (saveFlags.hasHotelKey()) fail('the key was already given before the keyless suite door and Next day could be tried');
if (inPart('places')) {
  const corridor = SPACES.find((visit) => visit.space === CORRIDOR.space)!;
  for (const band of hotelDoorBands(CORRIDOR).filter((candidate) => candidate.kind === 'suite-door')) walkAcross(corridor, band);
}
if (inPart('places')) nextDayFrom('the park, never checked in', () => SPACES[0]!.enter());

for (const visit of inPart('places') ? SPACES : []) {
  for (const band of everyBand()) walkAcross(visit, band);
}

// ------------------------------------------------------------------ 4. every exit


/**
 * She has just been given back (or placed): was it the rule, and can she walk
 * out? `putDowns` must have moved on since `before`, and she must stand where
 * the last put-down left her, before anything else has moved her.
 */
function judge(what: string, before: number, holding: string, left: string, ms: number): void {
  const spot = player.lastPutDown;
  const p = player.position;
  const space = spaceAt(p.x, p.z);
  if (player.putDowns === before || !spot) {
    fail(`${what}: she was let go without the put-down rule (no put-down since the ride began)`);
    return;
  }
  if (!spot.found) fail(`${what}: the rule found no clear, open spot within ${SEARCH_REACH} m of (${spot.x.toFixed(2)}, ${spot.z.toFixed(2)})`);
  // A fling lands where gravity takes her; anything else stands where she was
  // put — asked of the instant the put-down returned (`placed`).
  if (Math.hypot(placed.x - spot.x, placed.z - spot.z) > 1e-6 && !placed.airborne) {
    fail(`${what}: she was left at (${placed.x.toFixed(2)}, ${placed.z.toFixed(2)}), not where the rule put her (${spot.x.toFixed(2)}, ${spot.z.toFixed(2)})`);
  }
  const lineBefore = boarding?.lineBefore ?? lineOnFoot ?? PETS.length;
  tick(1); // let a fling land
  companionsBack(what, lineBefore);
  judgeWalkAway(`${what}: left by ${left}`);
  const out = walksOut();
  if (!out.out) {
    fail(
      `${what}: left by ${left} in ${space} at (${player.position.x.toFixed(2)}, ${player.position.y.toFixed(2)}, ${player.position.z.toFixed(2)}) — ` +
        `${out.why}; the rule ${spot.moved > 0 ? `moved her ${spot.moved.toFixed(2)} m` : 'left the exit as given'}; round her (within 5 cm): ${around(world.physics, player.position, 0.05, bodyOf(player))}`,
    );
  }
  exits.push({ what, holding, left, space, moved: spot.moved, ms });
}

/** Leave whatever has her: its own way-off chip if a zone offers one while riding, else `letGo`. */
function leave(zoneId: string, enteredBy: string): string {
  const holding = player.rideHolder?.holding ?? '?';
  const zones = [...world.interactZones(), ...trees.interactZones()].filter((zone) => zone.selectableWhileRiding);
  const own = zones.find((zone) => zone.id === zoneId);
  for (const zone of own ? [own] : []) {
    for (const action of zone.actions?.() ?? []) {
      if (action.id === enteredBy || action.id.startsWith('eat-')) continue;
      action.run();
      if (!player.riding) return `its own "${action.label}" chip`;
      tick(0.4);
      if (!player.riding) return `its own "${action.label}" chip`;
    }
  }
  if (player.riding) player.letGo();
  return player.riding ? `nothing — ${holding} would not let her go` : 'Player.letGo';
}

function zonesIn(space: SpaceId): InteractZone[] {
  return [...world.interactZones(), ...trees.interactZones()].filter((zone) => spaceAt(zone.standX, zone.standZ) === space);
}

for (const visit of inPart('places') ? SPACES : []) {
  settle();
  visit.enter();
  tick(0.3);
  const before = player.putDowns;
  void before;
  const arrived = walksOut();
  arrivals.push(`${visit.name}: arrived at (${player.position.x.toFixed(1)}, ${player.position.z.toFixed(1)}) out=${arrived.out}`);
  if (spaceAt(player.position.x, player.position.z) !== visit.space) {
    fail(`${visit.name}: entering it left her in ${spaceAt(player.position.x, player.position.z)}`);
    continue;
  }
  if (!arrived.out) fail(`${visit.name}: its own arrival cannot walk out — ${arrived.why}`);
  judgeWalkAway(`${visit.name}: its own arrival`);

  const ids = zonesIn(visit.space).map((zone) => zone.id);
  for (const id of ids) {
    // Fresh each time: zones are rebuilt every frame, and a press changes them.
    let actionIds = (zonesIn(visit.space).find((zone) => zone.id === id)?.actions?.() ?? []).map((action) => action.id);
    for (const actionId of actionIds) {
      settle();
      if (spaceAt(player.position.x, player.position.z) !== visit.space) {
        visit.enter();
        tick(0.2);
      }
      const zone = zonesIn(visit.space).find((candidate) => candidate.id === id);
      if (!zone) continue;
      player.teleportTo(zone.standX, sample(zone.standX, zone.standZ, player.position.y + 1), zone.standZ);
      tick(0.15);
      const action = zone.actions?.().find((candidate) => candidate.id === actionId);
      if (!action) continue;
      const startedAt = player.putDowns;
      try {
        action.run();
        for (let t = 0; t < 2.5 && !player.riding; t += 0.1) tick(0.1);
      } catch (error) {
        notes.push(`${id} "${action.label}": threw ${String(error).split('\n')[0]}`);
        continue;
      }
      if (!player.riding) {
        if (spaceAt(player.position.x, player.position.z) !== visit.space) {
          const out = walksOut();
          arrivals.push(`${id} "${action.label}" took her to ${spaceAt(player.position.x, player.position.z)}: out=${out.out}`);
          if (!out.out) fail(`${id} "${action.label}": its arrival in ${spaceAt(player.position.x, player.position.z)} cannot walk out — ${out.why}`);
        }
        continue;
      }
      const holding = player.rideHolder?.holding ?? '?';
      const t0 = performance.now();
      const left = leave(id, actionId);
      const ms = performance.now() - t0;
      if (player.riding) {
        fail(`${id} "${action.label}": ${holding} could not be left — ${left}`);
        continue;
      }
      judge(`${visit.name} — ${id} "${action.label}" (${holding})`, startedAt, holding, left, ms);
    }
    actionIds = [];
  }
}

/**
 * **The Sky Cruiser takes her in the next car in** (Jim, 17 Dec 2026: *"npcs
 * or the player get the next car"*): `World.boardStallRide` stands her on its
 * deck, where the platform wait seats her when a car is in with room. So she
 * is not riding the instant it is asked, as she is on the booth rides: wait on
 * the deck for the seat, as she would, for at most a ride's own length, and
 * say how long it took on every run. The booth rides are given no wait.
 */
function waitForTheSeat(stallId: string, what: string): void {
  if (stallId !== 'skyCruiser') return;
  let t = 0;
  for (; t < RIDE_TO_END_SECONDS && !player.riding; t += 0.5) tick(0.5);
  notes.push(`${what} skyCruiser: ${player.riding ? `seated ${t.toFixed(1)} s after asking` : `still not seated ${t.toFixed(0)} s after asking`}`);
}

/** Twenty past eight in the evening: well into the night the fireworks are asked for in. */
const EVENING = 20.33 / 24;
/**
 * A booth ride asked for as a child gets it. The fireworks begin only at night:
 * by day she is told when to come (#1280), so the asking there puts her nowhere.
 */
function boardBooth(stallId: string): boolean {
  if (stallId === 'fireworks') {
    if (world.dayNight.isNight) world.dayNight.setTimeOfDay(0.5);
    if (!world.boardStallRide(stallId) || player.riding) fail('the fireworks, asked for by day: she was to be told when to come, on her own feet');
    world.dayNight.setTimeOfDay(EVENING);
  }
  return world.boardStallRide(stallId);
}
// The world rides, boarded as their chips board them (`World.boardStallRide`:
// the Rail Race's on its station's platform, the ferris wheel's on its booth,
// the Sky Cruiser's next car from its station's deck, and the hot air
// balloon's basket from its launch deck — stood there first from wherever she
// is, its `teleportTo`), and left.
for (const stallId of inPart('rides') ? ['railRacer', 'skyCruiser', 'spaceFerrisWheel', 'hotAirBalloon', 'fireworks', 'fastCoaster', 'logFlume'] : []) {
  settle();
  SPACES[0]!.enter();
  tick(0.2);
  // The Rail Race boarded with her line waiting in her backpack: her companion
  // must still be drawn in the seat beside her (see `boardedWaiting`).
  const waiting = stallId === 'railRacer' ? lineWaits() : 0;
  const boarded = boardBooth(stallId);
  if (waiting > 0 && player.rideHolder) boardedWaiting.set(player.rideHolder.holding, waiting);
  tick(0.5);
  if (boarded) waitForTheSeat(stallId, 'boarded and let go:');
  if (!boarded || !player.riding) {
    notes.push(`booth ride ${stallId}: would not board now (${boarded})`);
    continue;
  }
  // Counted from her seat, not from the asking: the Sky Cruiser stands her on
  // its deck by the door first, and that is a put-down too.
  const startedAt = player.putDowns;
  if (stallId === 'railRacer' && !boardedWaiting.has(player.rideHolder?.holding ?? '')) {
    fail(`booth ride railRacer: boarded with ${waiting} of her line waiting in her backpack — wanted all of it, so that her companion seated from her backpack is asked`);
  }
  const holding = player.rideHolder?.holding ?? '?';
  player.letGo();
  tick(0.1);
  judge(`booth ride ${stallId} (${holding})`, startedAt, holding, 'Player.letGo', 0);
}
// The ginormous slide, from the roof, ridden to its landing in the balls.
if (inPart('rides')) {
  settle();
  const startedAt = player.putDowns;
  if (world.building.requestBoardSlide(false)) {
    for (let t = 0; t < 40 && !player.riding; t += 0.2) tick(0.2);
    for (let t = 0; t < 60 && player.riding; t += 0.2) tick(0.2);
    if (player.riding) player.letGo();
    judge('the ginormous slide (ridden to the bottom)', startedAt, 'a slide', 'its own landing', 0);
  } else {
    notes.push('the ginormous slide: would not board from here');
  }
}

// The log flume's fall, on foot: down it into the pool, and let go half way.
if (inPart('rides')) {
  const place = new RidePlace('logFlume', FLUME_PLOT_CENTRE);
  const top = FLUME_CIRCUIT.find((c) => c.s > FLUME_MARKS.lip - 1)!;
  for (const how of ['its own landing', 'Player.letGo'] as const) {
    const label = `the log flume's fall, on foot (${how})`;
    settle();
    SPACES.find((candidate) => candidate.space === SPACE_GARDEN)!.enter();
    const at = place.world({ x: top.p[0], y: top.p[1] + FLUME_FLOOR, z: top.p[2] }, new Vector3());
    const down = place.world({ x: top.p[0] - 3, y: top.p[1], z: top.p[2] }, new Vector3());
    // No log where she is stood: she would be put on the grass under it instead.
    (world.thrillRides.find((ride) => ride.name === 'logFlume') as unknown as { setLap(s: number): void }).setLap(20);
    player.teleportTo(at.x, at.y, at.z);
    for (let t = 0; t < 4 && !player.riding; t += 1 / 30) tick(1 / 30, stickAlong(down.x - at.x, down.z - at.z));
    if (!player.riding) {
      fail(`${label}: it never took her`);
      continue;
    }
    const holding = player.rideHolder?.holding ?? '?';
    const startedAt = player.putDowns;
    if (how === 'Player.letGo') {
      tick(0.7);
      player.letGo();
    } else for (let t = 0; t < 15 && player.riding; t += 0.1) tick(0.1);
    // Her line comes down after her, one at a time.
    for (let t = 0; t < 12 && parade.lineNow().sliding > 0; t += 0.1) tick(0.1);
    if (player.riding) fail(`${label}: it never let her go`);
    else judge(label, startedAt, holding, how, 0);
  }
}

// ------------------------------------------------------------------ 4b. lifts, the train, ride ends, backstops

/**
 * **Where she can stand in a lift's boarding band** — the point nearest its
 * middle where the put-down rule leaves her exactly as asked. The hotel's band
 * is "the alcove and the floor in front of it", centred in the alcove: since
 * #891 the alcove's doors are solid as drawn, so the middle is inside a wall
 * and `teleportTo` there put her 12-13 m away at the room's arrival, out of the
 * band, and the lift never saw her (all six hotel rides read "would not take
 * her", the lift's three call sites never driven). A band is where she must
 * be able to stand, so ask the body for a place in it.
 */
function standInBand(band: PortalBand): { x: number; z: number } | { nearestFit: number } {
  const sin = Math.sin(band.yaw);
  const cos = Math.cos(band.yaw);
  let best: { x: number; z: number; d: number } | null = null;
  let closest = Infinity;
  for (let along = -band.halfAlong; along <= band.halfAlong; along += 0.1) {
    for (let across = -band.halfAcross; across <= band.halfAcross; across += 0.2) {
      const x = band.centreX + along * sin + across * cos;
      const z = band.centreZ + along * cos - across * sin;
      const spot = ruleOn(world.physics, { x, y: sample(x, z, player.position.y + 1), z });
      const d = Math.hypot(along, across);
      if (spot.found) closest = Math.min(closest, spot.moved);
      if (best && d >= best.d) continue;
      if (spot.found && spot.moved <= SKIN && bandContains(band, x, z)) best = { x, z, d };
    }
  }
  return best ? { x: best.x, z: best.z } : { nearestFit: closest };
}

/** Call a lift where she stands, ride it in, then off — by the floor button, or let go. */
function rideLift(label: string, visit: SpaceVisit, panel: LiftPanelSource, doors: { x: number; z: number } | PortalBand, how: 'button' | 'letGo'): void {
  settle();
  visit.enter();
  tick(0.2);
  // A band is stood in where her body fits; a bare point (the castle's) as it is.
  const band = 'halfAlong' in doors ? doors : null;
  const stood: { x: number; z: number } | { nearestFit: number } = band ? standInBand(band) : (doors as { x: number; z: number });
  if ('nearestFit' in stood) {
    fail(
      `${label}: no place in the lift's boarding band (${band?.what}: ${f2(band!.halfAlong * 2)} m along x ${f2(band!.halfAcross * 2)} m across, centre ` +
        `(${f2(band!.centreX)}, ${f2(band!.centreZ)})) where her body fits and the rule leaves her put — the nearest the rule would put her to a band point was ${f2(stood.nearestFit)} m off; nobody could ever call it`,
    );
    return;
  }
  const at = stood;
  player.teleportTo(at.x, sample(at.x, at.z, player.position.y + 1), at.z);
  tick(0.3);
  panel.call();
  for (let t = 0; t < 5 && !player.riding; t += 0.1) tick(0.1);
  if (!player.riding) {
    notes.push(`${label}: the lift would not take her (${JSON.stringify(panel.panelState())})`);
    return;
  }
  const holding = player.rideHolder?.holding ?? '?';
  const startedAt = player.putDowns;
  if (how === 'button') {
    tick(0.6);
    const here = panel.floors().find((floor) => floor.here);
    const other = panel.floors().find((floor) => !floor.here && floor.reachable);
    if (!other) {
      notes.push(`${label}: no other floor to press (here ${here?.name})`);
      player.letGo();
    } else {
      panel.go(other.index);
      for (let t = 0; t < 10 && player.riding; t += 0.1) tick(0.1);
    }
  } else {
    player.letGo();
  }
  if (player.riding) {
    fail(`${label}: the lift never let her off`);
    return;
  }
  judge(label, startedAt, holding, how === 'button' ? 'a floor button' : 'Player.letGo', 0);
}
for (const floor of inPart('rides') ? HOTEL_FLOORS : []) {
  const visit = SPACES.find((candidate) => candidate.space === floor.room.space);
  const lift = hotelDoorBands(floor.room).find((band) => band.kind === 'lift');
  if (!visit || !lift) continue;
  rideLift(`the hotel lift from ${floor.name}`, visit, world.hotel.liftPanel, lift, 'button');
}
if (inPart('rides')) {
  const lobbyLift = hotelDoorBands(LOBBY).find((band) => band.kind === 'lift');
  const lobby = SPACES.find((candidate) => candidate.space === LOBBY.space)!;
  if (lobbyLift) rideLift('the hotel lift, let go', lobby, world.hotel.liftPanel, lobbyLift, 'letGo');
}
for (const floor of inPart('rides') ? CASTLE_FLOORS : []) {
  const visit = SPACES.find((candidate) => candidate.space === floor.space)!;
  rideLift(`the castle lift from ${floor.name}`, visit, world.building.liftPanel, world.building.openArea(floor)[0]!, 'button');
}

// Each ride's lift (Jim, 19 Dec 2026: "rides will need a lift up where they
// have stairs to get in"): both stops in the park, so she is stood at each
// door as it stands (on the ground, on the deck), rides it to the other, and
// is judged where it puts her — and let go half way up, where it steps her
// out at the nearer door. The control first: the shaft's middle is inside a
// solid (the instrument can see one), and both doors' stand spots are not.
if (inPart('rides')) {
  const garden = SPACES.find((candidate) => candidate.space === SPACE_GARDEN)!;
  const lifts = world.rideLifts.all;
  if (lifts.length === 0) notes.push('ride lifts: none in this park — nothing ridden');
  for (const lift of lifts) {
    const what = lift.site.what;
    const [bottom, top] = [lift.standAt(0), lift.standAt(1)];
    process.stderr.write(
      `  ride lift: ${what} rises ${f2(lift.rise)} m; its bottom door's stand spot (${f2(bottom.x)}, ${f2(bottom.y)}, ${f2(bottom.z)}), its top's (${f2(top.x)}, ${f2(top.y)}, ${f2(top.z)})\n`,
    );
    const middle = lift.root.localToWorld(new Vector3(0, 0.05, 0));
    if (!insideAnything(world.physics, middle)) fail(`${what}: her body in the middle of the shaft, at (${f2(middle.x)}, ${f2(middle.y)}, ${f2(middle.z)}), is inside nothing — the shaft is not solid`);
    for (const index of [0, 1] as const) {
      const stand = lift.standAt(index);
      if (insideAnything(world.physics, stand)) {
        fail(`${what}: her body at its ${index === 0 ? 'bottom' : 'top'} door's stand spot (${f2(stand.x)}, ${f2(stand.y)}, ${f2(stand.z)}) is inside something: ${around(world.physics, stand, 0.05, bodyOf(player))}`);
      }
    }
    const ride = (from: 0 | 1, how: 'button' | 'letGo'): void => {
      const label = `${what}, from its ${from === 0 ? 'bottom' : 'top'}${how === 'letGo' ? ', let go half way' : ''}`;
      settle();
      garden.enter();
      tick(0.2);
      const at = lift.standAt(from);
      player.teleportTo(at.x, at.y, at.z, lift.facingOutAt(from) + Math.PI);
      tick(0.3);
      lift.call();
      // One of the crowd in it goes first, hers is the next trip (`RideLift.update`): long enough for theirs as well.
      for (let t = 0; t < 30 && !player.riding; t += 0.1) tick(0.1);
      if (!player.riding) {
        fail(`${label}: the lift would not take her (${JSON.stringify(lift.panelState())}; at its doors ${lift.isAtDoors(from, player.position.x, player.position.y, player.position.z)})`);
        return;
      }
      const holding = player.rideHolder?.holding ?? '?';
      const startedAt = player.putDowns;
      tick(0.6);
      lift.go(1 - from);
      if (how === 'letGo') {
        tick(0.35 + lift.rise / 2 / 2.5);
        player.letGo();
      } else {
        for (let t = 0; t < 10 && player.riding; t += 0.1) tick(0.1);
      }
      if (player.riding) {
        fail(`${label}: the lift never let her off`);
        return;
      }
      if (how === 'button') {
        const there = lift.standAt(1 - from);
        const off = player.position.distanceTo(there);
        if (off > 0.5) fail(`${label}: stepped out ${f2(off)} m from its ${from === 0 ? 'top' : 'bottom'} door's stand spot (${f2(there.x)}, ${f2(there.y)}, ${f2(there.z)}), at (${f2(player.position.x)}, ${f2(player.position.y)}, ${f2(player.position.z)})`);
      }
      judge(label, startedAt, holding, how === 'button' ? 'a floor button' : 'Player.letGo', 0);
    };
    // The Skyride's way out only brings people down: it must not take her up.
    if (lift.downOnly) {
      settle();
      garden.enter();
      tick(0.2);
      const at = lift.standAt(0);
      player.teleportTo(at.x, at.y, at.z, lift.facingOutAt(0) + Math.PI);
      tick(0.3);
      lift.call();
      tick(3);
      if (player.riding) fail(`${what}: it took her up from the ground, onto the way out`);
      ride(1, 'button');
      ride(1, 'letGo');
      continue;
    }
    ride(0, 'button');
    ride(1, 'button');
    ride(0, 'letGo');
  }
}

if (process.env['EXITS_STOP_AFTER'] === 'lifts') {
  for (const note of notes.filter((n) => /lift/.test(n))) console.error(`  note: ${note}`);
  for (const problem of problems) console.error(`  ✗ ${problem}`);
  process.exit(problems.length > 0 ? 1 : 0);
}
// The train: she steps onto a platform, it takes her when it comes in
// (`PlatformWait` — no chip to press), and she is let go between platforms —
// `Player.letGo`, what "Next day" does — and then taken again and ended
// between platforms the way a child ends it: Escape, Start, B or the touch
// ✕ button (`Game.endableRide` → `ParkTrain.endRide`), which jumps her
// train into the next station at once and sets her down on its platform —
// or, the train ahead in the way of the jump, sets her down there anyway and
// lets the train run on in its own time.
if (inPart('rides')) {
  const platform = world.train.interactZones()[0];
  /** Stood on the first platform until a train takes her: whether one did. */
  const boardAtPlatform = (): boolean => {
    settle();
    SPACES[0]!.enter();
    tick(0.2);
    if (platform) player.teleportTo(platform.standX, sample(platform.standX, platform.standZ, platform.y + 1), platform.standZ);
    for (let t = 0; platform && t < TRAIN_LAP_SECONDS && !player.riding; t += 0.5) tick(0.5);
    return player.riding;
  };
  if (!boardAtPlatform()) {
    notes.push(`the train: never took her from the platform she stood on in ${TRAIN_LAP_SECONDS} s`);
  } else {
    const startedAt = player.putDowns;
    tick(2); // under way
    player.letGo();
    judge('the train (let go between platforms)', startedAt, 'the train', 'Player.letGo', 0);
  }
  const ended = 'the train (ended between platforms: Escape, Start, B or the ✕)';
  const train = boardAtPlatform() ? world.train.ridden : null;
  if (!train) {
    fail(`${ended}: no train took her from the platform she stood on in ${TRAIN_LAP_SECONDS} s, so ending it between platforms asserts nothing`);
  } else {
    const startedAt = player.putDowns;
    // Out of the station and running, so what is asked is the jump, not a stop.
    for (let t = 0; t < TRAIN_LEAVES_SECONDS && train.stoppedAt() !== null; t += 0.25) tick(0.25);
    tick(1);
    if (train.stoppedAt() !== null || !player.riding) {
      fail(`${ended}: the train had not left the platform ${TRAIN_LEAVES_SECONDS + 1} s after taking her (riding=${player.riding}), so ending it between platforms asserts nothing`);
    } else {
      const from = train.noseDistance();
      world.train.endRide();
      const at = train.stoppedAt();
      const jumped = world.train.route.forwardGap(from, train.noseDistance());
      if (player.riding) fail(`${ended}: ParkTrain.endRide left her riding`);
      else {
        notes.push(
          `${ended}: ` +
            (at !== null
              ? `the train jumped ${jumped.toFixed(0)} m into station ${at} at once, and she was set down on its platform`
              : `the train ahead was in the way of the jump, so she was set down on the next platform and the train ran on`),
        );
        judge(ended, startedAt, 'the train', 'ParkTrain.endRide', 0);
      }
    }
  }
}

// A tree climbed and come down the way a child comes down: a hop.
if (inPart('rides')) {
  settle();
  SPACES[0]!.enter();
  tick(0.2);
  const tree = trees.interactZones()[0];
  if (tree) {
    player.teleportTo(tree.standX, sample(tree.standX, tree.standZ, 50), tree.standZ);
    tick(0.1);
    tree.actions?.()[0]?.run();
    tick(4);
    const startedAt = player.putDowns;
    tick(0.05, jumpOnce);
    for (let t = 0; t < 6 && player.riding; t += 0.1) tick(0.1);
    if (player.riding) fail('a tree: hopping down never brought her down');
    else judge('a tree, come down by a hop', startedAt, 'a tree', 'its own scramble down', 0);
  }
}

// The tortoise ridden all the way round, to its own stop.
if (inPart('rides')) {
  settle();
  const hall = SPACES.find((candidate) => candidate.space === SPACE_REPTILE_HOUSE)!;
  hall.enter();
  tick(0.3);
  // It may still be finishing the lap it walked without her (section 4 let her
  // off it): it takes nobody until it has parked again.
  for (let t = 0; t < 180 && !player.riding; t += 1) {
    world.reptileHouse.requestTortoiseRide();
    tick(1);
  }
  if (player.riding) {
    const startedAt = player.putDowns;
    for (let t = 0; t < 180 && player.riding; t += 0.5) tick(0.5);
    if (player.riding) fail('the tortoise: never brought her back to its stop in 180 s');
    else judge('the tortoise, ridden round to its stop', startedAt, 'the tortoise', 'its own stop', 0);
  } else {
    notes.push('the tortoise: would not take her');
  }
}

// The ice slide, ridden from its top to where she gets up in the pool.
if (inPart('rides')) {
  settle();
  releaseEverywhere();
  world.penguinHouse.requestEnter(SLIDE_TOP_SPOT);
  tick(0.3);
  // Along the picture's +X, onto the ice.
  const onward = toRoom(1, 0);
  for (let t = 0; t < 4 && !player.riding; t += 0.1) tick(0.1, stickAlong(onward.x, onward.z));
  if (player.riding) {
    const startedAt = player.putDowns;
    for (let t = 0; t < 40 && player.riding; t += 0.1) tick(0.1);
    if (player.riding) fail('the ice slide: never let her up in 40 s');
    else judge('the ice slide, to its foot', startedAt, 'the ice slide', 'getting up', 0);
  } else fail('the ice slide: put at its top, she did not slide');

  // And the fish bucket, which is stood at while she throws, and let go of.
  settle();
  releaseEverywhere();
  world.penguinHouse.requestEnter(undefined, true);
  for (let t = 0; t < 4 && !world.penguinHouse.feeding; t += 0.1) tick(0.1);
  if (world.penguinHouse.feeding) {
    const startedAt = player.putDowns;
    player.rideHolder?.letGo();
    judge('the fish bucket', startedAt, 'the fish bucket', 'letting go of it', 0);
  } else fail('the fish bucket: feeding time by its link never began');
}

// The backstops: fallen through a floor, she is stood back in the room.
for (const name of inPart('rides') ? ['hotel: hotel.lobby', 'the Reptile House'] : []) {
  const visit = SPACES.find((candidate) => candidate.name === name)!;
  settle();
  visit.enter();
  tick(0.2);
  const startedAt = player.putDowns;
  // A slipped trigger, as the backstop's own comment puts it: below the
  // room's floor and falling, with nothing under her but the park's terrain.
  player.position.y = -3;
  player.launch(-4);
  tick(0.5);
  if (player.putDowns === startedAt) fail(`${name}: the void backstop did not stand her back up`);
  else judge(`${name}: the void backstop`, startedAt, 'nothing', 'the backstop', 0);
}

// The space links the game offers from the park: the hotel's front door and
// each floor's bathroom, the Reptile House's and the library's doormats.
for (const [label, go] of [
  ['the /hotel link', () => world.hotel.requestEnterLobby()],
  ['the /hotel-bathroom link', () => world.hotel.requestEnterBathroom(BREAKFAST)],
  ['the /hotel-bathroom-lobby link', () => world.hotel.requestEnterBathroom(LOBBY)],
  ['the /hotel-bathroom-garden link', () => world.hotel.requestEnterBathroom(GARDEN_FLOOR)],
  ['the /hotel-bathroom-ocean link', () => world.hotel.requestEnterBathroom(OCEAN_FLOOR)],
  ['the /hotel-suite link', () => world.hotel.requestEnterSuite()],
  ['the /hotel-wardrobe link', () => world.hotel.requestEnterWardrobe()],
  ['the /wardrobe link', () => world.hotel.requestEnterDressing()],
  ['the /hotel-pet-wardrobe link', () => world.hotel.requestEnterPetWardrobe()],
  ['the /reptile-house-door link', () => world.reptileHouse.requestEnterDoor()],
  ['the /library-door link', () => world.library.requestEnterDoor()],
  ['the /arcade-door link', () => world.arcade.requestEnterDoor()],
  ['the /skyride-lift link', () => world.rideLifts.requestAtLift(world.coaster.lifts.entry)],
  ['the /axolotl link', () => world.boardStallRide('fountainAxolotl')],
  ['the /planetarium-door link', () => world.planetarium.requestEnterDoor()],
  ['the /penguin-house-door link', () => world.penguinHouse.requestEnterDoor()],
  ['the /keeb-house link', () => world.boardStallRide('keebHouseDoor')],
  ['the run up to the wheel, /ferris', () => world.boardStallRide('spaceFerrisWheelWalkUp')],
  ['the /ferris-wheel link', () => world.boardStallRide('spaceFerrisWheelStand')],
  // Last: it brings some of the park's children to stand round her.
  ['the /snowballs link', () => world.boardStallRide('snowballs')],
  ['the /together link', () => world.boardStallRide('together')],
  ['the /jetpacks link', () => world.boardStallRide('jetpacks')],
] as const) {
  if (!inPart('rides')) break;
  settle();
  SPACES[0]!.enter();
  tick(0.2);
  const startedAt = player.putDowns;
  if (!go()) {
    notes.push(`${label}: refused from the park`);
    continue;
  }
  tick(0.3);
  if (player.putDowns === startedAt) {
    fail(`${label}: placed her without a put-down`);
    continue;
  }
  const out = walksOut();
  arrivals.push(`${label}: now in ${spaceAt(player.position.x, player.position.z)}, out=${out.out}`);
  if (!out.out) fail(`${label}: put her where she cannot walk out — ${out.why}`);
  judgeWalkAway(label);
}

// Keeb-Kerb at his own front door, come out and solid: she still gets from the
// path to the doormat, on to the door, and off again, her pets with her.
if (inPart('rides')) {
  settle();
  SPACES[0]!.enter();
  tick(0.2);
  const host = world.keebHouse;
  if (!world.boardStallRide('keebHouseDoor')) fail('Keeb-Kerb at his door: she could not be stood on the doormat');
  const mat = player.position.clone();
  tick(6);
  const him = host.atHome;
  if (!him) fail('Keeb-Kerb at his door: he never came out');
  else {
    if (PROVE === 'host-in-doorway') him.position.set(0, 0, KEEB_HOUSE_ARCH_FRONT_Z + 0.4);
    world.physics.step(1 / 30);
    const inPark = (z: number): Vector3 => host.root.localToWorld(new Vector3(0, 0, z));
    const door = inPark(KEEB_HOUSE_ARCH_FRONT_Z);
    const path = inPark(KEEB_HOUSE_DOOR_REACH + 5);
    const his = him.getWorldPosition(new Vector3());
    const said: string[] = [];
    for (const [what, from, to] of [['from the path to the doormat', path, mat], ['from the doormat to the door', mat, door], ['from the doormat to the path', mat, path]] as const) {
      player.position.copy(from);
      player.previousPosition.copy(from);
      // On foot: she could always hop over him.
      const near = bodyReaches(from.clone(), to, [false]);
      said.push(`${what} to ${f2(near)} m`);
      if (near > REACHED + 0.1) fail(`Keeb-Kerb at his door: ${what} her body gets no nearer than ${f2(near)} m, with him ${f2(his.distanceTo(to))} m from it`);
    }
    notes.push(`Keeb-Kerb at his door, ${f2(his.distanceTo(mat))} m from her on the doormat, her pets with her: ${said.join(', ')}`);
  }
}

// The /hotel-cafe link: sat at the lobby café's middle chair — the one "Leave
// breakfast" used to strand her behind — and that chip, from there, gets her out.
if (inPart('rides')) {
  settle();
  SPACES[0]!.enter();
  tick(0.2);
  const startedAt = player.putDowns;
  const seatZone = 'hotel-chair-lobby-a-1';
  if (!world.hotel.requestEnterCafe()) fail('the /hotel-cafe link: refused from the park');
  else {
    tick(0.3);
    const seated = zonesIn('hotel.lobby')
      .find((zone) => zone.id === seatZone)
      ?.actions?.()
      .some((action) => action.label === 'Leave breakfast');
    if (!player.riding || !seated) {
      fail(`the /hotel-cafe link: not sat at ${seatZone} (riding=${player.riding}, holder ${player.rideHolder?.holding ?? 'none'})`);
    } else {
      const left = leave(seatZone, PRIMARY_ACTION);
      judge(`the /hotel-cafe link — ${seatZone} "Leave breakfast"`, startedAt, 'a breakfast chair', left, 0);
      arrivals.push(`the /hotel-cafe link: sat at ${seatZone}, left by ${left}`);
    }
  }
}

// The /hotel-tv link: stood in front of the suite's telly sofa
// (`SuiteTv.arriveAndSit`'s `teleportTo`) and sat straight down on it — and
// getting up, the way the red button or a step sideways does, puts her down
// where she walks out.
if (inPart('rides')) {
  settle();
  SPACES[0]!.enter();
  tick(0.2);
  const startedAt = player.putDowns;
  if (!world.hotel.requestEnterTv()) fail('the /hotel-tv link: refused from the park');
  else {
    tick(0.3);
    if (!player.riding || player.rideHolder?.holding !== 'the telly sofa') {
      fail(`the /hotel-tv link: not sat on the telly sofa (riding=${player.riding}, holder ${player.rideHolder?.holding ?? 'none'})`);
    } else {
      const left = leave('hotel-tv-sofa', PRIMARY_ACTION);
      judge('the /hotel-tv link — the telly sofa', startedAt, 'the telly sofa', left, 0);
      arrivals.push(`the /hotel-tv link: sat on the telly sofa, left by ${left}`);
    }
  }
}

// Her wardrobe's "All done!": from where she was dressed, inside it, she walks
// out to clear floor in front of it (`ui/StepOut.ts`, as `Game` starts it), is
// put down there, and from there she walks out of the suite.
if (inPart('rides')) {
  const label = 'her wardrobe\'s "All done!"';
  settle();
  SPACES[0]!.enter();
  tick(0.2);
  const startedAt = player.putDowns;
  if (!world.hotel.requestEnterDressing()) fail(`${label}: the /wardrobe link was refused from the park`);
  else {
    tick(0.3);
    const spot = world.hotel.dressingSpot();
    if (player.putDowns === startedAt) fail(`${label}: stood her where she is dressed without a put-down`);
    else if (!spot || Math.hypot(player.position.x - spot.x, player.position.z - spot.z) > 0.05) {
      fail(`${label}: the put-down moved her off where she is dressed (${spot ? `${spot.x.toFixed(2)}, ${spot.z.toFixed(2)}` : 'no spot'}) to ${player.position.x.toFixed(2)}, ${player.position.z.toFixed(2)}`);
    } else {
      const before = player.putDowns;
      const walk = new StepOut(player, spot, 1.5);
      for (let t = 0; t < 3 && !walk.done; t += 1 / 30) {
        walk.update(1 / 30);
        tick(1 / 30);
      }
      if (!walk.done || player.riding) fail(`${label}: her walk out of it never ended`);
      judge(label, before, 'her walk out of her wardrobe', 'its own end', 0);
      const off = Math.hypot(player.position.x - spot.out.x, player.position.z - spot.out.z);
      if (off > 0.05) fail(`${label}: put down ${off.toFixed(2)} m off the clear floor in front of it`);
      const out = walksOut();
      arrivals.push(`${label}: now in ${spaceAt(player.position.x, player.position.z)}, out=${out.out}`);
      if (!out.out) fail(`${label}: put her where she cannot walk out — ${out.why}`);
      judgeWalkAway(label);
    }
  }
}

// ------------------------------------------------------------------ 4d. every ride, ridden to its end

// The world rides, boarded as their chips board them, and ridden to their own
// finish with her pets out. The Rail Race's own end sets her back on its
// station's platform, which is what is judged here.
for (const stallId of inPart('ends') ? ['railRacer', 'skyCruiser', 'spaceFerrisWheel', 'hotAirBalloon', 'fireworks', 'fastCoaster', 'logFlume'] : []) {
  settle();
  SPACES[0]!.enter();
  tick(0.5);
  if (!boardBooth(stallId) || (tick(0.5), waitForTheSeat(stallId, 'ridden to its end:'), !player.riding)) {
    fail(`booth ride ${stallId}: would not board, so its ride to the end asserts nothing`);
    continue;
  }
  // From her seat: see the loop above.
  const startedAt = player.putDowns;
  // The Rail Race waits on its level-select card, as `Game`'s race HUD
  // answers it (`RaceHud.onChooseLevel`): the first level, pressed at once.
  if (stallId === 'railRacer') world.railRace.chooseLevel(1);
  const holding = player.rideHolder?.holding ?? '?';
  let t = 0;
  for (; t < RIDE_TO_END_SECONDS && player.riding; t += 0.5) tick(0.5);
  if (player.riding) {
    fail(`${holding}: still riding ${RIDE_TO_END_SECONDS} s in — it never came to its own end`);
    player.letGo();
    continue;
  }
  judge(`${holding}, ridden to its end (${t.toFixed(0)} s)`, startedAt, holding, 'its own end', 0);
}

// **The train, a whole lap, and off at a stop by its own chip** — the blocker
// this replaced: with a pet out, the train never left the platform once she
// was aboard, and she could not get off. Her line out; she gets on at a
// platform; it must leave, go all the way round, stand at a stop and offer
// "Get off"; she takes it; and the train must go on without her.
if (inPart('ends')) {
  settle();
  SPACES[0]!.enter();
  tick(0.5);
  let boardedIn = -1;
  // On foot onto a platform, and the train takes her when it comes in (`PlatformWait`).
  const platform = world.train.interactZones()[0];
  if (platform) player.teleportTo(platform.standX, sample(platform.standX, platform.standZ, platform.y + 1), platform.standZ);
  for (let t = 0; platform && t < TRAIN_LAP_SECONDS && boardedIn < 0; t += 0.5) {
    tick(0.5);
    if (player.riding) boardedIn = t;
  }
  if (boardedIn < 0) {
    fail(`the train: never took her from the platform she stood on in ${TRAIN_LAP_SECONDS} s, so its lap asserts nothing`);
  } else {
    const route = world.train.route;
    let last = world.train.trains[0]!.noseDistance();
    let travelled = 0;
    let leftIn = -1;
    let offered: InteractZone | null = null;
    let t = 0;
    for (; t < TRAIN_LAP_SECONDS; t += 0.25) {
      tick(0.25);
      const nose = world.train.trains[0]!.noseDistance();
      travelled += route.forwardGap(last, nose);
      last = nose;
      if (leftIn < 0 && travelled > 1) leftIn = t;
      if (travelled < route.length - 1) continue;
      offered = world.train.interactZones().find((zone) => zone.actions?.().some((action) => action.label === 'Get off')) ?? null;
      if (offered) break;
    }
    if (leftIn < 0 || leftIn > TRAIN_LEAVES_SECONDS) fail(`the train: with her aboard and her line out, it ${leftIn < 0 ? 'never left the platform' : `took ${leftIn.toFixed(1)} s to leave it`} (${TRAIN_LEAVES_SECONDS} s allowed)`);
    if (travelled < route.length - 1) fail(`the train: went ${travelled.toFixed(0)} m of its ${route.length.toFixed(0)} m lap in ${TRAIN_LAP_SECONDS} s with her aboard`);
    else if (!offered) fail(`the train: after a whole lap with her aboard, no stop offered "Get off" in ${TRAIN_LAP_SECONDS} s`);
    else {
      const startedAt = player.putDowns;
      offered.actions?.().find((action) => action.label === 'Get off')?.run();
      if (player.riding) fail('the train: its "Get off" chip did not let her off');
      else {
        judge(`the train, a whole lap (${travelled.toFixed(0)} m in ${t.toFixed(0)} s) and off at a stop`, startedAt, 'the train', 'its own "Get off" chip', 0);
        const off = world.train.trains[0]!.noseDistance();
        let goneIn = -1;
        for (let u = 0; u < TRAIN_LEAVES_SECONDS + 10 && goneIn < 0; u += 0.5) {
          tick(0.5);
          if (route.forwardGap(off, world.train.trains[0]!.noseDistance()) > 2) goneIn = u;
        }
        if (goneIn < 0) fail(`the train: did not go on without her within ${TRAIN_LEAVES_SECONDS + 10} s of her getting off`);
        else notes.push(`the train: a whole lap with her aboard and her line out (one beside her, the rest in her backpack), off at a stop by its chip, and away again ${goneIn.toFixed(1)} s later`);
      }
    }
  }
}

for (const visit of inPart('ends') ? SPACES : []) nextDayFrom(visit.name, () => visit.enter());
// Mid-ride: at breakfast, up a tree, on the train's platform ride, in the castle lift.
if (inPart('ends')) nextDayFrom('a breakfast chair', () => {
  const lobby = SPACES.find((visit) => visit.name === 'hotel: hotel.lobby')!;
  lobby.enter();
  tick(0.2);
  const chair = zonesIn(lobby.space).find((zone) => zone.id === 'hotel-chair-lobby-a-1')!;
  player.teleportTo(chair.standX, 0, chair.standZ);
  chair.actions?.()[0]?.run();
  tick(0.3);
});
if (inPart('ends')) nextDayFrom('up a tree', () => {
  SPACES[0]!.enter();
  tick(0.2);
  const tree = trees.interactZones()[0];
  if (!tree) return;
  player.teleportTo(tree.standX, sample(tree.standX, tree.standZ, 50), tree.standZ);
  tick(0.1);
  tree.actions?.()[0]?.run();
  tick(1);
});
// …and in the air under the jet pack — not a ride, so the ☰ menu is up for it.
if (inPart('ends')) {
  // A jet pack on her back, as `Game` puts one there: bought (a jet pack goes
  // straight on), and her flight asking the same `WornJetpack` the HUD's fly
  // button asks — the new `Player` will not fly without one (#891).
  const jetpack = shopItem('gear.jetpack');
  const bought = jetpack ? gameStore.buy(jetpack) : null;
  gameStore.setCarried(null);
  const pack = new WornJetpack(() => player.model.jetpackAnchor, (worn) => player.model.setJetpackWorn(worn));
  player.wornJetpack = pack;
  if (!bought || bought.outcome !== 'kept') fail('Next day from a jet-pack flight: the jet pack could not be bought');
  nextDayFrom('a jet-pack flight', () => {
    SPACES[0]!.enter();
    tick(0.2);
    // As a child takes off: the hop button pressed and held, well past the
    // beat that turns a hop into a take-off.
    const holding = { ...still, isDown: (key: string) => key === 'jump' } as typeof still;
    tick(1 / 30, { ...holding, justPressed: (key: string) => key === 'jump' } as typeof still);
    tick(1, holding);
    if (!player.isFlying) fail(`Next day from a jet-pack flight: the set-up never had her flying (pack worn=${pack.isWorn}), so the case asserts nothing`);
  });
  // Taken off again, so nothing after this flies or has its backpack put away.
  gameStore.setWornJetpack(null);
}
if (inPart('ends')) nextDayFrom('the Rail Race', () => {
  SPACES[0]!.enter();
  tick(0.2);
  world.boardStallRide('railRacer');
  tick(0.5);
});

// ------------------------------------------------------------------ 6. coverage

/**
 * Call sites (3) this check cannot drive (4/5) — each with the reason, so none
 * passes silently. Named by file and code (see `siteKeys`), so an edit
 * elsewhere in the file leaves them standing; a changed line must be named again.
 */
const NOT_DRIVEN: Readonly<Record<string, string>> = {
  'src/ui/DressUpScene.ts: player.endRide({ ...spot.out, y: spot.y, facing: spot.facing });':
    "her wardrobe shut without her walk out of it (DressUpScene.release): built over the game's UI, so not constructible headless — the same put-down, onto the same spot, that ends the walk out (StepOut), driven by her wardrobe's \"All done!\" case",
  'src/ui/DressUpScene.ts: player.beginRide(this.holder);':
    "stepping into her wardrobe (DressUpScene): built over the game's UI, so not constructible headless — the holder whose way out is the put-down named above",
  'src/Game.ts: ride.endRide();':
    "Escape or B on a ride she may end (Game.endableRide): Game is not constructible headless — the ride's own endRide, each driven here by its letGo and, the train's, itself",
  'src/Game.ts: player.teleportTo(spot.x, spot.y, spot.z, Math.atan2(at.x - spot.x, at.z - spot.z));':
    "the pet invite links (/pet?… in Game): Game is not constructible headless — the same Player.teleportTo, onto a spot `Physics.standingSpot` has already found her body fits",
  'src/world/TreeClimbing.ts: else if (this.player.riding) this.player.endRide(this.startSpot());':
    'the tree holder let go with no tree in hand — defensive: a climb always has its tree; the same endRide as the driven letGo beside it',
  'src/world/TreeClimbing.ts: if (this.player.riding) this.player.endRide(this.startSpot());':
    'the climb bailing out because its tree vanished mid-climb — defensive, unreachable in a built park; endRide through the rule like every other',
  'src/world/building/Building.ts: player.endRide({':
    "the helter-skelter's own landing — no trigger in this build starts a non-giant slide (`startRide` is only called for the ginormous slide)",
  'src/world/hotel/Hotel.ts: player.teleportTo(out.x, out.y, out.z, out.facing);':
    "a save inside the hotel restored before its interior loaded (to the hotel's way out, `Hotel.wayOut`) — only when main.ts's preload of it failed; every headless build has the interior up front (eagerInteriors), so she is never restored into an unbuilt room here",
  'src/world/hotel/interior.ts: player.teleportTo(BREAKFAST.originX, 0, BREAKFAST.originZ, 0);':
    '/hotel-breakfast with every Floor 1 chair taken — guests take 3 of its 14 chairs, so the link always seats her (driven via the chairs)',
  'src/world/hotel/interior.ts: player.endRide(stood);':
    "a window view let go before its iris reached the middle — headless, the iris's middle runs at once, so the shot is always up by then",
  'src/world/reptileHouse/ReptileHouse.ts: player.teleportTo(mat.x, REPTILE_HOUSE_FLOOR_Y, mat.z, facing);':
    "the Reptile House's doormat on its own forecourt — only when the park has no plot for the building; this park has one (the plot's doormat is driven)",
  'src/Game.ts: player.teleportTo(at.x, at.y, at.z, facing);':
    'restoring a save into its space (Game.restorePlace): Game is not constructible headless — the same Player.teleportTo, and (4) drives the hotel restore it pairs with; check:update-keeps-place drives it in a browser',
  'src/Game.ts: player.teleportTo(at.x, at.y, at.z, facing, RESTORE_SEARCH_REACH);':
    "restoring a save whose spot the new build buried (Game.restorePlace, step 2): Game is not constructible headless — the same Player.teleportTo with a wider search",
  'src/Game.ts: player.teleport(point.x, point.z, facing);':
    "restoring a save onto its space's own stand points (Game.restorePlace, step 3): Game is not constructible headless — the same Player.teleport, onto World.openAreaAt's points",
  'src/Game.ts: player.teleportTo(at.x, at.y, at.z, facing); #2':
    "restoring a save where nothing in its space fits (Game.restorePlace, step 4): Game is not constructible headless — the same Player.teleportTo, the rule's own best guess",
  'src/Game.ts: this.player.teleportTo(spawn.x, this.player.position.y, spawn.z, DEFAULT_SPAWN_FACING);':
    'restoring a save in the park: Game is not constructible headless — the same Player.teleportTo',
  'src/Game.ts: if (y === undefined) this.player.teleport(x, z, yaw);': '/spawn?pos=x,z: Game.enterDebugSpawn — the same Player.teleport',
  'src/Game.ts: else this.player.teleportTo(x, y, z, yaw);': '/spawn?pos=x,y,z: Game.enterDebugSpawn — the same Player.teleportTo',
  'src/world/FacePaintStall.ts: this.player.teleport(this.standX, this.standZ, Math.atan2(stallX() - this.standX, stallZ() - this.standZ));':
    "/face-paint: FacePaintStall.requestOpen, reached only from Game's deep-link dispatch (Game is not constructible headless) — the same Player.teleport, onto the stall's own stand spot, the one its chip walks her to",
  'src/world/coaster/Coaster.ts: this.player.endRide({ x, y: terrainHeight(x, z), z, facing: 0 });':
    "the Sky Cruiser on a park with no station (one decided before the station existed): its rider put down at the plan's exit; this park has a station, and its deck's put-down is driven",
  'src/world/balloon/BalloonRide.ts: player.beginRide(jump.holder);':
    "jumping out of the hot air balloon (Jim, 21 Dec 2026): driven by check:parachute on three parks, which jumps her out by the jump button and `/parachute` and judges every landing by its own measures — kept out of here, which already runs to the edge of its shard's clock",
  'src/world/balloon/ParachuteJump.ts: player.endRide({ x: _at.x, y: _at.y, z: _at.z, facing: this.facing });':
    "the parachute's landing, through the put-down rule like every other: driven by check:parachute on three parks, which asserts the rule leaves her on her landing spot and every spot is walkable ground inside the park",
  'src/Game.ts: ride.endRide();':
    "Escape, Start, B or the ✕ on the screen on the Sky Cruiser or the train: Game is not constructible headless — Coaster.endRide is its letHerOff(), the deck put-down Player.letGo drives here; ParkTrain.endRide, the train's, is driven here itself (ended between platforms)",
};
/**
 * **Which part drives each place this check drives** ({@link PARTS}): the part
 * named must drive it, or this fails there. Another may as well, on its way.
 */
const DRIVEN_IN: Readonly<Record<string, Part>> = {
  'src/ui/StepOut.ts: player.beginRide(this.holder);': 'rides',
  'src/ui/StepOut.ts: if (this.player.rideHolder === this.holder) this.player.endRide({ ...this.spot.out, y: this.spot.y, facing: this.spot.facing });': 'rides',
  'src/world/StallView.ts: player.beginRide(this.holder);': 'places',
  'src/world/StallView.ts: player.teleport(this.stand.x, this.stand.z);': 'places',
  'src/world/StallView.ts: player.endRide({ x: player.position.x, y: player.position.y, z: player.position.z, facing: this.facing });': 'places',
  'src/world/TreeClimbing.ts: this.player.beginRide(this.climbHolder);': 'places',
  'src/world/TreeClimbing.ts: if (tree) this.player.endRide(this.footOf(tree));': 'places',
  'src/world/TreeClimbing.ts: this.player.endRide({ x: pose.x, y: pose.y, z: pose.z, facing: pose.facing });': 'rides',
  'src/world/arcade/Arcade.ts: player.teleportTo(ARCADE_ORIGIN_X + spot.x, ARCADE_FLOOR_Y, ARCADE_ORIGIN_Z + spot.z, facing);': 'places',
  'src/world/arcade/Arcade.ts: player.teleportTo(out.x, out.y, out.z, facing);': 'places',
  'src/world/arcade/clawMachine.ts: player.beginRide(this.holder);': 'places',
  'src/world/arcade/clawMachine.ts: player.endRide({ x: player.position.x, y: player.position.y, z: player.position.z, facing: player.facing });': 'places',
  'src/world/balloon/BalloonRide.ts: player.teleportTo(stand.x, stand.y, stand.z, this.site.facing + Math.PI);': 'rides',
  'src/world/balloon/BalloonRide.ts: player.beginRide(this.holder);': 'rides',
  'src/world/balloon/BalloonRide.ts: if (this.player?.riding) this.player.endRide({ x: at.x, y: at.y, z: at.z, facing: this.site.facing });': 'rides',
  'src/world/building/Building.ts: player.beginRide(this.feastHolder);': 'places',
  'src/world/building/Building.ts: player.endRide(': 'places',
  'src/world/building/Building.ts: player.teleportTo(floorX(floor, localX), BUILDING_BASE_Y, floorZ(floor, localZ), facing);': 'places',
  'src/world/building/Building.ts: player.teleportTo(out.x, out.y, out.z, out.facing);': 'places',
  'src/world/building/Building.ts: player.beginRide(this.slideHolder);': 'rides',
  'src/world/building/Building.ts: player.endRide(put);': 'rides',
  'src/world/coaster/Coaster.ts: this.player.endRide({ x: at.x, y: at.y, z: at.z, facing: door.facing });': 'rides',
  'src/world/coaster/Coaster.ts: if (spot) this.player.teleportTo(spot.at.x, spot.at.y, spot.at.z, spot.facing);': 'rides',
  'src/world/coaster/Coaster.ts: this.player.beginRide(this.holder);': 'rides',
  'src/world/entrance/ArrivalSequence.ts: player.beginRide(this.holder);': 'places',
  'src/world/entrance/ArrivalSequence.ts: player.endRide({': 'places',
  'src/world/ferrisWheel/FerrisWheelRide.ts: this.player.beginRide(this.holder);': 'rides',
  'src/world/ferrisWheel/FerrisWheelRide.ts: this.player?.endRide({ x, y: terrainHeight(x, z), z, facing });': 'rides',
  'src/world/fireworks/FireworksShow.ts: player.teleportTo(stand.x, stand.y, stand.z, stand.facing);': 'rides',
  'src/world/fireworks/FireworksShow.ts: player.beginRide(this.holder);': 'rides',
  'src/world/fireworks/FireworksShow.ts: this.player?.endRide({ x: stand.x, y: stand.y, z: stand.z, facing: stand.facing });': 'rides',
  'src/world/flume/footSlide.ts: player.beginRide(this.holder);': 'rides',
  'src/world/flume/footSlide.ts: player.endRide({ x: floor.x, y: floor.y, z: floor.z, facing: this.heading() });': 'rides',
  'src/world/fountainAxolotlHome.ts: player.teleport(centre.x + Math.sin(bearing) * out, centre.z + Math.cos(bearing) * out, bearing + Math.PI);': 'rides',
  'src/world/hotel/interior.ts: player.teleportTo(bed.x, BED_MATTRESS_TOP, bed.z + NAP_FEET_Z, 0);': 'ends',
  'src/world/hotel/interior.ts: player.teleportTo(room.originX, 0, room.originZ, Math.PI);': 'places',
  'src/world/hotel/interior.ts: player.teleportTo(SUITE.originX + spot.x, 0, SUITE.originZ + spot.z, spot.facing);': 'rides',
  'src/world/hotel/interior.ts: player.teleportTo(SUITE.originX + x, 0, SUITE.originZ + z, Math.atan2(stand.x - x, stand.z - 0.8 - z));': 'rides',
  'src/world/hotel/interior.ts: player.teleportTo(SUITE.originX + stand.x, 0, SUITE.originZ + stand.z, stand.facing + Math.PI);': 'rides',
  'src/world/hotel/interior.ts: player.teleportTo(': 'rides',
  'src/world/hotel/interior.ts: player.teleportTo(room.originX + bathroom.standX, 0, room.originZ + bathroom.standZ, facing);': 'rides',
  'src/world/hotel/interior.ts: player.teleportTo(out.x, out.y, out.z, out.facing);': 'places',
  'src/world/hotel/interior.ts: player.teleportTo(room.originX + landing.x, 0, room.originZ + landing.z, landing.facing);': 'places',
  'src/world/hotel/interior.ts: player.teleportTo( #2': 'places',
  'src/world/hotel/interior.ts: player.beginRide(this.chairHolder);': 'places',
  'src/world/hotel/interior.ts: player.endRide({ x: seat.x, y: 0, z: seat.z, facing: chair?.facing ?? player.facing });': 'places',
  'src/world/hotel/interior.ts: player.beginRide(this.bedHolder);': 'ends',
  'src/world/hotel/interior.ts: player.endRide({ x: bed.x, y: BED_MATTRESS_TOP, z: bed.z + NAP_FEET_Z, facing: 0 });': 'ends',
  "src/world/hotel/interior.ts: player.beginRide({ holding: 'a painting', letGo: () => this.cine.cancel(), companion: 'not a ride' });": 'places',
  'src/world/hotel/interior.ts: player.endRide(stand);': 'places',
  'src/world/hotel/interior.ts: player.beginRide(holder);': 'places',
  'src/world/hotel/interior.ts: player.endRide(stood); #2': 'places',
  'src/world/hotel/tv/SuiteTv.ts: player.beginRide(this.holder);': 'rides',
  'src/world/hotel/tv/SuiteTv.ts: player.teleportTo(SUITE.originX + SUITE_TV_SOFA_X, 0, SUITE.originZ + STAND_Z, SEATED_FACING);': 'rides',
  'src/world/hotel/tv/SuiteTv.ts: player.endRide({ x: SUITE.originX + SUITE_TV_SOFA_X, y: 0, z: SUITE.originZ + STAND_Z, facing: SEATED_FACING });': 'rides',
  'src/world/library/Library.ts: player.endRide({ x: LIBRARY_ORIGIN_X + at.x, y: LIBRARY_FLOOR_Y + top, z: LIBRARY_ORIGIN_Z + at.z });': 'places',
  'src/world/library/Library.ts: player.beginRide(this.cushionHolder);': 'places',
  'src/world/library/Library.ts: player.teleportTo(LIBRARY_ORIGIN_X + spot.x, LIBRARY_FLOOR_Y, LIBRARY_ORIGIN_Z + spot.z, facing);': 'places',
  'src/world/library/Library.ts: player.teleportTo(out.x, out.y, out.z, facing);': 'places',
  'src/world/ferrisWheel/FerrisWheelRide.ts: player.teleport(x, z, bearing + Math.PI);': 'rides',
  'src/world/ferrisWheel/FerrisWheelRide.ts: player.teleport(x, z, bearing + Math.PI); #2': 'rides',
  'src/world/keebHouse/host.ts: player.teleport(stall.standX, stall.standZ, stall.definition.facing + Math.PI);': 'rides',
  'src/world/lift/Lift.ts: player.beginRide(this.holder);': 'rides',
  'src/world/lift/Lift.ts: player.endRide({ x: this.stepTo.x, y: this.stepTo.y, z: this.stepTo.z, facing: this.stepFacing });': 'rides',
  'src/world/lift/Lift.ts: player.endRide(this.letOut(player));': 'rides',
  'src/world/lift/RideLifts.ts: player.teleportTo(at.x, at.y, at.z, lift.facingOutAt(0) + Math.PI);': 'rides',
  'src/world/penguinHouse/hall.ts: player.beginRide(this.chairHolder);': 'places',
  'src/world/penguinHouse/hall.ts: player.endRide({ x: PENGUIN_ORIGIN_X + at.x, y: PENGUIN_FLOOR_Y, z: PENGUIN_ORIGIN_Z + at.z, facing: chair.turn + CAMERA_FACING_YAW });': 'places',
  'src/world/penguinHouse/hall.ts: player.beginRide(this.feeder);': 'rides',
  'src/world/penguinHouse/hall.ts: if (player?.rideHolder === this.feeder) player.endRide({ x: PENGUIN_ORIGIN_X + FEED_SPOT.x, y: PENGUIN_FLOOR_Y, z: PENGUIN_ORIGIN_Z + FEED_SPOT.z, facing: (FEED_SPOT.facing * Math.PI) / 180 });': 'rides',
  'src/world/penguinHouse/PenguinHouse.ts: player.teleportTo(PENGUIN_ORIGIN_X + at.x, PENGUIN_FLOOR_Y + (at.y ?? 0), PENGUIN_ORIGIN_Z + at.z, ((at.facing ?? PENGUIN_ARRIVAL.facing) * Math.PI) / 180);': 'places',
  'src/world/penguinHouse/PenguinHouse.ts: player.teleportTo(out.x, out.y, out.z, facing);': 'places',
  'src/world/penguinHouse/iceSlide.ts: player.beginRide(this.holder);': 'rides',
  'src/world/penguinHouse/iceSlide.ts: player.endRide({ x: PENGUIN_ORIGIN_X + there.x, y: PENGUIN_FLOOR_Y - poolDepth(at.x, at.z), z: PENGUIN_ORIGIN_Z + there.z, facing: this.heading() });': 'rides',
  'src/world/planetarium/Planetarium.ts: player.beginRide(this.seatHolder);': 'places',
  'src/world/planetarium/Planetarium.ts: if (player?.riding) player.endRide({ x: PLANETARIUM_ORIGIN_X + seat.standX, y: PLANETARIUM_FLOOR_Y, z: PLANETARIUM_ORIGIN_Z + seat.standZ });': 'places',
  'src/world/planetarium/Planetarium.ts: player.teleportTo(PLANETARIUM_ORIGIN_X + at.x, PLANETARIUM_FLOOR_Y, PLANETARIUM_ORIGIN_Z + at.z, ((at.facing ?? PLANETARIUM_ARRIVAL.facing) * Math.PI) / 180);': 'places',
  'src/world/planetarium/Planetarium.ts: player.teleportTo(out.x, out.y, out.z, facing);': 'places',
  'src/world/railRace/RailRace.ts: this.player.beginRide(this.holder);': 'rides',
  'src/world/railRace/RailRace.ts: this.player.endRide({ x: platformX, y: platformY, z: platformZ, facing });': 'rides',
  'src/world/reptileHouse/ReptileHouse.ts: player.teleportTo(REPTILE_HOUSE_ORIGIN_X + REPTILE_ARRIVAL_X, REPTILE_HOUSE_FLOOR_Y, REPTILE_HOUSE_ORIGIN_Z + REPTILE_ARRIVAL_Z, Math.PI);': 'places',
  'src/world/reptileHouse/ReptileHouse.ts: player.teleportTo(REPTILE_HOUSE_ORIGIN_X + x, REPTILE_HOUSE_FLOOR_Y, REPTILE_HOUSE_ORIGIN_Z + z, facing);': 'rides',
  'src/world/reptileHouse/ReptileHouse.ts: player.teleportTo(out.x, out.y, out.z, out.facing);': 'places',
  'src/world/reptileHouse/ReptileHouse.ts: player.teleportTo(mat.x, this.outsideGround(mat.x, mat.z), mat.z, facing);': 'rides',
  'src/world/reptileHouse/tortoiseRide.ts: player.beginRide(this.holder);': 'rides',
  'src/world/reptileHouse/tortoiseRide.ts: player.endRide({': 'places',
  'src/world/reptileHouse/tortoiseRide.ts: player.endRide({ #2': 'rides',
  'src/world/World.ts: this.her?.teleport(x, z, facing);': 'rides',
  'src/world/snowballs/Snowballs.ts: player.teleport(x, z, CAMERA_FACING_YAW);': 'rides',
  'src/world/thrillRide/ThrillRide.ts: player.teleportTo(spot.x, spot.y, spot.z, this.yawOf(this.group.getWorldQuaternion(this.turn)) + Math.PI);': 'rides',
  'src/world/thrillRide/ThrillRide.ts: player.beginRide(this.holder);': 'rides',
  'src/world/thrillRide/ThrillRide.ts: this.player.endRide({ x: spot.x, y: spot.y, z: spot.z, facing });': 'rides',
  'src/world/train/ParkTrain.ts: this.ridden?.endRide();': 'rides',
  'src/world/train/Train.ts: player.beginRide(this.holder);': 'rides',
  'src/world/train/Train.ts: player.endRide(': 'rides',
};
const undriven: string[] = [];
const covered: string[] = [];
for (const [site, placement] of [...sites].sort()) {
  const key = siteKeys.get(site)!;
  // Runtime frames carry the line the call starts on, which is the line matched.
  if (driven.has(site)) {
    covered.push(`${site} (${placement}) ×${driven.get(site)}`);
    if (!DRIVEN_IN[key]) fail(`${site} (${placement}) is driven here, and no part is named for it — name it in DRIVEN_IN as '${key}'`);
  } else if (NOT_DRIVEN[key]) {
    undriven.push(`${site} (${placement}): ${NOT_DRIVEN[key]}`);
  } else if (DRIVEN_IN[key] && !inPart(DRIVEN_IN[key])) {
    undriven.push(`${site} (${placement}): --part=${DRIVEN_IN[key]}'s to drive`);
  } else if (DRIVEN_IN[key]) {
    undriven.push(`${site} (${placement}): NOT DRIVEN`);
    fail(`${site} (${placement}) places her and --part=${DRIVEN_IN[key]}, named for it in DRIVEN_IN, never drove it: '${key}'`);
  } else {
    undriven.push(`${site} (${placement}): NOT DRIVEN and no reason given`);
    fail(`${site} (${placement}) places her and this check never drove it — drive it in (4)/(5) and name its part in DRIVEN_IN, or name it in NOT_DRIVEN as '${key}' with why`);
  }
}
const keys = new Set(siteKeys.values());
for (const key of [...Object.keys(NOT_DRIVEN), ...Object.keys(DRIVEN_IN)]) {
  if (!keys.has(key)) fail(`NOT_DRIVEN or DRIVEN_IN names '${key}', which is no longer a placement — remove it, or name the line as it now reads`);
}

// ------------------------------------------------------------------ her body, on every walk

/**
 * **On every walk this check makes — every walk-out and every doorway walk —
 * her body is never inside anything, and nothing but her own walk moves her.**
 * What the old wedge rescue's watch stood for (#891 took the rescue away: a
 * body the physics moves is never left inside a solid, and a put-down only
 * ever stands her where her body fits). Asked of every frame, at her body's
 * own feet, people aside; and no frame of a walk-out may carry her further
 * than {@link FRAME_REACH}, a sprint's frame and a step's lift.
 */
/** The fewest walks each part must have watched: whole, 100 as ever; the rides' part made 54 and the ends' 25 (26 Dec 2026), and "places" still makes 100 alone. */
const FEWEST_WALKS = PART_ASKED === 'rides' ? 45 : PART_ASKED === 'ends' ? 20 : 100;
if (walksWatched < FEWEST_WALKS) fail(`her body on walks: only ${walksWatched} walks watched — too few to say she is never inside anything on one`);
if (insideOnWalks.length > 0) {
  fail(
    `her body was inside something on ${insideOnWalks.length} walk(s):\n      ` +
      insideOnWalks.slice(0, 12).join('\n      ') +
      (insideOnWalks.length > 12 ? `\n      … and ${insideOnWalks.length - 12} more` : ''),
  );
}
if (largestWalkFrame.metres > FRAME_REACH) {
  fail(`her body on walks: one frame carried her ${largestWalkFrame.metres.toFixed(2)} m (${largestWalkFrame.what}) — more than her own walk can (${FRAME_REACH.toFixed(2)} m): something else moved her`);
}

// ------------------------------------------------------------------ report

const moved = exits.filter((exit) => exit.moved > 0);
say(`check:exits — the rule's own clauses:\n  ${notes.filter((note) => note.startsWith('rule')).join('\n  ')}`);
say(`check:exits — ${notes.find((note) => note.startsWith('instrument controls:')) ?? 'instrument controls: NOT RUN'}`);
say(`check:exits — ${notes.find((note) => note.startsWith('router agreement')) ?? 'router agreement: NOT RUN'}`);
say(`check:exits — ${notes.find((note) => note.startsWith('off the lattice')) ?? 'off the lattice: NOT RUN'}`);
say(`check:exits — ${notes.filter((note) => note.startsWith('instrument controls, on benches')).join('\n  ') || 'instrument controls on benches: NOT RUN'}`);
say(
  `check:exits — walked away from every put-down on her own body: the shortest was ${nearest.walked.toFixed(2)} m (${nearest.what}); she must get ${WALK_AWAY} m. ` +
    `${neededJumps.length} got away only by jumping${neededJumps.length ? `:\n  ${neededJumps.slice(0, 12).join('\n  ')}${neededJumps.length > 12 ? `\n  … and ${neededJumps.length - 12} more` : ''}` : ''}`,
);
say(
  `check:exits — her body on ${walksWatched} walk-outs and doorway walks: inside something on ${insideOnWalks.length} (must be 0); ` +
    `the longest frame ${largestWalkFrame.metres.toFixed(3)} m (${largestWalkFrame.what || 'none'}), allowed ${FRAME_REACH.toFixed(2)} m`,
);
say(
  `check:exits — ${sites.size} placement call sites in src/ outside Player.ts (endRide/teleportTo/teleport/beginRide), ` +
    `${covered.length} driven here, ${undriven.length} not:\n  ` +
    [...covered.map((line) => `driven   ${line}`), ...undriven.map((line) => `NOT      ${line}`)].join('\n  '),
);
say(
  `check:exits — ${exits.length} exits entered and left in ${SPACES.length} spaces; ${moved.length} of them the rule moved ` +
    `(worst ${Math.max(0, ...moved.map((exit) => exit.moved)).toFixed(2)} m). ${putDownCount} put-downs, ` +
    `${(putDownMsTotal / Math.max(1, putDownCount)).toFixed(1)} ms on average; the slowest ${slowest.ms.toFixed(1)} ms ` +
    `at ${slowest.site}:\n  ` +
    exits.map((exit) => `${exit.what} → ${exit.left}${exit.moved > 0 ? `, moved ${exit.moved.toFixed(2)} m` : ''}`).join('\n  '),
);
say(`check:exits — door walks stopped short of the door (${stoppedShort.length}):${stoppedShort.length ? `\n  ${stoppedShort.join('\n  ')}` : ' none'}`);
say(
  `check:exits — the router said "cannot reach the way out" ${routerWrong.length} time(s) where her body went there` +
    (routerWrong.length ? `:\n  ${routerWrong.join('\n  ')}` : ''),
);
say(`check:exits — arrivals:\n  ${arrivals.join('\n  ')}`);
say(`check:exits — Next day (a pet was off choosing its clothes on ${petErrands} of them, and was asked back):\n  ${nextDays.join('\n  ')}`);
say(`check:exits — her companions on every holder she was boarded onto (${companionsAsked.size}):\n  ${[...companionsAsked.values()].join('\n  ')}`);
say(`check:exits — her companion off its seat on every ride with one (${steppedOff.size}):\n  ${[...steppedOff.values()].join('\n  ') || 'NONE — nothing asked'}`);
if (steppedOff.size === 0) fail('her companion stepping off: no ride seated her companion, so nothing was asked');
for (const note of notes.filter((note) => !note.startsWith('rule') && !note.startsWith('instrument') && !note.startsWith('router agreement') && !note.startsWith('off the lattice'))) say(`  note: ${note}`);
if (problems.length > 0) {
  for (const problem of problems) console.error(`  ✗ ${problem}`);
  console.error(`check:exits FAILED — ${problems.length} problem(s)`);
  process.exit(1);
}
console.log('check:exits OK');
