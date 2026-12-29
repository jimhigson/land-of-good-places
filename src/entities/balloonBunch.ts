import { Quaternion, Vector3 } from 'three';
import { clamp } from '../core/mathUtils';
import type { Solid } from './kidShape';

/**
 * **Balloons on strings, as they really move.** Jim, 26 Dec 2026: *"baloon
 * strings and balloons themselves need better modelling using real physics,
 * with string always going to the hand and the baloon floating realistically"*.
 *
 * Each balloon is two weights, its middle and its knot, held a neck apart: air
 * lifts the middle and drags on it, the string holds the knot. So it leans the
 * way it is pulled without being told to. The string is a chain of points of
 * fixed length: it can go slack and hang, and it can go taut and bend round her
 * ({@link Solid}), and it never stretches or goes into her. Nothing here knows where a balloon "should" be.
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
/** Steps taken as they are put in her hand. */
const SETTLING = 60;
/** The most of one frame that is simulated, seconds: after a longer stop it carries on rather than catching up. */
const LONGEST_FRAME = 0.1;
/** A hand that moves further than this in a frame was put there (a door, a ride, a deep link): the bunch goes with it, metres. */
export const CARRIED_OVER = 2.5;

/** Points along a string, its two ends among them. */
export const STRING_POINTS = 17;
const LINKS = STRING_POINTS - 1;

