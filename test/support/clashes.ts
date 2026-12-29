import { InstancedMesh, Matrix4, Mesh, SkinnedMesh, Vector3, type Object3D } from 'three';

/**
 * **How deep the drawn shapes in a scene are in one another.** A shape is every
 * triangle it is drawn with, where it is drawn at that moment, bones and all;
 * no box and no ball stands in for it. A corner of one is in the other if every
 * line out of it crosses the other's skin more often outwards than inwards, and
 * it is as deep as the nearest of that skin.
 */
export interface Shape {
  readonly name: string;
  readonly corners: Float32Array;
  /** Three corners each, by number. */
  readonly triangles: Uint32Array;
  readonly low: Vector3;
  readonly high: Vector3;
}

export interface Clash {
  readonly deep: number;
  /** Where it is deepest, in the world. */
  readonly at: Vector3;
}

const corner = new Vector3();
const place = new Matrix4();

/** Everything in `roots` that is drawn, as one shape; null if nothing of it is. */
export function shapeOf(name: string, roots: readonly Object3D[], keep: (mesh: Mesh) => boolean = () => true): Shape | null {
  const corners: number[] = [];
  const triangles: number[] = [];
  const low = new Vector3(Infinity, Infinity, Infinity);
  const high = new Vector3(-Infinity, -Infinity, -Infinity);
  const add = (object: Object3D): void => {
    if (!object.visible) return;
    if (object instanceof Mesh && keep(object)) {
      const { index, attributes, drawRange } = object.geometry;
      const count = attributes['position']!.count;
      const drawn = index ? index.count : count;
      if (object instanceof SkinnedMesh) object.skeleton.update();
      for (let copy = 0; copy < (object instanceof InstancedMesh ? object.count : 1); copy += 1) {
        const first = corners.length / 3;
        place.copy(object.matrixWorld);
        if (object instanceof InstancedMesh) {
          object.getMatrixAt(copy, place);
          place.premultiply(object.matrixWorld);
        }
        for (let i = 0; i < count; i += 1) {
          object.getVertexPosition(i, corner).applyMatrix4(place);
          corners.push(corner.x, corner.y, corner.z);
          low.min(corner);
          high.max(corner);
        }
        for (let i = drawRange.start; i < Math.min(drawn, drawRange.start + drawRange.count); i += 1) triangles.push(first + (index ? index.getX(i) : i));
      }
    }
    for (const child of object.children) add(child);
  };
  for (const root of roots) add(root);
  return triangles.length === 0 ? null : { name, corners: new Float32Array(corners), triangles: new Uint32Array(triangles), low, high };
}

/** Three ways out, none along an edge of anything modelled square. */
const WAYS = [new Vector3(0.93, 0.21, 0.31), new Vector3(-0.27, 0.91, -0.33), new Vector3(0.17, -0.37, -0.91)].map((way) => way.normalize());

/** How deep in one another they are, metres; null if by less than `least`. Corners where `may` says so are not looked at. */
export function clashOf(a: Shape, b: Shape, least = 0, may: (x: number, y: number, z: number) => boolean = () => false): Clash | null {
  const one = deepest(a, b, least, may);
  const other = deepest(b, a, one?.deep ?? least, may);
  return other ?? one;
}

/** From the corners of one to the skin of the other, metres, at the nearest. */
export function nearest(from: Shape, into: Shape): number {
  let best = Infinity;
  for (let i = 0; i < from.corners.length; i += 3) best = Math.min(best, distanceTo(into, from.corners[i]!, from.corners[i + 1]!, from.corners[i + 2]!, 0));
  return best;
}

