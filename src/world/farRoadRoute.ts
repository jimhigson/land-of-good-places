import { registerPlanCache } from '../boot/planCaches';
import { hashString, Rng } from '../core/mathUtils';

/**
 * The quintic Hermite basis for a slope at the start: 0 at both ends, slope 1
 * at the start and 0 at the end, and no bend at either.
 */
function slopeShape(x: number): number {
  const t = Math.min(1, Math.max(0, x));
  const t3 = t * t * t;
  return t - 6 * t3 + 8 * t3 * t - 3 * t3 * t * t;
}

/** Ken Perlin's `6x⁵ − 15x⁴ + 10x³`: 0 to 1 with no slope and no bend at either end. */
function smootherstep(x: number): number {
  const t = Math.min(1, Math.max(0, x));
  return t * t * t * (t * (t * 6 - 15) + 10);
}
import { edgeRadiusAt, PARK_BOUNDARY } from './boundary';
import { entranceRoadStations, type RoadStation } from './entrance/roadRoute';
import { ROAD_HALF_WIDTH, ROAD_TILE_METRES } from './entrance/road';
import { PLANET_CENTRE_WORLD_Y, PLANET_RADIUS } from './geo';
import { PARK_SEED } from './parkManifest';
import { groundRadiusAt, terrainHeight } from './terrain';

/**
 * **Where the cat bus's road goes once it has left the park's ground** — the
 * one owner of its line, as `entrance/roadRoute.ts` is of the part the bus
 * drives.
 *
 * Jim, 21 December 2026, from the balloon, on the road now that the ground runs
 * on to the horizon (`farGround.ts`): *"Yes the road should continue, as should
 * the trees."* Before the far ground the road ran off the edge of the terrain
 * disc, which was the edge of the world; with a planet under it, a road that
 * stops is a road that visibly stops in a field.
 *
 * ## A loop, so there is no end anywhere
 *
 * The road leaves each of its two tails and carries on round the planet, and
 * the two carry-ons are **one road**: out from one tail, round the back of the
 * planet, and in to the other. With the kerb and the tails it is a closed loop
 * round the park, so there is no end to see from any eye — not from the top of
 * the balloon's climb, not from a free camera anywhere. That is a property of
 * the shape rather than a measurement of which eyes can reach where, so it
 * cannot go stale when somebody builds a taller ride.
 *
 * ## The shape
 *
 * In the polar frame round the park's centre — `θ` the angle round the ball
 * from it, `φ` the bearing — the road is a graph `θ(φ)`: it starts at one
 * tail's end with that tail's own heading, swings out and round the far side
 * of the planet, and comes back to the other tail's end with its heading.
 * Being a graph over the bearing, it goes round the park exactly once and
 * cannot cross itself. `θ` is a Hermite spline through seven knots; the
 * interior ones wander by a seeded amount (gentle S-bends, different on every
 * park), the end ones are the tails' own ends, with their slopes, so the join
 * is smooth.
 *
 * ## Backtracking
 *
 * A route is refused — and the next wander tried, the last try being no wander
 * at all — if it turns tighter than {@link FAR_ROAD_MIN_TURN_RADIUS}, comes
 * nearer the park than its own two ends do, comes within a road's width of the
 * kerb or the tails away from its joins, or comes within a road's width of
 * itself. None of those is ever accepted: if no try clears, the park does not
 * build, which a test sees at once.
 *
 * Nothing the park built stands where this goes: the tails end outside the
 * Rail Race and the bus's stop, beyond everything but the treeline, and the
 * treeline gives way to this road exactly as it does to the bus's own
 * corridor (`Scenery.buildTreeline`), because this is a pure plan made before
 * any tree is planted.
 */

/** Spacing of the road's rows, metres. One, like the bus's stations, so the ribbon follows the ground it lies on. */
export const FAR_ROAD_ROW_SPACING = 1;
/**
 * The tightest the road may turn, as a radius on the ground, metres. A gentle
 * country road: well over twice the cat bus's length, and gentler than the
 * tails the bus itself drives round.
 */
export const FAR_ROAD_MIN_TURN_RADIUS = 40;
/** How far round the ball the road reaches at its farthest, behind the park. */
const FARTHEST = (140 * Math.PI) / 180;
/**
 * Where along the road (as a share of the bearing it covers) the wander knots
 * sit. None near the ends: there the road keeps to the plain turn away from
 * the park, which is what keeps that turn gentle.
 */
