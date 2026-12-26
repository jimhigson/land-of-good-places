import { Quaternion, Vector3 } from 'three';
import { clamp } from '../core/mathUtils';

/**
 * **Balloons on strings, as they really move.** Jim, 26 Dec 2026: *"baloon
 * strings and balloons themselves need better modelling using real physics,
 * with string always going to the hand and the baloon floating realistically"*.
 *
 * Each balloon is two weights, its middle and its knot, held a neck apart: air
 * lifts the middle and drags on it, the string holds the knot. So it leans the
 * way it is pulled without being told to. The string is a chain of points of
 * fixed length: it can go slack and hang, and it can go taut, and it never
 * stretches. Nothing here knows where a balloon "should" be.
 *
 * **Not in the Rapier world** with everything else that has weight: that world
 * steps by whatever the frame was, and a tether pulled about by a hand has to
 * come out the same at 30, 60 and 120 frames a second. This runs at its own
 * fixed {@link STEP} and is drawn between two steps; what it may not go through
 * it is told by the Rapier world ({@link Wall}).
 *
 * Plain numbers in and out, nothing made once it is running.
 */

/** One step of it, seconds. */
export const STEP = 1 / 120;
/** The most of one frame that is simulated, seconds: after a longer stop it carries on rather than catching up. */
const LONGEST_FRAME = 0.1;
/** A hand that moves further than this in a frame was put there (a door, a ride, a deep link): the bunch goes with it, metres. */
export const CARRIED_OVER = 2.5;

/** Points along a string, its two ends among them. */
export const STRING_POINTS = 9;
const LINKS = STRING_POINTS - 1;

/** What the gas lifts it with over its own weight, m/s². Everything below is against this. */
export const LIFT = 120;
/** Air drag: with the speed through the air, and with its square. Against the lift this is how far it leans at a walk (7.4 m/s) and a run (11.1), about 15 and 25 degrees, and the same drag is what lets it settle in a swing or two. */
const DRAG = 2.4;
const DRAG_SQUARED = 0.18;
/** The most the air may pull, in lifts: on a fast ride it streams behind her but never lies flat among the people there. */
const DRAG_MOST = 0.6;
/** The knot's share of a correction against the middle's: it is the light end. */
const KNOT_GIVES = 0.85;
/** The string's own weight, m/s², and how much of its speed is left after a second in air. */
const STRING_WEIGHT = 5;
const STRING_KEEPS = 0.12;
/** Hand and knot more than this much of its length apart, it is a single shallow bow. */
const BOWED = 0.9;
const BOW = Array.from({ length: LINKS + 1 }, (_, i) => (i === LINKS ? 0 : Math.sin((i / LINKS) * Math.PI)));
/** Two links in a row are never nearer end to end than this many links: how sharply it can bend. */
const UNFOLDED = 1.7;
/** The most a pulled string is eased round her head at a time, metres: four times a step. */
const OFF_HEAD = 0.005;
/** How hard two balloons that touch push apart, per second squared, and the air they like between them, metres. */
const PUSH = 220;
const PUSH_ROOM = 0.05;
/** Turning about its string: back to the way it hangs, slowed by the air, and set going by a sideways wind. */
const TWIST = 1.1;
const TWIST_DRAG = 0.8;
const TWIST_BY_AIR = 0.35;

/** A solid near a balloon this frame: a point on it, and the way out of it. */
export interface Wall {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
}
/** A balloon the wrong side of something solid for this long is let through it, back to the hand, seconds: nothing is ever lost behind a wall. */
export const CAUGHT = 0.25;
/** How upright its string is (the cosine) when something has held it back too far, about 32 degrees, and when it is over her again. */
const HELD_OVER = 0.85;
const OVER_HER = 0.93;
/** Solids one balloon can be up against at once. */
export const WALLS = 3;

/** The size of one, all in metres. */
export interface BalloonSize {
  /** Its middle's radius: what bumps into things. */
  readonly radius: number;
  /** From the knot to its middle. */
  readonly neck: number;
  /** Hand to knot. */
  readonly string: number;
}

/** The angle that spreads any number of things evenly round a middle. */
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const _axis = new Vector3();
const _Y = /* @__PURE__ */ new Vector3(0, 1, 0); // flat-ok: the balloon model's own axis, turned into the world by its string
const _twist = new Quaternion();

