/**
 * **The physics world's still solids, read back as shapes** — for the route
 * map (`world/NavGrid.ts`), which has to know where a body can stand at every
 * half metre of a space and cannot afford to ask the engine a body question
 * at each of them (a capsule test is ~5 µs: the park's 92,000 cells would be
 * half a second, against the 50 ms the old lattice took).
 *
 * So the route map reads each collider's own shape once — the cuboid's
 * corners, the hull's vertices and faces, the mesh's triangles, exactly what
 * the engine collides with — and answers its questions from those with plain
 * geometry. Two kinds of record come out:
 *
 * - **Floors**: every face a body could stand on — facing up along the local
 *   up no steeper than she climbs (`DEFAULT_RULES.maxClimbDeg`): the ground's
 *   triangles, a mesh's flat triangles, the top of a box or a hull. In world
 *   space, so a plumb line through a cell centre meets them where the engine's
 *   own plumb ray would.
 * - **Pieces**: everything that can be in a body's way. A box or a hull is one
 *   solid piece (it has an inside); a mesh is one thin piece per triangle (it
 *   has none); a sensor (a closure: ground the routes keep off) is a closure
 *   piece. Each is kept in its own frame — stood along the up at its middle —
 *   as vertices `(a, b, h)`: across, across, and up. A body standing at a
 *   point asks a piece "what of you is between my step and my crown?" by
 *   cutting it there ({@link RouteShapes.bandOutline}) and measuring how far
 *   that outline is from its middle.
 *
 * **What is left out, and why.** People (her body, the crowd, the pets): a
 * route is planned for minutes and they move. Anything on a body the engine
 * moves (a mover: the train, the lifts, a ride's deck, the owl; a free body:
 * a child on the slide): its pose when the map is laid is wrong a second
 * later, and a body meets it when it walks. The ground is a floor and never a
 * piece: she walks on it.
 *
 * One per {@link Physics}, shared by every map laid over it ({@link RouteShapes.of}),
 * and brought up to date from the world's own change record
 * (`Physics.forEachChangeSince`) rather than read again whole.
 */
import { Quaternion, Vector3 } from 'three';
import { upFor } from '../world/up';
import { DEFAULT_RULES } from './CharacterBody';
import type { Collider, Physics } from './Physics';

/** A piece's kind: a solid (a box or a hull), a thin sheet (one triangle of a mesh), or a closure (a sensor). */
export const PIECE_SOLID = 0;
export const PIECE_SHEET = 1;
export const PIECE_CLOSURE = 2;

/** The side of a tile of the index, metres. */
const TILE = 4;
const TILE_OFFSET = 1 << 15;

/** Rapier's shape kinds, by number (`ShapeType`), so this file needs no value import of the library. */
const BALL = 0;
const CUBOID = 1;
const CAPSULE = 2;
const TRIMESH = 6;
const CONVEX = 9;
const CYLINDER = 10;
const CONE = 11;
const ROUND_CUBOID = 12;
const ROUND_CYLINDER = 14;
const ROUND_CONE = 15;
const ROUND_CONVEX = 16;

/** Rapier's body kinds, by number (`RigidBodyType`): only a fixed body's colliders are still. */
const FIXED_BODY = 1;

/**
 * The collision-group bits a body that walks or slides is a member of
 * (`Physics`'s `PEOPLE` and `SLIDER`). A collider whose membership is only
 * these is somebody, never part of the map; everything still is a member of
 * every group.
 */
const SOMEBODY_BITS = 0x0003;

/** Sides of the polygon a round shape (a ball, a cylinder, a capsule) is read as. */
const ROUND_SIDES = 16;

/**
 * The cosine of the steepest floor, read on first use: `CharacterBody` imports
 * `Physics`, which imports this file, so `DEFAULT_RULES` is not yet defined
 * while this module is first evaluated.
 */
let floorCos = NaN;
function steepestFloorCos(): number {
  if (Number.isNaN(floorCos)) floorCos = Math.cos((DEFAULT_RULES.maxClimbDeg * Math.PI) / 180);
  return floorCos;
}

const _q = /* @__PURE__ */ new Quaternion();
const _v = /* @__PURE__ */ new Vector3();
const _up = /* @__PURE__ */ new Vector3();

/** Is this collider part of the still world — on no body or a fixed one, and not a person? */
export function isStill(collider: Collider): boolean {
  const parent = collider.parent();
  if (parent && parent.bodyType() !== FIXED_BODY) return false;
  return ((collider.collisionGroups() >>> 16) & 0xffff & ~SOMEBODY_BITS) !== 0;
}

/**
 * A collider's corners and faces, in world space: `points` (x, y, z each) and,
 * for a shape with faces, `faces` (three point indices each). A round shape is
 * read as a polygonal one of {@link ROUND_SIDES} sides — near enough for a map
 * laid at half a metre. `null` for a shape the map does not read (a height
 * field, a half space, a compound): none is made in this game.
 */
