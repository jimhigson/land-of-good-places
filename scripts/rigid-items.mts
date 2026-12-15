/**
 * **Which outdoor things are built flat and placed rigid — and how far each
 * reaches from its own origin.** A list, read off the built park's scene graph.
 *
 * An *item* is a node stood on the sphere at its own origin (its up is the
 * planet's radial there) whose parent is not stood at the same place — what
 * `standOnSphere`, `standInPlot`, `placeOnSphere` and the building frames all
 * make. Everything under it that is not itself re-stood is rigid with it, so
 * its drawn vertices, in the item's own frame, give its flat reach `d`, and a
 * flat item misses the ground at its edge by `d² / 2R`.
 *
 * Instances of an `InstancedMesh` that are each stood on the sphere are pieces
 * of their own (trees, lamps, posts): placed per piece.
 *
 * Meshes with no stood ancestor are drawn in world coordinates (ground, paths,
 * rails): listed separately with their extent, for the code to say whether
 * they follow the sphere.
 *
 *   LGP_SEED=2 node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/rigid-items.mts
 */
import './headless-canvas.mjs';
import { InstancedMesh, Matrix4, Mesh, Object3D, Quaternion, Vector3 } from 'three';
import { buildHeadlessPark } from './park-harness.mts';
import { GROUND_SPHERE_RADIUS } from '../src/core/constants.ts';
import { isOutdoors } from '../src/world/up.ts';

const R = GROUND_SPHERE_RADIUS;
const CUTOFF_SAG = 0.01;
/** d at which d²/2R reaches the cutoff. */
const CUTOFF_D = Math.sqrt(2 * R * CUTOFF_SAG);
const STOOD_RAD = 1e-3;

const park = buildHeadlessPark();
const scene = park.scene;
scene.updateMatrixWorld(true);

const _p = new Vector3();
const _q = new Quaternion();
const _s = new Vector3();
const _up = new Vector3();
const _radial = new Vector3();

function upOf(m: Matrix4, target: Vector3): Vector3 {
  return target.setFromMatrixColumn(m, 1).normalize();
}
function radialAt(p: Vector3, target: Vector3): Vector3 {
  return target.set(p.x, p.y + R, p.z).normalize();
}
function stoodAt(m: Matrix4): boolean {
  _p.setFromMatrixPosition(m);
  upOf(m, _up);
  radialAt(_p, _radial);
  return _up.angleTo(_radial) < STOOD_RAD;
}
function visibleChain(o: Object3D): boolean {
  for (let n: Object3D | null = o; n; n = n.parent) if (!n.visible) return false;
  return true;
}
function isIdentity(o: Object3D): boolean {
  return o.position.lengthSq() < 1e-12 && Math.abs(o.quaternion.w) > 1 - 1e-12 && Math.abs(o.scale.x - 1) < 1e-9;
}
function pathOf(o: Object3D): string {
  const names: string[] = [];
  for (let n: Object3D | null = o; n && n !== scene; n = n.parent) if (n.name) names.unshift(n.name);
  return names.slice(-4).join(' / ') || `(unnamed ${o.type})`;
}

/** Is `o` an item root? Stood at its own origin, with a non-identity placement, and not rigid with a stood parent at the same place. */
function isItemRoot(o: Object3D): boolean {
  if (o === scene || isIdentity(o)) return false;
  if (!stoodAt(o.matrixWorld)) return false;
  const parent = o.parent;
  if (!parent || parent === scene) return true;
  // Rigid with a parent that is itself stood nearby — part of the parent's item.
  const pu = upOf(parent.matrixWorld, new Vector3());
  const ou = upOf(o.matrixWorld, new Vector3());
  // Rigid with its parent unless it was turned onto a different up.
  return pu.angleTo(ou) > 1e-5;
}

interface Item {
  readonly root: Object3D;
  readonly path: string;
  reach: number;
  meshes: number;
  far: string;
}

const items: Item[] = [];
const pieceItems = new Map<string, { count: number; reach: number }>();
const worldMeshes: { path: string; reach: number; tris: number }[] = [];

const inv = new Matrix4();
const local = new Matrix4();
const inst = new Matrix4();
const v = new Vector3();

/** Max horizontal vertex distance, in the frame `invRoot`, of `geometry` drawn by `m`. */
function reachOf(mesh: Mesh, toRoot: Matrix4): number {
  const pos = mesh.geometry.getAttribute('position');
  if (!pos) return 0;
  const stride = Math.max(1, Math.floor(pos.count / 4000));
  let best = 0;
  for (let i = 0; i < pos.count; i += stride) {
    v.fromBufferAttribute(pos, i).applyMatrix4(toRoot);
    best = Math.max(best, Math.hypot(v.x, v.z));
  }
  return best;
}

