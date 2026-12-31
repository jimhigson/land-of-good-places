/**
 * **How high she flies, and coming down from there.** Jim, 31 December 2026:
 * *"allow flying about 3x as high when using the jetpack"*, then *"double again"*, and *"make it always on so that it lets
 * down gently"*. It was 12 m.
 *
 * Her real body in the built park, whichever `LGP_SEED` picks:
 *
 * 1. **Up**: held from the grass she comes to about {@link PARK_FLY_CEILING},
 *    and no higher, in a few seconds.
 * 2. **Down, from the top, everywhere**: let go over every few metres of the
 *    park. She lands softly, soon enough, clear of everything, and can take off
 *    again from wherever that is.
 * 3. **The edge**: as high as she can get beside anything, pushed outwards all
 *    the way round, she never leaves the park; and the edge stands over the
 *    highest she could get over the tallest thing there is.
 * 4. **The Skyride's track and the Rail Race's hold her** (*"can fly through the
 *    skyride track - should be able to land on it"*): let go over them, on a
 *    sleeper and between two, she stands on the track; from below she never comes
 *    through it; walked off to either side she is let down gently.
 * 5. **Walked off anything** (*"don't fall like a free-fall off the track if
 *    walking off it"*): off whatever stands in the park, every way, no button
 *    pressed, she never falls faster than the pack lets her; and the pack never
 *    lights for a kerb or a stair.
 *
 * Proved red with `--mutate=…`: `low` (the old height), `plummet` (nothing holds
 * her back on the way down), `ghost` (the tracks as they were, nothing solid), `late` (the pack
 * lights half a second after she has left the edge), `kerb` (it lights at any step), `lowedge` (the park's edge as it was, 24 m).
 */
import './headless-canvas.mjs';
import { InstancedMesh, Matrix4, Vector3, type Object3D } from 'three';
import { BUILDING_STEP_UP, PARK_FLY_CEILING } from '../src/core/constants.ts';
import { FLY_DESCENT, FLY_DESCENT_PER_METRE, FLY_SOFTENS_AT } from '../src/entities/Player.ts';
import { SKYRIDE_TRACK_SOLID } from '../src/world/coaster/Coaster.ts';
import { RAIL_RACE_TRACK_SOLID } from '../src/world/railRace/track.ts';
import { PARK_BOUNDARY } from '../src/world/boundary.ts';
import { parkPointOfWorld, worldOf } from '../src/world/geo/parkPoint.ts';
import { LEASH_HEIGHT, PARK_EDGE_SOLID } from '../src/world/parkEdgeLeash.ts';
import { groundRadiusAt, liftFromGround, planetRadiusAt, terrainHeight } from '../src/world/terrain.ts';
import { upFor } from '../src/world/up.ts';
import { RealPlayer } from './realPlayer.mts';
import { buildHeadlessPark } from './park-harness.mts';

const DT = 1 / 60;
/** Metres between the places she is let go over. */
const EVERY = Number(process.env.EVERY ?? 7);
/** Which clauses, by number: all, unless you are working on one. */
const ONLY = process.env.ONLY ?? '123456';
/** Seconds up, and down, that are still no bore. */
const UP_WITHIN = 9;
const DOWN_WITHIN = 16;
/** What she lands at, metres/second: a hop comes down at 6.6. */
const SOFT = 3.2;
/** The deepest step down that is only walking, metres (`BUILDING_STEP_UP`). */
const KERB = BUILDING_STEP_UP;

const mutate = process.argv.find((arg) => arg.startsWith('--mutate='))?.slice('--mutate='.length) ?? '';
const failures: string[] = [];

const { world, scene } = buildHeadlessPark();
const { physics } = world;
const { R } = physics;
// Everybody else out of the way: this is about her and what is built.
physics.world.forEachCollider((c) => {
  const what = physics.infoOf(c)?.what ?? '';
  if (what.startsWith('child: ') || what.startsWith('companion: ')) c.setEnabled(false);
  if (mutate === 'lowedge' && what === PARK_EDGE_SOLID) {
    const half = c.halfExtents()!;
    const at = c.translation();
    const up = upFor(at.x, at.y, at.z, new Vector3());
    const cut = half.y - 13.5;
    if (cut > 0) {
      c.setHalfExtents({ x: half.x, y: 13.5, z: half.z });
      c.setTranslation({ x: at.x - up.x * cut, y: at.y - up.y * cut, z: at.z - up.z * cut });
    }
  }
});
physics.step(DT);

