import {
  BufferAttribute,
  DynamicDrawUsage,
  Frustum,
  InstancedBufferAttribute,
  Matrix4,
  Object3D,
  Vector3,
  VSMShadowMap,
  type BufferGeometry,
  type Camera,
  type DirectionalLight,
  type InstancedMesh,
  type Light,
  type Material,
  type Mesh,
  type Scene,
  type WebGLRenderer,
} from 'three';
import { HORIZON_ITEM_STRIDE, HorizonEye, writeHorizonItem } from './horizon';

/**
 * **Every drawn thing is an item, tested on its own, every frame.**
 *
 * Jim, December 2026: *"throw batches in the bin completely and treat
 * everything as an individual item, all the time."*
 *
 * Before this, three.js decided what to draw one *object* at a time, by one
 * bounding sphere, and the park was full of objects that were many things: an
 * `InstancedMesh` of every flower, a tile of bushes, a merged batch of benches
 * and signs, the whole terrain. Whenever one flower was on screen every flower
 * was drawn. Measured on seed 5 from the real follow camera, 31–55% of the
 * triangles three submitted belonged to things wholly off the screen.
 *
 * Here, just before the main pass, every **item** is asked two questions on
 * its own bounds:
 *
 * 1. **Is it on the screen?** Its bounding sphere against the camera's frustum.
 * 2. **Is it above the horizon?** Its sphere against the curve of the planet
 *    ({@link HorizonEye}, `world/horizon.ts`, which owns that maths).
 *
 * and only the survivors are drawn. An item is:
 *
 * - **one instance of an `InstancedMesh`** — a flower, a bush, a lamp, a bulb,
 *   a ball, a sleeper, a fence or wall piece. The survivors are written to the
 *   front of a second instance buffer, and the mesh draws that buffer with its
 *   count set to them. Same kind, one draw call: *drawing*, not deciding.
 * - **one piece of a big merged mesh** — the terrain, the paths, the rails, a
 *   static batch. A batch declares its own items, the props it was merged from
 *   ({@link declareItems}); anything else this big is cut into pieces of about
 *   {@link PIECE_SIZE_M} metres. The survivors' triangles are written to the
 *   front of a second index buffer and the mesh draws that.
 * - **any other mesh** — itself. three's own frustum test already asks the
 *   first question of it; this adds the horizon.
 *
 * ## Shadows still fall from what is off the screen
 *
 * The sun's shadow pass draws the same meshes, and a bush just off the left of
 * the picture throws its shadow onto the picture. So each mesh's buffer holds,
 * after the items she sees, the items **the shadow camera** sees, and the mesh
 * draws the longer prefix in the shadow pass (`onBeforeShadow`) and the shorter
 * one in the main pass. The horizon plays no part there: the sun is not the eye.
 *
 * ## Nothing outside the main pass sees any of this
 *
 * {@link apply} swaps the second buffers in; {@link restore} puts every mesh
 * back exactly as it was, straight after the main pass. Everything that writes
 * an instance, reads a matrix, raycasts a mesh or draws the scene another way
 * (the ferris car's second pass, a warm-up, a check) meets the original
 * buffers, the original counts and the original draw ranges.
 *
 * ## What is left to its owner
 *
 * A mesh with its own shadow hooks already decides per draw what it draws (the
 * crowd culls and packs its children itself, and asks the horizon too), so it
 * is left alone; so is anything skinned. A mesh that cannot be cut into pieces
 * (transparent without declared items, wireframe, morphing, with a partial draw
 * range, or sharing its geometry with another drawn mesh) is one item, asked
 * the horizon here and the frustum by three. None of these is ever drawn wrongly
 * by being left: they are simply drawn as three draws them.
 *
 * `?itemCull=0` turns it off, for a before-and-after.
 */

/**
 * The layer a mesh is moved to for a frame in which none of its items is on
 * the screen but some throw a shadow onto it: the main pass skips it entirely
 * (not even an empty draw), and the shadow pass, which tests layers against
 * the same camera, is let see it ({@link ItemCull}'s shadow-map wrap). Not 0,
 * 1 (`VIEWMODEL_LAYER`), 30 (`BATCHED_AWAY_LAYER`) or 31 (`check:cull-audit`).
 */
export const SHADOW_ONLY_LAYER = 29;

/** Edge of a piece a big merged mesh is cut into, metres: a path tile, a length of rail. */
export const PIECE_SIZE_M = 6;

/**
 * A mesh this wide (bounding radius, metres) and with this many triangles is
 * cut into pieces; a batch with declared items always is.
 */
const PIECE_ABOVE_RADIUS_M = 8;
const PIECE_ABOVE_TRIANGLES = 64;

/** Whether the URL asks for item culling (on unless `?itemCull=0`). */
export function itemCullRequested(search: string = typeof location === 'undefined' ? '' : location.search): boolean {
  return new URLSearchParams(search).get('itemCull') !== '0';
}

/** Declared items of a merged geometry: `[start, count]` in index entries, one per item. */
const declared = new WeakMap<BufferGeometry, readonly (readonly [number, number])[]>();

/**
 * Tells item culling what the items of a merged geometry are: each a run of
 * `count` index entries from `start`. A static batch calls it with the props it
 * merged, so each bench is culled as a bench rather than as a piece of ground.
 */
export function declareItems(geometry: BufferGeometry, ranges: readonly (readonly [number, number])[]): void {
  declared.set(geometry, ranges);
}

