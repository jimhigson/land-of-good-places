import { Vector3, type Camera } from 'three';
import { PLANET_CENTRE_WORLD_Y, PLANET_RADIUS } from './geo';
import { terrainEdgeRadius } from './boundary';
import { groundShaped, LATTICE_REACH } from './hills';
import { GROUND_WAVE_MAX_DIP, terrainHeight } from './terrain';
import { isOutdoors } from './up';

/**
 * **What the curve of the planet hides from an eye** — the one owner of that
 * question (Jim, December 2026: *"anything whose top is below the line of sight
 * over the curve of the ball, as seen from the camera, need not be drawn"*).
 *
 * The planet is a ball of {@link PLANET_RADIUS} round {@link PLANET_CENTRE_WORLD_Y},
 * with no edge and no special cases: the ground goes on for ever, drawn or not.
 * A point is hidden from the eye when the straight line from the eye to it
 * passes through the ball. For a point at distance ρ from the centre, seen from
 * an eye at distance ε, that is exactly when the angle between the two at the
 * centre exceeds `acos(R/ε) + acos(R/ρ)` — the eye's horizon angle plus the
 * point's. Nothing else enters.
 *
 * ## An item is a sphere, and the test is conservative
 *
 * Items are tested by a bounding sphere (centre P, radius r). Every point of it
 * lies within `asin(r/|P|)` of P's direction as seen from the centre, and no
 * further out than `|P| + r`, where the point's own horizon angle is largest.
 * So the whole sphere is hidden when
 *
 *     angle(P, eye) − asin(r/|P|)  >  acos(R/ε) + acos(R/(|P| + r))
 *
 * which is the exact test for a point when r = 0, and never hides anything any
 * part of which could be seen. A sphere that reaches inside the ball (a ball-pit
 * ball below the grass beside her) is *not* hidden by being underground: only
 * the curve hides, so only angle beyond the horizon counts.
 *
 * ## The ball is the grass's lowest possible surface, not its average
 *
 * The real ground rolls on the sphere by up to {@link GROUND_WAVE_MAX_DIP} below
 * it (`terrain.ts`), and a sightline over a trough sees a little further than
 * one over the sphere. So the occluding ball here is that much smaller than the
 * planet: what it hides, the real grass hides too, everywhere.
 *
 * ## And the hills hide more
 *
 * The hills go {@link GROUND_WAVE_MAX_DIP} either side of the sphere, so a ball
 * under every hollow hides little: it left a third more of the park in the
 * picture than the old, flat ground did. What the ball lets by is asked of the
 * ground itself, by the {@link Skyline}: how high the grass stands, seen from
 * the eye, before each distance each way she looks.
 *
 * ## Outdoors only
 *
 * Interiors are disjoint spaces hundreds of metres from the park
 * (`world/spaces.ts`), not places on the ball, so neither an eye nor an item in
 * one is ever tested ({@link isOutdoors}).
 */

/** The radius of the ball that does the hiding: the planet, less the deepest trough of the grass. */
export const HORIZON_OCCLUDER_RADIUS = PLANET_RADIUS - GROUND_WAVE_MAX_DIP;

/** Floats per item in a {@link writeHorizonItem} record. */
export const HORIZON_ITEM_STRIDE = 7;

/**
 * Writes the part of the test that belongs to the item alone — its direction
 * from the centre and the cosine and sine of its angular allowance — into
 * `out[at..at+4]`, so the per-frame test is one dot product. An item that is
 * not outdoors, or whose allowance reaches all the way round, is written as
 * never hidden.
 */
export function writeHorizonItem(out: Float64Array, at: number, x: number, y: number, z: number, radius: number): void {
  const dx = x;
  const dy = y - PLANET_CENTRE_WORLD_Y;
  const dz = z;
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (d === 0 || !isOutdoors(x, z)) {
    out[at + 3] = NEVER;
    return;
  }
  // The sphere's angular half-width from the centre is asin(r/|P|), and its
  // highest point is |P| + r from the centre.
  const s = Math.min(1, radius / d);
  writeCap(out, at, dx / d, dy / d, dz / d, s, Math.sqrt(1 - s * s), d + radius);
}

