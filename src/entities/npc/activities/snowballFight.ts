import { RUN_INTENT, type CharacterIntent, type DriverContext } from '../driver';
import { laughVolumeAt, playLaugh } from '../laugh';
import type { Activity, ActivityBudget, ActivityHold, ActivityHost } from './activity';
import { BudgetSlot } from './budget';
import { crowdSnowballsNow, type CrowdSnowballs, type Thrower } from './crowdSnowballs';
import { Errand, NO_LIMIT } from './errand';

/**
 * **A snowball fight** (Jim, 28 Dec 2026: *"If one hits another child, they
 * start picking up snow and throwing back, and also other children join in"*).
 *
 * A child hit by one jumps, laughs, and if there is room in the fight runs to
 * some snowy grass, scoops up a ball and throws it back, over and over, a little
 * way off and missing more often than not. Children near by come and join in,
 * throwing at her and at each other. It is over a little while after she stops
 * throwing or walks away, and they go back to what they were doing.
 *
 * Whoever is busy with something else (a ride, the train, the bus, a tree) only
 * gets snowy. A chat is dropped for it.
 */
export class SnowballFight implements Activity {
  readonly name = 'snowballFight';
  readonly hold: ActivityHold = 'intent';

  private phase: 'none' | 'hit' | 'move' | 'scoop' | 'aim' | 'throw' | 'rest' = 'none';
  private readonly slot: BudgetSlot;
  private readonly chat: { readonly busy: boolean; releaseForFreeze(): void };
  /** Whoever she was walking with, whom she leaves for the fight. */
  private readonly together: { leave(): void };
  private me: Thrower | null = null;
  private target: Thrower | null = null;
  private readonly spot = { x: 0, z: 0 };
  /** Seconds left of this phase, where it has a length. */
  private wait = 0;
  /** Seconds before she next thinks of joining in. */
  private cooldown = 0;
  /** Seconds since she was last hit, and since she last laughed. */
  private sinceHit = Infinity;
  private sinceLaugh = Infinity;
  private voice = 1;
  /** Walks in a row that did not end on snow. */
  private lost = 0;

  private readonly run = new Errand({ arriveRadius: 0.7, timeout: 4.5, abandonRadius: NO_LIMIT, unstick: true, throughBallPit: false });

  constructor(budget: ActivityBudget | undefined, chat: SnowballFight['chat'], together: SnowballFight['together']) {
    this.slot = new BudgetSlot(budget, 'refuse');
    this.chat = chat;
    this.together = together;
  }

  get busy(): boolean {
    return this.phase !== 'none';
  }

  update(host: ActivityHost, context: DriverContext, intent: CharacterIntent): boolean {
    const snow = crowdSnowballsNow();
    if (!snow) return false;
    const me = (this.me ??= snow.whose(context.position));
    if (!me) return false;

    this.sinceHit += context.dt;
    this.sinceLaugh += context.dt;
    const { hitBy } = me;
    me.hitBy = null;
    if (hitBy) this.struck(host, context, me, hitBy);
    else if (this.phase === 'none') this.thinkOfJoining(host, context, snow, me);
    if (this.phase === 'none') return false;

    if (this.phase !== 'hit' && this.phase !== 'throw' && !this.stillOn(snow, me)) {
      this.finish(host, context, snow, me);
      return false;
    }
    intent.expression = this.sinceHit < STARTLED ? 'surprised' : host.blinking ? 'blink' : 'happy';
    this.wait -= context.dt;
    this.step(host, context, intent, snow, me);
    return this.busy;
  }

  private step(host: ActivityHost, context: DriverContext, intent: CharacterIntent, snow: CrowdSnowballs, me: Thrower): void {
    if (this.phase === 'move') {
      const step = this.run.step(host, context, intent, this.spot.x, this.spot.z);
      if (step === 'walking') {
        intent.moveX *= RUN_INTENT;
        intent.moveZ *= RUN_INTENT;
        return;
      }
      if (snow.onSnow(me)) this.scoop(me);
      else if ((this.lost += 1) < TRIES) this.goSomewhere(host, context, snow, me);
      else this.finish(host, context, snow, me);
      return;
    }

    if (this.target) intent.lookAt = Math.atan2(this.target.position.x - me.position.x, this.target.position.z - me.position.z);
    switch (this.phase) {
      case 'hit':
        if (this.wait > 0) return;
        // With the fight full she has had her laugh, and carries on where she was going.
        if (!this.slot.holding) this.phase = 'none';
        else this.nextBall(host, context, snow, me, false);
        return;
      case 'scoop':
        if (me.arm.busy) return;
        this.phase = 'aim';
        this.wait = host.rng.range(...AIMS_FOR);
        return;
      case 'aim': {
        if (this.wait > 0) return;
        if (!this.target || !snow.mayHit(this.target)) this.target = snow.target(me, host.rng);
        const hits = host.rng.chance(HITS);
        const wide = hits ? 0 : host.rng.range(...MISSES_BY) * (host.rng.chance(0.5) ? 1 : -1);
        if (this.target && snow.throwAt(me, this.target, wide)) this.phase = 'throw';
        else this.wait = 0.3;
        return;
      }
      case 'throw':
        if (me.arm.busy) return;
        this.phase = 'rest';
        this.wait = host.rng.range(...RESTS_FOR);
        return;
      case 'rest':
        if (snow.waiting) this.wait += context.dt;
        else if (this.wait <= 0) this.nextBall(host, context, snow, me, host.rng.chance(MOVES_ABOUT));
    }
  }

