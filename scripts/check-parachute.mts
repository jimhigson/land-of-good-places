/**
 * **Jumping out of the hot air balloon, on one park, measured** — every landing
 * on walkable ground inside the park, for her and for every one of her pets.
 *
 * ```
 * LGP_SEED=5 node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/check-parachute.mts
 * ```
 *
 * `pnpm run check:parachute` runs it on one park (CI, `check:shard-14`). Jim, 21 Dec 2026: *"being
 * able to jump out with a parachute sounds fun, let's allow hitting 'jump' to
 * jump out. Pets get them too (smaller ones)"* — and a soft landing on walkable
 * ground inside the park: never on a roof, in water, on a ride's track or
 * outside the boundary.
 *
 * The landing rule has one owner (`world/balloon/landing.ts`). **This does not
 * ask it.** A landing spot is judged here by three measures of its own, none of
 * which the rule reads:
 *
 * - **what is drawn there** — a ray down through the scene's meshes as drawn,
 *   from high over the spot and round the room a body needs: the first thing it
 *   meets must be the ground, not a roof, a tree, a rail, a lamp or water;
 * - **what is solid there** — the physics world's own ground under the spot
 *   (`Physics.groundBelow`, people aside): the planet's ground, not a deck, a
 *   bench or a basin's rim;
 * - **the railway** — the train's own answer (`ParkTrain.onTheLine`);
 *
 * and inside the park's boundary. **Controls first**: the same measures at the
 * fountain, a roof, the railway and outside the wall must each say no — and a
 * jump made with the landing rule switched off, over a roof, must be caught —
 * or a clean run below means nothing.
 *
 * Then the jumps: pressed with jump, as she would, at several heights, out over
 * the park and out past its wall, steered every way (and by a tap, at a bad
 * spot), with 0, 1 and 3 pets; and `/parachute`'s own jump. Each must land her
 * where the measures above allow, the put-down rule must leave her there, every
 * pet must land on a spot of its own near her and be at her heels after, nobody
 * may pass through anything solid on the way down, and the balloon must come
 * back to its deck on its own.
 */
import './headless-canvas.mjs';
import { Mesh, Quaternion, Raycaster, Vector3, type Object3D } from 'three';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { Player } from '../src/entities/Player.ts';
import { IsoCamera } from '../src/core/IsoCamera.ts';
import { Parade } from '../src/entities/parade/Parade.ts';
import { ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z } from '../src/world/entrance/layout.ts';
import { PARK_BOUNDARY } from '../src/world/boundary.ts';
import { altitudeAt, groundRadiusAt, liftFromGround, upAt } from '../src/world/terrain.ts';
import { parkPointOfWorld, worldOf } from '../src/world/geo/parkPoint.ts';
import { readDrawnPark } from '../src/world/balloon/placement.ts';
import { PARK_SEED } from '../src/world/parkManifest.ts';
import { gameStore } from '../src/state/index.ts';
import { shopItem } from '../src/world/building/shops/catalogue.ts';
import { Chute, HER_CHUTE } from '../src/world/balloon/Chute.ts';
import { ChuteCloth, type ClothBall } from '../src/world/balloon/chuteCloth.ts';
import { JUMP_FROM_HEIGHT } from '../src/world/balloon/BalloonRide.ts';
import { BALLOON_BASKET_HALF_WIDTH, BALLOON_ENVELOPE_RADIUS, BALLOON_FLOOR_TOP, BALLOON_HEIGHT, BALLOON_HER_SPOT, BALLOON_RIM_TOP, BALLOON_THROAT_Y } from '../src/art/models/hotAirBalloon.ts';
import { HerPack } from '../src/world/balloon/herPack.ts';
import { CLEAR_OF_THE_BALLOON, ParachuteJump } from '../src/world/balloon/ParachuteJump.ts';
import { LANDING_ROOM, PET_LANDING_ROOM, landingRefusal } from '../src/world/balloon/landing.ts';
import { PARK_EDGE_SOLID } from '../src/world/parkEdgeLeash.ts';
import { BalloonFlight } from '../src/world/balloon/BalloonFlight.ts';
import type { ObstacleTops } from '../src/world/balloon/route.ts';
import { ASK_PAST_PEOPLE, type Collider } from '../src/physics/Physics.ts';

const problems: string[] = [];
const fail = (why: string): void => {
  problems.push(why);
};
const say = (line: string): void => {
  process.stdout.write(`${line}\n`);
};

/** How far over the ground the first thing a ray meets may be and still be the ground: a path's lip, a tuft. */
const GROUND_TOLERANCE = 0.35;
/** How near her a pet must land, and be three seconds after, metres: round her, at her heels. */
const PET_NEAR = 9;
/** How far the put-down rule may move her off her landing spot and that still be the spot: it should not move her at all. */
const PUT_DOWN_SLACK = 0.1;
/** The longest a descent may take, seconds, before it is a fault: from cruise height at a float, with a long steer. */
const LONGEST_DESCENT = 60;

// ------------------------------------------------------------------ the park, her, and three pets

gameStore.earn(1000);
const PETS: string[] = [];
for (const id of ['pet.bunny', 'pet.kitten', 'pet.keebKerb']) {
  const spec = shopItem(id);
  const bought = spec ? gameStore.buy(spec) : null;
  if (!bought || bought.outcome !== 'kept') fail(`${id} could not be bought — the pets' landings cannot be checked`);
  else PETS.push(bought.item.uid);
}
gameStore.setCarried(null);

const started = performance.now();
const { world, scene } = quietly(() => buildHeadlessPark());
say(`check:parachute — seed ${PARK_SEED}, park built in ${((performance.now() - started) / 1000).toFixed(1)} s`);
const balloon = world.balloon;
if (!balloon) {
  say('  no balloon deck on this park — nothing to jump from');
  process.stderr.write(`check:parachute — seed ${PARK_SEED}: NO BALLOON on this park, so this seed asserts nothing\n`);
  process.exit(0);
}
const { physics } = world;
const camera = new IsoCamera();
const player = quietly(() => new Player(physics, camera, new Vector3(ENTRANCE_PLAYER_X, 0, ENTRANCE_PLAYER_Z)));
scene.add(player.group);
world.attachPlayer(player as never);
const parade = new Parade(player as never, world, camera);
scene.add(parade.group);
world.attachParade(parade);

const input = {
  moveX: 0,
  moveY: 0,
  moveAmount: 0,
  manualMoveActive: false,
  jump: false,
  isDown: () => false,
  justPressed(action: string): boolean {
    return action === 'jump' && input.jump;
  },
  setMouseCaptureActive: (): void => {},
  setNavigationMove: (): void => {},
  setNavigationSprint: (): void => {},
};
let elapsed = 1000;
function tick(seconds: number, each?: () => boolean | void): void {
  const dt = 1 / 30;
  for (let t = 0; t < seconds - 1e-9; t += dt) {
    elapsed += dt;
    const context = { dt, elapsed, frame: Math.round(elapsed * 30), input, playerPosition: player.position, cameraForward: camera.forward };
    player.update(context as never);
    world.update(context as never);
    parade.update(context as never);
    physics.step(dt);
    input.jump = false;
    if (each?.() === true) return;
  }
}
function settle(): void {
  if (player.riding) player.letGo();
  tick(0.2);
}
settle();

// ------------------------------------------------------------------ the measures

