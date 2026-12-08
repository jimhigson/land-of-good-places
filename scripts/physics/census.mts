/**
 * Census of the drawn park: meshes, instanced meshes and triangles per space,
 * to size "colliders from drawn meshes".
 */
import '../headless-canvas.mjs';
import { buildHeadlessPark } from '../park-harness.mts';
import { InstancedMesh, Mesh, SkinnedMesh, Vector3, type Object3D } from 'three';
import { spaceAt } from '../../src/world/spaces.ts';

const park = buildHeadlessPark();
park.scene.updateMatrixWorld(true);
const per = new Map<string, { meshes: number; instanced: number; instances: number; tris: number; instTris: number; skinned: number }>();
const v = new Vector3();
let total = 0;
park.scene.traverse((o: Object3D) => {
  if (!(o instanceof Mesh)) return;
  const g = o.geometry;
  const pos = g.getAttribute('position');
  if (!pos) return;
  const tris = (g.index ? g.index.count : pos.count) / 3;
  o.getWorldPosition(v);
  const s = Number.isFinite(v.x) ? spaceAt(v.x, v.z) : 'nan';
  const e = per.get(s) ?? { meshes: 0, instanced: 0, instances: 0, tris: 0, instTris: 0, skinned: 0 };
  if (o instanceof InstancedMesh) {
    e.instanced += 1;
    e.instances += o.count;
    e.instTris += tris * o.count;
  } else if (o instanceof SkinnedMesh) {
    e.skinned += 1;
  } else {
    e.meshes += 1;
    e.tris += tris;
  }
  total += 1;
  per.set(s, e);
});
console.log('build ms', park.buildMs.toFixed(0), 'total mesh objects', total);
for (const [s, e] of [...per].sort((a, b) => b[1].tris - a[1].tris)) console.log(s.padEnd(22), JSON.stringify(e));
