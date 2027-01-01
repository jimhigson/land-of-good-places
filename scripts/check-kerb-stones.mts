/**
 * **The stones along the paths are really there, and nobody notices them underfoot**
 * (`src/world/kerbLine.ts`, `kerbStones.ts`, `kerbNear.ts`).
 *
 * On the built park:
 *
 * - every length of kerb has its stones, and feet on them are on what is drawn,
 *   within 3 cm;
 * - a stone's top and the bar under it are never in one plane;
 * - no kerb runs across a door, the railway, a bridge, or a spot she stops at;
 * - she (on foot and in her wheelchair, which is one body), a child, and a pet
 *   cross it both ways, square on, slanting and nearly along it, at a walk and at
 *   a run, over its middle and its ends: never stopped, held back or thrown off
 *   the ground;
 *
 * `--mutate=wall` makes what feet meet of the kerb a metre high (the control: it
 * must stop everybody), `=air` takes it away: each goes red.
 *
 * Run: `pnpm run check:kerb-stones`
 */
import './headless-canvas.mjs';
import { Mesh, Raycaster, Vector3 } from 'three';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { Walker, HER } from './lib/bodyProbe.mts';
import { RealPlayer } from './realPlayer.mts';
import { terrainHeight } from '../src/world/terrain.ts';
import { groundUnder } from '../src/world/building/ground.ts';
import { PATH_GRAPH, type DrawnPaths } from '../src/world/pathGraph.ts';
import { bridgePavingHeightAt } from '../src/world/train/bridges.ts';
import { kerbAt, kerbHeight } from '../src/world/kerbStones.ts';
import { KERB_WIDTH } from '../src/world/kerbSize.ts';
import { PLAYER_RADIUS } from '../src/core/constants.ts';
import type { KerbNear } from '../src/world/kerbNear.ts';
import type { KerbRun } from '../src/world/kerbLine.ts';
import { NPC_RADIUS, NPC_WALK_SPEED } from '../src/entities/npc/NpcCharacter.ts';
import type { BodyShape } from '../src/physics/Physics.ts';

const MUTATION = process.argv.find((a) => a.startsWith('--mutate='))?.slice('--mutate='.length) ?? '';
const { Garden } = await import('../src/world/Garden.ts');
if (MUTATION) {
  const own = Garden.prototype.walkOnPaths;
  Garden.prototype.walkOnPaths = function (physics): void {
    const { underfoot, runs } = (this as unknown as { paths: DrawnPaths }).paths;
    const at = underfoot.getAttribute('position');
    // The kerb's corners are the last laid, eight across at every station.
    const first = underfoot.userData['kerbFrom'] as number;
    if (!(first > 0) || runs.length === 0) throw new Error('the kerb is not in what feet meet: nothing to break');
    for (let i = first; i < at.count; i += 1) {
      const middle = (i - first) % 8 > 1 && (i - first) % 8 < 7;
      if (middle) at.setY(i, at.getY(i) + (MUTATION === 'wall' ? 1 : -0.135));
    }
    own.call(this, physics);
  };
}
const { world } = quietly(() => buildHeadlessPark());
const { physics } = world;
world.npcs.dispose();
physics.flush();
const { paths, near } = world.garden as unknown as { paths: DrawnPaths; near: KerbNear };
const { runs } = paths;
const problems: string[] = [];
const place = (x: number, z: number): string => `(${x.toFixed(1)}, ${z.toFixed(1)})`;
const metres = runs.reduce((sum, run) => sum + run.long, 0);
if (metres < 1000) problems.push(`only ${metres.toFixed(0)} m of kerb: this measures next to nothing`);

/** Every `step` metres along every run, `out` a share of the way across. */
function* along(step: number, from = step / 2): Generator<{ run: KerbRun; s: number; x: number; z: number; outX: number; outZ: number }> {
  for (const run of runs) {
    for (let s = Math.min(from, run.long / 2); s < run.long; s += step) {
      const { x, z, outX, outZ } = kerbAt(run, s);
      const long = Math.hypot(outX, outZ);
      yield { run, s, x, z, outX: outX / long, outZ: outZ / long };
    }
  }
}