function worldShape(collider: Collider): { points: Float64Array; faces: Uint32Array | null } | null {
  const t = collider.translation();
  const r = collider.rotation();
  _q.set(r.x, r.y, r.z, r.w);
  const type = collider.shapeType() as number;
  const local: number[] = [];
  let faces: number[] | null = null;
  const prism = (radiusAt: (k: number) => number, heightAt: (k: number) => number, rings: number): void => {
    // `rings` circles of ROUND_SIDES points, bottom to top, closed by fans.
    for (let k = 0; k < rings; k += 1) {
      const radius = radiusAt(k);
      const y = heightAt(k);
      for (let s = 0; s < ROUND_SIDES; s += 1) {
        const angle = (s / ROUND_SIDES) * Math.PI * 2;
        local.push(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
      }
    }
    faces = [];
    for (let k = 0; k + 1 < rings; k += 1) {
      for (let s = 0; s < ROUND_SIDES; s += 1) {
        const a = k * ROUND_SIDES + s;
        const b = k * ROUND_SIDES + ((s + 1) % ROUND_SIDES);
        faces.push(a, b + ROUND_SIDES, b, a, a + ROUND_SIDES, b + ROUND_SIDES);
      }
    }
    const top = (rings - 1) * ROUND_SIDES;
    for (let s = 1; s + 1 < ROUND_SIDES; s += 1) faces.push(0, s, s + 1, top, top + s + 1, top + s);
  };
  if (type === CUBOID || type === ROUND_CUBOID) {
    const h = collider.halfExtents() as { x: number; y: number; z: number };
    const round = type === ROUND_CUBOID ? collider.roundRadius() : 0;
    const hx = h.x + round;
    const hy = h.y + round;
    const hz = h.z + round;
    for (let i = 0; i < 8; i += 1) local.push(i & 1 ? hx : -hx, i & 2 ? hy : -hy, i & 4 ? hz : -hz);
    // Six faces, two triangles each (winding is put right below, by the middle).
    faces = [0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3];
  } else if (type === CYLINDER || type === ROUND_CYLINDER || type === CONE || type === ROUND_CONE) {
    const round = type === ROUND_CYLINDER || type === ROUND_CONE ? collider.roundRadius() : 0;
    const radius = collider.radius() + round;
    const half = collider.halfHeight() + round;
    const cone = type === CONE || type === ROUND_CONE;
    prism((k) => (cone && k === 1 ? Math.max(round, 1e-3) : radius), (k) => (k === 0 ? -half : half), 2);
  } else if (type === BALL || type === CAPSULE) {
    const radius = collider.radius();
    const half = type === CAPSULE ? collider.halfHeight() : 0;
    // Rings at latitudes −60°, −30°, 0°, 30°, 60° on each cap (the middle ring twice for a capsule), plus the poles as tiny rings.
    const lat = [-89, -60, -30, 0, 0, 30, 60, 89];
    prism(
      (k) => radius * Math.cos(((lat[k] ?? 0) * Math.PI) / 180),
      (k) => radius * Math.sin(((lat[k] ?? 0) * Math.PI) / 180) + (k < 4 ? -half : half),
      lat.length,
    );
  } else if (type === CONVEX || type === ROUND_CONVEX || type === TRIMESH) {
    const vertices = collider.vertices();
    for (let i = 0; i < vertices.length; i += 1) local.push(vertices[i] ?? 0);
    const indices = collider.indices();
    faces = indices ? Array.from(indices) : null;
    if (type === ROUND_CONVEX) {
      // A rounded hull is its hull fattened all round: read as its hull, a hair bigger about its middle.
      const round = collider.roundRadius();
      let cx = 0;
      let cy = 0;
      let cz = 0;
      const n = local.length / 3;
      for (let i = 0; i < n; i += 1) {
        cx += (local[i * 3] ?? 0) / n;
        cy += (local[i * 3 + 1] ?? 0) / n;
        cz += (local[i * 3 + 2] ?? 0) / n;
      }
      for (let i = 0; i < n; i += 1) {
        _v.set((local[i * 3] ?? 0) - cx, (local[i * 3 + 1] ?? 0) - cy, (local[i * 3 + 2] ?? 0) - cz);
        const length = _v.length();
        if (length > 1e-9) _v.multiplyScalar((length + round) / length);
        local[i * 3] = cx + _v.x;
        local[i * 3 + 1] = cy + _v.y;
        local[i * 3 + 2] = cz + _v.z;
      }
    }
  } else {
    return null;
  }
  const points = new Float64Array(local.length);
  for (let i = 0; i < local.length; i += 3) {
    _v.set(local[i] ?? 0, local[i + 1] ?? 0, local[i + 2] ?? 0).applyQuaternion(_q);
    points[i] = _v.x + t.x;
    points[i + 1] = _v.y + t.y;
    points[i + 2] = _v.z + t.z;
  }
  return { points, faces: faces ? Uint32Array.from(faces as number[]) : null };
}

/**
 * **A still collider's plan extent** — `out` gets min x, min z, max x, max z
 * — or false for a shape the map does not read. What `Physics` records of
 * every change to the still world, so a map knows which of its cells a change
 * can have touched.
 */
export function colliderBounds(collider: Collider, out: Float64Array): boolean {
  const shape = worldShape(collider);
  if (!shape) return false;
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  const p = shape.points;
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i] ?? 0;
    const z = p[i + 2] ?? 0;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  out[0] = minX;
  out[1] = minZ;
  out[2] = maxX;
  out[3] = maxZ;
  return minX <= maxX;
}

