/**
 * **The squares the item culler files the world into** (`world/itemCull.ts`).
 * A boot-safe leaf: the culler is a lazy chunk, but
 * what it files has to be laid out by square *before* it arrives — instances
 * are sorted by square where they are made (`core/tiledInstances.ts`), so a
 * square's instances are one contiguous run of the buffer the graphics card
 * already holds, and drawing a square is drawing a range of it.
 *
 * ## Why 8 metres
 *
 * Measured on park 5 (December 2026; `HANDOFF-item-cull.md`, "Grid squares"),
 * at #991's eight spots, by simulating every square size over the built park's
 * own triangles and instances. With each kind tested by its own bound inside a
 * square the frustum only partly holds, the main pass drew, on average:
 * 6 m 109k triangles, **8 m 115k**, 12 m 124k, 16 m 131k (everything: 685k;
 * one test per item: 93k). 8 m costs 6% more triangles than 6 m and has 44%
 * fewer squares to test each frame, which is the side of the trade the frame
 * time is on; past 8 m the triangles climb faster than the squares fall.
 *
 * ## One grid for every space
 *
 * The interiors are disjoint spaces hundreds of metres out (`world/spaces.ts`),
 * so the grid spans {@link GRID_HALF_M} each way and holds them all; a point
 * beyond it falls in the nearest edge square, which only costs it a looser
 * bound, never a wrong answer (every square carries the bound of what is
 * actually in it).
 *
 * ## Hilbert order
 *
 * Squares are ranked along a Hilbert curve, which keeps squares that are near
 * each other on the ground near each other in a buffer — so a view's visible
 * squares come out as fewer, longer runs. In the simulation, against plain row
 * order at #991's eight spots: fewer draws at six of the eight with no gap
 * bridged, and fewer wasted triangles at all eight when short gaps are.
 */
import type { InstancedMesh } from 'three';

/**
 * **The opt-out: "this culls itself, leave it out of the grid."** Put a reason
 * under this key in the `userData` of a mesh, or of any node above it, *before*
 * it is added to the scene:
 *
 * ```ts
 * farGround.userData[CULLS_ITSELF] = 'far ground: rebuilt round the camera';
 * ```
 *
 * The culler then never files it or anything under it: three draws it exactly
 * as it would with no culler, and `check:cull-audit` lists it as
 * `three:<reason>`. For anything that is built to be drawn whole, or whose
 * geometry is rewritten as the camera moves — a filed mesh is held to the
 * triangles it had when it was filed. Here, in a boot-safe leaf, so a marker
 * does not pull the culler's lazy chunk into the boot.
 */
export const CULLS_ITSELF = 'cullsItself';

/** The side of a square, in metres. */
export const CULL_SQUARE_M = 8;

/** How far the grid reaches from the origin each way, in metres. */
export const GRID_HALF_M = 2048;

/** Squares along each side of the grid: a power of two, for the Hilbert curve. */
export const GRID_SIDE = (2 * GRID_HALF_M) / CULL_SQUARE_M;

/** The column (or row) of the square holding world coordinate `v`, clamped to the grid. */
function cellOf(v: number): number {
  const c = Math.floor((v + GRID_HALF_M) / CULL_SQUARE_M);
  return c < 0 ? 0 : c >= GRID_SIDE ? GRID_SIDE - 1 : c;
}

/** The square holding world (x, z), as one integer: `row * GRID_SIDE + column`. */
export function squareOf(x: number, z: number): number {
  return cellOf(z) * GRID_SIDE + cellOf(x);
}

/** The world x of the west edge of square `square` (see {@link squareOf}). */
export function squareMinX(square: number): number {
  return (square % GRID_SIDE) * CULL_SQUARE_M - GRID_HALF_M;
}

/** The world z of the south edge of square `square`. */
export function squareMinZ(square: number): number {
  return Math.floor(square / GRID_SIDE) * CULL_SQUARE_M - GRID_HALF_M;
}

/** The square's place along the Hilbert curve: sort by this to lay squares out near their neighbours. */
export function squareRank(square: number): number {
  let x = square % GRID_SIDE;
  let y = Math.floor(square / GRID_SIDE);
  let d = 0;
  for (let s = GRID_SIDE >> 1; s > 0; s >>= 1) {
    const rx = (x & s) > 0 ? 1 : 0;
    const ry = (y & s) > 0 ? 1 : 0;
    d += s * s * ((3 * rx) ^ ry);
    // Rotate the quadrant so the curve joins up.
    if (ry === 0) {
      if (rx === 1) {
        x = GRID_SIDE - 1 - x;
        y = GRID_SIDE - 1 - y;
      }
      const t = x;
      x = y;
      y = t;
    }
  }
  return d;
}

/** {@link squareRank} of the square holding world (x, z). */
export function rankAt(x: number, z: number): number {
  return squareRank(squareOf(x, z));
}

const NUDGES = 'nudges';
const NUDGE_REACH = 'nudgeReach';
/** More changed ranges than this waiting to go to the card (a mesh not drawn for a while) become the whole buffer. */
const MOST_RANGES = 64;

/** Declares that instances of `mesh` may be nudged ({@link nudged}), never more than `reach` metres out of where they were filed. */
export function markNudgeable(mesh: InstancedMesh, reach: number): void {
  mesh.userData[NUDGES] = 0;
  mesh.userData[NUDGE_REACH] = reach;
}

/** How far outside where it was filed an instance of `mesh` may be drawn, metres. */
export function nudgeReachOf(mesh: InstancedMesh): number {
  return (mesh.userData[NUDGE_REACH] as number | undefined) ?? 0;
}

/** Instance `row` of `mesh` has been moved a little: sends its matrix to the card, and no more. */
export function nudged(mesh: InstancedMesh, row: number): void {
  const matrices = mesh.instanceMatrix;
  if (matrices.updateRanges.length >= MOST_RANGES) {
    matrices.clearUpdateRanges();
    matrices.addUpdateRange(0, matrices.array.length);
  } else {
    matrices.addUpdateRange(row * 16, 16);
  }
  matrices.needsUpdate = true;
  mesh.userData[NUDGES] = (mesh.userData[NUDGES] as number) + 1;
}

/**
 * **`mesh`'s instances' version, nudges left out**: what the culler and the
 * shadow cache compare, so a bush leaning out of her way is not a mesh that
 * has to be filed again.
 */
export function placedVersion(mesh: InstancedMesh): number {
  return mesh.instanceMatrix.version - ((mesh.userData[NUDGES] as number | undefined) ?? 0);
}
