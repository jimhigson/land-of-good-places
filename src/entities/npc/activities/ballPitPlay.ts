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
 * runs about in the balls from spot to spot, kicking as she goes with the
 * player's own kick (`BallPit.kick`, the very balls and the very spray the
 * "Kick balls" chip sends flying), the way she is running, laughing when
 * some fly; then walks back out to where she was when she decided, and goes
 * on her way. Only while the player is near enough to see it
 * ({@link WATCHED_WITHIN}).
 *
 * Jim, 17 December 2026, on the first of this: *"the NPCs should run around
 * while kicking the balls, not stand still"*.
 *
 * **Nobody stays in the pit.** Nothing in it can hold a walker: the balls are
 * never in anybody's way (`Physics.ts`, a loose thing is not asked about),
 * the bowl's inside slopes at 41° where a child climbs 50°
 * (`CharacterBody`'s `maxClimbDeg`), and the rim is lower than her step. The
 * way out is to a spot she was standing on. Every walk is an `Errand`, with
 * its timeout and its sidestep — a dash that cannot reach its spot gives up
 * and she runs to the next, and there are only so many; and a walk out that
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
  /** Where she is running to: in, and then from spot to spot in the pit. */
  private readonly spot = { x: 0, z: 0 };
  /** Whether she has jumped in yet, this time. */
  private hopped = false;
  /** Whether the walk out has already been turned straight out from the middle. */
  private straightOut = false;
  /** Dashes still to run in the pit, this one included. */
  private dashesLeft = 0;
  /** The way she is running (or last ran), as `CharacterIntent.lookAt` takes it: her kicks go this way. */
  private heading = 0;
  /** Seconds since she last laughed: not every kick, or it is one long giggle. */
  private sinceLaugh = 0;
  /** Seconds into the kick she is swinging, or -1 between kicks. */
  private kickAt = -1;
  /** Whether this kick has met the balls yet. */
  private kickLanded = false;
  /** Seconds until the next kick, counted while she runs. */
  private wait = 0;
  /** Her voice, drawn when she goes in. */
  private voice = 1;

  private readonly runIn = new Errand({
    arriveRadius: ARRIVE_RADIUS,
    timeout: RUN_IN_TIMEOUT,
    abandonRadius: NO_LIMIT,
    unstick: true,
  });

  private readonly dash = new Errand({
    arriveRadius: DASH_ARRIVE,
    timeout: DASH_TIMEOUT,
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
    this.dashesLeft = host.rng.int(MIN_DASHES, MAX_DASHES);
    this.voice = host.rng.range(0.9, 1.15);
    this.hopped = false;
    this.straightOut = false;
    this.sinceLaugh = LAUGH_GAP;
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
    this.heading = towardsMiddle(context, pit);
    this.nextSpot(host, context, pit);
    return this.play(host, context, intent, pit);
  }

  /** Running about in the balls, spot to spot, kicking as she goes. */
  private play(host: ActivityHost, context: DriverContext, intent: CharacterIntent, pit: CrowdBallPit): boolean {
    if (this.dashesLeft > 0) {
      const step = this.dash.step(host, context, intent, this.spot.x, this.spot.z);
      if (step === 'walking') {
        intent.moveX *= RUN_INTENT;
        intent.moveZ *= RUN_INTENT;
        this.heading = Math.atan2(this.dash.dx, this.dash.dz);
      } else {
        // There, or as near as she could get in the time: on to the next.
        this.dashesLeft -= 1;
        if (this.dashesLeft > 0) this.nextSpot(host, context, pit);
        intent.lookAt = this.heading;
      }
    } else {
      intent.lookAt = this.heading;
    }
    this.sinceLaugh += context.dt;
    this.swing(host, context, intent, pit);
    // Out once the last dash is run and the last kick has landed.
    if (this.dashesLeft > 0 || this.kickAt >= 0) return true;
    this.startOut(context);
    return this.goOut(host, context, intent, pit);
  }

  /** Somewhere else in the pit to run to: round from where she is, nearer the middle or nearer the wall. */
  private nextSpot(host: ActivityHost, context: DriverContext, pit: CrowdBallPit): void {
    const round = Math.atan2(context.position.x - pit.x, context.position.z - pit.z);
    const turn = host.rng.range(DASH_TURN_MIN, DASH_TURN_MAX) * (host.rng.chance(0.5) ? 1 : -1);
    const out = host.rng.range(DASH_RING_MIN, DASH_RING_MAX);
    this.spot.x = pit.x + Math.sin(round + turn) * out;
    this.spot.z = pit.z + Math.cos(round + turn) * out;
    this.dash.begin(context);
    this.dash.clearSidestep();
  }

  /** Her kicks, one every so often while she runs, the way she is running. */
  private swing(host: ActivityHost, context: DriverContext, intent: CharacterIntent, pit: CrowdBallPit): void {
    if (this.kickAt < 0) {
      if (this.dashesLeft <= 0) return;
      this.wait -= context.dt;
      if (this.wait > 0 || this.headingOut(context, pit)) return;
      this.kickAt = 0;
      this.kickLanded = false;
    }
    const t = this.kickAt;
    this.kickAt += context.dt;
    // The player's swing (`kickPose.ts`).
    intent.kick = kickSwing(t);
    if (!this.kickLanded && this.kickAt >= KICK_SECONDS / 2) {
      this.kickLanded = true;
      _feet.copy(context.position);
      _forward.set(Math.sin(this.heading), 0, Math.cos(this.heading));
      if (pit.kick(_feet, _forward) > 0 && this.sinceLaugh >= LAUGH_GAP) this.laugh(context);
    }
    if (this.kickAt >= KICK_SECONDS) {
      this.kickAt = -1;
      this.wait = host.rng.range(BETWEEN_KICKS_MIN, BETWEEN_KICKS_MAX);
    }
  }

  /**
   * Whether she is running at the wall, away from the middle: a kick now
   * sends the heap over it onto the grass, where it lies until the player is
   * far off (`BallPit.update`) — 222 balls out after two turns on park 5,
   * kicking whichever way she ran. So she saves it for the way back.
   */
  private headingOut(context: DriverContext, pit: CrowdBallPit): boolean {
    const dx = context.position.x - pit.x;
    const dz = context.position.z - pit.z;
    const out = Math.hypot(dx, dz);
    if (out < KICK_OUT_FROM) return false;
    return (Math.sin(this.heading) * dx + Math.cos(this.heading) * dz) / out > KICK_OUT_ALIGN;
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
    this.sinceLaugh = 0;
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

/** How many dashes about the pit a turn, at least and at most. */
const MIN_DASHES = 3;
const MAX_DASHES = 5;
/** Where a dash ends, metres from the middle: anywhere across the floor, short of the bowl's slope. */
const DASH_RING_MIN = 1.5;
const DASH_RING_MAX = 5.5;
/** How far round the pit a dash goes from where she is, radians, one way or the other: a few metres' run. */
const DASH_TURN_MIN = 0.7;
const DASH_TURN_MAX = 2;
/** How close counts as there, for a dash: she turns for the next spot as she reaches this one. */
const DASH_ARRIVE = 0.7;
/** Seconds a dash may take before she gives it up and runs to the next spot. */
const DASH_TIMEOUT = 4;
/** Seconds of running in the balls before the first kick. */
const FIRST_KICK_MIN = 0.2;
const FIRST_KICK_MAX = 0.6;
/** Seconds between kicks, running. */
const BETWEEN_KICKS_MIN = 0.6;
const BETWEEN_KICKS_MAX = 1.1;
/** Past this from the middle, metres, she does not kick running outwards ({@link BallPitPlay.headingOut}). */
const KICK_OUT_FROM = 2.5;
/** Running outwards: her heading's share along the way out from the middle, past which a kick waits. */
const KICK_OUT_ALIGN = 0.3;
/** Seconds after a laugh before a kick sets her laughing again. */
const LAUGH_GAP = 2.5;