/** A growable typed buffer. */
class Grow<T extends Float64Array | Int32Array | Uint8Array> {
  data: T;
  length = 0;
  private readonly make: (n: number) => T;
  constructor(make: (n: number) => T) {
    this.make = make;
    this.data = make(1024);
  }
  room(n: number): void {
    if (this.length + n <= this.data.length) return;
    let size = this.data.length * 2;
    while (size < this.length + n) size *= 2;
    const next = this.make(size);
    next.set(this.data.subarray(0, this.length) as never);
    this.data = next;
  }
  push(value: number): void {
    if (this.length === this.data.length) this.room(1);
    this.data[this.length++] = value;
  }
  clear(): void {
    this.length = 0;
  }
}

const f64 = (n: number): Float64Array => new Float64Array(n);
const i32 = (n: number): Int32Array => new Int32Array(n);
const u8 = (n: number): Uint8Array => new Uint8Array(n);

/** One collider's records: where its pieces and floors are, so a removal can retire them. */
interface Block {
  readonly pieceFrom: number;
  readonly pieceTo: number;
  readonly floorFrom: number;
  readonly floorTo: number;
}

/**
 * **What every route map reads of one physics world.** See the file comment.
 *
 * Its arrays are read directly by `NavGrid` (they are the hot loop of a
 * build): a piece `p` has its frame at `frame[p * 12 ..]` (centre, up, across,
 * across), its vertices `(a, b, h)` at `verts[vertFrom[p] * 3 ..]`, its edges
 * (pairs of its own vertex numbers) at `edges[edgeFrom[p] * 2 ..]`, its extent
 * in its own frame at `extent[p * 6 ..]` (a, a, b, b, h, h: min and max), and
 * its plan extent at `plan[p * 4 ..]`. A floor `f` is a world triangle at
 * `floor[f * 9 ..]` with its plan extent at `floorPlan[f * 4 ..]`.
 */
export class RouteShapes {
  private static readonly all = new WeakMap<Physics, RouteShapes>();

  /** The shapes of `physics`, shared by every map laid over it, brought up to date. */
  static of(physics: Physics): RouteShapes {
    let shapes = RouteShapes.all.get(physics);
    if (!shapes) {
      shapes = new RouteShapes(physics);
      RouteShapes.all.set(physics, shapes);
    }
    shapes.sync();
    return shapes;
  }

  private readonly physics: Physics;
  /** The world's revision these shapes describe; -1 before the first read. */
  private revision = -1;

  readonly kind = new Grow(u8);
  readonly live = new Grow(u8);
  readonly frame = new Grow(f64);
  readonly extent = new Grow(f64);
  readonly plan = new Grow(f64);
  readonly vertFrom = new Grow(i32);
  readonly vertCount = new Grow(i32);
  readonly verts = new Grow(f64);
  readonly edgeFrom = new Grow(i32);
  readonly edgeCount = new Grow(i32);
  readonly edges = new Grow(i32);
  readonly floor = new Grow(f64);
  readonly floorPlan = new Grow(f64);
  readonly floorLive = new Grow(u8);
  /**
   * Per piece: 1 when it is an **upright prism** in its own frame — every
   * vertex at its lowest or highest height, the top over the bottom (a box or
   * a cylinder stood along up) — so every cut of it is its whole outline
   * seen from above, which is then never cut at all.
   */
  readonly upright = new Grow(u8);
  /** Per solid piece: its whole outline seen from above, `(a, b)` points at `hulls[hullFrom[p] * 2 ..]`, `hullCount[p]` of them. */
  readonly hullFrom = new Grow(i32);
  readonly hullCount = new Grow(i32);
  readonly hulls = new Grow(f64);

  private readonly blocks = new Map<number, Block>();
  private readonly pieceTiles = new Map<number, number[]>();
  private readonly floorTiles = new Map<number, number[]>();
  private dead = 0;
  /** The last query each piece and floor was visited by, so a query visits each once. */
  private pieceSeen = new Int32Array(0);
  private floorSeen = new Int32Array(0);
  private query = 0;

