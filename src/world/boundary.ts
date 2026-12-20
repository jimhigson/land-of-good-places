import { registerFastEdgeTest } from './boundaryEdgeTest';
import { TAU } from '../core/mathUtils';
import { GENTLE_CURVATURE_RADIUS, PROFILE_SAMPLES, capAreaFactor, minCurvatureRadius, trueAreaOfRadii } from './boundaryProfile';
import { groundArc } from './terrain';
import { GROUND_SPHERE_RADIUS } from '../core/constants';
// Re-exported: every caller still asks the boundary for its profile rules.
export { GENTLE_CURVATURE_RADIUS, PROFILE_SAMPLES, minCurvatureRadius };
import { offeredParkFile, parkFileMissingReason } from './prebuilt/parkFileStore';
import { ParkUnavailable } from './prebuilt/parkUnavailable';
import { boundarySolver } from './prebuilt/solverPort';
import { parkFileProblem, unplain } from './prebuilt/plainData';
import { GARDEN_PLAY_RADIUS, PARK_ROOM_GROWTH, RIM_OUTSET_END, SPUR_PAVED_REACH } from '../core/constants';
import { ENTRANCE_ANGLE, ENTRANCE_WALL_RADIUS } from './entrance/layout';
import { PARK_RESTART, PARK_SEED, PARK_SEED_ASKED } from './parkManifest';

