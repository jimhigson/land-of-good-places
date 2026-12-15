/**
 * **Which built things are big enough for Jim's 13 cm rule, whether each was
 * actually warped onto the planet, and whether its edges are short enough to
 * bend** — measured off the built scene graph, never off the code that built it.
 *
 * A *thing* is a node stood on the sphere at its own origin (its up is the
 * planet's radial there) whose parent is not turned the same way — what
 * `standOnSphere`, `standInPlot`, `placeOnSphere` and the building frames all
 * make — or one instance of an instanced mesh whose instances are each stood
 * like that (a lamp's ground glow). Everything under a thing that is not itself
 * re-stood belongs to it, and its drawn vertices, in the thing's own frame,
 * give its reach `d` along the ground; a flat thing misses the planet at its
 * edge by `d²/2R`.
 *
 * **Warped or not is read from the vertices.** A thing is authored flat, so in
 * its authored frame its walls' verticals share a footprint and its floors and
 * sills share a height. Warping moves both: a vertical fans out along the
 * radial, a level becomes a sphere. So the frame in which more of its vertices
 * line up — as drawn, or after `unwarpFromSphere` — is the frame it was
 * authored in, and a warped thing lines up only once unwarped.
 *
 * Leaf module: `three` and `geo/warp.ts` (which reads `core/constants`), so a
 * static import from a test cannot load a seeded module early.
 */
import { BufferGeometry, InstancedMesh, Line, Matrix4, Mesh, Object3D, Points, Quaternion, Vector3 } from 'three';
import { GROUND_SPHERE_RADIUS } from '../../src/core/constants.ts';
import { isKeptRigidOnSphere, SPHERE_WARP_MAX_SEGMENT, unwarpFromSphere } from '../../src/world/geo/warp.ts';

const R = GROUND_SPHERE_RADIUS;
/** Vertices "line up" when they agree to a tenth of a millimetre: per metre. */
const BUCKETS = 10_000;
/** How close a node's up must be to the radial at its origin to count as stood there. */
const STOOD = 1e-3;

export interface LongEdges {
  /** The drawing, by its path under the thing. */
  readonly drawing: string;
  /** Its geometry's class and name, so the builder can be found. */
  readonly geometry: string;
  /** Edges longer than `SPHERE_WARP_MAX_SEGMENT` along the ground, in the authored frame. */
  readonly count: number;
  /** The longest of them, metres. */
  readonly longest: number;
}

export interface ThingOnThePlanet {
  readonly path: string;
  /** How far its drawing reaches from its own vertical, metres along the ground. */
  readonly reach: number;
  /** Vertices that line up (shared verticals and levels) as drawn… */
  readonly linedUpAsDrawn: number;
  /** …and once unwarped. More here than as drawn means it was warped. */
  readonly linedUpUnwarped: number;
  readonly warped: boolean;
  readonly triangles: number;
  /** Drawings with an edge too long to follow the bend, worst first. */
  readonly longEdges: readonly LongEdges[];
  /** The longest edge along the ground, metres, over every drawing it has. */
  readonly longestEdge: number;
  /** Parts declared to move, standing whole on it at their pivots (`keepRigidOnSphere`) — not measured. */
  readonly standingWhole: number;
}

interface Drawn {
  readonly path: string;
  readonly geometry: BufferGeometry;
  /** Geometry space to the thing's own frame. */
  readonly toThing: Matrix4;
  readonly lines: boolean;
}

const _up = new Vector3();
const _radial = new Vector3();
const _p = new Vector3();
const _q = new Quaternion();
const _s = new Vector3();

function stoodAt(m: Matrix4): boolean {
  _p.setFromMatrixPosition(m);
  _up.setFromMatrixColumn(m, 1).normalize();
  _radial.set(_p.x, _p.y + R, _p.z).normalize();
  return _up.angleTo(_radial) < STOOD;
}

function isIdentity(o: Object3D): boolean {
  return o.position.lengthSq() < 1e-12 && Math.abs(o.quaternion.w) > 1 - 1e-12 && Math.abs(o.scale.x - 1) < 1e-9;
}

function visibleChain(o: Object3D): boolean {
  for (let n: Object3D | null = o; n; n = n.parent) if (!n.visible) return false;
  return true;
}

function nameOf(o: Object3D, top: Object3D): string {
  const names: string[] = [];
  for (let n: Object3D | null = o; n && n !== top.parent; n = n.parent) if (n.name) names.unshift(n.name);
  return names.slice(-4).join(' / ') || `(unnamed ${o.type})`;
}