const protoBeforeShadow = Object3D.prototype.onBeforeShadow;
const protoAfterShadow = Object3D.prototype.onAfterShadow;

/** One plane set as `[nx, ny, nz, d] × 6`. */
type Planes = Float64Array;

const frustumScratch = new Frustum();
const matrixScratch = new Matrix4();

function planesOf(camera: Camera, out: Planes): Planes {
  matrixScratch.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  frustumScratch.setFromProjectionMatrix(matrixScratch, camera.coordinateSystem, camera.reversedDepth);
  frustumScratch.planes.forEach((plane, i) => {
    out[i * 4] = plane.normal.x;
    out[i * 4 + 1] = plane.normal.y;
    out[i * 4 + 2] = plane.normal.z;
    out[i * 4 + 3] = plane.constant;
  });
  return out;
}

/** Whether a sphere touches the volume the planes bound. */
function sphereIn(p: Planes, x: number, y: number, z: number, r: number): boolean {
  for (let i = 0; i < 24; i += 4) {
    if (p[i]! * x + p[i + 1]! * y + p[i + 2]! * z + p[i + 3]! < -r) return false;
  }
  return true;
}

/** The largest axis scale of the 4×4 matrix at `e[o..o+15]`. */
function maxScaleOf(e: ArrayLike<number>, o = 0): number {
  const sx = e[o]! * e[o]! + e[o + 1]! * e[o + 1]! + e[o + 2]! * e[o + 2]!;
  const sy = e[o + 4]! * e[o + 4]! + e[o + 5]! * e[o + 5]! + e[o + 6]! * e[o + 6]!;
  const sz = e[o + 8]! * e[o + 8]! + e[o + 9]! * e[o + 9]! + e[o + 10]! * e[o + 10]!;
  return Math.sqrt(Math.max(sx, sy, sz));
}

/** A matrix that draws nothing: every basis vector zero. */
function drawsNothing(a: ArrayLike<number>, o: number): boolean {
  return a[o] === 0 && a[o + 1] === 0 && a[o + 2] === 0 && a[o + 4] === 0 && a[o + 5] === 0 && a[o + 6] === 0 && a[o + 8] === 0 && a[o + 9] === 0 && a[o + 10] === 0;
}

function sameMatrix(a: Float64Array, e: ArrayLike<number>): boolean {
  for (let i = 0; i < 16; i += 1) if (a[i] !== e[i]) return false;
  return true;
}

function sameOrder(a: Int32Array, b: Int32Array, n: number): boolean {
  for (let i = 0; i < n; i += 1) if (a[i] !== b[i]) return false;
  return true;
}

/** World spheres and horizon records for `n` local spheres through `e`. */
function toWorld(local: Float64Array, n: number, e: ArrayLike<number>, world: Float64Array, horizon: Float64Array): void {
  const s = maxScaleOf(e);
  for (let i = 0; i < n; i += 1) {
    const x = local[i * 4]!, y = local[i * 4 + 1]!, z = local[i * 4 + 2]!;
    const wx = e[0]! * x + e[4]! * y + e[8]! * z + e[12]!;
    const wy = e[1]! * x + e[5]! * y + e[9]! * z + e[13]!;
    const wz = e[2]! * x + e[6]! * y + e[10]! * z + e[14]!;
    const wr = local[i * 4 + 3]! * s;
    world[i * 4] = wx;
    world[i * 4 + 1] = wy;
    world[i * 4 + 2] = wz;
    world[i * 4 + 3] = wr;
    writeHorizonItem(horizon, i * HORIZON_ITEM_STRIDE, wx, wy, wz, wr);
  }
}

/** What one frame's tests need: the view, the horizon, and where the sun's shadow looks. */
interface View {
  readonly planes: Planes;
  readonly eye: HorizonEye;
  /** One plane set per shadow-casting light; `null` = shadows want everything. */
  readonly shadows: Planes[] | null;
  readonly shadowsOn: boolean;
  readonly vsm: boolean;
  /** Items in the frustum that the horizon hid, this frame. */
  readonly counts: { horizon: number };
}

/** Instanced: its items are its instances. */
class InstancedItems {
  readonly mesh: InstancedMesh;
  private master: InstancedBufferAttribute;
  private masterVersion = -1;
  private masterColor: InstancedBufferAttribute | null = null;
  private masterColorVersion = -1;
  private readonly custom: { name: string; master: BufferAttribute; compact: BufferAttribute; version: number }[];
  private readonly compact: InstancedBufferAttribute;
  private compactColor: InstancedBufferAttribute | null = null;
  private readonly capacity: number;
  private readonly geometry: BufferGeometry;
  private count = -1;
  private local: Float64Array;
  private world: Float64Array;
  private horizon: Float64Array;
  private live: Uint8Array;
  private readonly worldKey = new Float64Array(16).fill(NaN);
  private order: Int32Array;
  private previous: Int32Array;
  private previousLength = -1;
  private previousMain = -1;
  private seen: Uint8Array;
  private readonly geometrySphere = { x: NaN, y: NaN, z: NaN, r: NaN };
  mainCount = 0;
  shadowCount = 0;
  /** Items this frame (live or not), for {@link ItemCull.last}. */
  items = 0;
  // What restore puts back.
  private savedCount = 0;
  private savedCulled = true;
  private savedMask = 1;
  private readonly widen: () => void;
  private readonly narrow: () => void;