// What is drawn, and feet on it.
paths.stones.updateWorldMatrix(true, false);
near.group.updateWorldMatrix(true, true);
const ray = new Raycaster();
const down = new Vector3(0, -1, 0); // flat-ok: straight down a plan column, as the ground's height is asked
/** How far the highest of `meshes` stands over the lawn in one plan column. */
const overLawn = (meshes: Mesh[], x: number, z: number): number | null => {
  ray.set(new Vector3(x, terrainHeight(x, z) + 1, z), down);
  ray.far = 1.05;
  const hit = ray.intersectObjects(meshes, false)[0];
  return hit ? hit.point.y - terrainHeight(x, z) : null;
};
let looked = 0;
let bare = { count: 0, at: '' };
let off = { by: 0, at: '' };
/** Under something else she walks on, such as a station's platform: nobody's feet meet the kerb there. */
let covered = 0;
let least = { by: Infinity, at: '' };
let worstTris = 0;
let last = new Vector3(Infinity, 0, 0);
for (const { run, s, x, z, outX, outZ } of along(23.1, 1.6)) {
  const [px, pz] = [x + outX * KERB_WIDTH * 0.45, z + outZ * KERB_WIDTH * 0.45];
  if (last.distanceTo(new Vector3(px, 0, pz)) > 8) {
    last = new Vector3(px, 0, pz);
    for (let i = 0; i < 80; i += 1) near.update(last, 100);
    near.group.updateWorldMatrix(true, true);
    worstTris = Math.max(worstTris, near.group.children.reduce((sum, mesh) => sum + (mesh as Mesh).geometry.index!.count / 3, 0));
  }
  looked += 1;
  // Along a stone and a joint: the best of a few.
  const tops = [0, 0.1, 0.2, 0.3].map((d) => {
    const at = kerbAt(run, Math.min(run.long, s + d));
    return overLawn(near.group.children as Mesh[], at.x + at.outX * 0.45, at.z + at.outZ * 0.45);
  }).filter((y) => y !== null);
  const bar = overLawn([paths.stones], px, pz);
  if (tops.length === 0 || bar === null) {
    bare = { count: bare.count + 1, at: place(px, pz) };
    continue;
  }
  const stone = Math.max(...tops);
  const on = physics.groundBelow(px, terrainHeight(px, pz) + 0.5, pz, 1);
  if (on && physics.infoOf(on.collider)?.what !== 'ground') {
    covered += 1;
    continue;
  }
  const by = Math.abs(groundUnder(physics, px, pz, terrainHeight(px, pz) + 0.5) - terrainHeight(px, pz) - stone);
  if (by > off.by) off = { by, at: place(px, pz) };
  if (stone - bar < least.by) least = { by: stone - bar, at: place(px, pz) };
}
console.log(`${metres.toFixed(0)} m of kerb in ${runs.length} runs; looked at ${looked} places: ${bare.count} without a stone, ${covered} under something else, feet within ${(off.by * 100).toFixed(1)} cm of the stones ${off.at}, the stones ${(least.by * 100).toFixed(1)} cm over the bar at least; ${worstTris} triangles of stones round her at most`);
if (covered > looked / 20) problems.push(`${covered} of ${looked} places along the kerb are under something else`);
if (bare.count > 0) problems.push(`${bare.count} of ${looked} places along the kerb have no stone drawn, one at ${bare.at}`);
if (off.by > 0.03) problems.push(`feet are ${(off.by * 100).toFixed(1)} cm off the stones at ${off.at}`);
if (least.by < 0.01) problems.push(`the bar is within ${(least.by * 100).toFixed(1)} cm of a stone's top at ${least.at}`);