export class TetheredBalloon {
  readonly size: BalloonSize;
  /** What it is up against this frame; the first {@link wallCount} of them. Whoever runs it fills these in. */
  readonly walls: readonly Wall[] = Array.from({ length: WALLS }, () => ({ x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0 }));
  wallCount = 0;
  /** Seconds there has been something solid between it and the hand; past {@link CAUGHT} it comes back through it. */
  shutOff = 0;
  /** Something upright has held it back too far, and it is let past: see {@link heldBack}. */
  private past = false;

  /** As drawn this frame: its knot, its turn (the model stands on its knot, up its own +Y), and the string's points from the hand. */
  readonly knot = new Vector3();
  readonly turn = new Quaternion();
  readonly string = new Float64Array(STRING_POINTS * 3);

  // Now and a step ago: middle xyz, knot xyz.
  private readonly at = new Float64Array(6);
  private readonly was = new Float64Array(6);
  private readonly speed = new Float64Array(6);
  private readonly line = new Float64Array(STRING_POINTS * 3);
  private readonly lineWas = new Float64Array(STRING_POINTS * 3);
  /** The string a step before `lineWas`: what its points were doing. */
  private readonly sag = new Float64Array(STRING_POINTS * 3);
  /** The way it hangs round its string, radians, and how it is turning. */
  private rest = 0;
  private yaw = 0;
  private yawWas = 0;
  private yawSpeed = 0;
  private readonly seed: number;

  constructor(size: BalloonSize, seed: number) {
    this.size = size;
    this.seed = seed;
  }

  /** Its middle, where the physics has it. */
  middle(into: Vector3): Vector3 {
    return into.set(this.at[0]!, this.at[1]!, this.at[2]!);
  }

  /**
   * Is it caught on a lamp or a tree she is running from? One nudges it aside,
   * and no more: with its string tight and as far over as this it is let past,
   * until it is over her hand again. (A ceiling never lets it past.)
   */
  heldBack(up: Vector3): boolean {
    const { string, size, knot } = this;
    const dx = knot.x - string[0]!;
    const dy = knot.y - string[1]!;
    const dz = knot.z - string[2]!;
    const far = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const upright = far > 1e-6 ? (dx * up.x + dy * up.y + dz * up.z) / far : 1;
    this.past = this.past ? upright < OVER_HER : far > size.string * 0.97 && upright < HELD_OVER;
    return this.past;
  }

  /** At rest, the `which`th of its bunch, `rise` metres of string straight up from the hand (all of it unless there is a ceiling). */
  place(hand: Vector3, up: Vector3, rise: number, facing: number, which: number): void {
    const { at, line, size } = this;
    // Each to its own side, or they would start inside one another and burst apart.
    const ox = Math.cos(which * GOLDEN) * size.radius * Math.sqrt(which) * 1.3;
    const oz = Math.sin(which * GOLDEN) * size.radius * Math.sqrt(which) * 1.3;
    const knot = Math.min(size.string, Math.max(0.05, rise - size.neck));
    at[0] = hand.x + up.x * (knot + size.neck) + ox;
    at[1] = hand.y + up.y * (knot + size.neck);
    at[2] = hand.z + up.z * (knot + size.neck) + oz;
    at[3] = hand.x + up.x * knot;
    at[4] = hand.y + up.y * knot;
    at[5] = hand.z + up.z * knot;
    for (let i = 0; i < STRING_POINTS; i += 1) {
      const along = (knot * i) / LINKS;
      line[i * 3] = hand.x + up.x * along;
      line[i * 3 + 1] = hand.y + up.y * along;
      line[i * 3 + 2] = hand.z + up.z * along;
    }
    this.rest = facing + Math.sin(this.seed * 3) * 0.5;
    this.yaw = this.rest;
    this.yawSpeed = 0;
    this.speed.fill(0);
    this.shutOff = 0;
    this.wallCount = 0;
    this.settle();
  }

  private settle(): void {
    this.was.set(this.at);
    this.lineWas.set(this.line);
    this.sag.set(this.line);
    this.yawWas = this.yaw;
  }