  /** Whether this record swaps attributes that live on the geometry (so the geometry must be this mesh's alone). */
  readonly swapsGeometry: boolean;

  constructor(mesh: InstancedMesh) {
    this.mesh = mesh;
    this.master = mesh.instanceMatrix;
    this.capacity = this.master.count;
    this.compact = new InstancedBufferAttribute(new Float32Array(this.capacity * 16), 16);
    this.compact.setUsage(DynamicDrawUsage);
    this.custom = [];
    const geometry = mesh.geometry;
    this.geometry = geometry;
    for (const name of Object.keys(geometry.attributes)) {
      const attribute = geometry.attributes[name] as BufferAttribute & { isInstancedBufferAttribute?: boolean };
      if (!attribute.isInstancedBufferAttribute) continue;
      const Ctor = attribute.array.constructor as new (n: number) => Float32Array;
      const compact = new InstancedBufferAttribute(new Ctor(attribute.array.length), attribute.itemSize, attribute.normalized);
      compact.setUsage(DynamicDrawUsage);
      this.custom.push({ name, master: attribute, compact, version: -1 });
    }
    this.swapsGeometry = this.custom.length > 0;
    this.local = new Float64Array(this.capacity * 4);
    this.world = new Float64Array(this.capacity * 4);
    this.horizon = new Float64Array(this.capacity * HORIZON_ITEM_STRIDE);
    this.live = new Uint8Array(this.capacity);
    this.order = new Int32Array(this.capacity);
    this.previous = new Int32Array(this.capacity);
    this.seen = new Uint8Array(this.capacity);
    this.widen = () => {
      this.mesh.count = this.shadowCount;
    };
    this.narrow = () => {
      this.mesh.count = this.mainCount;
    };
  }

  /** Whether this record still describes the mesh (a writer may have swapped its buffers). */
  fits(mesh: InstancedMesh): boolean {
    if (mesh.geometry !== this.geometry || mesh.instanceMatrix !== this.master || mesh.instanceMatrix.count !== this.capacity) return false;
    for (const c of this.custom) if (mesh.geometry.attributes[c.name] !== c.master) return false;
    return true;
  }

  apply(view: View): void {
    const mesh = this.mesh;
    const n = Math.min(mesh.count, this.capacity);
    const geometry = mesh.geometry;
    if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
    const gs = geometry.boundingSphere!;
    const sphereMoved = gs.center.x !== this.geometrySphere.x || gs.center.y !== this.geometrySphere.y || gs.center.z !== this.geometrySphere.z || gs.radius !== this.geometrySphere.r;
    let localChanged = false;
    if (this.master.version !== this.masterVersion || n !== this.count || sphereMoved) {
      this.geometrySphere.x = gs.center.x;
      this.geometrySphere.y = gs.center.y;
      this.geometrySphere.z = gs.center.z;
      this.geometrySphere.r = gs.radius;
      const a = this.master.array;
      for (let i = 0; i < n; i += 1) {
        const o = i * 16;
        if (drawsNothing(a, o)) {
          this.live[i] = 0;
          continue;
        }
        this.live[i] = 1;
        const cx = gs.center.x, cy = gs.center.y, cz = gs.center.z;
        this.local[i * 4] = a[o]! * cx + a[o + 4]! * cy + a[o + 8]! * cz + a[o + 12]!;
        this.local[i * 4 + 1] = a[o + 1]! * cx + a[o + 5]! * cy + a[o + 9]! * cz + a[o + 13]!;
        this.local[i * 4 + 2] = a[o + 2]! * cx + a[o + 6]! * cy + a[o + 10]! * cz + a[o + 14]!;
        this.local[i * 4 + 3] = gs.radius * maxScaleOf(a, o);
      }
      this.count = n;
      this.masterVersion = this.master.version;
      localChanged = true;
    }
    const e = mesh.matrixWorld.elements;
    if (localChanged || !sameMatrix(this.worldKey, e)) {
      toWorld(this.local, n, e, this.world, this.horizon);
      this.worldKey.set(e);
    }

    // Her items first, then the ones only the sun's shadow camera wants.
    const w = this.world;
    let main = 0;
    for (let i = 0; i < n; i += 1) {
      this.seen[i] = 0;
      if (!this.live[i]) continue;
      if (!sphereIn(view.planes, w[i * 4]!, w[i * 4 + 1]!, w[i * 4 + 2]!, w[i * 4 + 3]!)) continue;
      if (view.eye.hides(this.horizon, i * HORIZON_ITEM_STRIDE)) {
        view.counts.horizon += 1;
        continue;
      }
      this.order[main++] = i;
      this.seen[i] = 1;
    }
    let shadow = main;
    if (view.shadowsOn && (mesh.castShadow || (mesh.receiveShadow && view.vsm))) {
      for (let i = 0; i < n; i += 1) {
        if (this.seen[i] || !this.live[i]) continue;
        if (view.shadows !== null) {
          let any = false;
          for (const planes of view.shadows) {
            if (sphereIn(planes, w[i * 4]!, w[i * 4 + 1]!, w[i * 4 + 2]!, w[i * 4 + 3]!)) {
              any = true;
              break;
            }
          }
          if (!any) continue;
        }
        this.order[shadow++] = i;
      }
    }
    this.mainCount = main;
    this.shadowCount = shadow;
    this.items = n;
    this.write(shadow, main);

    this.savedCount = mesh.count;
    this.savedCulled = mesh.frustumCulled;
    this.savedMask = mesh.layers.mask;
    mesh.instanceMatrix = this.compact;
    if (this.compactColor) mesh.instanceColor = this.compactColor;
    for (const c of this.custom) geometry.attributes[c.name] = c.compact;
    mesh.count = main;
    // The compact buffer is exactly what is drawn: three's whole-mesh test
    // would only re-ask a question already answered per item — and would
    // cache a bound computed from the compact buffer if it had none.
    mesh.frustumCulled = false;
    if (shadow === 0) mesh.layers.mask = 0;
    else if (main === 0) mesh.layers.mask = 1 << SHADOW_ONLY_LAYER;
    if (shadow > main) {
      mesh.onBeforeShadow = this.widen;
      mesh.onAfterShadow = this.narrow;
    }
  }

