/**
 * SPIKE, measurements 6 and 7: determinism, and what a frame of her costs.
 *
 * Determinism: eight scripted 10 s walks round the busiest part of the park,
 * each run three times — twice in the same world (with other bodies made
 * and thrown away in between) and once in a world built afresh from the
 * same park — and every frame's feet compared bit for bit.
 *
 * Cost: the same walks, timed a step at a time (Node, this Mac, `nice`d —
 * relative numbers, not a phone's), plus the world's build time and the
 * memory it holds, plus what keeping the train's colliders where the train
 * is costs a frame.
 */
import { setup, RAPIER, rng, leash } from './setup.mts';
import { TodayBody, RapierBody, oneAtATime, type Body } from './bodies.mts';
import { KinematicWorld } from '../../src/physics/kinematicWorld.ts';
import { GARDEN_PLAY_BOUNDARY } from '../../src/world/boundary.ts';
import { Vector3, type Mesh } from 'three';
import type { FrameContext } from '../../src/core/types.ts';

const before = process.memoryUsage().rss;
const { park, kw } = await setup();
const collision = park.world.collision;
const sample = park.sample;
const floorAt = (x: number, z: number): number => sample(x, z, sample(x, z, 1e6) + 0.1);

// A second world, built afresh, for the cross-build comparison and the memory read.
const rssBefore = process.memoryUsage().rss;
const t0 = performance.now();
const kw2 = new KinematicWorld(RAPIER, collision, park.world.building.surfaces, { boundary: GARDEN_PLAY_BOUNDARY, rooms: [...leash.values()], groundMesh: park.scene.getObjectByName('terrain') as Mesh });
const buildMs = performance.now() - t0;
const rssAfter = process.memoryUsage().rss;

// The busiest part of the park: starts where the solids are thickest.
const starts: [number, number][] = [];
const pick = rng(9);
const solids: [number, number][] = [];
collision.forEachSolid((s) => {
  if (!s.moving && s.centreX * s.centreX + s.centreZ * s.centreZ < 70 * 70) solids.push([s.centreX + s.reach + 1.2, s.centreZ]);
});
for (let tries = 0; tries < 500 && starts.length < 8; tries += 1) {
  const [x, z] = solids[Math.floor(pick() * solids.length)] as [number, number];
  if (collision.solidDepthAt(x, z).depth > -0.7) continue;
  starts.push([x, z]);
}

function walk(make: () => Body, sx: number, sz: number, seed: number, times?: number[]): Float64Array {
  const body = make();
  body.place(sx, floorAt(sx, sz), sz);
  const script = rng(seed);
  const out = new Float64Array(600 * 3);
  let bx = 0, bz = 0, sprint = false, hop = false;
  for (let f = 0; f < 600; f += 1) {
    if (f % 30 === 0) {
      const a = script() * Math.PI * 2;
      bx = Math.cos(a);
      bz = Math.sin(a);
      sprint = script() < 0.4;
      hop = script() < 0.3;
    }
    const s = performance.now();
    body.step(1 / 60, bx, bz, sprint, hop && f % 30 === 1);
    if (times) times.push(performance.now() - s);
    out[f * 3] = body.x;
    out[f * 3 + 1] = body.feet;
    out[f * 3 + 2] = body.z;
  }
  return out;
}

function same(a: Float64Array, b: Float64Array): number {
  for (let i = 0; i < a.length; i += 1) if (!Object.is(a[i], b[i])) return Math.floor(i / 3);
  return -1;
}

const engines: Record<string, { make: () => Body; fresh: () => Body }> = {
  today: { make: () => new TodayBody(collision, sample), fresh: () => new TodayBody(collision, sample) },
  rapier: { make: oneAtATime(() => new RapierBody(RAPIER, kw.world)), fresh: oneAtATime(() => new RapierBody(RAPIER, kw2.world)) },
};

