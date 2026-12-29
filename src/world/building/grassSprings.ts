import { FLATTEST_LEAN } from '../../core/bladeBend';

/**
 * **Tufts of grass on springs, leaned on by whatever goes through them.**
 *
 * Jim, 28 December 2026: *"now we have a physics engine, model the long grass on
 * the roof better, with actual physics up to a reasonable cpu load"*.
 *
 * Each tuft is a rod of grass on a springy root: a lean, along x and z in
 * radians, and how fast it is going. Its spring brings it upright a little past
 * the mark and back; its neighbours, whose blades are among its own, pull it
 * after them. A body gives it no choice: a tuft whose blades would be inside one
 * is pushed out of the way, hard, and goes on moving when it has gone.
 *
 * **Not bodies and joints of the physics engine's own.** A jointed body a tuft
 * was measured first: 430 of them, with ten bodies going through, took 1.9 ms a
 * step, six times all this may have. What pushes the grass is the engine's
 * (`roofGrass.ts` asks it who is in the grass and how big); this is the cheap half.
 *
 * Only tufts that are moving are worked out ({@link GrassSprings.awake}). One
 * that has come to rest sleeps, upright or held down under somebody standing
 * still, until something near it moves. Fixed steps, so it moves the same at any
 * frame rate; nothing is made after the constructor.
 */

/** One step, seconds. */
const STEP = 1 / 120;
/** The most of one frame that is lived, seconds: longer, and the grass was not seen to move anyway. */
const LONGEST = 0.1;

/** The root's spring: about one and a half swings a second, each a third of the last. */
const STIFFNESS = 95;
const DAMPING = 8;
/** How hard a neighbour pulls, for each radian it leans further. */
const NEIGHBOUR = 24;
const NEIGHBOURS = 4;
const NEIGHBOUR_WITHIN = 0.95;

/** A body's push: a spring much stiffer than the grass, that never swings. */
const PUSH = 5000;
const PUSH_DAMPING = 2 * Math.sqrt(PUSH);
/** Blades brushed along by a body going past take up its speed this fast, a second, and lean this much for each metre. */
const DRAG = 7;
const DRAG_LEAN = 0.8;
/** How far round its root a tuft's blades stand, metres, and how tall. */
const TUFT_WIDE = 0.3;
/** Trodden on: from here down it stays the way it went, and does not come round through the foot. */
const TRODDEN = 0.9;
/** A blade that lies under a body lies this far over, radians. */
const UNDERFOOT = FLATTEST_LEAN - 0.08;

/** Slower than this, radians a second, for {@link STILL_STEPS}: at rest. */
const STILL = 0.03;
const STILL_STEPS = 24;
/** At rest this near upright, it is upright. */
const UPRIGHT = 0.012;
/** Faster than this, it takes its neighbours with it. */
const WAKES = 0.12;
/** A body that has moved less than this, metres, has not. */
const UNMOVED = 5e-4;
/** Further than this in one frame, metres, it did not walk: it was put there. */
const PUT_THERE = 1.5;

/** How far a body goes through the grass between one rustle and the next, metres. */
const RUSTLE_EVERY = 0.9;

/** The most bodies in the grass at once. */
const BODIES = 32;
/** The side of a square of the table of tufts, metres. */
const SQUARE = 1;

/** A body in the grass: a post of `radius`, from `bottom` to `top` over the ground. */
interface Body {
  /** Whose it is; null for a free place. */
  who: object | null;
  seen: boolean;
  /** Not here last frame, so it did not come from anywhere. */
  fresh: boolean;
  radius: number;
  bottom: number;
  top: number;
  /** Where it was at the last step, and is now. */
  fromX: number;
  fromZ: number;
  x: number;
  z: number;
  fromBottom: number;
  /** How far it has gone through grass since it last rustled, metres. */
  gone: number;
}

export interface Tuft {
  readonly x: number;
  readonly z: number;
}

export class GrassSprings {
  /** Each tuft's lean along x and z, radians: what is drawn. */
  readonly lean: Float32Array;
  /** Tufts moving, and so worked out. */
  awake = 0;
  /** Tuft steps and tuft pushes worked out so far: what this costs, whatever the machine. */
  work = 0;
  /** The first and last tuft moved by the last {@link update}, or 1 and 0. */
  changedFrom = 1;
  changedTo = 0;

