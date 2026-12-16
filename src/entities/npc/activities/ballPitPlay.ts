import { Vector3 } from 'three';
import {
  BALL_PIT_RADIUS,
  BALL_PIT_RIM_RING,
  BALL_PIT_WALL_FOOT_RADIUS,
} from '../../../world/building/ballPitSize';
import { KICK_SECONDS, kickSwing } from '../../kickPose';
import { RUN_INTENT, type CharacterIntent, type DriverContext } from '../driver';
import { laughVolumeAt, playLaugh } from '../laugh';
import type { Activity, ActivityBudget, ActivityHold, ActivityHost } from './activity';
import { BudgetSlot } from './budget';
import { Errand, NO_LIMIT } from './errand';

/**
 * **Playing in the ball pit.** Jim, 16 December 2026: *"NPCs should also kick
 * the balls and run into the ball pit when near it, and laugh when they do"*.
 *
 * A child walking near the pit sometimes stops what she was doing and runs
 * in — a hop as she reaches the rim, so she jumps into the balls — laughing;
 * kicks the heap once or a few times with the player's own kick
 * (`BallPit.kick`, the very balls and the very spray the "Kick balls" chip
 * sends flying), laughing each time some fly; then walks back out to where
 * she was when she decided, and goes on her way. Only while the player is
 * near enough to see it ({@link WATCHED_WITHIN}).
 *
 * **Nobody stays in the pit.** Nothing in it can hold a walker: the balls are
 * never in anybody's way (`Physics.ts`, a loose thing is not asked about),
 * the bowl's inside slopes at 41° where a child climbs 50°
 * (`CharacterBody`'s `maxClimbDeg`), and the rim is lower than her step. The
 * way out is the line she ran in on, from a spot she was standing on. Both
 * walks are `Errand`s, with its timeout and its sidestep; and a walk out that
 * gives up with her still inside tries once more straight out from the
 * middle before handing her back to the wander core, which plans a route
 * from wherever she stands.
 *
 * Learns where the pit is the way the face-paint visit learns where its stall
 * is: the pit registers itself here once it is built
 * ({@link registerBallPitForCrowd}). With no pit registered — a check that
 * builds a crowd and no park — nobody ever plays.
 *
 * Holds the whole intent (`'intent'`): it writes its own face, which is happy
 * for as long as she is at it.
 */
export class BallPitPlay implements Activity {
  readonly name = 'ballPitPlay';
  readonly hold: ActivityHold = 'intent';

  private phase: 'none' | 'in' | 'play' | 'out' = 'none';
  private readonly slot: BudgetSlot;
  /**
   * Seconds until she next asks herself whether to go in. Fixed rather than
   * drawn at construction: the order of a child's draws is behaviour
   * (`wanderDriver.ts`), and this activity draws nothing until she is
   * standing near the pit.
   */
  private cooldown = LOOK_AGAIN;
  /** Where she stood when she decided: the way out. */
  private readonly exit = { x: 0, z: 0 };
  /** Where she runs to in the pit, facing the heap. */
  private readonly spot = { x: 0, z: 0 };
  /** Whether she has jumped in yet, this time. */
  private hopped = false;
  /** Whether the walk out has already been turned straight out from the middle. */
  private straightOut = false;
  /** Kicks still to come. */
  private kicksLeft = 0;
  /** Seconds into the kick she is swinging, or -1 between kicks. */
  private kickAt = -1;
  /** Whether this kick has met the balls yet. */
  private kickLanded = false;
  /** Seconds until the next kick. */
  private wait = 0;
  /** Her voice, drawn when she goes in. */
  private voice = 1;

  private readonly runIn = new Errand({
    arriveRadius: ARRIVE_RADIUS,
    timeout: RUN_IN_TIMEOUT,
    abandonRadius: NO_LIMIT,
    unstick: true,
  });

  private readonly walkOut = new Errand({
    arriveRadius: ARRIVE_RADIUS,
    timeout: WALK_OUT_TIMEOUT,
    abandonRadius: NO_LIMIT,
    unstick: true,
  });

  constructor(budget: ActivityBudget | undefined) {
    // No budget, no playing: a crowd nobody capped does not pile into the pit.
    this.slot = new BudgetSlot(budget, 'refuse');
  }

  /** From deciding to go in until she is back out where she started. */
  get busy(): boolean {
    return this.phase !== 'none';
  }