/** Everything drawn that a landing could be under or on: the park as built, without her, her pets, the balloon or the people walking about. */
const drawnRoots: Object3D[] = scene.children.filter(
  (child) => child !== player.group && child !== parade.group && child !== world.npcs.group && child.name !== 'sky',
);
const raycaster = new Raycaster();
// Sprites (signs, sparkles) face a camera to be hit at all; without one the ray throws.
raycaster.camera = camera.camera;
const _from = new Vector3();
const _up = new Vector3();
const _ground = new Vector3();
/** Who an object belongs to, by its nearest named ancestors: `railRace/railRace:sleepers`. */
function lineage(object: Object3D): string {
  const names: string[] = [];
  for (let node: Object3D | null = object; node && names.length < 3; node = node.parent) if (node.name) names.unshift(node.name);
  return names.join('/') || '(unnamed)';
}
/** Inside the balloon, a part of the moving balloon, or a part of a parachute: never what a landing is on. */
function moving(object: Object3D): boolean {
  for (let node: Object3D | null = object; node; node = node.parent) {
    if (node === balloon!.group) return true;
    if (node.name === 'prop.parachute' || node.name === 'parachute') return true;
  }
  return false;
}
/** The first thing drawn straight down onto (x, z), from high over it: how far over the ground, and what. */
function drawnOn(x: number, z: number): { over: number; what: string } {
  liftFromGround(x, z, 60, _from);
  upAt(_from.x, _from.y, _from.z, _up);
  raycaster.set(_from, _up.clone().negate());
  raycaster.far = 80;
  for (const hit of raycaster.intersectObjects(drawnRoots, true)) {
    if (!(hit.object instanceof Mesh) || !hit.object.visible || moving(hit.object)) continue;
    // The pool of light under a lamp: drawn over the ground, nothing to stand on or in.
    if (hit.object.name === 'lamp-ground-glow' || hit.object.parent?.name.startsWith('lamp-ground-glow')) continue;
    // A flower: she walks through them, and the landing rule lets her stand among them (`KNEE_HIGH`).
    if (FLOWERS.test(lineage(hit.object))) continue;
    let shown = true;
    for (let node: Object3D | null = hit.object; node; node = node.parent) if (!node.visible) shown = false;
    if (!shown) continue;
    liftFromGround(x, z, 0, _ground);
    return { over: altitudeAt(hit.point.x, hit.point.y, hit.point.z), what: lineage(hit.object) };
  }
  return { over: -Infinity, what: 'nothing' };
}
const FLOWERS = /^flowers\//;
const WATER = /water|pond|pool/i;
const TRACK = /railRace|parkTrain|train|coaster|skyCruiser|skyride|rail|track|sleeper/i;
/**
 * **Why nobody should have come down at (x, z)**, by this check's own measures
 * (none of them the landing rule's), or null if it is a good spot: the middle
 * and a ring round it the size of the body's room.
 */
function landingFault(x: number, z: number, room: number): string | null {
  if (!PARK_BOUNDARY.contains(x, z)) return 'outside the park';
  if (world.train.onTheLine(x, groundRadiusAt(x, z), z, room)) return 'on the railway';
  const probes = [{ x, z }];
  for (let k = 0; k < 8; k += 1) probes.push({ x: x + Math.sin((k * Math.PI) / 4) * room, z: z + Math.cos((k * Math.PI) / 4) * room });
  for (const probe of probes) {
    const drawn = drawnOn(probe.x, probe.z);
    if (WATER.test(drawn.what)) return `in water (${drawn.what})`;
    if (drawn.over > GROUND_TOLERANCE) return `under or on something drawn ${drawn.over.toFixed(2)} m up (${drawn.what})`;
    if (drawn.over > 0.02 && TRACK.test(drawn.what)) return `on a track (${drawn.what})`;
  }
  liftFromGround(x, z, 60, _from);
  let below = physics.groundBelow(_from.x, _from.y, _from.z, 80);
  // The balloon overhead is not what she came down on: it was not there then, or she is beside its deck.
  for (let k = 0; k < 3 && below && physics.moverOf(below.collider) !== undefined; k += 1) {
    const over: number = altitudeAt(below.x, below.y, below.z);
    liftFromGround(x, z, over - 0.01, _from);
    below = physics.groundBelow(_from.x, _from.y, _from.z, 80, { exclude: below.collider });
  }
  if (!below) return 'no ground under it at all';
  const info = physics.infoOf(below.collider);
  const over = altitudeAt(below.x, below.y, below.z);
  if (info?.what !== 'ground' || over > GROUND_TOLERANCE) return `on something solid: ${info?.owner ?? '?'}/${info?.what ?? '?'}, ${over.toFixed(2)} m up`;
  return null;
}

// What solid a body at `at` is inside, people, the ground, triggers, the balloon and the park edge's undrawn leash (she floats in over it) aside.
const R = physics.R;
const bodyBall = new R.Ball(0.3);
const IDENTITY = { x: 0, y: 0, z: 0, w: 1 };
function insideSolid(at: Vector3, lift: number): string | null {
  upAt(at.x, at.y, at.z, _up);
  const centre = { x: at.x + _up.x * lift, y: at.y + _up.y * lift, z: at.z + _up.z * lift };
  let found: string | null = null;
  const skip = (collider: Collider): boolean => {
    const info = physics.infoOf(collider);
    return info?.what !== 'ground' && !(info?.what ?? '').startsWith('balloon') && physics.moverOf(collider) === undefined && !collider.isSensor() && info?.what !== PARK_EDGE_SOLID;
  };
  physics.world.intersectionsWithShape(
    centre,
    IDENTITY,
    bodyBall,
    (collider: Collider) => {
      const info = physics.infoOf(collider);
      found = `${info?.owner ?? '?'}/${info?.what ?? '?'}`;
      return false;
    },
    undefined,
    ASK_PAST_PEOPLE,
    undefined,
    undefined,
    skip,
  );
  return found;
}

// ------------------------------------------------------------------ 1. controls: the measures can say no

const controls: string[] = [];
function control(label: string, x: number, z: number, room: number): void {
  const fault = landingFault(x, z, room);
  controls.push(`${label} (${x.toFixed(1)}, ${z.toFixed(1)}): ${fault ?? 'ACCEPTED'}`);
  if (fault === null) fail(`control: ${label} at (${x.toFixed(1)}, ${z.toFixed(1)}) was accepted as a landing spot — the measures below mean nothing`);
}
const fountain = world.fountain.centre;
control('the fountain', fountain.x + 0.6, fountain.z, PET_LANDING_ROOM);
// A roof, or the top of anything tall: chosen by the physics world (a solid
// more than 3 m up, straight down from the sky), judged by the drawn ray too.
// Wide enough that a jump let go over its middle, which comes down a few metres
// along, is still over it: the balloon's own envelope over its open deck is not.
/** How far round its middle the roof must reach, metres, every way. */
const ROOF_REACH = 4.5;
function overARoof(x: number, z: number): { owner: string; what: string } | null {
  liftFromGround(x, z, 60, _from);
  const below = physics.groundBelow(_from.x, _from.y, _from.z, 80);
  const info = below ? physics.infoOf(below.collider) : undefined;
  if (!below || !info || info.what === 'tree' || altitudeAt(below.x, below.y, below.z) <= 3) return null;
  return { owner: info.owner, what: info.what };
}
let roof: { x: number; z: number; what: string } | null = null;
for (let x = -120; x <= 120 && !roof; x += 6) {
  for (let z = -120; z <= 120 && !roof; z += 6) {
    if (!PARK_BOUNDARY.contains(x, z)) continue;
    const info = overARoof(x, z);
    if (!info) continue;
    let wide = true;
    for (let k = 0; k < 8 && wide; k += 1) {
      const turn = (k / 8) * Math.PI * 2;
      wide = overARoof(x + Math.sin(turn) * ROOF_REACH, z + Math.cos(turn) * ROOF_REACH) !== null;
    }
    if (wide) roof = { x, z, what: `${info.owner}/${info.what}` };
  }
}
if (!roof) fail('control: no roof anywhere in the park to test the measures against');
else control(`a roof (${roof.what})`, roof.x, roof.z, LANDING_ROOM);
const railway = world.train.route.pointAt(world.train.route.length * 0.37, new Vector3());
control('the railway', railway.x, railway.z, PET_LANDING_ROOM);
let furthestOut = { x: 0, z: 0, d: 0 };
for (const { x, z } of balloon.plannedRoute().waypoints) {
  const d = -PARK_BOUNDARY.distanceToEdge(x, z);
  if (d > furthestOut.d) furthestOut = { x, z, d };
}
control('outside the wall', furthestOut.x, furthestOut.z, LANDING_ROOM);
// And one it must accept, or "every spot is bad" would pass every control.
const lawn = (() => {
  for (let r = 0; r < 40; r += 1.5) {
    for (let k = 0; k < 12; k += 1) {
      const x = ENTRANCE_PLAYER_X + Math.sin(k) * r;
      const z = ENTRANCE_PLAYER_Z + Math.cos(k) * r;
      if (landingFault(x, z, LANDING_ROOM) === null) return { x, z };
    }
  }
  return null;
})();
controls.push(`open ground near the gate: ${lawn ? `(${lawn.x.toFixed(1)}, ${lawn.z.toFixed(1)}) accepted` : 'NONE FOUND'}`);
if (!lawn) fail('control: not one spot near the gate passes the measures — they refuse everything, so a refusal below means nothing');
for (const line of controls) say(`  control: ${line}`);