/** Axis-aligned extent of a boundary. */
export interface BoundaryExtent {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/**
 * **The shape of the park.**
 *
 * This was `rail/boundary.ts` — an interface cut so the rail generator would
 * not have to reopen when the park stopped being a circle (issue #115). It has
 * moved up here because it stopped being a rail concept the moment the terrain,
 * the player's clamp and the layout solver all had to ask the same question.
 *
 * `distanceToEdge` is signed like a signed distance field: positive inside, so
 * a corridor of width `w` fits wherever `distanceToEdge >= w`, and a caller
 * never has to know whether the edge is a circle, a polygon or a spline.
 *
 * **Its metres are true metres along the ground** ({@link edgeGap}): the edge
 * is drawn by plan radii, and a plan distance to it reads short by the lean's
 * cosine (the edge's distance is mostly radial, so 7-15% out by the wall).
 */
export interface ParkBoundary {
  /** Is (x, z) inside the park at all? */
  contains(x: number, z: number): boolean;
  /** True metres along the ground from (x, z) to the nearest edge. Positive inside, negative out. */
  distanceToEdge(x: number, z: number): number;
  /** Enclosed area in true square metres, along the planet — what "twice the park" is measured on. */
  readonly area: number;
  /** Length once round the edge. What the boundary wall has to cover. */
  readonly perimeter: number;
  /** Furthest the edge ever gets from the origin. Sizing terrain and meshes. */
  readonly maxRadius: number;
  /**
   * Axis-aligned extent of the edge, for anything that has to allocate a grid
   * over the whole space — `NavGrid`'s lattice, chiefly. A radius is not enough
   * once the shape is neither circular nor centred on the origin.
   */
  readonly extent: BoundaryExtent;
  /** The edge as a closed polygon, for anything that has to *draw* it. */
  outline(): readonly (readonly [number, number])[];
}

/** How near the planet's horizon a plan point may come before {@link edgeGap} stops trusting the sphere. */
const EDGE_GAP_HORIZON = GROUND_SPHERE_RADIUS * 0.995;

/**
 * **True metres along the ground from (x, z) to the edge point (qx, qz)** — the
 * one owner of how far "the edge" is, for every boundary here and the tests
 * that pin them. `groundArc` between the two columns; past the planet's
 * horizon (nothing walkable is), the plan distance, so it never goes NaN on a
 * terrain apron sampled far out.
 *
 * Callers find `(qx, qz)` as the plan-nearest edge point. That is the arc-nearest
 * along the edge's normal and within a second-order sliver of it obliquely, and
 * the arc to it is never shorter than the plan distance, so a plan lower bound
 * on the distance (`edgeCloserThan`'s cells) stays a lower bound.
 */
export function edgeGap(x: number, z: number, qx: number, qz: number): number {
  if (x * x + z * z >= EDGE_GAP_HORIZON * EDGE_GAP_HORIZON || qx * qx + qz * qz >= EDGE_GAP_HORIZON * EDGE_GAP_HORIZON) {
    return Math.hypot(qx - x, qz - z);
  }
  return groundArc(x, z, qx, qz);
}

/**
 * **The edge's inward normal at (x, z)**: the way that leads most directly
 * away from the nearest edge, as a unit vector in plan — the gradient of
 * {@link ParkBoundary.distanceToEdge}, by central differences a quarter-metre
 * wide. The Rail Race station turns its stairs to face along it
 * (`railRace/station.ts`).
 */
export function edgeInwardAt(boundary: ParkBoundary, x: number, z: number): [number, number] {
  const h = 0.25;
  const gx = boundary.distanceToEdge(x + h, z) - boundary.distanceToEdge(x - h, z);
  const gz = boundary.distanceToEdge(x, z + h) - boundary.distanceToEdge(x, z - h);
  const length = Math.hypot(gx, gz) || 1;
  return [gx / length, gz / length];
}

/**
 * A circle about the origin.
 *
 * Still here, and still the right answer for a *ride's* territory: the Sky
 * Cruiser is handed a much smaller circle than the park's own because the train
 * owns the band outside it. A ride's boundary is not the park's boundary.
 */
export function circleBoundary(radius: number, centreX = 0, centreZ = 0): ParkBoundary {
  return {
    contains: (x, z) => Math.hypot(x - centreX, z - centreZ) <= radius,
    distanceToEdge: (x, z) => {
      const dx = x - centreX;
      const dz = z - centreZ;
      const out = Math.hypot(dx, dz);
      // The nearest edge point is straight out from the centre (any, from the centre itself).
      const qx = out > 1e-9 ? centreX + (dx / out) * radius : centreX + radius;
      const qz = out > 1e-9 ? centreZ + (dz / out) * radius : centreZ;
      const gap = edgeGap(x, z, qx, qz);
      return out <= radius ? gap : -gap;
    },
    area: Math.PI * radius * radius,
    perimeter: TAU * radius,
    maxRadius: radius,
    extent: {
      minX: centreX - radius,
      maxX: centreX + radius,
      minZ: centreZ - radius,
      maxZ: centreZ + radius,
    },
    outline: () => {
      const points: [number, number][] = [];
      for (let i = 0; i < PROFILE_SAMPLES; i += 1) {
        const angle = (i / PROFILE_SAMPLES) * TAU;
        points.push([centreX + Math.cos(angle) * radius, centreZ + Math.sin(angle) * radius]);
      }
      return points;
    },
  };
}

/** An axis-aligned rectangle of a space's floor, world metres. */
export interface FloorRect {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/**
 * **A space whose edge is the edge of its floor** — the union of `rects`, for a
 * floor that does not stop at a wall: the castle's roof garden, whose battlement
 * is a low rampart over a drop of three hundred metres.
 *
 * **This is the map of that edge, not what holds her** (#891: the old engine's soft
 * leash, which `Building.boundTo` once set, is gone). On the roof garden what holds
 * her is solid: the kerb and merlons, `Shell.ts`'s `addRoofGuard` over them (up to
 * `ROOF_GUARD_TOP`, so no jump or bounce clears the stone) and its piece across the
 * slide's gap on the plate's edge line, and the lift's door. The park's edge is the
 * same: a physical solid (`Garden.ts`'s `PARK_EDGE_SOLID`), not this. What reads
 * this is whatever has to know how far a space reaches without walking it
 * (`spaceBounds.ts`). Positive inside, by the deepest rectangle's own margin;
 * outside, minus the distance to the nearest one.
 */
export function rectanglesBoundary(rects: readonly FloorRect[]): ParkBoundary {
  const inside = (rect: FloorRect, x: number, z: number): number => {
    const dx = Math.max(rect.minX - x, x - rect.maxX);
    const dz = Math.max(rect.minZ - z, z - rect.maxZ);
    if (dx <= 0 && dz <= 0) return -Math.max(dx, dz);
    return -Math.hypot(Math.max(dx, 0), Math.max(dz, 0));
  };
  const distanceToEdge = (x: number, z: number): number => {
    let best = -Infinity;
    for (const rect of rects) best = Math.max(best, inside(rect, x, z));
    return best;
  };
  const minX = Math.min(...rects.map((r) => r.minX));
  const maxX = Math.max(...rects.map((r) => r.maxX));
  const minZ = Math.min(...rects.map((r) => r.minZ));
  const maxZ = Math.max(...rects.map((r) => r.maxZ));
  const centreX = (minX + maxX) / 2;
  const centreZ = (minZ + maxZ) / 2;
  return {
    contains: (x, z) => distanceToEdge(x, z) >= 0,
    distanceToEdge,
    area: rects.reduce((sum, r) => sum + (r.maxX - r.minX) * (r.maxZ - r.minZ), 0),
    perimeter: rects.reduce((sum, r) => sum + 2 * (r.maxX - r.minX + r.maxZ - r.minZ), 0),
    maxRadius: Math.max(...rects.flatMap((r) => [Math.hypot(r.minX - centreX, r.minZ - centreZ), Math.hypot(r.maxX - centreX, r.maxZ - centreZ)])),
    extent: { minX, maxX, minZ, maxZ },
    outline: () => rects.flatMap((r): [number, number][] => [
      [r.minX, r.minZ],
      [r.maxX, r.minZ],
      [r.maxX, r.maxZ],
      [r.minX, r.maxZ],
    ]),
  };
}

// --------------------------------------------------------------- the profile


/**
 * Segments either side of the nearest vertex that get real point-to-segment
 * work in {@link profileBoundary}'s `distanceToEdge`.
 *
 * **Exported because the test needs the same number, and a second copy of it
 * would be this repo's most-reported bug** (CLAUDE.md, "Two definitions of one
 * thing, kept in step by hand"): `test/geo/boundaryDistance.test.ts` builds two
 * oracles that must refine over exactly this window, and a hand-copied `2` in
 * them would silently stop describing this function the day it changed — while
 * still passing, because both oracles would have moved together.
 */
export const REFINE = 2;

/**
 * A boundary given as a radius per bearing.
 *
 * Representing the park's edge as `r(theta)` is the thing Decision 4 warns
 * against for a *rail loop*, and for a good reason there: a track that has to
 * dip inward past an obstacle is not a function of bearing at all. The park's
 * edge is a different object. It encloses the origin once, it never doubles
 * back, and the whole point of it is to be gentle — so a radius per bearing is
 * not a limitation being smuggled in, it is an accurate description. It also
 * makes `contains` exact rather than a polygon test with a tolerance.
 *
 * ### The limit, and the ruling on it (5 August 2026)
 *
 * This is **star-shaped**: every ray from the centre crosses the edge exactly
 * once. It gives bays and waists, but it can never express a crescent,
 * horseshoe or kidney whose boundary wraps back past itself. Jim asked for a
 * park that could take "any arbitrary curved shape", so whether that limit is
 * one he would notice was a real question, and it was **measured rather than
 * argued**: for a polar curve the signed curvature numerator
 * `r^2 + 2r'^2 - r r''` goes negative exactly where the edge curves inward, and
 * it does so across 23-28% of the perimeter on every seed, with an
 * isoperimetric quotient of 0.84-0.88 against a circle's 1.000. The outlines
 * were drawn and shown to him and he approved them as they are.
 *
 * So the star-shaped limit is **accepted, not merely tolerated**. Two reasons
 * not to spend the generality: a general closed curve makes `distanceToEdge`
 * substantially harder — it has already been wrong by 14.4 m once here, see
 * below — and a horseshoe park is miserable to walk around as well as hostile
 * to the layout solver and to every ride that must fit inside.
 *
 * If it is ever wanted anyway, the change stays contained: every consumer asks
 * {@link ParkBoundary}, never a radius, so only this function and
 * {@link generateParkBoundary} would be replaced. The gate pin survives either
 * representation.
 */
export function profileBoundary(radii: readonly number[]): ParkBoundary {
  const count = radii.length;
  const points: [number, number][] = [];
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * TAU;
    const r = radii[i] as number;
    points.push([Math.cos(angle) * r, Math.sin(angle) * r]);
  }