/** Stood at its own origin, with a placement of its own, and turned differently from its parent. */
function isThingRoot(o: Object3D, scene: Object3D): boolean {
  if (o === scene || isIdentity(o)) return false;
  o.updateWorldMatrix(false, false);
  if (!stoodAt(o.matrixWorld)) return false;
  const parent = o.parent;
  if (!parent || parent === scene) return true;
  const pu = new Vector3().setFromMatrixColumn(parent.matrixWorld, 1).normalize();
  const ou = new Vector3().setFromMatrixColumn(o.matrixWorld, 1).normalize();
  return pu.angleTo(ou) > 1e-5;
}

/** Is every instance of this mesh stood on its own (a piece each), rather than part of the thing above it? */
function standsPerInstance(mesh: InstancedMesh): boolean {
  if (mesh.count < 2) return false;
  const m = new Matrix4();
  const world = new Matrix4();
  for (let i = 0; i < Math.min(mesh.count, 4); i += 1) {
    mesh.getMatrixAt(i, m);
    world.multiplyMatrices(mesh.matrixWorld, m);
    if (!stoodAt(world)) return false;
  }
  // Stood each, and not all on the same up — so each is placed on its own.
  mesh.getMatrixAt(0, m);
  const first = new Vector3().setFromMatrixColumn(world.multiplyMatrices(mesh.matrixWorld, m), 1).normalize();
  mesh.getMatrixAt(1, m);
  const second = new Vector3().setFromMatrixColumn(world.multiplyMatrices(mesh.matrixWorld, m), 1).normalize();
  return first.angleTo(second) > 1e-5;
}

/**
 * How many vertices line up in this frame: those sharing a vertical with
 * another at least 0.3 m above or below it, more than 3 m from the axis (where
 * warping moves a vertical by millimetres), plus those sharing a level with
 * others spread at least 2 m apart in reach.
 */
function linedUp(points: readonly Vector3[]): number {
  const verticals = new Map<string, { lo: number; hi: number; n: number }>();
  const levels = new Map<number, { near: number; far: number; n: number }>();
  for (const p of points) {
    const d = Math.hypot(p.x, p.z);
    if (d > 3) {
      const key = `${Math.round(p.x * BUCKETS)},${Math.round(p.z * BUCKETS)}`;
      const v = verticals.get(key);
      if (v) {
        v.lo = Math.min(v.lo, p.y);
        v.hi = Math.max(v.hi, p.y);
        v.n += 1;
      } else verticals.set(key, { lo: p.y, hi: p.y, n: 1 });
    }
    const level = Math.round(p.y * BUCKETS);
    const l = levels.get(level);
    if (l) {
      l.near = Math.min(l.near, d);
      l.far = Math.max(l.far, d);
      l.n += 1;
    } else levels.set(level, { near: d, far: d, n: 1 });
  }
  let count = 0;
  for (const v of verticals.values()) if (v.hi - v.lo >= 0.3) count += v.n;
  for (const l of levels.values()) if (l.far - l.near >= 2) count += l.n;
  return count;
}