// ------------------------------------------------------------------ 1b. nowhere a train passes over is a landing spot
//
// The jumps below meet a car only if one is passing as they land, one run in
// many. So every place under the room a train takes is asked, wherever the
// trains are now: the car's own box, dropped to the ground along the park's up.
{
  const drawn = readDrawnPark(world).drawn;
  drawn.askSolids(physics);
  const ask = { physics, drawn };
  const GRID = 0.2;
  for (const ride of world.thrillRides) {
    const { halfWidth, ahead, above, below } = ride.envelope;
    const under = new Map<string, { x: number; z: number }>();
    for (const { position, turn } of ride.sweep(0.5)) {
      if (altitudeAt(position.x, position.y, position.z) > 5) continue;
      for (const up of [-below, above]) for (const along of [0, ahead]) for (const side of [-1, -0.5, 0, 0.5, 1]) {
        _from.set(side * halfWidth, up, along).applyQuaternion(turn).add(position);
        worldOf(parkPointOfWorld(_from.x, _from.y, _from.z), 0, _ground);
        // …and a pet's room out from it, less a hair: its body would be under the car's side.
        for (let k = 0; k < 8; k += 1) {
          const x = Math.round((_ground.x + Math.sin((k * Math.PI) / 4) * (PET_LANDING_ROOM - 0.05)) / GRID) * GRID;
          const z = Math.round((_ground.z + Math.cos((k * Math.PI) / 4) * (PET_LANDING_ROOM - 0.05)) / GRID) * GRID;
          if (Math.hypot(x - _ground.x, z - _ground.z) < PET_LANDING_ROOM) under.set(`${x},${z}`, { x, z });
        }
      }
    }
    const taken = [...under.values()].filter(({ x, z }) => landingRefusal(ask, x, z, PET_LANDING_ROOM) === null);
    if (under.size < 100) fail(`only ${under.size} places under the ${ride.name}'s low cars were found: this asked nothing`);
    say(`  ${under.size} places under or beside the ${ride.name}'s cars where they run low: ${taken.length} would be landed on`);
    if (taken.length > 0) fail(`a pet may come down under the ${ride.name}'s cars at ${taken.length} of ${under.size} places: ${taken.slice(0, 5).map(({ x, z }) => `(${x}, ${z})`).join(', ')}`);
  }
}

/** Her chute and her pack, as `BalloonRide` keeps them, for the jumps below made without a balloon. */
const herChute = new Chute(HER_CHUTE);
const herPack = new HerPack(player as never);

// ------------------------------------------------------------------ 2. a control jump: the rule switched off, over that roof

if (roof) {
  settle();
  player.teleport(roof.x, roof.z, 0);
  tick(0.1);
  const blind = new ParachuteJump(
    {
      physics: { groundClear: () => true } as never,
      drawn: { underRide: () => false, topUnder: () => -Infinity, topNear: () => -Infinity } as never,
    },
    player as never,
    herChute,
    herPack,
    null,
    { feet: liftFromGround(roof.x, roof.z, 25, new Vector3()), facing: 0, carried: { x: 0, z: 0 } },
  );
  scene.add(blind.group);
  player.beginRide(blind.holder);
  let spot: { x: number; z: number } | null = null;
  for (let t = 0; t < LONGEST_DESCENT && blind.active; t += 1 / 30) {
    elapsed += 1 / 30;
    blind.update({ dt: 1 / 30, elapsed, frame: 0, input, playerPosition: player.position, cameraForward: camera.forward } as never);
    spot = blind.landingSpot ? { ...blind.landingSpot } : spot;
  }
  blind.group.removeFromParent();
  for (const fallen of blind.fallen()) if (fallen.chute !== herChute) fallen.chute.dispose();
  const fault = spot ? landingFault(spot.x, spot.z, LANDING_ROOM) : 'never landed';
  say(`  control: a jump with the landing rule off, over ${roof.what}, came down at ${spot ? `(${spot.x.toFixed(1)}, ${spot.z.toFixed(1)})` : '?'}: ${fault ?? 'ACCEPTED'}`);
  if (fault === null) fail('control: a jump with the landing rule switched off, over a roof, was not caught — the jumps below mean nothing');
  settle();
}

// ------------------------------------------------------------------ 3. the jumps

interface Steer {
  readonly name: string;
  /** Held on the stick all the way down… */
  readonly move?: { x: number; y: number };
  /** …or tapped once on the park, as a phone would: where. */
  readonly tap?: () => { x: number; z: number };
}
const STEERS: readonly Steer[] = [
  { name: 'no steering' },
  { name: 'stick up the screen', move: { x: 0, y: 1 } },
  { name: 'stick right', move: { x: 1, y: 0 } },
  { name: 'stick down the screen', move: { x: 0, y: -1 } },
  { name: 'stick left', move: { x: -1, y: 0 } },
  { name: 'tapped on the fountain', tap: () => ({ x: fountain.x, z: fountain.z }) },
  ...(roof ? [{ name: `tapped on ${roof.what}`, tap: () => ({ x: roof!.x, z: roof!.z }) }] : []),
  { name: 'stick up-right', move: { x: 0.7, y: 0.7 } },
];
const PET_COUNTS = [0, 1, 3] as const;
/** When she jumps, as a share of the way round the flight after it is high enough: just high enough, at cruise, and round the loop (out past the wall too). */
const WHEN = [0, 0.06, 0.2, 0.35, 0.5, 0.65, 0.8] as const;

function followPets(count: number): void {
  PETS.forEach((uid, index) => gameStore.setFollowing(uid, index < count));
  tick(0.5);
}

interface Landing {
  readonly label: string;
  readonly ok: boolean;
}
const landings: Landing[] = [];
let jumps = 0;
let petLandings = 0;
let throughSolids = 0;

