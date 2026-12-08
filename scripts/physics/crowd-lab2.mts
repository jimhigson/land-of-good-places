/**
 * **What the controller costs each crowd body, and where** (#891, step 4):
 * 30 `CharacterBody`s walking about the real park (seed 5) for 300 frames,
 * each body's own share of the moves timed; the eight dearest are listed
 * with what they stand near.
 */
import '../headless-canvas.mjs';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { CharacterBody } from '../../src/physics/CharacterBody.ts';
import { terrainHeight } from '../../src/world/terrain.ts';

const park = quietly(() => buildHeadlessPark());
const physics = park.world.physics;
physics.flush();
const N = 30;
const bodies = Array.from({ length: N }, (_, i) => {
  const a = (i / N) * Math.PI * 2;
  const r = 10 + (i % 5) * 6;
  const x = Math.sin(a) * r, z = Math.cos(a) * r;
  const b = new CharacterBody(physics, { radius: 0.5, height: 1.2 }, 'lab');
  b.place(x, terrainHeight(x, z) + 0.01, z);
  return b;
});
const per = new Float64Array(N);
const DT = 1 / 60;
for (let f = 0; f < 300; f += 1) {
  for (let i = 0; i < N; i += 1) {
    const b = bodies[i]!;
    const a = f * 0.01 + i;
    b.velocity.set(Math.sin(a) * 2, 0, Math.cos(a) * 2);
    const t0 = performance.now();
    b.move(DT);
    if (f >= 60) per[i]! += performance.now() - t0;
  }
  physics.step(DT);
}
const rows = [...per].map((t, i) => ({ i, us: (t / 240) * 1000, at: bodies[i]!.feet }));
rows.sort((a, b) => b.us - a.us);
for (const r of rows.slice(0, 8)) {
  let near = new Set<string>();
  physics.world.intersectionsWithShape({ x: r.at.x, y: r.at.y + 0.6, z: r.at.z }, { x: 0, y: 0, z: 0, w: 1 }, new physics.R.Ball(1.5), (c) => { near.add(physics.infoOf(c)?.what ?? '?'); return true; });
  console.log(`${r.i}: ${r.us.toFixed(1)} µs at (${r.at.x.toFixed(1)}, ${r.at.y.toFixed(2)}, ${r.at.z.toFixed(1)}) near ${[...near].join(', ')}`);
}
const sorted = rows.map((r) => r.us).sort((a, b) => a - b);
console.log(`median ${sorted[N >> 1]!.toFixed(1)} µs, mean ${(sorted.reduce((a, b) => a + b, 0) / N).toFixed(1)} µs`);
