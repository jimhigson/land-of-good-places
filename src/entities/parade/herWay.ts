/**
 * **Where she is about to walk**, a few strides out — what her line keeps out
 * of (Jim, 21 Dec 2026: *"they should actively move out of the player's way
 * when they are trying to walk past them, not merely stay as passive"*).
 *
 * Rebuilt by `Parade` once a frame, from the one owner of each answer: her
 * tap-walk's own route (`TapNavigator.wayAhead`) when she is walking to a
 * tapped spot, or else the walk she is asked for this frame
 * (`Player.walkAsked`) — the stick or the keys, straight on. A polyline in
 * plan, from her feet. While she stands, it is the space in front of her
 * ({@link HerWay.setFacing}): she may set off into it, and nobody stands there.
 *
 * A pet asks it two things: how far along her way and how far off it a point
 * is ({@link HerWay.project}), and where a point along it, set out to one side,
 * would be ({@link HerWay.beside}). The width of her way is hers to know:
 * {@link HerWay.lane}.
 */
import { PLAYER_RADIUS } from '../../core/constants';
import { segmentDistance } from './petFooting';

/** Seconds of her walk looked ahead: enough for a pet to trot a body's width aside before she arrives. */
export const LOOK_AHEAD_SECONDS = 0.9;
/** However slowly she goes, her way reaches at least this far, metres: a pet a stride ahead still gets out of it. */
const LOOK_AHEAD_LEAST = 2.5;
/** However fast, no further, metres: a pet across the lawn is not in her way. */
const LOOK_AHEAD_MOST = 7;
/**
 * Clear air either side of her and a pet's bodies before a pet is out of her
 * way, metres: her steering wanders a little off her line, and a pet brushed
 * by her shoulder is a pet in her way.
 */
export const LANE_SLACK = 0.25;
/**
 * **The space in front of her while she stands**, metres from her middle: her
 * next couple of strides. Jim, 25 Dec 2026: *"when the player turns around,
 * they should never occupy a space in front of the player while stationary"*.
 */
const IN_FRONT = 3.2;
/** The most points her way is cut into: a tap route's corners, and the stick's one straight. */
const MOST_POINTS = 24;

export class HerWay {
  /** `x, z` pairs from her feet. */
  private readonly points: number[] = [];
  /** Arc length to each point, metres. */
  private readonly lengths: number[] = [];
  /** How fast she will cover it, m/s: never under a stroll, so a turn from standing still counts. */
  speed = 0;

  /** She is standing, and this is only the space she faces ({@link setFacing}). */
  facingOnly = false;
  /** …and she has only just turned to it. */
  justTurned = false;

  /** True while she is about to walk somewhere: there is a way to keep out of. */
  get moving(): boolean {
    return this.points.length >= 4;
  }

  /** How far ahead of her it reaches, metres. */
  get length(): number {
    return this.lengths.length > 0 ? this.lengths[this.lengths.length - 1]! : 0;
  }

  /** How long it reaches for a walk at `speed` m/s, metres. */
  static reachFor(speed: number): number {
    return Math.min(LOOK_AHEAD_MOST, Math.max(LOOK_AHEAD_LEAST, speed * LOOK_AHEAD_SECONDS));
  }

  /**
   * Half the width of her way for a body of `radius`, metres: further off her
   * line than this, its body clears hers as she walks by.
   */
  static lane(radius: number): number {
    return PLAYER_RADIUS + radius + LANE_SLACK;
  }

  /** Nowhere to go: she is standing, riding or flying. */
  clear(): void {
    this.points.length = 0;
    this.lengths.length = 0;
    this.speed = 0;
    this.facingOnly = false;
    this.justTurned = false;
  }

  /** The space in front of her as she stands at `(x, z)` facing `facing`: where she goes if she sets off. */
  setFacing(x: number, z: number, facing: number, speed: number): void {
    this.setStraight(x, z, Math.sin(facing), Math.cos(facing), speed, IN_FRONT);
    this.facingOnly = true;
  }

