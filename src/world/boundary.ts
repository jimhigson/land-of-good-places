import { Vector3 } from 'three';
import { registerFastEdgeTest } from './boundaryEdgeTest';
import { PLANET_RADIUS } from './geo/Geo';
import { angleToSegmentUnits } from './geo/geodesic';
import { arcBetween, arcFromCentre, columnOf, directionOf, parkPoint, parkPointOfColumn, type ParkPoint } from './geo/parkPoint';
import { TAU } from '../core/mathUtils';
import { GENTLE_CURVATURE_RADIUS, PROFILE_SAMPLES, minCurvatureRadius } from './boundaryProfile';
// Re-exported: every caller still asks the boundary for its profile rules.
export { GENTLE_CURVATURE_RADIUS, PROFILE_SAMPLES, minCurvatureRadius };
import { offeredParkFile, parkFileMissingReason } from './prebuilt/parkFileStore';
import { ParkUnavailable } from './prebuilt/parkUnavailable';
import { boundarySolver } from './prebuilt/solverPort';
import { parkFileProblem, unplain } from './prebuilt/plainData';
import { GARDEN_PLAY_RADIUS, RIM_OUTSET_END, SPUR_PAVED_REACH } from '../core/constants';
import { ENTRANCE_ANGLE, ENTRANCE_GATE_X, ENTRANCE_GATE_Z } from './entrance/layout';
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
 */
export interface ParkBoundary {
  /** Is (x, z) inside the park at all? */
  contains(x: number, z: number): boolean;
  /** Metres from (x, z) to the nearest edge. Positive inside, negative out. */
  distanceToEdge(x: number, z: number): number;
  /** Enclosed area in square metres — what "twice the park" is measured on. */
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

/**
 * **The garden's boundary, on the sphere.** The park's own edge, asked in park
 * points: every distance is metres along the ground (great circle), and every
 * radius an arc from the centre. Its {@link ParkBoundary} face — world `(x, z)`
 * — is transitional: it reads the column as the ground in it
 * (`parkPointOfColumn`) and asks the same questions, for code the migration has
 * not reached yet. Rooms keep their flat {@link ParkBoundary}s; this is the
 * garden only.
 */
export interface GardenBoundary extends ParkBoundary {
  containsAt(p: ParkPoint): boolean;
  /** Metres along the ground from `p` to the nearest edge. Positive inside, negative out. */
  distanceToEdgeAt(p: ParkPoint): number;
  /** `distanceToEdgeAt(p) < margin`, cheaply where the answer is certain. */
  closerThanAt(p: ParkPoint, margin: number): boolean;
  /** The edge's arc radius on a chart angle — `(cos, sin)` of it in `(parkX, parkZ)`, the profile's convention. */
  radiusAtAngle(angle: number): number;
  /** The edge as park points, vertex `i` on chart angle `i / n` of a turn. */
  outlineAt(): readonly ParkPoint[];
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
    distanceToEdge: (x, z) => radius - Math.hypot(x - centreX, z - centreZ),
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
export function profileBoundary(radii: readonly number[]): GardenBoundary {
  const count = radii.length;
  // Vertex `i` stands `radii[i]` metres from the centre along the ground, on
  // chart angle `i / count` of a turn — `(cos, sin)` of it in the chart's
  // `(parkX, parkZ)`, the convention the profile has always been sampled in
  // (the gate's `ENTRANCE_ANGLE` is a quarter turn: `+Z`).
  const vertices: ParkPoint[] = [];
  // The same vertices as unit directions from the planet's centre: every
  // distance below is an angle between these, times the radius.
  const unitX = new Float64Array(count);
  const unitY = new Float64Array(count);
  const unitZ = new Float64Array(count);
  // …and as chart coordinates, for the candidate grid's bounds only.
  const vertexX = new Float64Array(count);
  const vertexZ = new Float64Array(count);
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * TAU;
    const r = radii[i] as number;
    const p = parkPoint(Math.cos(angle) * r, Math.sin(angle) * r);
    vertices.push(p);
    directionOf(p, _unit);
    unitX[i] = _unit.x;
    unitY[i] = _unit.y;
    unitZ[i] = _unit.z;
    vertexX[i] = Math.cos(angle) * r;
    vertexZ[i] = Math.sin(angle) * r;
  }
  const unitOf = (i: number, target: Vector3): Vector3 => target.set(unitX[i] as number, unitY[i] as number, unitZ[i] as number);

