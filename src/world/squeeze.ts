/**
 * **The nearest place a body fits, and a way there that goes through
 * nothing** — the geometry under `CollisionWorld.nearestClear`, the one
 * least-distance answer the resolve and every standing question ask when two
 * solids are closer together than she is wide (#843, #849, #741, #838).
 *
 * ## Why the pushes were not enough
 *
 * `resolve` pushes a body out of each solid in turn, twice. Between two solids
 * closer together than she is wide those pushes land her in the other one,
 * and settle on a fixed point with her still in both: seed 5's wall and bush
 * held her 0.244 m into the bush on every frame, the bush pushing her south
 * and the wall north. A "does she fit here?" oracle that ran those pushes for
 * half a second drifted out along a face and said yes when the answer was no.
 *
 * ## The shape of the answer
 *
 * Every solid is a convex **core** — a point (a circle), a segment (a
 * capsule wall) or a rectangle (a box) — and her centre overlaps it wherever
 * it is within `reach` of the core: the core's radius plus hers. So the
 * places her centre may stand are the plane minus a union of convex shapes,
 * and the nearest such place to `p` lies either at `p`, at the foot of `p` on
 * one piece of one shape's outline (a straight edge or a corner's arc), or
 * where two pieces of two outlines cross. That is a finite list, so the
 * nearest is found exactly: no sampling, no passes, no fixed point.
 *
 * A place is only hers if she can get there, and two rules make a **proper
 * escape**:
 *
 * - no solid she is already in gets deeper along the way than it was, and
 * - no solid she is not in is entered, nor one she only touches entered by
 *   more than {@link PATH_GRAZE}, a brush, never a passage: depth
 * inside a convex shape is concave along a line, so its deepest along the way
 * is the segment's nearest approach to the shape's core, found exactly.
 *
 * Without them the nearest free spot in a slot is often on the far side of
 * the bush that closes it. Without the brush, a straight way out along a
 * crown she is touching cuts the chord of its circle: from a slot between a
 * bush and a wall's end to the mouth 0.44 m away the chord dips 17 mm into a
 * bush she touched by 1 mm, and she was refused the way out (seed 1).
 *
 * ## Ties
 *
 * Two places the same distance away — she stands exactly between two bushes —
 * go to the smaller `x`, then the smaller `z`: the answer is a property of the
 * geometry, never of the order the solids were registered in.
 */

export const CORE_POINT = 0;
export const CORE_SEGMENT = 1;
export const CORE_RECT = 2;
export type CoreKind = typeof CORE_POINT | typeof CORE_SEGMENT | typeof CORE_RECT;

/**
 * A solid as the solver sees it: a convex core, and how far from the core a
 * body's centre still overlaps it. `a` is the point, the segment's start or
 * the rectangle's centre; `b` the segment's end; `h` the rectangle's half
 * extents along its own axes, the first of which runs along `(cos, sin)`.
 */
export interface Core {
  kind: CoreKind;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  hx: number;
  hz: number;
  cos: number;
  sin: number;
  reach: number;
}

export function makeCore(): Core {
  return { kind: CORE_POINT, ax: 0, az: 0, bx: 0, bz: 0, hx: 0, hz: 0, cos: 1, sin: 0, reach: 0 };
}

export function setPoint(core: Core, x: number, z: number, reach: number): Core {
  core.kind = CORE_POINT;
  core.ax = x;
  core.az = z;
  core.reach = reach;
  return core;
}

export function setSegment(core: Core, x1: number, z1: number, x2: number, z2: number, reach: number): Core {
  core.kind = CORE_SEGMENT;
  core.ax = x1;
  core.az = z1;
  core.bx = x2;
  core.bz = z2;
  core.reach = reach;
  return core;
}

export function setRect(core: Core, cx: number, cz: number, hx: number, hz: number, cos: number, sin: number, reach: number): Core {
  core.kind = CORE_RECT;
  core.ax = cx;
  core.az = cz;
  core.hx = hx;
  core.hz = hz;
  core.cos = cos;
  core.sin = sin;
  core.reach = reach;
  return core;
}

