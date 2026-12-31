import { Vector3 } from 'three';
import { lerp, type Rng } from '../../../core/mathUtils';
import { liftFromGround } from '../../../world/terrain';
import type { ParkBoundary } from '../../../world/boundary';
import type { AirMap } from './airMap';

/**
 * **One flight by jet pack, planned**: a wide curve from where a child lifts
 * off to over where she lands, high enough everywhere to clear what stands
 * under it (`airMap.ts`).
 *
 * A curve is guessed — through a point or three to the side of the straight
 * way, or right round by another part of the park — and looked at a few cells
 * a frame; one with something on it too tall to go over is thrown away and
 * another guessed. So two flights between the same two places are never the
 * same, and she turns away from the castle long before she is near it.
 *
 * Kept as spots on the ground and how high over each she is: up is the
 * planet's, there.
 */

/** Metres between the points a flight is kept as. */
const STEP = 2;
const MOST_POINTS = 320;
/** Curves looked at before there is no way through, and drawn, in all and in a frame: most are too sharp or leave the park. */
const MOST_LOOKED_AT = 70;
const MOST_DRAWN = 1500;
const DRAWN_A_FRAME = 12;
/** After this many looked at, or drawn, she takes a plainer way. */
const PLAINER_AFTER = 30;
const PLAINER_AFTER_DRAWN = 300;
/** How often a flight goes right round by somewhere else first, or by two. */
const GOES_ROUND = 0.75;
const GOES_ROUND_BY_TWO = 0.4;
/** Nearer than this, metres, it is a round trip: out this far, by these — how far round from the way out, and how much of the way. */
const ROUND_TRIP = 12;
const LOOPS_OUT = [22, 70] as const;
const LOOP = [[-0.9, 0.7], [-0.3, 1.1], [0.3, 1.1], [0.9, 0.7]] as const;
/** No shorter than this, metres, while there is another way: it is for the flying as much as the getting there. */
const WORTH_IT = 75;
/** Somewhere else is at least this far inside the park's edge, metres. */
const INSIDE_BY = 12;
/** No sharper than this between one point and the next, radians: a turn 7 m across. */
const SHARPEST = 0.3;
/** Room round her for a flight, metres: her head's half-width, and how far she swings wide of the curve. */
const ROOM = 1.5;
/** …and at either end of one for several, side by side. */
const ROOM_AT_THE_ENDS = 2.6;
/** Between her feet and the top of anything under her, metres: her legs trail, and the flames hang below them. */
export const OVER = 1.1;
/** Under this, metres, there is nothing there: a kerb, a doormat. */
export const NOTHING_THERE = 0.5;
/** She is this high before she goes anywhere, metres. */
const SETS_OFF_AT = 2.6;
/** How steeply she climbs and comes down along the way: metres up for a metre along. */
const STEEPEST = 0.5;
/** How high she likes to fly, metres over the ground: each flight its own, rising and dipping about it. */
const LIKES = [5, 8.5] as const;
const DIPS = [0.6, 2] as const;
const DIPS_EVERY = [35, 70] as const;

/** Where a flight is at some point along it. */
export interface FlightPoint {
  /** The ground below. */
  x: number;
  z: number;
  /** Metres over it. */
  height: number;
}

/** How high the visitors fly, metres over the ground: among the tree tops and the lower roofs, where she sees them from the paths. She may go higher. */
export const VISITORS_FLY_CEILING = 12;

export class FlightPath {
  private readonly xs = new Float32Array(MOST_POINTS);
  private readonly zs = new Float32Array(MOST_POINTS);
  private readonly heights = new Float32Array(MOST_POINTS);
  private readonly needs = new Float32Array(MOST_POINTS);
  /** Metres flown by each point. */
  private readonly along = new Float32Array(MOST_POINTS);
  private count = 0;
  private looked = 0;
  private lookedAt = 0;
  private drawn = 0;
  private drawnNow = 0;
  /** One is laid out, to be looked at. */
  private laid = false;
  private from = { x: 0, z: 0 };
  private to = { x: 0, z: 0 };
  private many = false;
  /** The curve's own points, in plan. */
  private readonly via: { x: number; z: number }[] = [];
  /** `'looking'`: still being planned, a little each frame. */
  state: 'looking' | 'ready' | 'none' = 'none';

  private readonly air: AirMap;
  private readonly boundary: ParkBoundary;
  private readonly rng: Rng;
  private readonly ceiling: number;