function jump(label: string, pets: number, steer: Steer, when: number | 'auto'): void {
  settle();
  followPets(pets);
  const boarded = when === 'auto' ? world.boardStallRide('hotAirBalloonJump') : world.boardStallRide('hotAirBalloon');
  if (!boarded) {
    fail(`${label}: the balloon would not board`);
    return;
  }
  const plan = { seconds: BalloonFlight.secondsFor(balloon!.plannedRoute()) };
  // Up until she may jump, then on to the moment asked for.
  let waited = 0;
  tick(plan.seconds, () => {
    waited += 1 / 30;
    return balloon!.canJumpOut;
  });
  const highEnoughAt = waited;
  if (when !== 'auto') {
    tick(when * (plan.seconds - highEnoughAt) * 0.95);
    if (!balloon!.canJumpOut) {
      fail(`${label}: she could not jump out ${waited.toFixed(1)} s into the ride`);
      return;
    }
    input.jump = true;
  }
  let jumpedAt: { x: number; z: number; height: number; outside: number } | null = null;
  let spot: { x: number; z: number } | null = null;
  let petsDown: { x: number; z: number }[] = [];
  let carried = 0;
  let seconds = 0;
  let solid: string | null = null;
  let tapped = false;
  tick(plan.seconds + 30, () => {
    const now = balloon!.parachute;
    if (now && !jumpedAt) {
      const at = player.position;
      jumpedAt = { x: at.x, z: at.z, height: altitudeAt(at.x, at.y, at.z), outside: -PARK_BOUNDARY.distanceToEdge(at.x, at.z) };
    }
    if (!now) return jumpedAt !== null;
    seconds += 1 / 30;
    if (steer.move) {
      input.moveX = steer.move.x;
      input.moveY = steer.move.y;
    }
    if (steer.tap && !tapped && seconds > 1) {
      const to = steer.tap();
      balloon!.steerParachuteTo(to.x, to.z);
      tapped = true;
    }
    if (now.landingSpot) {
      spot = { ...now.landingSpot };
      petsDown = now.petLandingSpots;
    }
    carried = Math.max(carried, now.petsCarried);
    if (!solid && now.heightNow > 0.4 && seconds > 1.2) {
      solid = insideSolid(player.position, 0.9);
      if (solid) solid = `her, ${now.heightNow.toFixed(1)} m up: ${solid}`;
      for (const pet of parade.group.children) {
        if (solid || !pet.visible) continue;
        const inside = insideSolid(pet.position, 0.3);
        if (inside) solid = `a pet: ${inside}`;
      }
    }
    return false;
  });
  input.moveX = 0;
  input.moveY = 0;
  jumps += 1;
  const from = jumpedAt as { x: number; z: number; height: number; outside: number } | null;
  if (!from) {
    fail(`${label}: she never jumped out`);
    return;
  }
  const landed = spot as { x: number; z: number } | null;
  const faults: string[] = [];
  if (player.riding) faults.push(`still riding ${seconds.toFixed(0)} s after jumping`);
  if (seconds > LONGEST_DESCENT) faults.push(`took ${seconds.toFixed(0)} s to come down`);
  if (!landed) faults.push('no landing spot');
  else {
    const fault = landingFault(landed.x, landed.z, LANDING_ROOM);
    if (fault) faults.push(`landed ${fault}`);
    const moved = Math.hypot(player.position.x - landed.x, player.position.z - landed.z);
    if (moved > PUT_DOWN_SLACK) faults.push(`the put-down rule moved her ${moved.toFixed(2)} m off her spot`);
  }
  if (solid) faults.push(`went through something solid on the way down (${solid})`);
  if (carried !== pets) faults.push(`${carried} of her ${pets} pet(s) came down with her`);
  // Her pets: down round her, each on a good spot, and at her heels after.
  const petSpots = [...parade.standing()].map((at) => ({ x: at.x, z: at.z }));
  if (petSpots.length !== pets) faults.push(`${petSpots.length} of ${pets} pet(s) out with her after landing`);
  if (petsDown.length !== pets) faults.push(`only ${petsDown.length} of ${pets} pet(s) had a spot to come down on`);
  // Judged where each came down: by now it is already walking to her.
  for (const pet of petsDown) {
    petLandings += 1;
    const fault = landingFault(pet.x, pet.z, PET_LANDING_ROOM);
    if (fault) faults.push(`a pet landed ${fault}`);
  }
  for (const pet of petSpots) {
    const apart = Math.hypot(pet.x - player.position.x, pet.z - player.position.z);
    if (apart > PET_NEAR) faults.push(`a pet landed ${apart.toFixed(1)} m from her`);
  }
  const stuck = walksAway();
  if (stuck) faults.push(stuck);
  tick(3);
  for (const at of parade.standing()) {
    const apart = Math.hypot(at.x - player.position.x, at.z - player.position.z);
    if (apart > PET_NEAR) faults.push(`a pet is ${apart.toFixed(1)} m from her three seconds after landing — not with her`);
  }
  // The balloon: on round empty, and back on its deck on its own.
  let parkedIn = 0;
  tick(plan.seconds + 40, () => {
    parkedIn += 1 / 30;
    return !balloon!.isRiding && balloon!.interactZones().some((zone) => zone.id === 'hotAirBalloon-basket');
  });
  if (!balloon!.interactZones().some((zone) => zone.id === 'hotAirBalloon-basket')) faults.push('the balloon never came back to its deck');
  if (!throughSolids && solid) throughSolids += 1;
  const line =
    `${label}: jumped ${from.height.toFixed(1)} m up, ${from.outside > 0 ? `${from.outside.toFixed(1)} m outside the wall` : `${(-from.outside).toFixed(1)} m inside it`}; ` +
    `${seconds.toFixed(1)} s down to ${landed ? `(${landed.x.toFixed(1)}, ${landed.z.toFixed(1)}), ${PARK_BOUNDARY.distanceToEdge(landed.x, landed.z).toFixed(1)} m inside the wall` : '?'}; ` +
    `${petSpots.length} pet(s) down round her; balloon parked ${parkedIn.toFixed(0)} s later` +
    (faults.length > 0 ? ` — ${faults.join('; ')}` : '');
  landings.push({ label: line, ok: faults.length === 0 });
  for (const fault of faults) fail(`${label}: ${fault}`);
}

/** How far she must get from her landing spot on her own feet, metres, for her to have control back. */
const WALKED_AWAY = 2.5;
/**
 * **She has control back**: the stick pushed for a second and a half, each way
 * in turn until one of them takes her {@link WALKED_AWAY} from where she landed
 * (a tree or a wall may stand in the others). Null when she walks; what is
 * wrong when she does not. She is stood back where she landed after: a push may
 * take her in at a door, and the park outside stands still while she is indoors.
 */
function walksAway(): string | null {
  if (player.riding) return 'she cannot walk away: she is still on the ride';
  let best = 0;
  const home = { x: player.position.x, z: player.position.z, facing: player.facing };
  try {
    for (const [x, y] of [[0, 1], [1, 0], [0, -1], [-1, 0]] as const) {
      const fromX = player.position.x;
      const fromZ = player.position.z;
      input.moveX = x;
      input.moveY = y;
      input.moveAmount = 1;
      input.manualMoveActive = true;
      tick(1.5);
      input.moveX = 0;
      input.moveY = 0;
      input.moveAmount = 0;
      input.manualMoveActive = false;
      best = Math.max(best, Math.hypot(player.position.x - fromX, player.position.z - fromZ));
      if (best >= WALKED_AWAY) return null;
    }
  } finally {
    player.teleport(home.x, home.z, home.facing);
    tick(0.1);
  }
  return `she cannot walk away: ${best.toFixed(2)} m is the furthest a push of the stick took her`;
}

// ------------------------------------------------------------------ 3a. let go over everything she might be over

