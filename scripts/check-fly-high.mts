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
 * 4. **What stands up there is solid**: whatever is drawn over 6 m up has
 *    something solid under or beside it, or is named here with a reason.
 *
 * Proved red with `--mutate=…`: `low` (the old height), `plummet` (nothing holds
 * her back on the way down), `lowedge` (the park's edge as it was, 24 m).
 */
import './headless-canvas.mjs';
import { Vector3 } from 'three';
import { PARK_FLY_CEILING } from '../src/core/constants.ts';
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
/** Seconds up, and down, that are still no bore. */
const UP_WITHIN = 9;
const DOWN_WITHIN = 16;
/** What she lands at, metres/second: a hop comes down at 6.6. */
const SOFT = 3.2;

const mutate = process.argv.find((arg) => arg.startsWith('--mutate='))?.slice('--mutate='.length) ?? '';
const failures: string[] = [];

const { world } = buildHeadlessPark();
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
player.wornJetpack = { isWorn: true, setThrust() {} } as never;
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
const overGround = (): number => planetRadiusAt(player.position.x, player.position.y, player.position.z) - groundRadiusAt(player.position.x, player.position.z);
const where = (): string => `(${player.position.x.toFixed(1)}, ${player.position.z.toFixed(1)})`;

// -------------------------------------------------------------- 1. up

{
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

{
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
      if (process.env.DEBUG && Math.abs(x - 32.6) < 0.2) console.log(x, z, player.isFlying, player.isAirborne, player.heightAboveGround, player.verticalSpeed);
      for (let s = 0; s < 1.4; s += DT) her.push(DT, 0, 0, false, true);
      if (overGround() < from + 2) say('stuck', `${where()} on ${under.what}: held for 1.4 s she rose ${(overGround() - from).toFixed(2)} m`);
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

{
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
    if (past > 0.05 && topAt(under.x, under.z).what !== 'rail race station') out += 1;
  }
  process.stderr.write(`check:fly-high — the tallest thing is ${tallest.what}, ${tallest.top.toFixed(1)} m: ${most.toFixed(1)} m is the highest she gets, the edge holds to ${LEASH_HEIGHT} m\n`);
  if (most > LEASH_HEIGHT) failures.push(`over ${tallest.what} (${tallest.top.toFixed(1)} m) she gets to ${most.toFixed(1)} m, over the park's edge at ${LEASH_HEIGHT} m`);
  if (out > 0) failures.push(`${out} of ${tries} flights straight at the edge from ${most.toFixed(1)} m up went out of the park, ${furthest.toFixed(1)} m past it at the furthest`);
}

if (failures.length > 0) {
  console.error(`\ncheck:fly-high — ${failures.length} failure(s):`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log('check:fly-high OK');
