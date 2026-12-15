import {
  BufferGeometry,
  Float32BufferAttribute,
  InstancedMesh,
  Line,
  Matrix3,
  Matrix4,
  Mesh,
  Points,
  Quaternion,
  Vector3,
  type BufferAttribute,
  type InterleavedBufferAttribute,
  type Object3D,
} from 'three';
import { GROUND_SPHERE_RADIUS } from '../../core/constants';

/**
 * **The one warp from a thing's flat local metres onto the planet** — and the
 * one pass that bends a built thing's meshes by it.
 *
 * Jim, 15 December 2026, on the castle's corner towers hanging over the grass:
 * *"like every non-small item, it needs a constant warp applied to its mesh, as
 * a function of the earth radius"*, and, earlier (13 September): *"buildings
 * externals and bridges etc need to bend downwards so that they use local
 * horizontal/vertical, not a global one"* — and the castle's four towers
 * should **not** stay parallel.
 *
 * ## The warp
 *
 * A thing is authored flat around its own origin: on the ground at its base,
 * `+Y` its up there. A point `(x, y, z)` of it goes `d = hypot(x, z)` metres
 * along the ground on the bearing `(x, z)`, then `y` metres up the local
 * vertical *there*:
 *
 * ```
 * θ = d / R        r = R + y
 * (x, y, z)  →  (r·sin θ · x/d,  r·cos θ − R,  r·sin θ · z/d)
 * ```
 *
 * with `R` = {@link GROUND_SPHERE_RADIUS}, the one constant. It is a function of
 * the point and the planet only — not of where the thing stands — so it is
 * baked into the geometry once, at build time, and is right wherever the thing
 * is then put. It costs nothing per frame.
 *
 * It is the exponential map `geo/Chart.ts`'s curved chart reads, written in the
 * thing's own frame; the chart asks this file rather than keeping a copy.
 *
 * What it does to a building: every vertical becomes the planet's radial at
 * its own foot, so walls and towers stand on their own local up and fan out
 * very slightly; every level becomes a sphere, so a floor and a plinth follow
 * the ground down at their edges by `d²/2R` instead of hanging over it.
 *
 * ## What is small enough to leave alone
 *
 * A flat thing misses the sphere at its edge by `d²/2R`. Under
 * {@link SPHERE_WARP_TOLERANCE} (1 cm) that is {@link SPHERE_WARP_MIN_REACH},
 * **2.10 m**: a part whose every vertex lies that close to the thing's own
 * vertical is left exactly as it is. A bench, a lamp, a sign.
 *
 * ## Straight edges, curved space
 *
 * A warp moves vertices; the edge between two of them stays straight. So a
 * long face is cut first, until no edge's straight line misses the warped curve
 * by more than the tolerance ({@link SPHERE_WARP_MAX_EDGE}, 4.20 m along the
 * ground) — a castle wall 24 m long is otherwise four corners and a chord
 * that cuts 51 cm under the battlements laid along the arc. Whether to cut an
 * edge depends on the edge alone, so both triangles either side of it cut it at
 * the same point and no crack opens.
 *
 * ## Instanced parts bend whole
 *
 * An instanced mesh shares one geometry between instances that stand in
 * different places, so it cannot be warped vertex by vertex. Each instance is
 * moved instead: its middle to where the warp puts it, turned onto the local up
 * there. Along the instance's own vertical that is exact — the warp maps a
 * vertical line to the radial at its foot, and so does the turn — and off it
 * the error is the sag across the instance's own half-width (a castle tower,
 * 2.2 m: 1.1 cm).
 */

const R = GROUND_SPHERE_RADIUS;

/** How far a flat part may miss the planet before it is bent: one centimetre. */
export const SPHERE_WARP_TOLERANCE = 0.01;

/**
 * **2.10 m**: the reach from a thing's own vertical inside which a flat part
 * misses the planet by under {@link SPHERE_WARP_TOLERANCE} — the sag
 * `d²/2R` solved for `d`.
 */
