/**
 * **Does the live game's static batching take drawn meshes away before their
 * solids are built?** (#891, the rooms slice's finding for `Game.ts`.)
 *
 * `Game` builds the `World`, then `freezeParkStatics` and `batchParkStatics`,
 * and only steps the physics world (which builds every pending solid) later.
 * Batching detaches merged meshes from their parents. This builds the park
 * twice in one process — `--order=game` (freeze, batch, then flush: what
 * `Game` does today) or `--order=flush-first` (flush, then freeze and batch) —
 * and prints, for each of the rooms slice's outside solids, its collider's
 * box in world metres, and anything unbuildable. Compare the two runs.
 */
import '../headless-canvas.mjs';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { batchParkStatics, freezeParkStatics } from '../../src/world/parkStatics.ts';

const ORDER = process.argv.find((a) => a.startsWith('--order='))?.split('=')[1] ?? 'game';
const park = quietly(() => buildHeadlessPark());
const w = park.world;
const physics = w.physics;
const pendingBefore = (physics as unknown as { pending: unknown[] }).pending.length;
if (ORDER === 'flush-first') physics.flush();
const frozen = freezeParkStatics(w);
const batched = batchParkStatics(w);
physics.flush();
console.log(`order ${ORDER}: ${pendingBefore} solids pending after new World; frozen ${frozen.frozen}; batch areas ${batched.length}`);
const R = physics.R;
const watch = new Set(['reptile house', 'library', 'library skirt', 'arcade']);
physics.world.forEachCollider((c) => {
  const info = physics.infoOf(c);
  if (!info || !watch.has(info.what)) return;
  // A trimesh's vertices are world metres (its collider sits at the origin): their box is where it is.
  const shape = c.shape as unknown as { vertices: Float32Array; indices: Uint32Array };
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < shape.vertices.length; i += 3) {
    for (let k = 0; k < 3; k += 1) {
      min[k] = Math.min(min[k]!, shape.vertices[i + k]!);
      max[k] = Math.max(max[k]!, shape.vertices[i + k]!);
    }
  }
  const f = (v: number[]): string => v.map((n) => n.toFixed(2)).join(', ');
  console.log(`  ${info.owner}: ${info.what}: ${c.shape.type === R.ShapeType.TriMesh ? `${shape.indices.length / 3} triangles` : `shape ${c.shape.type}`}, box (${f(min)})..(${f(max)})`);
});
console.log(`  unbuildable: ${physics.unbuildable.length ? physics.unbuildable.join('; ') : 'none'}`);
