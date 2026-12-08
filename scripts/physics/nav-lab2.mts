/**
 * **Lab (#891, route map): where the cost of a physics-built lattice is.**
 *
 * Seed `LGP_SEED` (default canonical). Prints:
 * - today's `playerNavGrid.layNow` (best of 3), the yardstick;
 * - a census of the physics world's colliders: shape, body type, sensors;
 * - how many park cells lie within a body's reach of any collider but the
 *   ground (each collider's own world box, from its own shape), i.e. how many
 *   cells need an exact body question — the rest are open ground, whose one
 *   level is the ground mesh's own triangle under the cell centre.
 */
import '../headless-canvas.mjs';
import { Quaternion, Vector3 } from 'three';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { playerNavGrid } from '../../src/world/playerLattice.ts';
import { PLAYER_RADIUS } from '../../src/core/constants.ts';
import { PARK_BOUNDARY } from '../../src/world/boundary.ts';

const park = quietly(() => buildHeadlessPark());
const { world } = park;
world.npcs.dispose();
const physics = world.physics;
physics.flush();
const raw = physics as unknown as { world: any; R: any };
const R = raw.R;
const CELL = 0.5;

// ------------------------------------------------------------------ today
const sample = (x: number, z: number, y: number): number => world.building.surfaces.sample(x, z, y);
let oldMs = Infinity;
const rounds: number[] = [];
for (let round = 0; round < 3; round += 1) {
  const grid = playerNavGrid(world);
  const t = performance.now();
  grid.layNow(sample);
  rounds.push(performance.now() - t);
  oldMs = Math.min(oldMs, performance.now() - t);
}
console.log(`today: rounds ${rounds.map((r) => r.toFixed(0)).join(', ')} ms`);
console.log(`today: playerNavGrid.layNow best of 3: ${oldMs.toFixed(0)} ms`);

// ------------------------------------------------------------------ census
const census = new Map<string, number>();
const boxes: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number; what: string }[] = [];
const q = new Quaternion();
const v = new Vector3();
const t0 = performance.now();
raw.world.forEachCollider((c: any) => {
  const parent = c.parent();
  const bodyType = parent ? parent.bodyType() : -1;
  const info = physics.infoOf(c);
  const key = `shape ${c.shapeType()} body ${bodyType} sensor ${c.isSensor() ? 1 : 0}`;
  census.set(key, (census.get(key) ?? 0) + 1);
  if (info?.what === 'ground') return;
  if (bodyType === 0 || bodyType === 2 || bodyType === 3) return; // dynamic / kinematic movers
  const groups = c.collisionGroups() >>> 16;
  if ((groups & 0xffff) === 0x0001) return; // people
  const t = c.translation();
  const r = c.rotation();
  q.set(r.x, r.y, r.z, r.w);
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  const take = (x: number, y: number, z: number): void => {
    v.set(x, y, z).applyQuaternion(q);
    minX = Math.min(minX, v.x + t.x); maxX = Math.max(maxX, v.x + t.x);
    minY = Math.min(minY, v.y + t.y); maxY = Math.max(maxY, v.y + t.y);
    minZ = Math.min(minZ, v.z + t.z); maxZ = Math.max(maxZ, v.z + t.z);
  };
  const box = (hx: number, hy: number, hz: number): void => {
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) take(sx * hx, sy * hy, sz * hz);
  };
  const type = c.shapeType();
  if (type === 0) box(c.radius(), c.radius(), c.radius());
  else if (type === 1 || type === 12) {
    const h = c.halfExtents();
    const rr = type === 12 ? c.roundRadius() : 0;
    box(h.x + rr, h.y + rr, h.z + rr);
  } else if (type === 2) box(c.radius(), c.halfHeight() + c.radius(), c.radius());
  else if (type === 10 || type === 11 || type === 14 || type === 15) box(c.radius(), c.halfHeight(), c.radius());
  else if (type === 6 || type === 9 || type === 16 || type === 4) {
    const vs: Float32Array = c.vertices();
    for (let i = 0; i < vs.length; i += 3) take(vs[i]!, vs[i + 1]!, vs[i + 2]!);
  } else {
    console.log(`unhandled shape ${type} (${info?.what})`);
    return;
  }
  boxes.push({ minX, maxX, minY, maxY, minZ, maxZ, what: `${info?.owner}:${info?.what}` });
});
const censusMs = performance.now() - t0;
console.log(`census (${censusMs.toFixed(0)} ms, ${boxes.length} static boxes):`);
for (const [key, n] of [...census].sort((a, b) => b[1] - a[1])) console.log(`  ${key}: ${n}`);

