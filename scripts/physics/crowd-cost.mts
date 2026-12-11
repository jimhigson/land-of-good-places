/**
 * **What a crowd of bodies costs** (#891, step 4): N character bodies
 * walking about the real park (seed 5), each moved by its own character
 * controller every frame, then the physics step. Milliseconds per frame.
 *
 * Options, each swapping one thing to see what it costs:
 * `--flat` the ground's triangles for a plane; `--flags=N` the ground
 * rebuilt with other trimesh flags; `--heightfield=CELL` the ground as a
 * height grid; `--no-step`, `--no-snap` the controller without step-up or
 * without keeping to the ground going down.
 */
import '../headless-canvas.mjs';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { CharacterBody, DEFAULT_RULES, type CharacterRules } from '../../src/physics/CharacterBody.ts';
import { terrainHeight } from '../../src/world/terrain.ts';

const park = quietly(() => buildHeadlessPark());
const physics = park.world.physics;
physics.flush();
if (process.argv.includes('--flat')) {
  // The terrain's own triangles swapped for a plane at its middle height: what the ground's mesh costs.
  physics.world.forEachCollider((c) => { if (physics.infoOf(c)?.what === 'ground') c.setEnabled(false); });
  physics.addStatic(physics.R.ColliderDesc.cuboid(200, 0.5, 200).setTranslation(0, -0.5, 0), 'flat');
  physics.stepWorld();
}
const FLAGS = process.argv.find((a) => a.startsWith('--flags='))?.split('=')[1];
if (FLAGS) {
  // The ground's own triangles, rebuilt with other trimesh flags.
  physics.world.forEachCollider((c) => {
    if (physics.infoOf(c)?.what !== 'ground') return;
    const shape = c.shape as unknown as { vertices: Float32Array; indices: Uint32Array };
    c.setEnabled(false);
    physics.addStatic(physics.R.ColliderDesc.trimesh(shape.vertices, shape.indices, Number(FLAGS)), 'ground again');
  });
  physics.stepWorld();
}
const CELL = Number(process.argv.find((a) => a.startsWith('--heightfield='))?.split('=')[1] ?? 0);
if (CELL > 0) {
  // The ground as a height grid, `CELL` metres a cell, sampled from the terrain.
  physics.world.forEachCollider((c) => { if (physics.infoOf(c)?.what === 'ground') c.setEnabled(false); });
  const half = 100;
  const n = Math.round((2 * half) / CELL);
  const heights = new Float32Array((n + 1) * (n + 1));
  for (let j = 0; j <= n; j += 1) {
    for (let i = 0; i <= n; i += 1) {
      const x = -half + j * CELL;
      const z = -half + i * CELL;
      heights[i + j * (n + 1)] = terrainHeight(x, z);
    }
  }
  physics.addStatic(physics.R.ColliderDesc.heightfield(n, n, heights, { x: 2 * half, y: 1, z: 2 * half }), 'height grid');
  physics.stepWorld();
  // Is it the right way round? A ray down at a few points against the terrain.
  for (const [x, z] of [[10, 30], [-40, 5], [25, -60]] as const) {
    const hit = physics.world.castRay(new physics.R.Ray({ x, y: 30, z }, { x: 0, y: -1, z: 0 }), 100, true);
    console.log(`  grid at (${x}, ${z}): ${(30 - (hit?.timeOfImpact ?? NaN)).toFixed(3)} vs terrain ${terrainHeight(x, z).toFixed(3)}`);
  }
}
let colliders = 0;
physics.world.forEachCollider(() => { colliders += 1; });
for (const n of [1, 10, 30, 60]) {
  const bodies: CharacterBody[] = [];
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * Math.PI * 2;
    const r = 10 + (i % 5) * 6;
    const x = Math.sin(a) * r, z = Math.cos(a) * r;
    const rules: CharacterRules = {
      ...DEFAULT_RULES,
      ...(process.argv.includes('--no-step') ? { stepHeight: 0 } : {}),
      ...(process.argv.includes('--no-snap') ? { snap: 0 } : {}),
    };
    const b = new CharacterBody(physics, { radius: 0.5, height: 1.2 }, 'crowd', rules);
    b.place(x, process.argv.includes('--flat') ? 0.01 : terrainHeight(x, z) + 0.01, z);
    bodies.push(b);
  }
  const DT = 1 / 60;
  const frames = 300;
  let moving = 0;
  let stepping = 0;
  for (let f = 0; f < frames; f += 1) {
    const t0 = performance.now();
    for (let i = 0; i < n; i += 1) {
      const b = bodies[i]!;
      const a = f * 0.01 + i;
      b.velocity.set(Math.sin(a) * 2, 0, Math.cos(a) * 2);
      b.move(DT);
    }
    const t1 = performance.now();
    physics.step();
    const t2 = performance.now();
    if (f >= 60) { moving += t1 - t0; stepping += t2 - t1; }
  }
  const counted = frames - 60;
  console.log(`${String(n).padStart(3)} bodies, ${colliders} solids: moves ${(moving / counted).toFixed(3)} ms/frame (${((moving / counted / n) * 1000).toFixed(1)} µs each), step ${(stepping / counted).toFixed(3)} ms/frame`);
  for (const b of bodies) b.dispose();
}