  /** @internal The air's and the others' part of a step: speeds, then places. */
  drift(up: Vector3, windX: number, windY: number, windZ: number, others: readonly TetheredBalloon[]): void {
    const { at, was, speed, size } = this;
    was.set(at);
    this.lineWas.set(this.line);
    this.yawWas = this.yaw;

    const ax = speed[0]! - windX;
    const ay = speed[1]! - windY;
    const az = speed[2]! - windZ;
    const through = Math.sqrt(ax * ax + ay * ay + az * az);
    const drag = through > 1e-6 ? Math.min(through * (DRAG + DRAG_SQUARED * through), DRAG_MOST * LIFT) / through : 0;
    let px = up.x * LIFT - ax * drag;
    let py = up.y * LIFT - ay * drag;
    let pz = up.z * LIFT - az * drag;
    for (const other of others) {
      if (other === this) continue;
      const dx = at[0]! - other.at[0]!;
      const dy = at[1]! - other.at[1]!;
      const dz = at[2]! - other.at[2]!;
      const gap = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const touch = size.radius + other.size.radius + PUSH_ROOM - gap;
      if (touch <= 0 || gap < 1e-6) continue;
      const push = (PUSH * touch) / gap;
      px += dx * push;
      py += dy * push;
      pz += dz * push;
    }
    speed[0]! += px * STEP;
    speed[1]! += py * STEP;
    speed[2]! += pz * STEP;
    // The knot is dead weight on the end of the neck: no lift, and the air slows it as it does the rest.
    const slow = 1 - DRAG * STEP;
    speed[3]! = speed[3]! * slow - up.x * STEP;
    speed[4]! = speed[4]! * slow - up.y * STEP;
    speed[5]! = speed[5]! * slow - up.z * STEP;
    for (let i = 0; i < 6; i += 1) at[i]! += speed[i]! * STEP;

    // Round its string, set going by what crosses it.
    const cross = ax * Math.cos(this.seed) + az * Math.sin(this.seed);
    this.yawSpeed += ((this.rest - this.yaw) * TWIST - this.yawSpeed * TWIST_DRAG + cross * TWIST_BY_AIR) * STEP;
    this.yaw += this.yawSpeed * STEP;
  }

  /** @internal What holds it: her head, whatever is solid, its neck, and last of all its string. */
  hold(handX: number, handY: number, handZ: number, head: Vector3, headTop: Vector3, headRadius: number, up: Vector3): void {
    const { at, was, size } = this;
    for (let pass = 0; pass < 4; pass += 1) {
      this.offHead(head, headTop, headRadius + size.radius);
      this.stringOffHead(handX, handY, handZ, head, headRadius, up);
      for (let i = 0; i < this.wallCount; i += 1) {
        const wall = this.walls[i]!;
        const out = (at[0]! - wall.x) * wall.nx + (at[1]! - wall.y) * wall.ny + (at[2]! - wall.z) * wall.nz - size.radius;
        if (out >= 0) continue;
        at[0]! -= wall.nx * out;
        at[1]! -= wall.ny * out;
        at[2]! -= wall.nz * out;
        // Stopped by it, and not thrown off it.
        const off = (at[0]! - was[0]!) * wall.nx + (at[1]! - was[1]!) * wall.ny + (at[2]! - was[2]!) * wall.nz;
        if (off <= 0) continue;
        was[0]! += wall.nx * off;
        was[1]! += wall.ny * off;
        was[2]! += wall.nz * off;
      }
      this.onString(handX, handY, handZ);
      this.onNeck(pass === 3 ? 0 : KNOT_GIVES);
    }
    for (let i = 0; i < 6; i += 1) this.speed[i] = (at[i]! - this.was[i]!) / STEP;
    this.hang(handX, handY, handZ, head, headRadius, up);
  }

  /** The knot, no further from the hand than its string is long. */
  private onString(handX: number, handY: number, handZ: number): void {
    const { at, size } = this;
    const dx = at[3]! - handX;
    const dy = at[4]! - handY;
    const dz = at[5]! - handZ;
    const far = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (far <= size.string) return;
    const k = size.string / far;
    at[3] = handX + dx * k;
    at[4] = handY + dy * k;
    at[5] = handZ + dz * k;
  }

  /** Knot and middle, a neck apart; `knotGives` of the correction is the knot's. */
  private onNeck(knotGives: number): void {
    const { at, size } = this;
    let dx = at[0]! - at[3]!;
    let dy = at[1]! - at[4]!;
    let dz = at[2]! - at[5]!;
    const long = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (long < 1e-6) {
      at[1] = at[4]! + size.neck;
      return;
    }
    const off = (long - size.neck) / long;
    dx *= off;
    dy *= off;
    dz *= off;
    at[3]! += dx * knotGives;
    at[4]! += dy * knotGives;
    at[5]! += dz * knotGives;
    at[0]! -= dx * (1 - knotGives);
    at[1]! -= dy * (1 - knotGives);
    at[2]! -= dz * (1 - knotGives);
  }