/** The distance from `(x, z)` to the segment `a`–`b`. */
function pointSegment(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lengthSquared = dx * dx + dz * dz;
  let t = lengthSquared < 1e-12 ? 0 : ((x - ax) * dx + (z - az) * dz) / lengthSquared;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(x - (ax + dx * t), z - (az + dz * t));
}

/**
 * **How far `(x, z)` is from the core** — minus how deep it is, inside a
 * rectangle. A body there overlaps the solid by `reach` less this.
 */
export function coreDistance(core: Readonly<Core>, x: number, z: number): number {
  if (core.kind === CORE_POINT) return Math.hypot(x - core.ax, z - core.az);
  if (core.kind === CORE_SEGMENT) return pointSegment(x, z, core.ax, core.az, core.bx, core.bz);
  const dx = x - core.ax;
  const dz = z - core.az;
  const lx = dx * core.cos + dz * core.sin;
  const lz = -dx * core.sin + dz * core.cos;
  const ox = Math.abs(lx) - core.hx;
  const oz = Math.abs(lz) - core.hz;
  if (ox > 0 || oz > 0) return Math.hypot(Math.max(ox, 0), Math.max(oz, 0));
  return Math.max(ox, oz);
}

const normalScratch = { x: 0, z: 0 };

/**
 * **The way out of the core at `(x, z)`** — the direction its distance grows
 * fastest, into {@link normalScratch}. On a point's centre or a segment's
 * line, the same arbitrary-but-stable direction `resolve` pushes along.
 */
function coreNormal(core: Readonly<Core>, x: number, z: number): void {
  if (core.kind === CORE_POINT) {
    const dx = x - core.ax;
    const dz = z - core.az;
    const d = Math.hypot(dx, dz);
    if (d < 1e-9) {
      normalScratch.x = 1;
      normalScratch.z = 0;
    } else {
      normalScratch.x = dx / d;
      normalScratch.z = dz / d;
    }
    return;
  }
  if (core.kind === CORE_SEGMENT) {
    const sx = core.bx - core.ax;
    const sz = core.bz - core.az;
    const lengthSquared = sx * sx + sz * sz;
    let t = lengthSquared < 1e-12 ? 0 : ((x - core.ax) * sx + (z - core.az) * sz) / lengthSquared;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = x - (core.ax + sx * t);
    const dz = z - (core.az + sz * t);
    const d = Math.hypot(dx, dz);
    if (d >= 1e-9) {
      normalScratch.x = dx / d;
      normalScratch.z = dz / d;
    } else if (lengthSquared < 1e-12) {
      normalScratch.x = 1;
      normalScratch.z = 0;
    } else {
      const length = Math.sqrt(lengthSquared);
      normalScratch.x = -sz / length;
      normalScratch.z = sx / length;
    }
    return;
  }
  const dx = x - core.ax;
  const dz = z - core.az;
  const lx = dx * core.cos + dz * core.sin;
  const lz = -dx * core.sin + dz * core.cos;
  const qx = lx < -core.hx ? -core.hx : lx > core.hx ? core.hx : lx;
  const qz = lz < -core.hz ? -core.hz : lz > core.hz ? core.hz : lz;
  const ox = lx - qx;
  const oz = lz - qz;
  let nx: number;
  let nz: number;
  const outside = Math.hypot(ox, oz);
  if (outside > 1e-9) {
    nx = ox / outside;
    nz = oz / outside;
  } else if (core.hx - Math.abs(lx) <= core.hz - Math.abs(lz)) {
    nx = lx < 0 ? -1 : 1;
    nz = 0;
  } else {
    nx = 0;
    nz = lz < 0 ? -1 : 1;
  }
  normalScratch.x = nx * core.cos - nz * core.sin;
  normalScratch.z = nx * core.sin + nz * core.cos;
}

