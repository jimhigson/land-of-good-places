import {
  BufferGeometry,
  Group,
  InstancedMesh,
  Line,
  Matrix3,
  Matrix4,
  Mesh,
  Points,
  Quaternion,
  Vector3,
  type Object3D,
} from 'three';
import { GROUND_SPHERE_RADIUS } from '../parkSize';

/**
 * **The one warp from a thing's flat local metres onto the planet** — and the
 * one pass that bakes it into a big thing's meshes, once, at build time.
 *
 * Jim, 15 December 2026, on the castle's corner towers hanging over the grass:
 * *"like every non-small item, it needs a constant warp applied to its mesh, as
 * a function of the earth radius"*; then *"let's warp the mesh to curve
 * everything 13cm and above, recording this rule. Confirm please that this is
 * a one-off warp for all items bigger than that, not a per-frame thing."* And
 * earlier (13 September): buildings *"need to bend downwards so that they use
 * local horizontal/vertical, not a global one"* — so the castle's four towers
 * are **not** parallel.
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
 * baked into the vertices once, when the thing is built, and is right wherever
 * the thing is then put, a moving one included. **Nothing runs per frame**: no
 * shader, no update; after load it costs nothing.
 *
 * It is the exponential map `geo/Chart.ts`'s curved chart reads, written in the
 * thing's own frame; the chart asks this file rather than keeping a copy.
 *
 * What it does to a building: every vertical becomes the planet's radial at
 * its own foot, so walls and towers stand on their own local up and fan out
 * very slightly; every level becomes a sphere, so a floor and a plinth follow
 * the ground down at their edges by `d²/2R` instead of hanging over it.
 *
 * ## Which things: 13 cm of sag and over
 *
 * A flat thing misses the sphere at its edge by `d²/2R`. Jim's rule is
 * {@link SPHERE_WARP_MIN_SAG}: a thing whose drawing reaches
 * {@link SPHERE_WARP_MIN_REACH} (**7.56 m**) from its own vertical is warped,
 * and everything smaller stands rigid on the up at its own origin as before.
 *
 * ## It moves vertices and nothing else
 *
 * A warp moves vertices; the edge between two of them stays straight. So a long
 * face has to be **built** with enough vertices along it — Jim: *"let's solve
 * that by just adding extra triangles to the mesh at the start rather than
 * making the curvature util do it"*. Every builder of a warped thing segments
 * its long faces to {@link SPHERE_WARP_MAX_SEGMENT} (**9.38 m**) along the
 * ground, through {@link sphereSegments}; this file never adds a triangle.
 * Everything shorter is left exactly as authored.
 *
 * ## Instanced parts, and parts that move, stand whole
 *
 * An instanced mesh shares one geometry between instances that stand in
 * different places, so it cannot be warped vertex by vertex. Each instance is
 * moved instead: its middle to where the warp puts it, turned onto the local up
 * there. Along the instance's own vertical that is exact — the warp maps a
 * vertical line to the radial at its foot, and so does the turn.
 *
 * A part that moves against the thing it belongs to — a door that swings, a
 * bulb that pulses — is marked {@link keepRigidOnSphere} and is stood the same
 * way, whole, at its own pivot: its shape is never baked, so its own motion
 * stays what its code says.
 */

const R = GROUND_SPHERE_RADIUS;

/**
 * **Jim's rule, 15 December 2026: a thing whose flat drawing would miss the
 * planet by 13 cm or more at its edge is warped onto it.** *"let's warp the mesh
 * to curve everything 13cm and above, recording this rule."* Smaller things —
 * the hotel (12.3 cm), the ferris wheel (11.7 cm), a stall, a bench — stand
 * rigid on the local up at their own origin. Recorded in
 * ARCHITECTURE-DECISIONS.md; `test/procgen/invariants.ts`'s
 * `bigThingsAreWarpedOntoThePlanet` fails on any thing at or over it that is not.
 */
export const SPHERE_WARP_MIN_SAG = 0.13;

/**
 * **7.56 m**: the reach from a thing's own vertical at which a flat drawing
 * misses the planet by {@link SPHERE_WARP_MIN_SAG} — the sag `d²/2R` solved
 * for `d`. A thing that reaches this far is warped.
 */
export const SPHERE_WARP_MIN_REACH = Math.sqrt(2 * R * SPHERE_WARP_MIN_SAG);