  private constructor(physics: Physics) {
    this.physics = physics;
  }

  get pieceCount(): number {
    return this.kind.length;
  }

  get floorCount(): number {
    return this.floorLive.length;
  }

  /** Brings the shapes up to the world's revision: the changes since, one by one, or everything again. */
  sync(): void {
    const physics = this.physics;
    physics.flush();
    if (this.revision === physics.revision) return;
    const walked =
      this.revision >= 0 &&
      this.dead < Math.max(4096, this.kind.length / 4) &&
      physics.forEachChangeSince(this.revision, (_minX, _minZ, _maxX, _maxZ, collider, handle) => {
        this.retire(handle);
        if (collider && collider.isValid()) this.read(collider);
      });
    if (!walked) {
      this.clear();
      physics.world.forEachCollider((collider) => {
        if (isStill(collider)) this.read(collider);
      });
    }
    this.revision = physics.revision;
  }

  /**
   * Bumped whenever every record is read afresh (which renumbers them): a
   * reader holding piece or floor numbers across a sync — a sliced build —
   * checks it to know they still mean the same things.
   */
  epoch = 0;

  private clear(): void {
    this.epoch += 1;
    for (const grow of [this.kind, this.live, this.frame, this.extent, this.plan, this.vertFrom, this.vertCount, this.verts, this.edgeFrom, this.edgeCount, this.edges, this.floor, this.floorPlan, this.floorLive, this.upright, this.hullFrom, this.hullCount, this.hulls]) grow.clear();
    this.blocks.clear();
    this.pieceTiles.clear();
    this.floorTiles.clear();
    this.dead = 0;
  }

  /** Takes a collider's records out of every answer. */
  private retire(handle: number): void {
    const block = this.blocks.get(handle);
    if (!block) return;
    this.blocks.delete(handle);
    for (let p = block.pieceFrom; p < block.pieceTo; p += 1) this.live.data[p] = 0;
    for (let f = block.floorFrom; f < block.floorTo; f += 1) this.floorLive.data[f] = 0;
    this.dead += block.pieceTo - block.pieceFrom + block.floorTo - block.floorFrom;
  }

  /** Reads one still collider into pieces and floors. */
  private read(collider: Collider): void {
    if (!isStill(collider)) return;
    const shape = worldShape(collider);
    if (!shape) return;
    const pieceFrom = this.kind.length;
    const floorFrom = this.floorLive.length;
    const { points, faces } = shape;
    const ground = this.physics.infoOf(collider)?.what === 'ground';
    const sensor = collider.isSensor();
    const mesh = (collider.shapeType() as number) === TRIMESH;
    const count = points.length / 3;
    // The middle, which a solid's faces are turned away from.
    let mx = 0;
    let my = 0;
    let mz = 0;
    for (let i = 0; i < count; i += 1) {
      mx += (points[i * 3] ?? 0) / count;
      my += (points[i * 3 + 1] ?? 0) / count;
      mz += (points[i * 3 + 2] ?? 0) / count;
    }
    // A solid is small enough for one up; a mesh (the castle's walls, the
    // slide) can be long enough for up to turn along it, so each face asks.
    upFor(mx, my, mz, _up);
    if (faces) {
      for (let i = 0; i < faces.length; i += 3) {
        const a = (faces[i] ?? 0) * 3;
        const b = (faces[i + 1] ?? 0) * 3;
        const c = (faces[i + 2] ?? 0) * 3;
        const ax = points[a] ?? 0;
        const ay = points[a + 1] ?? 0;
        const az = points[a + 2] ?? 0;
        const bx = points[b] ?? 0;
        const by = points[b + 1] ?? 0;
        const bz = points[b + 2] ?? 0;
        const cx = points[c] ?? 0;
        const cy = points[c + 1] ?? 0;
        const cz = points[c + 2] ?? 0;
        if (mesh && !ground) this.addSheet(ax, ay, az, bx, by, bz, cx, cy, cz);
        if (sensor) continue;
        // Is this face somewhere to stand? A mesh's triangle is two-sided (a
        // floor whichever way it is wound); a solid's face only from outside.
        let nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
        let ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
        let nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        const length = Math.hypot(nx, ny, nz);
        if (length < 1e-12) continue;
        nx /= length;
        ny /= length;
        nz /= length;
        const fx = (ax + bx + cx) / 3;
        const fy = (ay + by + cy) / 3;
        const fz = (az + bz + cz) / 3;
        if (!mesh && nx * (fx - mx) + ny * (fy - my) + nz * (fz - mz) < 0) {
          nx = -nx;
          ny = -ny;
          nz = -nz;
        }
        if (mesh) upFor(fx, fy, fz, _up);
        const lean = nx * _up.x + ny * _up.y + nz * _up.z;
        if ((mesh ? Math.abs(lean) : lean) >= steepestFloorCos()) this.addFloor(ax, ay, az, bx, by, bz, cx, cy, cz);
      }
    }
    if (!mesh && !ground) {
      // A box or a hull (or a sensor): one piece, with an inside.
      this.addSolid(points, faces, mx, my, mz, sensor ? PIECE_CLOSURE : PIECE_SOLID);
    }
    this.blocks.set(collider.handle, { pieceFrom, pieceTo: this.kind.length, floorFrom, floorTo: this.floorLive.length });
  }