export const SPHERE_WARP_MIN_REACH = Math.sqrt(2 * R * SPHERE_WARP_TOLERANCE);

/**
 * **4.20 m**: the longest edge, along the ground, whose straight line between
 * two warped ends stays within {@link SPHERE_WARP_TOLERANCE} of the warped
 * curve — the chord's sag `L²/8R` solved for `L`.
 */
export const SPHERE_WARP_MAX_EDGE = Math.sqrt(8 * R * SPHERE_WARP_TOLERANCE);

/** `local` warped onto the planet, in the same frame. See the file's header. */
export function warpToSphere(local: { readonly x: number; readonly y: number; readonly z: number }, target: Vector3): Vector3 {
  const { x, y, z } = local;
  const d = Math.hypot(x, z);
  if (d < 1e-12) return target.set(x, y, z);
  const theta = d / R;
  const r = R + y;
  const along = (r * Math.sin(theta)) / d;
  return target.set(x * along, r * Math.cos(theta) - R, z * along);
}

/** The exact inverse of {@link warpToSphere}: where a drawn point was authored. */
export function unwarpFromSphere(drawn: { readonly x: number; readonly y: number; readonly z: number }, target: Vector3): Vector3 {
  const cx = drawn.x;
  const cy = drawn.y + R;
  const cz = drawn.z;
  const r = Math.hypot(cx, cy, cz);
  const across = Math.hypot(cx, cz);
  if (across < 1e-12) return target.set(cx, r - R, cz);
  const d = R * Math.atan2(across, cy);
  return target.set((cx * d) / across, r - R, (cz * d) / across);
}

/** The local up at the warped place of `local` — the planet's radial there — in the same frame. */
export function sphereUpAt(local: { readonly x: number; readonly z: number }, target: Vector3): Vector3 {
  const d = Math.hypot(local.x, local.z);
  if (d < 1e-12) return target.set(0, 1, 0);
  const theta = d / R;
  const sin = Math.sin(theta) / d;
  return target.set(local.x * sin, Math.cos(theta), local.z * sin);
}

const _up = /* @__PURE__ */ new Vector3();
const UP = /* @__PURE__ */ new Vector3(0, 1, 0);

/**
 * The turn that stands a part authored at `local` on its own local up: from
 * `+Y` onto {@link sphereUpAt}, about the horizontal at right angles to the
 * walk out to it — the parallel transport, so a part's yaw still means the same
 * turn about the same ground.
 */
export function sphereTurnAt(local: { readonly x: number; readonly z: number }, target: Quaternion): Quaternion {
  return target.setFromUnitVectors(UP, sphereUpAt(local, _up));
}

// ------------------------------------------------------------------ bending

const BENT = 'bentOntoSphere';
const RIGID = 'rigidOnSphere';
/** Instance matrices already bent — an ink outline shares its body's. */
const bentInstanceMatrices = new WeakSet<object>();

/**
 * Leaves `object` and everything under it out of {@link bendOntoSphere}: a part
 * that moves against the thing it belongs to (a wheel that turns), or whose
 * vertices its own code rewrites, where a shape baked at build time would be
 * wrong the moment it moved. Returns it.
 */
export function keepRigidOnSphere<T extends Object3D>(object: T): T {
  object.userData[RIGID] = true;
  return object;
}

/** Was this geometry warped by {@link bendOntoSphere}? A collider made from it asks (`physics/solids.ts`). */
export function isBentOntoSphere(geometry: BufferGeometry): boolean {
  return geometry.userData[BENT] === true;
}