  /** Copies the ordered instances into the compact buffers, when anything changed. */
  private write(length: number, main: number): void {
    const mesh = this.mesh;
    const masterColor = mesh.instanceColor;
    if (masterColor !== this.masterColor) {
      this.masterColor = masterColor;
      this.masterColorVersion = -1;
      this.compactColor = masterColor ? new InstancedBufferAttribute(new Float32Array(masterColor.array.length), masterColor.itemSize) : null;
      this.compactColor?.setUsage(DynamicDrawUsage);
    }
    let dirty = length !== this.previousLength || main !== this.previousMain || !sameOrder(this.order, this.previous, length);
    if (this.master.version !== this.writtenMatrixVersion) dirty = true;
    if (masterColor && masterColor.version !== this.masterColorVersion) dirty = true;
    for (const c of this.custom) if (c.master.version !== c.version) dirty = true;
    if (!dirty) return;
    const from = this.master.array;
    const to = this.compact.array;
    for (let k = 0; k < length; k += 1) {
      const i = this.order[k]! * 16;
      const o = k * 16;
      for (let j = 0; j < 16; j += 1) to[o + j] = from[i + j]!;
    }
    this.compact.clearUpdateRanges();
    this.compact.addUpdateRange(0, Math.max(1, length) * 16);
    this.compact.needsUpdate = true;
    this.writtenMatrixVersion = this.master.version;
    if (masterColor && this.compactColor) {
      const size = masterColor.itemSize;
      const cf = masterColor.array;
      const ct = this.compactColor.array;
      for (let k = 0; k < length; k += 1) {
        const i = this.order[k]!;
        for (let j = 0; j < size; j += 1) ct[k * size + j] = cf[i * size + j]!;
      }
      this.compactColor.clearUpdateRanges();
      this.compactColor.addUpdateRange(0, Math.max(1, length) * size);
      this.compactColor.needsUpdate = true;
      this.masterColorVersion = masterColor.version;
    }
    for (const c of this.custom) {
      const size = c.master.itemSize;
      const cf = c.master.array;
      const ct = c.compact.array;
      for (let k = 0; k < length; k += 1) {
        const i = this.order[k]!;
        for (let j = 0; j < size; j += 1) ct[k * size + j] = cf[i * size + j]!;
      }
      c.compact.clearUpdateRanges();
      c.compact.addUpdateRange(0, Math.max(1, length) * size);
      c.compact.needsUpdate = true;
      c.version = c.master.version;
    }
    this.previous.set(this.order.subarray(0, length));
    this.previousLength = length;
    this.previousMain = main;
  }

  private writtenMatrixVersion = -1;

  restore(): void {
    const mesh = this.mesh;
    mesh.instanceMatrix = this.master;
    if (this.masterColor) mesh.instanceColor = this.masterColor;
    for (const c of this.custom) mesh.geometry.attributes[c.name] = c.master;
    mesh.count = this.savedCount;
    mesh.frustumCulled = this.savedCulled;
    mesh.layers.mask = this.savedMask;
    mesh.onBeforeShadow = protoBeforeShadow;
    mesh.onAfterShadow = protoAfterShadow;
  }
}

/** A big mesh, as pieces: its items are runs of its triangles. */
class PieceItems {
  readonly mesh: Mesh;
  private readonly geometry: BufferGeometry;
  private readonly source: BufferAttribute | null;
  private readonly sourceVersion: number;
  private readonly position: BufferAttribute;
  private readonly positionVersion: number;
  /** Index entries in piece order. */
  private readonly sorted: Uint32Array;
  private readonly pieceStart: Uint32Array;
  private readonly pieceCount: Uint32Array;
  private readonly pieces: number;
  private readonly local: Float64Array;
  private readonly world: Float64Array;
  private readonly horizon: Float64Array;
  private readonly worldKey = new Float64Array(16).fill(NaN);
  private readonly compact: BufferAttribute;
  private readonly order: Int32Array;
  private readonly previous: Int32Array;
  private readonly seen: Uint8Array;
  private previousLength = -1;
  private previousMain = -1;
  mainEntries = 0;
  shadowEntries = 0;
  /** Items this frame, and how many she sees, for {@link ItemCull.last}. */
  readonly items: number;
  mainItems = 0;
  private savedCount = Infinity;
  private savedMask = 1;
  private readonly widen: () => void;
  private readonly narrow: () => void;

