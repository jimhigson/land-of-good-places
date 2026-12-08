/**
 * **Where a crowd body's frame goes** (#891, step 4): one character move on
 * the real park (seed 5), taken apart. Each line is one way of moving 30
 * bodies about the park for 240 frames, in µs per body per frame:
 *
 * - `body.move`: `CharacterBody.move`, the controller she uses, as it is.
 * - `sweep only`: the controller's own sweep and nothing else.
 * - `sweep, ball`: the same sweep with a ball for a body.
 * - `sweep, past ground`: the sweep, the ground's triangles left out.
 * - `ground ray`: one ray down to the ground.
 * - `footing cast`: the short sweep down `move` uses to find her floor.
 */
import '../headless-canvas.mjs';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { CharacterBody } from '../../src/physics/CharacterBody.ts';
import { terrainHeight } from '../../src/world/terrain.ts';
import { BUILDING_STEP_UP } from '../../src/core/constants.ts';

const park = quietly(() => buildHeadlessPark());
const physics = park.world.physics;
physics.flush();
const R = physics.R;
let ground: InstanceType<typeof R.Collider> | null = null;
physics.world.forEachCollider((c) => {
  if (physics.infoOf(c)?.what === 'ground') ground = c;
});
const N = 30;
const FRAMES = 240;
const DT = 1 / 60;

function spots(): { x: number; z: number }[] {
  return Array.from({ length: N }, (_, i) => {
    const a = (i / N) * Math.PI * 2;
    const r = 10 + (i % 5) * 6;
    return { x: Math.sin(a) * r, z: Math.cos(a) * r };
  });
}

function time(label: string, each: (i: number, f: number) => void): void {
  for (let f = 0; f < 30; f += 1) for (let i = 0; i < N; i += 1) each(i, f);
  const t0 = performance.now();
  for (let f = 0; f < FRAMES; f += 1) for (let i = 0; i < N; i += 1) each(i, f);
  const us = ((performance.now() - t0) / (FRAMES * N)) * 1000;
  console.log(`${label.padEnd(28)} ${us.toFixed(1).padStart(6)} µs a body a frame`);
}

// body.move, as she has it.
{
  const bodies = spots().map(({ x, z }) => {
    const b = new CharacterBody(physics, { radius: 0.5, height: 1.2 }, 'lab');
    b.place(x, terrainHeight(x, z) + 0.01, z);
    return b;
  });
  time('body.move', (i, f) => {
    const b = bodies[i]!;
    const a = f * 0.01 + i;
    b.velocity.set(Math.sin(a) * 2.5, 0, Math.cos(a) * 2.5);
    b.move(DT);
  });
  for (const b of bodies) b.dispose();
}

function rawSweep(label: string, shape: 'capsule' | 'ball', predicate?: (c: InstanceType<typeof R.Collider>) => boolean, groups?: number): void {
  const controller = physics.world.createCharacterController(0.01);
  controller.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
  controller.enableAutostep(BUILDING_STEP_UP + 0.01, 0.2, true);
  controller.enableSnapToGround(0.3);
  controller.setSlideEnabled(true);
  const colliders = spots().map(({ x, z }) => {
    const desc = shape === 'ball' ? R.ColliderDesc.ball(0.5) : R.ColliderDesc.capsule(0.1, 0.5);
    const c = physics.world.createCollider(desc.setTranslation(x, terrainHeight(x, z) + 0.61, z));
    return c;
  });
  physics.stepWorld();
  time(label, (i, f) => {
    const c = colliders[i]!;
    const a = f * 0.01 + i;
    const v = { x: Math.sin(a) * 2.5 * DT, y: -0.3 * DT, z: Math.cos(a) * 2.5 * DT };
    controller.computeColliderMovement(c, v, R.QueryFilterFlags.EXCLUDE_SENSORS, groups, predicate);
    const m = controller.computedMovement();
    const p = c.translation();
    c.setTranslation({ x: p.x + m.x, y: p.y + m.y, z: p.z + m.z });
  });
  for (const c of colliders) physics.world.removeCollider(c, false);
  physics.world.removeCharacterController(controller);
}
rawSweep('sweep only', 'capsule');
rawSweep('sweep, ball', 'ball');
const g = ground as InstanceType<typeof R.Collider> | null;
if (g) rawSweep('sweep, past ground (pred)', 'capsule', (c) => c.handle !== g.handle);

// One ray down.
{
  const at = spots();
  time('ground ray', (i) => {
    const { x, z } = at[i]!;
    physics.groundBelow(x, terrainHeight(x, z) + 1, z, 3);
  });
  time('standsClear', (i) => {
    const { x, z } = at[i]!;
    physics.standsClear({ radius: 0.5, height: 1.2 }, x, terrainHeight(x, z) + 0.02, z);
  });
  time('standsClear past ground', (i) => {
    const { x, z } = at[i]!;
    physics.standsClear({ radius: 0.5, height: 1.2 }, x, terrainHeight(x, z) + 0.02, z, { exclude: g });
  });
  time('floorBelow', (i) => {
    const { x, z } = at[i]!;
    physics.floorBelow({ radius: 0.5, height: 1.2 }, x, terrainHeight(x, z) + 0.6, z, 1.2);
  });
}
if (g) {
  const tri = (g as InstanceType<typeof R.Collider>).shape as unknown as { indices: Uint32Array; vertices: Float32Array };
  console.log(`ground: ${tri.indices.length / 3} triangles, ${tri.vertices.length / 3} vertices`);
}