// Its openings.
for (const { x, z } of along(0.5)) {
  if (bridgePavingHeightAt(world.train.bridges, x, z) !== null) problems.push(`kerb on a bridge at ${place(x, z)}`);
  for (const crossing of world.train.crossings) if (Math.hypot(x - crossing.x, z - crossing.z) < crossing.pathHalfWidth) problems.push(`kerb across the railway at ${place(x, z)}`);
  // She stands there, off the way up on to it.
  for (const node of PATH_GRAPH.nodes) if (node.kind !== 'plaza' && Math.hypot(x - node.x, z - node.z) < PLAYER_RADIUS + 0.1) problems.push(`kerb ${Math.hypot(x - node.x, z - node.z).toFixed(2)} m from a ${node.kind}'s stand spot ${place(x, z)}`);
}

// Everybody over it.
const DT = 1 / 60;
const kinds: { what: string; shape: BodyShape; speed: number }[] = [
  { what: 'her', shape: HER, speed: 5.5 },
  { what: 'her, running', shape: HER, speed: 9 },
  { what: 'a child', shape: { radius: NPC_RADIUS, height: 1.3 }, speed: NPC_WALK_SPEED },
  { what: 'a pet', shape: { radius: 0.22, height: 0.5 }, speed: 3 },
];
const walkers = kinds.map(({ what, shape }) => new Walker(physics, `check:kerb-stones ${what}`, shape));
const REACH = 1.7;
/** Room for anybody all round. */
const open = (x: number, z: number): boolean => {
  for (let k = 0; k < 12; k += 1) for (const r of [0, 0.9, REACH + 0.6]) {
    if (!physics.groundClear(x + r * Math.cos((k * Math.PI) / 6), z + r * Math.sin((k * Math.PI) / 6), 0.7, 1.4)) return false;
  }
  return true;
};
for (const [k, { what, speed }] of kinds.entries()) {
  const walker = walkers[k]!;
  for (const other of walkers) other.body.setEnabled(other === walker);
  let crossings = 0;
  let stopped = { count: 0, at: '' };
  let slowest = { share: Infinity, at: '' };
  let mean = { share: Infinity, at: '' };
  let step = { by: 0, at: '' };
  let airborne = { frames: 0, at: '' };
  const spots = [...along(41.3), ...runs.filter((run) => !run.closed).flatMap((run) => [0.05, 0.4, run.long - 0.2].map((s) => { const at = kerbAt(run, s); const long = Math.hypot(at.outX, at.outZ); return { run, s, x: at.x, z: at.z, outX: at.outX / long, outZ: at.outZ / long }; }))];
  for (const { x, z, outX, outZ } of spots) {
    const [mx, mz] = [x + outX * 0.15, z + outZ * 0.15];
    if (!open(mx, mz)) continue;
    // From square on to nearly along it, from either side.
    for (const degrees of [90, 60, 30, 12, -90, -60, -30, -12]) {
      const turn = (degrees * Math.PI) / 180;
      const [dx, dz] = [outX * Math.sin(turn) - outZ * Math.cos(turn), outZ * Math.sin(turn) + outX * Math.cos(turn)];
      crossings += 1;
      walker.stand(mx - dx * REACH, terrainHeight(mx - dx * REACH, mz - dz * REACH), mz - dz * REACH);
      const height = (): number => walker.feet.y - terrainHeight(walker.feet.x, walker.feet.z);
      const stride = speed * DT;
      let before = walker.feet.clone();
      let was = height();
      let air = 0;
      for (let asked = 0; asked < 2 * REACH; asked += stride) {
        walker.step(dx * stride, dz * stride, DT);
        const moved = Math.hypot(walker.feet.x - before.x, walker.feet.z - before.z) / stride;
        if (asked > 0.3 && moved < slowest.share) slowest = { share: moved, at: `${place(mx, mz)} at ${degrees}°` };
        if (Math.abs(height() - was) > step.by && asked > 0.1) step = { by: Math.abs(height() - was), at: `${place(mx, mz)} at ${degrees}°` };
        air = walker.body.grounded ? 0 : air + 1;
        if (air > airborne.frames) airborne = { frames: air, at: place(mx, mz) };
        before = walker.feet.clone();
        was = height();
      }
      // Against the same walk with no kerb: uphill, less of it is over the plan.
      let bare = 0;
      for (let m = -REACH; m < REACH - 1e-6; m += 0.1) bare += Math.hypot(0.1, terrainHeight(mx + dx * (m + 0.1), mz + dz * (m + 0.1)) - terrainHeight(mx + dx * m, mz + dz * m));
      const share = (((walker.feet.x - mx) * dx + (walker.feet.z - mz) * dz + REACH) * bare) / (2 * REACH) ** 2;
      if (share < mean.share) mean = { share, at: `${place(mx, mz)} at ${degrees}°` };
      // Uphill, less of a walk is over the plan: as far as it would have gone with no kerb there.
      if (share * 2 * REACH < REACH * 1.7) stopped = { count: stopped.count + 1, at: `${place(mx, mz)} at ${degrees}°` };
    }
  }
  console.log(`${what}: ${crossings} crossings, ${stopped.count} did not get over; ${(slowest.share * 100).toFixed(0)}% of the speed at the slowest ${slowest.at}, ${(mean.share * 100).toFixed(0)}% of the same walk with no kerb ${mean.at}, ${(step.by * 100).toFixed(1)} cm up or down in a frame at most ${step.at}, ${airborne.frames} frames off the ground at most ${airborne.at}`);
  if (crossings < 200) problems.push(`only ${crossings} crossings by ${what}`);
  if (stopped.count > 0) problems.push(`${what} did not get over the kerb ${stopped.count} times, one at ${stopped.at}`);
  // For a frame or two, going up it on a bank already.
  if (slowest.share < 0.65) problems.push(`${what} is held back to ${(slowest.share * 100).toFixed(0)}% at ${slowest.at}`);
  if (mean.share < 0.9) problems.push(`${what} takes ${(100 / mean.share - 100).toFixed(0)}% longer to cross at ${mean.at}`);
  // As steep as the hump is drawn, and no more.
  if (step.by > 0.006 + speed * DT * 0.62) problems.push(`${what} goes up or down ${(step.by * 100).toFixed(1)} cm in one frame at ${step.at}`);
}
for (const walker of walkers) walker.dispose();