const WANDER_KNOTS = [0, 0.12, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.88, 1] as const;
/** The most a knot wanders round the ball, radians. */
const WANDER_THETA = (7 * Math.PI) / 180;
/**
 * How sharply the road turns away from the park where it leaves its two tails,
 * a try at a time: one over the radius of that bend, metres. A tail may end
 * still heading in a little, the ground climbing under it, and the plain turn
 * away then came nearer the wall than the tail's own end; no wander could mend
 * it, there being none there.
 */
const TURNS_AWAY = [0, 1 / 120, 1 / 80, 1 / 60] as const;
/** Over how much of the road from each end, as a share of the bearing it covers: as far as there is no wander. */
const TURNS_AWAY_OVER = 0.12;
/** Tries before giving up; the last is the plain route with no wander. */
const ATTEMPTS = 12;
/** Samples of the spline, from which the rows are spaced out by arc length. */
const FINE_STEPS = 24000;
/** How far from each join the road is not held against the tail it joins, metres. */
const JOIN_SKIP = 40;
/** Clearance kept between two runs of road, beyond touching, metres. */
const ROAD_GAP = 1;
/** Rows either side of a row its turn is measured over. */
const TURN_BASELINE = 4;

export interface FarRoadRoute {
  /** Rows, including both ends. */
  readonly rows: number;
  /** Each row's centre, on the planet of radius `PLANET_RADIUS`, relative to its centre: 3 a row. */
  readonly centres: Float64Array;
  /** Each row's unit vector across the road towards the park's side (column 0): 3 a row. */
  readonly inner: Float64Array;
  /** Metres along the road from the first row. */
  readonly along: Float64Array;
  readonly length: number;
  /** The bus road's own `at` at the first row and the last. */
  readonly startAt: number;
  readonly endAt: number;
  /**
   * The slabs are stretched along this road by this factor so the texture comes
   * round the loop to land on the second tail exactly as the tail has it: one
   * pattern of slabs and dashes, no jump at either join. Within a fraction of a
   * percent of 1.
   */
  readonly vStretch: number;
  /** Which try was taken (0 first; `ATTEMPTS - 1` is the plain route). */
  readonly attempt: number;
  /** The tightest turn on the road as built, metres, and how far along it is. */
  readonly minTurnRadius: number;
  readonly minTurnAt: number;
}

interface Polar {
  readonly theta: number;
  readonly bearing: number;
}

/** Where a point on the bus's road is, in the polar frame round the park's centre. */
function polarOf(x: number, z: number): Polar {
  const y = terrainHeight(x, z) - PLANET_CENTRE_WORLD_Y;
  const length = Math.hypot(x, y, z);
  return { theta: Math.acos(y / length), bearing: Math.atan2(z, x) };
}