// ------------------------------------------------------------------ near cells
const { minX, maxX, minZ, maxZ } = PARK_BOUNDARY.extent;
const nx = Math.ceil((maxX - minX) / CELL);
const nz = Math.ceil((maxZ - minZ) / CELL);
const near = new Uint8Array(nx * nz);
const reach = PLAYER_RADIUS + CELL / 2;
const big: { what: string; cells: number }[] = [];
for (const b of boxes) {
  const fx = Math.max(0, Math.floor((b.minX - reach - minX) / CELL));
  const tx = Math.min(nx - 1, Math.ceil((b.maxX + reach - minX) / CELL));
  const fz = Math.max(0, Math.floor((b.minZ - reach - minZ) / CELL));
  const tz = Math.min(nz - 1, Math.ceil((b.maxZ + reach - minZ) / CELL));
  if (tx < fx || tz < fz) continue;
  big.push({ what: b.what, cells: (tx - fx + 1) * (tz - fz + 1) });
  for (let iz = fz; iz <= tz; iz += 1) near.fill(1, iz * nx + fx, iz * nx + tx + 1);
}
let inside = 0;
let nearInside = 0;
for (let iz = 0; iz < nz; iz += 1) {
  for (let ix = 0; ix < nx; ix += 1) {
    if (!PARK_BOUNDARY.contains(minX + (ix + 0.5) * CELL, minZ + (iz + 0.5) * CELL)) continue;
    inside += 1;
    if (near[iz * nx + ix] === 1) nearInside += 1;
  }
}
console.log(`park cells inside: ${inside}; within reach of a static non-ground collider's box: ${nearInside} (${((100 * nearInside) / inside).toFixed(1)}%)`);
big.sort((a, b) => b.cells - a.cells);
console.log('biggest boxes (cells):');
for (const b of big.slice(0, 25)) console.log(`  ${b.cells}  ${b.what}`);

// ------------------------------------------------------------------ triangles
{
  let cuboids = 0, hulls = 0, hullTris = 0, meshTris = 0, groundTris = 0, bigSolids = 0;
  const meshes: { what: string; tris: number }[] = [];
  const sizes: number[] = [];
  raw.world.forEachCollider((c: any) => {
    const parent = c.parent();
    if (parent && parent.bodyType() !== 1) return;
    if (((c.collisionGroups() >>> 16) & 0xffff) === 0x0001) return;
    const info = physics.infoOf(c);
    const type = c.shapeType();
    if (type === 1) {
      cuboids += 1;
      const h = c.halfExtents();
      const size = 2 * Math.max(h.x, h.y, h.z);
      sizes.push(size);
      if (size > 6) bigSolids += 1;
    } else if (type === 9) {
      hulls += 1;
      const idx = c.indices();
      hullTris += idx ? idx.length / 3 : 0;
      const vs: Float32Array = c.vertices();
      let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < vs.length; i += 3) for (let k = 0; k < 3; k += 1) { lo[k] = Math.min(lo[k]!, vs[i + k]!); hi[k] = Math.max(hi[k]!, vs[i + k]!); }
      const size = Math.max(hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!);
      sizes.push(size);
      if (size > 6) { bigSolids += 1; console.log(`  big hull ${size.toFixed(1)} m: ${info?.owner}:${info?.what}`); }
    } else if (type === 6) {
      const n = c.indices().length / 3;
      if (info?.what === 'ground') groundTris += n;
      else { meshTris += n; meshes.push({ what: `${info?.owner}:${info?.what}`, tris: n }); }
    }
  });
  sizes.sort((a, b) => a - b);
  console.log(`cuboids ${cuboids}; hulls ${hulls} (${hullTris} faces); mesh tris ${meshTris} (+ ground ${groundTris}); solids over 6 m: ${bigSolids}`);
  console.log(`solid size p50 ${sizes[Math.floor(sizes.length / 2)]?.toFixed(2)} p90 ${sizes[Math.floor(sizes.length * 0.9)]?.toFixed(2)} max ${sizes[sizes.length - 1]?.toFixed(2)}`);
  meshes.sort((a, b) => b.tris - a.tris);
  for (const m of meshes.slice(0, 30)) console.log(`  ${m.tris} tris ${m.what}`);
}