  /** Out of the upright pill of her head and hat. */
  private offHead(head: Vector3, top: Vector3, clear: number): void {
    const { at } = this;
    const ax = top.x - head.x;
    const ay = top.y - head.y;
    const az = top.z - head.z;
    const long = ax * ax + ay * ay + az * az;
    let dx = at[0]! - head.x;
    let dy = at[1]! - head.y;
    let dz = at[2]! - head.z;
    const t = long > 1e-9 ? clamp((dx * ax + dy * ay + dz * az) / long, 0, 1) : 0;
    dx -= ax * t;
    dy -= ay * t;
    dz -= az * t;
    const far = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (far >= clear || far < 1e-6) return;
    const push = (clear - far) / far;
    at[0]! += dx * push;
    at[1]! += dy * push;
    at[2]! += dz * push;
  }

  /** A pulled string does not pass through her head: where it would, what is on the end of it swings round instead. */
  private stringOffHead(handX: number, handY: number, handZ: number, head: Vector3, clear: number, up: Vector3): void {
    const { at, was } = this;
    const sx = at[3]! - handX;
    const sy = at[4]! - handY;
    const sz = at[5]! - handZ;
    const long = sx * sx + sy * sy + sz * sz;
    if (long < 1e-6) return;
    const t = ((head.x - handX) * sx + (head.y - handY) * sy + (head.z - handZ) * sz) / long;
    if (t <= 0.05 || t >= 1) return;
    let dx = handX + sx * t - head.x;
    let dy = handY + sy * t - head.y;
    let dz = handZ + sz * t - head.z;
    const far = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (far >= clear) return;
    // To the side and never down: down is where a run would keep it.
    const rise = dx * up.x + dy * up.y + dz * up.z;
    dx -= up.x * rise;
    dy -= up.y * rise;
    dz -= up.z * rise;
    const aside = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (aside < 1e-6) return;
    const push = Math.min(OFF_HEAD, (clear - far) / t) / aside;
    for (let i = 0; i < 6; i += 3) {
      at[i]! += dx * push;
      at[i + 1]! += dy * push;
      at[i + 2]! += dz * push;
      // Moved over, not thrown.
      was[i]! += dx * push;
      was[i + 1]! += dy * push;
      was[i + 2]! += dz * push;
    }
  }