  update(host: ActivityHost, context: DriverContext, intent: CharacterIntent): boolean {
    const pit = crowdBallPit;
    if (this.phase === 'none') {
      this.cooldown -= context.dt;
      if (this.cooldown > 0) return false;
      this.cooldown = LOOK_AGAIN;
      if (!pit || this.slot.full || !context.grounded || host.othersBusy(this)) return false;
      const dx = context.position.x - pit.x;
      const dz = context.position.z - pit.z;
      const out = Math.hypot(dx, dz);
      if (out < OUTSIDE || out > BALL_PIT_PLAY_NEAR) return false;
      // Only with her about to see it: a kick wakes the whole heap in the
      // physics step, which is not worth paying for a game nobody watches.
      if (Math.hypot(context.playerPosition.x - pit.x, context.playerPosition.z - pit.z) > WATCHED_WITHIN) return false;
      if (!host.rng.chance(PLAY_CHANCE)) {
        this.cooldown = host.rng.range(RETRY_MIN, RETRY_MAX);
        return false;
      }
      this.begin(host, context, pit, dx / out, dz / out);
    }
    if (!pit) {
      this.finish(host, context);
      return false;
    }

    intent.expression = host.blinking ? 'blink' : 'happy';
    switch (this.phase) {
      case 'in':
        return this.goIn(host, context, intent, pit);
      case 'play':
        return this.play(host, context, intent, pit);
      case 'out':
        return this.goOut(host, context, intent, pit);
      default:
        return false;
    }
  }

  private begin(host: ActivityHost, context: DriverContext, pit: CrowdBallPit, ux: number, uz: number): void {
    this.phase = 'in';
    this.slot.claim();
    this.exit.x = context.position.x;
    this.exit.z = context.position.z;
    // In on the side she comes from, facing the middle where the heap is.
    const into = host.rng.range(SPOT_MIN, SPOT_MAX);
    this.spot.x = pit.x + ux * into;
    this.spot.z = pit.z + uz * into;
    this.kicksLeft = host.rng.int(1, MAX_KICKS);
    this.voice = host.rng.range(0.9, 1.15);
    this.hopped = false;
    this.straightOut = false;
    this.kickAt = -1;
    this.runIn.begin(context);
    this.runIn.clearSidestep();
  }

  /** Running in, and jumping over the rim. */
  private goIn(host: ActivityHost, context: DriverContext, intent: CharacterIntent, pit: CrowdBallPit): boolean {
    const step = this.runIn.step(host, context, intent, this.spot.x, this.spot.z);
    if (step === 'walking') {
      intent.moveX *= RUN_INTENT;
      intent.moveZ *= RUN_INTENT;
      if (!this.hopped && context.grounded && fromMiddle(context, pit) < BALL_PIT_RIM_RING + HOP_BEFORE_RIM) {
        this.hopped = true;
        intent.hop = true;
        this.laugh(context);
      }
      return true;
    }
    // There, or as near as she could get: if that is in the pit, she plays
    // where she is; if it is not, she goes back to where she was.
    if (step === 'givenUp' && fromMiddle(context, pit) > BALL_PIT_RADIUS) {
      this.startOut(context);
      return this.goOut(host, context, intent, pit);
    }
    this.phase = 'play';
    this.wait = host.rng.range(FIRST_KICK_MIN, FIRST_KICK_MAX);
    intent.lookAt = towardsMiddle(context, pit);
    return true;
  }

  /** Standing in the balls, facing the heap, kicking it. */
  private play(host: ActivityHost, context: DriverContext, intent: CharacterIntent, pit: CrowdBallPit): boolean {
    const yaw = towardsMiddle(context, pit);
    intent.lookAt = yaw;
    if (this.kickAt >= 0) {
      const t = this.kickAt;
      this.kickAt += context.dt;
      // The player's swing (`kickPose.ts`).
      intent.kick = kickSwing(t);
      if (!this.kickLanded && this.kickAt >= KICK_SECONDS / 2) {
        this.kickLanded = true;
        _feet.copy(context.position);
        _forward.set(Math.sin(yaw), 0, Math.cos(yaw));
        if (pit.kick(_feet, _forward) > 0) this.laugh(context);
      }
      if (this.kickAt >= KICK_SECONDS) {
        this.kickAt = -1;
        this.kicksLeft -= 1;
        this.wait = host.rng.range(BETWEEN_KICKS_MIN, BETWEEN_KICKS_MAX);
      }
      return true;
    }
    this.wait -= context.dt;
    if (this.wait > 0) return true;
    if (this.kicksLeft > 0) {
      this.kickAt = 0;
      this.kickLanded = false;
      return true;
    }
    this.startOut(context);
    return this.goOut(host, context, intent, pit);
  }

  private startOut(context: DriverContext): void {
    this.phase = 'out';
    this.walkOut.begin(context);
    this.walkOut.clearSidestep();
  }

  /** Walking back out to where she was, and on her way. */
  private goOut(host: ActivityHost, context: DriverContext, intent: CharacterIntent, pit: CrowdBallPit): boolean {
    const step = this.walkOut.step(host, context, intent, this.exit.x, this.exit.z);
    if (step === 'walking') return true;
    if (step === 'givenUp' && !this.straightOut && fromMiddle(context, pit) < OUTSIDE) {
      // Still in the pit after all that: straight out from the middle, past
      // the wall, through whatever side she is on.
      this.straightOut = true;
      const dx = context.position.x - pit.x;
      const dz = context.position.z - pit.z;
      const out = Math.hypot(dx, dz);
      const ux = out > 1e-3 ? dx / out : 1;
      const uz = out > 1e-3 ? dz / out : 0;
      this.exit.x = pit.x + ux * STRAIGHT_OUT_TO;
      this.exit.z = pit.z + uz * STRAIGHT_OUT_TO;
      this.walkOut.begin(context);
      this.walkOut.clearSidestep();
      return true;
    }
    this.finish(host, context);
    return false;
  }

