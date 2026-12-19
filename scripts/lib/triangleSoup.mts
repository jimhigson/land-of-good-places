/**
 * **The drawn scene as one bucket of world-space triangles** — for measuring
 * colliders against what is actually drawn, at the scale of a whole park.
 *
 * `drawnTops.mts` asks three.js's `Raycaster`, which tests every triangle of
 * every mesh whose bounding sphere the ray touches. A park-wide merged mesh
 * (a fence run, a path) has a bounding sphere the size of the park, so every
 * ray pays for all of it. Measuring every collider's top *and* sides on every
 * seed is a few hundred thousand rays a park, so this flattens the drawn scene
 * once into triangles bucketed on a 1 m plan grid and answers two questions
 * directly: everything a vertical line crosses, and the first thing a short
 * segment meets, in any direction.
 *
 * What counts as drawn is `drawnTops.mts`'s `drawnMeshName`, asked here, not
 * restated — plus one more rule of this soup's own: the terrain, which is the
 * ground every collider stands on, not part of any of them.
 *
 * A **skinned or morphed** mesh is read as drawn: every vertex through
 * `getVertexPosition`, which poses it by its bones (their world matrices,
 * which `updateMatrixWorld` has just refreshed) and its morph influences —
 * the same reader as `measuredTop.ts`'s `measureTop`. The first one in a park
 * was the Keeb-Kerb pet (#801): the glb figure, skinned, stood on a corridor
 * plinth and wandering the arcade. A mesh drawn other than by its geometry in
 * any other way (batched, or drawing only part of its geometry) would be read
 * wrongly and is refused outright, so the first such mesh is loud rather than
 * silently mismeasured.
 *
 * Normals are each triangle's own, from its world-space winding, with a
 * mirrored instance's winding put back; "up-facing" therefore means the
 * outside of a top, not the underside of a canopy.
 */
import { type BufferGeometry, type InstancedMesh, Matrix4, type Mesh, type Object3D, Vector3 } from 'three';
import { drawnMeshName } from './drawnTops.mts';
import { isOutlineMesh } from '../../src/art/style/materials.ts';

/**
 * Why `mesh` would be read wrongly, or `null`: what the soup reads is each
 * mesh's vertices as drawn — posed, if it is skinned or morphed
 * ({@link isPosed}) — through its world matrix, and these draw something else.
 */
function notRawGeometry(mesh: Mesh): string | null {
  const flags = mesh as unknown as { isBatchedMesh?: boolean };
  if (flags.isBatchedMesh) return 'a batched mesh (drawn as its instances, read here as one geometry)';
  const geometry: BufferGeometry = mesh.geometry;
  const index = geometry.getIndex();
  const total = index ? index.count : (geometry.getAttribute('position')?.count ?? 0);
  if (geometry.drawRange.start > 0 || geometry.drawRange.count < total) return `a mesh drawing ${geometry.drawRange.count} of its ${total} vertices from ${geometry.drawRange.start} (read here whole)`;
  return null;
}

/** Is `mesh` drawn other than as its stored positions — posed by bones or bent by morph targets? */
function isPosed(mesh: Mesh): boolean {
  return (mesh as unknown as { isSkinnedMesh?: boolean }).isSkinnedMesh === true || (mesh.geometry.morphAttributes['position']?.length ?? 0) > 0;
}

const CELL = 1;

/** One crossing of a vertical line: where, what, and which way the face looks. */
export interface ColumnHit {
  y: number;
  mesh: number;
  /** The face's unit normal's world `y`: 1 a level top, -1 an underside, 0 a wall. */
  ny: number;
  nx: number;
  nz: number;
}

export interface SegmentHit {
  /** Distance along the segment. */
  t: number;
  mesh: number;
  /** The face's unit normal dotted with the segment's direction: negative where the segment enters a solid, positive where it leaves one. */
  facing: number;
  /** The face's unit normal. */
  nx: number;
  ny: number;
  nz: number;
}