/** What she might be over when she comes down, each found on this park by what is drawn there. */
const OVER: readonly { readonly what: string; readonly is: (x: number, z: number, drawn: { over: number; what: string }) => boolean }[] = [
  { what: 'grass', is: (x, z, d) => landingFault(x, z, LANDING_ROOM) === null && !/path|paving/i.test(d.what) },
  { what: 'a path', is: (x, z, d) => /path|paving/i.test(d.what) && landingFault(x, z, LANDING_ROOM) === null },
  { what: 'a roof', is: (_x, _z, d) => d.over > 5 && !/tree|leaf|canopy|foliage|wheel/i.test(d.what) && !TRACK.test(d.what) },
  { what: 'water', is: (_x, _z, d) => WATER.test(d.what) },
  { what: 'a tree', is: (_x, _z, d) => d.over > 1.5 && /tree|foliage/i.test(d.what) },
  { what: "a ride's track", is: (_x, _z, d) => d.over > 0.02 && /railRace|skyCruiser|coaster|skyride/i.test(d.what) },
  { what: 'the railway', is: (x, z) => world.train.onTheLine(x, groundRadiusAt(x, z), z, 0.3) },
  { what: "over the park's edge", is: (x, z) => PARK_BOUNDARY.distanceToEdge(x, z) < -5 && PARK_BOUNDARY.distanceToEdge(x, z) > -9 },
];
const overSpots = new Map<string, { x: number; z: number; drawn: string }>([
  ['water', { x: fountain.x + 1.5, z: fountain.z, drawn: 'the fountain' }],
]);
for (let x = -110; x <= 110 && overSpots.size < OVER.length; x += 5) {
  for (let z = -110; z <= 110 && overSpots.size < OVER.length; z += 5) {
    if (PARK_BOUNDARY.distanceToEdge(x, z) < -9) continue;
    const drawn = drawnOn(x, z);
    for (const kind of OVER) if (!overSpots.has(kind.what) && kind.is(x, z, drawn)) overSpots.set(kind.what, { x, z, drawn: drawn.what });
  }
}
const drops: Landing[] = [];
const obstacles = (balloon as unknown as { readonly obstacles: ObstacleTops }).obstacles;
/** A push of the stick held all the way down, so she arrives moving. */
const PUSHES = [[0, 0], [1, 0], [0, 1]] as const;
followPets(2);
for (const kind of OVER) {
  const spot = overSpots.get(kind.what);
  if (!spot) {
    process.stderr.write(`check:parachute — seed ${PARK_SEED}: nothing found that is "${kind.what}", so coming down over it is NOT checked here\n`);
    continue;
  }
  for (const [pushX, pushY] of PUSHES) {
    settle();
    const top = Math.max(0, drawnOn(spot.x, spot.z).over);
    const drop = new ParachuteJump({ physics, drawn: obstacles }, player as never, herChute, herPack, parade as never, {
      feet: liftFromGround(spot.x, spot.z, top + 8, new Vector3()),
      facing: 0.4,
      carried: { x: 0, z: 0 },
    });
    scene.add(drop.group);
    player.beginRide(drop.holder);
    let seconds = 0;
    let landed: { x: number; z: number } | null = null;
    input.moveX = pushX;
    input.moveY = pushY;
    tick(LONGEST_DESCENT, () => {
      seconds += 1 / 30;
      drop.update({ dt: 1 / 30, elapsed, frame: 0, input, playerPosition: player.position, cameraForward: camera.forward } as never);
      landed = drop.landingSpot ? { ...drop.landingSpot } : landed;
      return !drop.active;
    });
    input.moveX = 0;
    input.moveY = 0;
    const faults: string[] = [];
    if (drop.active) faults.push(`never landed: ${drop.heightNow.toFixed(2)} m over the ground ${seconds.toFixed(0)} s on`);
    drop.group.removeFromParent();
    for (const fallen of drop.fallen()) {
      if (fallen.chute !== herChute) fallen.chute.dispose();
      fallen.wearer.wearPack('off');
    }
    const at = landed as { x: number; z: number } | null;
    if (at && !player.riding) {
      const fault = landingFault(at.x, at.z, LANDING_ROOM);
      if (fault) faults.push(`landed ${fault}`);
    }
    const stuck = walksAway();
    if (stuck) faults.push(stuck);
    if (!player.riding && [...parade.standing()].length !== 2) faults.push(`${[...parade.standing()].length} of 2 pets out with her`);
    drops.push({
      label: `let go over ${kind.what} (${spot.x.toFixed(1)}, ${spot.z.toFixed(1)}; ${spot.drawn}), stick (${pushX}, ${pushY}): ${seconds.toFixed(1)} s down to ${at ? `(${at.x.toFixed(1)}, ${at.z.toFixed(1)})` : '?'}${faults.length ? ` — ${faults.join('; ')}` : ', and walked away'}`,
      ok: faults.length === 0,
    });
    for (const fault of faults) fail(`over ${kind.what}, stick (${pushX}, ${pushY}): ${fault}`);
  }
}
for (const drop of drops) say(`  ${drop.ok ? 'ok  ' : 'FAIL'} ${drop.label}`);

// ------------------------------------------------------------------ 3ad. her line beside the tallest thing in the park

/**
 * **Her pets float past a tower as she does: never into it, and never out of
 * the air.** Let go all round the tallest solid of the park and steered at it,
 * with three pets. Their own drift was not asked about walls: one went into the
 * tower's side and was on its roof the next frame, up to 20 m higher, and one
 * into its spire (CI, 29 Dec 2026: "went through something solid (a pet:
 * hotel/hotel tower)", one run in four). Every frame: none is inside a solid,
 * none rises by more than {@link RISES}, and none is higher than {@link SET_DOWN}
 * when she touches down.
 */
const RISES = 0.5;
const SET_DOWN = 1;
{
  let tallest = { x: 0, z: 0, over: 0, what: '' };
  for (let x = -100; x <= 100; x += 2) {
    for (let z = -100; z <= 100; z += 2) {
      if (!PARK_BOUNDARY.contains(x, z)) continue;
      liftFromGround(x, z, 80, _from);
      const hit = physics.groundBelow(_from.x, _from.y, _from.z, 79);
      const info = hit && physics.infoOf(hit.collider);
      if (!hit || physics.moverOf(hit.collider) !== undefined || info?.what === PARK_EDGE_SOLID || info?.what.startsWith('balloon')) continue;
      const over: number = altitudeAt(hit.x, hit.y, hit.z);
      if (over > tallest.over) tallest = { x, z, over, what: `${info?.owner}/${info?.what}` };
    }
  }
  followPets(3);
  const JUMPS = 60;
  const dt = 1 / 30;
  let jumped = 0;
  let inside = 0;
  let most = 0;
  let highest = 0;
  let example = '';
  for (let i = 0; i < JUMPS; i += 1) {
    const round = i * 2.39996;
    const away = 4 + 26 * Math.sqrt((i + 0.5) / JUMPS);
    const x = tallest.x + Math.sin(round) * away;
    const z = tallest.z + Math.cos(round) * away;
    if (!PARK_BOUNDARY.contains(x, z)) continue;
    settle();
    const top = Math.max(0, drawnOn(x, z).over);
    const drop = new ParachuteJump({ physics, drawn: obstacles }, player as never, herChute, herPack, parade as never, {
      feet: liftFromGround(x, z, top + 6 + (i % 5) * 4, new Vector3()),
      facing: round + Math.PI,
      carried: { x: 0, z: 0 },
    });
    scene.add(drop.group);
    player.beginRide(drop.holder);
    if (i % 3 > 0) drop.steerTo(tallest.x + (i % 7) - 3, tallest.z + (i % 5) - 2);
    jumped += 1;
    let before: number[] = [];
    for (let t = 0; t < LONGEST_DESCENT && drop.active; t += dt) {
      elapsed += dt;
      drop.update({ dt, elapsed, frame: 0, input, playerPosition: player.position, cameraForward: camera.forward } as never);
      if (!drop.active) break;
      parade.update({ dt, elapsed, frame: 0, input, playerPosition: player.position, cameraForward: camera.forward } as never);
      const pets = parade.group.children.filter((pet) => pet.visible);
      const heights = pets.map((pet) => altitudeAt(pet.position.x, pet.position.y, pet.position.z));
      if (t > 1.2 && before.length === heights.length) {
        if (drop.landingSpot && drop.heightNow === 0) highest = Math.max(highest, ...before);
        heights.forEach((height, k) => {
          most = Math.max(most, height - before[k]!);
          if (height - before[k]! > RISES) example ||= `jump ${i + 1}: ${before[k]!.toFixed(1)} m up, then ${height.toFixed(1)} m`;
        });
        if (drop.heightNow > 0.4) for (const pet of pets) if (insideSolid(pet.position, 0.3)) inside += 1;
      }
      before = heights;
    }
    drop.group.removeFromParent();
    for (const fallen of drop.fallen()) {
      if (fallen.chute !== herChute) fallen.chute.dispose();
      fallen.wearer.wearPack('off');
    }
  }
  settle();
  if (most === 0) fail(`beside ${tallest.what}: her pets never moved: this measured nothing`);
  const line = `${jumped} jumps round ${tallest.what}, ${tallest.over.toFixed(0)} m: her pets inside something on ${inside} frame(s), rose by ${most.toFixed(2)} m in one at the most, and the highest was ${highest.toFixed(1)} m up as she touched down`;
  const faults: string[] = [];
  if (tallest.over < 10) faults.push(`the tallest thing found is ${tallest.over.toFixed(1)} m: nothing to float into`);
  if (inside > 0) faults.push(`a pet was inside something solid on ${inside} frame(s)`);
  if (most > RISES) faults.push(`a pet went up ${most.toFixed(1)} m in one frame (${example})`);
  if (highest > SET_DOWN) faults.push(`a pet was ${highest.toFixed(1)} m up, and on the ground the frame she touched down`);
  say(`  ${faults.length ? 'FAIL' : 'ok  '} ${line}`);
  for (const fault of faults) fail(`beside ${tallest.what}: ${fault}`);
}