// ------------------------------------------------------------------ pair counts in the park lattice
{
  const ext = PARK_BOUNDARY.extent;
  const pad = PLAYER_RADIUS + CELL;
  const inPark = (x0: number, z0: number, x1: number, z1: number): boolean =>
    x1 >= ext.minX - pad && x0 <= ext.maxX + pad && z1 >= ext.minZ - pad && z0 <= ext.maxZ + pad;
  const cellsOf = (x0: number, z0: number, x1: number, z1: number): number =>
    (Math.floor((x1 - x0 + 2 * PLAYER_RADIUS) / CELL) + 1) * (Math.floor((z1 - z0 + 2 * PLAYER_RADIUS) / CELL) + 1);
  let solids = 0, solidPairs = 0, tris = 0, triPairs = 0, floorTris = 0;
  const q2 = new Quaternion();
  const w = new Vector3();
  raw.world.forEachCollider((c: any) => {
    const parent = c.parent();
    if (parent && parent.bodyType() !== 1) return;
    if (((c.collisionGroups() >>> 16) & 0xffff) === 0x0001) return;
    const info = physics.infoOf(c);
    if (info?.what === 'ground') return;
    const type = c.shapeType();
    const t = c.translation();
    const r = c.rotation();
    q2.set(r.x, r.y, r.z, r.w);
    if (type === 6) {
      const vs: Float32Array = c.vertices();
      const ix: Uint32Array = c.indices();
      for (let i = 0; i < ix.length; i += 3) {
        let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
        let ny = 0;
        const p: Vector3[] = [];
        for (let k = 0; k < 3; k += 1) {
          const j = ix[i + k]! * 3;
          w.set(vs[j]!, vs[j + 1]!, vs[j + 2]!).applyQuaternion(q2).add(t as Vector3);
          p.push(w.clone());
          x0 = Math.min(x0, w.x); x1 = Math.max(x1, w.x); z0 = Math.min(z0, w.z); z1 = Math.max(z1, w.z);
        }
        if (!inPark(x0, z0, x1, z1)) continue;
        const n = new Vector3().subVectors(p[1]!, p[0]!).cross(new Vector3().subVectors(p[2]!, p[0]!)).normalize();
        ny = n.y;
        tris += 1;
        if (Math.abs(ny) > 0.64) floorTris += 1;
        triPairs += cellsOf(x0, z0, x1, z1);
      }
    } else {
      const b = boxes.find(() => false); // placeholder
      void b;
    }
  });
  for (const b of boxes) {
    if (!inPark(b.minX, b.minZ, b.maxX, b.maxZ)) continue;
    solids += 1;
    solidPairs += cellsOf(b.minX, b.minZ, b.maxX, b.maxZ);
  }
  console.log(`park space: ${solids} solids/meshes by box (${solidPairs} cell pairs by fattened box); ${tris} mesh triangles (${floorTris} flat-ish), ${triPairs} triangle-cell pairs by fattened box`);
}