  /** Room for one more piece's fixed-size records; returns its number. */
  private beginPiece(kind: number, cx: number, cy: number, cz: number): number {
    const p = this.kind.length;
    this.kind.push(kind);
    this.live.push(1);
    upFor(cx, cy, cz, _up);
    // Across: world x laid flat against up, then up × across.
    const dot = _up.x;
    let ax = 1 - dot * _up.x;
    let ay = -dot * _up.y;
    let az = -dot * _up.z;
    const length = Math.hypot(ax, ay, az);
    ax /= length;
    ay /= length;
    az /= length;
    const bx = _up.y * az - _up.z * ay;
    const by = _up.z * ax - _up.x * az;
    const bz = _up.x * ay - _up.y * ax;
    this.frame.room(12);
    const f = this.frame.data;
    const at = this.frame.length;
    f[at] = cx;
    f[at + 1] = cy;
    f[at + 2] = cz;
    f[at + 3] = _up.x;
    f[at + 4] = _up.y;
    f[at + 5] = _up.z;
    f[at + 6] = ax;
    f[at + 7] = ay;
    f[at + 8] = az;
    f[at + 9] = bx;
    f[at + 10] = by;
    f[at + 11] = bz;
    this.frame.length += 12;
    this.vertFrom.push(this.verts.length / 3);
    return p;
  }

  /** A world point into piece `p`'s frame, appended to its vertices; tracks its extents. */
  private pushVert(p: number, x: number, y: number, z: number, box: Float64Array, plan: Float64Array): void {
    const f = this.frame.data;
    const o = p * 12;
    const dx = x - (f[o] ?? 0);
    const dy = y - (f[o + 1] ?? 0);
    const dz = z - (f[o + 2] ?? 0);
    const h = dx * (f[o + 3] ?? 0) + dy * (f[o + 4] ?? 0) + dz * (f[o + 5] ?? 0);
    const a = dx * (f[o + 6] ?? 0) + dy * (f[o + 7] ?? 0) + dz * (f[o + 8] ?? 0);
    const b = dx * (f[o + 9] ?? 0) + dy * (f[o + 10] ?? 0) + dz * (f[o + 11] ?? 0);
    this.verts.push(a);
    this.verts.push(b);
    this.verts.push(h);
    if (a < (box[0] ?? 0)) box[0] = a;
    if (a > (box[1] ?? 0)) box[1] = a;
    if (b < (box[2] ?? 0)) box[2] = b;
    if (b > (box[3] ?? 0)) box[3] = b;
    if (h < (box[4] ?? 0)) box[4] = h;
    if (h > (box[5] ?? 0)) box[5] = h;
    if (x < (plan[0] ?? 0)) plan[0] = x;
    if (z < (plan[1] ?? 0)) plan[1] = z;
    if (x > (plan[2] ?? 0)) plan[2] = x;
    if (z > (plan[3] ?? 0)) plan[3] = z;
  }

  private readonly box = new Float64Array(6);
  private readonly planBox = new Float64Array(4);

  private resetBoxes(): void {
    const box = this.box;
    box[0] = Infinity;
    box[1] = -Infinity;
    box[2] = Infinity;
    box[3] = -Infinity;
    box[4] = Infinity;
    box[5] = -Infinity;
    const plan = this.planBox;
    plan[0] = Infinity;
    plan[1] = Infinity;
    plan[2] = -Infinity;
    plan[3] = -Infinity;
  }

  private endPiece(p: number, vertices: number, edgesFrom: number): void {
    this.vertCount.push(vertices);
    this.readOutline(p, vertices);
    this.edgeFrom.push(edgesFrom);
    this.edgeCount.push(this.edges.length / 2 - edgesFrom);
    for (let i = 0; i < 6; i += 1) this.extent.push(this.box[i] ?? 0);
    for (let i = 0; i < 4; i += 1) this.plan.push(this.planBox[i] ?? 0);
    this.index(this.pieceTiles, p, this.planBox[0] ?? 0, this.planBox[1] ?? 0, this.planBox[2] ?? 0, this.planBox[3] ?? 0);
  }