const her = new RealPlayer(physics, 0, 30);
const { player } = her;
let thrust = 0;
player.wornJetpack = { isWorn: true, setThrust: (much: number) => void (thrust = much) } as never;
if (mutate === 'low') player.flyCeiling = 12;

const _from = new Vector3();
const _up = new Vector3();
/** The top of what is solid at (x, z), metres over the ground, and its name. */
const topAt = (x: number, z: number): { top: number; what: string } => {
  liftFromGround(x, z, 150, _from);
  upFor(_from.x, _from.y, _from.z, _up);
  const hit = physics.world.castRay(new R.Ray(_from, { x: -_up.x, y: -_up.y, z: -_up.z }), 150, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, undefined, (c) => physics.infoOf(c)?.what !== PARK_EDGE_SOLID);
  return hit ? { top: Math.max(0, 150 - hit.timeOfImpact), what: physics.infoOf(hit.collider)?.what ?? 'something' } : { top: 0, what: 'nothing' };
};
/** Her, flying, `height` over the ground at (x, z). */
const putUp = (x: number, z: number, height: number): void => {
  Object.assign(player, { flying: true, aloft: true, airborne: true, jumpHeldFor: 1 });
  her.insides.velocity.set(0, 0, 0);
  her.insides.verticalVelocity = 0;
  liftFromGround(x, z, height, _from);
  player.carryTo(_from.x, _from.y, _from.z, terrainHeight(x, z));
};
const downFrom = (at: Vector3): { x: number; y: number; z: number } => {
  upFor(at.x, at.y, at.z, _up);
  return { x: -_up.x, y: -_up.y, z: -_up.z };
};
const overGround = (): number => planetRadiusAt(player.position.x, player.position.y, player.position.z) - groundRadiusAt(player.position.x, player.position.z);
const among = (): string => {
  const names = new Set<string>();
  physics.world.intersectionsWithShape(player.position, { x: 0, y: 0, z: 0, w: 1 }, new R.Ball(1.2), (c) => {
    names.add(physics.infoOf(c)?.what ?? 'something');
    return true;
  });
  return [...names].join(', ');
};
const standsOn = (): string => (her.insides.body.ground ? physics.infoOf(her.insides.body.ground)?.what : null) ?? 'nothing';
const where = (): string => `(${player.position.x.toFixed(1)}, ${player.position.z.toFixed(1)})`;

// -------------------------------------------------------------- 1. up

if (ONLY.includes('1')) {
  // The most open spot there is: nothing solid for a few metres round.
  let best: { x: number; z: number; room: number } = { x: 0, z: 30, room: 0 };
  const { minX, maxX, minZ, maxZ } = PARK_BOUNDARY.extent;
  for (let x = minX; x < maxX; x += 6) {
    for (let z = minZ; z < maxZ; z += 6) {
      if (PARK_BOUNDARY.distanceToEdge(x, z) < 12) continue;
      let room = 0;
      while (room < 10 && [0, 1, 2, 3, 4, 5, 6, 7].every((k) => topAt(x + Math.cos(k * 0.785) * room, z + Math.sin(k * 0.785) * room).top < 0.4)) room += 1;
      if (room > best.room) best = { x, z, room };
    }
  }
  player.teleport(best.x, best.z);
  let took = Infinity;
  let highest = 0;
  for (let t = 0; t < 14; t += DT) {
    her.step(DT, 0, 0, false, true);
    highest = Math.max(highest, player.heightAboveGround);
    if (took === Infinity && player.heightAboveGround > PARK_FLY_CEILING * 0.9) took = t;
  }
  process.stderr.write(`check:fly-high — from (${best.x.toFixed(0)}, ${best.z.toFixed(0)}): up to ${highest.toFixed(1)} m, at nine tenths of ${PARK_FLY_CEILING} m after ${took.toFixed(1)} s\n`);
  if (highest < 70) failures.push(`held for 14 s she came to ${highest.toFixed(1)} m: about six times the old 12 m was asked for`);
  if (highest > PARK_FLY_CEILING + 0.05) failures.push(`she came to ${highest.toFixed(1)} m, over the ${PARK_FLY_CEILING} m there is`);
  if (!(took <= UP_WITHIN)) failures.push(`it took her ${took.toFixed(1)} s to come near the top: more than ${UP_WITHIN} s is a bore`);
}

// ------------------------------------------------ 2. down, from everywhere

