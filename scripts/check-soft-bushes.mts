/**
 * **`check:soft-bushes` — she pushes through a bush, and only its stem stops
 * her.** Jim, 26 December 2026: *"I think bushes shouldn't be completely
 * blocking - it should be possible to push through them, with only a little
 * collider at the very centre of each bush."*
 *
 * ```
 * pnpm run check:soft-bushes
 * MUTATE=solid pnpm run check:soft-bushes   # every stem as wide as its leaves, as bushes were: must go red
 * MUTATE=ghost pnpm run check:soft-bushes   # no stems at all: must go red
 * ```
 *
 * The game's own `Player`, driven frame by frame through the built park and
 * its `SoftBushes`, at bushes standing clear of everything else:
 *
 * 1. **Off-centre, she walks right through**, in a straight line, slower in the
 *    leaves than out of them but never at a crawl, and the leaves give way and
 *    come back to exactly where they were.
 * 2. **Dead centre, the stem stops her**, and pushed on she slides round it and
 *    out of the far side: never held.
 * 3. **Jumping onto one, she sinks in** to the ground and walks out.
 * 4. **Every stem** is at its bush's middle, thinner than her foot and inside
 *    its leaves, with room for her to walk all the way round it; a bush with
 *    none is too small for one, or would have shut a way.
 * 5. **Nobody planning a walk goes through leaves** when there is grass beside
 *    them.
 */
import './headless-canvas.mjs';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { IsoCamera } from '../src/core/IsoCamera.ts';
import { BUILDING_STEP_UP, PLAYER_MAX_SPEED, PLAYER_RADIUS } from '../src/core/constants.ts';
import { Player } from '../src/entities/Player.ts';
import { BUSH_STEM_LEAST, BUSH_STEM_SHARE, BUSH_STEM_TOP } from '../src/world/Scenery.ts';
import { MAX_ROUTE_WAYPOINTS } from '../src/world/NavGrid.ts';
import { FOOT_HALF_WIDTH } from '../src/world/measuredTop.ts';
import { playerNavGrid } from '../src/world/playerLattice.ts';
import { altitudeAt, terrainHeight } from '../src/world/terrain.ts';
import { upFor } from '../src/world/up.ts';
import type { Collider } from '../src/physics/Physics.ts';

const MUTATE = process.env['MUTATE'] ?? '';
if (!['', 'solid', 'ghost'].includes(MUTATE)) throw new Error(`MUTATE=${MUTATE}: the mutations are 'solid' and 'ghost'`);
if (MUTATE) console.log(`  note: MUTATED on purpose (${MUTATE}) — this run must go red`);