/**
 * **A cap: everything within an angle of one direction from the centre, and no
 * farther from the centre than a top.** The item test above is the cap of one
 * sphere; a square of the item culler (`world/itemCull.ts`) is the cap of
 * everything filed in it, which is how it is skipped whole when all of it is
 * below the horizon. Every point of a cap is at most `angle` from `direction`
 * and at most `top` from the centre, so — exactly as for a sphere — the whole
 * cap is hidden when the direction is more than `acos(R/ε) + angle + acos(R/top)`
 * from the eye's, and nothing any part of which could be seen is ever hidden.
 *
 * Build one with {@link HorizonCap}: it takes the direction once and grows the
 * angle and the top over every point and sphere it is given.
 */
export class HorizonCap {
  /** The cap's direction from the centre, a unit vector. */
  private ux = 0;
  private uy = 1;
  private uz = 0;
  /** Cosine of the widest angle so far between the direction and anything added (1 = nothing yet). */
  private cosAngle = 1;
  /** Farthest anything added reaches from the centre. */
  private top = 0;
  private outdoors = true;
  private empty = true;

  /** Starts a cap pointing at world (x, y, z) from the centre: say, the middle of a square's footprint on the ground. */
  reset(x: number, y: number, z: number): this {
    const dx = x;
    const dy = y - PLANET_CENTRE_WORLD_Y;
    const dz = z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    this.ux = dx / d;
    this.uy = dy / d;
    this.uz = dz / d;
    this.cosAngle = 1;
    this.top = 0;
    this.outdoors = true;
    this.empty = true;
    return this;
  }

  /** Grows the cap to hold the sphere at world (x, y, z) of `radius` (0 for a point). */
  addSphere(x: number, y: number, z: number, radius: number): this {
    const dx = x;
    const dy = y - PLANET_CENTRE_WORLD_Y;
    const dz = z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    this.empty = false;
    if (!isOutdoors(x, z)) this.outdoors = false;
    if (d === 0 || radius >= d) {
      this.cosAngle = -1;
      this.top = Math.max(this.top, d + radius);
      return this;
    }
    // Angle to the sphere's centre, plus its own half-width: as cosines, by
    // the difference formula, so the widest is kept without a trig call.
    const cosC = Math.max(-1, Math.min(1, (dx * this.ux + dy * this.uy + dz * this.uz) / d));
    const sinC = Math.sqrt(Math.max(0, 1 - cosC * cosC));
    const s = radius / d;
    const cosS = Math.sqrt(1 - s * s);
    const cosTotal = cosC * cosS - sinC * s;
    // Past a half turn the cosine turns back up: such a cap reaches everywhere.
    const reachesRound = sinC * cosS + cosC * s < 0 && cosTotal < 0;
    this.cosAngle = reachesRound ? -1 : Math.min(this.cosAngle, cosTotal);
    this.top = Math.max(this.top, d + radius);
    return this;
  }

  /** Writes the cap as a record {@link HorizonEye.hides} reads; a cap with anything indoors in it is never hidden. */
  write(out: Float64Array, at: number): void {
    if (this.empty || !this.outdoors || this.cosAngle <= -1) {
      out[at + 3] = NEVER;
      return;
    }
    const cosA = this.cosAngle;
    writeCap(out, at, this.ux, this.uy, this.uz, Math.sqrt(Math.max(0, 1 - cosA * cosA)), cosA, this.top);
  }
}

/**
 * The record of a cap of angular half-width (sine `s`, cosine `cosS`) round the
 * unit direction `u`, reaching `top` from the centre.
 */