  // The area of the ground inside, along the planet — the one measure of the
  // park's size (`trueAreaOfRadii`, which the outline's search solves for).
  const area = trueAreaOfRadii(radii);
  const maxRadius = radii.reduce((a, b) => Math.max(a, b), 0);

  let perimeter = 0;
  for (let i = 0; i < count; i += 1) {
    const [ax, az] = points[i] as [number, number];
    const [bx, bz] = points[(i + 1) % count] as [number, number];
    perimeter += Math.hypot(bx - ax, bz - az);
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [px, pz] of points) {
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (pz < minZ) minZ = pz;
    if (pz > maxZ) maxZ = pz;
  }
  const extent: BoundaryExtent = { minX, maxX, minZ, maxZ };

  const radiusAt = (bearing: number): number => {
    // Linear interpolation between the two nearest samples. The profile is
    // low-frequency, so this is far more accurate than the sample spacing
    // suggests.
    const t = ((bearing % TAU) + TAU) % TAU;
    const scaled = (t / TAU) * count;
    const i = Math.floor(scaled) % count;
    const frac = scaled - Math.floor(scaled);
    const a = radii[i] as number;
    const b = radii[(i + 1) % count] as number;
    return a + (b - a) * frac;
  };

  /**
   * Nearest approach to the polygon, coarse pass then refine.
   *
   * The obvious shortcut here — search only the segments near the query
   * point's own bearing — is **wrong**, and measurably so. It assumes the
   * nearest edge is at roughly your own bearing, which holds for a circle and
   * fails for a park whose radius runs from 57 m to 110 m: from near the
   * origin the closest edge is wherever the park is *narrowest*, which can be
   * most of a turn away. Measured against brute force it was out by up to
   * 14.4 m before this was replaced.
   *
   * Striding the coarse pass does not fix it either, and that failure is worth
   * recording because it looked like it worked: sampling every 8th vertex left
   * a 0.13 m error that no amount of widening the refinement window removed.
   * The cause was a near-tie — an eccentric park has two edges almost equally
   * close, 108 vertices apart, and the strided pass simply picked the wrong
   * one, after which refining around it can never reach the other.
   *
   * So a vertex is only ever compared cheaply: squared distances, no `hypot`
   * and no projection. Only the handful of segments beside the winner get the
   * real point-to-segment treatment — 5 projections rather than 512.
   *
   * **Which vertices get compared at all is the candidate list below**, and
   * that is the change of 18 September 2026: every vertex used to be scanned,
   * and scanning them was 80.7% of the park solve.
   *
   * *This paragraph used to claim the invariant suite held it to a brute-force
   * search over every segment, and no such test existed* — a rule with no
   * command beside it, decaying quietly. It does now:
   * `test/geo/boundaryDistance.test.ts`, which pins this bit-for-bit against
   * the old full scan and to a micrometre against brute force, over five
   * profiles including a circle and including the degenerate query at the
   * origin.
   */
  // The vertices again as two flat arrays. The coarse pass below reads them a
  // few hundred thousand times a build and `points[i]` is a pointer chase to a
  // two-element JS array per vertex; these are the same doubles in the same
  // order, so every arithmetic result is bit-identical.
  const vertexX = new Float64Array(count);
  const vertexZ = new Float64Array(count);
  for (let i = 0; i < count; i += 1) {
    const [x, z] = points[i] as [number, number];
    vertexX[i] = x;
    vertexZ[i] = z;
  }