  constructor(air: AirMap, boundary: ParkBoundary, rng: Rng, ceiling: number) {
    this.air = air;
    this.boundary = boundary;
    this.rng = rng;
    this.ceiling = ceiling;
  }

  /** Metres from end to end. */
  get length(): number {
    return this.along[this.count - 1] ?? 0;
  }

  /** Starts planning one, for `many` side by side or for one alone. */
  plan(fromX: number, fromZ: number, toX: number, toZ: number, many: boolean): void {
    this.from = { x: fromX, z: fromZ };
    this.to = { x: toX, z: toZ };
    this.many = many;
    this.lookedAt = 0;
    this.drawn = 0;
    this.laid = false;
    this.state = 'looking';
  }

  /** A frame's worth of looking. */
  look(): void {
    this.drawnNow = 0;
    while (this.state === 'looking') {
      if (!this.laid && !this.guess()) return;
      const room = this.many && (this.looked < 2 || this.looked >= this.count - 2) ? ROOM_AT_THE_ENDS : ROOM;
      const top = this.air.topNear(this.xs[this.looked]!, this.zs[this.looked]!, room);
      if (top === null) return;
      const need = top <= NOTHING_THERE ? 0 : top + OVER;
      if (need > this.ceiling) {
        this.laid = false;
        continue;
      }
      this.needs[this.looked] = need;
      this.looked += 1;
      if (this.looked === this.count) this.rise();
    }
  }

  /** Where it is `metres` along. */
  pointAt(metres: number, target: FlightPoint): FlightPoint {
    let i = 1;
    let hi = this.count - 1;
    while (i < hi) {
      const mid = (i + hi) >> 1;
      if (this.along[mid]! < metres) i = mid + 1;
      else hi = mid;
    }
    const a = this.along[i - 1]!;
    const t = Math.min(1, Math.max(0, (metres - a) / Math.max(1e-6, this.along[i]! - a)));
    target.x = lerp(this.xs[i - 1]!, this.xs[i]!, t);
    target.z = lerp(this.zs[i - 1]!, this.zs[i]!, t);
    target.height = lerp(this.heights[i - 1]!, this.heights[i]!, t);
    return target;
  }

  /** Another way guessed at, that bends gently and stays in the park. False: none yet, or none left. */
  private guess(): boolean {
    const { rng, from, to, via } = this;
    this.looked = 0;
    if (this.lookedAt >= MOST_LOOKED_AT || this.drawn >= MOST_DRAWN) {
      this.state = 'none';
      return false;
    }
    while (this.drawnNow < DRAWN_A_FRAME) {
      this.drawnNow += 1;
      this.drawn += 1;
      const dx = to.x - from.x;
      const dz = to.z - from.z;
      const plain = this.lookedAt > PLAINER_AFTER || this.drawn > PLAINER_AFTER_DRAWN;
      via.length = 0;
      via.push(from);
      if (Math.hypot(dx, dz) < ROUND_TRIP) {
        // Up and round and down where she was: a loop out to one side.
        const out = rng.range(...LOOPS_OUT);
        const way = rng.range(0, Math.PI * 2);
        const turns = rng.chance(0.5) ? 1 : -1;
        for (const [round, far] of LOOP) {
          const reach = out * far * rng.range(0.8, 1.25);
          via.push({ x: from.x + Math.sin(way + round * turns) * reach, z: from.z + Math.cos(way + round * turns) * reach });
        }
      } else if (!plain && rng.chance(GOES_ROUND)) {
        const { minX, maxX, minZ, maxZ } = this.boundary.extent;
        const places = rng.chance(GOES_ROUND_BY_TWO) ? 2 : 1;
        for (let k = 0; k < places; k += 1) via.push({ x: rng.range(minX, maxX), z: rng.range(minZ, maxZ) });
        if (via.some(({ x, z }, k) => k > 0 && this.boundary.distanceToEdge(x, z) < INSIDE_BY)) continue;
      } else {
        const bends = rng.int(1, 3);
        const side = rng.chance(0.5) ? 1 : -1;
        const weaves = rng.chance(0.4);
        for (let k = 1; k <= bends; k += 1) {
          const out = rng.range(plain ? 0 : 0.1, plain ? 0.9 : 0.5) * side * (weaves && k % 2 === 0 ? -1 : 1);
          const t = k / (bends + 1);
          via.push({ x: from.x + dx * t - dz * out, z: from.z + dz * t + dx * out });
        }
      }
      via.push(to);
      if (!this.lay() || (!plain && this.count * STEP < WORTH_IT)) continue;
      this.laid = true;
      this.lookedAt += 1;
      return true;
    }
    return false;
  }