  /** Piece `p`'s whole outline from above, and whether it is an upright prism ({@link upright}). */
  private readOutline(p: number, count: number): void {
    const from = (this.vertFrom.data[p] ?? 0) * 3;
    const v = this.verts.data;
    this.hullFrom.push(this.hulls.length / 2);
    if (this.kind.data[p] === PIECE_SHEET) {
      this.hullCount.push(0);
      this.upright.push(0);
      return;
    }
    if (_pts.length < count * 2) _pts = new Float64Array(count * 4);
    for (let i = 0; i < count; i += 1) {
      _pts[i * 2] = v[from + i * 3] ?? 0;
      _pts[i * 2 + 1] = v[from + i * 3 + 1] ?? 0;
    }
    if (_hull.length < count * 4 + 4) _hull = new Float64Array(count * 4 + 8);
    const n = convexHull(_pts, count, _hull);
    this.hullCount.push(n);
    for (let i = 0; i < n * 2; i += 1) this.hulls.push(_hull[i] ?? 0);
    // Upright: each vertex at an end of the piece's height, with a vertex at
    // the other end straight over or under it.
    const low = this.box[4] ?? 0;
    const high = this.box[5] ?? 0;
    let upright = high - low > UPRIGHT_TOLERANCE;
    for (let i = 0; i < count && upright; i += 1) {
      const h = v[from + i * 3 + 2] ?? 0;
      const atLow = Math.abs(h - low) <= UPRIGHT_TOLERANCE;
      if (!atLow && Math.abs(h - high) > UPRIGHT_TOLERANCE) {
        upright = false;
        break;
      }
      const other = atLow ? high : low;
      const a = v[from + i * 3] ?? 0;
      const b = v[from + i * 3 + 1] ?? 0;
      let paired = false;
      for (let j = 0; j < count && !paired; j += 1) {
        paired =
          Math.abs((v[from + j * 3 + 2] ?? 0) - other) <= UPRIGHT_TOLERANCE &&
          Math.abs((v[from + j * 3] ?? 0) - a) <= UPRIGHT_TOLERANCE &&
          Math.abs((v[from + j * 3 + 1] ?? 0) - b) <= UPRIGHT_TOLERANCE;
      }
      upright = paired;
    }
    this.upright.push(upright ? 1 : 0);
  }

  private addSheet(ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number): void {
    const p = this.beginPiece(PIECE_SHEET, (ax + bx + cx) / 3, (ay + by + cy) / 3, (az + bz + cz) / 3);
    this.resetBoxes();
    this.pushVert(p, ax, ay, az, this.box, this.planBox);
    this.pushVert(p, bx, by, bz, this.box, this.planBox);
    this.pushVert(p, cx, cy, cz, this.box, this.planBox);
    const edgesFrom = this.edges.length / 2;
    this.edges.push(0);
    this.edges.push(1);
    this.edges.push(1);
    this.edges.push(2);
    this.edges.push(2);
    this.edges.push(0);
    this.endPiece(p, 3, edgesFrom);
  }

  private addSolid(points: Float64Array, faces: Uint32Array | null, mx: number, my: number, mz: number, kind: number): void {
    const p = this.beginPiece(kind, mx, my, mz);
    this.resetBoxes();
    const count = points.length / 3;
    for (let i = 0; i < count; i += 1) this.pushVert(p, points[i * 3] ?? 0, points[i * 3 + 1] ?? 0, points[i * 3 + 2] ?? 0, this.box, this.planBox);
    const edgesFrom = this.edges.length / 2;
    if (faces) {
      const seen = new Set<number>();
      for (let i = 0; i < faces.length; i += 3) {
        for (let k = 0; k < 3; k += 1) {
          const u = faces[i + k] ?? 0;
          const v = faces[i + ((k + 1) % 3)] ?? 0;
          const key = u < v ? u * count + v : v * count + u;
          if (seen.has(key)) continue;
          seen.add(key);
          this.edges.push(u);
          this.edges.push(v);
        }
      }
    } else {
      // No faces to read edges from: every pair, which a cut through it still answers exactly.
      for (let u = 0; u < count; u += 1) {
        for (let v = u + 1; v < count; v += 1) {
          this.edges.push(u);
          this.edges.push(v);
        }
      }
    }
    this.endPiece(p, count, edgesFrom);
  }

  private addFloor(ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number): void {
    const f = this.floorLive.length;
    this.floorLive.push(1);
    this.floor.room(9);
    const d = this.floor.data;
    const at = this.floor.length;
    d[at] = ax;
    d[at + 1] = ay;
    d[at + 2] = az;
    d[at + 3] = bx;
    d[at + 4] = by;
    d[at + 5] = bz;
    d[at + 6] = cx;
    d[at + 7] = cy;
    d[at + 8] = cz;
    this.floor.length += 9;
    const minX = Math.min(ax, bx, cx);
    const minZ = Math.min(az, bz, cz);
    const maxX = Math.max(ax, bx, cx);
    const maxZ = Math.max(az, bz, cz);
    this.floorPlan.push(minX);
    this.floorPlan.push(minZ);
    this.floorPlan.push(maxX);
    this.floorPlan.push(maxZ);
    this.index(this.floorTiles, f, minX, minZ, maxX, maxZ);
  }

