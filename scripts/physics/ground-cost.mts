/**
 * **What asking about the ground costs** (#891, step 4): the park's ground
 * (seed 5) copied into a world of its own, and one body's question timed
 * against it, against a plane, and against the ground cut into tiles.
 */
import '../headless-canvas.mjs';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { terrainHeight } from '../../src/world/terrain.ts';

const park = quietly(() => buildHeadlessPark());
const physics = park.world.physics;
physics.flush();
const R = physics.R;
let shape: { vertices: Float32Array; indices: Uint32Array } | null = null;
physics.world.forEachCollider((c) => {
  if (physics.infoOf(c)?.what === 'ground') shape = c.shape as unknown as { vertices: Float32Array; indices: Uint32Array };
});
if (!shape) throw new Error('no ground');
const { vertices, indices } = shape as { vertices: Float32Array; indices: Uint32Array };
let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, minY = Infinity, maxY = -Infinity;
for (let i = 0; i < vertices.length; i += 3) {
  minX = Math.min(minX, vertices[i]!); maxX = Math.max(maxX, vertices[i]!);
  minY = Math.min(minY, vertices[i + 1]!); maxY = Math.max(maxY, vertices[i + 1]!);
  minZ = Math.min(minZ, vertices[i + 2]!); maxZ = Math.max(maxZ, vertices[i + 2]!);
}
// Triangle sizes.
const areas: number[] = [];
for (let t = 0; t < indices.length; t += 3) {
  const a = indices[t]! * 3, b = indices[t + 1]! * 3, c = indices[t + 2]! * 3;
  const ux = vertices[b]! - vertices[a]!, uy = vertices[b + 1]! - vertices[a + 1]!, uz = vertices[b + 2]! - vertices[a + 2]!;
  const vx = vertices[c]! - vertices[a]!, vy = vertices[c + 1]! - vertices[a + 1]!, vz = vertices[c + 2]! - vertices[a + 2]!;
  const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
  areas.push(Math.hypot(cx, cy, cz) / 2);
}
areas.sort((a, b) => a - b);
console.log(`ground: ${indices.length / 3} tris, x ${minX.toFixed(0)}..${maxX.toFixed(0)} y ${minY.toFixed(1)}..${maxY.toFixed(1)} z ${minZ.toFixed(0)}..${maxZ.toFixed(0)}; tri area median ${areas[areas.length >> 1]!.toFixed(2)} p99 ${areas[Math.floor(areas.length * 0.99)]!.toFixed(1)} max ${areas[areas.length - 1]!.toFixed(0)} m²`);

function bench(label: string, world: InstanceType<typeof R.World>): void {
  const capsule = new R.Capsule(0.1, 0.5);
  const q = { x: 0, y: 0, z: 0, w: 1 };
  const pts: [number, number][] = [];
  for (let i = 0; i < 400; i += 1) pts.push([((i * 37) % 80) - 40, ((i * 53) % 80) - 40]);
  let hits = 0;
  const go = (): number => {
    const t0 = performance.now();
    for (const [x, z] of pts) {
      world.intersectionsWithShape({ x, y: terrainHeight(x, z) + 0.62, z }, q, capsule, () => { hits += 1; return false; });
    }
    return ((performance.now() - t0) / pts.length) * 1000;
  };
  go();
  const isect = go();
  const rayGo = (): number => {
    const t0 = performance.now();
    for (const [x, z] of pts) world.castRay(new R.Ray({ x, y: 50, z }, { x: 0, y: -1, z: 0 }), 100, true);
    return ((performance.now() - t0) / pts.length) * 1000;
  };
  rayGo();
  const ray = rayGo();
  const castGo = (): number => {
    const t0 = performance.now();
    for (const [x, z] of pts) world.castShape({ x, y: terrainHeight(x, z) + 1.2, z }, q, { x: 0, y: -1, z: 0 }, capsule, 0, 2, true);
    return ((performance.now() - t0) / pts.length) * 1000;
  };
  castGo();
  const cast = castGo();
  console.log(`${label.padEnd(24)} touch ${isect.toFixed(1)} µs, cast down ${cast.toFixed(1)} µs, ray ${ray.toFixed(1)} µs`);
}

{
  const w = new R.World({ x: 0, y: 0, z: 0 });
  w.createCollider(R.ColliderDesc.trimesh(vertices, indices));
  w.step();
  bench('ground trimesh', w);
  w.free();
}
for (const flags of [R.TriMeshFlags.ORIENTED, R.TriMeshFlags.MERGE_DUPLICATE_VERTICES, R.TriMeshFlags.DELETE_DEGENERATE_TRIANGLES | R.TriMeshFlags.DELETE_DUPLICATE_TRIANGLES | R.TriMeshFlags.MERGE_DUPLICATE_VERTICES]) {
  const w = new R.World({ x: 0, y: 0, z: 0 });
  w.createCollider(R.ColliderDesc.trimesh(vertices, indices, flags));
  w.step();
  bench(`ground flags ${flags}`, w);
  w.free();
}
{
  const w = new R.World({ x: 0, y: 0, z: 0 });
  w.createCollider(R.ColliderDesc.cuboid(200, 0.5, 200).setTranslation(0, -0.5, 0));
  w.step();
  bench('plane box', w);
  w.free();
}
// The ground cut into 8 m tiles, one collider each.
for (const tile of [8, 16, 32]) {
  const w = new R.World({ x: 0, y: 0, z: 0 });
  const buckets = new Map<string, number[]>();
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t]! * 3;
    const key = `${Math.floor(vertices[a]! / tile)},${Math.floor(vertices[a + 2]! / tile)}`;
    let list = buckets.get(key);
    if (!list) buckets.set(key, (list = []));
    list.push(indices[t]!, indices[t + 1]!, indices[t + 2]!);
  }
  for (const list of buckets.values()) {
    const map = new Map<number, number>();
    const vs: number[] = [];
    const is: number[] = [];
    for (const v of list) {
      let n = map.get(v);
      if (n === undefined) { n = vs.length / 3; map.set(v, n); vs.push(vertices[v * 3]!, vertices[v * 3 + 1]!, vertices[v * 3 + 2]!); }
      is.push(n);
    }
    w.createCollider(R.ColliderDesc.trimesh(new Float32Array(vs), new Uint32Array(is)));
  }
  w.step();
  bench(`ground in ${tile} m tiles (${buckets.size})`, w);
  w.free();
}
