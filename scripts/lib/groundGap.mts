/**
 * **How far what is laid on the ground lies above the ground that is drawn**,
 * exactly: every triangle of one mesh against every triangle of the other it
 * overlaps in plan. Both are flat, so over their shared polygon the gap is
 * linear: its least is at a corner, and the area under any height is a clip.
 * Nothing is sampled and nothing asks `terrainHeight`, which is the formula the
 * two meshes are both only near.
 */
import { InstancedMesh, Matrix4, Vector3, type Mesh, type Object3D } from 'three';

type Corner = readonly [x: number, z: number, gap: number];

/** A mesh's triangles as they stand in the world, nine numbers each. */
export function worldTriangles(object: Object3D): Float64Array {
  const mesh = object as Mesh;
  const position = mesh.geometry.getAttribute('position');
  const index = mesh.geometry.index;
  const range = mesh.geometry.drawRange;
  const all = index ? index.count : position.count;
  const from = range.start;
  const to = Math.min(all, range.start + range.count);
  mesh.updateWorldMatrix(true, false);
  const each = new Matrix4();
  const at = new Vector3();
  const copies = mesh instanceof InstancedMesh ? mesh.count : 1;
  const out = new Float64Array(copies * (to - from) * 3);
  let k = 0;
  for (let copy = 0; copy < copies; copy += 1) {
    each.copy(mesh.matrixWorld);
    if (mesh instanceof InstancedMesh) {
      const own = new Matrix4();
      mesh.getMatrixAt(copy, own);
      each.multiply(own);
    }
    for (let i = from; i < to; i += 1) {
      at.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(each);
      out[k++] = at.x;
      out[k++] = at.y;
      out[k++] = at.z;
    }
  }
  return out;
}

const CELL = 3;

/** The drawn ground, ready to be asked what lies over it. */
export class DrawnGround {
  private readonly triangles: Float64Array;
  private readonly cells = new Map<number, number[]>();

  constructor(ground: Object3D) {
    this.triangles = worldTriangles(ground);
    for (let t = 0; t < this.triangles.length / 9; t += 1) {
      eachCell(this.triangles, t, (cell) => {
        const list = this.cells.get(cell);
        if (list) list.push(t);
        else this.cells.set(cell, [t]);
      });
    }
  }

  /**
   * Every piece of `laid` that has drawn ground under it, as a polygon in plan
   * whose corners carry the gap (over is positive). `triangle` is its triangle in `laid`.
   */
  eachPiece(laid: Float64Array, visit: (piece: readonly Corner[], triangle: number) => void): void {
    const seen = new Set<number>();
    for (let t = 0; t < laid.length / 9; t += 1) {
      const top = plane(laid, t);
      if (!top) continue; // on edge: it lies on nothing
      seen.clear();
      eachCell(laid, t, (cell) => {
        for (const g of this.cells.get(cell) ?? []) seen.add(g);
      });
      for (const g of seen) {
        const under = plane(this.triangles, g);
        if (!under) continue;
        const piece = overlap(laid, t, this.triangles, g);
        if (piece.length < 3) continue;
        visit(
          piece.map(([x, z]) => [x, z, top.a * x + top.b * z + top.c - (under.a * x + under.b * z + under.c)] as const),
          t,
        );
      }
    }
  }
}

/** The part of `piece` whose gap is under `height`, in m² in plan. */
export function areaUnder(piece: readonly Corner[], height: number): number {
  const kept: Corner[] = [];
  for (let i = 0; i < piece.length; i += 1) {
    const p = piece[i]!;
    const q = piece[(i + 1) % piece.length]!;
    if (p[2] < height) kept.push(p);
    if (p[2] < height !== q[2] < height) {
      const t = (height - p[2]) / (q[2] - p[2]);
      kept.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, height]);
    }
  }
  return planArea(kept);
}

export function planArea(polygon: readonly (readonly number[])[]): number {
  let twice = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const p = polygon[i]!;
    const q = polygon[(i + 1) % polygon.length]!;
    twice += p[0]! * q[1]! - q[0]! * p[1]!;
  }
  return Math.abs(twice) / 2;
}

function eachCell(triangles: Float64Array, t: number, visit: (cell: number) => void): void {
  const o = t * 9;
  const x = [triangles[o]!, triangles[o + 3]!, triangles[o + 6]!];
  const z = [triangles[o + 2]!, triangles[o + 5]!, triangles[o + 8]!];
  const x1 = Math.floor(Math.max(...x) / CELL);
  const z1 = Math.floor(Math.max(...z) / CELL);
  for (let i = Math.floor(Math.min(...x) / CELL); i <= x1; i += 1) {
    for (let j = Math.floor(Math.min(...z) / CELL); j <= z1; j += 1) visit(i * 100_003 + j);
  }
}

/** A triangle's own plane as `y = a·x + b·z + c`, or null if it has no plan. */
function plane(triangles: Float64Array, t: number): { a: number; b: number; c: number } | null {
  const o = t * 9;
  const [ax, ay, az, bx, by, bz, cx, cy, cz] = triangles.subarray(o, o + 9) as unknown as number[] as [number, number, number, number, number, number, number, number, number];
  const twice = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
  if (Math.abs(twice) < 1e-7) return null;
  const a = ((by - ay) * (cz - az) - (cy - ay) * (bz - az)) / twice;
  const b = ((bx - ax) * (cy - ay) - (cx - ax) * (by - ay)) / twice;
  return { a, b, c: ay - a * ax - b * az };
}

/** Two triangles' shared polygon in plan. */
function overlap(p: Float64Array, s: number, q: Float64Array, t: number): [number, number][] {
  const corner = (from: Float64Array, tri: number, k: number): [number, number] => [from[tri * 9 + k * 3]!, from[tri * 9 + k * 3 + 2]!];
  let polygon = [corner(p, s, 0), corner(p, s, 1), corner(p, s, 2)];
  const c = [corner(q, t, 0), corner(q, t, 1), corner(q, t, 2)];
  const turn = Math.sign((c[1]![0] - c[0]![0]) * (c[2]![1] - c[0]![1]) - (c[2]![0] - c[0]![0]) * (c[1]![1] - c[0]![1]));
  for (let k = 0; k < 3 && polygon.length; k += 1) {
    const [ex, ez] = c[k]!;
    const [fx, fz] = c[(k + 1) % 3]!;
    const side = ([x, z]: [number, number]): number => turn * ((fx - ex) * (z - ez) - (x - ex) * (fz - ez));
    const next: [number, number][] = [];
    for (let i = 0; i < polygon.length; i += 1) {
      const a = polygon[i]!;
      const b = polygon[(i + 1) % polygon.length]!;
      const da = side(a);
      const db = side(b);
      if (da >= 0) next.push(a);
      if (da >= 0 !== db >= 0) {
        const at = da / (da - db);
        next.push([a[0] + (b[0] - a[0]) * at, a[1] + (b[1] - a[1]) * at]);
      }
    }
    polygon = next;
  }
  return polygon;
}