/** z-component of the cross product of `(ax, az)` and `(bx, bz)`. */
function cross(ax: number, az: number, bx: number, bz: number): number {
  return ax * bz - az * bx;
}

/** Do the segments `p`–`q` and `a`–`b` meet? */
function segmentsMeet(px: number, pz: number, qx: number, qz: number, ax: number, az: number, bx: number, bz: number): boolean {
  const d1 = cross(qx - px, qz - pz, ax - px, az - pz);
  const d2 = cross(qx - px, qz - pz, bx - px, bz - pz);
  const d3 = cross(bx - ax, bz - az, px - ax, pz - az);
  const d4 = cross(bx - ax, bz - az, qx - ax, qz - az);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/**
 * **The least distance between the segment `p`–`q` and the core** — 0 where
 * the segment enters it. The second half of a proper escape: a solid she is
 * not in must stay at least its `reach` from every point of the way.
 */
export function segmentCoreDistance(core: Readonly<Core>, px: number, pz: number, qx: number, qz: number): number {
  if (core.kind === CORE_POINT) return pointSegment(core.ax, core.az, px, pz, qx, qz);
  if (core.kind === CORE_SEGMENT) {
    if (segmentsMeet(px, pz, qx, qz, core.ax, core.az, core.bx, core.bz)) return 0;
    return Math.min(
      pointSegment(px, pz, core.ax, core.az, core.bx, core.bz),
      pointSegment(qx, qz, core.ax, core.az, core.bx, core.bz),
      pointSegment(core.ax, core.az, px, pz, qx, qz),
      pointSegment(core.bx, core.bz, px, pz, qx, qz),
    );
  }
  // Into the rectangle's own frame, where it is a box about the origin.
  const toLocalX = (x: number, z: number): number => (x - core.ax) * core.cos + (z - core.az) * core.sin;
  const toLocalZ = (x: number, z: number): number => -(x - core.ax) * core.sin + (z - core.az) * core.cos;
  const lpx = toLocalX(px, pz);
  const lpz = toLocalZ(px, pz);
  const lqx = toLocalX(qx, qz);
  const lqz = toLocalZ(qx, qz);
  // Clipped against the slabs (Liang–Barsky): any of it left is inside.
  let t0 = 0;
  let t1 = 1;
  const dx = lqx - lpx;
  const dz = lqz - lpz;
  const clip = (p: number, q: number): boolean => {
    if (Math.abs(p) < 1e-15) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };
  if (clip(-dx, lpx + core.hx) && clip(dx, core.hx - lpx) && clip(-dz, lpz + core.hz) && clip(dz, core.hz - lpz) && t0 <= t1) return 0;
  const outside = (x: number, z: number): number => Math.hypot(Math.max(Math.abs(x) - core.hx, 0), Math.max(Math.abs(z) - core.hz, 0));
  return Math.min(
    outside(lpx, lpz),
    outside(lqx, lqz),
    pointSegment(-core.hx, -core.hz, lpx, lpz, lqx, lqz),
    pointSegment(core.hx, -core.hz, lpx, lpz, lqx, lqz),
    pointSegment(core.hx, core.hz, lpx, lpz, lqx, lqz),
    pointSegment(-core.hx, core.hz, lpx, lpz, lqx, lqz),
  );
}

/**
 * One piece of an outline: a straight line through `(x, z)` along the unit
 * `(ux, uz)`, or a circle about `(x, z)` of radius `r`. Taken whole — a point
 * on the line past the edge it came from is thrown out by the check that
 * every candidate is clear of every solid, so nothing has to clip it.
 */
interface Piece {
  line: boolean;
  x: number;
  z: number;
  ux: number;
  uz: number;
  r: number;
  /** How near `p` this piece comes: no point of it is nearer. */
  near: number;
}

const pieces: Piece[] = [];
let pieceCount = 0;

function nextPiece(): Piece {
  let piece = pieces[pieceCount];
  if (!piece) {
    piece = { line: false, x: 0, z: 0, ux: 0, uz: 0, r: 0, near: 0 };
    pieces.push(piece);
  }
  pieceCount += 1;
  return piece;
}

function addCircle(x: number, z: number, r: number): void {
  if (!(r > 0)) return;
  const piece = nextPiece();
  piece.line = false;
  piece.x = x;
  piece.z = z;
  piece.r = r;
}

function addLine(x: number, z: number, ux: number, uz: number): void {
  const piece = nextPiece();
  piece.line = true;
  piece.x = x;
  piece.z = z;
  piece.ux = ux;
  piece.uz = uz;
}

/** The pieces of the outline `reach` out from a core. */
function addOutline(core: Readonly<Core>): void {
  const reach = core.reach;
  if (core.kind === CORE_POINT) {
    addCircle(core.ax, core.az, reach);
    return;
  }
  if (core.kind === CORE_SEGMENT) {
    const sx = core.bx - core.ax;
    const sz = core.bz - core.az;
    const length = Math.hypot(sx, sz);
    addCircle(core.ax, core.az, reach);
    if (length < 1e-6) return;
    addCircle(core.bx, core.bz, reach);
    const ux = sx / length;
    const uz = sz / length;
    addLine(core.ax - uz * reach, core.az + ux * reach, ux, uz);
    addLine(core.ax + uz * reach, core.az - ux * reach, ux, uz);
    return;
  }
  const ex = core.cos;
  const ez = core.sin;
  const fx = -core.sin;
  const fz = core.cos;
  const ox = core.hx + reach;
  const oz = core.hz + reach;
  addLine(core.ax + ex * ox, core.az + ez * ox, fx, fz);
  addLine(core.ax - ex * ox, core.az - ez * ox, fx, fz);
  addLine(core.ax + fx * oz, core.az + fz * oz, ex, ez);
  addLine(core.ax - fx * oz, core.az - fz * oz, ex, ez);
  for (const [sx, sz] of CORNERS) addCircle(core.ax + ex * sx * core.hx + fx * sz * core.hz, core.az + ez * sx * core.hx + fz * sz * core.hz, reach);
}

const CORNERS: readonly (readonly [number, number])[] = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
];