if (ONLY.includes('2')) {
  const { minX, maxX, minZ, maxZ } = PARK_BOUNDARY.extent;
  let letGo = 0;
  let longest = 0;
  let hardest = 0;
  const began = performance.now();
  const onto = new Map<string, number>();
  const held: string[] = [];
  const bad = new Map<string, string[]>();
  const say = (kind: string, what: string): void => {
    const list = bad.get(kind) ?? [];
    list.push(what);
    bad.set(kind, list);
  };
  for (let x = minX; x <= maxX; x += EVERY) {
    for (let z = minZ; z <= maxZ; z += EVERY) {
      if (PARK_BOUNDARY.distanceToEdge(x, z) < 1) continue;
      const under = topAt(x, z);
      putUp(x, z, under.top + PARK_FLY_CEILING);
      if (!player.isFlying) {
        say('not up', `(${x.toFixed(0)}, ${z.toFixed(0)})`);
        continue;
      }
      letGo += 1;
      let speed = 0;
      let t = 0;
      // Down on something, then off its slope if it has one: on her feet, or at rest where she can fly off from.
      let down = Infinity;
      let still = 0;
      for (; t < 30 && player.isAirborne && still < 1; t += DT) {
        if (down === Infinity && player.heightAboveGround < 0.1) down = t;
        still = down < t && Math.abs(player.verticalSpeed) < 0.05 && player.position.distanceTo(player.previousPosition) < 1e-3 ? still + DT : 0;
        speed = -player.verticalSpeed;
        if (mutate === 'plummet') Object.assign(player, { flying: false, aloft: false });
        her.push(DT, 0, 0, false, false);
      }
      down = Math.min(down, t);
      longest = Math.max(longest, down);
      if (still >= 1) held.push(`${where()} on ${under.what}`);
      hardest = Math.max(hardest, speed);
      onto.set(under.what, (onto.get(under.what) ?? 0) + 1);
      if (t >= 30 || down > DOWN_WITHIN) say('slow', `${where()} over ${under.what}: ${t >= 30 ? 'never at rest' : `${down.toFixed(1)} s`}`);
      if (speed > SOFT) say('hard', `${where()} on ${under.what}: ${speed.toFixed(1)} m/s`);
      // Half a second to settle, then off again.
      for (let s = 0; s < 0.5; s += DT) her.push(DT, 0, 0, false, false);
      if ((her.insides.body as unknown as { overlapDepth(): number }).overlapDepth() > 0.03) {
        say('inside something', `${where()}, let go over ${under.what}`);
      }
      const from = overGround();
      for (let s = 0; s < 1.4; s += DT) her.push(DT, 0, 0, false, true);
      if (overGround() < from + 2) say('stuck', `${where()} on ${under.what}: held for 1.4 s she rose ${(overGround() - from).toFixed(2)} m, among ${among()}`);
    }
  }
  process.stderr.write(
    `check:fly-high — let go from the top over ${letGo} places, ${EVERY} m apart, on ${onto.size} kinds of thing: ` +
      `down in ${longest.toFixed(1)} s at the most, landing at ${hardest.toFixed(1)} m/s at the most (${((performance.now() - began) / 1000).toFixed(0)} s)\n`,
  );
  if (held.length > 0) process.stderr.write(`check:fly-high — ${held.length} of them ended held between things, off her feet, and flew off again: ${held.join('; ')}\n`);
  for (const [kind, list] of bad) failures.push(`${list.length} of ${letGo} landings from the top — ${kind}: ${list.slice(0, 12).join('; ')}`);
}

// ------------------------------------------------------------ 3. the edge

