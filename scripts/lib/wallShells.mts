/**
 * **Walls, found on the built scene and measured against one another** — what
 * `check:walls` gates on and its survey prints.
 *
 * A mesh is taken apart into its separate skins (triangles joined by a shared
 * corner), so several boxes baked into one mesh are still several boxes here.
 * A skin is a wall when it is one by shape: at least {@link WALL_TALL} high,
 * no thicker than {@link WALL_THICK}, square to the room, and longer than
 * thick. Two of them **overlap** when some of the room is inside both.
 */
import { Box3, BufferGeometry, InstancedMesh, Matrix4, Mesh, Vector3, type Object3D } from 'three';

/** One closed (or open-footed) skin, in world metres. */
export interface Skin {
  readonly mesh: Mesh;
  readonly name: string;
  readonly box: Box3;
  /** Nine numbers a triangle. */
  readonly triangles: Float64Array;
}

const WELD = 1e-4;

/** A mesh's separate skins. */
export function skinsOf(mesh: Mesh, matrix: Matrix4 = mesh.matrixWorld): Skin[] {
  const geometry = mesh.geometry as BufferGeometry;
  const position = geometry.getAttribute('position');
  if (!position) return [];
  const index = geometry.index;
  const corners = index ? index.count : position.count;
  const point = new Vector3();
  const ids = new Map<string, number>();
  const parent: number[] = [];
  const find = (a: number): number => {
    let r = a;
    while (parent[r] !== r) r = parent[r]!;
    while (parent[a] !== r) { const next = parent[a]!; parent[a] = r; a = next; }
    return r;
  };
  const xyz: number[] = [];
  const at: number[] = [];
  for (let i = 0; i < corners; i += 1) {
    point.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(matrix);
    xyz.push(point.x, point.y, point.z);
    const key = `${Math.round(point.x / WELD)},${Math.round(point.y / WELD)},${Math.round(point.z / WELD)}`;
    let id = ids.get(key);
    if (id === undefined) { id = parent.length; ids.set(key, id); parent.push(id); }
    at.push(id);
  }
  for (let t = 0; t + 2 < corners; t += 3) {
    parent[find(at[t]!)] = find(at[t + 1]!);
    parent[find(at[t + 1]!)] = find(at[t + 2]!);
  }
  const groups = new Map<number, number[]>();
  for (let t = 0; t + 2 < corners; t += 3) {
    const root = find(at[t]!);
    const list = groups.get(root) ?? [];
    for (let k = t * 3; k < t * 3 + 9; k += 1) list.push(xyz[k]!);
    groups.set(root, list);
  }
  const name = pathOf(mesh);
  return [...groups.values()].map((list) => {
    const triangles = Float64Array.from(list);
    const box = new Box3();
    for (let k = 0; k < triangles.length; k += 3) box.expandByPoint(point.set(triangles[k]!, triangles[k + 1]!, triangles[k + 2]!));
    return { mesh, name, box, triangles };
  });
}

/** The named steps down to a mesh. */
export function pathOf(object: Object3D): string {
  const steps: string[] = [];
  for (let o: Object3D | null = object; o; o = o.parent) if (o.name) steps.unshift(o.name);
  return steps.slice(-3).join('/') || object.type;
}

/** Is this point inside the skin? Counts what a line straight up from it goes through, so an open foot does not matter. */
export function insideSkin(skin: Skin, x: number, y: number, z: number): boolean {
  if (x <= skin.box.min.x || x >= skin.box.max.x || z <= skin.box.min.z || z >= skin.box.max.z || y >= skin.box.max.y || y <= skin.box.min.y) return false;
  const t = skin.triangles;
  let up = 0;
  for (let k = 0; k < t.length; k += 9) {
    const ax = t[k]! - x, az = t[k + 2]! - z, bx = t[k + 3]! - x, bz = t[k + 5]! - z, cx = t[k + 6]! - x, cz = t[k + 8]! - z;
    const wa = bx * cz - bz * cx, wb = cx * az - cz * ax, wc = ax * bz - az * bx;
    const sum = wa + wb + wc;
    if (Math.abs(sum) < 1e-12) continue;
    if (!((wa >= 0 && wb >= 0 && wc >= 0) || (wa <= 0 && wb <= 0 && wc <= 0))) continue;
    if ((wa * t[k + 1]! + wb * t[k + 4]! + wc * t[k + 7]!) / sum > y) up += 1;
  }
  return up % 2 === 1;
}

export const WALL_TALL = 1.2;
export const WALL_THICK = 0.85;

/** Every mesh's skins under `root`, instances too. */
export function allSkins(root: Object3D, take: (mesh: Mesh) => boolean = () => true): Skin[] {
  root.updateMatrixWorld(true);
  const out: Skin[] = [];
  root.traverse((object) => {
    if (!(object instanceof Mesh) || !take(object)) return;
    if (object instanceof InstancedMesh) {
      const one = new Matrix4();
      for (let i = 0; i < object.count; i += 1) {
        object.getMatrixAt(i, one);
        out.push(...skinsOf(object, new Matrix4().multiplyMatrices(object.matrixWorld, one)));
      }
      return;
    }
    out.push(...skinsOf(object));
  });
  return out;
}

/** The room two skins both fill, cubic metres, and the box it lies in; null for none. Points a grid apart, off the faces. */
export function overlapOf(a: Skin, b: Skin): { readonly volume: number; readonly box: Box3 } | null {
  const box = a.box.clone().intersect(b.box);
  const size = box.getSize(new Vector3());
  if (box.isEmpty() || Math.min(size.x, size.y, size.z) < 2e-3) return null;
  const steps = (length: number): number => Math.max(3, Math.min(60, Math.ceil(length / 0.1)));
  const [nx, ny, nz] = [steps(size.x), steps(size.y), steps(size.z)];
  let hits = 0;
  const found = new Box3();
  const point = new Vector3();
  for (let i = 0; i < nx; i += 1) for (let j = 0; j < ny; j += 1) for (let k = 0; k < nz; k += 1) {
    point.set(box.min.x + ((i + 0.503) / nx) * size.x, box.min.y + ((j + 0.503) / ny) * size.y, box.min.z + ((k + 0.497) / nz) * size.z);
    if (!insideSkin(a, point.x, point.y, point.z) || !insideSkin(b, point.x, point.y, point.z)) continue;
    hits += 1;
    found.expandByPoint(point);
  }
  if (hits === 0) return null;
  return { volume: (hits / (nx * ny * nz)) * size.x * size.y * size.z, box: found };
}