  /**
   * **The coarse pass's 512-vertex scan, made exact and cheap.**
   *
   * The scan below finds the nearest *vertex* so the refinement can do real
   * point-to-segment work on the five segments beside it. It was **80.7% of
   * the whole park solve's CPU** (profiled on seed 7, 2026-09-18): the rail
   * generator's `validate` asks `distanceToEdge` once per sample of every
   * candidate piece — hundreds of thousands of pieces on a seed whose railway
   * dead-ends — and each ask walked all 512.
   *
   * So the plane is diced into cells, and each cell remembers **every vertex
   * that could be the nearest one for any point inside it**. For a cell, let
   * `U` be the smallest "furthest corner" distance any vertex has to that
   * cell; a vertex whose *nearest* approach to the cell exceeds `U` can never
   * win anywhere in it, and everything else is kept. So the candidate list
   * provably contains the true nearest vertex for every point in the cell.
   *
   * **It is exact, not an approximation, and that is the whole point** —
   * `solverBoundary` below is the approximate answer, and adopting it for the
   * train would have re-drawn every park on every seed. The list is held in
   * ascending vertex order and scanned with the same strictly-less-than test
   * as the full scan, so a tie is broken towards the same index the full scan
   * would have picked; the distances themselves are the same `dx*dx + dz*dz`
   * on the same doubles. A park built before this change is built identically
   * after it (proved: the canonical park digest is unchanged).
   *
   * **A cell's list is computed the first time a query lands in it**, not up
   * front. Filling the whole grid is a ~17 M-operation lump, and the browser
   * boot runs this inside a sliced frame whose worst slice `check:park-boot`
   * holds to 21 ms — a one-off cost in the wrong place is how a speed fix
   * becomes a stutter. Per cell it is two passes over the vertices, about two
   * microseconds, paid by whichever query got there first and by no other.
   *
   * A cell that would keep more than half the vertices keeps none instead and
   * its queries fall back to the full scan — near a near-circular park's
   * centre every vertex genuinely can be the nearest one, and a list of 512 is
   * the scan with an allocation on top.
   */
  const GRID_CELLS_ACROSS = 128;
  const gridWidth = Math.max(maxX - minX, 1e-6);
  const gridDepth = Math.max(maxZ - minZ, 1e-6);
  const cellSize = Math.max(gridWidth, gridDepth) / GRID_CELLS_ACROSS;
  const gridWide = Math.floor(gridWidth / cellSize) + 1;
  const gridDeep = Math.floor(gridDepth / cellSize) + 1;
  const cellCandidates: (Int32Array | null)[] = new Array(gridWide * gridDeep).fill(null);
  const cellComputed = new Uint8Array(gridWide * gridDeep);
  const candidateCap = count >> 1;

  const candidatesFor = (gx: number, gz: number, index: number): Int32Array | null => {
    cellComputed[index] = 1;
    const x0 = minX + gx * cellSize;
    const x1 = x0 + cellSize;
    const z0 = minZ + gz * cellSize;
    const z1 = z0 + cellSize;
    // The tightest "some vertex is certainly this close, everywhere in the
    // cell" bound: the smallest furthest-corner distance over all vertices.
    let bound = Infinity;
    for (let i = 0; i < count; i += 1) {
      const px = vertexX[i] as number;
      const pz = vertexZ[i] as number;
      const fx = Math.max(px - x0, x1 - px);
      const fz = Math.max(pz - z0, z1 - pz);
      const far = fx * fx + fz * fz;
      if (far < bound) bound = far;
    }
    // **The margin is for rounding, not for slack.** In real arithmetic the
    // superset property is exact: `bound` is a distance some vertex certainly
    // achieves everywhere in the cell, the test is non-strict so every exact
    // minimiser survives, and the rect is closed so a vertex on a cell edge is
    // kept. In floating point both `near²` and the `x0 <= px <= x1`
    // containment are rounded, which makes that "exact" ulp-approximate rather
    // than proven. Widening the bound by one part in 10^12 restores the proof
    // and can only ever admit a vertex, never drop one — and admitting a
    // vertex that cannot win costs a squared distance and changes no answer.
    //
    // It is free because the real slack is enormous: a mutation sweep keeps
    // every one of 244,205 queries bit-identical at `bound * 0.99` and at
    // `bound * 0.999999`, so the margin being taken here is ten orders of
    // magnitude inside what the geometry actually needs.
    const keepBound = bound * (1 + 1e-12);
    const keep: number[] = [];
    for (let i = 0; i < count; i += 1) {
      const px = vertexX[i] as number;
      const pz = vertexZ[i] as number;
      const nx = px < x0 ? x0 - px : px > x1 ? px - x1 : 0;
      const nz = pz < z0 ? z0 - pz : pz > z1 ? pz - z1 : 0;
      if (nx * nx + nz * nz <= keepBound) keep.push(i);
    }
    if (keep.length > candidateCap) return null;
    const list = Int32Array.from(keep);
    cellCandidates[index] = list;
    return list;
  };

  const nearestVertex = (x: number, z: number): number => {
    const gx = Math.floor((x - minX) / cellSize);
    const gz = Math.floor((z - minZ) / cellSize);
    let coarse = 0;
    let coarseBest = Infinity;
    if (gx >= 0 && gz >= 0 && gx < gridWide && gz < gridDeep) {
      const index = gx * gridDeep + gz;
      const list = cellComputed[index] === 1 ? cellCandidates[index] : candidatesFor(gx, gz, index);
      if (list) {
        for (let k = 0; k < list.length; k += 1) {
          const i = list[k] as number;
          const dx = x - (vertexX[i] as number);
          const dz = z - (vertexZ[i] as number);
          const d = dx * dx + dz * dz;
          if (d < coarseBest) {
            coarseBest = d;
            coarse = i;
          }
        }
        return coarse;
      }
    }
    for (let i = 0; i < count; i += 1) {
      const dx = x - (vertexX[i] as number);
      const dz = z - (vertexZ[i] as number);
      const d = dx * dx + dz * dz;
      if (d < coarseBest) {
        coarseBest = d;
        coarse = i;
      }
    }
    return coarse;
  };