  // **Area on the ground**: the fan of spherical triangles from the centre,
  // each by its spherical excess (`tan(E/2) = |a·(b×c)| / (1 + a·b + b·c + c·a)`,
  // Van Oosterom & Strackee). Exact for the polygon every query uses.
  let excess = 0;
  for (let i = 0; i < count; i += 1) {
    unitOf(i, _a);
    unitOf((i + 1) % count, _b);
    const triple = _cross.crossVectors(_a, _b).y; // (a×b)·centre, the centre being +Y
    const denominator = 1 + _a.y + _b.y + _a.dot(_b);
    excess += 2 * Math.atan2(Math.abs(triple), denominator);
  }
  const area = excess * PLANET_RADIUS * PLANET_RADIUS;
  const maxRadius = radii.reduce((a, b) => Math.max(a, b), 0);

  let perimeter = 0;
  for (let i = 0; i < count; i += 1) {
    perimeter += arcBetween(vertices[i] as ParkPoint, vertices[(i + 1) % count] as ParkPoint);
  }

  // The world columns of the edge: the transitional face of this boundary,
  // for code that still holds world `(x, z)` (its `outline`, `extent`).
  const columns: [number, number][] = vertices.map((p) => {
    const c = columnOf(p);
    return [c.x, c.z];
  });
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [px, pz] of columns) {
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (pz < minZ) minZ = pz;
    if (pz > maxZ) maxZ = pz;
  }
  const extent: BoundaryExtent = { minX, maxX, minZ, maxZ };

  const radiusAt = (angle: number): number => {
    // Linear interpolation between the two nearest samples. The profile is
    // low-frequency, so this is far more accurate than the sample spacing
    // suggests.
    const t = ((angle % TAU) + TAU) % TAU;
    const scaled = (t / TAU) * count;
    const i = Math.floor(scaled) % count;
    const frac = scaled - Math.floor(scaled);
    const a = radii[i] as number;
    const b = radii[(i + 1) % count] as number;
    return a + (b - a) * frac;
  };
  /** Inside: no further from the centre than the edge is, on its own chart angle. */
  const insideAt = (p: ParkPoint): boolean => arcFromCentre(p) <= radiusAt(chartAngleOf(p));