  /** Told when a body has gone far enough through the grass to be heard: where, and how fast, metres a second. */
  onRustle: ((x: number, z: number, speed: number) => void) | null = null;

  private readonly n: number;
  private readonly x: Float32Array;
  private readonly z: Float32Array;
  private readonly tall: number;
  private readonly speed: Float32Array;
  private readonly near: Int16Array;
  /** Which tufts are awake, in no order, and where each is in that list (-1: asleep). */
  private readonly list: Uint16Array;
  private readonly at: Int16Array;
  private readonly still: Uint8Array;
  private readonly held: Uint8Array;
  private readonly bodies: Body[] = [];
  /** The table: tufts by square, `tableFrom[s]` to `tableFrom[s + 1]` of `table`. */
  private readonly tableFrom: Uint16Array;
  private readonly table: Uint16Array;
  private readonly minX: number;
  private readonly minZ: number;
  private readonly wide: number;
  private readonly deep: number;
  private spare = 0;

  constructor(tufts: readonly Tuft[], tall: number) {
    const n = tufts.length;
    this.n = n;
    this.tall = tall;
    this.x = Float32Array.from(tufts, (t) => t.x);
    this.z = Float32Array.from(tufts, (t) => t.z);
    this.lean = new Float32Array(n * 2);
    this.speed = new Float32Array(n * 2);
    this.list = new Uint16Array(n);
    this.at = new Int16Array(n).fill(-1);
    this.still = new Uint8Array(n);
    this.held = new Uint8Array(n);
    this.near = new Int16Array(n * NEIGHBOURS).fill(-1);
    for (let i = 0; i < BODIES; i += 1) {
      this.bodies.push({ who: null, seen: false, fresh: true, radius: 0, bottom: 0, top: 0, fromX: 0, fromZ: 0, x: 0, z: 0, fromBottom: 0, gone: 0 });
    }

    // Off the rounded places, not the ones handed in: a tuft must be found in the square it is asked in.
    const [minX, maxX, minZ, maxZ] = [Infinity, -Infinity, Infinity, -Infinity].map((start, k) => (k < 2 ? this.x : this.z).reduce(k % 2 ? (a, b) => Math.max(a, b) : (a, b) => Math.min(a, b), start)) as [number, number, number, number];
    this.minX = minX;
    this.minZ = minZ;
    this.wide = n ? Math.floor((maxX - minX) / SQUARE) + 1 : 0;
    this.deep = n ? Math.floor((maxZ - minZ) / SQUARE) + 1 : 0;
    const squareOf = (i: number): number => Math.floor((this.z[i]! - this.minZ) / SQUARE) * this.wide + Math.floor((this.x[i]! - this.minX) / SQUARE);
    const order = tufts.map((_, i) => i).sort((a, b) => squareOf(a) - squareOf(b) || a - b);
    this.table = Uint16Array.from(order);
    this.tableFrom = new Uint16Array(this.wide * this.deep + 1);
    for (const i of order) this.tableFrom[squareOf(i) + 1]! += 1;
    for (let s = 0; s < this.wide * this.deep; s += 1) this.tableFrom[s + 1]! += this.tableFrom[s]!;

    for (let i = 0; i < n; i += 1) {
      const others = tufts
        .map((t, j) => ({ j, away: Math.hypot(t.x - tufts[i]!.x, t.z - tufts[i]!.z) }))
        .filter(({ j, away }) => j !== i && away < NEIGHBOUR_WITHIN)
        .sort((a, b) => a.away - b.away || a.j - b.j);
      others.slice(0, NEIGHBOURS).forEach(({ j }, k) => (this.near[i * NEIGHBOURS + k] = j));
    }
  }

  /** `who` is in the grass this frame, a post of `radius` at `(x, z)` from `bottom` to `top` over the ground. Said before each {@link update}. */
  body(who: object, x: number, z: number, bottom: number, top: number, radius: number): void {
    let place: Body | null = null;
    for (const body of this.bodies) {
      if (body.who === who) {
        place = body;
        break;
      }
      if (body.who === null) place ??= body;
    }
    if (!place) return;
    const put = place.who !== null && Math.hypot(x - place.fromX, z - place.fromZ) > PUT_THERE;
    if (put) this.wakeRound(place.fromX, place.fromZ, place.radius + TUFT_WIDE);
    if (put || place.who === null) {
      place.who = who;
      place.fresh = true;
      place.fromX = x;
      place.fromZ = z;
      place.fromBottom = bottom;
      place.gone = 0;
    }
    place.seen = true;
    place.x = x;
    place.z = z;
    place.bottom = bottom;
    place.top = top;
    place.radius = radius;
  }