/** `a - b`, as the shortest turn. */
function turn(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** A Hermite spline through `(t[i], v[i])` with slopes `m[i]`. */
function hermite(ts: readonly number[], vs: readonly number[], ms: readonly number[], t: number): number {
  let i = 0;
  while (i < ts.length - 2 && t > (ts[i + 1] as number)) i += 1;
  const t0 = ts[i] as number;
  const h = (ts[i + 1] as number) - t0;
  const s = (t - t0) / h;
  const s2 = s * s;
  const s3 = s2 * s;
  return (
    (2 * s3 - 3 * s2 + 1) * (vs[i] as number) +
    (s3 - 2 * s2 + s) * h * (ms[i] as number) +
    (-2 * s3 + 3 * s2) * (vs[i + 1] as number) +
    (s3 - s2) * h * (ms[i + 1] as number)
  );
}

function directionOf(theta: number, bearing: number, out: Float64Array, at: number): void {
  const across = Math.sin(theta);
  out[at] = across * Math.cos(bearing);
  out[at + 1] = Math.cos(theta);
  out[at + 2] = across * Math.sin(bearing);
}

let routeCache: FarRoadRoute | null = null;
registerPlanCache(() => {
  routeCache = null;
  gridCache = null;
});

/** The far road's route on this park. Built once and shared; see the module's header. */
export function farRoadRoute(): FarRoadRoute {
  routeCache ??= planFarRoad();
  return routeCache;
}

function planFarRoad(): FarRoadRoute {
  const stations = entranceRoadStations();
  const a = stations[0] as RoadStation;
  const a1 = stations[1] as RoadStation;
  const b = stations[stations.length - 1] as RoadStation;
  const b1 = stations[stations.length - 2] as RoadStation;
  const pa = polarOf(a.x, a.z);
  const pa1 = polarOf(a1.x, a1.z);
  const pb = polarOf(b.x, b.z);
  const pb1 = polarOf(b1.x, b1.z);

  // Which way round the bearing runs leaving the first tail outward — away from
  // the gate — and the second tail's bearing unwrapped to be that way round.
  const sense = Math.sign(turn(pa.bearing, pa1.bearing)) || 1;
  const startBearing = pa.bearing;
  let endBearing = pb.bearing;
  while (sense * (endBearing - startBearing) <= 0) endBearing += sense * Math.PI * 2;
  while (sense * (endBearing - startBearing) > Math.PI * 2) endBearing -= sense * Math.PI * 2;
  const span = endBearing - startBearing;
  if (Math.abs(span) <= Math.PI) {
    throw new Error(`far road: the tails' ends are ${(Math.abs(span) * 180 / Math.PI).toFixed(1)}° apart the long way round — the road would come back past the gate`);
  }
  // The tails' own slopes, dθ per radian of bearing, read off their last metre.
  const slopeA = (pa.theta - pa1.theta) / turn(pa.bearing, pa1.bearing);
  const slopeB = (pb.theta - pb1.theta) / turn(pb.bearing, pb1.bearing);

  // **The plain road**, as `θ` over `t` (the share of the bearing covered):
  // each half a quintic Hermite from its tail's end — the tail's own slope,
  // and no bend, at the join — out to `FARTHEST` at the middle with no slope
  // and no bend there either, so the two halves meet smoothly behind the park.
  const outA = slopeA * span;
  const outB = slopeB * span;
  const plainTheta = (t: number): number => {
    if (t <= 0.5) return pa.theta + (FARTHEST - pa.theta) * smootherstep(t / 0.5) + outA * 0.5 * slopeShape(t / 0.5);
    return pb.theta + (FARTHEST - pb.theta) * smootherstep((1 - t) / 0.5) - outB * 0.5 * slopeShape((1 - t) / 0.5);
  };

  const rng = new Rng(hashString(`far-road:${PARK_SEED}`));
  const failures: string[] = [];
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const plain = attempt === ATTEMPTS - 1;
    // Drawn on every try so the stream is the same shape whatever is used.
    const wander = WANDER_KNOTS.map((t) => {
      const roll = rng.range(-1, 1) * WANDER_THETA;
      return plain || t <= 0.12 || t >= 0.88 ? 0 : roll;
    });
    const slopes = WANDER_KNOTS.map((_, k) => {
      if (k === 0 || k === WANDER_KNOTS.length - 1) return 0;
      return ((wander[k + 1] as number) - (wander[k - 1] as number)) / ((WANDER_KNOTS[k + 1] as number) - (WANDER_KNOTS[k - 1] as number));
    });
    // No height or slope of its own at the join, nor where it ends.
    const bend = TURNS_AWAY[attempt % TURNS_AWAY.length] as number;
    const away = (t: number): number => {
      const u = Math.min(t, 1 - t) / TURNS_AWAY_OVER;
      if (u >= 1) return 0;
      const metres = u * TURNS_AWAY_OVER * Math.abs(span) * PLANET_RADIUS * Math.sin(t < 0.5 ? pa.theta : pb.theta);
      return ((bend * metres * metres) / 2 / PLANET_RADIUS) * (1 - u) ** 3;
    };
    const theta = (t: number): number => plainTheta(t) + hermite(WANDER_KNOTS, wander, slopes, t) + away(t);
    const route = sampleRoute(theta, startBearing, span, a, b, attempt);
    const foul = routeFoul(route, stations);
    if (!foul) return route;
    failures.push(`try ${attempt}: ${foul}`);
  }
  throw new Error(`far road: no route round the planet clears on park ${PARK_SEED}:\n  ${failures.join('\n  ')}`);
}