// ------------------------------------------------------------------ 3aa. the canopy: cloth that comes down over her, and goes

/** The cloth may dip this far into her between its grid points, metres: under a finger's width in the picture. */
const DIPS = 0.06;
/** It must all be gone this long after her feet touch, seconds. */
const GONE_BY = 4.5;
/** The strings are tied no higher than this over her feet, metres: the shoulders of the pack, never the top of her 2.12 m head. */
const TIED_UNDER = 1.75;

/** What she has on, drawn: every shown mesh of hers. */
function shownOnHer(): Set<string> {
  const shown = new Set<string>();
  player.group.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    for (let up: Object3D | null = node; up; up = up === player.group ? null : up.parent) if (!up.visible) return;
    shown.add(node.uuid);
  });
  return shown;
}

/**
 * Her chute let go over her as she stands on the lawn: how it did, and every
 * fault. `lain` false drops it as if nobody were under it — the control.
 */
function drape(fps: number, lain: boolean): { faults: string[]; report: string } {
  const faults: string[] = [];
  const spot = lawn!;
  settle();
  player.teleport(spot.x, spot.z, 0.7);
  tick(0.3);
  const dt = 1 / fps;
  const before = shownOnHer();
  herPack.wearPack('flying');
  player.group.updateMatrixWorld(true);
  const flying = shownOnHer();
  if (![...flying].some((id) => !before.has(id))) faults.push('no pack on her back while she flies');
  if (![...before].some((id) => !flying.has(id))) faults.push('her own bag is still showing under the parachute pack');
  const left = new Vector3();
  const right = new Vector3();
  herPack.straps(left, right);
  for (const tied of [left, right]) {
    const up = player.group.worldToLocal(tied.clone()).y; // flat-ok: up her own body
    if (up > TIED_UNDER) faults.push(`a string is tied ${up.toFixed(2)} m up her: over her shoulders`);
  }
  herChute.pack();
  scene.add(herChute.root);
  const at = left.clone().add(right).multiplyScalar(0.5);
  for (let t = 0; t < 2; t += dt) herChute.hang(dt, at, player.group.quaternion, 1, left, right);
  herChute.letGo();
  herPack.wearPack('landed');

  const balls: { at: Vector3; r: number }[] = [];
  herPack.lieOn({ ball: (x: number, y: number, z: number, r: number) => balls.push({ at: new Vector3(x, y, z), r }) } as never);
  const { cloth, root } = herChute;
  const p = new Vector3();
  const world3 = (k: number, into: Vector3): Vector3 => root.localToWorld(into.set(cloth.at[k * 3]!, cloth.at[k * 3 + 1]!, cloth.at[k * 3 + 2]!));
  let deepest = 0;
  let under = 0;
  let seconds = 0;
  let covered = 0;
  const corners = [new Vector3(), new Vector3(), new Vector3()] as const;
  for (; seconds < GONE_BY + 2; ) {
    seconds += dt;
    if (!herChute.fall(dt, lain ? herPack : null, physics)) break;
    for (let k = 0; k < cloth.count; k += 1) {
      world3(k, p);
      under = Math.max(under, -altitudeAt(p.x, p.y, p.z));
    }
    // The middle of every triangle, where the cloth between its points sags in.
    for (let k = 0; k < cloth.triangles.length; k += 3) {
      for (let c = 0; c < 3; c += 1) world3(cloth.triangles[k + c]!, corners[c]!);
      p.copy(corners[0]).add(corners[1]).add(corners[2]).divideScalar(3);
      for (const ball of balls) deepest = Math.max(deepest, ball.r - p.distanceTo(ball.at));
    }
    // Lying there, just before it starts to go: how much of the way round her it hangs.
    if (Math.abs(seconds - 2.5) <= dt / 2) {
      const sides = new Set<number>();
      for (let k = 0; k < cloth.count; k += 1) {
        const mine = player.group.worldToLocal(world3(k, p));
        if (Math.hypot(mine.x, mine.z) < 1.6 && mine.y > 0.2 && mine.y < 2) sides.add(Math.floor(((Math.atan2(mine.x, mine.z) + Math.PI) / (2 * Math.PI)) * 7.999)); // flat-ok: her own body's frame
      }
      covered = sides.size;
    }
  }
  herPack.wearPack('off');
  herChute.root.removeFromParent();
  const after = shownOnHer();
  if (after.size !== before.size || [...before].some((id) => !after.has(id))) faults.push('she is not wearing what she wore before the jump: her own bag did not come back');
  if (deepest > DIPS) faults.push(`the canopy went ${deepest.toFixed(2)} m into her`);
  if (under > 0.005) faults.push(`the canopy went ${under.toFixed(3)} m into the ground`);
  if (covered < 6) faults.push(`the canopy hangs round only ${covered} eighths of her`);
  if (seconds > GONE_BY) faults.push(`the canopy was still there ${seconds.toFixed(1)} s after she landed`);
  return { faults, report: `at ${fps} fps: ${(deepest * 1000).toFixed(0)} mm into her at worst, ${(under * 1000).toFixed(0)} mm into the ground, round ${covered} eighths of her, gone after ${seconds.toFixed(1)} s` };
}

if (lawn) {
  const through = drape(60, false);
  say(`  control: the canopy dropped as if nobody were under it: ${through.faults.join('; ') || 'ACCEPTED'}`);
  if (!through.faults.some((fault) => fault.includes('into her'))) fail('control: a canopy dropped straight through her was not caught — the drapes below mean nothing');
  for (const fps of [30, 60, 120]) {
    const { faults, report } = drape(fps, true);
    say(`  ${faults.length === 0 ? 'ok  ' : 'FAIL'} the canopy, ${report}${faults.length ? ` — ${faults.join('; ')}` : ''}`);
    for (const fault of faults) fail(`the canopy at ${fps} fps: ${fault}`);
  }
}
/**
 * A canopy let go with nobody under it, over a path: it must lie on what is
 * drawn there, not on the terrain under it — a path is laid a little over the
 * ground, and a canopy that lay on the ground showed only its rim.
 */