let failures = 0;
const say = (ok: boolean, line: string): void => {
  if (!ok) failures += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${line}`);
};

const { world } = quietly(() => buildHeadlessPark());
const { physics, scenery, softBushes } = world;
physics.flush();
physics.stepWorld();

const stems: Collider[] = [];
physics.world.forEachCollider((c) => {
  if (physics.infoOf(c)?.what === 'bush') stems.push(c);
});

/** Every bush, its balls of leaves (the first is the middle one) and its stem, if it has one. */
const balls: { x: number; z: number; r: number; i: number }[] = [];
scenery.forEachBushBall((x, z, r, i) => balls.push({ x, z, r, i }));
const matrix = new Matrix4();
const bushes = scenery.bushes.map((bush) => {
  const near = balls.filter((ball) => Math.hypot(ball.x - bush.x, ball.z - bush.z) < 3);
  const stem = stems.find((c) => Math.hypot(c.translation().x - bush.x, c.translation().z - bush.z) < 0.45) ?? null;
  return { ...bush, near, stem };
});

// ------------------------------------------------------------- 4. the stems
{
  let wide = 0;
  let out = 0;
  for (const { stem, near } of bushes) {
    if (!stem) continue;
    if (stem.shapeType() !== physics.R.ShapeType.Cylinder || stem.radius() >= FOOT_HALF_WIDTH) wide += 1;
    const at = stem.translation();
    const up = new Vector3(0, stem.halfHeight(), 0).applyQuaternion(new Quaternion().copy(stem.rotation() as Quaternion));
    const top = new Vector3(at.x + up.x, at.y + up.y, at.z + up.z);
    const inside = near.some(({ i }) => top.clone().applyMatrix4(scenery.bushMesh.getMatrixAt(i, matrix).clone().invert()).length() < 1);
    if (!inside) out += 1;
  }
  const bare = bushes.filter((b) => !b.stem);
  const smallest = BUSH_STEM_LEAST / BUSH_STEM_SHARE;
  const small = (b: (typeof bushes)[number]): boolean => b.near.some((ball) => ball.r < smallest + 1e-6);
  /** What solid leaves no way for her between it and a stem standing at a bush's middle: another stem, or anything over her step. */
  const shuts = (b: (typeof bushes)[number], reach: number): string => {
    const y = terrainHeight(b.x, b.z);
    const at = b.stem?.translation() ?? { x: b.x, y, z: b.z };
    const other = stems.find((c) => c !== b.stem && Math.hypot(c.translation().x - at.x, c.translation().y - (b.stem ? at.y : c.translation().y), c.translation().z - at.z) < reach + BUSH_STEM_LEAST);
    if (other) return 'another stem';
    let found = '';
    // Up the planet there, from over her step to over her head.
    const up = upFor(b.x, y, b.z, new Vector3());
    physics.world.intersectionsWithShape(
      // flat-ok: the cylinder's own axis, turned to the planet's up there
      { x: at.x + up.x * 1.4, y: y + up.y * 1.4, z: at.z + up.z * 1.4 }, new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), up), new physics.R.Cylinder(1.4 - BUILDING_STEP_UP - 0.06, reach),
      (c) => {
        const what = physics.infoOf(c)?.what;
        if (what !== undefined && what !== 'ground' && what !== 'bush' && !c.isSensor() && !physics.moverOf(c)) found = what;
        return found === '';
      },
    );
    return found;
  };
  const tight = bushes.filter((b) => b.stem && shuts(b, b.stem.radius() + 2 * PLAYER_RADIUS));
  const cleared = bare.filter((b) => !small(b));
  // A hand over the game's own spare, and the lean of the planet.
  const wronglyBare = cleared.filter((b) => !shuts(b, FOOT_HALF_WIDTH + 2 * PLAYER_RADIUS + 0.35)).length;
  say(bushes.length > 100 && stems.length > bushes.length / 2, `${bushes.length} bushes, ${stems.length} with a stem, ${bare.length - cleared.length} too small for one, ${cleared.length} where one would shut a way`);
  say(wide === 0, `${wide} stems as wide as her foot (${2 * FOOT_HALF_WIDTH} m across) or not a post, must be 0`);
  say(out === 0, `${out} stems whose top is out of the leaves, must be 0`);
  say(tight.length === 0, `${tight.length} stems she cannot walk all the way round, must be 0${tight.map((b) => ` (${b.x.toFixed(1)}, ${b.z.toFixed(1)}) by ${shuts(b, b.stem!.radius() + 2 * PLAYER_RADIUS)}`).slice(0, 6).join('')}`);
  say(wronglyBare === 0, `${wronglyBare} bushes with no stem though none of their balls is under ${smallest.toFixed(2)} m and nothing is near, must be 0`);
}

// ---------------------------------------------------------------- her walks
const camera = new IsoCamera();
const input = {
  moveX: 0, moveY: 0, manualMoveActive: true, jump: false, jumpPressed: false,
  isDown(a: string) { return a === 'jump' && this.jump; },
  justPressed(a: string) { return a === 'jump' && this.jumpPressed; },
  setNavigationMove() {}, setNavigationSprint() {},
};
const player = quietly(() => new Player(physics, camera, new Vector3(0, 0, 0)));
const DT = 1 / 60;
let elapsed = 0;
let frame = 0;
function step(dirX: number, dirZ: number, jump = false): void {
  const length = Math.hypot(dirX, dirZ);
  input.moveX = 0;
  input.moveY = 0;
  if (length > 1e-9) {
    const r = camera.right, f = camera.forward;
    const ux = dirX / length, uz = dirZ / length;
    const det = r.x * f.z - f.x * r.z;
    input.moveX = (ux * f.z - f.x * uz) / det;
    input.moveY = (r.x * uz - ux * r.z) / det;
  }
  input.jump = jump;
  input.jumpPressed = jump;
  elapsed += DT;
  frame += 1;
  player.update({ dt: DT, elapsed, input, playerPosition: player.position, cameraForward: camera.forward, frame } as never);
  physics.step();
  softBushes.update(DT, player, []);
}
const p = player.position;

/** Bushes with a stem of a fair size and, along the whole of her walk at them and a body's width to either side of it, nothing else solid. */
const alone = bushes.filter(({ x, z, stem, near }) => {
  if (!stem || near[0]!.r < 0.9) return false;
  let others = 0;
  physics.world.intersectionsWithShape(
    { x, y: terrainHeight(x, z), z }, { x: 0, y: 0, z: 0, w: 1 }, new physics.R.Cuboid(4.4, 3, 2 * PLAYER_RADIUS + 0.6),
    (c) => {
      if (physics.infoOf(c)?.what !== 'ground' && !c.isSensor() && Math.hypot(c.translation().x - x, c.translation().z - z) > 0.45) others += 1;
      return others === 0;
    },
  );
  return others === 0;
});
if (MUTATE) {
  // By stem, not by bush: two bushes planted on one spot are both matched to the nearer stem.
  for (const stem of stems) {
    const { x, y, z } = stem.translation();
    physics.remove(stem);
    if (MUTATE === 'solid') physics.addStatic(physics.R.ColliderDesc.cylinder(0.6, 0.85).setTranslation(x, y, z), 'bush');
  }
  physics.stepWorld();
}
say(alone.length >= 5, `${alone.length} bushes stand clear enough to walk at, at least 5 wanted`);
const walked = alone.slice(0, 12);

let through = 0;
let slowest = 1;
let wandered = 0;
let gave = 0;
let back = 0;
let rounded = 0;
let stopped = 0;
let longest = 0;
let sank = 0;
let left = 0;
const settle = (away = false): void => {
  // Out of the way: the bush next to this one may be where she stopped.
  if (away) player.teleport(0, 10, 0);
  for (let i = 0; i < 240; i += 1) step(0, 0);
};
for (const bush of walked) {
  const before = bush.near.map(({ i }) => scenery.bushMesh.getMatrixAt(i, new Matrix4()));
  /** From `start` metres west, `aside` metres off its middle line, walking east. */
  const from = (aside: number, start = 3.4): void => {
    player.teleport(bush.x - start, bush.z + aside, Math.PI / 2);
    for (let i = 0; i < 20; i += 1) step(0, 0);
  };
  // 1. off-centre: past the stem by a hand's width.
  {
    const aside = PLAYER_RADIUS + 0.2;
    from(aside);
    let deepest = 0;
    let slow = Infinity;
    let moving = 0;
    let frames = 0;
    for (; frames < 180 && p.x < bush.x + 2.6; frames += 1) {
      step(1, 0);
      moving = Math.max(moving, softBushes.movingNow);
      deepest = Math.max(deepest, softBushes.herDepth);
      // Once she is up to speed: she may have set off in another bush's leaves.
      if (softBushes.herDepth > 0.2 && p.x > bush.x - 1.5) slow = Math.min(slow, Math.hypot(player.velocity.x, player.velocity.z) / PLAYER_MAX_SPEED);
    }
    if (p.x >= bush.x + 2.6) through += 1;
    if (process.argv.includes('--verbose')) console.log(`    (${bush.x.toFixed(1)}, ${bush.z.toFixed(1)}) ends ${(p.x-bush.x).toFixed(2)} aside ${(p.z - bush.z).toFixed(2)} after ${frames}, slowest ${slow.toFixed(2)}, deepest ${deepest.toFixed(2)}`);
    wandered = Math.max(wandered, Math.abs(p.z - bush.z - aside));
    if (moving > 0 && deepest > 0.2) gave += 1;
    slowest = Math.min(slowest, slow);
    settle(true);
    if (before.every((m, k) => m.equals(scenery.bushMesh.getMatrixAt(bush.near[k]!.i, matrix)))) back += 1;
  }
  // 2. dead centre.
  {
    from(0);
    let held = 0;
    let frames = 0;
    for (; frames < 300 && p.x < bush.x + 2.6; frames += 1) {
      // Up to it along the line through its stem, then straight on.
      step(1, p.x < bush.x - 0.9 ? (bush.z - p.z) * 3 : 0);
      if (Math.hypot(player.velocity.x, player.velocity.z) < PLAYER_MAX_SPEED * 0.4 && p.x > bush.x - 1.2) held += 1;
    }
    if (held > 0) stopped += 1;
    if (p.x >= bush.x + 2.6) {
      rounded += 1;
      longest = Math.max(longest, held);
    }
    settle();
  }
  // 3. a running jump, down onto its middle.
  {
    from(0, 3.4);
    for (let i = 0; i < 200 && p.x < bush.x - 2.2; i += 1) step(1, 0);
    step(1, 0, true);
    for (let i = 0; i < 90; i += 1) step(p.x < bush.x ? 1 : 0, 0);
    settle();
    if (!player.isAirborne && altitudeAt(p.x, p.y, p.z) < 0.15) sank += 1;
    if (process.argv.includes('--verbose')) console.log(`    (${bush.x.toFixed(1)}, ${bush.z.toFixed(1)}) jumped: ends (${(p.x-bush.x).toFixed(2)}, ${(p.z - bush.z).toFixed(2)}) ${altitudeAt(p.x, p.y, p.z).toFixed(2)} m up, airborne ${player.isAirborne}`);
    const x = p.x, z = p.z;
    for (let i = 0; i < 60; i += 1) step(-1, 0.3);
    if (Math.hypot(p.x - x, p.z - z) > 2.5) left += 1;
    settle();
  }
}
const n = walked.length;
say(through === n && wandered < 0.5, `off-centre: ${through} of ${n} walked right through, ${wandered.toFixed(2)} m off a straight line at worst (0.5 allowed: the planet's lean turns a 6 m walk by that)`);
say(slowest > 0.6 && slowest < 0.98, `in the leaves her walk is ${(slowest * 100).toFixed(0)}% of itself at the slowest, 60 to 98 wanted`);
say(gave === n && back === n, `the leaves gave way at ${gave} of ${n} and came back exactly at ${back}`);
say(stopped === n && rounded === n, `dead centre: the stem stopped her at ${stopped} of ${n}, and pushed on she went round ${rounded}, held for ${(longest * DT).toFixed(2)} s at most`);
say(longest * DT <= 1, `held at a stem for ${(longest * DT).toFixed(2)} s, 1 s allowed`);
say(sank === n && left === n, `jumped onto: she sank to the ground at ${sank} of ${n} and walked out of ${left}`);

/** What is within a hand of her body, for a failure to say. */
const touching = (): string => {
  const found: string[] = [];
  physics.world.intersectionsWithShape(
    { x: p.x, y: p.y + 1, z: p.z }, { x: 0, y: 0, z: 0, w: 1 }, new physics.R.Cylinder(1, PLAYER_RADIUS + 0.1),
    (c) => {
      const at = c.translation();
      found.push(`${physics.infoOf(c)?.what} (${(at.x - p.x).toFixed(2)}, ${(at.z - p.z).toFixed(2)})`);
      return true;
    },
  );
  return found.join(', ');
};
// Dropped beside the middle of every stem in the park, from the top of a jump,
// thickets and walls and all: on the ground, or on something that is not a bush.
{
  let stuck = 0;
  let worst = '';
  let dropped = 0;
  for (const [k, bush] of bushes.entries()) {
    if (!bush.stem) continue;
    const bearing = k * 2.4;
    const off = 0.1 + (k % 5) * 0.12;
    const x = bush.x + Math.cos(bearing) * off, z = bush.z + Math.sin(bearing) * off;
    player.teleport(x, z, 0);
    player.position.set(x, terrainHeight(x, z) + 1.4, z);
    // Down, and as long as 4 s to hop off whatever she came down on.
    let under = physics.groundBelow(p.x, p.y + 0.05, p.z, 0.4);
    for (let i = 0; i < 240; i += 1) {
      step(0, 0);
      if (i < 40 || i % 10) continue;
      under = physics.groundBelow(p.x, p.y + 0.05, p.z, 0.4);
      if (!player.isAirborne && under && physics.infoOf(under.collider)?.what !== 'bush') break;
    }
    dropped += 1;
    if (player.isAirborne || !under || physics.infoOf(under.collider)?.what === 'bush') {
      stuck += 1;
      worst = ` — first (${bush.x.toFixed(1)}, ${bush.z.toFixed(1)}), ${altitudeAt(p.x, p.y, p.z).toFixed(2)} m up, over ${under ? physics.infoOf(under.collider)?.what : 'nothing'}, airborne ${player.isAirborne}, touching ${touching()}`;
    }
  }
  say(dropped >= stems.length && stuck === 0, `dropped onto ${dropped} stems, she was left up on one at ${stuck}, must be 0${worst}`);
}

// ------------------------------------------------------------ 5. the routes
{
  const grid = playerNavGrid(world);
  let asked = 0;
  let throughLeaves = 0;
  let closest = Infinity;
  const out = new Float32Array(MAX_ROUTE_WAYPOINTS * 2);
  for (const bush of alone) {
    const y = (x: number): number => terrainHeight(x, bush.z);
    const count = grid.findRoute(bush.x - 3.5, bush.z, y(bush.x - 3.5), bush.x + 3.5, bush.z, y(bush.x + 3.5), out, true);
    if (count === 0) continue;
    asked += 1;
    let ax = bush.x - 3.5;
    let az = bush.z;
    let nearest = Infinity;
    for (let i = 0; i < count; i += 1) {
      const bx = out[i * 2]!, bz = out[i * 2 + 1]!;
      // Of every ball of leaves about, this bush's and its neighbours': their own middles and sizes.
      for (const ball of bush.near) {
        const t = Math.max(0, Math.min(1, ((ball.x - ax) * (bx - ax) + (ball.z - az) * (bz - az)) / Math.max(1e-9, (bx - ax) ** 2 + (bz - az) ** 2)));
        nearest = Math.min(nearest, Math.hypot(ax + (bx - ax) * t - ball.x, az + (bz - az) * t - ball.z) - ball.r);
      }
      ax = bx;
      az = bz;
    }
    closest = Math.min(closest, nearest);
    if (nearest < 0) throughLeaves += 1;
  }
  say(asked >= 5 && throughLeaves === 0, `${throughLeaves} of ${asked} planned walks past a bush go through its leaves, must be 0 (the closest comes ${closest.toFixed(2)} m from any)`);
}

console.log(failures === 0 ? 'check:soft-bushes: ok' : `check:soft-bushes: ${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
