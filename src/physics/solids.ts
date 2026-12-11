/**
 * **Solid shapes from what is drawn.**
 *
 * A builder never describes a solid's shape in numbers of its own: it hands
 * over the drawn object (a mesh, a group, an instance) and says how closely
 * the solid should follow it. These functions read the geometry it is drawn
 * with, through the matrices it is drawn at — the planet's tilt included — so
 * a solid cannot disagree with its drawing.
 *
 * - **`'box'`**: the tightest box round the drawing, in the drawing's own
 *   frame. For things that are boxes: crates, benches' seats, tables, walls.
 * - **`'hull'`**: the drawing shrink-wrapped, every hollow filled. For round
 *   and tapered things: trunks, posts, pots, statues, rocks.
 * - **`'mesh'`**: the drawing's own triangles. For anything she walks into,
 *   under or on: floors, stairs, ramps, arches, shells, the ground itself.
 *
 * Most games do exactly this: the render mesh is far too detailed to collide
 * with as it is, so each object picks a simpler collision shape that covers it.
 */
import type RAPIER_NS from '@dimforge/rapier3d-compat';
import { InstancedMesh, Matrix4, Mesh, Quaternion, Vector3, type BufferGeometry, type Object3D } from 'three';
import { isOutlineMesh } from '../art/style/materials';
import type { Rapier } from './rapier';

/**
 * How a drawing becomes a solid: `'box'`, the tightest box round it; `'hull'`,
 * the convex hull of its vertices; `'mesh'`, its own triangles; `'smooth'`, its
 * own triangles with the seams between them smoothed, for a surface something
 * slides along (the slide's chute): on a plain triangle mesh a sliding body is
 * caught a little by every edge it crosses, and down a chute drawn at two
 * segments a metre that adds up to a stop.
 */
export type SolidShape = 'box' | 'hull' | 'mesh' | 'smooth';

const _v = /* @__PURE__ */ new Vector3();
const _m = /* @__PURE__ */ new Matrix4();
const _instance = /* @__PURE__ */ new Matrix4();
const _position = /* @__PURE__ */ new Vector3();
const _rotation = /* @__PURE__ */ new Quaternion();
const _scale = /* @__PURE__ */ new Vector3();

/** One piece of drawn geometry and the matrix it is drawn at. */
export interface DrawnPiece {
  readonly geometry: BufferGeometry;
  readonly matrix: Matrix4;
}

/**
 * Every mesh at or under `drawn`, with its world matrix (each instance of an
 * instanced mesh separately). Matrices are brought up to date first.
 */
export function drawnPieces(drawn: Object3D | readonly Object3D[]): DrawnPiece[] {
  const roots = Array.isArray(drawn) ? (drawn as readonly Object3D[]) : [drawn as Object3D];
  const pieces: DrawnPiece[] = [];
  for (const root of roots) {
    root.updateWorldMatrix(true, true);
    root.traverse((object) => {
      if (object instanceof InstancedMesh) {
        for (let i = 0; i < object.count; i += 1) pieces.push(instancePiece(object, i));
      } else if (object instanceof Mesh && object.geometry.getAttribute('position') && !isOutlineMesh(object)) {
        // Its ink outline (an inverted hull drawn a little fatter) is not the
        // thing: a solid is the body as drawn.
        pieces.push({ geometry: object.geometry, matrix: object.matrixWorld.clone() });
      }
    });
  }
  return pieces;
}

/** One instance of an instanced mesh, as a piece. */
export function instancePiece(mesh: InstancedMesh, index: number): DrawnPiece {
  mesh.updateWorldMatrix(true, false);
  mesh.getMatrixAt(index, _instance);
  return { geometry: mesh.geometry, matrix: new Matrix4().multiplyMatrices(mesh.matrixWorld, _instance) };
}

/**
 * The collider for `pieces`, shaped `shape`, with every point first taken
 * through `toFrame` (world → the frame the collider lives in; the identity
 * for a static solid, the inverse of a mover's pose for a moving one).
 * `null` when the drawing has no volume to speak of (a hull of a flat
 * decal); the caller says what it was.
 */
export function colliderFor(R: Rapier, pieces: readonly DrawnPiece[], shape: SolidShape, toFrame?: Matrix4): RAPIER_NS.ColliderDesc | null {
  switch (shape) {
    case 'mesh':
      return meshCollider(R, pieces, toFrame, false);
    case 'smooth':
      return meshCollider(R, pieces, toFrame, true);
    case 'hull':
      return R.ColliderDesc.convexHull(points(pieces, toFrame));
    case 'box':
      return boxCollider(R, pieces, toFrame);
  }
}