  private index(tiles: Map<number, number[]>, id: number, minX: number, minZ: number, maxX: number, maxZ: number): void {
    const fromX = Math.floor(minX / TILE) + TILE_OFFSET;
    const toX = Math.floor(maxX / TILE) + TILE_OFFSET;
    const fromZ = Math.floor(minZ / TILE) + TILE_OFFSET;
    const toZ = Math.floor(maxZ / TILE) + TILE_OFFSET;
    for (let tx = fromX; tx <= toX; tx += 1) {
      for (let tz = fromZ; tz <= toZ; tz += 1) {
        const key = tx * 65536 + tz;
        const list = tiles.get(key);
        if (list) list.push(id);
        else tiles.set(key, [id]);
      }
    }
  }

  /** Every live piece whose plan extent may reach the rectangle, once each. */
  forEachPiece(minX: number, minZ: number, maxX: number, maxZ: number, visit: (piece: number) => void): void {
    if (this.pieceSeen.length < this.kind.length) this.pieceSeen = new Int32Array(this.kind.data.length);
    this.walk(this.pieceTiles, this.pieceSeen, this.live.data, minX, minZ, maxX, maxZ, visit);
  }

  /** Every live floor whose plan extent may reach the rectangle, once each. */
  forEachFloor(minX: number, minZ: number, maxX: number, maxZ: number, visit: (floor: number) => void): void {
    if (this.floorSeen.length < this.floorLive.length) this.floorSeen = new Int32Array(this.floorLive.data.length);
    this.walk(this.floorTiles, this.floorSeen, this.floorLive.data, minX, minZ, maxX, maxZ, visit);
  }

  private walk(
    tiles: Map<number, number[]>,
    seen: Int32Array,
    live: Uint8Array,
    minX: number,
    minZ: number,
    maxX: number,
    maxZ: number,
    visit: (id: number) => void,
  ): void {
    this.query += 1;
    const query = this.query;
    const fromX = Math.floor(minX / TILE) + TILE_OFFSET;
    const toX = Math.floor(maxX / TILE) + TILE_OFFSET;
    const fromZ = Math.floor(minZ / TILE) + TILE_OFFSET;
    const toZ = Math.floor(maxZ / TILE) + TILE_OFFSET;
    for (let tx = fromX; tx <= toX; tx += 1) {
      for (let tz = fromZ; tz <= toZ; tz += 1) {
        const list = tiles.get(tx * 65536 + tz);
        if (!list) continue;
        for (const id of list) {
          if (seen[id] === query || live[id] !== 1) continue;
          seen[id] = query;
          visit(id);
        }
      }
    }
  }

  /**
   * **What of piece `p` lies between heights `low` and `high` of its own
   * frame, seen from above**: the outline of that cut, as a convex polygon
   * of `(a, b)` points in {@link outline}, anticlockwise; returns how many points (0:
   * nothing of it is there; 1 or 2: a point or a segment, for a sheet stood
   * on its edge). Exact for every piece: a solid's cut is the convex hull of
   * its vertices inside the band and its edges' crossings of the band's two
   * faces; a sheet's is the triangle clipped to the band.
   */
  bandOutline(p: number, low: number, high: number): number {
    const v = this.verts.data;
    const from = (this.vertFrom.data[p] ?? 0) * 3;
    const count = this.vertCount.data[p] ?? 0;
    const e = this.edges.data;
    const edgeFrom = (this.edgeFrom.data[p] ?? 0) * 2;
    const edges = this.edgeCount.data[p] ?? 0;
    const pts = _pts.length >= (count + edges * 2) * 2 ? _pts : (_pts = new Float64Array((count + edges * 2) * 4));
    let n = 0;
    for (let i = 0; i < count; i += 1) {
      const h = v[from + i * 3 + 2] ?? 0;
      if (h >= low && h <= high) {
        pts[n * 2] = v[from + i * 3] ?? 0;
        pts[n * 2 + 1] = v[from + i * 3 + 1] ?? 0;
        n += 1;
      }
    }
    for (let k = 0; k < edges; k += 1) {
      const i = from + (e[edgeFrom + k * 2] ?? 0) * 3;
      const j = from + (e[edgeFrom + k * 2 + 1] ?? 0) * 3;
      const hi = v[i + 2] ?? 0;
      const hj = v[j + 2] ?? 0;
      for (const level of [low, high]) {
        if ((hi - level) * (hj - level) >= 0) continue;
        const t = (level - hi) / (hj - hi);
        pts[n * 2] = (v[i] ?? 0) + ((v[j] ?? 0) - (v[i] ?? 0)) * t;
        pts[n * 2 + 1] = (v[i + 1] ?? 0) + ((v[j + 1] ?? 0) - (v[i + 1] ?? 0)) * t;
        n += 1;
      }
    }
    if (this.outline.length < n * 2 + 2) this.outline = new Float64Array(n * 4 + 8);
    return convexHull(pts, n, this.outline);
  }

