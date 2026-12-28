import { FrontSide, InstancedMesh, Matrix4, Mesh, Triangle, Vector3, type BufferGeometry, type Material, type Object3D } from 'three';

/**
 * **What is drawn round a place, for a camera to ask of**: is there anything
 * between here and there, and anything too near the eye. Away from both who
 * ask, so that a stall does not carry the pet's scene with it at the start.
 */


/** Everything drawn round a place: nine numbers a triangle, and whether its back is drawn too. */
export interface Surroundings {
  readonly corners: Float32Array;
  readonly twoSided: Uint8Array;
  readonly count: number;
}

/** Nothing further from the pair than this can be in the way, metres. */
export const REACH = 8.5;
/** A little's work between looks at the clock. */
const TRIANGLES_A_LOOK = 4000;

const _matrix = /* @__PURE__ */ new Matrix4();
const _centre = /* @__PURE__ */ new Vector3();

function seeThrough(material: Material | Material[]): boolean {
  const all = Array.isArray(material) ? material : [material];
  return all.every((one) => !one.visible || one.colorWrite === false || (one.transparent && one.opacity < 0.95));
}

/** Copies what is drawn within `reach` of `about`. Yields as it goes. */
export function* gather(scene: Object3D, about: Readonly<Vector3>, ignore: readonly (Object3D | null)[], reach = REACH): Generator<void, Surroundings> {
  const skip = new Set(ignore);
  const meshes: Mesh[] = [];
  const visit = (object: Object3D): void => {
    if (!object.visible || skip.has(object)) return;
    // Grass is laid flat for the scene (`scene.ts`), never looked round.
    if ((object as Mesh).isMesh && !object.name.startsWith('castle-roof-grass') && !seeThrough((object as Mesh).material)) meshes.push(object as Mesh);
    for (const child of object.children) visit(child);
  };
  visit(scene);
  yield;

  let corners = new Float32Array(9 * 8192);
  let twoSided = new Uint8Array(8192);
  let count = 0;
  let work = 0;
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const take = function* (geometry: BufferGeometry, matrix: Matrix4, both: boolean): Generator<void> {
    const position = geometry.getAttribute('position');
    if (!position) return;
    const index = geometry.index;
    const total = index ? index.count : position.count;
    const start = Math.max(0, geometry.drawRange.start);
    const end = Math.min(total, start + geometry.drawRange.count);
    for (let i = start; i + 2 < end; i += 3) {
      a.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(matrix);
      b.fromBufferAttribute(position, index ? index.getX(i + 1) : i + 1).applyMatrix4(matrix);
      c.fromBufferAttribute(position, index ? index.getX(i + 2) : i + 2).applyMatrix4(matrix);
      work += 1;
      if (work % TRIANGLES_A_LOOK === 0) yield;
      if (Math.min(a.x, b.x, c.x) > about.x + reach || Math.max(a.x, b.x, c.x) < about.x - reach) continue;
      if (Math.min(a.z, b.z, c.z) > about.z + reach || Math.max(a.z, b.z, c.z) < about.z - reach) continue;
      if (Math.min(a.y, b.y, c.y) > about.y + reach || Math.max(a.y, b.y, c.y) < about.y - reach) continue;
      if ((count + 1) * 9 > corners.length) {
        const more = new Float32Array(corners.length * 2);
        more.set(corners);
        corners = more;
        const sides = new Uint8Array(twoSided.length * 2);
        sides.set(twoSided);
        twoSided = sides;
      }
      corners.set([a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z], count * 9);
      twoSided[count] = both ? 1 : 0;
      count += 1;
    }
  };
  const near = (geometry: BufferGeometry, matrix: Matrix4): boolean => {
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    const sphere = geometry.boundingSphere;
    if (!sphere) return false;
    _centre.copy(sphere.center).applyMatrix4(matrix);
    return _centre.distanceTo(about) < sphere.radius * matrix.getMaxScaleOnAxis() + reach;
  };
  for (const mesh of meshes) {
    const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const both = material?.side !== FrontSide;
    if (mesh instanceof InstancedMesh) {
      for (let i = 0; i < mesh.count; i += 1) {
        mesh.getMatrixAt(i, _matrix);
        _matrix.premultiply(mesh.matrixWorld);
        work += 20;
        if (work % TRIANGLES_A_LOOK < 20) yield;
        if (near(mesh.geometry, _matrix)) yield* take(mesh.geometry, _matrix.clone(), both);
      }
    } else if (near(mesh.geometry, mesh.matrixWorld)) {
      yield* take(mesh.geometry, mesh.matrixWorld.clone(), both);
    }
  }
  return { corners, twoSided, count };
}

/** Whether a drawn triangle is between `from` and `to`. Möller and Trumbore's test, over the flat list. */
export function crossed(around: Surroundings, from: Readonly<Vector3>, to: Readonly<Vector3>): boolean {
  const { corners, twoSided, count } = around;
  const dx = to.x - from.x;
  const dy = to.y - from.y; // flat-ok: a straight line between two points
  const dz = to.z - from.z;
  for (let t = 0, i = 0; t < count; t += 1, i += 9) {
    const ax = corners[i]!;
    const ay = corners[i + 1]!;
    const az = corners[i + 2]!;
    const e1x = corners[i + 3]! - ax;
    const e1y = corners[i + 4]! - ay;
    const e1z = corners[i + 5]! - az;
    const e2x = corners[i + 6]! - ax;
    const e2y = corners[i + 7]! - ay;
    const e2z = corners[i + 8]! - az;
    const px = dy * e2z - dz * e2y;
    const py = dz * e2x - dx * e2z;
    const pz = dx * e2y - dy * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (twoSided[t] ? Math.abs(det) < 1e-9 : det < 1e-9) continue;
    const inverse = 1 / det;
    const sx = from.x - ax;
    const sy = from.y - ay; // flat-ok: a straight line between two points
    const sz = from.z - az;
    const u = (sx * px + sy * py + sz * pz) * inverse;
    if (u < 0 || u > 1) continue;
    const qx = sy * e1z - sz * e1y;
    const qy = sz * e1x - sx * e1z;
    const qz = sx * e1y - sy * e1x;
    const v = (dx * qx + dy * qy + dz * qz) * inverse;
    if (v < 0 || u + v > 1) continue;
    const along = (e2x * qx + e2y * qy + e2z * qz) * inverse;
    if (along > 0 && along < 0.99) return true;
  }
  return false;
}

const _triangle = /* @__PURE__ */ new Triangle();
const _nearest = /* @__PURE__ */ new Vector3();

/** Whether anything drawn is within `clear` of `eye`. */
export function crowded(around: Surroundings, eye: Readonly<Vector3>, clear: number): boolean {
  const { corners, count } = around;
  for (let t = 0, i = 0; t < count; t += 1, i += 9) {
    if (Math.min(corners[i]!, corners[i + 3]!, corners[i + 6]!) > eye.x + clear || Math.max(corners[i]!, corners[i + 3]!, corners[i + 6]!) < eye.x - clear) continue;
    if (Math.min(corners[i + 2]!, corners[i + 5]!, corners[i + 8]!) > eye.z + clear || Math.max(corners[i + 2]!, corners[i + 5]!, corners[i + 8]!) < eye.z - clear) continue;
    _triangle.a.fromArray(corners, i);
    _triangle.b.fromArray(corners, i + 3);
    _triangle.c.fromArray(corners, i + 6);
    if (_triangle.closestPointToPoint(eye as Vector3, _nearest).distanceTo(eye) < clear) return true;
  }
  return false;
}