/** The spline sampled finely, then spaced into rows a {@link FAR_ROAD_ROW_SPACING} apart by arc length. */
function sampleRoute(
  theta: (t: number) => number,
  startBearing: number,
  span: number,
  a: RoadStation,
  b: RoadStation,
  attempt: number,
): FarRoadRoute {
  const fine = new Float64Array((FINE_STEPS + 1) * 3);
  const arc = new Float64Array(FINE_STEPS + 1);
  for (let i = 0; i <= FINE_STEPS; i += 1) {
    const t = i / FINE_STEPS;
    directionOf(theta(t), startBearing + t * span, fine, i * 3);
    if (i > 0) {
      arc[i] = (arc[i - 1] as number) + PLANET_RADIUS * Math.hypot(
        (fine[i * 3] as number) - (fine[i * 3 - 3] as number),
        (fine[i * 3 + 1] as number) - (fine[i * 3 - 2] as number),
        (fine[i * 3 + 2] as number) - (fine[i * 3 - 1] as number),
      );
    }
  }
  const length = arc[FINE_STEPS] as number;
  const segments = Math.max(2, Math.round(length / FAR_ROAD_ROW_SPACING));
  const rows = segments + 1;
  const centres = new Float64Array(rows * 3);
  const along = new Float64Array(rows);
  let j = 0;
  for (let k = 0; k < rows; k += 1) {
    const s = (k / segments) * length;
    while (j < FINE_STEPS - 1 && (arc[j + 1] as number) < s) j += 1;
    const f = ((s - (arc[j] as number)) / Math.max(1e-9, (arc[j + 1] as number) - (arc[j] as number)));
    const x = (fine[j * 3] as number) * (1 - f) + (fine[j * 3 + 3] as number) * f;
    const y = (fine[j * 3 + 1] as number) * (1 - f) + (fine[j * 3 + 4] as number) * f;
    const z = (fine[j * 3 + 2] as number) * (1 - f) + (fine[j * 3 + 5] as number) * f;
    const l = Math.hypot(x, y, z);
    centres[k * 3] = (x / l) * PLANET_RADIUS;
    centres[k * 3 + 1] = (y / l) * PLANET_RADIUS;
    centres[k * 3 + 2] = (z / l) * PLANET_RADIUS;
    along[k] = s;
  }

  // Across: in the tangent plane, square to the road, on the park's side.
  const inner = new Float64Array(rows * 3);
  for (let k = 0; k < rows; k += 1) {
    const ahead = Math.min(rows - 1, k + 1);
    const behind = Math.max(0, k - 1);
    const hx = (centres[ahead * 3] as number) - (centres[behind * 3] as number);
    const hy = (centres[ahead * 3 + 1] as number) - (centres[behind * 3 + 1] as number);
    const hz = (centres[ahead * 3 + 2] as number) - (centres[behind * 3 + 2] as number);
    const ux = (centres[k * 3] as number) / PLANET_RADIUS;
    const uy = (centres[k * 3 + 1] as number) / PLANET_RADIUS;
    const uz = (centres[k * 3 + 2] as number) / PLANET_RADIUS;
    // up × heading points one way across. The park's side is the one towards
    // the pole (+y): the pole's own tangent component here is +y less its share
    // along up, and since this vector is square to up, its dot with that is
    // just its `y`.
    let cx = uy * hz - uz * hy;
    let cy = uz * hx - ux * hz;
    let cz = ux * hy - uy * hx;
    if (cy < 0) {
      cx = -cx;
      cy = -cy;
      cz = -cz;
    }
    const l = Math.hypot(cx, cy, cz) || 1;
    inner[k * 3] = cx / l;
    inner[k * 3 + 1] = cy / l;
    inner[k * 3 + 2] = cz / l;
  }

  // The slabs come round the loop to land on the second tail as it has them.
  const startAt = a.at;
  const endAt = b.at;
  const wraps = Math.round((length + endAt - startAt) / ROAD_TILE_METRES);
  const vStretch = (startAt - endAt + wraps * ROAD_TILE_METRES) / length;

  const turnAt = tightestTurn(centres, along, rows);
  return {
    rows,
    centres,
    inner,
    along,
    length,
    startAt,
    endAt,
    vStretch,
    attempt,
    minTurnRadius: turnAt.radius,
    minTurnAt: turnAt.at,
  };
}

