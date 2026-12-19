import { NPC_RADIUS } from '../../../core/constants';
import { BALL_PIT_REACH } from '../../../world/building/ballPitSize';
import type { CharacterIntent, DriverContext } from '../driver';
import type { ActivityHost } from './activity';
import { crowdBallPitNow } from './crowdBallPit';

/**
 * Walking somewhere that is not on the waypoint graph — with the safety rails
 * built in, because the one place they were left out cost us a P1 bug.
 *
 * Most of what a child does is walk a validated waypoint edge: `poiGraph`
 * checks every edge against the finished collision world at build time, so
 * walking one cannot wedge. Activities are the exception. A station platform,
 * a face-painting stall and the player himself are all *points*, not nodes,
 * and getting to them means steering straight at them through whatever the
 * scenery has put in the way.
 *
 * The train block asked the two questions that steering has to answer — "what
 * if I get wedged?" and "what if I never arrive?" — and answered them with a
 * stuck-sidestep and a timeout. The face-paint block was copy-adapted from it
 * and dropped both, so a child wedged behind a bush pushed at it for the rest
 * of the session while holding one of the four face-paint slots for ever
 * (ARCHITECTURE-REVIEW, review 2, C1).
 *
 * Hence: {@link ErrandLimits} has no optional fields. You cannot start an
 * errand without saying what happens when it goes wrong.
 */
export class Errand {
  private elapsed = 0;
  private lastX = 0;
  private lastZ = 0;
  private stuckTimer = 0;
  private sidestep = 0;

  /** Set by {@link step}, so callers that need the bearing (to look at what
   *  they are walking towards) can read it without recomputing or allocating. */
  private dxValue = 0;
  private dzValue = 0;
  private distanceValue = 0;

  private readonly limits: ErrandLimits;

  constructor(limits: ErrandLimits) {
    this.limits = limits;
  }

  /** Call when the walk starts, before the first {@link step}. */
  begin(context: DriverContext): void {
    this.elapsed = 0;
    this.markProgress(context);
  }

  /**
   * Forgets which way round the scenery was working.
   *
   * Deliberately *not* part of {@link begin}: the sidestep is a running
   * estimate of how this child is getting past whatever is in front of them,
   * and it survives from one errand to the next until the stuck check
   * re-evaluates it a couple of seconds in. That is what the train block did
   * before this class existed, and this is a refactor.
   */
  clearSidestep(): void {
    this.sidestep = 0;
  }

  /** Vector to the target as of the last {@link step}. */
  get dx(): number {
    return this.dxValue;
  }
  get dz(): number {
    return this.dzValue;
  }
  get distance(): number {
    return this.distanceValue;
  }

  /**
   * One frame of walking. Fills in `intent.moveX`/`moveZ` while still walking
   * and leaves them alone otherwise, so an `'arrived'` or `'givenUp'` frame is
   * a frame the caller is free to do something else with.
   */
  step(
    host: ActivityHost,
    context: DriverContext,
    intent: CharacterIntent,
    targetX: number,
    targetZ: number,
  ): ErrandStep {
    this.elapsed += context.dt;
    if (this.elapsed > this.limits.timeout) return 'givenUp';

    const dx = targetX - context.position.x;
    const dz = targetZ - context.position.z;
    const distance = Math.hypot(dx, dz);
    this.dxValue = dx;
    this.dzValue = dz;
    this.distanceValue = distance;

    if (distance > this.limits.abandonRadius) return 'givenUp';
    if (distance <= this.limits.arriveRadius) return 'arrived';

    if (this.limits.unstick) this.updateUnstick(host, context);

    // Round the ball pit when straight would cross it: the heading is then
    // the unit vector {@link roundTheBallPit} wrote, at the same pace.
    const round = !this.limits.throughBallPit && roundTheBallPit(context.position.x, context.position.z, targetX, targetZ);
    const hx = round ? _heading.x : dx;
    const hz = round ? _heading.z : dz;
    const scale = round ? host.pace : host.pace / distance;
    // Perpendicular in the ground plane, which for a heading (hx, hz) is
    // (hz, -hx) — no need to normalise, the scale is shared.
    intent.moveX = (hx + hz * this.sidestep * SIDESTEP_WEIGHT) * scale;
    intent.moveZ = (hz - hx * this.sidestep * SIDESTEP_WEIGHT) * scale;
    return 'walking';
  }

  /**
   * Collision resolution slides a child around most things, but one that has
   * not moved for a few seconds is wedged, and a couple of metres of sideways
   * gets them past it.
   */
  private updateUnstick(host: ActivityHost, context: DriverContext): void {
    this.stuckTimer += context.dt;
    if (this.stuckTimer <= STUCK_WINDOW) return;

    const moved = Math.hypot(context.position.x - this.lastX, context.position.z - this.lastZ);
    this.sidestep = moved < STUCK_DISTANCE ? (host.rng.chance(0.5) ? 1 : -1) : 0;
    this.markProgress(context);
  }

  private markProgress(context: DriverContext): void {
    this.lastX = context.position.x;
    this.lastZ = context.position.z;
    this.stuckTimer = 0;
  }
}

/** What one frame of an {@link Errand} came to. */
export type ErrandStep = 'walking' | 'arrived' | 'givenUp';