function liesOn(x: number, z: number): { sunk: number; points: number; onPath: number } {
  const at = liftFromGround(x, z, 1.6, new Vector3());
  const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), upAt(at.x, at.y, at.z, new Vector3())); // flat-ok: the canopy's own up, turned onto the planet's
  herChute.pack();
  scene.add(herChute.root);
  for (let t = 0; t < 2; t += 1 / 60) herChute.hang(1 / 60, at, turn, 1, at, at);
  herChute.letGo();
  for (let t = 0; t < 2.5; t += 1 / 60) herChute.fall(1 / 60, null, physics);
  const p = new Vector3();
  let sunk = 0;
  let points = 0;
  let onPath = 0;
  for (let k = 0; k < herChute.cloth.count; k += 1) {
    herChute.root.localToWorld(p.set(herChute.cloth.at[k * 3]!, herChute.cloth.at[k * 3 + 1]!, herChute.cloth.at[k * 3 + 2]!));
    const drawn = drawnOn(p.x, p.z);
    // Something standing over it (a lamp's arm, a garland) is not what it lies on.
    if (drawn.over > GROUND_TOLERANCE) continue;
    points += 1;
    if (/path/i.test(drawn.what)) onPath += 1;
    sunk = Math.max(sunk, drawn.over - altitudeAt(p.x, p.y, p.z));
  }
  herChute.root.removeFromParent();
  return { sunk, points, onPath };
}
{
  const path = overSpots.get('a path');
  if (!path) fail('no path to let a canopy fall on: whether it lies on one is not checked');
  else {
    const { sunk, points, onPath } = liesOn(path.x, path.z);
    const well = sunk <= 0 && onPath >= 30;
    say(`  ${well ? 'ok  ' : 'FAIL'} the canopy on a path (${path.x.toFixed(1)}, ${path.z.toFixed(1)}): ${onPath} of its ${points} points over the path, the deepest ${sunk > 0 ? `${(sunk * 1000).toFixed(0)} mm under what is drawn` : 'on top of it'}`);
    if (sunk > 0) fail(`the canopy on a path: ${(sunk * 1000).toFixed(0)} mm under what is drawn there`);
    if (onPath < 30) fail(`the canopy on a path: only ${onPath} of its points came down on the path, so this checks nothing`);
  }
}
{
  // The same fall at any frame rate: the cloth has one step of its own.
  const lie: ClothBall[] = [{ x: 0.2, y: -0.7, z: 0, r: 0.8 }];
  const ends = [30, 60, 120].map((fps) => {
    const cloth = new ChuteCloth({ radius: 1.75, lineLength: 2.3, segments: 24, rings: 8 }, [0]);
    cloth.ground.fill(-2);
    for (let i = 0; i < 2 * fps; i += 1) cloth.step(1 / fps, 1, []);
    for (let i = 0; i < 2 * fps; i += 1) cloth.step(1 / fps, null, lie);
    return cloth.at;
  });
  let apart = 0;
  for (const end of ends) for (let i = 0; i < end.length; i += 1) apart = Math.max(apart, Math.abs(end[i]! - ends[0]![i]!));
  say(`  ${apart < 1e-3 ? 'ok  ' : 'FAIL'} the canopy falls the same at 30, 60 and 120 fps: ${(apart * 1000).toFixed(3)} mm apart`);
  if (!(apart < 1e-3)) fail(`the canopy falls differently at different frame rates: ${apart.toFixed(3)} m apart`);
}

// ------------------------------------------------------------------ 3ab. the free fall, and clear of the balloon

/** From this high over whatever is under her she must be clear of the balloon by {@link CLEAR_OF_THE_BALLOON} when her chute opens, metres; from lower, a soft landing comes first. */
const ROOM_FOR_BOTH = 28;
/** Her feet may touch the ground no faster than this, metres a second: a hop off a kerb. */
const SOFT = 1.6;
/** Nothing of her, her canopy or a pet may come nearer the balloon than this, metres. */
const NEVER_NEARER = 0.25;
/** The middle of her head, metres over her feet, and how near that may come to the cloth or the burner: a little over half her head across. */
const HEAD = 1.35;
const HEAD_ROOM = 0.55;
/** …once she is this long out, seconds: she hops up through the basket and off its rim. */
const OUT_BY = 0.8;

/** Every corner of the balloon's drawn parts, in its own frame. */
const corners: Vector3[] = [];
const cells = new Set<string>();
{
  const { root } = (balloon as unknown as { readonly balloon: { readonly root: Object3D } }).balloon;
  root.updateMatrixWorld(true);
  const back = root.matrixWorld.clone().invert();
  root.traverse((node) => {
    if (!(node instanceof Mesh) || /flame/i.test(node.name)) return;
    const at = node.geometry.getAttribute('position');
    for (let i = 0; i < at.count; i += 1) {
      const p = new Vector3().fromBufferAttribute(at as never, i).applyMatrix4(node.matrixWorld).applyMatrix4(back);
      // One of any that lie within a hand of each other.
      const cell = `${Math.round(p.x * 8)},${Math.round(p.y * 8)},${Math.round(p.z * 8)}`; // flat-ok: the balloon's own frame
      if (!cells.has(cell)) corners.push(p);
      cells.add(cell);
    }
  });
}
const ENVELOPE_MIDDLE = (BALLOON_THROAT_Y + BALLOON_HEIGHT) / 2;
/** How far a world point is from the balloon hung at `at`, turned `turn`: nothing, inside the envelope or the basket. */
function fromTheBalloon(point: Vector3, at: Vector3, turn: Quaternion): number {
  const p = point.clone().sub(at).applyQuaternion(turn.clone().invert());
  // flat-ok: in the balloon's own frame
  if (Math.hypot(p.x, (p.y - ENVELOPE_MIDDLE) * 0.85, p.z) < BALLOON_ENVELOPE_RADIUS * 0.9) return 0;
  if (Math.abs(p.x) < BALLOON_BASKET_HALF_WIDTH && Math.abs(p.z) < BALLOON_BASKET_HALF_WIDTH && p.y > 0 && p.y < BALLOON_RIM_TOP) return 0;
  let nearest = Infinity;
  for (const corner of corners) nearest = Math.min(nearest, corner.distanceToSquared(p));
  return Math.sqrt(nearest);
}