/** Every vertex of every piece, through its matrix and then `toFrame`. */
function points(pieces: readonly DrawnPiece[], toFrame?: Matrix4): Float32Array {
  let count = 0;
  for (const piece of pieces) count += piece.geometry.getAttribute('position').count;
  const out = new Float32Array(count * 3);
  let at = 0;
  for (const piece of pieces) {
    const position = piece.geometry.getAttribute('position');
    _m.copy(piece.matrix);
    if (toFrame) _m.premultiply(toFrame);
    for (let i = 0; i < position.count; i += 1) {
      _v.fromBufferAttribute(position, i).applyMatrix4(_m);
      out[at++] = _v.x;
      out[at++] = _v.y;
      out[at++] = _v.z;
    }
  }
  return out;
}

/** The drawing's own triangles. */
function meshCollider(R: Rapier, pieces: readonly DrawnPiece[], toFrame: Matrix4 | undefined, smooth: boolean): RAPIER_NS.ColliderDesc | null {
  const vertices = points(pieces, toFrame);
  const indices: number[] = [];
  let base = 0;
  for (const piece of pieces) {
    const position = piece.geometry.getAttribute('position');
    const index = piece.geometry.getIndex();
    const flip = piece.matrix.determinant() < 0;
    const count = index ? index.count : position.count;
    for (let i = 0; i + 2 < count; i += 3) {
      const a = base + (index ? index.getX(i) : i);
      const b = base + (index ? index.getX(i + 1) : i + 1);
      const c = base + (index ? index.getX(i + 2) : i + 2);
      if (flip) indices.push(a, c, b);
      else indices.push(a, b, c);
    }
    base += position.count;
  }
  if (indices.length === 0) return null;
  return R.ColliderDesc.trimesh(
    vertices,
    new Uint32Array(indices),
    R.TriMeshFlags.MERGE_DUPLICATE_VERTICES |
      R.TriMeshFlags.DELETE_DEGENERATE_TRIANGLES |
      R.TriMeshFlags.DELETE_DUPLICATE_TRIANGLES |
      (smooth ? R.TriMeshFlags.FIX_INTERNAL_EDGES : 0),
  );
}

/**
 * The tightest box round the drawing, in the frame of its first piece (so a
 * box drawn turned or leaning is a box turned or leaning the same way).
 */
function boxCollider(R: Rapier, pieces: readonly DrawnPiece[], toFrame?: Matrix4): RAPIER_NS.ColliderDesc | null {
  const first = pieces[0];
  if (!first) return null;
  // The box's own frame: the first piece's pose (rotation and place, no scale),
  // in the frame the collider lives in.
  _m.copy(first.matrix);
  if (toFrame) _m.premultiply(toFrame);
  _m.decompose(_position, _rotation, _scale);
  const frame = new Matrix4().compose(_position, _rotation, new Vector3(1, 1, 1));
  const toBox = frame.clone().invert();
  if (toFrame) toBox.multiply(toFrame);
  const local = points(pieces, toBox);
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < local.length; i += 3) {
    minX = Math.min(minX, local[i]!);
    maxX = Math.max(maxX, local[i]!);
    minY = Math.min(minY, local[i + 1]!);
    maxY = Math.max(maxY, local[i + 1]!);
    minZ = Math.min(minZ, local[i + 2]!);
    maxZ = Math.max(maxZ, local[i + 2]!);
  }
  if (!Number.isFinite(minX)) return null;
  const centre = new Vector3((minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2).applyMatrix4(frame);
  return R.ColliderDesc.cuboid(Math.max(1e-3, (maxX - minX) / 2), Math.max(1e-3, (maxY - minY) / 2), Math.max(1e-3, (maxZ - minZ) / 2))
    .setTranslation(centre.x, centre.y, centre.z)
    .setRotation({ x: _rotation.x, y: _rotation.y, z: _rotation.z, w: _rotation.w });
}