  /**
   * **The candidate grid, on the sphere.** Read the history in the comments
   * this replaced (git: `profileBoundary` before the sphere-coordinates
   * stage 2a): the nearest-vertex pass is the hot spot of the whole solve, a
   * strided or bearing-local shortcut was wrong by up to 14.4 m, and each cell
   * keeps exactly the vertices that can be the nearest for some point in it.
   *
   * The cells are cut in the chart — a plain grid over `(parkX, parkZ)` — and
   * kept by bounds that hold on the ground. The chart reads long, never short:
   * for any two points within `Θ` of the centre the walk between them is at
   * most their chart distance and at least `sin Θ / Θ` of it (`arcAtLeast`).
   * So a vertex certainly within `U` chart metres of the whole cell is within
   * `U` along the ground, and a vertex is kept unless even its shortest
   * possible walk to the cell, `sin Θ / Θ` times its chart distance, exceeds
   * that. The true nearest vertex always survives; the list is a little longer
   * than the plane's was.
   */
  const GRID_CELLS_ACROSS = 128;
  let chartMinX = Infinity;
  let chartMaxX = -Infinity;
  let chartMinZ = Infinity;
  let chartMaxZ = -Infinity;
  for (let i = 0; i < count; i += 1) {
    chartMinX = Math.min(chartMinX, vertexX[i] as number);
    chartMaxX = Math.max(chartMaxX, vertexX[i] as number);
    chartMinZ = Math.min(chartMinZ, vertexZ[i] as number);
    chartMaxZ = Math.max(chartMaxZ, vertexZ[i] as number);
  }
  const gridWidth = Math.max(chartMaxX - chartMinX, 1e-6);
  const gridDepth = Math.max(chartMaxZ - chartMinZ, 1e-6);
  const cellSize = Math.max(gridWidth, gridDepth) / GRID_CELLS_ACROSS;
  const gridWide = Math.floor(gridWidth / cellSize) + 1;
  const gridDeep = Math.floor(gridDepth / cellSize) + 1;
  // Everything the grid covers is within this reach of the centre — the
  // grid's furthest corner — so its shrink bounds every pair in it.
  const gridReach = Math.max(
    Math.hypot(chartMinX, chartMinZ),
    Math.hypot(chartMinX, chartMinZ + gridDeep * cellSize),
    Math.hypot(chartMinX + gridWide * cellSize, chartMinZ),
    Math.hypot(chartMinX + gridWide * cellSize, chartMinZ + gridDeep * cellSize),
  );
  const reachAngle = gridReach / PLANET_RADIUS;
  const shrink = reachAngle < 1e-12 ? 1 : Math.sin(reachAngle) / reachAngle;
  const cellCandidates: (Int32Array | null)[] = new Array(gridWide * gridDeep).fill(null);
  const cellComputed = new Uint8Array(gridWide * gridDeep);
  const candidateCap = count >> 1;

  const candidatesFor = (gx: number, gz: number, index: number): Int32Array | null => {
    cellComputed[index] = 1;
    const x0 = chartMinX + gx * cellSize;
    const x1 = x0 + cellSize;
    const z0 = chartMinZ + gz * cellSize;
    const z1 = z0 + cellSize;
    let bound = Infinity;
    for (let i = 0; i < count; i += 1) {
      const px = vertexX[i] as number;
      const pz = vertexZ[i] as number;
      const fx = Math.max(px - x0, x1 - px);
      const fz = Math.max(pz - z0, z1 - pz);
      const far = fx * fx + fz * fz;
      if (far < bound) bound = far;
    }
    // The margin is for rounding only (one part in 10^12), as it always was.
    const keepBound = bound * (1 + 1e-12);
    const keep: number[] = [];
    for (let i = 0; i < count; i += 1) {
      const px = vertexX[i] as number;
      const pz = vertexZ[i] as number;
      const nx = px < x0 ? x0 - px : px > x1 ? px - x1 : 0;
      const nz = pz < z0 ? z0 - pz : pz > z1 ? pz - z1 : 0;
      if ((nx * nx + nz * nz) * shrink * shrink <= keepBound) keep.push(i);
    }
    if (keep.length > candidateCap) return null;
    const list = Int32Array.from(keep);
    cellCandidates[index] = list;
    return list;
  };

  /** The cell a chart point falls in, or -1 off the grid. */
  const cellOf = (x: number, z: number): number => {
    const gx = Math.floor((x - chartMinX) / cellSize);
    const gz = Math.floor((z - chartMinZ) / cellSize);
    return gx >= 0 && gz >= 0 && gx < gridWide && gz < gridDeep ? gx * gridDeep + gz : -1;
  };

  /** The vertex nearest `q` along the ground; `q` a unit direction, `(x, z)` its chart point. */
  const nearestVertex = (q: Vector3, x: number, z: number): number => {
    let coarse = 0;
    // Nearest along the ground is the largest dot product: no angle needed.
    let coarseBest = -Infinity;
    const index = cellOf(x, z);
    let list: Int32Array | null = null;
    if (index >= 0) {
      list = cellComputed[index] === 1 ? cellCandidates[index] ?? null : candidatesFor(Math.floor(index / gridDeep), index % gridDeep, index);
    }
    const scan = list ? list.length : count;
    for (let k = 0; k < scan; k += 1) {
      const i = list ? (list[k] as number) : k;
      const d = q.x * (unitX[i] as number) + q.y * (unitY[i] as number) + q.z * (unitZ[i] as number);
      if (d > coarseBest) {
        coarseBest = d;
        coarse = i;
      }
    }
    return coarse;
  };

