/**
 * The park's physics world, built from seed 5's real park: how many solids,
 * how long they took, which drawings had no volume.
 */
import '../headless-canvas.mjs';
import { buildHeadlessPark } from '../park-harness.mts';

const park = buildHeadlessPark();
const physics = park.world.physics;
const started = performance.now();
physics.flush();
const ms = performance.now() - started;
const byWhat = new Map<string, number>();
physics.world.forEachCollider((c) => {
  const info = physics.infoOf(c);
  const key = info ? `${info.owner}: ${info.what}` : '(unlabelled)';
  byWhat.set(key, (byWhat.get(key) ?? 0) + 1);
});
console.log(`park built in ${park.buildMs.toFixed(0)} ms; ${physics.colliderCount} colliders built in ${ms.toFixed(0)} ms`);
for (const [k, n] of [...byWhat].sort((a, b) => b[1] - a[1])) console.log(String(n).padStart(6), k);
if (physics.unbuildable.length) console.log('unbuildable:', physics.unbuildable);