  const distanceToEdge = (x: number, z: number): number => {
    const coarse = nearestVertex(x, z);

    let best = Infinity;
    let nearestX = x;
    let nearestZ = z;
    for (let step = -REFINE; step <= REFINE; step += 1) {
      const i = (((coarse + step) % count) + count) % count;
      const j = (i + 1) % count;
      const ax = vertexX[i] as number;
      const az = vertexZ[i] as number;
      const bx = vertexX[j] as number;
      const bz = vertexZ[j] as number;
      const dx = bx - ax;
      const dz = bz - az;
      const lengthSq = dx * dx + dz * dz;
      let t = lengthSq > 0 ? ((x - ax) * dx + (z - az) * dz) / lengthSq : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = ax + dx * t;
      const qz = az + dz * t;
      const d = Math.hypot(x - qx, z - qz);
      if (d < best) {
        best = d;
        nearestX = qx;
        nearestZ = qz;
      }
    }
    // The plan-nearest edge point, measured along the ground ({@link edgeGap}).
    const gap = edgeGap(x, z, nearestX, nearestZ);
    // Sign from the profile rather than from a winding test: the curve is a
    // function of bearing, so "inside" is exactly "closer to the origin than
    // the edge is, on my own bearing".
    return Math.hypot(x, z) <= radiusAt(Math.atan2(z, x)) ? gap : -gap;
  };

  /**
   * **`distanceToEdge(x, z) < margin`, answered without the distance wherever
   * the answer is already certain** — see `edgeCloserThan` (`boundaryEdgeTest.ts`), which is how
   * a caller reaches it.
   *
   * Each cell of the candidate grid above gets, the first time a query lands in
   * it, a lower bound on how far any point inside it is from the polygon: the
   * centre's exact distance to every segment, less the cell's half-diagonal
   * (the triangle inequality), shaved by a part in 10^9 and a nanometre for
   * rounding. `distanceToEdge`'s magnitude is the arc to the plan-nearest point
   * of a *subset* of the polygon's segments: never shorter than the plan
   * distance to that point (a plan reading is the short one), which is never
   * smaller than the true plan distance, so never smaller than this bound. When the bound already clears `|margin|`, the
   * comparison is decided by the sign alone, and the sign is computed by the
   * same expression `distanceToEdge` uses. So the boolean is the one
   * `distanceToEdge(x, z) < margin` gives, for every input; only the work
   * differs. Near the edge (inside a cell's width of the margin) it is simply
   * `distanceToEdge`.
   *
   * Why it exists: the rail generator's `validate` asks this of every sample
   * of every candidate piece, and on a seed whose railway keeps dead-ending
   * (seed 6 restart 5: 48.7 M pieces) `distanceToEdge` and its nearest-vertex
   * pass were ~20% of the whole plan's CPU, nearly all of it for samples
   * metres from any edge.
   */
  const lowerBounds = new Float64Array(gridWide * gridDeep).fill(Number.NaN);
  const innerRadius = radii.reduce((a, b) => Math.min(a, b), Infinity) * (1 - 1e-9);
  const halfDiagonal = cellSize * Math.SQRT1_2;
  const cellLowerBound = (gx: number, gz: number, index: number): number => {
    const cx = minX + (gx + 0.5) * cellSize;
    const cz = minZ + (gz + 0.5) * cellSize;
    let nearest = Infinity;
    for (let i = 0; i < count; i += 1) {
      const j = (i + 1) % count;
      const ax = vertexX[i] as number;
      const az = vertexZ[i] as number;
      const dx = (vertexX[j] as number) - ax;
      const dz = (vertexZ[j] as number) - az;
      const lengthSq = dx * dx + dz * dz;
      let t = lengthSq > 0 ? ((cx - ax) * dx + (cz - az) * dz) / lengthSq : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = Math.hypot(cx - (ax + dx * t), cz - (az + dz * t));
      if (d < nearest) nearest = d;
    }
    const bound = (nearest - halfDiagonal) * (1 - 1e-9) - 1e-9;
    lowerBounds[index] = bound;
    return bound;
  };
  const closerThan = (x: number, z: number, margin: number): boolean => {
    const gx = Math.floor((x - minX) / cellSize);
    const gz = Math.floor((z - minZ) / cellSize);
    if (gx >= 0 && gz >= 0 && gx < gridWide && gz < gridDeep) {
      const index = gx * gridDeep + gz;
      const cached = lowerBounds[index] as number;
      const bound = cached === cached ? cached : cellLowerBound(gx, gz, index);
      if (bound > Math.abs(margin)) {
        const r = Math.hypot(x, z);
        // Inside for certain without the bearing: `radiusAt` interpolates
        // between two samples, so it is never under the smallest sample by
        // more than an ulp, and `innerRadius` is shaved well past that.
        if (r <= innerRadius) return false;
        return !(r <= radiusAt(Math.atan2(z, x)));
      }
    }
    return distanceToEdge(x, z) < margin;
  };

