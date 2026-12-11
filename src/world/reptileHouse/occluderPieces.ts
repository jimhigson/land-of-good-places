import { BufferAttribute, BufferGeometry, type InterleavedBufferAttribute, type Material, type Mesh } from 'three';

/**
 * **A big occluder, cut into pieces for the shot solver's rays** (#825).
 *
 * The solver (`exhibitCamera.ts`) casts thousands of short rays — six round
 * every candidate eye, six round every sample of the way down to it — and
 * three.js tests a mesh by culling the ray against one bounding sphere and one
 * box round the *whole* mesh, then trying every triangle. A big baked mesh has
 * one big sphere: the claw machine's body (its cabinet and its pile of
 * capsules, 12,428 triangles) and its ink (12,334) were tried triangle by
 * triangle for every ray from anywhere near the machine, and the first Play
 * press of a visit was one frame of 161 ms on an M4 Pro, 612 ms under the
 * phone stand-in's 4x CPU throttle (profile: 136 ms of it the clearance
 * rays, `eyeTooClose`).
 *
 * Cut into pieces of a few dozen triangles, each with its own bounds, a ray
 * is culled against the few pieces it passes near and tries only theirs.
 * **The answers do not change**: every triangle is in exactly one piece, at
 * exactly the same float32 coordinates, drawn with the same material (so the
 * same side is culled), under the same world matrix; a piece is tried only
 * where the whole would have been, by the whole's own bounds, exactly as three
 * culls it (`exhibitCamera.ts`'s `PieceProxy`) — which matters, because a
 * mesh's bounds can be stale, and on the Reptile House's gecko wall fresh
 * ones let a piece find 8 blockers the whole never could; and its own bounds,
 * padded, rule out only rays that can hit none of its triangles. A geometry
 * whose positions are not plain float32 is left whole: copying a quantised
 * position into a float32 would round it.
 *
 * Cutting is O(triangles) and is done ahead of the solve, a slice at a time
 * ({@link cutPieces} is a generator), so it never makes a long frame of its
 * own; a geometry not yet cut is simply cast against whole, as it always was.
 * Repo search, 4 Dec 2026: nothing else here indexes a mesh's triangles for
 * rays (the ball pit's old `ballPhysics.ts` hashed balls, `NavGrid` is a walk lattice); the
 * solver's per-instance proxies are the precedent this extends.
 */

/**
 * Triangles a piece aims at. Measured on the claw machine's Play solve under
 * the 4x throttle (4 Dec 2026, two runs each): 256 → 62–67 ms in all, 128 →
 * 44.5, **64 → 35–37**, 32 → 28–31 but a slower worst slice (2.9–4.4 ms
 * against 64's 2.4), each piece a box and a sphere more for every ray to cull.
 */
export const PIECE_TRIANGLES = 64;
/** Metres a piece's bounds are padded by, past rounding at any coordinate in the park. */
const BOUND_PAD = 1e-5;
/** A geometry with no more triangles than this is cast against whole. */
export const CUT_FROM_TRIANGLES = 2 * PIECE_TRIANGLES;
/**
 * Triangles a slice of cutting handles before it yields: 2000 made a first
 * slice of 1.6 ms on the M4 Pro (6.8 ms under the 4x throttle), its code not
 * yet compiled by the engine.
 */
const TRIANGLES_PER_SLICE = 500;
/** A cell holding more than this many pieces' worth is cut again, finer, up to {@link MAX_DEPTH} times. */
const RECUT_FROM = 4 * PIECE_TRIANGLES;
const MAX_DEPTH = 3;
/** The most cells one grid may have. */
const MAX_CELLS = 4096;

type Position = BufferAttribute | InterleavedBufferAttribute;

interface Cut {
  readonly position: Position;
  readonly version: number;
  readonly index: BufferAttribute | null;
  readonly pieces: readonly BufferGeometry[];
}

const CUTS = new WeakMap<BufferGeometry, Cut>();

function positionOf(geometry: BufferGeometry): Position | null {
  return (geometry.getAttribute('position') as Position | undefined) ?? null;
}

/** A change count for the positions: an interleaved attribute's is its buffer's. */
function versionOf(position: Position): number {
  return 'isInterleavedBufferAttribute' in position && position.isInterleavedBufferAttribute ? position.data.version : (position as BufferAttribute).version;
}