  /** {@link bandOutline}'s answer: its points, `(a, b)` each. Overwritten by the next. */
  outline = new Float64Array(64);
}

let _pts = new Float64Array(256);
let _hull = new Float64Array(256);
let _order = new Int32Array(64);

/** How far off an upright prism a piece may be and still be read as one, metres: a centimetre, against a half-metre lattice. */
const UPRIGHT_TOLERANCE = 0.01;

/**
 * The convex hull of `n` points `(x, y)` in `pts`, anticlockwise into `out`
 * (Andrew's monotone chain); returns its point count. Collinear and repeated
 * points are dropped, so a segment comes back as its two ends.
 */
function convexHull(pts: Float64Array, n: number, out: Float64Array): number {
  if (n === 0) return 0;
  if (_order.length < n) _order = new Int32Array(n * 2);
  const order = _order;
  // Sorted by x then y — an insertion sort, as a cut has a few dozen points.
  for (let i = 0; i < n; i += 1) {
    const x = pts[i * 2] ?? 0;
    const y = pts[i * 2 + 1] ?? 0;
    let k = i;
    while (k > 0) {
      const o = order[k - 1] ?? 0;
      const ox = pts[o * 2] ?? 0;
      if (ox < x || (ox === x && (pts[o * 2 + 1] ?? 0) <= y)) break;
      order[k] = o;
      k -= 1;
    }
    order[k] = i;
  }
  // Out has room for 2n + 1 points; the hull is built in place (Andrew's
  // monotone chain: the lower chain, then the upper).
  let k = 0;
  for (let pass = 0; pass < 2; pass += 1) {
    const floor = pass === 0 ? 2 : k + 1;
    for (let s = pass === 0 ? 0 : n - 2; pass === 0 ? s < n : s >= 0; s += pass === 0 ? 1 : -1) {
      const i = order[s] ?? 0;
      const px = pts[i * 2] ?? 0;
      const py = pts[i * 2 + 1] ?? 0;
      while (k >= floor) {
        const ax = out[(k - 2) * 2] ?? 0;
        const ay = out[(k - 2) * 2 + 1] ?? 0;
        const bx = out[(k - 1) * 2] ?? 0;
        const by = out[(k - 1) * 2 + 1] ?? 0;
        if ((bx - ax) * (py - ay) - (by - ay) * (px - ax) > 1e-12) break;
        k -= 1;
      }
      out[k * 2] = px;
      out[k * 2 + 1] = py;
      k += 1;
    }
  }
  // The last point repeats the first.
  k -= 1;
  if (k < 1) k = 1;
  if (k === 2 && Math.abs((out[0] ?? 0) - (out[2] ?? 0)) < 1e-12 && Math.abs((out[1] ?? 0) - (out[3] ?? 0)) < 1e-12) k = 1;
  return k;
}

/**
 * **How far the point `(x, y)` is from the convex polygon** of `n` points in
 * `poly` (anticlockwise; 1 is a point, 2 a segment): 0 inside it.
 */
export function distanceToOutline(x: number, y: number, poly: Float64Array, n: number, from = 0): number {
  if (n <= 0) return Infinity;
  const o = from * 2;
  if (n === 1) return Math.hypot(x - (poly[o] ?? 0), y - (poly[o + 1] ?? 0));
  let inside = n >= 3;
  let best = Infinity;
  for (let i = 0; i < n; i += 1) {
    const ax = poly[o + i * 2] ?? 0;
    const ay = poly[o + i * 2 + 1] ?? 0;
    const j = i + 1 === n ? 0 : i + 1;
    const bx = poly[o + j * 2] ?? 0;
    const by = poly[o + j * 2 + 1] ?? 0;
    const ex = bx - ax;
    const ey = by - ay;
    const px = x - ax;
    const py = y - ay;
    if (ex * py - ey * px < 0) inside = false;
    const length = ex * ex + ey * ey;
    let t = length > 1e-18 ? (px * ex + py * ey) / length : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = px - ex * t;
    const dy = py - ey * t;
    const d = dx * dx + dy * dy;
    if (d < best) best = d;
    if (n === 2) break;
  }
  return inside ? 0 : Math.sqrt(best);
}