if (ONLY.includes('3')) {
  let tallest = { top: 0, what: '' };
  const { minX, maxX, minZ, maxZ } = PARK_BOUNDARY.extent;
  for (let x = minX; x <= maxX; x += 1) {
    for (let z = minZ; z <= maxZ; z += 1) {
      if (PARK_BOUNDARY.distanceToEdge(x, z) < 0) continue;
      const here = topAt(x, z);
      if (here.top > tallest.top) tallest = here;
    }
  }
  const most = tallest.top + PARK_FLY_CEILING;
  let out = 0;
  let furthest = 0;
  const outline = PARK_BOUNDARY.outline();
  const tries = 120;
  for (let k = 0; k < tries; k += 1) {
    const [ex, ez] = outline[Math.floor((k / tries) * outline.length)]!;
    const across = Math.hypot(ex, ez);
    const x = ex * (1 - 3 / across);
    const z = ez * (1 - 3 / across);
    if (PARK_BOUNDARY.distanceToEdge(x, z) < 1) continue;
    putUp(x, z, most);
    for (let t = 0; t < 1.5; t += DT) her.step(DT, ex / across, ez / across, true, true);
    // Over which ground she is: high up near the edge, straight up leans well out of the plan.
    const under = worldOf(parkPointOfWorld(player.position.x, player.position.y, player.position.z), 0, _from);
    const past = -PARK_BOUNDARY.distanceToEdge(under.x, under.z);
    furthest = Math.max(furthest, past);
    // Out over the Rail Race's platform is the one place past the edge she may be: a floor of the park's (`openParkEdge`).
    const on = physics.world.castRay(new R.Ray(player.position, downFrom(player.position)), 200, true, undefined, undefined, her.insides.body.collider);
    if (past > 0.05 && !(on && physics.infoOf(on.collider)?.what.startsWith('rail race'))) out += 1;
  }
  process.stderr.write(`check:fly-high — the tallest thing is ${tallest.what}, ${tallest.top.toFixed(1)} m: ${most.toFixed(1)} m is the highest she gets, the edge holds to ${LEASH_HEIGHT} m\n`);
  if (most > LEASH_HEIGHT) failures.push(`over ${tallest.what} (${tallest.top.toFixed(1)} m) she gets to ${most.toFixed(1)} m, over the park's edge at ${LEASH_HEIGHT} m`);
  if (out > 0) failures.push(`${out} of ${tries} flights straight at the edge from ${most.toFixed(1)} m up went out of the park, ${furthest.toFixed(1)} m past it at the furthest`);
}

// ------------------------------------------- 4. the tracks, 5. walked off

/** The fastest the pack lets her down from `height`, and a frame's worth over. */
const gently = (height: number): number => FLY_DESCENT + FLY_DESCENT_PER_METRE * Math.max(0, height - FLY_SOFTENS_AT) + 0.4;
const walks = { from: 0, off: 0, fastest: 0, lit: 0 };
const fell: string[] = [];
const puffs: string[] = [];
/** Walks her from where she stands along `(dx, dz)` with nothing else pressed. */
const walkOff = (dx: number, dz: number, seconds: number, sprint: boolean): void => {
  const at = where();
  walks.from += 1;
  let burning = thrust > 0;
  let off = false;
  let late = 0;
  let highest = player.heightAboveGround;
  for (let t = 0; t < seconds; t += DT) {
    if (mutate === 'late' && player.isAirborne && (late += DT) < 0.5) player.wornJetpack = { isWorn: false, setThrust() {} } as never;
    else player.wornJetpack = { isWorn: true, setThrust: (much: number) => void (thrust = much) } as never;
    her.push(DT, dx, dz, sprint, false);
    if (mutate === 'kerb' && !burning && player.position.y < player.previousPosition.y - 0.05) thrust = 1;
    const down = -player.verticalSpeed;
    walks.fastest = Math.max(walks.fastest, down);
    // From the highest she was over anything on this way down: what she passes over may be nearer than what she left.
    const before = highest;
    highest = player.isAirborne ? Math.max(highest, player.heightAboveGround) : 0;
    if (player.isAirborne && down > gently(highest)) {
      fell.push(`${at}, ${player.heightAboveGround.toFixed(1)} m up at ${down.toFixed(1)} m/s`);
      break;
    }
    if (thrust > 0 && !burning) {
      walks.lit += 1;
      off = true;
      if (Math.max(before, player.heightAboveGround) < KERB) puffs.push(`${where()}, ${player.heightAboveGround.toFixed(2)} m over the ground`);
    }
    burning = thrust > 0;
  }
  if (off) walks.off += 1;
};
const stand = (seconds: number): void => {
  for (let t = 0; t < seconds && (player.isAirborne || t < 0.2); t += DT) her.push(DT, 0, 0, false, false);
};
/** Her, flying, with her feet at `at`. */
const putAt = (at: Vector3): void => {
  Object.assign(player, { flying: true, aloft: true, airborne: true, jumpHeldFor: 1 });
  her.insides.velocity.set(0, 0, 0);
  her.insides.verticalVelocity = 0;
  player.carryTo(at.x, at.y, at.z, terrainHeight(at.x, at.z));
};
/** How far along up from `at` anything solid is, as far as `reach`. */
const clearUp = (at: Vector3, way: Vector3, sign: number, reach: number): boolean =>
  physics.world.castRay(new R.Ray(at, { x: way.x * sign, y: way.y * sign, z: way.z * sign }), reach, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, her.insides.body.collider) === null;