  /** Metres along the ground from unit direction `q` to the edge, unsigned. */
  const unsignedFrom = (q: Vector3, x: number, z: number): number => {
    const coarse = nearestVertex(q, x, z);
    let best = Infinity;
    for (let step = -REFINE; step <= REFINE; step += 1) {
      const i = (((coarse + step) % count) + count) % count;
      const d = angleToSegmentUnits(q, unitOf(i, _a), unitOf((i + 1) % count, _b));
      if (d < best) best = d;
    }
    return best * PLANET_RADIUS;
  };

  const distanceToEdgeAt = (p: ParkPoint): number => {
    directionOf(p, _q);
    const best = unsignedFrom(_q, chartXOf(p), chartZOf(p));
    // Sign from the profile rather than from a winding test: the curve is a
    // function of bearing, so "inside" is exactly "closer to the centre than
    // the edge is, on my own bearing".
    return insideAt(p) ? best : -best;
  };

  /**
   * **`distanceToEdgeAt(p) < margin`, answered without the distance wherever
   * the answer is already certain** — the rail generator's per-sample question
   * (see `edgeCloserThan`, `boundaryEdgeTest.ts`). Each cell gets, the first
   * time a query lands in it, a lower bound on the walk from anywhere in it to
   * the edge: its centre's walk to every segment, less the cell's chart
   * half-diagonal (a walk is never longer than its chart distance), shaved for
   * rounding. When that clears `|margin|` the sign alone decides.
   */
  const lowerBounds = new Float64Array(gridWide * gridDeep).fill(Number.NaN);
  const innerRadius = radii.reduce((a, b) => Math.min(a, b), Infinity) * (1 - 1e-9);
  const halfDiagonal = cellSize * Math.SQRT1_2;
  const cellLowerBound = (index: number): number => {
    const gx = Math.floor(index / gridDeep);
    const gz = index % gridDeep;
    directionOf(parkPoint(chartMinX + (gx + 0.5) * cellSize, chartMinZ + (gz + 0.5) * cellSize), _c);
    let nearest = Infinity;
    for (let i = 0; i < count; i += 1) {
      const d = angleToSegmentUnits(_c, unitOf(i, _a), unitOf((i + 1) % count, _b));
      if (d < nearest) nearest = d;
    }
    const bound = (nearest * PLANET_RADIUS - halfDiagonal) * (1 - 1e-9) - 1e-9;
    lowerBounds[index] = bound;
    return bound;
  };
  const closerThanAt = (p: ParkPoint, margin: number): boolean => {
    const index = cellOf(chartXOf(p), chartZOf(p));
    if (index >= 0) {
      const cached = lowerBounds[index] as number;
      const bound = cached === cached ? cached : cellLowerBound(index);
      if (bound > Math.abs(margin)) {
        // Inside for certain without the bearing: `radiusAt` interpolates
        // between two samples, so it is never under the smallest sample by
        // more than an ulp, and `innerRadius` is shaved well past that.
        if (arcFromCentre(p) <= innerRadius) return false;
        return !insideAt(p);
      }
    }
    return distanceToEdgeAt(p) < margin;
  };

  const boundary: GardenBoundary = {
    contains: (x, z) => insideAt(parkPointOfColumn(x, z)),
    distanceToEdge: (x, z) => distanceToEdgeAt(parkPointOfColumn(x, z)),
    containsAt: insideAt,
    distanceToEdgeAt,
    closerThanAt,
    radiusAtAngle: radiusAt,
    area,
    perimeter,
    maxRadius,
    extent,
    outline: () => columns,
    outlineAt: () => vertices,
  };
  registerFastEdgeTest(boundary, (x, z, margin) => closerThanAt(parkPointOfColumn(x, z), margin));
  return boundary;
}

/** A park point's chart angle: the `(cos, sin)` convention the profile is sampled in. */
function chartAngleOf(p: ParkPoint): number {
  return Math.atan2(chartZOf(p), chartXOf(p));
}