/** The tightest turn along the road, as a radius on the ground: heading change in the tangent plane over arc. */
function tightestTurn(centres: Float64Array, along: Float64Array, rows: number): { radius: number; at: number } {
  let tightest = { radius: Infinity, at: 0 };
  const k0 = TURN_BASELINE;
  for (let k = k0; k + k0 < rows; k += 1) {
    const ux = (centres[k * 3] as number) / PLANET_RADIUS;
    const uy = (centres[k * 3 + 1] as number) / PLANET_RADIUS;
    const uz = (centres[k * 3 + 2] as number) / PLANET_RADIUS;
    const tangent = (from: number, to: number): [number, number, number] => {
      let x = (centres[to * 3] as number) - (centres[from * 3] as number);
      let y = (centres[to * 3 + 1] as number) - (centres[from * 3 + 1] as number);
      let z = (centres[to * 3 + 2] as number) - (centres[from * 3 + 2] as number);
      const up = x * ux + y * uy + z * uz;
      x -= up * ux;
      y -= up * uy;
      z -= up * uz;
      const l = Math.hypot(x, y, z) || 1;
      return [x / l, y / l, z / l];
    };
    const [ax, ay, az] = tangent(k - k0, k);
    const [bx, by, bz] = tangent(k, k + k0);
    const angle = Math.acos(Math.min(1, Math.max(-1, ax * bx + ay * by + az * bz)));
    const run = ((along[k + k0] as number) - (along[k - k0] as number)) / 2;
    if (angle > 1e-9 && run / angle < tightest.radius) tightest = { radius: run / angle, at: along[k] as number };
  }
  return tightest;
}

/** Why `route` may not be laid, or `null` if it may. See the module header's "Backtracking". */
function routeFoul(route: FarRoadRoute, stations: readonly RoadStation[]): string | null {
  if (route.minTurnRadius < FAR_ROAD_MIN_TURN_RADIUS) {
    return `turns at a ${route.minTurnRadius.toFixed(1)} m radius, under ${FAR_ROAD_MIN_TURN_RADIUS}, ${route.minTurnAt.toFixed(0)} m along`;
  }
  const { rows, centres, along, length } = route;
  // No nearer the park than its own two ends.
  // A metre's grace: the wall's own spline bends under the tails' ends, so the
  // first metres can read a few centimetres nearer without the road moving in.
  const endsOutset = Math.min(outsetOf(centres, 0), outsetOf(centres, rows - 1));
  for (let k = 0; k < rows; k += 1) {
    if ((centres[k * 3 + 1] as number) <= 0) continue; // past the equator: nowhere near the park
    const outset = outsetOf(centres, k);
    if (outset < endsOutset - 1 || outset < ROAD_HALF_WIDTH + ROAD_GAP) {
      return `row ${k} is ${outset.toFixed(2)} m outside the park's wall, nearer than its own ends (${endsOutset.toFixed(2)})`;
    }
  }
  // Clear of the kerb and the tails, away from the two joins.
  for (let k = 0; k < rows; k += 1) {
    const s = along[k] as number;
    if (s < JOIN_SKIP || length - s < JOIN_SKIP) continue;
    if ((centres[k * 3 + 1] as number) <= 0) continue;
    const [x, z] = planOf(centres, k);
    for (const station of stations) {
      const gap = Math.hypot(station.x - x, station.z - z);
      if (gap < 2 * ROAD_HALF_WIDTH + ROAD_GAP) {
        return `row ${k} passes ${gap.toFixed(2)} m from the bus's road at ${station.at.toFixed(1)}`;
      }
    }
  }
  // Clear of itself, away from its own neighbourhood.
  const grid = buildGrid(route);
  for (let k = 0; k < rows; k += 1) {
    const near = nearestSegment(grid, route, centres[k * 3] as number, centres[k * 3 + 1] as number, centres[k * 3 + 2] as number, 2 * ROAD_HALF_WIDTH + ROAD_GAP, along[k] as number, 6 * ROAD_HALF_WIDTH);
    if (near < 2 * ROAD_HALF_WIDTH + ROAD_GAP) return `row ${k} passes ${near.toFixed(2)} m from another stretch of itself`;
  }
  return null;
}

/**
 * Where a row lies in plan, **on the ground it is laid on** (`farRoad.ts`), not
 * on the bare ball: 140 m out, 3 m of dip or hill under it is 1.7 m of plan.
 * Meaningful on the park's hemisphere; past {@link NEAR_THE_PARK} the ball's own does.
 */
function planOf(centres: Float64Array, k: number): readonly [number, number] {
  const [x, y, z] = [centres[k * 3] as number, centres[k * 3 + 1] as number, centres[k * 3 + 2] as number];
  if (y <= 0 || Math.hypot(x, z) > PARK_BOUNDARY.maxRadius + NEAR_THE_PARK) return [x, z];
  let share = 1;
  for (let pass = 0; pass < 6; pass += 1) share = groundRadiusAt(x * share, z * share) / PLANET_RADIUS;
  return [x * share, z * share];
}