  /** `dt` seconds on. */
  update(dt: number): void {
    this.changedFrom = this.n;
    this.changedTo = -1;
    for (const body of this.bodies) {
      if (body.who === null || body.seen) continue;
      // Gone, or out of the grass: whatever it held down is let go.
      this.wakeRound(body.fromX, body.fromZ, body.radius + TUFT_WIDE);
      body.who = null;
    }
    this.spare = Math.min(this.spare + Math.max(0, dt), LONGEST);
    // A hair over, so that a frame of exactly one step never comes to none.
    const steps = Math.floor(this.spare / STEP + 1e-3);
    this.spare = Math.max(0, this.spare - steps * STEP);
    for (let s = 1; s <= steps; s += 1) this.step(s / steps, steps);
    for (const body of this.bodies) {
      if (steps > 0) {
        if (body.gone > RUSTLE_EVERY) {
          body.gone = 0;
          this.onRustle?.(body.x, body.z, Math.hypot(body.x - body.fromX, body.z - body.fromZ) / (steps * STEP));
        }
        body.fromX = body.x;
        body.fromZ = body.z;
        body.fromBottom = body.bottom;
        body.fresh = false;
      }
      body.seen = false;
    }
  }

  /** Every tuft upright and at rest, and nobody in the grass. */
  reset(): void {
    this.lean.fill(0);
    this.speed.fill(0);
    this.at.fill(-1);
    this.awake = 0;
    this.spare = 0;
    for (const body of this.bodies) body.who = null;
  }

  private step(share: number, steps: number): void {
    const { lean, speed, near, list, at } = this;
    // Everybody pushes, where they are by this step.
    for (const body of this.bodies) if (body.who !== null) this.push(body, share, steps);
    for (let k = this.awake - 1; k >= 0; k -= 1) {
      const i = list[k]!;
      const ix = i * 2;
      let ax = -STIFFNESS * lean[ix]! - DAMPING * speed[ix]!;
      let az = -STIFFNESS * lean[ix + 1]! - DAMPING * speed[ix + 1]!;
      for (let q = i * NEIGHBOURS; q < (i + 1) * NEIGHBOURS; q += 1) {
        const j = near[q]!;
        if (j < 0) break;
        ax += NEIGHBOUR * (lean[j * 2]! - lean[ix]!);
        az += NEIGHBOUR * (lean[j * 2 + 1]! - lean[ix + 1]!);
      }
      speed[ix]! += ax * STEP;
      speed[ix + 1]! += az * STEP;
      lean[ix]! += speed[ix]! * STEP;
      lean[ix + 1]! += speed[ix + 1]! * STEP;
      const over = Math.hypot(lean[ix]!, lean[ix + 1]!) / FLATTEST_LEAN;
      if (over > 1) {
        // Flat on the ground: it stops there.
        lean[ix]! /= over;
        lean[ix + 1]! /= over;
        speed[ix] = 0;
        speed[ix + 1] = 0;
      }
      this.work += 1;
      if (i < this.changedFrom) this.changedFrom = i;
      if (i > this.changedTo) this.changedTo = i;

      const going = Math.abs(speed[ix]!) + Math.abs(speed[ix + 1]!);
      if (going > WAKES) {
        for (let q = i * NEIGHBOURS; q < (i + 1) * NEIGHBOURS; q += 1) {
          const j = near[q]!;
          if (j < 0) break;
          if (at[j]! < 0) this.wake(j);
        }
      }
      if (going > STILL) this.still[i] = 0;
      else if ((this.still[i]! += 1) >= STILL_STEPS) {
        speed[ix] = 0;
        speed[ix + 1] = 0;
        if (this.held[i] === 0 && Math.abs(lean[ix]!) + Math.abs(lean[ix + 1]!) < UPRIGHT) {
          lean[ix] = 0;
          lean[ix + 1] = 0;
        }
        this.sleep(i);
      }
      this.held[i] = 0;
    }
  }

