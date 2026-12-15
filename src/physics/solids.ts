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
import { isBentOntoSphere } from '../world/geo/warp';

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
      // A drawing bent onto the planet (`geo/warp.ts`) is no longer a box: a
      // plinth's top follows the ground down at its corners, and the tightest
      // box round it would stand her on air there. Its hull is the bent box.
      if (pieces.some((piece) => isBentOntoSphere(piece.geometry))) {
        return R.ColliderDesc.convexHull(points(pieces, toFrame));
      }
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