/**
 * The four questions a walk off the waypoint graph has to answer. All four are
 * required on purpose — see the class comment above.
 */
export interface ErrandLimits {
  /** How close counts as having arrived. */
  readonly arriveRadius: number;
  /** Seconds before the walk is given up. {@link NO_TIMEOUT} to never — which
   *  is a bug in every case we have seen so far, so say why in a comment. */
  readonly timeout: number;
  /** Give up if the target ends up further away than this (a player who walked
   *  off). {@link NO_LIMIT} for a target that cannot move. */
  readonly abandonRadius: number;
  /** Sidestep when wedged. Wanted by any walk long enough to meet scenery. */
  readonly unstick: boolean;
  /**
   * Whether this walk may cross the ball pit. Only the pit's own play may
   * (`ballPitPlay.ts`); every other walk goes round it ({@link roundTheBallPit}).
   */
  readonly throughBallPit: boolean;
}

/** A walk that is never given up on. Only correct if something else can end it. */
export const NO_TIMEOUT = Number.POSITIVE_INFINITY;

/** A target that cannot get away. */
export const NO_LIMIT = Number.POSITIVE_INFINITY;

/**
 * "And if this never happens?", in a form you cannot forget to answer.
 *
 * The walking half of that question is {@link Errand}; this is the standing-
 * around half — waiting on a platform for a train that never comes, and
 * (Decision 2) holding a place in a queue that never moves.
 */
export class Backstop {
  private elapsed = 0;

  private readonly seconds: number;

  constructor(seconds: number) {
    this.seconds = seconds;
  }

  restart(): void {
    this.elapsed = 0;
  }

  /** Ticks, and returns `true` once the time is up. */
  expired(dt: number): boolean {
    this.elapsed += dt;
    return this.elapsed > this.seconds;
  }
}

/** Moving less than this in this long means something is in the way. */
const STUCK_WINDOW = 2.5;
const STUCK_DISTANCE = 0.8;

/** How hard a sidestep leans off the direct heading. */
const SIDESTEP_WEIGHT = 0.9;

/**
 * **How far a walk keeps from the ball pit's middle**: the pit's reach (its
 * rim), and a child's width past it.
 */
const KEEP_OFF_BALL_PIT = BALL_PIT_REACH + NPC_RADIUS;

const _heading = { x: 0, z: 0 };

/**
 * **Round the ball pit, not through it.** Nothing in the pit holds a walker:
 * the balls are never in anybody's way (`Physics.ts`, a loose thing is not
 * asked about) and the rim is lower than her step, so a walk steered straight
 * at a point (the foot of the Sky Cruiser's stairs, a platform, a stall) went
 * straight across the pit whenever the pit lay between. And a child brushing
 * one ball wakes the whole heap, 1100 balls, in the physics step: on seed 5's
 * park, children walking from the pit's sign to the Sky Cruiser kept the heap
 * awake for a quarter of a Rail Race, ~27 ms more physics a frame, with
 * nobody within 100 m to see it. Playing in the pit is `ballPitPlay.ts`'s,
 * and it waits until she is near enough to watch.
 *
 * Writes into {@link _heading} the way to head (a unit vector) and returns
 * `true` when the straight line from (x, z) to the target passes within
 * {@link KEEP_OFF_BALL_PIT} of the pit's middle: along the tangent to that
 * circle on the target's side, so she walks round its edge and heads straight
 * once the way is clear. Inside the circle already, straight out from the
 * middle. A target inside the circle (somebody standing at the pit) is walked
 * straight to, as before.
 */
function roundTheBallPit(x: number, z: number, targetX: number, targetZ: number): boolean {
  const pit = crowdBallPitNow();
  if (!pit) return false;
  if (Math.hypot(targetX - pit.x, targetZ - pit.z) <= KEEP_OFF_BALL_PIT) return false;
  const cx = pit.x - x;
  const cz = pit.z - z;
  const fromMiddle = Math.hypot(cx, cz);
  if (fromMiddle <= KEEP_OFF_BALL_PIT) {
    if (fromMiddle < 1e-6) return false;
    _heading.x = -cx / fromMiddle;
    _heading.z = -cz / fromMiddle;
    return true;
  }
  // Nearest point of the straight line to the pit's middle.
  const tx = targetX - x;
  const tz = targetZ - z;
  const length = Math.hypot(tx, tz);
  const along = Math.min(Math.max((cx * tx + cz * tz) / (length * length), 0), 1);
  if (Math.hypot(cx - tx * along, cz - tz * along) >= KEEP_OFF_BALL_PIT) return false;
  // The two tangents from her to the circle, either side of the middle's bearing.
  const toMiddle = Math.atan2(cz, cx);
  const half = Math.asin(KEEP_OFF_BALL_PIT / fromMiddle);
  const toTarget = Math.atan2(tz, tx);
  const left = toMiddle + half;
  const right = toMiddle - half;
  const heading = angleBetween(left, toTarget) <= angleBetween(right, toTarget) ? left : right;
  _heading.x = Math.cos(heading);
  _heading.z = Math.sin(heading);
  return true;
}

/** The smaller angle between two bearings, radians. */
function angleBetween(a: number, b: number): number {
  const d = Math.abs(a - b) % (2 * Math.PI);
  return d > Math.PI ? 2 * Math.PI - d : d;
}