export interface TriangleSoup {
  readonly triangles: number;
  /** Each mesh's name path (`name<parent<grandparent`), by the index hits carry. */
  readonly names: readonly string[];
  /**
   * Each mesh itself, by the same index — names are not unique (every tile of
   * a `TiledInstances` keeps its mesh's name), so a solid's own drawing is
   * found by identity: {@link meshesOf}.
   */
  readonly objects: readonly Mesh[];
  /** Which instance of an instanced mesh each index is, by the same index; -1 for a mesh that is not instanced. */
  readonly instances: readonly number[];
  /**
   * Every index drawn by `object` or anything it holds — of instance
   * `instance` only, when given (an instanced mesh's one instance) — but its
   * ink outlines: the body as drawn, as `Physics` builds a solid from it
   * (`physics/solids.ts`'s `drawnPieces`). An inverted hull a few centimetres
   * fatter than the body, held against a collider of the body's own
   * triangles, read as the drawing standing out of it all round (the spooky
   * house roof, 0.04 m everywhere and a 1.12 m "shift" from it, #946).
   */
  meshesOf(object: Object3D, instance?: number): readonly number[];
  /** Every face the vertical line through `(x, z)` crosses with `yLo <= y <= yHi`. */
  column(x: number, z: number, yLo: number, yHi: number): ColumnHit[];
  /**
   * The first face a segment from `(x, y, z)` along unit direction
   * `(dx, dy, dz)` meets within `length`, among faces that are sides against
   * `up` (`|normal · up| < maxNu`, not a floor or a top it grazes) and, given
   * `only`, among the meshes it accepts. The segment is short: its cells are
   * those under its plan box.
   */
  segment(x: number, y: number, z: number, dx: number, dy: number, dz: number, length: number, up: readonly [number, number, number], maxNu: number, only?: (mesh: number) => boolean): SegmentHit | null;
}