function deepest(from: Shape, into: Shape, least: number, may: (x: number, y: number, z: number) => boolean): Clash | null {
  const { corners } = from;
  const { low, high } = into;
  if (from.low.x > high.x || from.low.y > high.y || from.low.z > high.z || from.high.x < low.x || from.high.y < low.y || from.high.z < low.z) return null;
  let deep = least;
  let at: Vector3 | null = null;
  const seen = new Set<string>();
  for (let i = 0; i < corners.length; i += 3) {
    const x = corners[i]!;
    const y = corners[i + 1]!;
    const z = corners[i + 2]!;
    // As deep as the box it is in lets it be, at most.
    if (Math.min(x - low.x, high.x - x, y - low.y, high.y - y, z - low.z, high.z - z) <= deep) continue;
    const key = `${x.toFixed(4)},${y.toFixed(4)},${z.toFixed(4)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const near = distanceTo(into, x, y, z, deep);
    if (near <= deep || may(x, y, z) || !WAYS.every((way) => windings(into, x, y, z, way) !== 0)) continue;
    deep = near;
    at = new Vector3(x, y, z);
  }
  return at && { deep, at };
}

function windings({ corners: c, triangles: t }: Shape, x: number, y: number, z: number, d: Vector3): number {
  let sum = 0;
  for (let i = 0; i < t.length; i += 3) {
    const a = t[i]! * 3, b = t[i + 1]! * 3, e = t[i + 2]! * 3;
    const e1x = c[b]! - c[a]!, e1y = c[b + 1]! - c[a + 1]!, e1z = c[b + 2]! - c[a + 2]!;
    const e2x = c[e]! - c[a]!, e2y = c[e + 1]! - c[a + 1]!, e2z = c[e + 2]! - c[a + 2]!;
    const px = d.y * e2z - d.z * e2y, py = d.z * e2x - d.x * e2z, pz = d.x * e2y - d.y * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (det > -1e-14 && det < 1e-14) continue;
    const sx = x - c[a]!, sy = y - c[a + 1]!, sz = z - c[a + 2]!;
    const u = (sx * px + sy * py + sz * pz) / det;
    if (u < 0 || u > 1) continue;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
    const v = (d.x * qx + d.y * qy + d.z * qz) / det;
    if (v < 0 || u + v > 1) continue;
    if ((e2x * qx + e2y * qy + e2z * qz) / det > 0) sum += det > 0 ? 1 : -1;
  }
  return sum;
}

/** To its nearest triangle; stops as soon as one is within `enough`. */
function distanceTo({ corners: c, triangles: t }: Shape, x: number, y: number, z: number, enough: number): number {
  let best = Infinity;
  for (let i = 0; i < t.length; i += 3) {
    const a = t[i]! * 3, b = t[i + 1]! * 3, e = t[i + 2]! * 3;
    const ax = c[a]!, ay = c[a + 1]!, az = c[a + 2]!;
    const abx = c[b]! - ax, aby = c[b + 1]! - ay, abz = c[b + 2]! - az;
    const acx = c[e]! - ax, acy = c[e + 1]! - ay, acz = c[e + 2]! - az;
    const apx = x - ax, apy = y - ay, apz = z - az;
    // Ericson, Real-Time Collision Detection, 5.1.5.
    const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
    let v = 0, w = 0;
    if (!(d1 <= 0 && d2 <= 0)) {
      const bpx = apx - abx, bpy = apy - aby, bpz = apz - abz;
      const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
      const cpx = apx - acx, cpy = apy - acy, cpz = apz - acz;
      const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
      const vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4;
      if (d3 >= 0 && d4 <= d3) v = 1;
      else if (vc <= 0 && d1 >= 0 && d3 <= 0) v = d1 / (d1 - d3);
      else if (d6 >= 0 && d5 <= d6) w = 1;
      else if (vb <= 0 && d2 >= 0 && d6 <= 0) w = d2 / (d2 - d6);
      else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
        w = (d4 - d3) / (d4 - d3 + (d5 - d6));
        v = 1 - w;
      } else {
        const all = va + vb + vc;
        v = vb / all;
        w = vc / all;
      }
    }
    const far = Math.hypot(apx - abx * v - acx * w, apy - aby * v - acy * w, apz - abz * v - acz * w);
    if (far < best) {
      best = far;
      if (best <= enough) return best;
    }
  }
  return best;
}
