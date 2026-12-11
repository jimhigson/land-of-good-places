/**
 * **The live game batches the park's static meshes; its solids must not
 * notice** (#891). Builds the headless park as the game does, then runs the
 * game's own `batchParkStatics`, which takes each merged mesh out of the
 * group it was drawn in. Every solid must already be built, and in the same
 * place, before and after.
 *
 * Control: a solid asked for from one of the batched-away meshes after the
 * batching — what a builder whose solid waited for the first frame would
 * have got. It must come out wrong (nothing, or somewhere else).
 */
import '../headless-canvas.mjs';
import { Mesh, Vector3, type Object3D } from 'three';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { batchParkStatics } from '../../src/world/parkStatics.ts';
import { drawnPieces } from '../../src/physics/solids.ts';

const park = quietly(() => buildHeadlessPark());
const physics = park.world.physics;
const before = new Map<number, { x: number; y: number; z: number; what: string }>();
physics.world.forEachCollider((c) => {
  before.set(c.handle, { ...c.translation(), what: physics.infoOf(c)?.what ?? '?' });
});
// Every drawn mesh of the dodgems and the stalls, remembered where it is
// drawn, for the control: one the batching takes out of its group is used.
const drawn = new Map<Mesh, Vector3>();
const parentOf = new Map<Mesh, Object3D>();
for (const root of [park.world.anchorPlots.getGroup('dodgems'), park.world.stalls.group]) {
  root.updateWorldMatrix(true, true);
  root.traverse((o: Object3D) => {
    if (o instanceof Mesh && o.geometry.getAttribute('position')) {
      drawn.set(o, new Vector3().setFromMatrixPosition(o.matrixWorld));
      if (o.parent) parentOf.set(o, o.parent);
    }
  });
}
const groupPiecesBefore = new Map<Object3D, number>();
for (const parent of new Set(parentOf.values())) groupPiecesBefore.set(parent, drawnPieces(parent).length);
const counts = quietly(() => batchParkStatics(park.world));
physics.flush();
let moved = 0;
let missing = 0;
let after = 0;
physics.world.forEachCollider((c) => {
  after += 1;
  const was = before.get(c.handle);
  if (!was) return;
  const t = c.translation();
  // flat-ok: a 3-D distance a collider moved, not a height
  if (Math.hypot(t.x - was.x, t.y - was.y, t.z - was.z) > 1e-6) moved += 1;
});
for (const handle of before.keys()) if (!physics.world.getCollider(handle)) missing += 1;
console.log(`batched ${counts.length} areas; solids before ${before.size}, after ${after}; moved ${moved}, missing ${missing}`);

// Control.
const taken = [...drawn.keys()].filter((mesh) => mesh.parent === null);
const probe = taken.find((mesh) => drawn.get(mesh)!.length() > 5);
if (!probe) throw new Error(`control: the batching took no drawn mesh out of its group (${taken.length} taken)`);
const drawnAt = drawn.get(probe)!;
const control = physics.solid(probe, 'box', 'control');
physics.flush();
const where = control.collider?.translation();
const off = where ? Math.hypot(where.x - drawnAt.x, where.z - drawnAt.z) : Infinity;
console.log(`control: ${taken.length} drawn meshes were taken out of their groups; a solid from one ('${probe.name || 'unnamed'}') after the batching lands ${Number.isFinite(off) ? off.toFixed(2) + ' m' : 'nowhere'} from where it was drawn`);

// …and the one that bites: a group handed over whole, read after the batching.
let emptied = 0;
let shrunk = 0;
for (const [group, piecesBefore] of groupPiecesBefore) {
  const now = drawnPieces(group).length;
  if (now === 0 && piecesBefore > 0) emptied += 1;
  else if (now < piecesBefore) shrunk += 1;
}
console.log(`control: of ${groupPiecesBefore.size} groups the dodgems and stalls are drawn in, read after the batching ${emptied} have nothing left to build a solid from and ${shrunk} have lost part of it`);