  const boundary: ParkBoundary = {
    contains: (x, z) => Math.hypot(x, z) <= radiusAt(Math.atan2(z, x)),
    distanceToEdge,
    area,
    perimeter,
    maxRadius,
    extent,
    outline: () => points,
  };
  registerFastEdgeTest(boundary, closerThan);
  return boundary;
}

export interface ParkBoundaryOptions {
  readonly seed: number;
  /** Enclosed area to hit, in true square metres along the planet (`trueAreaOfRadii`). */
  readonly targetArea: number;
  /** Bearing of the park gate, which the edge must pass exactly through. */
  readonly gateBearing: number;
  /** Distance from the origin to the gate. */
  readonly gateRadius: number;
}

/**
 * **A gentle closed outline, unique to its seed, of a given area, passing
 * exactly through the gate.**
 *
 * The park's edge is `r(theta) = A + B * u(theta)`, where `u` is a seeded
 * zero-mean sum of low harmonics, and `r` a plan radius. That form is chosen
 * because both constraints are then one unknown each:
 *
 * - **Area** — true area, along the planet (`trueAreaOfRadii`). Its plan
 *   area has a closed form: `0.5 * integral(r^2 dtheta)`, the cross term
 *   vanishing because `u` has zero mean, leaving `pi * (A^2 + Q * B^2 / 2)`
 *   with `Q` the sum of the squared amplitudes. The true area always exceeds
 *   it, so that quadratic brackets `B` and a bisection finds it.
 * - **The gate.** Decision 5 pins the entrance as the one fixed thing a
 *   returning child can rely on, so the edge must pass through it exactly:
 *   `A + B * u(gate) = gateRadius`.
 *
 * Substituting the second into the first leaves one unknown, `B`. So the park
 * hits its area and meets its gate exactly, and everything left over — which
 * way it bulges, how much, where it pinches — is the seed's own.
 *
 * That pinch at the gate is the interesting consequence. A park twice the area
 * has a mean radius well outside the gate, so the outline has to come *in* to
 * meet it: the park is narrow at the entrance and swells away from it,
 * differently on every seed. This is deliberately not a reserved gate zone
 * (family ruling, 5 Aug: nothing reserves space) — it is one pinned point on a
 * curve that is otherwise free.
 *
 * Rerolls if the outline would be too sharp or would fold back through the
 * origin, shrinking the wiggle as it goes, and only falls back to a plain
 * circle after {@link ATTEMPTS} failures.
 */
export function generateParkBoundary(options: ParkBoundaryOptions): ParkBoundary {
  return new DecidedBoundary(options);
}

/**
 * **The park's boundary, decided on first use.** Its radii are the one thing
 * about it that is searched for (`procgen/world/boundaryRadii.ts`); the game
 * reads them from the park file (`built.boundary`), and build tooling searches
 * through the boundary solver the Node loader installs
 * (`prebuilt/solverPort.ts`). Lazy because the park file arrives after the
 * game's modules have loaded, and nothing may ask about the edge before it —
 * a module-scope read of it before then is a `ParkUnavailable` at load.
 */
class DecidedBoundary implements ParkBoundary {
  private readonly options: ParkBoundaryOptions;
  private decided: ParkBoundary | null = null;

  constructor(options: ParkBoundaryOptions) {
    this.options = options;
  }

  private get boundary(): ParkBoundary {
    return (this.decided ??= profileBoundary(decideBoundaryRadii(this.options)));
  }

  contains(x: number, z: number): boolean {
    return this.boundary.contains(x, z);
  }

  distanceToEdge(x: number, z: number): number {
    return this.boundary.distanceToEdge(x, z);
  }

  get area(): number {
    return this.boundary.area;
  }

  get perimeter(): number {
    return this.boundary.perimeter;
  }

  get maxRadius(): number {
    return this.boundary.maxRadius;
  }

  get extent(): BoundaryExtent {
    return this.boundary.extent;
  }