  /** Would a straight walk from `(ax, az)` to `(bx, bz)` go through her, for a body of `radius`? She stands at the start of her way. */
  crossesHer(ax: number, az: number, bx: number, bz: number, radius: number): boolean {
    const x = this.points[0]!;
    const z = this.points[1]!;
    return segmentDistance(x, z, ax, az, bx, bz) < Math.min(Math.hypot(ax - x, az - z), PLAYER_RADIUS + radius + 0.1) - 0.05;
  }

  /** Is a body of `radius` at `(x, z)` in her way? Where it is against it, into `at`. */
  blocks(x: number, z: number, radius: number, at: WayPoint): boolean {
    this.project(x, z, at);
    return at.along > 0 && at.along < this.length && at.off < HerWay.lane(radius);
  }

  /** Her way along a route already laid out from her feet (`x, z` pairs). */
  setRoute(route: readonly number[], count: number, speed: number): void {
    this.clear();
    for (let i = 0; i < Math.min(count, MOST_POINTS); i += 1) this.add(route[i * 2]!, route[i * 2 + 1]!);
    if (this.points.length < 4) this.clear();
    else this.speed = speed;
  }

  /** Her way straight on from `(x, z)` along `(dirX, dirZ)` (any length), at `speed` m/s. */
  setStraight(x: number, z: number, dirX: number, dirZ: number, speed: number, reach = HerWay.reachFor(speed)): void {
    this.clear();
    const length = Math.hypot(dirX, dirZ);
    if (length < 1e-9) return;
    this.add(x, z);
    this.add(x + (dirX / length) * reach, z + (dirZ / length) * reach);
    this.speed = speed;
  }

  private add(x: number, z: number): void {
    const n = this.points.length;
    const along = n === 0 ? 0 : this.lengths[this.lengths.length - 1]! + Math.hypot(x - this.points[n - 2]!, z - this.points[n - 1]!);
    if (n > 0 && along - this.lengths[this.lengths.length - 1]! < 1e-6) return;
    this.points.push(x, z);
    this.lengths.push(along);
  }

  /**
   * **Where `(x, z)` is against her way**: `along`, metres along it from her
   * feet to the nearest point on it (before her feet, how far behind her middle,
   * negative); `off`, how far from that point; `side`, +1 on her left, −1 on
   * her right. Into `out`.
   */
  project(x: number, z: number, out: WayPoint): WayPoint {
    out.along = Number.NEGATIVE_INFINITY;
    out.off = Number.POSITIVE_INFINITY;
    out.side = 1;
    const p = this.points;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const ax = p[i]!;
      const az = p[i + 1]!;
      const dx = p[i + 2]! - ax;
      const dz = p[i + 3]! - az;
      const len = this.lengths[i / 2 + 1]! - this.lengths[i / 2]!;
      const raw = ((x - ax) * dx + (z - az) * dz) / len;
      const t = Math.max(0, Math.min(len, raw));
      const px = ax + (dx / len) * t;
      const pz = az + (dz / len) * t;
      const off = Math.hypot(x - px, z - pz);
      if (off >= out.off) continue;
      out.off = off;
      // Before her feet: behind her, measured along her first stretch.
      out.along = i === 0 && raw < 0 ? raw : this.lengths[i / 2]! + t;
      // Left of the way, across (−dz, dx).
      out.side = (x - px) * -dz + (z - pz) * dx >= 0 ? 1 : -1;
    }
    return out;
  }

  /**
   * **The spot `along` metres along her way, `across` metres to one side of
   * it** (`side` +1 her left, −1 her right), into `out` (`x`, `z`). Past its
   * end, straight on from its last stretch.
   */
  beside(along: number, across: number, side: number, out: { x: number; z: number }): void {
    const p = this.points;
    const last = this.lengths.length - 1;
    let i = 0;
    while (i < last - 1 && this.lengths[i + 1]! < along) i += 1;
    const ax = p[i * 2]!;
    const az = p[i * 2 + 1]!;
    const len = this.lengths[i + 1]! - this.lengths[i]!;
    const dx = (p[i * 2 + 2]! - ax) / len;
    const dz = (p[i * 2 + 3]! - az) / len;
    const t = along - this.lengths[i]!;
    out.x = ax + dx * t - dz * across * side;
    out.z = az + dz * t + dx * across * side;
  }
}

/** A point against her way ({@link HerWay.project}). */
export interface WayPoint {
  along: number;
  off: number;
  side: number;
}