function walkItem(item: Item, node: Object3D): void {
  for (const child of node.children) {
    if (!child.visible) continue;
    if (isItemRoot(child)) continue; // its own item
    if (child instanceof InstancedMesh) {
      for (let i = 0; i < child.count; i += 1) {
        child.getMatrixAt(i, inst);
        const world = new Matrix4().multiplyMatrices(child.matrixWorld, inst);
        const wp = new Vector3().setFromMatrixPosition(world);
        const rp = new Vector3().setFromMatrixPosition(item.root.matrixWorld);
        const reStood = stoodAt(world) && upOf(world, new Vector3()).angleTo(upOf(item.root.matrixWorld, new Vector3())) > 1e-5 && wp.distanceTo(rp) > 0.5;
        if (reStood) {
          const key = pathOf(child);
          world.decompose(_p, _q, _s);
          const r = reachOf(child, new Matrix4().makeScale(_s.x, _s.y, _s.z)); // own frame
          const prev = pieceItems.get(key) ?? { count: 0, reach: 0 };
          pieceItems.set(key, { count: prev.count + 1, reach: Math.max(prev.reach, r) });
          continue;
        }
        local.multiplyMatrices(inv, world);
        const r = reachOf(child, local);
        if (r > item.reach) { item.reach = r; item.far = pathOf(child); }
        item.meshes += 1;
      }
    } else if (child instanceof Mesh) {
      local.multiplyMatrices(inv, child.matrixWorld);
      const r = reachOf(child, local);
      if (r > item.reach) { item.reach = r; item.far = pathOf(child); }
      item.meshes += 1;
    }
    walkItem(item, child);
  }
}

// Items.
scene.traverse((o) => {
  if (!visibleChain(o)) return;
  _p.setFromMatrixPosition(o.matrixWorld);
  if (!isOutdoors(_p.x, _p.z)) return;
  if (!isItemRoot(o)) return;
  const item: Item = { root: o, path: pathOf(o), reach: 0, meshes: 0, far: '' };
  inv.copy(o.matrixWorld).invert();
  if (o instanceof Mesh && !(o instanceof InstancedMesh)) {
    local.identity();
    const r = reachOf(o, local);
    item.reach = r; item.far = pathOf(o); item.meshes = 1;
  }
  walkItem(item, o);
  if (item.meshes > 0) items.push(item);
});

// World-drawn meshes: no item root above them.
scene.traverse((o) => {
  if (!(o instanceof Mesh) || !visibleChain(o)) return;
  for (let n: Object3D | null = o; n && n !== scene; n = n.parent) if (isItemRoot(n)) return;
  if (o instanceof InstancedMesh) {
    // per-instance: each instance either stood (a piece) or not
    for (let i = 0; i < o.count; i += 1) {
      o.getMatrixAt(i, inst);
      const world = new Matrix4().multiplyMatrices(o.matrixWorld, inst);
      _p.setFromMatrixPosition(world);
      if (!isOutdoors(_p.x, _p.z)) continue;
      const key = pathOf(o);
      world.decompose(_p, _q, _s);
      const r = reachOf(o, new Matrix4().makeScale(_s.x, _s.y, _s.z));
      _p.setFromMatrixPosition(world);
      const stood = stoodAt(world);
      const prev = pieceItems.get(`${key}${stood ? '' : ' (NOT stood)'}`) ?? { count: 0, reach: 0 };
      pieceItems.set(`${key}${stood ? '' : ' (NOT stood)'}`, { count: prev.count + 1, reach: Math.max(prev.reach, r) });
    }
    return;
  }
  o.geometry.computeBoundingSphere();
  const c = o.geometry.boundingSphere!.center.clone().applyMatrix4(o.matrixWorld);
  if (!isOutdoors(c.x, c.z)) return;
  // reach about its own bounding centre, horizontally in world frame
  const pos = o.geometry.getAttribute('position');
  let best = 0;
  const stride = Math.max(1, Math.floor(pos.count / 4000));
  for (let i = 0; i < pos.count; i += stride) {
    v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
    best = Math.max(best, Math.hypot(v.x - c.x, v.z - c.z));
  }
  worldMeshes.push({ path: pathOf(o), reach: best, tris: (o.geometry.index?.count ?? pos.count) / 3 });
});

const sag = (d: number): string => `${((d * d) / (2 * R) * 100).toFixed(1)} cm`;
console.log(`R = ${R} m; 1 cm sag cutoff d = ${CUTOFF_D.toFixed(2)} m`);
items.sort((a, b) => b.reach - a.reach);
const over = items.filter((i) => i.reach >= CUTOFF_D);
console.log(`\n== rigid items: ${items.length}, over cutoff: ${over.length}, under: ${items.length - over.length}`);
for (const i of over) {
  console.log(`${i.reach.toFixed(2).padStart(7)} m  sag ${sag(i.reach).padStart(8)}  ${i.path}   [${i.meshes} parts; furthest: ${i.far}]`);
}
console.log('\n== per-piece instanced (each instance stood on its own):');
for (const [k, p] of [...pieceItems].sort((a, b) => b[1].reach - a[1].reach)) {
  console.log(`${p.reach.toFixed(2).padStart(7)} m  sag ${sag(p.reach).padStart(8)}  x${p.count}  ${k}`);
}
console.log('\n== world-drawn meshes (no stood root), reach about own centre:');
for (const w of worldMeshes.sort((a, b) => b.reach - a.reach)) {
  if (w.reach < CUTOFF_D) continue;
  console.log(`${w.reach.toFixed(2).padStart(7)} m  ${w.path}  (${Math.round(w.tris)} tris)`);
}
console.log(`world-drawn under cutoff: ${worldMeshes.filter((w) => w.reach < CUTOFF_D).length}`);
process.exit(0);