if (ONLY.includes('4')) {
  const sleepers = new Map<string, Matrix4[]>([
    [SKYRIDE_TRACK_SOLID, []],
    [RAIL_RACE_TRACK_SOLID, []],
  ]);
  const under = (root: Object3D): boolean => root.visible && (root.parent === null || under(root.parent));
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (!(o instanceof InstancedMesh)) return;
    const of = o.name === 'ties' ? SKYRIDE_TRACK_SOLID : o.name.startsWith('railRace:sleepers') && under(o) ? RAIL_RACE_TRACK_SOLID : null;
    if (of) for (let i = 0; i < o.count; i += 1) sleepers.get(of)!.push(new Matrix4().fromArray(o.instanceMatrix.array, i * 16).premultiply(o.matrixWorld));
  });
  if (mutate === 'ghost') physics.world.forEachCollider((c) => sleepers.has(physics.infoOf(c)?.what ?? '') && c.setEnabled(false));
  physics.step(DT);
  const side = new Vector3();
  const up = new Vector3();
  const along = new Vector3();
  const middle = new Vector3();
  for (const [what, all] of sleepers) {
    if (all.length === 0) failures.push(`no sleepers of the ${what} found: this proves nothing of it`);
    const tries = { over: 0, stood: 0, below: 0 };
    const missed: string[] = [];
    const through: string[] = [];
    const every = Math.max(1, Math.floor(all.length / 90));
    for (let i = 0; i < all.length; i += every) {
      all[i]!.extractBasis(side, up, along);
      side.normalize();
      up.normalize();
      along.normalize();
      middle.setFromMatrixPosition(all[i]!);
      // Every other one half way to the next sleeper.
      if ((i / every) % 2 === 1) middle.addScaledVector(along, 0.5);
      const spot = `(${middle.x.toFixed(1)}, ${middle.y.toFixed(1)}, ${middle.z.toFixed(1)})`;
      const level = up.dot(upFor(middle.x, middle.y, middle.z, _up)) > 0.8;
      if (level && clearUp(_from.copy(middle).addScaledVector(up, 0.4), _up, 1, 6)) {
        tries.over += 1;
        for (const way of [1, -1]) {
          putAt(_from.copy(middle).addScaledVector(_up, 3));
          stand(4);
          const over = player.position.clone().sub(middle).dot(up);
          if (!player.isAirborne && Math.abs(over) < 0.5) tries.stood += 0.5;
          else missed.push(`${spot}: her feet ${over.toFixed(1)} m over it, on ${standsOn()}`);
          walkOff(side.x * way, side.z * way, 2.5, false);
        }
        // And along it, up hill or down.
        putAt(_from.copy(middle).addScaledVector(_up, 1));
        stand(3);
        walkOff(along.x, along.z, 1.5, true);
      }
      upFor(middle.x, middle.y, middle.z, _up);
      if (clearUp(_from.copy(middle).addScaledVector(up, -0.4), _up, -1, 4.5)) {
        tries.below += 1;
        putAt(_from.copy(middle).addScaledVector(_up, -3.8));
        for (let t = 0; t < 1.2; t += DT) {
          her.push(DT, 0, 0, false, true);
          // Come out over the top of this very sleeper: through it. (Slid out from under its side and up is flying round it.)
          _from.copy(player.position).sub(middle);
          if (_from.dot(up) > 0 && Math.abs(_from.dot(side)) < 0.6 && Math.abs(_from.dot(along)) < 0.6) {
            through.push(spot);
            break;
          }
        }
      }
    }
    process.stderr.write(`check:fly-high — ${what}: ${all.length} sleepers; let go over ${tries.over} of them she stood on ${tries.stood}; flown up at from below under ${tries.below}, through ${through.length}\n`);
    if (tries.over < 10) failures.push(`${what}: only ${tries.over} places tried from above`);
    if (missed.length > 0) failures.push(`${what}: ${missed.length} times she did not come to stand on it: ${missed.slice(0, 8).join('; ')}`);
    if (through.length > 0) failures.push(`${what}: ${through.length} times she came up through it: ${through.slice(0, 8).join('; ')}`);
  }

  const { minX, maxX, minZ, maxZ } = PARK_BOUNDARY.extent;
  for (let x = minX; x <= maxX; x += EVERY) {
    for (let z = minZ; z <= maxZ; z += EVERY) {
      if (PARK_BOUNDARY.distanceToEdge(x, z) < 2) continue;
      const { top } = topAt(x, z);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        putUp(x, z, top + 0.4);
        stand(2);
        if (!player.isAirborne) walkOff(dx, dz, top > 1 ? 2.5 : 1.2, true);
      }
    }
  }
  process.stderr.write(`check:fly-high — walked ${walks.from} times, off something ${walks.off} times: ${walks.fastest.toFixed(1)} m/s down at the most; the pack lit ${walks.lit} times\n`);
  if (walks.off < 50) failures.push(`she walked off something only ${walks.off} times: too few to say anything`);
  if (fell.length > 0) failures.push(`${fell.length} of ${walks.from} walks — fell: ${fell.slice(0, 8).join('; ')}`);
  if (puffs.length > 0) failures.push(`${puffs.length} of ${walks.lit} times the pack lit for a kerb or a stair: ${puffs.slice(0, 8).join('; ')}`);
}