interface Fall { readonly from: number; readonly room: number; readonly gap: number; readonly openedAt: number; readonly after: number; readonly fastest: number; readonly touch: number; readonly nearest: number; readonly overhead: number; readonly seconds: number; readonly faults: string[] }
/** Out of a balloon flown for this one jump: `share` of the way round, in the wind of `moment`, at `fps`. `gap` false opens the chute as if there were no balloon — the control. */
function freeFall(share: number, moment: number, fps: number, asked = true): Fall | null {
  settle();
  const { site } = balloon!;
  const route = balloon!.plannedRoute();
  const flight = new BalloonFlight(physics.R, { x: site.x, z: site.z, height: 0.4 }, site.facing, moment);
  const dt = 1 / fps;
  // Somebody is in: warmed until it will all but lift.
  flight.ready = true;
  for (let t = 0; t < 2; t += dt) flight.advance(dt);
  flight.castOff(route);
  const until = 6 + share * (BalloonFlight.secondsFor(route) - 20);
  let flown = 0;
  while (flown < until || flight.height < JUMP_FROM_HEIGHT) {
    flight.advance(dt);
    flown += dt;
    if (flown > until + 30) {
      flight.dispose();
      return null;
    }
  }
  const feet = new Vector3(BALLOON_HER_SPOT.x, BALLOON_FLOOR_TOP, BALLOON_HER_SPOT.z).applyQuaternion(flight.turn).add(flight.at); // flat-ok: the basket's own frame
  const front = new Vector3(0, 0, 1).applyQuaternion(flight.turn);
  const jump = new ParachuteJump({ physics, drawn: obstacles }, player as never, herChute, herPack, null, {
    feet,
    facing: Math.atan2(front.x, front.z),
    carried: flight.velocity,
    basket: { velocity: flight.velocity, toWorld: (point: Vector3) => point.applyQuaternion(flight.turn).add(flight.at) },
    ...(asked ? { gap: (at: Vector3) => fromTheBalloon(at, flight.at, flight.turn) } : {}),
  });
  scene.add(jump.group);
  player.beginRide(jump.holder);
  const from = jump.heightNow;
  let nearest = Infinity;
  let fastest = 0;
  let touch = 0;
  let seconds = 0;
  let was = from;
  let frame = 0;
  let overRim = Infinity;
  let crossed = false;
  let overhead = Infinity;
  let nearestWhen = '';
  const p = new Vector3();
  while (jump.active && seconds < LONGEST_DESCENT) {
    seconds += dt;
    elapsed += dt;
    flight.advance(dt);
    jump.update({ dt, elapsed, frame: 0, input, playerPosition: player.position, cameraForward: camera.forward } as never);
    const speed = (was - jump.heightNow) / dt;
    if (jump.heightNow > 0.02) touch = speed;
    was = jump.heightNow;
    fastest = Math.max(fastest, speed);
    if (seconds > 6) continue;
    player.group.updateMatrixWorld(true);
    // Over the rim, not through it: her feet, as she crosses it.
    const feetIn = player.group.localToWorld(p.set(0, 0, 0)).sub(flight.at).applyQuaternion(flight.turn.clone().invert());
    const crossing = feetIn.z > BALLOON_BASKET_HALF_WIDTH + 0.1;
    if (!crossed && Math.abs(feetIn.z - BALLOON_BASKET_HALF_WIDTH) < 0.12) overRim = Math.min(overRim, feetIn.y - BALLOON_RIM_TOP);
    crossed ||= crossing;
    // Her head, from her very first frame: under the cloth and past the burner's frame, not into them.
    player.group.localToWorld(p.set(0, HEAD, 0)).sub(flight.at).applyQuaternion(flight.turn.clone().invert());
    for (const corner of corners) if (corner.y > BALLOON_THROAT_Y - 0.3) overhead = Math.min(overhead, corner.distanceTo(p));
    if (seconds < OUT_BY) continue;
    const near = (gap: number, what: string): void => {
      if (gap >= nearest) return;
      nearest = gap;
      nearestWhen = `${what}, ${seconds.toFixed(2)} s out`;
    };
    for (const y of [0.1, 1, 2]) near(fromTheBalloon(player.group.localToWorld(p.set(0, y, 0)), flight.at, flight.turn), `she, ${y} m up her`); // flat-ok: up her own body
    frame += 1;
    if (jump.opened && frame % 3 === 0) {
      herChute.root.updateMatrixWorld(true);
      const { cloth } = herChute;
      for (let k = 0; k < cloth.count; k += 9) near(fromTheBalloon(herChute.root.localToWorld(p.set(cloth.at[k * 3]!, cloth.at[k * 3 + 1]!, cloth.at[k * 3 + 2]!)), flight.at, flight.turn), 'her canopy');
    }
  }
  const faults: string[] = [];
  if (jump.active) faults.push('never landed');
  jump.group.removeFromParent();
  herPack.wearPack('off');
  flight.dispose();
  const opened = jump.opened;
  if (!opened) faults.push('her chute never opened');
  const gap = opened?.gap === Infinity ? 0 : (opened?.gap ?? 0);
  const room = from - (opened?.over ?? 0);
  if (room >= ROOM_FOR_BOTH && gap < CLEAR_OF_THE_BALLOON) faults.push(`her chute opened ${gap.toFixed(1)} m from the balloon, with ${room.toFixed(0)} m under her as she leapt`);
  if (overRim < 0) faults.push(`went out through the rim, ${(-overRim).toFixed(2)} m under its top`);
  if (overhead < HEAD_ROOM) faults.push(`her head came within ${overhead.toFixed(2)} m of the balloon over her`);
  if (touch > SOFT) faults.push(`came down at ${touch.toFixed(1)} m/s`);
  if (nearest < NEVER_NEARER) faults.push(`came within ${nearest.toFixed(2)} m of the balloon (${nearestWhen})`);
  return { from, room, gap, openedAt: opened?.height ?? 0, after: opened?.after ?? 0, fastest, touch, nearest, overhead, seconds, faults };
}
{
  const control = freeFall(0.4, 50, 60, false);
  say(`  control: a chute that opens as if there were no balloon: ${control?.faults.join('; ') || 'ACCEPTED'}`);
  if (!control?.faults.some((fault) => fault.includes('from the balloon'))) fail('control: a chute opened beside the balloon was not caught — the falls below mean nothing');
  const falls: Fall[] = [];
  const rates = [120, 60, 30, 20] as const;
  for (let k = 0; k < 100; k += 1) {
    const fall = freeFall(((k * 37) % 100) / 100, k * 7.3, rates[k % rates.length]!);
    if (!fall) {
      fail(`fall ${k}: the balloon was never high enough to jump from`);
      continue;
    }
    falls.push(fall);
    for (const fault of fall.faults) fail(`fall ${k + 1} (${(((k * 37) % 100)).toFixed(0)}% round, moment ${(k * 7.3).toFixed(0)}, ${rates[k % rates.length]} fps): ${fault}`);
  }
  const range = (of: (fall: Fall) => number, among: readonly Fall[]): string => (among.length ? `${Math.min(...among.map(of)).toFixed(1)}–${Math.max(...among.map(of)).toFixed(1)}` : 'none');
  for (const [name, among] of [['room for both', falls.filter((f) => f.room >= ROOM_FOR_BOTH)], ['less room', falls.filter((f) => f.room < ROOM_FOR_BOTH)]] as const) {
    say(
      `  ${among.length} falls with ${name}, ${range((f) => f.from, among)} m up and ${range((f) => f.room, among)} m over what was under her: chute opened after ${range((f) => f.after, among)} s, ${range((f) => f.gap, among)} m from the balloon and ${range((f) => f.openedAt, among)} m up; ` +
        `fastest ${range((f) => f.fastest, among)} m/s; touched down at ${range((f) => f.touch, among)} m/s after ${range((f) => f.seconds, among)} s; never nearer the balloon than ${range((f) => f.nearest, among)} m, her head never nearer the cloth than ${range((f) => f.overhead, among)} m`,
    );
    if (among.length === 0) process.stderr.write(`check:parachute — seed ${PARK_SEED}: no fall with ${name}: that half is NOT checked\n`);
  }
}

// ------------------------------------------------------------------ 3b. out of the balloon

let n = 0;
for (const pets of PET_COUNTS) {
  for (let k = 0; k < 3; k += 1) {
    const steer = STEERS[n % STEERS.length]!;
    const when = WHEN[n % WHEN.length]!;
    jump(`jump ${n + 1} (${pets} pet${pets === 1 ? '' : 's'}, ${steer.name}, at ${(when * 100).toFixed(0)}% round)`, pets, steer, when);
    n += 1;
  }
}
jump('/parachute (3 pets, no steering, jumps on its own)', 3, STEERS[0]!, 'auto');

for (const landing of landings) say(`  ${landing.ok ? 'ok  ' : 'FAIL'} ${landing.label}`);
process.stderr.write(
  `check:parachute — seed ${PARK_SEED}: ${drops.length} drop(s) over ${overSpots.size} kinds of thing, ${jumps} jump(s), ${jumps} landing(s) of hers and ${petLandings} of her pets', judged by the drawn ray, the physics ground and the railway; controls ${controls.length + (roof ? 1 : 0)}\n`,
);
if (problems.length > 0) {
  say(`check:parachute — seed ${PARK_SEED}: ${problems.length} failure(s)`);
  for (const problem of problems) say(`  FAIL ${problem}`);
  process.exit(1);
}
say(`check:parachute — seed ${PARK_SEED}: ok`);
process.exit(0);