function measure(path: string, drawn: readonly Drawn[]): Omit<ThingOnThePlanet, 'standingWhole'> {
  const asDrawn: Vector3[] = [];
  const unwarped: Vector3[] = [];
  const perDrawing: { readonly d: Drawn; readonly raw: Vector3[]; readonly authored: Vector3[]; readonly edges: [number, number][] }[] = [];
  let reach = 0;
  let triangles = 0;
  for (const d of drawn) {
    const position = d.geometry.getAttribute('position');
    if (!position) continue;
    const raw: Vector3[] = [];
    const authored: Vector3[] = [];
    for (let i = 0; i < position.count; i += 1) {
      const p = new Vector3().fromBufferAttribute(position, i).applyMatrix4(d.toThing);
      raw.push(p);
      authored.push(unwarpFromSphere(p, new Vector3()));
      reach = Math.max(reach, Math.hypot(p.x, p.z));
    }
    asDrawn.push(...raw);
    unwarped.push(...authored);
    const index = d.geometry.getIndex();
    const count = index ? index.count : position.count;
    const at = (k: number): number => (index ? index.getX(k) : k);
    const edges: [number, number][] = [];
    if (d.lines) {
      for (let k = 0; k + 1 < count; k += 1) edges.push([at(k), at(k + 1)]);
    } else {
      triangles += Math.floor(count / 3);
      for (let k = 0; k + 2 < count; k += 3) edges.push([at(k), at(k + 1)], [at(k + 1), at(k + 2)], [at(k + 2), at(k)]);
    }
    perDrawing.push({ d, raw, authored, edges });
  }
  const linedUpAsDrawn = linedUp(asDrawn);
  const linedUpUnwarped = linedUp(unwarped);
  const warped = linedUpUnwarped > linedUpAsDrawn;
  // Edges are measured along the ground in the frame the thing was authored in.
  let longestEdge = 0;
  const longEdges: LongEdges[] = [];
  for (const { d, raw, authored, edges } of perDrawing) {
    const points = warped ? authored : raw;
    let over = 0;
    let longest = 0;
    for (const [i, j] of edges) {
      const a = points[i];
      const b = points[j];
      if (!a || !b) continue;
      const along = Math.hypot(a.x - b.x, a.z - b.z);
      longest = Math.max(longest, along);
      if (along > SPHERE_WARP_MAX_SEGMENT + 1e-6) over += 1;
    }
    longestEdge = Math.max(longestEdge, longest);
    if (over > 0) {
      const geometry = `${d.geometry.type}${d.geometry.name ? ` '${d.geometry.name}'` : ''}`;
      longEdges.push({ drawing: d.path, geometry, count: over, longest });
    }
  }
  longEdges.sort((x, y) => y.longest - x.longest);
  return { path, reach, linedUpAsDrawn, linedUpUnwarped, warped, triangles, longEdges, longestEdge };
}

/**
 * Every thing stood on the planet outdoors (`outdoors(x, z)`), measured, with
 * its drawings gathered the way `geo/warp.ts`'s `bendOntoSphere` would see
 * them — instanced parts of a thing are left out (they stand whole), and so is
 * anything that is a thing of its own.
 */
export function thingsOnThePlanet(scene: Object3D, outdoors: (x: number, z: number) => boolean): ThingOnThePlanet[] {
  scene.updateMatrixWorld(true);
  const things: ThingOnThePlanet[] = [];
  const toThing = new Matrix4();
  scene.traverse((o) => {
    if (!visibleChain(o)) return;
    _p.setFromMatrixPosition(o.matrixWorld);
    if (!outdoors(_p.x, _p.z)) return;

    // One instance of a mesh stood a piece at a time: the geometry is the thing.
    if (o instanceof InstancedMesh && standsPerInstance(o)) {
      const m = new Matrix4();
      o.getMatrixAt(0, m);
      new Matrix4().multiplyMatrices(o.matrixWorld, m).decompose(_p, _q, _s);
      const scale = new Matrix4().makeScale(_s.x, _s.y, _s.z);
      things.push({ ...measure(`${nameOf(o, scene)} (each of ${o.count})`, [{ path: nameOf(o, scene), geometry: o.geometry, toThing: scale, lines: false }]), standingWhole: 0 });
      return;
    }
    if (!isThingRoot(o, scene)) return;
    const fromWorld = new Matrix4().copy(o.matrixWorld).invert();
    const drawn: Drawn[] = [];
    let standingWhole = 0;
    const walk = (node: Object3D): void => {
      for (const child of node.children) {
        if (!child.visible || isThingRoot(child, scene)) continue;
        // A part that moves (a swaying head, a turning wheel) stands whole on
        // the thing at its pivot rather than being warped — declared where it
        // is built, with `keepRigidOnSphere`. Counted, not measured.
        if (isKeptRigidOnSphere(child)) {
          standingWhole += 1;
          continue;
        }
        if (child instanceof InstancedMesh) continue;
        if (child instanceof Mesh || child instanceof Line || child instanceof Points) {
          toThing.multiplyMatrices(fromWorld, child.matrixWorld);
          drawn.push({ path: nameOf(child, o), geometry: child.geometry as BufferGeometry, toThing: toThing.clone(), lines: !(child instanceof Mesh) });
        }
        walk(child);
      }
    };
    if (o instanceof Mesh && !(o instanceof InstancedMesh)) {
      drawn.push({ path: nameOf(o, o), geometry: o.geometry as BufferGeometry, toThing: new Matrix4(), lines: false });
    }
    walk(o);
    if (drawn.length > 0) things.push({ ...measure(nameOf(o, scene), drawn), standingWhole });
  });
  things.sort((x, y) => y.reach - x.reach);
  return things;
}

