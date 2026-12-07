/**
 * **Where she comes to rest when set down beside a stopped train** — the
 * instrument behind the fence/carriage-slot residual on PR #854 (the squeeze
 * engine) and the train stops in #849/#863.
 *
 *   LGP_SEED=0 node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs \
 *     scripts/squeeze-train-stops.mts '266.8,-72.98,-11.89,-13.84;266.8,-73.80,-12.13,-12.97'
 *
 * Each case is `distance,x,y,z`: the train is stopped with its lead at
 * `distance` along the line (`train.distance`, speed 0, cars placed), and she
 * is stood at `(x, y, z)` — in the air if `y` is over the ground there — and
 * left alone for 4 s at 60 fps. Per case it prints:
 *
 * - `start`: how deep her body is in something where she was put
 *   (`bodyDepth`), and every solid her body overlaps there. A start already
 *   inside a carriage's plan or the fence is a synthetic one — no walk or jump
 *   puts her there — which is what the residual's three points are.
 * - `rests`: where she came to rest, and how deep her body is in something
 *   there (0 is clear).
 * - `frozen n/8`: of eight bearings, how many neither a walk (0.5 s) nor a
 *   jump (1 s) carries 0.5 m from the rest; `furthest` is the furthest any got.
 *
 * `NEAR=1` lists the solids her body overlaps at the rest. `CLEAR=1` asks
 * `CollisionWorld.nearestClear` from the rest, at her feet, for the nearest
 * place she fits within 1, 2, 3 and 5 m (`Infinity`: none) — #854's
 * signature, so on #854's branch only. `TRACE=1` prints the first 90 frames
 * of the fall. `REORDER=1` re-registers the bridge stones
 * in reverse first — the answers must not change (#864).
 */
import './headless-canvas.mjs';
import { Vector3 } from 'three';
import { buildHeadlessPark } from './park-harness.mts';
import { SimPlayer, playerHopProbe, JUMP_SPEED } from './playerSim.mts';
import * as standing from '../src/world/standing.ts';
import type { CollisionWorld } from '../src/world/Collision.ts';
import { PLAYER_RADIUS } from '../src/core/constants.ts';
import { KID_HEIGHT } from '../src/art/models/kidHeight.ts';

/**
 * How deep her body is in something: #854's `bodyDepth`. On a checkout from
 * before #854, which has none, the same question as `resolve` asked it then,
 * so the script runs on both sides of a comparison.
 */
const bodyDepth: (collision: CollisionWorld, position: Vector3, feetY: number) => number =
  (standing as { bodyDepth?: (collision: CollisionWorld, position: Vector3, feetY: number) => number }).bodyDepth ??
  ((collision, position, feetY) =>
    collision.deepestSolidOverlap(position, PLAYER_RADIUS, 0, (x, z) => standing.solidStepCeiling(collision, x, z, feetY), KID_HEIGHT, feetY, false, feetY));

const spec = process.argv[2] ?? process.env['CASES'] ?? '';
if (!spec) {
  console.error('squeeze-train-stops: give the cases as `distance,x,y,z;...` (see the header)');
  process.exit(2);
}
const park = buildHeadlessPark();
const { world, sample } = park;
const collision = world.collision;
const train = world.train as unknown as { distance: number; speed: number; placeCars(): void };
if (process.env['REORDER']) {
  const c = collision as unknown as { walls: { kind: string }[]; boxes: { kind: string }[] };
  const walls = c.walls.filter((w) => w.kind.startsWith('bridge '));
  const boxes = c.boxes.filter((b) => b.kind.startsWith('bridge '));
  for (const w of walls) collision.removeWall(w as never);
  for (const b of boxes) collision.removeBox(b as never);
  for (const w of [...walls].reverse()) collision.restoreWall(w as never);
  for (const b of [...boxes].reverse()) collision.restoreBox(b as never);
}
const dt = 1 / 60;
const probe = new Vector3();
const make = (x: number, y: number, z: number, ground: number, airborne: boolean): SimPlayer => {
  const sim = new SimPlayer(collision, { ground: sample, hopProbe: playerHopProbe(collision) });
  sim.position.set(x, y, z);
  sim.previousPosition.copy(sim.position);
  sim.groundHeight = ground;
  sim.groundY = ground;
  sim.airborne = airborne;
  return sim;
};
/** Every solid her body overlaps at `(x, feet, z)`, with by how much. */
const overlaps = (x: number, feet: number, z: number): string[] => {
  const out: string[] = [];
  collision.forEachSolid((v) => {
    const d = v.depthAt(x, z, feet) + PLAYER_RADIUS;
    if (d > 0.01 && v.topAt(x, z) > feet && v.baseAt(x, z) < feet + KID_HEIGHT) out.push(`${v.kind || v.owner} ${d.toFixed(3)}`);
  });
  return out;
};