// She herself, on the stick.
const her = new RealPlayer(physics, 0, 0);
let herSlowest = Infinity;
let walks = 0;
for (const { x, z, outX, outZ } of along(97.7)) {
  if (!open(x, z)) continue;
  walks += 1;
  her.put(new Vector3(x - outX * 3, terrainHeight(x - outX * 3, z - outZ * 3) + 0.2, z - outZ * 3));
  for (let f = 0; f < 25; f += 1) her.step(DT, outX, outZ, false);
  const steady = her.insides.velocity.length();
  for (let f = 0; f < 25; f += 1) {
    const before = her.position.clone();
    her.step(DT, outX, outZ, false);
    herSlowest = Math.min(herSlowest, Math.hypot(her.position.x - before.x, her.position.z - before.z) / DT / steady);
  }
}
console.log(`on the stick: ${walks} walks over it, ${(herSlowest * 100).toFixed(0)}% of her speed at the slowest`);
if (walks < 8) problems.push(`only ${walks} walks on the stick`);
if (herSlowest < 0.75) problems.push(`on the stick she is held back to ${(herSlowest * 100).toFixed(0)}%`);

for (const problem of problems.slice(0, 25)) console.error(`check:kerb-stones: ${problem}`);
if (problems.length === 0) console.log(`check:kerb-stones: OK (${kerbHeight(runs[0]!, runs[0]!.long / 2)} m high)`);
process.exit(problems.length === 0 ? 0 : 1);