/**
 * **Bends everything drawn under `root` onto the planet, about `root`'s own
 * origin** — the one place the warp is applied to meshes.
 *
 * `root` is a thing authored flat: its origin on the ground at its base, `+Y`
 * its up. Called by the placement helpers that stand such a thing on the
 * sphere (`terrain.ts`'s `standOnSphere`, `AnchorPlots.ts`'s `standInPlot` and
 * `standFrameInPlot`), so it runs once per thing, at build time, before any
 * collider is made from the drawing — a solid built from a mesh is built from
 * the bent mesh (`Physics.flush` reads drawings then).
 *
 * - A mesh within {@link SPHERE_WARP_MIN_REACH} of the root's vertical is left
 *   as it is.
 * - Any other mesh gets a geometry of its own (shared ones are copied, so
 *   nothing outside this thing changes), cut to {@link SPHERE_WARP_MAX_EDGE},
 *   every vertex warped and every normal turned with it.
 * - An instanced mesh has each instance bent whole (the header says why).
 *
 * Idempotent: a mesh or instance set is bent once, by the first thing that
 * reaches it. Nothing under a {@link keepRigidOnSphere} mark is touched. Only
 * what is under `root` when this runs is bent — anything added afterwards
 * stands as authored, so put the thing together first and stand it last.
 */
export function bendOntoSphere(root: Object3D): void {
  root.updateWorldMatrix(true, true);
  const fromWorld = new Matrix4().copy(root.matrixWorld).invert();
  const copies = new Map<BufferGeometry, { readonly matrix: Matrix4; readonly bent: BufferGeometry }[]>();
  const visit = (object: Object3D): void => {
    if (object.userData[RIGID]) return;
    if (!object.userData[BENT]) {
      if (object instanceof InstancedMesh) bendInstances(object, fromWorld);
      else if (object instanceof Mesh || object instanceof Line || object instanceof Points) bendDrawing(object, fromWorld, copies);
    }
    for (const child of object.children) visit(child);
  };
  visit(root);
}

const _p = /* @__PURE__ */ new Vector3();
const _w = /* @__PURE__ */ new Vector3();
const _n = /* @__PURE__ */ new Vector3();
const _turn = /* @__PURE__ */ new Quaternion();
const _instance = /* @__PURE__ */ new Matrix4();
const _bend = /* @__PURE__ */ new Matrix4();
const _shift = /* @__PURE__ */ new Matrix4();