/**
 * **How far a straight edge of a warped thing may cut inside the curve it
 * stands for: 5 cm.** The warp moves vertices, so between two of them the
 * drawing is a chord of the arc the ground follows.
 *
 * Jim, 15 December 2026, on 5 mm, which tripled the library's triangles: *"the
 * bends all look good but yes that's too many new triangles, it doesn't have to
 * be perfect, just an approx curve is fine"*. 5 cm is an approximate curve: it
 * cuts only a face longer than {@link SPHERE_WARP_MAX_SEGMENT}, and leaves every
 * other one as it was authored.
 */
export const SPHERE_WARP_CHORD_TOLERANCE = 0.05;

/**
 * **9.38 m**: the longest a warped thing's edge may run along the ground — the
 * chord's sag `L²/8R` held to {@link SPHERE_WARP_CHORD_TOLERANCE}, solved for
 * `L`. Every builder of a warped thing reads it, through {@link sphereSegments}.
 */
export const SPHERE_WARP_MAX_SEGMENT = Math.sqrt(8 * R * SPHERE_WARP_CHORD_TOLERANCE);

/**
 * **How many segments a face `length` metres long along the ground is built
 * with**, so that warped, it stays within {@link SPHERE_WARP_CHORD_TOLERANCE} of
 * the curve. At least `atLeast` (a builder's own count for its own reasons).
 */
export function sphereSegments(length: number, atLeast = 1): number {
  return Math.max(atLeast, Math.ceil(Math.abs(length) / SPHERE_WARP_MAX_SEGMENT - 1e-9));
}

/**
 * The same, for one side of a face that lies **across** the ground (a floor, a
 * box's top): cut both sides by this and every cell's diagonal — an edge too —
 * stays within {@link SPHERE_WARP_MAX_SEGMENT}.
 */
export function sphereGridSegments(length: number, atLeast = 1): number {
  return sphereSegments(length * Math.SQRT2, atLeast);
}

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
 * Drawings and things already done — kept here rather than in `userData`,
 * because a node carrying any `userData` is one somebody drives, and the
 * browser's static passes leave it live (`world/staticFreeze.ts`).
 */
const bentDrawings = new WeakSet<Object3D>();
const warpedThings = new WeakSet<Object3D>();

/**
 * Marks a part that moves against the thing it belongs to — a door that
 * swings, a bulb that pulses — so {@link bendOntoSphere} stands it whole at its
 * own pivot instead of baking its shape. Returns it.
 */
export function keepRigidOnSphere<T extends Object3D>(object: T): T {
  object.userData[RIGID] = true;
  return object;
}

/** Is this part marked to stand whole ({@link keepRigidOnSphere})? */
export function isKeptRigidOnSphere(object: Object3D): boolean {
  return object.userData[RIGID] === true;
}

/**
 * Marks a geometry its maker bent onto the planet itself, as {@link bendOntoSphere}
 * marks its own: the railway's bed, laid bay by bay in the planet's frame along
 * its loop (`train/track.ts`). A collider made from it is then known for one
 * built from a bent drawing (`Physics`'s `SolidInfo.warped`). Returns it.
 */
export function markBentOntoSphere<T extends BufferGeometry>(geometry: T): T {
  geometry.userData[BENT] = true;
  return geometry;
}

/** Was this geometry warped by {@link bendOntoSphere}? A collider made from it asks (`physics/solids.ts`). */
export function isBentOntoSphere(geometry: BufferGeometry): boolean {
  return geometry.userData[BENT] === true;
}

/** Was this thing warped onto the planet by {@link bendOntoSphere}? */
export function isWarpedOntoSphere(root: Object3D): boolean {
  return warpedThings.has(root);
}

/**
 * **How far `root`'s drawing reaches from its own vertical**, metres along the
 * ground: the furthest drawn vertex from `root`'s `+Y` axis, every instance of
 * an instanced mesh included, parts marked {@link keepRigidOnSphere} left out.
 * What {@link SPHERE_WARP_MIN_SAG} is decided on.
 */
export function sphereWarpReach(root: Object3D): number {
  root.updateWorldMatrix(true, true);
  const fromWorld = new Matrix4().copy(root.matrixWorld).invert();
  const toRoot = new Matrix4();
  let reach = 0;
  const visit = (object: Object3D): void => {
    if (object !== root && object.userData[RIGID]) return;
    if (object instanceof Mesh || object instanceof Line || object instanceof Points) {
      const position = (object.geometry as BufferGeometry).getAttribute('position');
      if (position) {
        toRoot.multiplyMatrices(fromWorld, object.matrixWorld);
        const instances = object instanceof InstancedMesh ? object.count : 1;
        for (let k = 0; k < instances; k += 1) {
          if (object instanceof InstancedMesh) {
            object.getMatrixAt(k, _instance);
            _instance.premultiply(toRoot);
          } else {
            _instance.copy(toRoot);
          }
          for (let i = 0; i < position.count; i += 1) {
            _p.fromBufferAttribute(position, i).applyMatrix4(_instance);
            reach = Math.max(reach, Math.hypot(_p.x, _p.z));
          }
        }
      }
    }
    for (const child of object.children) visit(child);
  };
  visit(root);
  return reach;
}