/** What the gas lifts it with over its own weight, m/s². Everything below is against this. */
export const LIFT = 120;
/** Air drag: with the speed through the air, and with its square. Against the lift this is how far it leans at a walk (7.4 m/s) and a run (11.1), about 15 and 25 degrees, and the same drag is what lets it settle in a swing or two. */
const DRAG = 2.4;
const DRAG_SQUARED = 0.18;
/** The most the air may pull, in lifts: on a fast ride it streams behind her but never lies flat among the people there. */
const DRAG_MOST = 0.6;
/** A balloon is all sail and no weight, and it is up over the hedges: the wind over the ground (`world/wind.ts`) moves it as this many times as much would by {@link DRAG}. A breeze leans it 3 degrees and the best gust 20. */
export const SAIL = 1.7;
/** No two of a bunch are in quite the same air: the share of the wind each has more and less of, and across it, and how fast that turns over, radians a second. */
const EDDIES = [
  { along: 0.34, across: 0.4, turns: 1.9 },
  { along: 0.2, across: 0.24, turns: 4.3 },
] as const;
/** The knot's share of a correction against the middle's: it is the light end. */
const KNOT_GIVES = 0.85;
/** The string's own weight, m/s², and how much of its speed is left after a second in air. */
const STRING_WEIGHT = 5;
const STRING_KEEPS = 0.12;
/** More than this much of its length used up between hand and knot, it is pulled straight wherever nothing is in its way, but for one shallow bow. */
const BOWED = 0.9;
/** The wind on it never lets it go quite straight: the most of its length there may be between hand and knot. A string of 2.6 m bows 20 cm. */
const TAUT = 0.985;
/** How soon the bow comes round to the way the air goes past, per second, and the speed of that it is all there at, m/s. */
const BOW_COMES = 5;
const BOW_WHOLE_AT = 1.6;
/** The share of that bow which is a second bend, the other way, that comes and goes, and how fast, radians a second. */
const BOW_WAVERS = 0.24;
const BOW_WAVERS_AT = 2.6;
/** How far to that side the air's say goes, metres, against the way the string has swung by itself. */
const BOW_LEADS = 0.12;
const LET_GO = 0.01;
/** The most of its length a string is ever left at by a step: a bow's curve is that near to right. */
const LONGEST = 1.02;
/** Lying against her hair a string rubs: the share of its balloon's swing about her that goes in a second (nothing pushes it round for ever). */
const RUB = 12;
/** Two links in a row are never nearer end to end than this many links: how sharply it can bend. */
const UNFOLDED = 1.7;
/** How much further than half way between its neighbours a point of a pulled string goes each time: it gets there sooner. */
const EAGER = 1.5;
/** The most speed a string bent round her gives its balloon in a step, m/s: twice what the lift does, so it is brought in, not thrown. */
const BENT_PULL = (2 * LIFT) / 120;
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
export const CAUGHT = 0.15;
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
  /** It was let into something and is on its way out again, until its skin is clear of it. */
  comingOut = false;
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
  /** The points that lie against her, and how much of the string there is from the hand past them all to the knot. */
  private readonly against = new Uint8Array(STRING_POINTS);
  private lastAgainst = 0;
  private used = 0;
  /** The way it hangs round its string, radians, and how it is turning. */
  private rest = 0;
  private yaw = 0;
  private yawWas = 0;
  private yawSpeed = 0;
  /** Which way the air bows its string, as a share of a whole bow, and how long it has been out in it, seconds. */
  private readonly bow = new Float64Array(3);
  private blown = 0;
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
    // Straight out from the hand to there, string and all.
    const tall = knot + size.neck;
    let wx = up.x * tall + ox;
    let wy = up.y * tall;
    let wz = up.z * tall + oz;
    const long = Math.sqrt(wx * wx + wy * wy + wz * wz);
    wx /= long;
    wy /= long;
    wz /= long;
    at[0] = hand.x + wx * tall;
    at[1] = hand.y + wy * tall;
    at[2] = hand.z + wz * tall;
    at[3] = hand.x + wx * knot;
    at[4] = hand.y + wy * knot;
    at[5] = hand.z + wz * knot;
    for (let i = 0; i < STRING_POINTS; i += 1) {
      const along = (knot * i) / LINKS;
      line[i * 3] = hand.x + wx * along;
      line[i * 3 + 1] = hand.y + wy * along;
      line[i * 3 + 2] = hand.z + wz * along;
    }
    this.yaw = facing;
    this.face(facing);
    this.yaw = this.rest;
    this.yawSpeed = 0;
    this.speed.fill(0);
    this.shutOff = 0;
    this.comingOut = false;
    this.wallCount = 0;
    this.settle();
  }

  /** Which way it comes to rest looking: about `facing`, the short way round from here. */
  face(facing: number): void {
    const rest = facing + Math.sin(this.seed * 3) * 0.5;
    this.rest = this.yaw + Math.atan2(Math.sin(rest - this.yaw), Math.cos(rest - this.yaw));
  }

  /** @internal Stopped where it is. */
  still(): void {
    this.speed.fill(0);
    this.was.set(this.at);
    this.lineWas.set(this.line);
    this.sag.set(this.line);
  }

  private settle(): void {
    this.against.fill(0);
    this.lastAgainst = 0;
    this.used = this.size.string;
    this.was.set(this.at);
    this.lineWas.set(this.line);
    this.sag.set(this.line);
    this.yawWas = this.yaw;
  }

  /** @internal The air's and the others' part of a step: speeds, then places. `eddies`: how much of them there is, 0 to 1. */
  drift(up: Vector3, wind: Vector3, eddies: number, others: readonly TetheredBalloon[]): void {
    const { at, was, speed, size, bow } = this;
    this.blown += STEP;
    let along = 1;
    let across = 0;
    for (let i = 0; i < EDDIES.length; i += 1) {
      const eddy = EDDIES[i]!;
      const round = this.blown * eddy.turns + this.seed * (i * 4 + 3);
      along += Math.sin(round) * eddy.along * eddies;
      across += Math.sin(round * 0.71 + this.seed) * eddy.across * eddies;
    }
    const windX = wind.x * along + (up.y * wind.z - up.z * wind.y) * across; // flat-ok: across the wind, whichever way is up
    const windY = wind.y * along + (up.z * wind.x - up.x * wind.z) * across;
    const windZ = wind.z * along + (up.x * wind.y - up.y * wind.x) * across; // flat-ok: the same
    // What goes past the middle of its string: all of the wind, and half of its own way.
    for (let i = 0; i < 3; i += 1) {
      const past = (i === 0 ? windX : i === 1 ? windY : windZ) - (speed[i]! + (this.line[i]! - this.lineWas[i]!) / STEP) / 2;
      bow[i]! += (clamp(past / BOW_WHOLE_AT, -1, 1) - bow[i]!) * BOW_COMES * STEP;
    }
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
  hold(handX: number, handY: number, handZ: number, head: Vector3, headTop: Vector3, headRadius: number, up: Vector3, her: Solid | null): void {
    const { at, was, speed, size } = this;
    const taut = this.used > size.string * BOWED;
    const goX = handX - this.line[0]!;
    const goY = handY - this.line[1]!;
    const goZ = handZ - this.line[2]!;
    if (taut) this.follow(handX, handY, handZ);
    else this.hang(handX, handY, handZ, up, her);
    for (let pass = 0; pass < 4; pass += 1) {
      this.offHead(head, headTop, headRadius + size.radius);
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
      if (taut) this.pull(her);
      this.onString();
      this.onNeck(pass === 3 ? 0 : KNOT_GIVES);
    }
    for (let i = 0; i < 6; i += 3) {
      const dx = (at[i]! - was[i]!) / STEP - speed[i]!;
      const dy = (at[i + 1]! - was[i + 1]!) / STEP - speed[i + 1]!;
      const dz = (at[i + 2]! - was[i + 2]!) / STEP - speed[i + 2]!;
      const much = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const bent = this.lastAgainst > 0;
      const k = bent && much > BENT_PULL ? BENT_PULL / much : 1;
      const rub = bent ? RUB : 0;
      speed[i]! += dx * k;
      speed[i + 1]! += dy * k;
      speed[i + 2]! += dz * k;
      speed[i]! += (goX - speed[i]! * STEP) * rub;
      speed[i + 1]! += (goY - speed[i + 1]! * STEP) * rub;
      speed[i + 2]! += (goZ - speed[i + 2]! * STEP) * rub;
    }
    if (taut) this.lay(head);
    // Off her in this very step it is slack at once, and one bow is not all of what is spare: every link its length from there.
    // And slack as the step began and tight as it ended, it has been neither: hung with its knot since pulled elsewhere.
    if (this.used <= size.string * BOWED || this.long() > size.string * LONGEST) this.tie();
    this.sag.set(this.lineWas);
  }

  /** The string goes with what is on its two ends, each point its share. */
  private follow(handX: number, handY: number, handZ: number): void {
    const { line, at } = this;
    const last = LINKS * 3;
    const hx = handX - line[0]!;
    const hy = handY - line[1]!;
    const hz = handZ - line[2]!;
    const kx = at[3]! - line[last]!;
    const ky = at[4]! - line[last + 1]!;
    const kz = at[5]! - line[last + 2]!;
    for (let i = 0; i <= LINKS; i += 1) {
      const u = i / LINKS;
      line[i * 3]! += hx + (kx - hx) * u;
      line[i * 3 + 1]! += hy + (ky - hy) * u;
      line[i * 3 + 2]! += hz + (kz - hz) * u;
    }
  }

  /** Pulled at both ends it is as short as it can be: every point half way between its neighbours, or against her. */
  private pull(her: Solid | null): void {
    const { line, at, against } = this;
    const last = LINKS * 3;
    line[last] = at[3]!;
    line[last + 1] = at[4]!;
    line[last + 2] = at[5]!;
    for (let sweep = 0; sweep < 2; sweep += 1) {
      for (let n = 1; n < LINKS; n += 1) {
        const which = sweep === 0 ? n : LINKS - n;
        const i = which * 3;
        for (let c = i; c < i + 3; c += 1) line[c]! += ((line[c - 3]! + line[c + 3]!) / 2 - line[c]!) * EAGER;
        against[which] = her?.clear(line, i, which) ? 1 : 0;
      }
    }
  }

  /** The knot, no further off than its string reaches, past whatever of her that lies against. */
  private onString(): void {
    const { at, line, against, size } = this;
    let from = 0;
    let used = 0;
    for (let i = 1; i < LINKS; i += 1) {
      if (!against[i]) continue;
      used += between(line, from * 3, line, i * 3);
      from = i;
    }
    const bend = from * 3;
    const far = between(line, bend, at, 3);
    this.lastAgainst = from;
    this.used = used + far;
    const reaches = size.string * TAUT;
    const over = this.used - reaches;
    if (over <= 0 || far < 1e-6) return;
    this.used = reaches;
    const k = Math.min(1, over / far);
    const dx = (line[bend]! - at[3]!) * k;
    const dy = (line[bend + 1]! - at[4]!) * k;
    const dz = (line[bend + 2]! - at[5]!) * k;
    at[3]! += dx;
    at[4]! += dy;
    at[5]! += dz;
  }

  /** As it lies when it is pulled: straight from one place it touches her to the next, and what little is spare one shallow bow at the far end. */
  private lay(head: Vector3): void {
    const { line, at, against, size, lastAgainst } = this;
    const last = LINKS * 3;
    const bend = lastAgainst * 3;
    const dx = at[3]! - line[bend]!;
    const dy = at[4]! - line[bend + 1]!;
    const dz = at[5]! - line[bend + 2]!;
    const far = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (far < 1e-6) return;
    // To the side it has swung to, or away from her.
    const mid = Math.round((lastAgainst + LINKS) / 2) * 3;
    const t = lastAgainst === LINKS ? 0 : (mid / 3 - lastAgainst) / (LINKS - lastAgainst);
    let bx = lastAgainst > 0 ? line[mid]! - head.x : line[mid]! - line[bend]! - dx * t;
    let by = lastAgainst > 0 ? line[mid + 1]! - head.y : line[mid + 1]! - line[bend + 1]! - dy * t;
    let bz = lastAgainst > 0 ? line[mid + 2]! - head.z : line[mid + 2]! - line[bend + 2]! - dz * t;
    // …and as the air bows it.
    bx += this.bow[0]! * BOW_LEADS;
    by += this.bow[1]! * BOW_LEADS;
    bz += this.bow[2]! * BOW_LEADS;
    const along = (bx * dx + by * dy + bz * dz) / (far * far);
    bx -= dx * along;
    by -= dy * along;
    bz -= dz * along;
    const aside = Math.sqrt(bx * bx + by * by + bz * bz);

    let from = 0;
    let used = 0;
    for (let i = 1; i <= lastAgainst; i += 1) {
      if (!against[i]) continue;
      used += between(line, from * 3, line, i * 3);
      for (let k = from + 1; k < i; k += 1) {
        const u = (k - from) / (i - from);
        for (let c = 0; c < 3; c += 1) line[k * 3 + c] = mix(line[from * 3 + c]!, line[i * 3 + c]!, u);
      }
      from = i;
    }
    // Half a sine wave over the gap, as deep as uses up the length, and a whole one across it that shares that length. Shallower while it has no way to go, or it would jump from side to side: up to a hundredth of the string is let go for that.
    const waver = Math.sin(this.blown * BOW_WAVERS_AT + this.seed * 5) * BOW_WAVERS;
    const spare = Math.max(0, (size.string - used) / far - 1);
    const goes = Math.min(1, aside / BOW_LEADS);
    const whole = aside > 1e-6 ? (((2 * far) / Math.PI) * Math.sqrt(Math.max(spare * goes * goes, spare - LET_GO))) / aside : 0;
    const deep = whole * Math.sqrt(1 - 4 * waver * waver);
    const wx = ((dy * bz - dz * by) / far) * whole * waver;
    const wy = ((dz * bx - dx * bz) / far) * whole * waver;
    const wz = ((dx * by - dy * bx) / far) * whole * waver;
    const fx = line[bend]!;
    const fy = line[bend + 1]!;
    const fz = line[bend + 2]!;
    for (let i = lastAgainst + 1; i < LINKS; i += 1) {
      const u = (i - lastAgainst) / (LINKS - lastAgainst);
      const bow = Math.sin(u * Math.PI) * deep;
      const other = Math.sin(u * Math.PI * 2);
      line[i * 3] = fx + dx * u + bx * bow + wx * other;
      line[i * 3 + 1] = fy + dy * u + by * bow + wy * other;
      line[i * 3 + 2] = fz + dz * u + bz * bow + wz * other;
    }
    line[last] = at[3]!;
    line[last + 1] = at[4]!;
    line[last + 2] = at[5]!;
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
    const ay = top.y - head.y; // flat-ok: one part of a vector along her head, whichever way is up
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

  /** Slack: its own weight, and every link near its length. */
  private hang(handX: number, handY: number, handZ: number, up: Vector3, her: Solid | null): void {
    const { line, at, size, against } = this;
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
    // It is a curve and not a zigzag: no two links fold flat on each other.
    for (let pass = 0; pass < 6; pass += 1) {
      for (let i = 0; i + 6 <= last; i += 3) apart(line, i, i + 6, last, link * UNFOLDED, true);
      for (let i = 0; i < last; i += 3) apart(line, i, i + 3, last, link, false);
      for (let i = 1; i < LINKS; i += 1) against[i] = her?.clear(line, i * 3, i) ? 1 : 0;
    }
  }

  /** From the hand to the knot along the string as it lies, metres. */
  private long(): number {
    let long = 0;
    for (let i = 1; i <= LINKS; i += 1) long += between(this.line, i * 3 - 3, this.line, i * 3);
    return long;
  }

  /** Slack, its end to the knot, and every link exactly its length: from the knot down and from the hand up. */
  private tie(): void {
    const { line, at, size } = this;
    const last = LINKS * 3;
    const link = size.string / LINKS;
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

  /** @internal Where it is drawn: `u` of the way from the last step to this one, and as far from the hand now as it was from the hand then. */
  draw(u: number, dx: number, dy: number, dz: number, her: Solid | null): void {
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
    this.knot.toArray(string as unknown as number[], LINKS * 3);
    // Between two steps she may have turned into it.
    if (!her) return;
    for (let pass = 0; pass < 8; pass += 1) {
      let hit = false;
      for (let i = 1; i < LINKS; i += 1) if (her.clear(string, i * 3, i)) hit = true;
      // And along each link, which is straight where she is round.
      for (let i = 1; i < LINKS - 1; i += 1) {
        for (let u = 0.25; u < 1; u += 0.25) {
          for (let c = 0; c < 3; c += 1) part[c] = partWas[c] = mix(string[i * 3 + c]!, string[i * 3 + 3 + c]!, u);
          if (!her.clear(part, 0, i)) continue;
          hit = true;
          for (let c = 0; c < 3; c += 1) {
            const off = part[c]! - partWas[c]!;
            string[i * 3 + c]! += off;
            string[i * 3 + 3 + c]! += off;
          }
        }
      }
      if (!hit) break;
    }
  }
}

const part = new Float64Array(3);
const partWas = new Float64Array(3);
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

/** From point `i` of one to point `j` of the other. */
function between(a: Float64Array, i: number, b: Float64Array, j: number): number {
  const dx = b[j]! - a[i]!;
  const dy = b[j + 1]! - a[i + 1]!;
  const dz = b[j + 2]! - a[i + 2]!;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/** What is round a bunch this frame. */
export interface BunchAir {
  /** The hand that holds every string, now. */
  readonly hand: Vector3;
  readonly up: Vector3;
  /** The wind on a balloon there, metres a second: {@link SAIL} times what blows over the ground. */
  readonly wind: Vector3;
  /** Whether the air is different from one balloon to the next, 0 to 1: 0 for somebody who has asked for less movement. */
  readonly eddies: number;
  /** The middle of her head, the top of her hat, and how far out from the line between them nothing comes; radius 0 for nobody. */
  readonly head: Vector3;
  readonly headTop: Vector3;
  readonly headRadius: number;
  /** All of her as drawn, for the strings to lie against; `null` for nobody. */
  readonly her: Solid | null;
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
    const { hand, up } = air;
    if (!this.started || this.jumped(hand)) {
      const rise = riseOf();
      for (let i = 0; i < this.balloons.length; i += 1) this.balloons[i]!.place(hand, up, rise, air.facing, i);
      this.hand.copy(hand);
      this.handWas.copy(hand);
      this.owed = 0;
      this.started = true;
      // Straight up they may have started through her: they find their way round before they are seen.
      for (let n = 0; n < SETTLING; n += 1) this.step(air, air.head, air.headTop);
      for (const balloon of this.balloons) balloon.still();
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
          this.step(air, _head, _top);
        }
        this.owed = Math.max(0, this.owed - steps * STEP);
      }
    }
    this.drawnHand.copy(hand);
    const u = Math.min(1, this.owed / STEP);
    const dx = hand.x - mix(this.handWas.x, this.hand.x, u);
    const dy = hand.y - mix(this.handWas.y, this.hand.y, u);
    const dz = hand.z - mix(this.handWas.z, this.hand.z, u);
    air.her?.shift(0, 0, 0);
    for (const balloon of this.balloons) balloon.draw(u, dx, dy, dz, air.her);
  }

  /** One step, with the hand where {@link hand} is. */
  private step(air: BunchAir, head: Vector3, headTop: Vector3): void {
    const { hand, balloons } = this;
    const { up, wind } = air;
    air.her?.shift(hand.x - air.hand.x, hand.y - air.hand.y, hand.z - air.hand.z); // flat-ok: one part of how far the hand moved
    for (const balloon of balloons) balloon.drift(up, wind, air.eddies, balloons);
    for (const balloon of balloons) balloon.hold(hand.x, hand.y, hand.z, head, headTop, air.headRadius, up, air.her);
  }
}

const _head = new Vector3();
const _top = new Vector3();