  private struck(host: ActivityHost, context: DriverContext, me: Thrower, by: Thrower): void {
    this.sinceHit = 0;
    if (this.phase === 'none') {
      if (this.chat.busy) this.chat.releaseForFreeze();
      if (host.othersBusy(this)) {
        this.laugh(context);
        return;
      }
      this.join(host, me);
      this.laughs(host, by);
    } else if (this.phase === 'rest') this.laughs(host, by);
    this.laugh(context);
  }

  /** She stands and laughs, and then throws one back. */
  private laughs(host: ActivityHost, by: Thrower): void {
    this.target = by;
    this.phase = 'hit';
    this.wait = host.rng.range(...LAUGHS_FOR);
  }

  private thinkOfJoining(host: ActivityHost, context: DriverContext, snow: CrowdSnowballs, me: Thrower): void {
    if (snow.waiting) {
      if (!me.invited || this.slot.full || host.othersBusy(this)) return;
      this.join(host, me);
      this.target = snow.player;
      this.phase = 'rest';
      this.wait = host.rng.range(...RESTS_FOR);
      return;
    }
    this.cooldown -= context.dt;
    if (!snow.on || this.cooldown > 0) return;
    this.cooldown = THINKS_EVERY;
    if (this.slot.full || !context.grounded || !this.stillOn(snow, me, JOINS_WITHIN) || host.othersBusy(this) || !host.rng.chance(JOINS)) return;
    this.join(host, me);
    this.target = snow.target(me, host.rng);
    this.nextBall(host, context, snow, me, false);
  }

  private join(host: ActivityHost, me: Thrower): void {
    if (this.slot.full) return;
    this.slot.claim();
    this.together.leave();
    me.fighting = true;
    this.lost = 0;
    this.voice = host.rng.range(0.9, 1.15);
  }

  private stillOn(snow: CrowdSnowballs, me: Thrower, within = LEAVES_PAST): boolean {
    const { player } = snow;
    return snow.on && player !== null && Math.hypot(player.position.x - me.position.x, player.position.z - me.position.z) < within;
  }

  /** Another ball: from where she is if there is snow and room to throw, or from somewhere else. */
  private nextBall(host: ActivityHost, context: DriverContext, snow: CrowdSnowballs, me: Thrower, move: boolean): void {
    if (!this.target || host.rng.chance(0.5)) this.target = snow.target(me, host.rng);
    const { target } = this;
    const away = target ? Math.hypot(target.position.x - me.position.x, target.position.z - me.position.z) : 0;
    if (!move && away > TOO_NEAR && away < TOO_FAR && snow.onSnow(me)) this.scoop(me);
    else this.goSomewhere(host, context, snow, me);
  }

  private scoop(me: Thrower): void {
    this.lost = 0;
    this.phase = 'scoop';
    me.arm.scoop();
  }

  private goSomewhere(host: ActivityHost, context: DriverContext, snow: CrowdSnowballs, me: Thrower): void {
    if (this.target && snow.spot(me, this.target, host.rng, this.spot)) {
      this.phase = 'move';
      this.run.begin(context);
      this.run.clearSidestep();
      return;
    }
    // Nowhere just now: she waits a moment and looks again, and not for ever.
    this.lost += 1;
    if (this.lost >= TRIES) this.finish(host, context, snow, me);
    else {
      this.phase = 'rest';
      this.wait = 0.5;
    }
  }

  private finish(host: ActivityHost, context: DriverContext, snow: CrowdSnowballs, me: Thrower): void {
    snow.crumble(me);
    me.fighting = false;
    this.phase = 'none';
    this.target = null;
    this.slot.release();
    this.cooldown = COMES_BACK_AFTER;
    host.rejoinGraph(context, 'full');
  }

  private laugh(context: DriverContext): void {
    if (this.sinceLaugh < LAUGH_GAP) return;
    this.sinceLaugh = 0;
    playLaugh(this.voice, laughVolumeAt(Math.hypot(context.position.x - context.playerPosition.x, context.position.z - context.playerPosition.z)));
  }
}

/** How many children may be in the fight at once. */
export const MAX_IN_SNOWBALL_FIGHT = 5;

/** Seconds a child looks surprised before she laughs, and how long she laughs before she does anything about it. */
const STARTLED = 0.4;
const LAUGHS_FOR = [0.8, 1.2] as const;
const LAUGH_GAP = 2.5;
/** Every so many seconds a child near a fight may join it, and how likely she then is to. */
const THINKS_EVERY = 0.8;
const JOINS = 0.5;
/** …but not again so soon after leaving one. */
const COMES_BACK_AFTER = 5;
/** A child within the first of her may come and join in; past the second she leaves off, metres. */
const JOINS_WITHIN = 20;
const LEAVES_PAST = 24;
/** She throws from between these, metres. */
const TOO_NEAR = 2.4;
const TOO_FAR = 8;
/** Seconds holding it before she throws, and after before the next. */
const AIMS_FOR = [0.3, 0.9] as const;
const RESTS_FOR = [0.5, 1.6] as const;
/** How often she throws the next one from somewhere else. */
const MOVES_ABOUT = 0.5;
/** How often she throws straight, and how wide the others go, metres. */
const HITS = 0.4;
const MISSES_BY = [0.8, 1.7] as const;
/** Places tried for snow before she gives it up. */
const TRIES = 4;