/**
 * The chart coordinates themselves, for the candidate grid and the profile's
 * angle — naming cells, never measuring between points.
 */
function chartXOf(p: ParkPoint): number {
  return p.parkX;
}
function chartZOf(p: ParkPoint): number {
  return p.parkZ;
}

const _unit = /* @__PURE__ */ new Vector3();
const _a = /* @__PURE__ */ new Vector3();
const _b = /* @__PURE__ */ new Vector3();
const _c = /* @__PURE__ */ new Vector3();
const _q = /* @__PURE__ */ new Vector3();
const _cross = /* @__PURE__ */ new Vector3();

export interface ParkBoundaryOptions {
  readonly seed: number;
  /** Enclosed area to hit, in square metres of ground (on the sphere). */
  readonly targetArea: number;
  /** Bearing of the park gate, which the edge must pass exactly through. */
  readonly gateBearing: number;
  /** Metres along the ground from the centre to the gate. */
  readonly gateRadius: number;
}

/**
 * **A gentle closed outline, unique to its seed, of a given area, passing
 * exactly through the gate.**
 *
 * The park's edge is `r(theta) = A + B * u(theta)`, where `u` is a seeded
 * zero-mean sum of low harmonics. That form is chosen because both constraints
 * then have closed forms and neither has to be searched for:
 *
 * - **Area.** For a polar curve, area is `0.5 * integral(r^2 dtheta)`. The
 *   cross term vanishes because `u` has zero mean, leaving
 *   `pi * (A^2 + Q * B^2 / 2)` with `Q` the sum of the squared amplitudes.
 * - **The gate.** Decision 5 pins the entrance as the one fixed thing a
 *   returning child can rely on, so the edge must pass through it exactly:
 *   `A + B * u(gate) = gateRadius`.
 *
 * Two equations, two unknowns, and substituting the second into the first
 * leaves a quadratic in `B`. So the park hits its area exactly and meets its
 * gate exactly, and everything left over — which way it bulges, how much, where
 * it pinches — is the seed's own.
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
export function generateParkBoundary(options: ParkBoundaryOptions): GardenBoundary {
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
class DecidedBoundary implements GardenBoundary {
  private readonly options: ParkBoundaryOptions;
  private decided: GardenBoundary | null = null;

  constructor(options: ParkBoundaryOptions) {
    this.options = options;
  }

  private get boundary(): GardenBoundary {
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

  containsAt(p: ParkPoint): boolean {
    return this.boundary.containsAt(p);
  }

  distanceToEdgeAt(p: ParkPoint): number {
    return this.boundary.distanceToEdgeAt(p);
  }

  closerThanAt(p: ParkPoint, margin: number): boolean {
    return this.boundary.closerThanAt(p, margin);
  }

  radiusAtAngle(angle: number): number {
    return this.boundary.radiusAtAngle(angle);
  }

  outlineAt(): readonly ParkPoint[] {
    return this.boundary.outlineAt();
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
 * **The park.** One per build, from `PARK_SEED`, exactly like the layout.
 *
 * Read the seed the same way everything else does, so `LGP_SEED=n` re-rolls the
 * boundary along with the rest of the park and the invariant suite's five seeds
 * genuinely get five different parks.
 */
export const PARK_BOUNDARY: GardenBoundary = generateParkBoundary({
  seed: PARK_SEED,
  targetArea: CIRCULAR_PARK_AREA * PARK_AREA_MULTIPLIER,
  gateBearing: ENTRANCE_ANGLE,
  // The gate is still placed by its world column (`entrance/layout.ts`), so the
  // edge is pinned through the ground in that column: the walk out to it.
  // Transitional — the entrance's own stage makes the gate a park point.
  gateRadius: arcFromCentre(parkPointOfColumn(ENTRANCE_GATE_X, ENTRANCE_GATE_Z)),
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
export const GARDEN_PLAY_BOUNDARY: GardenBoundary = PARK_BOUNDARY;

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