  outline(): readonly (readonly [number, number])[] {
    return this.boundary.outline();
  }
}

function decideBoundaryRadii(options: ParkBoundaryOptions): readonly number[] {
  const file = offeredParkFile();
  if (file) {
    const problem = parkFileProblem(file, PARK_SEED_ASKED, PARK_RESTART);
    if (problem) throw new ParkUnavailable(PARK_SEED_ASKED, problem);
    return unplain(file.features.built['boundary'] ?? null, 'built.boundary') as number[];
  }
  const solve = boundarySolver();
  if (!solve) throw new ParkUnavailable(PARK_SEED_ASKED, parkFileMissingReason() ?? 'no park file was loaded');
  return solve(options);
}

/**
 * How much bigger the generated park is than the circular one it replaces.
 *
 * REQUIREMENTS-2026-07-28 §6 asks for "about 2x current". *Current* has never
 * been written down anywhere — the park's area was only ever implied by
 * whichever circle you took as its edge — so this multiplies the honest one:
 * `GARDEN_PLAY_RADIUS`, the soft wall the player is actually held inside.
 *
 * **This is deliberately one number.** Which circle "2x" is measured against
 * changes the park a great deal and is a family decision, not an engineering
 * one, and every candidate needs the same work underneath. Everything else
 * derives from the boundary, so changing the answer is changing this line.
 *
 * It is not a free dial, though: the gap between the resulting mean radius and
 * the pinned gate is what the outline has to swell to cover, and that swelling
 * is where the difference between two seeds' parks comes from. A smaller
 * multiplier is gentler on the outer shell and makes every park more alike.
 */
export const PARK_AREA_MULTIPLIER = 2;

/** The circular park this one replaces — the area the multiplier multiplies. */
export const CIRCULAR_PARK_AREA = Math.PI * GARDEN_PLAY_RADIUS * GARDEN_PLAY_RADIUS;

/**
 * The planet the park stood on when Jim asked for half as much park again
 * (19 December 2026) — what the half is measured from, as it was drawn. A
 * fact about that park, not a dial: the planet itself is `GROUND_SPHERE_RADIUS`.
 */
const PLANET_BEFORE_THE_GROWTH = 220;

/**
 * **The ground the park encloses, in true square metres along the planet** —
 * the area its outline is solved for, and the one `parkAreaIsWhatWasAsked`
 * holds it to.
 *
 * Half as much again as the park Jim asked to grow, measured on the ground it
 * was drawn on: {@link CIRCULAR_PARK_AREA} times {@link PARK_AREA_MULTIPLIER}
 * was that park's plan area (before {@link PARK_ROOM_GROWTH}), laid on a 220 m
 * planet. Jim, 20 December 2026: nothing outdoors is flat, so the area is the
 * cap of the planet it covers, not the plan area — which under-reads it by the
 * lean's cosine, 9 % over a park reaching 110 m on the 198 m planet.
 */
export const PARK_TARGET_AREA = (() => {
  const growth = PARK_ROOM_GROWTH * PARK_ROOM_GROWTH;
  const planBefore = (CIRCULAR_PARK_AREA * PARK_AREA_MULTIPLIER) / growth;
  const radiusBefore = Math.sqrt(planBefore / Math.PI);
  const before = TAU * PLANET_BEFORE_THE_GROWTH ** 2 * capAreaFactor(radiusBefore, PLANET_BEFORE_THE_GROWTH);
  return growth * before;
})();

/**
 * **The park.** One per build, from `PARK_SEED`, exactly like the layout.
 *
 * Read the seed the same way everything else does, so `LGP_SEED=n` re-rolls the
 * boundary along with the rest of the park and the invariant suite's five seeds
 * genuinely get five different parks.
 */
export const PARK_BOUNDARY: ParkBoundary = generateParkBoundary({
  seed: PARK_SEED,
  targetArea: PARK_TARGET_AREA,
  gateBearing: ENTRANCE_ANGLE,
  gateRadius: ENTRANCE_WALL_RADIUS,
});

/**
 * **The soft boundary the player is held inside.**
 *
 * This is now the generated park. It could only move here once the whole shell
 * moved with it — the hill is measured out from this edge, the masonry walks
 * it, the terrain disc follows it and the treeline sits in a band beyond it.
 * Switching it alone, at any earlier point, would have let a child walk out to
 * 110 m through where the wall was not and off the side of a terrain disc that
 * still stopped at 83.5 m.
 *
 * It stays a named constant rather than `PARK_BOUNDARY` inlined at both sites,
 * so the clamp's default and the value `Building` restores on leaving the
 * castle are the *same object* rather than two copies of one idea — the failure
 * mode #114 was made of.
 */
export const GARDEN_PLAY_BOUNDARY: ParkBoundary = PARK_BOUNDARY;

/**
 * Where the ground stops, now that the park's edge moves.
 *
 * The terrain mesh stays a plain polar disc, which is not the compromise it
 * looks like: the park's *shape* comes from the rim falloff in `terrainHeight`,
 * not from the outline of the mesh, so the disc only has to be big enough to
 * contain the hill. Re-tessellating it to the boundary would buy nothing and
 * cost the even vertex distribution the grass tiling depends on.
 *
 * Big enough means: past the furthest the edge ever reaches, plus the whole
 * width of the crest, plus a little so the cut edge is below the horizon rather
 * than level with it.
 */
/** Ground beyond the crest, so the cut edge sits below the horizon not level with it. */
/**
 * Half-thickness of the boundary wall as **collision** sees it — what a child
 * is actually stopped by, as opposed to the stone she can see. Owned here so
 * the layout can keep doormats and exits off the wall; `Garden.ts` builds the
 * wall with it.
 */
export const BOUNDARY_WALL_COLLISION_HALF = 0.45;

/**
 * **What the boundary wall's drawn stone is called in the physics world**:
 * the owner `Garden.ts` builds it under, and the solids it names. One owner,
 * because more than one thing asks "is the stone here?" of the physics world
 * (`check:gateway`, the railway fence keeping off it), and a copied list goes
 * stale the day a part is renamed. The park's undrawn edge leash is owned by
 * the wall too, and is deliberately not in the set: it is not stone.
 */
export const BOUNDARY_WALL_OWNER = 'boundary wall';
export const BOUNDARY_MASONRY_SOLIDS = {
  block: 'boundary wall',
  pillar: 'boundary pillar',
  cap: 'boundary pillar cap',
} as const;
const MASONRY_NAMES: ReadonlySet<string> = new Set(Object.values(BOUNDARY_MASONRY_SOLIDS));
/** Is a solid of this owner and name the boundary wall's drawn stone? */
export function isBoundaryMasonry<T extends { readonly owner: string; readonly what: string }>(info: T | undefined): info is T {
  return info !== undefined && info.owner === BOUNDARY_WALL_OWNER && MASONRY_NAMES.has(info.what);
}

/**
 * How far inside the park's edge a ride's exit must sit, in metres.
 *
 * A statement about the boundary, so it lives with the boundary: a point can
 * be clear of every plot and still be somewhere a child cannot be put down,
 * because it is on the wrong side of the park's own edge — which is also
 * exactly what "not reachable from the entrance" turns out to mean.
 *
 * Both the Rail Race (`railRace/plan.ts`, which re-exports this so
 * `check:rail-race` keeps its one owner) and the Sky Cruiser
 * (`coaster/plan.ts`) clamp their exits with it. It is here rather than in
 * either of them because those two modules cannot import from each other:
 * `coaster/plan -> railRace/plan -> train/plan -> coaster/plan` is a cycle that
 * `tsc` accepts and Node fails at load.
 *
 * Far enough in that the path arriving at the exit — half the widest spur plus
 * its kerb, from any side — keeps its paving off the boundary wall (2 m left
 * the exit paths' kerbs 0.1–0.4 m under the wall on seeds 2, 6 and 8, and
 * over it on seed 8: `noDrawnPavingUnderASolid`, 2 Oct 2026).
 */
export const EXIT_INSIDE_EDGE = SPUR_PAVED_REACH + BOUNDARY_WALL_COLLISION_HALF + 0.1;

export const TERRAIN_APRON = RIM_OUTSET_END + 1.5;

/**
 * How far out the terrain disc is built. A function, not a constant: the
 * boundary is decided lazily (see {@link generateParkBoundary}), and a
 * module-scope read would ask about it before the park file has arrived.
 */
export function terrainEdgeRadius(): number {
  return PARK_BOUNDARY.maxRadius + TERRAIN_APRON;
}

/**
 * Distance from the origin to the park's edge on a given bearing.
 *
 * Only meaningful because the boundary is star-shaped (see
 * {@link profileBoundary}) — every ray from the centre crosses the edge exactly
 * once, so "the radius on this bearing" is a well-defined thing. Anything that
 * needs a *distance* rather than a radius should ask `distanceToEdge` instead;
 * this is for the handful of places that scatter things polar-fashion and want
 * the park's own reach on the bearing they picked.
 */
export function edgeRadiusAt(boundary: ParkBoundary, bearing: number): number {
  const points = boundary.outline();
  const count = points.length;
  const t = ((bearing % TAU) + TAU) % TAU;
  const scaled = (t / TAU) * count;
  const i = Math.floor(scaled) % count;
  const frac = scaled - Math.floor(scaled);
  const [ax, az] = points[i] as readonly [number, number];
  const [bx, bz] = points[(i + 1) % count] as readonly [number, number];
  const a = Math.hypot(ax, az);
  const b = Math.hypot(bx, bz);
  return a + (b - a) * frac;
}

/** A point along the park's edge, with the way the edge runs there. */
export interface EdgeStation {
  readonly x: number;
  readonly z: number;
  /** Yaw putting a box's local X axis along the edge, for `Object3D.rotation.y`. */
  readonly yaw: number;
  /**
   * How far round the edge this station is, in metres from the outline's first
   * vertex — so a caller can ask "is this station inside a run of the edge?"
   * (the boundary wall's gate opening) by distance along the curve rather than
   * by a shape drawn in some other frame.
   */
  readonly s: number;
  /** Length once round the outline these stations were walked on. */
  readonly perimeter: number;
}

/**
 * Walks the edge at even spacing, by **arc length**.
 *
 * The wall used to be laid out by sweeping an angle at a constant radius, which
 * is only even spacing while the radius is constant. On an outline running from
 * 57 m to 110 m the same angular step is a 1.0 m block on one side of the park
 * and a 1.9 m gap on the other — bonded masonry at the pinch, a picket fence at
 * the bulge. Stepping along the curve instead keeps every block the same size
 * and the same distance from its neighbour the whole way round.
 *
 * `offset` shifts the whole run along the edge, which is what staggers
 * alternate courses into a proper bond.
 */
export function alongBoundary(
  boundary: ParkBoundary,
  spacing: number,
  offset = 0,
): EdgeStation[] {
  const points = boundary.outline();
  const count = points.length;

  const cumulative: number[] = [0];
  for (let i = 0; i < count; i += 1) {
    const [ax, az] = points[i] as readonly [number, number];
    const [bx, bz] = points[(i + 1) % count] as readonly [number, number];
    cumulative.push((cumulative[i] as number) + Math.hypot(bx - ax, bz - az));
  }
  const perimeter = cumulative[count] as number;

  const stations: EdgeStation[] = [];
  const steps = Math.max(3, Math.round(perimeter / spacing));
  let cursor = 0;
  for (let step = 0; step < steps; step += 1) {
    const target = (((step / steps) * perimeter + offset) % perimeter + perimeter) % perimeter;
    while (cursor < count - 1 && (cumulative[cursor + 1] as number) < target) cursor += 1;
    while (cursor > 0 && (cumulative[cursor] as number) > target) cursor -= 1;
    const [ax, az] = points[cursor] as readonly [number, number];
    const [bx, bz] = points[(cursor + 1) % count] as readonly [number, number];
    const segment = (cumulative[cursor + 1] as number) - (cumulative[cursor] as number);
    const t = segment > 1e-9 ? (target - (cumulative[cursor] as number)) / segment : 0;
    const tangentX = bx - ax;
    const tangentZ = bz - az;
    stations.push({
      x: ax + tangentX * t,
      z: az + tangentZ * t,
      // Yaw about Y takes local +X to (cos, -sin), so this points the block's
      // long axis along the edge rather than across it — the difference between
      // a wall and a ring of tombstones.
      yaw: Math.atan2(-tangentZ, tangentX),
      s: target,
      perimeter,
    });
  }
  return stations;
}
