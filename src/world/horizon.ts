import type { Vector3 } from 'three';
import { PLANET_CENTRE_WORLD_Y, PLANET_RADIUS } from './geo';
import { GROUND_WAVE_MAX_DIP } from './terrain';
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
 * ## Outdoors only
 *
 * Interiors are disjoint spaces hundreds of metres from the park
 * (`world/spaces.ts`), not places on the ball, so neither an eye nor an item in
 * one is ever tested ({@link isOutdoors}).
 */

/** The radius of the ball that does the hiding: the planet, less the deepest trough of the grass. */
export const HORIZON_OCCLUDER_RADIUS = PLANET_RADIUS - GROUND_WAVE_MAX_DIP;

/** Floats per item in a {@link writeHorizonItem} record. */
export const HORIZON_ITEM_STRIDE = 5;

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
}

/** A cosine no real angle has: marks an item the horizon never hides. */
const NEVER = 2;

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
    return cosAngle < cosSum;
  }

  /** {@link hides} for a sphere met once: writes it into a scratch record first. */
  hidesSphere(x: number, y: number, z: number, radius: number): boolean {
    if (!this.active) return false;
    writeHorizonItem(scratch, 0, x, y, z, radius);
    return this.hides(scratch, 0);
  }
}

const scratch = new Float64Array(HORIZON_ITEM_STRIDE);