/** Plain float32 positions, read exactly as three's raycast reads them. */
function exactlyCopyable(position: Position): boolean {
  if (position.normalized) return false;
  const array = 'isInterleavedBufferAttribute' in position && position.isInterleavedBufferAttribute ? position.data.array : (position as BufferAttribute).array;
  return array instanceof Float32Array;
}

/** The triangle range three's raycast walks for a one-material mesh: its draw range, clamped. */
function triangleRange(geometry: BufferGeometry, position: Position): { start: number; end: number } {
  const count = geometry.index ? geometry.index.count : position.count;
  const start = Math.max(0, geometry.drawRange.start);
  const end = Math.min(count, geometry.drawRange.start + geometry.drawRange.count);
  return { start, end };
}

/** How many triangles `mesh` is tried as, if it is a kind that can be cut — else 0. */
function cuttableTriangles(mesh: Mesh): number {
  const material = mesh.material as Material | Material[];
  if (Array.isArray(material)) return 0;
  const geometry = mesh.geometry;
  const position = positionOf(geometry);
  if (!position || !exactlyCopyable(position)) return 0;
  const { start, end } = triangleRange(geometry, position);
  return Math.max(0, Math.floor((end - start) / 3));
}

/** Whether `mesh` is worth cutting: big, one material, plain float32 positions. */
export function worthCutting(mesh: Mesh): boolean {
  return cuttableTriangles(mesh) > CUT_FROM_TRIANGLES;
}

/** `geometry`'s pieces, if it has been cut and has not changed since — else `null`: cast against it whole. */
export function piecesOf(geometry: BufferGeometry): readonly BufferGeometry[] | null {
  const cut = CUTS.get(geometry);
  const position = positionOf(geometry);
  if (!cut || !position || cut.position !== position || cut.version !== versionOf(position) || cut.index !== geometry.index) return null;
  return cut.pieces;
}

/**
 * **Cuts `geometry` into pieces**, a slice at a time: each `yield` is a place
 * the caller may stop for the frame. Does nothing if it is already cut.
 */
export function* cutPieces(geometry: BufferGeometry): Generator<void, void> {
  if (piecesOf(geometry)) return;
  const position = positionOf(geometry);
  if (!position || !exactlyCopyable(position)) return;
  const index = geometry.index;
  const version = versionOf(position);
  const { start, end } = triangleRange(geometry, position);
  const triangles = Math.max(0, Math.floor((end - start) / 3));
  const vertex = (t: number, corner: number): number => {
    const at = start + t * 3 + corner;
    return index ? index.getX(at) : at;
  };
  // Every triangle's middle.
  const middles = new Float32Array(triangles * 3);
  for (let t = 0; t < triangles; t += 1) {
    let x = 0;
    let y = 0;
    let z = 0;
    for (let corner = 0; corner < 3; corner += 1) {
      const v = vertex(t, corner);
      x += position.getX(v);
      y += position.getY(v);
      z += position.getZ(v);
    }
    middles[t * 3] = x / 3;
    middles[t * 3 + 1] = y / 3;
    middles[t * 3 + 2] = z / 3;
    if ((t + 1) % TRIANGLES_PER_SLICE === 0) yield;
  }
  const all = new Uint32Array(triangles);
  for (let t = 0; t < triangles; t += 1) all[t] = t;
  const groups: Uint32Array[] = [];
  yield* bin(all, middles, groups, 0);
  const pieces: BufferGeometry[] = [];
  let written = 0;
  for (const group of groups) {
    const out = new Float32Array(group.length * 9);
    for (let k = 0; k < group.length; k += 1) {
      const t = group[k]!;
      for (let corner = 0; corner < 3; corner += 1) {
        const v = vertex(t, corner);
        out[k * 9 + corner * 3] = position.getX(v);
        out[k * 9 + corner * 3 + 1] = position.getY(v);
        out[k * 9 + corner * 3 + 2] = position.getZ(v);
      }
    }
    const piece = new BufferGeometry();
    piece.setAttribute('position', new BufferAttribute(out, 3));
    // Padded a hair: a piece's bounds only ever rule out a ray that can hit none of its
    // triangles, never one that grazes a triangle on their face (a flat piece's box is flat).
    piece.computeBoundingBox();
    piece.boundingBox?.expandByScalar(BOUND_PAD);
    piece.computeBoundingSphere();
    if (piece.boundingSphere) piece.boundingSphere.radius += BOUND_PAD;
    pieces.push(piece);
    written += group.length;
    if (written >= TRIANGLES_PER_SLICE) {
      written = 0;
      yield;
    }
  }
  // Changed while it was being cut: leave it whole, and let the next ask cut it again.
  if (versionOf(position) !== version || geometry.index !== index) return;
  CUTS.set(geometry, { position, version, index, pieces });
}