function bendInstances(mesh: InstancedMesh, fromWorld: Matrix4): void {
  mesh.userData[BENT] = true;
  if (bentInstanceMatrices.has(mesh.instanceMatrix)) return;
  bentInstanceMatrices.add(mesh.instanceMatrix);
  const toRoot = new Matrix4().multiplyMatrices(fromWorld, mesh.matrixWorld);
  const fromRoot = toRoot.clone().invert();
  if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
  const middle = mesh.geometry.boundingSphere?.center ?? new Vector3();
  for (let i = 0; i < mesh.count; i += 1) {
    mesh.getMatrixAt(i, _instance);
    _instance.premultiply(toRoot);
    _p.copy(middle).applyMatrix4(_instance);
    warpToSphere(_p, _w);
    sphereTurnAt(_p, _turn);
    // Middle to the origin, turned onto its own up, out to where the warp puts it.
    _bend.makeRotationFromQuaternion(_turn).setPosition(_w);
    _bend.multiply(_shift.makeTranslation(-_p.x, -_p.y, -_p.z));
    _instance.premultiply(_bend).premultiply(fromRoot);
    mesh.setMatrixAt(i, _instance);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingBox();
  mesh.computeBoundingSphere();
}

function bendDrawing(
  drawing: Mesh | Line | Points,
  fromWorld: Matrix4,
  copies: Map<BufferGeometry, { readonly matrix: Matrix4; readonly bent: BufferGeometry }[]>,
): void {
  drawing.userData[BENT] = true;
  const geometry = drawing.geometry as BufferGeometry;
  const position = geometry.getAttribute('position');
  if (!position) return;
  const toRoot = new Matrix4().multiplyMatrices(fromWorld, drawing.matrixWorld);
  let reach = 0;
  for (let i = 0; i < position.count; i += 1) {
    _p.fromBufferAttribute(position, i).applyMatrix4(toRoot);
    reach = Math.max(reach, Math.hypot(_p.x, _p.z));
  }
  if (reach < SPHERE_WARP_MIN_REACH) return;
  // Shared within the thing at the same matrix (a body and its ink outline):
  // one bent copy serves both.
  const known = copies.get(geometry) ?? [];
  const same = known.find((copy) => copy.matrix.equals(toRoot));
  if (same) {
    drawing.geometry = same.bent;
    return;
  }
  const bent = bentGeometry(geometry, toRoot, drawing instanceof Mesh);
  known.push({ matrix: toRoot, bent });
  copies.set(geometry, known);
  drawing.geometry = bent;
}

type Attribute = BufferAttribute | InterleavedBufferAttribute;

/** A copy of `source`, cut fine enough (triangles only) and warped, through `toRoot` and back. */
function bentGeometry(source: BufferGeometry, toRoot: Matrix4, triangles: boolean): BufferGeometry {
  const fromRoot = toRoot.clone().invert();
  const names = Object.keys(source.attributes);
  const attributes = names.map((name) => source.getAttribute(name) as Attribute);
  const sizes = attributes.map((a) => a.itemSize);
  const stride = sizes.reduce((sum, size) => sum + size, 0);
  const positionAt = names.indexOf('position');
  const offsets: number[] = [];
  sizes.reduce((at, size) => (offsets.push(at), at + size), 0);
  const positionOffset = offsets[positionAt] ?? 0;
  const index = source.getIndex();
  const vertexOf = (i: number): number => (index ? index.getX(i) : i);
  const record = (vertex: number): Float64Array => {
    const out = new Float64Array(stride + 3);
    attributes.forEach((a, k) => {
      const at = offsets[k] ?? 0;
      for (let c = 0; c < a.itemSize; c += 1) out[at + c] = a.getComponent(vertex, c);
    });
    _p.set(out[positionOffset] ?? 0, out[positionOffset + 1] ?? 0, out[positionOffset + 2] ?? 0).applyMatrix4(toRoot);
    out[stride] = _p.x;
    out[stride + 1] = _p.y;
    out[stride + 2] = _p.z;
    return out;
  };
  const midpoint = (a: Float64Array, b: Float64Array): Float64Array => {
    const out = new Float64Array(a.length);
    for (let k = 0; k < a.length; k += 1) out[k] = ((a[k] ?? 0) + (b[k] ?? 0)) / 2;
    return out;
  };
  /** Does the straight edge a–b miss the warped curve by more than the tolerance? Symmetric in a and b. */
  const tooLong = (a: Float64Array, b: Float64Array): boolean => {
    const h = Math.hypot((a[stride] ?? 0) - (b[stride] ?? 0), (a[stride + 2] ?? 0) - (b[stride + 2] ?? 0));
    const v = Math.abs((a[stride + 1] ?? 0) - (b[stride + 1] ?? 0));
    // The chord's own sag, plus the spread of the verticals across a rise.
    return (h * h + 2 * h * v) / (8 * R) > SPHERE_WARP_TOLERANCE;
  };
  const out: Float64Array[] = [];
  const split = (a: Float64Array, b: Float64Array, c: Float64Array, depth: number): void => {
    const ab = tooLong(a, b);
    const bc = tooLong(b, c);
    const ca = tooLong(c, a);
    if (depth > 12 || (!ab && !bc && !ca)) {
      out.push(a, b, c);
      return;
    }
    const next = depth + 1;
    if (ab && bc && ca) {
      const mab = midpoint(a, b);
      const mbc = midpoint(b, c);
      const mca = midpoint(c, a);
      split(a, mab, mca, next);
      split(mab, b, mbc, next);
      split(mca, mbc, c, next);
      split(mab, mbc, mca, next);
    } else if (ab && bc) {
      const mab = midpoint(a, b);
      const mbc = midpoint(b, c);
      split(mab, b, mbc, next);
      split(a, mab, mbc, next);
      split(a, mbc, c, next);
    } else if (bc && ca) {
      const mbc = midpoint(b, c);
      const mca = midpoint(c, a);
      split(mca, mbc, c, next);
      split(a, b, mbc, next);
      split(a, mbc, mca, next);
    } else if (ca && ab) {
      const mca = midpoint(c, a);
      const mab = midpoint(a, b);
      split(a, mab, mca, next);
      split(mab, b, c, next);
      split(mab, c, mca, next);
    } else if (ab) {
      const m = midpoint(a, b);
      split(a, m, c, next);
      split(m, b, c, next);
    } else if (bc) {
      const m = midpoint(b, c);
      split(a, b, m, next);
      split(a, m, c, next);
    } else {
      const m = midpoint(c, a);
      split(a, b, m, next);
      split(m, b, c, next);
    }
  };

  const count = index ? index.count : (source.getAttribute('position')?.count ?? 0);
  const groups: { start: number; count: number; materialIndex?: number }[] = [];
  const ranges = source.groups.length > 0 ? source.groups : [{ start: 0, count, materialIndex: 0 }];
  for (const range of ranges) {
    const from = out.length;
    const end = Math.min(count, range.start + range.count);
    if (triangles) {
      for (let i = range.start; i + 2 < end; i += 3) split(record(vertexOf(i)), record(vertexOf(i + 1)), record(vertexOf(i + 2)), 0);
    } else {
      for (let i = range.start; i < end; i += 1) out.push(record(vertexOf(i)));
    }
    groups.push(range.materialIndex === undefined ? { start: from, count: out.length - from } : { start: from, count: out.length - from, materialIndex: range.materialIndex });
  }

  // Warp every vertex, and turn every normal with it.
  const normalAt = names.indexOf('normal');
  const normalOffset = normalAt === -1 ? -1 : (offsets[normalAt] ?? -1);
  const toRootNormals = new Matrix3().getNormalMatrix(toRoot);
  const fromRootNormals = new Matrix3().getNormalMatrix(fromRoot);
  for (const vertex of out) {
    _p.set(vertex[stride] ?? 0, vertex[stride + 1] ?? 0, vertex[stride + 2] ?? 0);
    warpToSphere(_p, _w).applyMatrix4(fromRoot);
    vertex[positionOffset] = _w.x;
    vertex[positionOffset + 1] = _w.y;
    vertex[positionOffset + 2] = _w.z;
    if (normalOffset >= 0) {
      _n.set(vertex[normalOffset] ?? 0, vertex[normalOffset + 1] ?? 0, vertex[normalOffset + 2] ?? 0).applyMatrix3(toRootNormals).normalize();
      _n.applyQuaternion(sphereTurnAt(_p, _turn)).applyMatrix3(fromRootNormals).normalize();
      vertex[normalOffset] = _n.x;
      vertex[normalOffset + 1] = _n.y;
      vertex[normalOffset + 2] = _n.z;
    }
  }

  const bent = new BufferGeometry();
  attributes.forEach((a, k) => {
    const at = offsets[k] ?? 0;
    const array = new Float32Array(out.length * a.itemSize);
    out.forEach((vertex, v) => {
      for (let c = 0; c < a.itemSize; c += 1) array[v * a.itemSize + c] = vertex[at + c] ?? 0;
    });
    bent.setAttribute(names[k] ?? '', new Float32BufferAttribute(array, a.itemSize));
  });
  if (source.groups.length > 0) for (const g of groups) bent.addGroup(g.start, g.count, g.materialIndex);
  bent.name = source.name;
  bent.userData = { ...source.userData, [BENT]: true };
  // A primitive's own description (`CylinderGeometry.parameters`) is still what
  // it was built from; some measures read it.
  const parameters = (source as unknown as { parameters?: unknown }).parameters;
  if (parameters !== undefined) (bent as unknown as { parameters?: unknown }).parameters = parameters;
  bent.computeBoundingBox();
  bent.computeBoundingSphere();
  return bent;
}