/** A candidate this close to the best so far counts as the same distance: the tie goes to `(x, z)`. */
const TIE = 1e-9;
/** How far inside a solid a candidate may sit and still be clear of it: float noise on an outline. */
export const CLEAR_EPSILON = 1e-6;

/**
 * **How far a way out may brush a body on its way past**, metres: no deeper
 * than counts as wedged (`standing.ts`'s `WEDGE_DEPTH`). A brush, never a
 * passage: through a slot she would have to go a fifth of a metre into each
 * side of, and through a wall the whole of its thickness.
 *
 * Only for a body she is in by less than the graze. One she is properly in may
 * not get any deeper on the way out: the step hold asks every piece of the way
 * whether it takes her out (`standing.ts`'s `getsOut`), and a way that first
 * went 0.05 m deeper round a stone wall's end was refused piece by piece,
 * every frame, with her 0.54 m in it (seed 4).
 */
export const PATH_GRAZE = 0.05;

/**
 * The squeeze the solver is asked about: the solids she must end clear of,
 * the places she must end inside (a top she is to stand on — none, for
 * anywhere), the soft park edge as a half-plane where it is pushing, and a
 * final say for the caller.
 */
export interface Squeeze {
  readonly solids: readonly Core[];
  solidCount: number;
  readonly keepIns: readonly Core[];
  keepInCount: number;
  /** The park edge's inward normal where it pushes her, and how far along it she must move to be clear of it; `edgeNeed` NaN where it is not pushing. */
  edgeX: number;
  edgeZ: number;
  edgeNeed: number;
  accept: ((x: number, z: number) => boolean) | undefined;
  /**
   * What the way out must go through nothing of, where that is not
   * {@link solids}: `pathCount` of `paths`, or — `pathCount` negative — the
   * solids themselves. A body coming down has a way from above: clear at the
   * height she came from, she may go over what holds her only below it
   * (`standing.ts`'s `crackFloor`).
   */
  readonly paths: readonly Core[];
  pathCount: number;
  /**
   * May the way out go deeper into what she is already in, by a brush
   * ({@link PATH_GRAZE}) on top of how deep she was? Off, she may go no
   * deeper than she was, or than a brush, whichever is more. The way round a
   * round body runs along its outline, and the straight way to the place
   * round it is a chord, which dips in by its sagitta: a hop over a crack
   * between bushes on seed 0 came down 0.058 m into one of three round a
   * pocket, where every straight way out was 0.05 m deeper than she stood,
   * and there she stayed (#854's census). On for the last word only
   * (`standing.ts`'s `nearestFit`), which takes her the whole way in one:
   * on for every question, the holds let her into places they had kept her
   * out of, and the census found her left in something on three other seeds.
   */
  brushOnDepth?: boolean;
}