for (const [name, e] of Object.entries(engines)) {
  const times: number[] = [];
  let sameWorld = 0, freshWorld = 0;
  const firstDiff: string[] = [];
  starts.forEach(([x, z], k) => {
    const a = walk(e.make, x, z, 100 + k, times);
    // Something else in between: another walk elsewhere.
    walk(e.make, starts[(k + 1) % starts.length]![0], starts[(k + 1) % starts.length]![1], 999);
    const b = walk(e.make, x, z, 100 + k);
    const c = walk(e.fresh, x, z, 100 + k);
    const ab = same(a, b);
    const ac = same(a, c);
    if (ab < 0) sameWorld += 1;
    if (ac < 0) freshWorld += 1;
    if ((ab >= 0 || ac >= 0) && firstDiff.length < 3) firstDiff.push(`walk ${k}: same world differs from frame ${ab}, fresh world from frame ${ac}`);
  });
  times.sort((p, q) => p - q);
  const mean = times.reduce((p, q) => p + q, 0) / times.length;
  const at = (q: number): number => times[Math.min(times.length - 1, Math.floor(q * times.length))] as number;
  console.log(`${name}: determinism ${sameWorld}/${starts.length} identical in the same world, ${freshWorld}/${starts.length} identical in a world built afresh`);
  for (const d of firstDiff) console.log('   ', d);
  console.log(`${name}: a step costs mean ${(mean * 1000).toFixed(1)} us, median ${(at(0.5) * 1000).toFixed(1)} us, p99 ${(at(0.99) * 1000).toFixed(1)} us, max ${(at(1) * 1000).toFixed(1)} us (${times.length} steps)`);
}
console.log(`rapier world: built in ${buildMs.toFixed(0)} ms, ~${((rssAfter - rssBefore) / 1e6).toFixed(0)} MB more resident (whole process ${(rssAfter / 1e6).toFixed(0)} MB; ${(before / 1e6).toFixed(0)} MB before the park)`);

// The train: its colliders follow it every frame.
const train = park.world.train;
const STILL = { moveX: 0, moveY: 0, moveAmount: 0, manualMoveActive: false, isDown: () => false, justPressed: () => false, setMouseCaptureActive: () => {}, setNavigationMove: () => {}, setNavigationSprint: () => {} };
const clock = { dt: 1 / 60, elapsed: 0, frame: 0, input: STILL, playerPosition: new Vector3(9999, 0, 9999), cameraForward: new Vector3(0, 0, -1) };
const sync: number[] = [];
for (let f = 0; f < 600; f += 1) {
  clock.elapsed += clock.dt;
  clock.frame += 1;
  train.update(clock as unknown as FrameContext);
  const s = performance.now();
  kw.syncMoving();
  sync.push(performance.now() - s);
}
sync.sort((p, q) => p - q);
console.log(`train colliders follow the train: mean ${((sync.reduce((p, q) => p + q, 0) / sync.length) * 1000).toFixed(0)} us a frame, p99 ${((sync[Math.floor(0.99 * sync.length)] as number) * 1000).toFixed(0)} us (rebuilt each frame here; the target design moves kinematic bodies instead)`);

// The target design's way: a moving body's colliders are posed each frame
// (here: the same number of colliders as the train has, moved a little),
// then one world step refreshes the broad phase. What a frame of that costs.
{
  let n = 0;
  const moved: ReturnType<typeof kw.world.getCollider>[] = [];
  kw.world.forEachCollider((c) => {
    if (n < 40 && kw.solidOf.get(c.handle)?.solid.moving) {
      moved.push(c);
      n += 1;
    }
  });
  const pose: number[] = [];
  const step: number[] = [];
  for (let f = 0; f < 600; f += 1) {
    let s = performance.now();
    for (const c of moved) {
      const t = c.translation();
      c.setTranslation({ x: t.x + 0.01, y: t.y, z: t.z });
    }
    pose.push(performance.now() - s);
    s = performance.now();
    kw.world.step();
    step.push(performance.now() - s);
  }
  const stat = (a: number[]): string => {
    a.sort((p, q) => p - q);
    return `mean ${((a.reduce((p, q) => p + q, 0) / a.length) * 1000).toFixed(0)} us, p99 ${((a[Math.floor(0.99 * a.length)] as number) * 1000).toFixed(0)} us`;
  };
  console.log(`moving ${moved.length} colliders by pose: ${stat(pose)}; the world step that follows: ${stat(step)}`);
}