// ------------------------------------------- 6. a train comes along

if (ONLY.includes('6')) {
  world.attachPlayer(player);
  player.wornJetpack = { isWorn: true, setThrust() {} } as never;
  let elapsed = 0;
  const still = { moveX: 0, moveY: 0, moveAmount: 0, manualMoveActive: false, isDown: () => false, justPressed: () => false, keyJustPressed: () => false, setMouseCaptureActive() {}, setNavigationMove() {}, setNavigationSprint() {} };
  /** One frame of the park round her, as `Game.tick` has it. */
  const tick = (): void => {
    elapsed += DT;
    const context = { dt: DT, elapsed, frame: Math.round(elapsed * 60), input: still, playerPosition: player.position, cameraForward: new Vector3(0, 0, 1) };
    player.update(context as never);
    world.update(context as never);
    physics.step(DT);
  };
  const fast = world.thrillRides.find((ride) => ride.name === 'fastCoaster')!;
  for (const [name, cars] of [['Skyride', () => world.coaster.trainCars()], ['Rollercoaster', () => [...fast.frontCars]]] as const) {
    let met = 0;
    let moved = 0;
    let deepest = 0;
    let fastest = 0;
    const bad: string[] = [];
    for (let go = 0; go < 14; go += 1) {
      // Wherever the car has got to by now: she is put down a little way ahead of it.
      const car = cars()[go % cars().length]!;
      for (let t = 0; t < 2.3; t += DT) tick();
      const at = new Vector3();
      const was = new Vector3();
      car.getWorldPosition(was);
      tick();
      car.getWorldPosition(at);
      const speed = at.distanceTo(was) / DT;
      if (speed < 2 || planetRadiusAt(at.x, at.y, at.z) - groundRadiusAt(at.x, at.z) < 3) continue;
      const ahead = at.clone().addScaledVector(at.clone().sub(was).normalize(), Math.max(3.5, speed * 0.5));
      upFor(ahead.x, ahead.y, ahead.z, _up);
      if (!clearUp(ahead.clone().addScaledVector(_up, 0.4), _up, 1, 3)) continue;
      putAt(ahead.addScaledVector(_up, 0.4));
      met += 1;
      const from = player.position.clone();
      let touched = false;
      for (let t = 0; t < 4; t += DT) {
        tick();
        if (mutate === 'ghost') physics.world.forEachCollider((c) => (physics.infoOf(c)?.what ?? '').endsWith('car') && c.setEnabled(false));
        car.updateWorldMatrix(true, false);
        const inCar = car.worldToLocal(player.position.clone());
        if (Math.abs(inCar.x) < 0.5 && Math.abs(inCar.z) < 0.7 && inCar.y > -0.3 && inCar.y < 1) touched = true;
        deepest = Math.max(deepest, (her.insides.body as unknown as { overlapDepth(): number }).overlapDepth());
        if (player.isAirborne) fastest = Math.max(fastest, -player.verticalSpeed);
      }
      if (player.position.distanceTo(from) > 0.6) moved += 1;
      if (touched) bad.push(where());
    }
    process.stderr.write(`check:fly-high — ${name}: put on the track before ${met} trains; moved aside by ${moved}; ${deepest.toFixed(2)} m into anything at the most, let down at ${fastest.toFixed(1)} m/s at the most\n`);
    if (met < 4) failures.push(`${name}: only ${met} trains met`);
    if (bad.length > 0) failures.push(`${name}: ${bad.length} of ${met} trains ran through her: ${bad.join('; ')}`);
  }
}

if (failures.length > 0) {
  console.error(`\ncheck:fly-high — ${failures.length} failure(s):`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log('check:fly-high OK');