const depthAtStart: number[] = [];
const normalAtStartX: number[] = [];
const normalAtStartZ: number[] = [];

/**
 * **How far past its reach a core's bound is widened**, metres: more than
 * {@link CLEAR_EPSILON} and any float error in the bound, so a point outside
 * the bound is never one a test against the core could have answered the
 * other way.
 */
const BOUND_SLACK = CLEAR_EPSILON + 1e-6;

/** Each core's plan bound widened by its reach and {@link BOUND_SLACK}: four numbers a core, min x, max x, min z, max z. */
const solidBounds: number[] = [];
const keepInBounds: number[] = [];
const pathBounds: number[] = [];

/** Writes `core`'s bound, widened by its reach, into `into` at `at * 4`. */
function boundCore(core: Readonly<Core>, into: number[], at: number): void {
  let minX: number;
  let maxX: number;
  let minZ: number;
  let maxZ: number;
  if (core.kind === CORE_POINT) {
    minX = maxX = core.ax;
    minZ = maxZ = core.az;
  } else if (core.kind === CORE_SEGMENT) {
    minX = Math.min(core.ax, core.bx);
    maxX = Math.max(core.ax, core.bx);
    minZ = Math.min(core.az, core.bz);
    maxZ = Math.max(core.az, core.bz);
  } else {
    const ex = Math.abs(core.cos) * core.hx + Math.abs(core.sin) * core.hz;
    const ez = Math.abs(core.sin) * core.hx + Math.abs(core.cos) * core.hz;
    minX = core.ax - ex;
    maxX = core.ax + ex;
    minZ = core.az - ez;
    maxZ = core.az + ez;
  }
  const widen = core.reach + BOUND_SLACK;
  into[at * 4] = minX - widen;
  into[at * 4 + 1] = maxX + widen;
  into[at * 4 + 2] = minZ - widen;
  into[at * 4 + 3] = maxZ + widen;
}

/** Is `(x, z)` outside bound `at` of `bounds`? Then it is further than its core's reach from the core. */
function outsideBound(bounds: readonly number[], at: number, x: number, z: number): boolean {
  return x < (bounds[at * 4] as number) || x > (bounds[at * 4 + 1] as number) || z < (bounds[at * 4 + 2] as number) || z > (bounds[at * 4 + 3] as number);
}

/**
 * **The nearest point to `(px, pz)`, no further than `reach`, where her
 * centre is clear of every solid in `squeeze` and inside one of its keep-ins
 * (if it has any), reached by a proper escape** — written into `out`, its
 * distance returned; `Infinity`, and `out` untouched, where there is none.
 */