for (const one of spec.split(';')) {
  const [distance, x, y, z] = one.split(',').map(Number) as [number, number, number, number];
  train.distance = distance;
  train.speed = 0;
  train.placeCars();
  const ground = sample(x, z, y);
  const startDepth = bodyDepth(collision, probe.set(x, y, z), y);
  console.log(`train ${distance}, set down at (${x}, ${y}, ${z}), ${(y - ground).toFixed(2)} m over the ground`);
  console.log(`  start: body ${startDepth.toFixed(3)} m in; overlaps ${overlaps(x, y, z).join(', ') || 'nothing'}`);
  const sim = make(x, y, z, ground, y > ground + 0.01);
  for (let f = 0; f < 240; f += 1) {
    sim.step(dt, 0, 0, false);
    if (process.env['TRACE'] && f < 90) {
      const feet = sim.airborne ? sim.position.y : sim.groundHeight;
      console.log(`    ${f} (${sim.position.x.toFixed(3)}, ${sim.position.y.toFixed(3)}, ${sim.position.z.toFixed(3)}) ${sim.airborne ? 'AIR' : 'gnd'} body ${bodyDepth(collision, probe.set(sim.position.x, feet, sim.position.z), feet).toFixed(3)}`);
    }
  }
  const at = sim.position.clone();
  const feet = sim.airborne ? at.y : sim.groundHeight;
  const depth = bodyDepth(collision, probe.set(at.x, feet, at.z), feet);
  let frozen = 0;
  let furthestAll = 0;
  for (let k = 0; k < 8; k += 1) {
    const a = (k / 8) * Math.PI * 2;
    let furthest = 0;
    for (const jump of [false, true]) {
      const walker = make(at.x, feet, at.z, sim.groundHeight, false);
      if (jump) {
        walker.verticalVelocity = JUMP_SPEED;
        walker.airborne = true;
      }
      for (let t = 0; t < (jump ? 1 : 0.5); t += dt) walker.step(dt, Math.cos(a), Math.sin(a), true);
      furthest = Math.max(furthest, Math.hypot(walker.position.x - at.x, walker.position.z - at.z));
    }
    if (furthest < 0.5) frozen += 1;
    furthestAll = Math.max(furthestAll, furthest);
  }
  console.log(`  rests (${at.x.toFixed(3)}, ${feet.toFixed(3)}, ${at.z.toFixed(3)}): body ${depth.toFixed(3)} m in; frozen ${frozen}/8, furthest ${furthestAll.toFixed(2)} m`);
  if (process.env['NEAR']) console.log(`  overlaps at rest: ${overlaps(at.x, feet, at.z).join(', ') || 'nothing'}`);
  if (process.env['CLEAR']) {
    const lean = (qx: number, qz: number): number => standing.solidStepCeiling(collision, qx, qz, feet);
    const out = { x: 0, z: 0 };
    const found: string[] = [];
    for (const reach of [1, 2, 3, 5]) {
      const d = collision.nearestClear(probe.set(at.x, feet, at.z), PLAYER_RADIUS, reach, out, 0, undefined, KID_HEIGHT, feet, false, feet, Number.NaN, undefined, lean);
      found.push(`${reach} m: ${Number.isFinite(d) ? `${d.toFixed(3)} m away, at (${out.x.toFixed(2)}, ${out.z.toFixed(2)})` : 'Infinity'}`);
    }
    console.log(`  nearest place she fits from the rest — ${found.join('; ')}`);
  }
}
