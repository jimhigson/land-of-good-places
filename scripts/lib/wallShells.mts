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

/**
 * Is this point inside the skin? Counts what a line straight up from it goes out
 * through, less what it comes in through, so an open foot does not matter; nor a
 * skin with only the side that is seen, as the igloo's is: under it is not inside it.
 */
export function insideSkin(skin: Skin, x: number, y: number, z: number): boolean {
  // flat-ok: a room indoors is built flat, in its own frame
  if (x <= skin.box.min.x || x >= skin.box.max.x || z <= skin.box.min.z || z >= skin.box.max.z || y >= skin.box.max.y || y <= skin.box.min.y) return false;
  const t = skin.triangles;
  // Off every line of the plan, or a spot over a join of two triangles would count both or neither.
  x += 3.1e-5;
  z += 1.7e-5;
  let up = 0;
  for (let k = 0; k < t.length; k += 9) {
    const ax = t[k]! - x, az = t[k + 2]! - z, bx = t[k + 3]! - x, bz = t[k + 5]! - z, cx = t[k + 6]! - x, cz = t[k + 8]! - z;
    const wa = bx * cz - bz * cx, wb = cx * az - cz * ax, wc = ax * bz - az * bx;
    const sum = wa + wb + wc;
    if (Math.abs(sum) < 1e-12) continue;
    if (!((wa >= 0 && wb >= 0 && wc >= 0) || (wa <= 0 && wb <= 0 && wc <= 0))) continue;
    if ((wa * t[k + 1]! + wb * t[k + 4]! + wc * t[k + 7]!) / sum > y) up += sum < 0 ? 1 : -1;
  }
  return up > 0;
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
    // flat-ok: a room indoors is built flat, in its own frame
    point.set(box.min.x + ((i + 0.503) / nx) * size.x, box.min.y + ((j + 0.503) / ny) * size.y, box.min.z + ((k + 0.497) / nz) * size.z);
    if (!insideSkin(a, point.x, point.y, point.z) || !insideSkin(b, point.x, point.y, point.z)) continue;
    hits += 1;
    found.expandByPoint(point);
  }
  if (hits === 0) return null;
  return { volume: (hits / (nx * ny * nz)) * size.x * size.y * size.z, box: found };
}

/** Is this skin a wall by its shape: tall, thin and longer than it is thick? */
export function wallShaped(skin: Skin): boolean {
  const size = skin.box.getSize(new Vector3());
  const thick = Math.min(size.x, size.z);
  return size.y >= WALL_TALL && thick <= WALL_THICK && Math.max(size.x, size.z) >= 1;
}

/** Edges of one skin that more than two of its triangles meet at: boxes joined at a corner with faces left inside. */
export function crowdedEdges(skin: Skin): number {
  const t = skin.triangles;
  const seen = new Map<string, number>();
  const key = (k: number): string => `${Math.round(t[k]! / WELD)},${Math.round(t[k + 1]! / WELD)},${Math.round(t[k + 2]! / WELD)}`;
  for (let k = 0; k < t.length; k += 9) for (const [a, b] of [[k, k + 3], [k + 3, k + 6], [k + 6, k]] as const) {
    const edge = [key(a), key(b)].sort().join('|');
    seen.set(edge, (seen.get(edge) ?? 0) + 1);
  }
  return [...seen.values()].filter((n) => n > 2).length;
}

/**
 * How much of a skin's own drawing lies inside a wall, square metres: spots all
 * over its faces, each asked whether 3 mm in front of it is inside any of
 * `walls`. Nobody can ever see such a face. Its feet are not counted: the faces
 * that look straight down, against `up` where it stands.
 */
export function buriedArea(skin: Skin, walls: readonly Skin[], up: Vector3): number {
  const t = skin.triangles;
  const near = walls.filter((wall) => wall.box.clone().expandByScalar(0.01).intersectsBox(skin.box));
  let buried = 0;
  for (let k = 0; k < t.length; k += 9) {
    const e = [t[k + 3]! - t[k]!, t[k + 4]! - t[k + 1]!, t[k + 5]! - t[k + 2]!] as const;
    const f = [t[k + 6]! - t[k]!, t[k + 7]! - t[k + 1]!, t[k + 8]! - t[k + 2]!] as const;
    const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]] as const;
    const twice = Math.hypot(...n);
    if (twice < 1e-9 || n[0] * up.x + n[1] * up.y + n[2] * up.z < -0.99 * twice) continue;
    const steps = Math.min(400, Math.max(4, Math.ceil(Math.max(Math.hypot(...e), Math.hypot(...f)) / 0.08)));
    let hits = 0;
    let asked = 0;
    for (let i = 0; i < steps; i += 1) for (let j = 0; i + j < steps; j += 1) {
      const [u, v] = [(i + 0.31) / steps, (j + 0.33) / steps];
      const at = [0, 1, 2].map((a) => t[k + a]! + u * e[a]! + v * f[a]! + (n[a]! / twice) * 3e-3) as [number, number, number];
      asked += 1;
      if (near.some((wall) => insideSkin(wall, ...at))) hits += 1;
    }
    buried += (hits / asked) * (twice / 2);
  }
  return buried;
}