/**
 * **The inside of a drawn shell, filled** — for a `'mesh'` solid. Its own
 * triangles are only a skin: a body wholly inside a closed piece touches none
 * of them, so to the physics it stands in clear air there. Nothing walks in
 * through the skin, but a put-down searching rings round its exit does pass
 * it, and on seed 5 it found room inside the hotel's crystal spire and
 * Sunny's head on the reptile house, where she could walk no more than
 * 1.4 m (check:exits on #895; main's own park has the same pockets).
 *
 * So every closed piece's inside is solid too: columns of boxes on a
 * {@link FILL_CELL} grid, each inside the piece at all four of its corners —
 * asked along a vertical line, counting the skin crossed going in against the
 * skin crossed coming out, so pieces drawn overlapping fill as their union
 * and an open sheet (the ground, a lawn) fills nothing. The boxes stay inside
 * the skin; the sliver they leave under it is narrower than any body. Only a
 * hollow at least {@link FILL_MIN_HEIGHT} tall is filled: a thinner one holds
 * nobody. `null` when no piece has an inside.
 */
export function fillFor(R: Rapier, pieces: readonly DrawnPiece[], toFrame?: Matrix4): RAPIER_NS.ColliderDesc | null {
  const shapes: RAPIER_NS.Shape[] = [];
  const positions: RAPIER_NS.Vector[] = [];
  const rotations: RAPIER_NS.Rotation[] = [];
  const still = { x: 0, y: 0, z: 0, w: 1 };
  for (const piece of pieces) {
    for (const box of insideBoxes(piece, toFrame)) {
      shapes.push(new R.Cuboid(box.halfX, box.halfY, box.halfZ));
      positions.push({ x: box.x, y: box.y, z: box.z });
      rotations.push(still);
    }
  }
  if (shapes.length === 0) return null;
  return R.ColliderDesc.compound(shapes, positions, rotations);
}

/** The fill's grid, metres: well under the narrowest body (a pet, 0.44 m across), so the sliver it leaves under the skin holds nobody. */
const FILL_CELL = 0.25;
/** A hollow no taller than this holds nobody, metres — a pet is 0.44 m across lying down. */
const FILL_MIN_HEIGHT = 0.44;
/** How far inside the skin the boxes stop, metres. */
const FILL_INSET = 0.02;
/** Off the grid's round numbers, so no line runs exactly down a drawn edge. */
const FILL_JITTER = 1.234e-4;

interface InsideBox {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly halfX: number;
  readonly halfY: number;
  readonly halfZ: number;
}

/** Spans of y inside the piece along a vertical line, lowest first. */
type Spans = readonly (readonly [number, number])[];