function writeCap(out: Float64Array, at: number, ux: number, uy: number, uz: number, s: number, cosS: number, top: number): void {
  const R = HORIZON_OCCLUDER_RADIUS;
  // The allowance β = angle + acos(c), with c = R/top (the highest point's own
  // horizon); written as its cosine and sine by the sum formulas, so no
  // trigonometric call is made per item.
  const c = R / Math.max(R, top);
  const sinC = Math.sqrt(1 - c * c);
  out[at] = ux;
  out[at + 1] = uy;
  out[at + 2] = uz;
  out[at + 3] = cosS * c - s * sinC;
  out[at + 4] = s * c + cosS * sinC;
  out[at + 5] = Math.atan2(s, cosS);
  out[at + 6] = top;
}

/** A cosine no real angle has: marks an item the horizon never hides. */
const NEVER = 2;

/** The ground's distance from the centre by direction, in squares of this side laid on the sphere in plan; metres. */
const CELL = 2;
/** How far from the middle the cells go, in plan. */
const KNOWN = LATTICE_REACH - 4 * CELL;
const CELLS_HALF = Math.ceil(KNOWN / CELL) + 1;
const CELLS_ACROSS = 2 * CELLS_HALF;

/** The lowest the ground is in each cell, or 0 past the drawn terrain's rim: the far ground is drawn more coarsely than it is known, and hides nothing. Made again when the ground is shaped again. */
let lowest: Float32Array | null = null;
let lowestShaping = -1;
function lowestGround(): Float32Array {
  if (lowest && lowestShaping === groundShaped()) return lowest;
  const across = CELLS_ACROSS + 1;
  const corners = new Float32Array(across * across);
  for (let j = 0; j < across; j += 1) {
    for (let i = 0; i < across; i += 1) {
      const x = (i - CELLS_HALF) * CELL;
      const z = (j - CELLS_HALF) * CELL;
      // Out along this direction to the ground, which is not in the column it starts in.
      let radius = PLANET_RADIUS;
      for (let pass = 0; pass < 3; pass += 1) {
        const k = radius / PLANET_RADIUS;
        const y = terrainHeight(x * k, z * k) - PLANET_CENTRE_WORLD_Y;
        radius = Math.sqrt(x * k * x * k + z * k * z * k + y * y);
      }
      corners[j * across + i] = radius;
    }
  }
  const cells = new Float32Array(CELLS_ACROSS * CELLS_ACROSS);
  const rim = Math.min(KNOWN, terrainEdgeRadius() - 2 * CELL);
  for (let j = 0; j < CELLS_ACROSS; j += 1) {
    for (let i = 0; i < CELLS_ACROSS; i += 1) {
      if (Math.hypot(i + 0.5 - CELLS_HALF, j + 0.5 - CELLS_HALF) * CELL > rim) continue; // flat-ok: cells laid out in plan
      const at = j * across + i;
      cells[j * CELLS_ACROSS + i] = Math.min(corners[at]!, corners[at + 1]!, corners[at + across]!, corners[at + across + 1]!);
    }
  }
  lowestShaping = groundShaped();
  return (lowest = cells);
}

/** Ways round the eye the ground is looked along, and steps of {@link STEP} metres along each. */
const WAYS = 360;
const STEPS = 40;
const STEP = 4;
/** Metres the ground is taken to be lower than it is, for what is between the places it is looked at. */
const SLACK = 0.3;

/**
 * **The grass as the eye sees it**: each way round, how high it stands up to
 * each distance (a slope: up over along, in the eye's own upright frame). A way
 * is worked out when something that way is first asked of.
 *
 * An item is behind the grass when its top is lower than the grass before it is,
 * over its whole width. It is taken as widely as its cap reaches and as high as
 * its top, and the grass only where it was looked at, so what is hidden here is
 * hidden from her.
 */
class Skyline {
  private readonly slopes = new Float32Array(WAYS * STEPS);
  private readonly known = new Uint8Array(WAYS);
  private ground: Float32Array | null = null;
  private readonly eye = [0, 1, 0, 0];
  /** Two ways square to the eye's up, and to each other. */
  private readonly a = [1, 0, 0];
  private readonly b = [0, 0, 1];