  /** One body leans on every tuft it is among. */
  private push(body: Body, share: number, steps: number): void {
    const x = body.fromX + (body.x - body.fromX) * share;
    const z = body.fromZ + (body.z - body.fromZ) * share;
    const bottom = body.fromBottom + (body.bottom - body.fromBottom) * share;
    if (bottom >= this.tall || body.top <= 0) return;
    const goX = body.x - body.fromX;
    const goZ = body.z - body.fromZ;
    const moved = body.fresh || Math.abs(goX) + Math.abs(goZ) + Math.abs(body.bottom - body.fromBottom) > UNMOVED;
    const reach = body.radius + TUFT_WIDE;
    // Up off the ground, there is this much room under it.
    const under = bottom > 0 ? Math.acos(bottom / this.tall) : FLATTEST_LEAN;
    const vx = (goX / (steps * STEP)) * DRAG_LEAN;
    const vz = (goZ / (steps * STEP)) * DRAG_LEAN;
    const { lean, speed, at } = this;
    let among = false;

    const x0 = Math.max(0, Math.floor((x - reach - this.minX) / SQUARE));
    const x1 = Math.min(this.wide - 1, Math.floor((x + reach - this.minX) / SQUARE));
    const z0 = Math.max(0, Math.floor((z - reach - this.minZ) / SQUARE));
    const z1 = Math.min(this.deep - 1, Math.floor((z + reach - this.minZ) / SQUARE));
    for (let sz = z0; sz <= z1; sz += 1) {
      for (let k = this.tableFrom[sz * this.wide + x0]!; k < this.tableFrom[sz * this.wide + x1 + 1]!; k += 1) {
        const i = this.table[k]!;
        const dx = this.x[i]! - x;
        const dz = this.z[i]! - z;
        const away = Math.hypot(dx, dz);
        if (away >= reach) continue;
        if (at[i]! < 0) {
          if (!moved) continue;
          this.wake(i);
        }
        this.held[i] = 1;
        among = true;
        this.work += 1;
        const ix = i * 2;
        const deep = away / reach;
        let wanted = Math.min(under, FLATTEST_LEAN * (1 - deep * deep));
        const already = Math.hypot(lean[ix]!, lean[ix + 1]!);
        // Out of its way; trodden flat, the way it went down; right under it, the way it is going.
        let ux: number;
        let uz: number;
        if (already > TRODDEN && deep < 0.85) {
          ux = lean[ix]! / already;
          uz = lean[ix + 1]! / already;
          // It went down towards the middle of the body, so it lies right under it.
          if (ux * dx + uz * dz < 0) wanted = Math.min(under, UNDERFOOT);
        } else if (away > 1e-3) {
          ux = dx / away;
          uz = dz / away;
        } else {
          const going = Math.hypot(vx, vz);
          ux = going > 1e-6 ? vx / going : 1;
          uz = going > 1e-6 ? vz / going : 0;
        }
        speed[ix]! += (vx - speed[ix]!) * Math.min(1, DRAG * STEP) * (moved ? 1 : 0);
        speed[ix + 1]! += (vz - speed[ix + 1]!) * Math.min(1, DRAG * STEP) * (moved ? 1 : 0);
        const short = wanted - (lean[ix]! * ux + lean[ix + 1]! * uz);
        if (short <= 0) continue;
        const v = speed[ix]! * ux + speed[ix + 1]! * uz;
        // Worked out from where it will be, not where it is: stable however hard it pushes.
        const then = (v + STEP * PUSH * short) / (1 + STEP * PUSH_DAMPING + STEP * STEP * PUSH);
        if (then <= v) continue;
        speed[ix]! += (then - v) * ux;
        speed[ix + 1]! += (then - v) * uz;
      }
    }
    if (among) body.gone += Math.hypot(goX, goZ) / steps;
  }

  private wakeRound(x: number, z: number, reach: number): void {
    for (let i = 0; i < this.n; i += 1) {
      if (this.at[i]! < 0 && Math.hypot(this.x[i]! - x, this.z[i]! - z) < reach) this.wake(i);
    }
  }

  private wake(i: number): void {
    this.at[i] = this.awake;
    this.list[this.awake] = i;
    this.awake += 1;
    this.still[i] = 0;
  }

  /** Out of the list; the last one takes its place. The list is walked backwards, so that one has had its step. */
  private sleep(i: number): void {
    const k = this.at[i]!;
    this.awake -= 1;
    const last = this.list[this.awake]!;
    this.list[k] = last;
    this.at[last] = k;
    this.at[i] = -1;
  }
}