  constructor(mesh: Mesh, pieceSize: number) {
    this.mesh = mesh;
    const geometry = mesh.geometry;
    this.geometry = geometry;
    this.source = geometry.index;
    this.sourceVersion = geometry.index ? geometry.index.version : -1;
    const position = geometry.getAttribute('position') as BufferAttribute;
    this.position = position;
    this.positionVersion = position.version;
    const corners = this.source ? this.source.count : position.count;
    const triangles = Math.floor(corners / 3);
    const corner = (k: number): number => (this.source ? this.source.getX(k) : k);

    // Which piece each triangle is in: a declared item, or a cell of space.
    const pieceOf = new Int32Array(triangles);
    const ranges = declared.get(geometry);
    let pieces = 0;
    if (ranges) {
      pieceOf.fill(-1);
      for (const [start, count] of ranges) {
        for (let t = Math.floor(start / 3); t < Math.floor((start + count) / 3) && t < triangles; t += 1) pieceOf[t] = pieces;
        pieces += 1;
      }
      // Anything no item claims is a piece of its own, so nothing is lost.
      let orphan = -1;
      for (let t = 0; t < triangles; t += 1) {
        if (pieceOf[t] !== -1) continue;
        if (orphan < 0) orphan = pieces++;
        pieceOf[t] = orphan;
      }
    } else {
      const cell = pieceSize / Math.max(1e-6, maxScaleOf(mesh.matrixWorld.elements));
      const cells = new Map<string, number>();
      for (let t = 0; t < triangles; t += 1) {
        const a = corner(t * 3), b = corner(t * 3 + 1), c = corner(t * 3 + 2);
        const x = (position.getX(a) + position.getX(b) + position.getX(c)) / 3;
        const y = (position.getY(a) + position.getY(b) + position.getY(c)) / 3;
        const z = (position.getZ(a) + position.getZ(b) + position.getZ(c)) / 3;
        const key = `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
        let id = cells.get(key);
        if (id === undefined) {
          id = pieces++;
          cells.set(key, id);
        }
        pieceOf[t] = id;
      }
    }
    this.pieces = pieces;
    this.items = pieces;
    this.pieceCount = new Uint32Array(pieces);
    for (let t = 0; t < triangles; t += 1) this.pieceCount[pieceOf[t]!]! += 3;
    this.pieceStart = new Uint32Array(pieces);
    for (let p = 1; p < pieces; p += 1) this.pieceStart[p] = this.pieceStart[p - 1]! + this.pieceCount[p - 1]!;
    const fill = new Uint32Array(pieces);
    this.sorted = new Uint32Array(triangles * 3);
    for (let t = 0; t < triangles; t += 1) {
      const p = pieceOf[t]!;
      const at = this.pieceStart[p]! + fill[p]!;
      this.sorted[at] = corner(t * 3);
      this.sorted[at + 1] = corner(t * 3 + 1);
      this.sorted[at + 2] = corner(t * 3 + 2);
      fill[p]! += 3;
    }

    // Each piece's sphere: the middle of its box, out to its farthest corner.
    this.local = new Float64Array(pieces * 4);
    for (let p = 0; p < pieces; p += 1) {
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      const s = this.pieceStart[p]!, end = s + this.pieceCount[p]!;
      for (let k = s; k < end; k += 1) {
        const v = this.sorted[k]!;
        const x = position.getX(v), y = position.getY(v), z = position.getZ(v);
        if (x < x0) x0 = x;
        if (y < y0) y0 = y;
        if (z < z0) z0 = z;
        if (x > x1) x1 = x;
        if (y > y1) y1 = y;
        if (z > z1) z1 = z;
      }
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
      let r2 = 0;
      for (let k = s; k < end; k += 1) {
        const v = this.sorted[k]!;
        const dx = position.getX(v) - cx, dy = position.getY(v) - cy, dz = position.getZ(v) - cz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > r2) r2 = d2;
      }
      this.local[p * 4] = cx;
      this.local[p * 4 + 1] = cy;
      this.local[p * 4 + 2] = cz;
      this.local[p * 4 + 3] = Math.sqrt(r2);
    }
    this.world = new Float64Array(pieces * 4);
    this.horizon = new Float64Array(pieces * HORIZON_ITEM_STRIDE);
    const Index = position.count > 65535 ? Uint32Array : Uint16Array;
    this.compact = new BufferAttribute(new Index(triangles * 3), 1);
    this.compact.setUsage(DynamicDrawUsage);
    this.order = new Int32Array(pieces);
    this.previous = new Int32Array(pieces);
    this.seen = new Uint8Array(pieces);
    this.widen = () => {
      this.geometry.drawRange.count = this.shadowEntries;
    };
    this.narrow = () => {
      this.geometry.drawRange.count = this.mainEntries;
    };
  }

  /**
   * Whether this record still describes the mesh: same geometry, same
   * triangles (by identity *and* version: a fresh attribute starts at version
   * 0 like the one it replaced), still drawn whole, and still one opaque
   * material (a fade to glass must not see triangles reordered by piece).
   * Anything else is the game's to decide again.
   */
  fits(mesh: Mesh): boolean {
    const geometry = mesh.geometry;
    if (geometry !== this.geometry || geometry.index !== this.source) return false;
    if (this.source && this.source.version !== this.sourceVersion) return false;
    const position = geometry.getAttribute('position') as BufferAttribute;
    if (position !== this.position || position.version !== this.positionVersion) return false;
    if (geometry.drawRange.start !== 0 || geometry.drawRange.count !== Infinity) return false;
    const material = mesh.material;
    if (Array.isArray(material) || (material as Material & { wireframe?: boolean }).wireframe) return false;
    return !material.transparent || declared.has(geometry);
  }

  apply(view: View): void {
    const mesh = this.mesh;
    const e = mesh.matrixWorld.elements;
    if (!sameMatrix(this.worldKey, e)) {
      toWorld(this.local, this.pieces, e, this.world, this.horizon);
      this.worldKey.set(e);
    }
    const w = this.world;
    let main = 0;
    let mainEntries = 0;
    for (let p = 0; p < this.pieces; p += 1) {
      this.seen[p] = 0;
      if (!sphereIn(view.planes, w[p * 4]!, w[p * 4 + 1]!, w[p * 4 + 2]!, w[p * 4 + 3]!)) continue;
      if (view.eye.hides(this.horizon, p * HORIZON_ITEM_STRIDE)) {
        view.counts.horizon += 1;
        continue;
      }
      this.order[main++] = p;
      mainEntries += this.pieceCount[p]!;
      this.seen[p] = 1;
    }
    let length = main;
    let shadowEntries = mainEntries;
    if (view.shadowsOn && (mesh.castShadow || (mesh.receiveShadow && view.vsm))) {
      for (let p = 0; p < this.pieces; p += 1) {
        if (this.seen[p]) continue;
        if (view.shadows !== null) {
          let any = false;
          for (const planes of view.shadows) {
            if (sphereIn(planes, w[p * 4]!, w[p * 4 + 1]!, w[p * 4 + 2]!, w[p * 4 + 3]!)) {
              any = true;
              break;
            }
          }
          if (!any) continue;
        }
        this.order[length++] = p;
        shadowEntries += this.pieceCount[p]!;
      }
    }
    if (length !== this.previousLength || main !== this.previousMain || !sameOrder(this.order, this.previous, length)) {
      const to = this.compact.array;
      let at = 0;
      const sorted = this.sorted;
      for (let k = 0; k < length; k += 1) {
        const p = this.order[k]!;
        const s = this.pieceStart[p]!;
        const end = s + this.pieceCount[p]!;
        for (let j = s; j < end; j += 1) to[at++] = sorted[j]!;
      }
      this.compact.clearUpdateRanges();
      this.compact.addUpdateRange(0, Math.max(1, at));
      this.compact.needsUpdate = true;
      this.previous.set(this.order.subarray(0, length));
      this.previousLength = length;
      this.previousMain = main;
    }
    this.mainEntries = mainEntries;
    this.shadowEntries = shadowEntries;
    this.mainItems = main;

    const geometry = this.geometry;
    this.savedCount = geometry.drawRange.count;
    this.savedMask = mesh.layers.mask;
    geometry.index = this.compact;
    geometry.drawRange.count = mainEntries;
    if (shadowEntries === 0) mesh.layers.mask = 0;
    else if (mainEntries === 0) mesh.layers.mask = 1 << SHADOW_ONLY_LAYER;
    if (shadowEntries > mainEntries) {
      mesh.onBeforeShadow = this.widen;
      mesh.onAfterShadow = this.narrow;
    }
  }

  restore(): void {
    this.geometry.index = this.source;
    this.geometry.drawRange.count = this.savedCount;
    this.mesh.layers.mask = this.savedMask;
    this.mesh.onBeforeShadow = protoBeforeShadow;
    this.mesh.onAfterShadow = protoAfterShadow;
  }
}

/**
 * A mesh with its own shadow hooks already decides per draw what it draws (the
 * crowd culls and packs its children itself, and asks the horizon too).
 */
const ownsItsDraw = (mesh: Mesh): boolean => mesh.onBeforeShadow !== protoBeforeShadow || mesh.onAfterShadow !== protoAfterShadow;

/** A mesh drawn whole: three asks the frustum of it; here, the horizon. */
class PlainItem {
  private readonly geometry: BufferGeometry;
  private readonly worldKey = new Float64Array(16).fill(NaN);
  private readonly record = new Float64Array(HORIZON_ITEM_STRIDE);
  private cx = NaN;
  private cy = NaN;
  private cz = NaN;
  private r = NaN;

  constructor(mesh: Mesh) {
    this.geometry = mesh.geometry;
  }

  fits(mesh: Mesh): boolean {
    return mesh.geometry === this.geometry;
  }

  hiddenFrom(mesh: Mesh, eye: HorizonEye): boolean {
    const geometry = this.geometry;
    if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
    const s = geometry.boundingSphere!;
    const me = mesh.matrixWorld.elements;
    if (s.center.x !== this.cx || s.center.y !== this.cy || s.center.z !== this.cz || s.radius !== this.r || !sameMatrix(this.worldKey, me)) {
      this.cx = s.center.x;
      this.cy = s.center.y;
      this.cz = s.center.z;
      this.r = s.radius;
      this.worldKey.set(me);
      const x = me[0]! * s.center.x + me[4]! * s.center.y + me[8]! * s.center.z + me[12]!;
      const y = me[1]! * s.center.x + me[5]! * s.center.y + me[9]! * s.center.z + me[13]!;
      const z = me[2]! * s.center.x + me[6]! * s.center.y + me[10]! * s.center.z + me[14]!;
      writeHorizonItem(this.record, 0, x, y, z, s.radius * maxScaleOf(me));
    }
    return eye.hides(this.record, 0);
  }
}

/** A mesh left to three entirely (skinned, or sharing buffers it would need swapped). */
class LeftItem {
  private readonly geometry: BufferGeometry;
  constructor(mesh: Mesh) {
    this.geometry = mesh.geometry;
  }
  fits(mesh: Mesh): boolean {
    return mesh.geometry === this.geometry;
  }
}

type MeshRecord = InstancedItems | PieceItems | PlainItem | LeftItem;

/** Whether a plain mesh may be cut into pieces: big, ordinary, opaque, drawn whole. */
function pieceable(mesh: Mesh): boolean {
  if (Array.isArray(mesh.material)) return false;
  const material = mesh.material;
  const geometry = mesh.geometry;
  if ((material as Material & { wireframe?: boolean }).wireframe) return false;
  // Pieces cut from space reorder triangles, which blending would show; a
  // batch's declared items keep their order (the survivors are drawn in it).
  if (material.transparent && !declared.has(geometry)) return false;
  const position = geometry.getAttribute('position') as BufferAttribute | undefined;
  if (!position || (position as unknown as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute) return false;
  if (geometry.drawRange.start !== 0 || geometry.drawRange.count !== Infinity) return false;
  if (Object.keys(geometry.morphAttributes).length > 0) return false;
  if (declared.has(geometry)) return true;
  const corners = geometry.index ? geometry.index.count : position.count;
  if (corners / 3 < PIECE_ABOVE_TRIANGLES) return false;
  if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
  return geometry.boundingSphere!.radius * maxScaleOf(mesh.matrixWorld.elements) > PIECE_ABOVE_RADIUS_M;
}

const eyeScratch = new Vector3();

/** The culler: {@link apply} before the main pass, {@link restore} after it. */
export class ItemCull {
  /** What each drawn mesh is to the culler, made the first frame it is drawn and kept while it {@link MeshRecord.fits}. */
  private readonly records = new WeakMap<Mesh, MeshRecord>();
  /**
   * The first mesh seen drawing each geometry, and the geometries more than
   * one drawn mesh shares. A record that swaps a geometry's own buffers (a
   * piece record's index, an instanced record's per-instance attributes) would
   * make every other mesh drawing it draw the first one's survivors, so a
   * shared geometry is never swapped.
   */
  private readonly firstUser = new WeakMap<BufferGeometry, Mesh>();
  private readonly shared = new WeakSet<BufferGeometry>();
  private readonly applied: (InstancedItems | PieceItems)[] = [];
  private readonly hidden: Mesh[] = [];
  private readonly hiddenMasks: number[] = [];
  private readonly eye = new HorizonEye();
  private readonly planes: Planes = new Float64Array(24);
  private readonly shadowPlanes: Planes[] = [];
  private readonly meshes: Mesh[] = [];
  private readonly meshRecords: MeshRecord[] = [];
  private readonly lights: Light[] = [];
  private readonly stack: Object3D[] = [];
  private scene: Scene | null = null;
  private sceneAutoUpdate = true;
  readonly enabled: boolean;
  /** What the last {@link apply} did, for a probe or a check. */
  readonly last = {
    /** Instances, pieces and declared props tested, plus plain meshes (one item each). */
    items: 0,
    /** Instances and pieces that survived for the main pass (plain meshes are left to three's frustum test). */
    drawn: 0,
    /** Items in the view that the horizon hid (instances, pieces, props and plain meshes). */
    horizon: 0,
    meshes: 0,
    pieced: 0,
    instanced: 0,
    ms: 0,
  };

  constructor(enabled = itemCullRequested()) {
    this.enabled = enabled;
  }

  /** The record for a mesh met for the first time, or whose geometry or buffers changed. */
  private recordFor(mesh: Mesh): MeshRecord {
    if ((mesh as Mesh & { isSkinnedMesh?: boolean }).isSkinnedMesh) return new LeftItem(mesh);
    const geometry = mesh.geometry;
    const first = this.firstUser.get(geometry);
    if (first === undefined) this.firstUser.set(geometry, mesh);
    else if (first !== mesh && !this.shared.has(geometry)) {
      this.shared.add(geometry);
      // The first user may already swap this geometry's buffers: not any more.
      const earlier = this.records.get(first);
      if (earlier instanceof PieceItems) this.records.set(first, new PlainItem(first));
      else if (earlier instanceof InstancedItems && earlier.swapsGeometry) this.records.set(first, new LeftItem(first));
    }
    const shared = this.shared.has(geometry);
    if ((mesh as InstancedMesh).isInstancedMesh) {
      const items = new InstancedItems(mesh as InstancedMesh);
      return shared && items.swapsGeometry ? new LeftItem(mesh) : items;
    }
    return !shared && pieceable(mesh) ? new PieceItems(mesh, PIECE_SIZE_M) : new PlainItem(mesh);
  }

  apply(scene: Scene, camera: Camera, renderer: WebGLRenderer): void {
    if (!this.enabled) return;
    const t0 = performance.now();
    this.letShadowsSeeTheirLayer(renderer);
    this.applying = true;
    // The matrices this frame will draw with — render would compute the same,
    // and is told not to do it twice.
    scene.updateMatrixWorld();
    camera.updateWorldMatrix(true, false);
    this.scene = scene;
    this.sceneAutoUpdate = scene.matrixWorldAutoUpdate;
    scene.matrixWorldAutoUpdate = false;

    planesOf(camera, this.planes);
    this.eye.set(eyeScratch.setFromMatrixPosition(camera.matrixWorld));

    // Walk what three will walk: visible subtrees, objects on the camera's layers.
    const meshes = this.meshes;
    meshes.length = 0;
    const lights = this.lights;
    lights.length = 0;
    const stack = this.stack;
    stack.length = 0;
    stack.push(scene);
    const mask = camera.layers.mask;
    while (stack.length > 0) {
      const object = stack.pop()!;
      if (!object.visible) continue;
      if ((object.layers.mask & mask) !== 0) {
        if ((object as Mesh).isMesh) meshes.push(object as Mesh);
        else if ((object as Light).isLight && (object as Light).castShadow) lights.push(object as Light);
      }
      const children = object.children;
      for (let i = children.length - 1; i >= 0; i -= 1) stack.push(children[i]!);
    }

    // Every record settled before any is applied: a newly met mesh may turn
    // out to share a geometry another record was about to swap.
    const records = this.meshRecords;
    records.length = meshes.length;
    for (let i = 0; i < meshes.length; i += 1) {
      const mesh = meshes[i]!;
      let record = this.records.get(mesh);
      if (record === undefined || !record.fits(mesh as InstancedMesh)) {
        record = this.recordFor(mesh);
        this.records.set(mesh, record);
      }
      records[i] = record;
    }

    // Where the sun's shadow camera looks this frame.
    const shadowsOn = renderer.shadowMap.enabled && lights.length > 0;
    let shadows: Planes[] | null = [];
    if (shadowsOn) {
      for (let i = 0; i < lights.length; i += 1) {
        const light = lights[i] as DirectionalLight;
        if (!light.isDirectionalLight) {
          shadows = null;
          break;
        }
        light.shadow.updateMatrices(light);
        const planes = this.shadowPlanes[i] ?? (this.shadowPlanes[i] = new Float64Array(24));
        planesOf(light.shadow.camera, planes);
        shadows.push(planes);
      }
    }
    const counts = { horizon: 0 };
    const view: View = { planes: this.planes, eye: this.eye, shadows, shadowsOn, vsm: renderer.shadowMap.type === VSMShadowMap, counts };

    let instanced = 0, pieced = 0, horizonHidden = 0, itemCount = 0, drawn = 0;
    for (let i = 0; i < meshes.length; i += 1) {
      const mesh = meshes[i]!;
      // Read again here, not in the first loop: a record made later in that
      // loop may have left an earlier one whole.
      const record = this.records.get(mesh)!;
      if (record instanceof LeftItem || ownsItsDraw(mesh)) continue;
      if (record instanceof InstancedItems) {
        record.apply(view);
        this.applied.push(record);
        instanced += 1;
        itemCount += record.items;
        drawn += record.mainCount;
        continue;
      }
      if (record instanceof PieceItems) {
        record.apply(view);
        this.applied.push(record);
        pieced += 1;
        itemCount += record.items;
        drawn += record.mainItems;
        continue;
      }
      itemCount += 1;
      if (!this.eye.active) continue;
      if (record.hiddenFrom(mesh, this.eye)) {
        this.hidden.push(mesh);
        this.hiddenMasks.push(mesh.layers.mask);
        // Off every layer: not drawn, nor into the shadow; its children still are.
        mesh.layers.mask = 0;
        horizonHidden += 1;
      }
    }
    this.last.meshes = meshes.length;
    this.last.instanced = instanced;
    this.last.pieced = pieced;
    this.last.horizon = horizonHidden + counts.horizon;
    this.last.items = itemCount;
    this.last.drawn = drawn;
    this.last.ms = performance.now() - t0;
  }

  /**
   * Whether `mesh` is drawn item by item in the pass now applied: its instance
   * count, instance buffer or index are the survivors'. For a check that audits
   * the frame as drawn (`check:cull-audit`); false outside {@link apply}.
   */
  cullsPerItem(mesh: Mesh): boolean {
    return this.applying && this.applied.some((record) => record.mesh === mesh);
  }

  /** Between {@link apply} and {@link restore}: the shadow pass may see {@link SHADOW_ONLY_LAYER}. */
  private applying = false;
  private readonly wrappedShadowMaps = new WeakSet<object>();

  /**
   * three's shadow pass tests each caster's layers against the *main* camera's,
   * so while a frame is applied the camera is let see {@link SHADOW_ONLY_LAYER}
   * for the shadow pass alone.
   */
  private letShadowsSeeTheirLayer(renderer: WebGLRenderer): void {
    const map = renderer.shadowMap;
    if (this.wrappedShadowMaps.has(map)) return;
    this.wrappedShadowMaps.add(map);
    const original = map.render;
    map.render = (lights, scene, camera) => {
      if (!this.applying) {
        original.call(map, lights, scene, camera);
        return;
      }
      const had = camera.layers.isEnabled(SHADOW_ONLY_LAYER);
      camera.layers.enable(SHADOW_ONLY_LAYER);
      try {
        original.call(map, lights, scene, camera);
      } finally {
        if (!had) camera.layers.disable(SHADOW_ONLY_LAYER);
      }
    };
  }

  restore(): void {
    this.applying = false;
    for (const items of this.applied) items.restore();
    this.applied.length = 0;
    for (let i = 0; i < this.hidden.length; i += 1) this.hidden[i]!.layers.mask = this.hiddenMasks[i]!;
    this.hidden.length = 0;
    this.hiddenMasks.length = 0;
    if (this.scene) this.scene.matrixWorldAutoUpdate = this.sceneAutoUpdate;
    this.scene = null;
  }
}
