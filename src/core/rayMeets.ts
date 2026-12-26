import { BackSide, type BufferGeometry, FrontSide, type Material, Matrix4, Mesh, type Object3D, Ray, type Intersection, type Raycaster, Vector3 } from 'three';

/**
 * **Does this ray meet anything drawn?** — `raycaster.intersectObject(root,
 * true).length > 0`, the same answer from the same arithmetic, for a caller
 * that asks thousands of times and wants only yes or no.
 *
 * three's own reads every vertex of every triangle afresh, and describes every
 * hit. This files a geometry's triangles once in runs, each with a ball round
 * it; a ray asks only the runs whose ball it passes through, and stops at the
 * first hit. Placing the slide's trackside cameras asks some thousands of rays
 * of an 8,000-triangle chute, in the player's browser, as the park is built.
 *
 * A mesh whose corners move (skinned, morphed), an instanced one, or anything
 * that is not a plain mesh is three's own to answer.
 */
export function rayMeets(raycaster: Raycaster, root: Object3D): boolean {
  if (root.layers.test(raycaster.layers) && meets(raycaster, root)) return true;
  for (const child of root.children) if (rayMeets(raycaster, child)) return true;
  return false;
}

/** How many triangles share a ball. */
const RUN = 24;

interface Filed {
  readonly array: ArrayLike<number>;
  readonly index: ArrayLike<number> | null;
  /** Nine numbers a triangle. */
  readonly corners: Float64Array;
  /** Four a run: the ball's middle, and its radius squared. */
  readonly balls: Float64Array;
}

const filed = new WeakMap<BufferGeometry, Filed>();

function fileOf(geometry: BufferGeometry): Filed {
  const position = geometry.getAttribute('position');
  const index = geometry.index;
  const known = filed.get(geometry);
  if (known && known.array === position.array && known.index === (index?.array ?? null)) return known;
  const start = Math.max(0, geometry.drawRange.start);
  const all = index ? index.count : position.count;
  const count = Math.max(0, Math.floor((Math.min(all, geometry.drawRange.start + geometry.drawRange.count) - start) / 3));
  const corners = new Float64Array(count * 9);
  for (let i = 0; i < count * 3; i += 1) {
    const v = index ? index.getX(start + i) : start + i;
    corners[i * 3] = position.getX(v);
    corners[i * 3 + 1] = position.getY(v);
    corners[i * 3 + 2] = position.getZ(v);
  }
  const runs = Math.ceil(count / RUN);
  const balls = new Float64Array(runs * 4);
  for (let r = 0; r < runs; r += 1) {
    const from = r * RUN * 9;
    const to = Math.min(corners.length, from + RUN * 9);
    let x = 0;
    let y = 0;
    let z = 0;
    for (let i = from; i < to; i += 3) {
      x += corners[i]!;
      y += corners[i + 1]!;
      z += corners[i + 2]!;
    }
    const n = (to - from) / 3;
    x /= n;
    y /= n;
    z /= n;
    let most = 0;
    for (let i = from; i < to; i += 3) most = Math.max(most, (corners[i]! - x) ** 2 + (corners[i + 1]! - y) ** 2 + (corners[i + 2]! - z) ** 2);
    balls[r * 4] = x;
    balls[r * 4 + 1] = y;
    balls[r * 4 + 2] = z;
    // A hair over, so that rounding never passes by a run it touches.
    balls[r * 4 + 3] = most * 1.0001 + 1e-6;
  }
  const file: Filed = { array: position.array, index: index?.array ?? null, corners, balls };
  filed.set(geometry, file);
  return file;
}

function meets(raycaster: Raycaster, object: Object3D): boolean {
  const mesh = object as Mesh;
  const material = mesh.material as Material | undefined;
  const plain =
    mesh.isMesh === true &&
    mesh.raycast === Mesh.prototype.raycast &&
    mesh.getVertexPosition === Mesh.prototype.getVertexPosition &&
    !mesh.geometry.morphAttributes.position &&
    !Array.isArray(mesh.material) &&
    material !== undefined;
  if (!plain) {
    _hits.length = 0;
    object.raycast(raycaster, _hits);
    const met = _hits.length > 0;
    _hits.length = 0;
    return met;
  }
  const { corners, balls } = fileOf(mesh.geometry);
  _ray.copy(raycaster.ray).applyMatrix4(_inverse.copy(mesh.matrixWorld).invert());
  const { origin: o, direction: d } = _ray;
  const dd = d.lengthSq();
  for (let r = 0; r * 4 < balls.length; r += 1) {
    const x = balls[r * 4]! - o.x;
    const y = balls[r * 4 + 1]! - o.y;
    const z = balls[r * 4 + 2]! - o.z;
    const reach = balls[r * 4 + 3]!;
    // How far along the ray it comes nearest the middle, and how near that is.
    const along = Math.max(0, (x * d.x + y * d.y + z * d.z) / dd);
    if ((x - d.x * along) ** 2 + (y - d.y * along) ** 2 + (z - d.z * along) ** 2 > reach) continue;
    const to = Math.min(corners.length, (r + 1) * RUN * 9);
    for (let i = r * RUN * 9; i < to; i += 9) {
      _a.set(corners[i]!, corners[i + 1]!, corners[i + 2]!);
      _b.set(corners[i + 3]!, corners[i + 4]!, corners[i + 5]!);
      _c.set(corners[i + 6]!, corners[i + 7]!, corners[i + 8]!);
      const hit = material.side === BackSide ? _ray.intersectTriangle(_c, _b, _a, true, _point) : _ray.intersectTriangle(_a, _b, _c, material.side === FrontSide, _point);
      if (hit === null) continue;
      const distance = raycaster.ray.origin.distanceTo(_point.applyMatrix4(mesh.matrixWorld));
      if (distance >= raycaster.near && distance <= raycaster.far) return true;
    }
  }
  return false;
}

const _hits: Intersection[] = [];
const _ray = /* @__PURE__ */ new Ray();
const _inverse = /* @__PURE__ */ new Matrix4();
const _a = /* @__PURE__ */ new Vector3();
const _b = /* @__PURE__ */ new Vector3();
const _c = /* @__PURE__ */ new Vector3();
const _point = /* @__PURE__ */ new Vector3();