export function buildTriangleSoup(scene: Object3D, spaceRoots: readonly Object3D[] = []): TriangleSoup {
  scene.updateMatrixWorld(true);
  const shown = new Set(spaceRoots);
  const pos: number[] = [];
  const nrm: number[] = [];
  const meshOf: number[] = [];
  const names: string[] = [];
  const objects: Mesh[] = [];
  const instances: number[] = [];
  const idsOf = new Map<Object3D, number[]>();
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const ab = new Vector3();
  const ac = new Vector3();
  const n = new Vector3();
  const local = new Matrix4();
  const world = new Matrix4();

  const addMesh = (mesh: Mesh, matrix: Matrix4, name: string, instance = -1): void => {
    const geometry = mesh.geometry;
    const position = geometry.getAttribute('position');
    if (!position) return;
    const index = geometry.getIndex();
    const flip = matrix.determinant() < 0;
    const id = names.length;
    names.push(name);
    objects.push(mesh);
    instances.push(instance);
    const ids = idsOf.get(mesh);
    if (ids) ids.push(id);
    else idsOf.set(mesh, [id]);
    const count = index ? index.count : position.count;
    // As drawn: posed through `getVertexPosition` (bones, morphs) when it is,
    // else straight off the attribute, which is the same answer, faster.
    const read = isPosed(mesh)
      ? (i: number, target: Vector3): Vector3 => mesh.getVertexPosition(i, target).applyMatrix4(matrix)
      : (i: number, target: Vector3): Vector3 => target.fromBufferAttribute(position, i).applyMatrix4(matrix);
    for (let i = 0; i + 2 < count; i += 3) {
      const ia = index ? index.getX(i) : i;
      const ib = index ? index.getX(i + 1) : i + 1;
      const ic = index ? index.getX(i + 2) : i + 2;
      read(ia, a);
      read(flip ? ic : ib, b);
      read(flip ? ib : ic, c);
      n.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a));
      const area = n.length();
      if (!(area > 1e-10)) continue;
      n.divideScalar(area);
      pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      nrm.push(n.x, n.y, n.z);
      meshOf.push(id);
    }
  };

  scene.traverse((object) => {
    const name = drawnMeshName(object, shown);
    if (name === null) return;
    const mesh = object as Mesh;
    if (mesh.name === 'terrain') return;
    const unread = notRawGeometry(mesh);
    if (unread) throw new Error(`triangleSoup: ${name} is ${unread} — teach the soup to read it before measuring it`);
    const instanced = (mesh as unknown as InstancedMesh).isInstancedMesh ? (mesh as unknown as InstancedMesh) : null;
    if (instanced) {
      for (let i = 0; i < instanced.count; i += 1) {
        instanced.getMatrixAt(i, local);
        world.multiplyMatrices(instanced.matrixWorld, local);
        addMesh(mesh, world, `${name}[${i}]`, i);
      }
      return;
    }
    addMesh(mesh, mesh.matrixWorld, name);
  });

  const P = Float32Array.from(pos);
  const N = Float32Array.from(nrm);
  const M = Int32Array.from(meshOf);
  const count = M.length;
  const grid = new Map<number, number[]>();
  const key = (i: number, j: number): number => (i + 60000) * 120000 + (j + 60000);
  for (let t = 0; t < count; t += 1) {
    const o = t * 9;
    const minX = Math.min(P[o]!, P[o + 3]!, P[o + 6]!);
    const maxX = Math.max(P[o]!, P[o + 3]!, P[o + 6]!);
    const minZ = Math.min(P[o + 2]!, P[o + 5]!, P[o + 8]!);
    const maxZ = Math.max(P[o + 2]!, P[o + 5]!, P[o + 8]!);
    for (let i = Math.floor(minX / CELL); i <= Math.floor(maxX / CELL); i += 1) {
      for (let j = Math.floor(minZ / CELL); j <= Math.floor(maxZ / CELL); j += 1) {
        const k = key(i, j);
        let cell = grid.get(k);
        if (!cell) grid.set(k, (cell = []));
        cell.push(t);
      }
    }
  }
  const stamp = new Int32Array(count);
  let query = 0;

  return {
    triangles: count,
    names,
    objects,
    instances,
    meshesOf(object, instance) {
      const out: number[] = [];
      object.traverse((node) => {
        if (isOutlineMesh(node as Mesh)) return;
        for (const id of idsOf.get(node) ?? []) if (instance === undefined || instances[id] === instance) out.push(id);
      });
      return out;
    },
    column(x, z, yLo, yHi) {
      const hits: ColumnHit[] = [];
      const cell = grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
      if (!cell) return hits;
      for (const t of cell) {
        const ny = N[t * 3 + 1]!;
        if (Math.abs(ny) < 1e-6) continue;
        const o = t * 9;
        const ax = P[o]!, ay = P[o + 1]!, az = P[o + 2]!;
        const bx = P[o + 3]!, by = P[o + 4]!, bz = P[o + 5]!;
        const cx = P[o + 6]!, cy = P[o + 7]!, cz = P[o + 8]!;
        // Barycentric in plan.
        const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
        if (Math.abs(d) < 1e-12) continue;
        const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
        const l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
        const l3 = 1 - l1 - l2;
        if (l1 < -1e-7 || l2 < -1e-7 || l3 < -1e-7) continue;
        const y = l1 * ay + l2 * by + l3 * cy;
        if (y < yLo || y > yHi) continue;
        hits.push({ y, mesh: M[t]!, ny, nx: N[t * 3]!, nz: N[t * 3 + 2]! });
      }
      return hits;
    },
    segment(x, y, z, dx, dy, dz, length, up, maxNu, only) {
      query += 1;
      const x2 = x + dx * length;
      const z2 = z + dz * length;
      let best: SegmentHit | null = null;
      for (let i = Math.floor(Math.min(x, x2) / CELL); i <= Math.floor(Math.max(x, x2) / CELL); i += 1) {
        for (let j = Math.floor(Math.min(z, z2) / CELL); j <= Math.floor(Math.max(z, z2) / CELL); j += 1) {
          const cell = grid.get(key(i, j));
          if (!cell) continue;
          for (const t of cell) {
            if (stamp[t] === query) continue;
            stamp[t] = query;
            const fnx = N[t * 3]!, fny = N[t * 3 + 1]!, fnz = N[t * 3 + 2]!;
            if (Math.abs(fnx * up[0] + fny * up[1] + fnz * up[2]) >= maxNu) continue;
            if (only && !only(M[t]!)) continue;
            const o = t * 9;
            // Möller–Trumbore.
            const e1x = P[o + 3]! - P[o]!, e1y = P[o + 4]! - P[o + 1]!, e1z = P[o + 5]! - P[o + 2]!;
            const e2x = P[o + 6]! - P[o]!, e2y = P[o + 7]! - P[o + 1]!, e2z = P[o + 8]! - P[o + 2]!;
            const px = dy * e2z - dz * e2y;
            const py = dz * e2x - dx * e2z;
            const pz = dx * e2y - dy * e2x;
            const det = e1x * px + e1y * py + e1z * pz;
            if (Math.abs(det) < 1e-12) continue;
            const inv = 1 / det;
            const sx = x - P[o]!, sy = y - P[o + 1]!, sz = z - P[o + 2]!;
            const u = (sx * px + sy * py + sz * pz) * inv;
            if (u < 0 || u > 1) continue;
            const qx = sy * e1z - sz * e1y;
            const qy = sz * e1x - sx * e1z;
            const qz = sx * e1y - sy * e1x;
            const v = (dx * qx + dy * qy + dz * qz) * inv;
            if (v < 0 || u + v > 1) continue;
            const hitT = (e2x * qx + e2y * qy + e2z * qz) * inv;
            if (hitT < 0 || hitT > length) continue;
            if (!best || hitT < best.t) best = { t: hitT, mesh: M[t]!, facing: fnx * dx + fny * dy + fnz * dz, nx: fnx, ny: fny, nz: fnz };
          }
        }
      }
      return best;
    },
  };
}