export function nearestClearPoint(px: number, pz: number, reach: number, squeeze: Readonly<Squeeze>, out: { x: number; z: number }): number {
  const { solids, solidCount, keepIns, keepInCount, edgeX, edgeZ, edgeNeed, accept } = squeeze;
  const brushOnDepth = squeeze.brushOnDepth ?? false;
  const pathCores = squeeze.pathCount < 0 ? solids : squeeze.paths;
  const pathCount = squeeze.pathCount < 0 ? solidCount : squeeze.pathCount;
  // Bounds first: a candidate outside a core's bound is further than its
  // reach from it, so clear of it, not inside it, and a way out whose own
  // bound misses it never comes within its reach. Every test below skips
  // what its bound already answers, and answers the rest exactly as before.
  // A search for a top to stand on by a bridge's parapet, finding none,
  // asked 177,681 keep-in tests over 5,043 candidates it turned down, every
  // keep-in for every one (seed 7's census).
  for (let k = 0; k < solidCount; k += 1) boundCore(solids[k] as Core, solidBounds, k);
  for (let k = 0; k < keepInCount; k += 1) boundCore(keepIns[k] as Core, keepInBounds, k);
  for (let k = 0; k < pathCount; k += 1) boundCore(pathCores[k] as Core, pathBounds, k);
  for (let k = 0; k < pathCount; k += 1) {
    const core = pathCores[k] as Core;
    depthAtStart[k] = core.reach - coreDistance(core, px, pz);
    coreNormal(core, px, pz);
    normalAtStartX[k] = normalScratch.x;
    normalAtStartZ[k] = normalScratch.z;
  }
  const edged = !Number.isNaN(edgeNeed);

  // The solid that turned the last candidate down is asked first: clear of
  // every solid is all of them or none, so the order changes no answer, only
  // how soon a candidate inside one hears it. Candidates come in runs along
  // the same outlines and are mostly held by the same solid as the last;
  // asked in list order, a search for a top to stand on by a bridge's
  // parapet, which found none, asked 241,702 times over 12,149 candidates
  // (seed 7's census, 7 ms of one frame, twice).
  let blocker = -1;
  const valid = (qx: number, qz: number): boolean => {
    if (blocker >= 0 && !outsideBound(solidBounds, blocker, qx, qz)) {
      const core = solids[blocker] as Core;
      if (coreDistance(core, qx, qz) < core.reach - CLEAR_EPSILON) return false;
    }
    for (let k = 0; k < solidCount; k += 1) {
      if (k === blocker || outsideBound(solidBounds, k, qx, qz)) continue;
      const core = solids[k] as Core;
      if (coreDistance(core, qx, qz) < core.reach - CLEAR_EPSILON) {
        blocker = k;
        return false;
      }
    }
    if (keepInCount > 0) {
      let inside = false;
      for (let k = 0; k < keepInCount && !inside; k += 1) {
        if (outsideBound(keepInBounds, k, qx, qz)) continue;
        const core = keepIns[k] as Core;
        inside = coreDistance(core, qx, qz) <= core.reach + CLEAR_EPSILON;
      }
      if (!inside) return false;
    }
    const mx = qx - px;
    const mz = qz - pz;
    if (edged && mx * edgeX + mz * edgeZ < edgeNeed - CLEAR_EPSILON) return false;
    const refuser = wayRefuser(px, pz, qx, qz, true, brushOnDepth);
    if (refuser >= 0 && !roundTheRim(refuser, qx, qz)) return false;
    return accept ? accept(qx, qz) : true;
  };
  /**
   * The first path core that refuses the straight way `a`–`b`, or -1. In it
   * already at `p`, the way out may not take her deeper than she was; not in
   * it, it may not take her in: either by more than a brush. `fromStart`: the
   * way begins at `p`, where a box's own inside asks its start's direction.
   * `brushed`: a brush deeper than she was, as `Squeeze`'s `brushOnDepth`.
   */
  const wayRefuser = (ax: number, az: number, bx: number, bz: number, fromStart: boolean, brushed: boolean): number => {
    const mx = bx - ax;
    const mz = bz - az;
    const length = Math.hypot(mx, mz);
    if (!(length > 0)) return -1;
    const wayMinX = Math.min(ax, bx);
    const wayMaxX = Math.max(ax, bx);
    const wayMinZ = Math.min(az, bz);
    const wayMaxZ = Math.max(az, bz);
    for (let k = 0; k < pathCount; k += 1) {
      if (wayMaxX < (pathBounds[k * 4] as number) || wayMinX > (pathBounds[k * 4 + 1] as number) || wayMaxZ < (pathBounds[k * 4 + 2] as number) || wayMinZ > (pathBounds[k * 4 + 3] as number)) continue;
      const core = pathCores[k] as Core;
      const depth = depthAtStart[k] as number;
      const allowed = brushed ? Math.max(depth, 0) + PATH_GRAZE : Math.max(depth, PATH_GRAZE);
      if (core.reach - segmentCoreDistance(core, ax, az, bx, bz) > allowed + CLEAR_EPSILON) return k;
      // Started inside the core itself (a box's, the one core with an
      // inside), the nearest approach reads 0 all the way: deeper is asked
      // of the start's own direction, as concavity allows.
      if (fromStart && depth > core.reach && mx * (normalAtStartX[k] as number) + mz * (normalAtStartZ[k] as number) < -1e-9 * Math.max(length, 1)) return k;
    }
    return -1;
  };
  /**
   * **The way round a round body's rim**, where the straight way clips it:
   * two straight ways, through the point on its outline (her body touching
   * it) nearest where the straight way came closest to its middle. The way
   * round a bush follows its outline; the straight way to the place beyond is
   * a chord, which dips in by its sagitta, a few centimetres for a short way
   * past a big bush. Off the end of a knee-high stone wall into the gap
   * before a bush (seed 3's census), every straight way out clipped the
   * bush's rim by 0.07 m, past the brush a way may go, and she stayed 0.61 m
   * inside the wall for good.
   *
   * Each leg is asked as the straight way is, against the depths at `p`, and
   * each may go a brush deeper than she was into what she is already in
   * (`brushOnDepth`'s rule): the rim there runs past the wall's end, a
   * centimetre nearer it than where she stood, and no way out of that pinch
   * goes deeper into neither. Only the bend is asked this way. The straight
   * way she is then moved along goes no deeper into anything she is in than
   * she was, and into the rim it rounds no further than its sagitta.
   */
  const roundTheRim = (k: number, qx: number, qz: number): boolean => {
    const core = pathCores[k] as Core;
    if (core.kind !== CORE_POINT) return false;
    const dx = qx - px;
    const dz = qz - pz;
    const lengthSquared = dx * dx + dz * dz;
    const t = Math.min(Math.max(((core.ax - px) * dx + (core.az - pz) * dz) / lengthSquared, 0), 1);
    const ox = px + dx * t - core.ax;
    const oz = pz + dz * t - core.az;
    const off = Math.hypot(ox, oz);
    // Through its middle, there is no rim to go round.
    if (!(off > 1e-9)) return false;
    const wx = core.ax + (ox / off) * core.reach;
    const wz = core.az + (oz / off) * core.reach;
    return wayRefuser(px, pz, wx, wz, true, true) < 0 && wayRefuser(wx, wz, qx, qz, false, true) < 0;
  };

  let best = Infinity;
  let bestX = Number.NaN;
  let bestZ = Number.NaN;
  const consider = (qx: number, qz: number): void => {
    const d = Math.hypot(qx - px, qz - pz);
    if (d > reach + TIE) return;
    if (d > best + TIE) return;
    const tie = d >= best - TIE;
    if (tie && !(qx < bestX - TIE || (qx <= bestX + TIE && qz < bestZ - TIE))) return;
    if (!valid(qx, qz)) return;
    if (!tie || d < best) best = Math.min(best, d);
    bestX = qx;
    bestZ = qz;
  };

  consider(px, pz);
  if (best === 0) {
    out.x = px;
    out.z = pz;
    return 0;
  }

  pieceCount = 0;
  for (let k = 0; k < solidCount; k += 1) addOutline(solids[k] as Core);
  for (let k = 0; k < keepInCount; k += 1) addOutline(keepIns[k] as Core);
  if (edged) addLine(px + edgeX * edgeNeed, pz + edgeZ * edgeNeed, -edgeZ, edgeX);
  for (let i = 0; i < pieceCount; i += 1) {
    const piece = pieces[i] as Piece;
    piece.near = piece.line ? Math.abs(cross(piece.ux, piece.uz, px - piece.x, pz - piece.z)) : Math.abs(Math.hypot(px - piece.x, pz - piece.z) - piece.r);
  }
  // Nearest first, so the search stops at the first piece too far to matter.
  // The order of equally near pieces never decides anything: ties do.
  const sorted = pieces.slice(0, pieceCount).sort((a, b) => a.near - b.near);

  // The foot of `p` on each piece.
  for (const piece of sorted) {
    if (piece.near > Math.min(best, reach) + TIE) break;
    if (piece.line) {
      const t = (px - piece.x) * piece.ux + (pz - piece.z) * piece.uz;
      consider(piece.x + piece.ux * t, piece.z + piece.uz * t);
    } else {
      const dx = px - piece.x;
      const dz = pz - piece.z;
      const d = Math.hypot(dx, dz);
      if (d < 1e-12) consider(piece.x + piece.r, piece.z);
      else consider(piece.x + (dx / d) * piece.r, piece.z + (dz / d) * piece.r);
    }
  }
  // Where two pieces cross.
  for (let i = 0; i < sorted.length; i += 1) {
    const a = sorted[i] as Piece;
    if (a.near > Math.min(best, reach) + TIE) break;
    for (let j = i + 1; j < sorted.length; j += 1) {
      const b = sorted[j] as Piece;
      if (b.near > Math.min(best, reach) + TIE) break;
      crossings(a, b, consider);
    }
  }
  if (Number.isNaN(bestX)) return Infinity;
  out.x = bestX;
  out.z = bestZ;
  return best;
}