/**
 * **The one-off warp: bakes the planet into everything drawn under `root`,
 * about `root`'s own origin — if `root` is big enough to need it.**
 *
 * `root` is a thing authored flat: its origin on the ground at its base, `+Y`
 * its up. Called by the placement helpers that stand such a thing on the
 * sphere (`terrain.ts`'s `standOnSphere`, `AnchorPlots.ts`'s `standInPlot` and
 * `standFrameInPlot`) and by the builders of the things placed otherwise (an
 * anchor plot's dressing, the cat bus). It runs once per thing, at build time,
 * before any collider is made from the drawing — a solid built from a mesh is
 * built from the warped mesh (`Physics.flush` reads drawings then).
 *
 * - Under {@link SPHERE_WARP_MIN_REACH} it does nothing at all: the thing stays
 *   rigid, as Jim's rule has it.
 * - Otherwise every drawn mesh gets a geometry of its own (shared ones are
 *   copied, so nothing outside this thing changes) with **every vertex moved**
 *   by {@link warpToSphere} and every normal turned with it. No vertex is added:
 *   the builder has already segmented its long faces ({@link sphereSegments}).
 * - An instanced mesh has each instance stood whole, and so does a part marked
 *   {@link keepRigidOnSphere} (the header says why).
 *
 * Idempotent. Only what is under `root` when it runs is warped, so put the
 * thing together first and stand it last.
 */
export function bendOntoSphere(root: Object3D): void {
  if (warpedThings.has(root)) return;
  if (sphereWarpReach(root) < SPHERE_WARP_MIN_REACH) return;
  warpedThings.add(root);
  const fromWorld = new Matrix4().copy(root.matrixWorld).invert();
  const copies = new Map<BufferGeometry, { readonly matrix: Matrix4; readonly bent: BufferGeometry }[]>();
  const rigid: Object3D[] = [];
  const visit = (object: Object3D): void => {
    if (object !== root && object.userData[RIGID]) {
      rigid.push(object);
      return;
    }
    if (!bentDrawings.has(object)) {
      if (object instanceof InstancedMesh) bendInstances(object, fromWorld);
      else if (object instanceof Mesh || object instanceof Line || object instanceof Points) bendDrawing(object, fromWorld, copies);
    }
    for (const child of object.children) visit(child);
  };
  visit(root);
  for (const part of rigid) standWhole(part, fromWorld);
}

/**
 * **The one-off warp for a geometry that is a thing on its own** — one drawn at
 * many places by an instanced mesh, each instance stood at its own origin (a
 * lamp's pool of light on the grass). Since the warp depends only on the point
 * and the planet, one warped copy is right under every instance. Returns the
 * warped copy, or `geometry` itself if it reaches less than
 * {@link SPHERE_WARP_MIN_REACH} from its own vertical — the same rule as
 * {@link bendOntoSphere}. The builder segments it first.
 *
 * `partOfABentThing`: a piece of something already bent, which is bent with it
 * however little it reaches by itself (the ball pit's underside, under a
 * wall that leans out past it).
 */
export function bendGeometryOntoSphere(geometry: BufferGeometry, partOfABentThing = false): BufferGeometry {
  if (isBentOntoSphere(geometry)) return geometry;
  const position = geometry.getAttribute('position');
  if (!position) return geometry;
  let reach = 0;
  for (let i = 0; i < position.count; i += 1) reach = Math.max(reach, Math.hypot(position.getX(i), position.getZ(i)));
  if (reach < SPHERE_WARP_MIN_REACH && !partOfABentThing) return geometry;
  return warpedGeometry(geometry, new Matrix4());
}

const _p = /* @__PURE__ */ new Vector3();
const _w = /* @__PURE__ */ new Vector3();
const _n = /* @__PURE__ */ new Vector3();
const _turn = /* @__PURE__ */ new Quaternion();
const _instance = /* @__PURE__ */ new Matrix4();
const _bend = /* @__PURE__ */ new Matrix4();
const _holder = /* @__PURE__ */ new Matrix4();
const _shift = /* @__PURE__ */ new Matrix4();