  /** The string between the hand and the knot: its own weight, then every link the same length again. */
  private hang(handX: number, handY: number, handZ: number, head: Vector3, headRadius: number, up: Vector3): void {
    const { line, lineWas, at, size } = this;
    const last = LINKS * 3;
    for (let i = 3; i < last; i += 3) {
      const vx = (line[i]! - this.sag[i]!) * STRING_LEFT;
      const vy = (line[i + 1]! - this.sag[i + 1]!) * STRING_LEFT;
      const vz = (line[i + 2]! - this.sag[i + 2]!) * STRING_LEFT;
      line[i]! += vx - up.x * STRING_WEIGHT * STEP * STEP;
      line[i + 1]! += vy - up.y * STRING_WEIGHT * STEP * STEP;
      line[i + 2]! += vz - up.z * STRING_WEIGHT * STEP * STEP;
    }
    const link = size.string / LINKS;
    line[0] = handX;
    line[1] = handY;
    line[2] = handZ;
    line[last] = at[3]!;
    line[last + 1] = at[4]!;
    line[last + 2] = at[5]!;
    // Slack, it is a bow and not a zigzag: no two links fold flat on each other.
    for (let pass = 0; pass < 6; pass += 1) {
      for (let i = 0; i + 6 <= last; i += 3) apart(line, i, i + 6, last, link * UNFOLDED, true);
      for (let i = 0; i < last; i += 3) apart(line, i, i + 3, last, link, false);
      for (let i = 3; i < last; i += 3) clearOf(line, i, head, headRadius);
    }
    // And exact. Nearly taut, the little that is spare is one shallow bow, to the
    // side the string has swung to; else from the knot down, then from the hand
    // up, until its end is at the knot.
    const dx = at[3]! - handX;
    const dy = at[4]! - handY;
    const dz = at[5]! - handZ;
    const far = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (far > size.string * BOWED) {
      const mid = (LINKS / 2) * 3;
      let bx = line[mid]! - handX - dx / 2;
      let by = line[mid + 1]! - handY - dy / 2;
      let bz = line[mid + 2]! - handZ - dz / 2;
      const along = (bx * dx + by * dy + bz * dz) / (far * far);
      bx -= dx * along;
      by -= dy * along;
      bz -= dz * along;
      const aside = Math.sqrt(bx * bx + by * by + bz * bz);
      // Half a sine wave over the gap, as deep as uses up the length.
      const deep = aside > 1e-6 ? ((2 * far) / Math.PI) * Math.sqrt(Math.max(0, size.string / far - 1)) / aside : 0;
      for (let i = 1; i <= LINKS; i += 1) {
        const bow = BOW[i]! * deep;
        line[i * 3] = handX + (dx * i) / LINKS + bx * bow;
        line[i * 3 + 1] = handY + (dy * i) / LINKS + by * bow;
        line[i * 3 + 2] = handZ + (dz * i) / LINKS + bz * bow;
      }
    } else {
      for (let pass = 0; pass < 12; pass += 1) {
        const off = Math.abs(line[last]! - at[3]!) + Math.abs(line[last + 1]! - at[4]!) + Math.abs(line[last + 2]! - at[5]!);
        if (pass > 0 && off < 0.002) break;
        line[last] = at[3]!;
        line[last + 1] = at[4]!;
        line[last + 2] = at[5]!;
        for (let i = last - 3; i > 0; i -= 3) reach(line, i, i + 3, link);
        for (let i = 3; i <= last; i += 3) reach(line, i, i - 3, link);
      }
    }
    this.sag.set(lineWas);
  }

  /** @internal Where it is drawn: `u` of the way from the last step to this one, and as far from the hand now as it was from the hand then. */
  draw(u: number, dx: number, dy: number, dz: number): void {
    const { at, was, line, lineWas, string } = this;
    this.knot.set(mix(was[3]!, at[3]!, u) + dx, mix(was[4]!, at[4]!, u) + dy, mix(was[5]!, at[5]!, u) + dz);
    _axis
      .set(mix(was[0]!, at[0]!, u) + dx, mix(was[1]!, at[1]!, u) + dy, mix(was[2]!, at[2]!, u) + dz)
      .sub(this.knot)
      .normalize();
    this.turn.setFromUnitVectors(_Y, _axis).multiply(_twist.setFromAxisAngle(_Y, mix(this.yawWas, this.yaw, u)));
    for (let i = 0; i < string.length; i += 3) {
      string[i] = mix(lineWas[i]!, line[i]!, u) + dx;
      string[i + 1] = mix(lineWas[i + 1]!, line[i + 1]!, u) + dy;
      string[i + 2] = mix(lineWas[i + 2]!, line[i + 2]!, u) + dz;
    }
  }
}

const STRING_LEFT = Math.pow(STRING_KEEPS, STEP);
const mix = (a: number, b: number, u: number): number => a + (b - a) * u;

/** Points `i` and `j`, `far` from each other, or with `least` no nearer than it; the two ends of the string do not give. */
function apart(line: Float64Array, i: number, j: number, last: number, far: number, least: boolean): void {
  const dx = line[j]! - line[i]!;
  const dy = line[j + 1]! - line[i + 1]!;
  const dz = line[j + 2]! - line[i + 2]!;
  const now = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (now < 1e-9 || (least && now >= far)) return;
  const k = (now - far) / now;
  const gives = i === 0 || j === last ? 1 : 0.5;
  if (i > 0) {
    line[i]! += dx * k * gives;
    line[i + 1]! += dy * k * gives;
    line[i + 2]! += dz * k * gives;
  }
  if (j < last) {
    line[j]! -= dx * k * gives;
    line[j + 1]! -= dy * k * gives;
    line[j + 2]! -= dz * k * gives;
  }
}

/** Point `i` brought to `link` from point `from`, along the line between them. */
function reach(line: Float64Array, i: number, from: number, link: number): void {
  const dx = line[i]! - line[from]!;
  const dy = line[i + 1]! - line[from + 1]!;
  const dz = line[i + 2]! - line[from + 2]!;
  const far = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (far < 1e-9) return;
  const k = link / far;
  line[i] = line[from]! + dx * k;
  line[i + 1] = line[from + 1]! + dy * k;
  line[i + 2] = line[from + 2]! + dz * k;
}