  set(ex: number, ey: number, ez: number, distance: number): void {
    const { eye, a, b } = this;
    eye[0] = ex;
    eye[1] = ey;
    eye[2] = ez;
    eye[3] = distance;
    this.known.fill(0);
    this.ground = lowestGround();
    // Under the grass (in a tunnel, or swung through a bank) there is no skyline.
    const here = this.groundAlong(ex, ey, ez);
    if (!(here > 0 && distance > here + SLACK)) this.ground = null;
    const l = Math.sqrt(ex * ex + ey * ey);
    a[0] = ey / l;
    a[1] = -ex / l;
    a[2] = 0;
    b[0] = -a[1]! * ez;
    b[1] = a[0]! * ez;
    b[2] = ex * a[1]! - ey * a[0]!;
  }

  /** The ground's distance from the centre in a direction, or 0 where it is not known. */
  private groundAlong(dx: number, dy: number, dz: number): number {
    if (dy <= 0) return 0;
    const x = dx * PLANET_RADIUS;
    const z = dz * PLANET_RADIUS;
    if (x * x + z * z > KNOWN * KNOWN) return 0;
    return this.ground![(Math.floor(z / CELL) + CELLS_HALF) * CELLS_ACROSS + Math.floor(x / CELL) + CELLS_HALF]!;
  }

  private look(way: number): void {
    this.known[way] = 1;
    const { eye, a, b } = this;
    const turn = (way / WAYS) * 2 * Math.PI;
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    const wx = a[0]! * c + b[0]! * s;
    const wy = a[1]! * c + b[1]! * s;
    const wz = a[2]! * c + b[2]! * s;
    let highest = -Infinity;
    for (let step = 0; step < STEPS; step += 1) {
      const cos = COS_AT[step]!;
      const sin = SIN_AT[step]!;
      const ground = this.groundAlong(eye[0]! * cos + wx * sin, eye[1]! * cos + wy * sin, eye[2]! * cos + wz * sin);
      if (ground > 0) highest = Math.max(highest, (cos - eye[3]! / (ground - SLACK)) / sin);
      this.slopes[way * STEPS + step] = highest;
    }
  }

  /** `cosAngle`: of the angle at the centre between the eye and the item's cap. */
  hides(items: Float64Array, at: number, cosAngle: number): boolean {
    if (!this.ground) return false;
    const ux = items[at]!;
    const uy = items[at + 1]!;
    const uz = items[at + 2]!;
    const half = items[at + 5]!;
    const top = items[at + 6]!;
    const { eye, a, b } = this;
    const angle = Math.acos(Math.min(1, cosAngle));
    const near = angle - half;
    const step = Math.min(STEPS - 1, Math.floor((near * PLANET_RADIUS) / STEP) - 1);
    if (step < 0) return false;
    // Sunk in the ground (a ball pit's ball): seen down through the hole it is in.
    if (!(top > this.groundAlong(ux, uy, uz))) return false;
    // Its top looks highest where it is nearest, or a little farther off if it is well under the eye.
    const from = top < eye[3]! ? Math.min(angle + half, Math.max(near, Math.acos(top / eye[3]!))) : near;
    const highest = (Math.cos(from) - eye[3]! / top) / Math.sin(from);
    const width = Math.asin(Math.min(1, Math.sin(half) / Math.sin(angle)));
    const way = Math.atan2(ux * b[0]! + uy * b[1]! + uz * b[2]!, ux * a[0]! + uy * a[1]! + uz * a[2]!);
    const last = Math.ceil(((way + width) / (2 * Math.PI)) * WAYS);
    for (let i = Math.floor(((way - width) / (2 * Math.PI)) * WAYS); i <= last; i += 1) {
      const w = ((i % WAYS) + WAYS) % WAYS;
      if (!this.known[w]) this.look(w);
      if (!(this.slopes[w * STEPS + step]! > highest)) return false;
    }
    return true;
  }
}
const COS_AT = Float64Array.from({ length: STEPS }, (_, i) => Math.cos(((i + 1) * STEP) / PLANET_RADIUS));
const SIN_AT = Float64Array.from({ length: STEPS }, (_, i) => Math.sin(((i + 1) * STEP) / PLANET_RADIUS));