  /** The curve through {@link via}, laid out a point every {@link STEP} metres. False: too sharp, too long or out of the park. */
  private lay(): boolean {
    const { via } = this;
    const last = via.length - 1;
    const at = (i: number): { x: number; z: number } => via[Math.min(last, Math.max(0, i))]!;
    let n = 0;
    let px = via[0]!.x;
    let pz = via[0]!.z;
    const put = (x: number, z: number): boolean => {
      if (n >= MOST_POINTS || this.boundary.distanceToEdge(x, z) < ROOM) return false;
      if (n >= 2) {
        const one = Math.atan2(this.xs[n - 1]! - this.xs[n - 2]!, this.zs[n - 1]! - this.zs[n - 2]!);
        const two = Math.atan2(x - this.xs[n - 1]!, z - this.zs[n - 1]!);
        if (Math.cos(two - one) < Math.cos(SHARPEST)) return false;
      }
      this.xs[n] = x;
      this.zs[n] = z;
      n += 1;
      return true;
    };
    if (!put(px, pz)) return false;
    // A cubic B-spline with its ends said three times, so it starts and stops on them.
    for (let span = -2; span < last; span += 1) {
      const a = at(span);
      const b = at(span + 1);
      const c = at(span + 2);
      const d = at(span + 3);
      for (let k = 1; k <= 48; k += 1) {
        const t = k / 48;
        const wa = (1 - t) * (1 - t) * (1 - t) / 6;
        const wb = (3 * t * t * t - 6 * t * t + 4) / 6;
        const wc = (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6;
        const wd = t * t * t / 6;
        const x = a.x * wa + b.x * wb + c.x * wc + d.x * wd;
        const z = a.z * wa + b.z * wb + c.z * wc + d.z * wd;
        for (;;) {
          const away = Math.hypot(x - px, z - pz);
          if (away < STEP) break;
          px += ((x - px) * STEP) / away;
          pz += ((z - pz) * STEP) / away;
          if (!put(px, pz)) return false;
        }
      }
    }
    // The last is where she comes down, however short the step to it.
    if (n < 4) return false;
    this.xs[n - 1] = this.to.x;
    this.zs[n - 1] = this.to.z;
    this.count = n;
    return true;
  }

  /** How high she is at each point: over everything, never steeply, and up and down a little besides. */
  private rise(): void {
    const { rng, count, heights, needs, along } = this;
    const likes = rng.range(...LIKES);
    const dips = rng.range(...DIPS);
    const every = rng.range(...DIPS_EVERY);
    const starts = rng.range(0, Math.PI * 2);
    const end = (count - 1) * STEP;
    for (let i = 0; i < count; i += 1) {
      const s = i * STEP;
      const wish = likes + Math.sin(starts + (s / every) * Math.PI * 2) * dips;
      heights[i] = Math.max(needs[i]!, Math.min(this.ceiling, wish, SETS_OFF_AT + Math.min(s, end - s) * STEEPEST));
    }
    for (let i = 1; i < count; i += 1) heights[i] = Math.max(heights[i]!, heights[i - 1]! - STEP * STEEPEST);
    for (let i = count - 2; i >= 0; i -= 1) heights[i] = Math.max(heights[i]!, heights[i + 1]! - STEP * STEEPEST);
    // Rounded off, never below what she has to clear.
    for (let pass = 0; pass < 4; pass += 1) {
      let before = heights[0]!;
      for (let i = 1; i < count - 1; i += 1) {
        const here = heights[i]!;
        heights[i] = Math.max(needs[i]!, (before + 2 * here + heights[i + 1]!) / 4);
        before = here;
      }
    }
    along[0] = 0;
    liftFromGround(this.xs[0]!, this.zs[0]!, heights[0]!, _a);
    for (let i = 1; i < count; i += 1) {
      liftFromGround(this.xs[i]!, this.zs[i]!, heights[i]!, _b);
      along[i] = along[i - 1]! + _a.distanceTo(_b);
      _a.copy(_b);
    }
    this.state = 'ready';
  }
}

const _a = /* @__PURE__ */ new Vector3();
const _b = /* @__PURE__ */ new Vector3();