/** The rigid move, in the root's frame, that stands a piece authored at `at` whole on its own up there. */
function wholeBendAt(at: Vector3, target: Matrix4): Matrix4 {
  warpToSphere(at, _w);
  sphereTurnAt(at, _turn);
  // `at` to the origin, turned onto its own up, out to where the warp puts it.
  target.makeRotationFromQuaternion(_turn).setPosition(_w);
  return target.multiply(_shift.makeTranslation(-at.x, -at.y, -at.z));
}

function bendInstances(mesh: InstancedMesh, fromWorld: Matrix4): void {
  bentDrawings.add(mesh);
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
    _instance.premultiply(wholeBendAt(_p, _bend)).premultiply(fromRoot);
    mesh.setMatrixAt(i, _instance);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingBox();
  mesh.computeBoundingSphere();
}

/**
 * Stands a {@link keepRigidOnSphere} part whole at its own pivot, by putting it
 * in a holder that carries the move — so the part's own position, rotation and
 * scale, which its code animates, are left exactly as they were.
 */
function standWhole(part: Object3D, fromWorld: Matrix4): void {
  const parent = part.parent;
  if (!parent) return;
  const parentToRoot = new Matrix4().multiplyMatrices(fromWorld, parent.matrixWorld);
  _p.setFromMatrixPosition(part.matrixWorld).applyMatrix4(fromWorld);
  const holder = new Group();
  holder.name = `${part.name || part.type}:stood-on-sphere`;
  // Held as a position and a turn, not as a fixed `matrix`: three only
  // recomputes the world matrix of a node with `matrixAutoUpdate` off when told
  // to, so a fixed holder kept the world matrix it had here — before the thing
  // was carried to its plot — and the colliders made from it at the next
  // `Physics.flush` stood the snake's head and tongue 60 m away, at the park's
  // middle, where the paving ran into them. A rigid bend conjugated by the
  // parent's frame is rigid, so it decomposes exactly.
  _holder.copy(parentToRoot).invert().multiply(wholeBendAt(_p, _bend)).multiply(parentToRoot);
  _holder.decompose(holder.position, holder.quaternion, holder.scale);
  const at = parent.children.indexOf(part);
  parent.children[at] = holder;
  holder.parent = parent;
  holder.children.push(part);
  part.parent = holder;
  holder.updateMatrixWorld(true);
}

function bendDrawing(
  drawing: Mesh | Line | Points,
  fromWorld: Matrix4,
  copies: Map<BufferGeometry, { readonly matrix: Matrix4; readonly bent: BufferGeometry }[]>,
): void {
  bentDrawings.add(drawing);
  const geometry = drawing.geometry as BufferGeometry;
  if (!geometry.getAttribute('position')) return;
  const toRoot = new Matrix4().multiplyMatrices(fromWorld, drawing.matrixWorld);
  // Shared within the thing at the same matrix (a body and its ink outline):
  // one warped copy serves both.
  const known = copies.get(geometry) ?? [];
  const same = known.find((copy) => copy.matrix.equals(toRoot));
  if (same) {
    drawing.geometry = same.bent;
    return;
  }
  const bent = warpedGeometry(geometry, toRoot);
  known.push({ matrix: toRoot, bent });
  copies.set(geometry, known);
  drawing.geometry = bent;
}

/** A copy of `source` with every vertex warped (through `toRoot` and back) and every normal turned with it. */
function warpedGeometry(source: BufferGeometry, toRoot: Matrix4): BufferGeometry {
  const bent = source.clone();
  const fromRoot = toRoot.clone().invert();
  const position = bent.getAttribute('position');
  const normal = bent.getAttribute('normal');
  const toRootNormals = new Matrix3().getNormalMatrix(toRoot);
  const fromRootNormals = new Matrix3().getNormalMatrix(fromRoot);
  for (let i = 0; i < position.count; i += 1) {
    _p.fromBufferAttribute(position, i).applyMatrix4(toRoot);
    if (normal) {
      _n.fromBufferAttribute(normal, i).applyMatrix3(toRootNormals);
      _n.applyQuaternion(sphereTurnAt(_p, _turn)).applyMatrix3(fromRootNormals).normalize();
      normal.setXYZ(i, _n.x, _n.y, _n.z);
    }
    warpToSphere(_p, _w).applyMatrix4(fromRoot);
    position.setXYZ(i, _w.x, _w.y, _w.z);
  }
  bent.userData = { ...source.userData, [BENT]: true };
  bent.computeBoundingBox();
  bent.computeBoundingSphere();
  return bent;
}