/** Point `i` out of the ball `clear` round about `head`. */
function clearOf(line: Float64Array, i: number, head: Vector3, clear: number): void {
  const dx = line[i]! - head.x;
  const dy = line[i + 1]! - head.y;
  const dz = line[i + 2]! - head.z;
  const far = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (far >= clear || far < 1e-6) return;
  const k = clear / far;
  line[i] = head.x + dx * k;
  line[i + 1] = head.y + dy * k;
  line[i + 2] = head.z + dz * k;
}

/** What is round a bunch this frame. */
export interface BunchAir {
  /** The hand that holds every string, now. */
  readonly hand: Vector3;
  readonly up: Vector3;
  /** The wind over the ground there, metres a second. */
  readonly wind: Vector3;
  /** The middle of her head, the top of her hat, and how far out from the line between them nothing comes; radius 0 for nobody. */
  readonly head: Vector3;
  readonly headTop: Vector3;
  readonly headRadius: number;
  /** Which way a balloon newly in the bunch faces, radians. */
  readonly facing: number;
}

/** Every balloon held in one hand. */
export class BalloonBunch {
  readonly balloons: TetheredBalloon[] = [];
  /** The hand at the last step taken, and at the one before. */
  private readonly hand = new Vector3();
  private readonly handWas = new Vector3();
  /** Where the hand was drawn last frame. */
  private readonly drawnHand = new Vector3();
  private readonly headOff = new Vector3();
  private readonly topOff = new Vector3();
  private owed = 0;
  private started = false;

  /** The next frame starts it afresh: everything straight up out of the hand. */
  restart(): void {
    this.started = false;
  }

  /** Did the hand go somewhere it cannot have moved to? */
  jumped(hand: Vector3): boolean {
    return this.started && !(this.drawnHand.distanceToSquared(hand) < CARRIED_OVER * CARRIED_OVER);
  }

  /** `riseOf` is asked only as it starts: how much room there is over the hand, metres. */
  update(dt: number, air: BunchAir, riseOf: () => number): void {
    if (this.balloons.length === 0) return;
    const { hand, up, wind } = air;
    if (!this.started || this.jumped(hand)) {
      const rise = riseOf();
      for (let i = 0; i < this.balloons.length; i += 1) this.balloons[i]!.place(hand, up, rise, air.facing, i);
      this.hand.copy(hand);
      this.handWas.copy(hand);
      this.owed = 0;
      this.started = true;
    } else {
      this.owed += clamp(dt, 0, LONGEST_FRAME);
      const steps = Math.floor(this.owed / STEP + 1e-6);
      if (steps > 0) {
        // Where the hand was at each step, on the way from the last one to now.
        const sx = this.hand.x;
        const sy = this.hand.y;
        const sz = this.hand.z;
        // Her head goes with her hand.
        this.headOff.subVectors(air.head, hand);
        this.topOff.subVectors(air.headTop, hand);
        for (let n = 1; n <= steps; n += 1) {
          this.handWas.copy(this.hand);
          const u = Math.min(1, (n * STEP) / this.owed);
          this.hand.set(mix(sx, hand.x, u), mix(sy, hand.y, u), mix(sz, hand.z, u));
          _head.addVectors(this.hand, this.headOff);
          _top.addVectors(this.hand, this.topOff);
          for (const balloon of this.balloons) balloon.drift(up, wind.x, wind.y, wind.z, this.balloons);
          for (const balloon of this.balloons) balloon.hold(this.hand.x, this.hand.y, this.hand.z, _head, _top, air.headRadius, up);
        }
        this.owed = Math.max(0, this.owed - steps * STEP);
      }
    }
    this.drawnHand.copy(hand);
    const u = Math.min(1, this.owed / STEP);
    const dx = hand.x - mix(this.handWas.x, this.hand.x, u);
    const dy = hand.y - mix(this.handWas.y, this.hand.y, u);
    const dz = hand.z - mix(this.handWas.z, this.hand.z, u);
    for (const balloon of this.balloons) balloon.draw(u, dx, dy, dz);
  }
}

const _head = new Vector3();
const _top = new Vector3();