/** Every point where two pieces cross, handed to `visit`. */
function crossings(a: Readonly<Piece>, b: Readonly<Piece>, visit: (x: number, z: number) => void): void {
  if (a.line && b.line) {
    const denominator = cross(a.ux, a.uz, b.ux, b.uz);
    if (Math.abs(denominator) < 1e-12) return;
    const t = cross(b.x - a.x, b.z - a.z, b.ux, b.uz) / denominator;
    visit(a.x + a.ux * t, a.z + a.uz * t);
    return;
  }
  if (a.line !== b.line) {
    const line = a.line ? a : b;
    const circle = a.line ? b : a;
    const t = (circle.x - line.x) * line.ux + (circle.z - line.z) * line.uz;
    const fx = line.x + line.ux * t;
    const fz = line.z + line.uz * t;
    const offSquared = (circle.x - fx) ** 2 + (circle.z - fz) ** 2;
    const hSquared = circle.r * circle.r - offSquared;
    if (hSquared < -1e-12) return;
    const h = Math.sqrt(Math.max(hSquared, 0));
    visit(fx + line.ux * h, fz + line.uz * h);
    if (h > 0) visit(fx - line.ux * h, fz - line.uz * h);
    return;
  }
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const d = Math.hypot(dx, dz);
  if (d < 1e-12 || d > a.r + b.r + 1e-12 || d < Math.abs(a.r - b.r) - 1e-12) return;
  const along = (a.r * a.r - b.r * b.r + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(a.r * a.r - along * along, 0));
  const mx = a.x + (dx / d) * along;
  const mz = a.z + (dz / d) * along;
  visit(mx - (dz / d) * h, mz + (dx / d) * h);
  if (h > 0) visit(mx + (dz / d) * h, mz - (dx / d) * h);
}