/**
 * Sorts `triangles` into the cells of a grid laid over their middles, about
 * {@link PIECE_TRIANGLES} to a cell, and each cell's list onto `out` — or, for
 * a crowded cell (the pile in the machine's pit), a finer grid of its own.
 */
function* bin(triangles: Uint32Array, middles: Float32Array, out: Uint32Array[], depth: number): Generator<void, void> {
  const n = triangles.length;
  if (n <= PIECE_TRIANGLES || depth > MAX_DEPTH) {
    out.push(triangles);
    return;
  }
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < n; k += 1) {
    const t = triangles[k]!;
    for (let axis = 0; axis < 3; axis += 1) {
      const value = middles[t * 3 + axis]!;
      if (value < min[axis]!) min[axis] = value;
      if (value > max[axis]!) max[axis] = value;
    }
  }
  const size = [0, 1, 2].map((axis) => max[axis]! - min[axis]!);
  const cells = gridFor(size, Math.min(MAX_CELLS, Math.ceil(n / PIECE_TRIANGLES)));
  const total = cells[0]! * cells[1]! * cells[2]!;
  if (total <= 1) {
    out.push(triangles);
    return;
  }
  const cellOf = new Uint32Array(n);
  const counts = new Uint32Array(total);
  for (let k = 0; k < n; k += 1) {
    const t = triangles[k]!;
    let cell = 0;
    for (let axis = 2; axis >= 0; axis -= 1) {
      const span = size[axis]!;
      const along = span > 0 ? (middles[t * 3 + axis]! - min[axis]!) / span : 0;
      cell = cell * cells[axis]! + Math.min(cells[axis]! - 1, Math.floor(along * cells[axis]!));
    }
    cellOf[k] = cell;
    counts[cell] = counts[cell]! + 1;
    if ((k + 1) % TRIANGLES_PER_SLICE === 0) yield;
  }
  const lists: Uint32Array[] = [];
  const fill = new Uint32Array(total);
  for (let cell = 0; cell < total; cell += 1) lists.push(new Uint32Array(counts[cell]!));
  for (let k = 0; k < n; k += 1) {
    const cell = cellOf[k]!;
    lists[cell]![fill[cell]!] = triangles[k]!;
    fill[cell] = fill[cell]! + 1;
  }
  for (const list of lists) {
    if (list.length === 0) continue;
    // A finer grid only where it can still part them: never for a cell that kept them all.
    if (list.length > RECUT_FROM && list.length < n) yield* bin(list, middles, out, depth + 1);
    else out.push(list);
  }
}

/**
 * Cells along each axis for about `wanted` cells over a box of `size`, as
 * near cubes as the box allows: an axis shorter than a cell's side is one
 * cell thick, and the side is worked out again over the axes left.
 */
function gridFor(size: readonly number[], wanted: number): number[] {
  const cells = [1, 1, 1];
  const open = [0, 1, 2].filter((axis) => size[axis]! > 0);
  for (let pass = 0; pass < 3 && open.length > 0; pass += 1) {
    const product = open.reduce((p, axis) => p * size[axis]!, 1);
    const side = Math.pow(product / Math.max(1, wanted), 1 / open.length);
    const thin = open.filter((axis) => size[axis]! < side);
    if (thin.length === 0 || thin.length === open.length) {
      for (const axis of open) cells[axis] = Math.max(1, Math.round(size[axis]! / side));
      return cells;
    }
    for (const axis of thin) open.splice(open.indexOf(axis), 1);
  }
  return cells;
}