function insideBoxes(piece: DrawnPiece, toFrame?: Matrix4): InsideBox[] {
  const position = piece.geometry.getAttribute('position');
  const index = piece.geometry.getIndex();
  _m.copy(piece.matrix);
  if (toFrame) _m.premultiply(toFrame);
  const flip = _m.determinant() < 0;
  const world = new Float64Array(position.count * 3);
  for (let i = 0; i < position.count; i += 1) {
    _v.fromBufferAttribute(position, i).applyMatrix4(_m);
    world[i * 3] = _v.x;
    world[i * 3 + 1] = _v.y;
    world[i * 3 + 2] = _v.z;
  }
  const count = index ? index.count : position.count;
  const triangles: number[] = [];
  for (let i = 0; i + 2 < count; i += 3) {
    const a = index ? index.getX(i) : i;
    const b = index ? index.getX(i + 1) : i + 1;
    const c = index ? index.getX(i + 2) : i + 2;
    if (flip) triangles.push(a, c, b);
    else triangles.push(a, b, c);
  }
  if (triangles.length === 0) return [];
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < world.length; i += 3) {
    minX = Math.min(minX, world[i]!);
    maxX = Math.max(maxX, world[i]!);
    minZ = Math.min(minZ, world[i + 2]!);
    maxZ = Math.max(maxZ, world[i + 2]!);
  }
  const nx = Math.floor((maxX - minX) / FILL_CELL);
  const nz = Math.floor((maxZ - minZ) / FILL_CELL);
  if (nx < 1 || nz < 1) return [];
  const x0 = minX + ((maxX - minX) - nx * FILL_CELL) / 2 + FILL_JITTER;
  const z0 = minZ + ((maxZ - minZ) - nz * FILL_CELL) / 2 + FILL_JITTER * 1.7;
  // Each triangle filed under the grid lines its plan box covers, so a line
  // asks only its own few.
  const lines = (nx + 1) * (nz + 1);
  const filed: number[][] = Array.from({ length: lines }, () => []);
  for (let t = 0; t < triangles.length; t += 3) {
    const a = triangles[t]! * 3;
    const b = triangles[t + 1]! * 3;
    const c = triangles[t + 2]! * 3;
    const i0 = Math.max(0, Math.ceil((Math.min(world[a]!, world[b]!, world[c]!) - x0) / FILL_CELL));
    const i1 = Math.min(nx, Math.floor((Math.max(world[a]!, world[b]!, world[c]!) - x0) / FILL_CELL));
    const j0 = Math.max(0, Math.ceil((Math.min(world[a + 2]!, world[b + 2]!, world[c + 2]!) - z0) / FILL_CELL));
    const j1 = Math.min(nz, Math.floor((Math.max(world[a + 2]!, world[b + 2]!, world[c + 2]!) - z0) / FILL_CELL));
    for (let j = j0; j <= j1; j += 1) for (let i = i0; i <= i1; i += 1) filed[j * (nx + 1) + i]!.push(t);
  }
  const spansAt: Spans[] = new Array<Spans>(lines);
  for (let j = 0; j <= nz; j += 1) {
    for (let i = 0; i <= nx; i += 1) {
      const line = j * (nx + 1) + i;
      spansAt[line] = filed[line]!.length === 0 ? [] : spansAlong(x0 + i * FILL_CELL, z0 + j * FILL_CELL, filed[line]!, triangles, world);
    }
  }
  const boxes: InsideBox[] = [];
  for (let j = 0; j < nz; j += 1) {
    for (let i = 0; i < nx; i += 1) {
      const corner = (di: number, dj: number): Spans => spansAt[(j + dj) * (nx + 1) + i + di]!;
      let spans = common(common(corner(0, 0), corner(1, 0)), common(corner(0, 1), corner(1, 1)));
      spans = spans.filter(([lo, hi]) => hi - lo >= FILL_MIN_HEIGHT);
      for (const [lo, hi] of spans) {
        boxes.push({
          x: x0 + (i + 0.5) * FILL_CELL,
          y: (lo + hi) / 2,
          z: z0 + (j + 0.5) * FILL_CELL,
          halfX: FILL_CELL / 2 - FILL_INSET,
          halfY: (hi - lo) / 2 - FILL_INSET,
          halfZ: FILL_CELL / 2 - FILL_INSET,
        });
      }
    }
  }
  return boxes;
}

/**
 * Where the vertical line at `(x, z)` is inside the piece: the skin it
 * crosses facing down counts in, facing up counts out. A line that does not
 * come back out (an open sheet, a skin with a hole) is inside nothing.
 */
function spansAlong(x: number, z: number, filed: readonly number[], triangles: readonly number[], world: Float64Array): Spans {
  const crossings: [number, number][] = [];
  for (const t of filed) {
    const a = triangles[t]! * 3;
    const b = triangles[t + 1]! * 3;
    const c = triangles[t + 2]! * 3;
    const ax = world[a]!, az = world[a + 2]!;
    const bx = world[b]!, bz = world[b + 2]!;
    const cx = world[c]!, cz = world[c + 2]!;
    // Twice the plan area, signed: its sign is which way the face looks along y.
    const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    if (Math.abs(area) < 1e-12) continue;
    const u = ((bx - x) * (cz - z) - (cx - x) * (bz - z)) / area;
    const v = ((cx - x) * (az - z) - (ax - x) * (cz - z)) / area;
    const w = 1 - u - v;
    if (u < 0 || v < 0 || w < 0) continue;
    const y = u * world[a + 1]! + v * world[b + 1]! + w * world[c + 1]!;
    // Counter-clockwise from above (area < 0 in x-z order) faces up: crossing it going up is coming out.
    crossings.push([y, area < 0 ? -1 : 1]);
  }
  crossings.sort((p, q) => p[0] - q[0]);
  const spans: [number, number][] = [];
  let depth = 0;
  let from = 0;
  for (const [y, step] of crossings) {
    const was = depth;
    depth += step;
    if (was <= 0 && depth > 0) from = y;
    else if (was > 0 && depth <= 0) spans.push([from, y]);
  }
  return depth === 0 ? spans : [];
}

/** Where two sets of spans overlap. */
function common(p: Spans, q: Spans): Spans {
  const out: [number, number][] = [];
  for (const [plo, phi] of p) {
    for (const [qlo, qhi] of q) {
      const lo = Math.max(plo, qlo);
      const hi = Math.min(phi, qhi);
      if (hi > lo) out.push([lo, hi]);
    }
  }
  return out;
}