/**
 * The eye's half of the test, for one view. {@link set} it from the camera's
 * world position once a frame; {@link hides} then answers per item.
 */
export class HorizonEye {
  /** False when the eye is indoors, or inside the ball: nothing is hidden. */
  active = false;
  private ex = 0;
  private ey = 1;
  private ez = 0;
  private cosA = 1;
  private sinA = 0;
  private readonly skyline = new Skyline();

  set(eye: Vector3): this {
    const dx = eye.x;
    const dy = eye.y - PLANET_CENTRE_WORLD_Y;
    const dz = eye.z;
    const e = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const R = HORIZON_OCCLUDER_RADIUS;
    this.active = e > R && isOutdoors(eye.x, eye.z);
    if (!this.active) return this;
    this.ex = dx / e;
    this.ey = dy / e;
    this.ez = dz / e;
    this.cosA = R / e;
    this.sinA = Math.sqrt(1 - this.cosA * this.cosA);
    this.skyline.set(this.ex, this.ey, this.ez, e);
    return this;
  }

  /** Whether the item written at `items[at]` by {@link writeHorizonItem} is wholly below this eye's horizon. */
  hides(items: Float64Array, at: number): boolean {
    if (!this.active) return false;
    const cosB = items[at + 3]!;
    if (cosB === NEVER) return false;
    const sinB = items[at + 4]!;
    // cos(α + β): the threshold angle. Past π nothing can be beyond it.
    const cosSum = this.cosA * cosB - this.sinA * sinB;
    const sinSum = this.sinA * cosB + this.cosA * sinB;
    if (sinSum < 0) return false;
    const cosAngle = items[at]! * this.ex + items[at + 1]! * this.ey + items[at + 2]! * this.ez;
    return cosAngle < cosSum || this.skyline.hides(items, at, cosAngle);
  }

  /** {@link hides} for a sphere met once: writes it into a scratch record first. */
  hidesSphere(x: number, y: number, z: number, radius: number): boolean {
    if (!this.active) return false;
    writeHorizonItem(scratch, 0, x, y, z, radius);
    return this.hides(scratch, 0);
  }
}

const scratch = new Float64Array(HORIZON_ITEM_STRIDE);

/** Metres the ball is taken to be smaller still, for the flat faces the ground is drawn with. */
export const VIEW_MARGIN = 1;
const _near = /* @__PURE__ */ new Vector3();
const _far = /* @__PURE__ */ new Vector3();

/**
 * **Does the ground lie behind the whole of this picture?** Then no sky is in it.
 *
 * What of a picture a ball fills is convex, through any lens, so if the ball
 * under every hollow is behind its four corners it is behind all of it. The
 * near corners must be over the highest hill, or the picture could begin
 * underground, where the grass is not drawn. Indoors there is no telling.
 *
 * Asks for the camera's world matrix and its inverse as they are drawn with.
 */
export function groundFillsView(camera: Camera, margin = VIEW_MARGIN): boolean {
  const { elements: m } = camera.matrixWorld;
  if (!isOutdoors(m[12]!, m[14]!)) return false;
  const low = HORIZON_OCCLUDER_RADIUS - margin;
  const high = PLANET_RADIUS + GROUND_WAVE_MAX_DIP;
  for (let corner = 0; corner < 4; corner += 1) {
    const x = corner & 1 ? 1 : -1;
    const y = corner & 2 ? 1 : -1;
    _near.set(x, y, -1).unproject(camera);
    _far.set(x, y, 1).unproject(camera).sub(_near);
    _near.y -= PLANET_CENTRE_WORLD_Y;
    const out = _near.lengthSq();
    if (out < high * high) return false;
    // Where along the ray to the far end it enters the ball: before the end, or it is not seen there.
    const a = _far.lengthSq();
    const b = _near.dot(_far);
    const under = b * b - a * (out - low * low);
    if (b >= 0 || under < 0 || -b - Math.sqrt(under) > a) return false;
  }
  return true;
}
