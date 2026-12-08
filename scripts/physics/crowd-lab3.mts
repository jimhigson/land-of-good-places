/**
 * **What a crowd body's quick move costs** (#891, step 4), seed 5: the
 * questions a child walking open ground could ask instead of a sweep, timed
 * at 400 spots on the park's ground. µs a question.
 */
import '../headless-canvas.mjs';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { terrainHeight } from '../../src/world/terrain.ts';
import { upFor } from '../../src/world/up.ts';
import { Quaternion, Vector3 } from 'three';

const park = quietly(() => buildHeadlessPark());
const physics = park.world.physics;
physics.flush();
const R = physics.R;
let ground: InstanceType<typeof R.Collider> | null = null;
physics.world.forEachCollider((c) => { if (physics.infoOf(c)?.what === 'ground') ground = c; });
const g = ground as unknown as InstanceType<typeof R.Collider>;
const pts: [number, number][] = [];
for (let i = 0; i < 400; i += 1) pts.push([((i * 37) % 90) - 45, ((i * 53) % 90) - 45]);
const shape = { radius: 0.5, height: 1.2 };
const capsule = new R.Capsule(0.1, 0.5);
const up = new Vector3();
const turn = new Quaternion();
const Y = new Vector3(0, 1, 0);
const ray = new R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
function time(label: string, f: (x: number, z: number) => void): void {
  for (const [x, z] of pts) f(x, z);
  const t0 = performance.now();
  for (let k = 0; k < 5; k += 1) for (const [x, z] of pts) f(x, z);
  console.log(`${label.padEnd(36)} ${(((performance.now() - t0) / (5 * pts.length)) * 1000).toFixed(2)} µs`);
}
time('groundBelow (Ray each time)', (x, z) => { physics.groundBelow(x, terrainHeight(x, z) + 0.6, z, 1.2); });
time('castRayAndGetNormal (reused Ray)', (x, z) => {
  upFor(x, 0, z, up);
  ray.origin = { x, y: terrainHeight(x, z) + 0.6, z };
  ray.dir = { x: -up.x, y: -up.y, z: -up.z };
  physics.world.castRayAndGetNormal(ray, 1.2, false, R.QueryFilterFlags.EXCLUDE_SENSORS);
});
const at = (x: number, z: number, lift: number) => {
  upFor(x, 0, z, up);
  turn.setFromUnitVectors(Y, up);
  const y = terrainHeight(x, z) + lift + 0.6;
  return { x: x + up.x * 0, y, z };
};
time('touch, all', (x, z) => { physics.world.intersectionsWithShape(at(x, z, 0.012), turn, capsule, () => false, R.QueryFilterFlags.EXCLUDE_SENSORS); });
time('touch, lifted 0.1', (x, z) => { physics.world.intersectionsWithShape(at(x, z, 0.1), turn, capsule, () => false, R.QueryFilterFlags.EXCLUDE_SENSORS); });
time('touch, past ground (exclude)', (x, z) => { physics.world.intersectionsWithShape(at(x, z, 0.012), turn, capsule, () => false, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, g); });
time('touch, past ground (predicate)', (x, z) => { physics.world.intersectionsWithShape(at(x, z, 0.012), turn, capsule, () => false, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, undefined, (c) => c.handle !== g.handle); });
time('standsClear', (x, z) => { physics.standsClear(shape, x, terrainHeight(x, z) + 0.012, z); });