  private finish(host: ActivityHost, context: DriverContext): void {
    this.phase = 'none';
    this.kickAt = -1;
    this.slot.release();
    this.cooldown = host.rng.range(AGAIN_MIN, AGAIN_MAX);
    // On her way: somewhere new, planned from wherever she stands.
    host.rejoinGraph(context, 'full');
  }

  private laugh(context: DriverContext): void {
    const heard = Math.hypot(
      context.position.x - context.playerPosition.x,
      context.position.z - context.playerPosition.z,
    );
    playLaugh(this.voice, laughVolumeAt(heard));
    ballPitLaughs.count += 1;
  }
}

/**
 * **The pit, as the crowd knows it**: its middle in the world, and the
 * player's own kick. Registered by `Building` once the pit is in the world.
 */
export interface CrowdBallPit {
  readonly x: number;
  readonly z: number;
  /** `BallPit.kick`: sends the balls in front of `feet` along `forward` flying; how many flew. */
  kick(feet: Vector3, forward: Vector3): number;
}

let crowdBallPit: CrowdBallPit | null = null;

/** Called by `Building` once its ball pit is in the world (and with `null` when it goes). */
export function registerBallPitForCrowd(pit: CrowdBallPit | null): void {
  crowdBallPit = pit;
}

/** How many times anybody in the crowd has laughed in the pit, for whoever measures. */
export const ballPitLaughs = { count: 0 };

/** How far she is from the pit's middle, metres, across the ground. */
function fromMiddle(context: DriverContext, pit: CrowdBallPit): number {
  return Math.hypot(context.position.x - pit.x, context.position.z - pit.z);
}

/** The bearing from her to the pit's middle, as `CharacterIntent.lookAt` takes it. */
function towardsMiddle(context: DriverContext, pit: CrowdBallPit): number {
  return Math.atan2(pit.x - context.position.x, pit.z - context.position.z);
}

const _feet = /* @__PURE__ */ new Vector3();
const _forward = /* @__PURE__ */ new Vector3();

/** How many children may be in the pit, or on their way in or out, at once. */
export const MAX_CONCURRENT_BALL_PIT = 3;

/** Seconds between asking "shall I go in?" while she has not decided. */
const LOOK_AGAIN = 1;
/** Out of the pit: past its wall's foot by a little more than a child is wide. */
const OUTSIDE = BALL_PIT_WALL_FOOT_RADIUS + 0.6;
/** Near it: within this of its middle, metres — the lawn round it. */
export const BALL_PIT_PLAY_NEAR = BALL_PIT_WALL_FOOT_RADIUS + 7;
/**
 * How near the pit the player must be for anybody to go in, metres: about as
 * far as the game's camera shows, and past where the laugh fades out
 * (`LAUGH_HEARD_WITHIN`).
 */
const WATCHED_WITHIN = 40;
/** Chance, each second she is near it, that she goes in. */
const PLAY_CHANCE = 0.3;
/** Seconds before she asks again after deciding not to. */
const RETRY_MIN = 4;
const RETRY_MAX = 10;
/** Seconds before she will go in again after coming out. */
const AGAIN_MIN = 40;
const AGAIN_MAX = 90;

/** How far from the middle she runs to, metres: on the floor, the heap in front of her. */
const SPOT_MIN = 3.2;
const SPOT_MAX = 4.8;
/** She jumps this far before the rim, metres: in the air as she crosses it, and lands in the balls. */
const HOP_BEFORE_RIM = 0.9;
/** How close counts as there — the wander core's own. */
const ARRIVE_RADIUS = 0.9;
/** Seconds the run in may take: a few metres, so a good deal longer than it ever needs. */
const RUN_IN_TIMEOUT = 12;
/** Seconds the walk out may take before she goes straight out instead. */
const WALK_OUT_TIMEOUT = 20;
/** Where the straight-out walk ends, metres from the middle: well clear of the wall. */
const STRAIGHT_OUT_TO = BALL_PIT_WALL_FOOT_RADIUS + 2.5;

/** At most this many kicks a turn. */
const MAX_KICKS = 3;
/** Seconds standing in the balls before the first kick, turning to the heap. */
const FIRST_KICK_MIN = 0.5;
const FIRST_KICK_MAX = 1.1;
/** Seconds between kicks. */
const BETWEEN_KICKS_MIN = 0.9;
const BETWEEN_KICKS_MAX = 1.8;