/** How far past the park's furthest wall a row's own ground is asked for, metres: well past the bus's road. */
const NEAR_THE_PARK = 45;

/** A row's distance outside the park's wall, in plan — meaningful on the park's hemisphere. */
function outsetOf(centres: Float64Array, k: number): number {
  const [x, z] = planOf(centres, k);
  return Math.hypot(x, z) - edgeRadiusAt(PARK_BOUNDARY, Math.atan2(z, x));
}

// ----------------------------------------------------------- nearest the road

/** Cell size of the lookup grid, metres. */
const GRID_CELL = 25;

interface RouteGrid {
  readonly cells: Map<number, number[]>;
}

let gridCache: RouteGrid | null = null;

/** A cell's key: the planet is under 20 cells across each way, so 1024 a side is room to spare. */
function cellKey(ix: number, iy: number, iz: number): number {
  return ((ix + 512) * 1024 + (iy + 512)) * 1024 + (iz + 512);
}

function buildGrid(route: FarRoadRoute): RouteGrid {
  const cells = new Map<number, number[]>();
  const { centres, rows } = route;
  for (let k = 0; k + 1 < rows; k += 1) {
    const keys = new Set<number>();
    for (const r of [k, k + 1]) {
      keys.add(cellKey(
        Math.floor((centres[r * 3] as number) / GRID_CELL),
        Math.floor((centres[r * 3 + 1] as number) / GRID_CELL),
        Math.floor((centres[r * 3 + 2] as number) / GRID_CELL),
      ));
    }
    for (const key of keys) {
      const list = cells.get(key);
      if (list) list.push(k);
      else cells.set(key, [k]);
    }
  }
  return { cells };
}

/**
 * The distance from a point on the planet's ball (relative to its centre,
 * radius `PLANET_RADIUS`) to the road's centre line, capped at `within`
 * (which must be under {@link GRID_CELL}); segments within `skipRun` metres
 * along the road of `skipAt` are ignored.
 */
function nearestSegment(
  grid: RouteGrid,
  route: FarRoadRoute,
  px: number,
  py: number,
  pz: number,
  within: number,
  skipAt = Number.NaN,
  skipRun = 0,
): number {
  const { centres, along } = route;
  const ix = Math.floor(px / GRID_CELL);
  const iy = Math.floor(py / GRID_CELL);
  const iz = Math.floor(pz / GRID_CELL);
  let best = within;
  for (let dx = -1; dx <= 1; dx += 1) {
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        const list = grid.cells.get(cellKey(ix + dx, iy + dy, iz + dz));
        if (!list) continue;
        for (const k of list) {
          if (Math.abs((along[k] as number) - skipAt) < skipRun) continue;
          const ax = centres[k * 3] as number;
          const ay = centres[k * 3 + 1] as number;
          const az = centres[k * 3 + 2] as number;
          const bx = (centres[k * 3 + 3] as number) - ax;
          const by = (centres[k * 3 + 4] as number) - ay;
          const bz = (centres[k * 3 + 5] as number) - az;
          const ll = bx * bx + by * by + bz * bz;
          const t = ll > 0 ? Math.min(1, Math.max(0, ((px - ax) * bx + (py - ay) * by + (pz - az) * bz) / ll)) : 0;
          const d = Math.hypot(px - ax - bx * t, py - ay - by * t, pz - az - bz * t);
          if (d < best) best = d;
        }
      }
    }
  }
  return best;
}

/**
 * **How far a world point's foot is from the far road's centre line**, metres,
 * capped at `within` (at most 20): the point is carried along its radial down
 * to the planet's surface first, so a canopy several metres up is asked about
 * the ground it overhangs. What the treeline and the far trees give way to.
 */
export function distanceToFarRoad(x: number, y: number, z: number, within = 20): number {
  const route = farRoadRoute();
  gridCache ??= buildGrid(route);
  const ry = y - PLANET_CENTRE_WORLD_Y;
  const l = Math.hypot(x, ry, z);
  if (l === 0) return within;
  const scale = PLANET_RADIUS / l;
  return nearestSegment(gridCache, route, x * scale, ry * scale, z * scale, Math.min(within, GRID_CELL - 1));
}
