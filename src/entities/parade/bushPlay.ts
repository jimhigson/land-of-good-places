/**
 * **Pets playing in the bushes** — Jim, 26 December 2026: *"Make certain pets
 * as appropriate play when their bushes by jumping in and out of them"*.
 *
 * Now and then, while she stands or potters near a bush, one of her pets that
 * is about its own business (`petWander.ts`) and is the sort to
 * ({@link jumpsInBushes}) runs over, jumps in, hides a moment, peeps out over
 * the leaves, and jumps out again on another side; a few times, then back to
 * her. A second one may join in and chase it through.
 *
 * It is always somewhere it could simply walk away from. Leaves are not solid:
 * what it stands on in the bush is ground beside the stem, proven clear for its
 * body and with a straight walk out, and every jump is swept through the air it
 * takes. So whatever ends the game (her walking off, a ride, a door, its own
 * boredom) needs no way out of a bush: it is dropped, and it walks.
 *
 * Nobody playing, it costs a countdown a frame, and a look for a bush every
 * {@link LOOK_SECONDS} once that has run out.
 */
import { Vector3 } from 'three';
import { TAU } from '../../core/mathUtils';
import { upFor } from '../../world/up';
import type { CrowdBody } from '../npc/crowdBody';
import type { Interest } from './interests';
import type { ParadeMember, Taken } from './ParadeMember';
import { choiceStream, jumpsInBushes } from './personality';
import { ASIDE_STEP, floorBeside, strollsTo, walksStraight } from './petFooting';
import type { Surroundings } from './petWander';

/** One bush: its middle, and how far its leaves reach from there, metres. */
export interface Bush {
  readonly x: number;
  readonly z: number;
  readonly leaves: number;
}

/** What it asks of the park. */
export interface BushesNear {
  /** Every bush with its middle within `reach` metres of `(x, z)`. */
  near(x: number, z: number, reach: number, out: Bush[]): void;
  /** Somebody small has jumped into the leaves at `feet` (`hard` 1), or is stirring in them (less). */
  stir(feet: Readonly<Vector3>, hard: number): void;
}

/** Seconds between games: at least, and up to this much more. The first comes sooner. */
const BETWEEN = 35;
const BETWEEN_MORE = 45;
const FIRST = 6;
const LOOK_SECONDS = 1;
/** A bush this near her, metres, and no further from the pet. */
const NEAR_HER = 8;
const NEAR_PET = 8;
/** She is this far from the bush, metres (a door, a ride's end, a good walk): the game is over. */
const GONE = 20;
/** Leaves reaching less than this hide nobody. */
const LEAVES_LEAST = 0.7;
const TIMES = 2;
const TIMES_MORE = 3;
const RUN_PACE = 4.5;
const RUN_LONGEST = 5;
/** How clear of the leaves it lands and takes off, metres. */
const BESIDE = 0.25;
/** How high it jumps, metres: the first that is clear. */
const JUMPS = [0.75, 1.1] as const;
const JUMP_SECONDS = 0.5;
const PEEP_HOP = 0.3;
/** How likely another joins in. */
const CHASED = 0.65;

type Phase = 'run' | 'ready' | 'in' | 'hidden' | 'out' | 'beside';

interface Playing {
  readonly member: ParadeMember;
  readonly choose: () => number;
  phase: Phase;
  wait: number;
  times: number;
  peeps: number;
  readonly spot: Vector3;
}

const _up = /* @__PURE__ */ new Vector3();
const _at = /* @__PURE__ */ new Vector3();
const _last = /* @__PURE__ */ new Vector3();
const _under = /* @__PURE__ */ new Vector3();
const _to = /* @__PURE__ */ new Vector3();

export class BushPlay {
  private readonly bushes: BushesNear;
  private readonly found: Bush[] = [];
  private bush: Bush | null = null;
  private readonly asThing = { id: 'bush', kind: 'flower' as const, at: { x: 0, y: 0, z: 0 }, radius: 1 };
  private readonly playing: Playing[] = [];
  private readonly choose = choiceStream('bushes');
  private nextIn = FIRST;
  /** Has somebody joined this game? Once only: two taking turns to fetch each other never go home. */
  private joined = false;
  /** For the instruments: how many games there have been, and jumps in and out. */
  games = 0;
  jumps = 0;

  constructor(bushes: BushesNear) {
    this.bushes = bushes;
  }

  /** Is this one playing? */
  has(member: ParadeMember): boolean {
    return this.playing.some((one) => one.member === member);
  }

  /** In the leaves, where nobody asks it to move over. */
  hiding(member: ParadeMember): boolean {
    return this.playing.some((one) => one.member === member && one.phase !== 'run' && one.phase !== 'beside');
  }

  /** Straight into a game, for whoever is showing one. */
  soon(): void {
    this.nextIn = 0;
  }

  /** Something else wants this one. */
  drop(member: ParadeMember): void {
    const at = this.playing.findIndex((one) => one.member === member);
    if (at < 0) return;
    this.playing.splice(at, 1);
    if (this.playing.length === 0) this.bush = null;
  }

  /** Everybody out of it: she is on a ride. */
  stop(): void {
    if (this.playing.length > 0) this.playing.length = 0;
    this.bush = null;
  }

  /** Once a frame, before anybody is aimed: begins a game when one is due. */
  update(dt: number, members: readonly ParadeMember[], around: Surroundings, taken: Taken): void {
    if (this.bush && Math.hypot(this.bush.x - around.her.x, this.bush.z - around.her.z) > GONE) this.stop();
    for (let i = this.playing.length - 1; i >= 0; i -= 1) {
      const { member } = this.playing[i]!;
      if (!member.about || !members.includes(member)) this.drop(member);
    }
    if (this.playing.length > 0) return;
    this.nextIn -= dt;
    if (this.nextIn > 0) return;
    this.nextIn = LOOK_SECONDS;
    if (around.onStage || around.journeying) return;
    const able = members.filter((member) => this.able(member));
    if (able.length === 0) return;
    this.found.length = 0;
    this.bushes.near(around.her.x, around.her.z, NEAR_HER, this.found);
    if (this.found.length === 0) return;
    const bush = this.found[Math.floor(this.choose() * this.found.length)]!;
    const member = able[Math.floor(this.choose() * able.length)]!;
    if (bush.leaves < LEAVES_LEAST || !this.join(member, bush, around, taken)) return;
    this.games += 1;
    this.joined = false;
    this.nextIn = BETWEEN + this.choose() * BETWEEN_MORE;
  }

  private able(member: ParadeMember): boolean {
    return jumpsInBushes(member.itemId) && member.atLeisure && !member.wander.inLine && !member.wander.coming && !this.has(member);
  }

  /** Has it run over to a side of the bush it can jump in from. False if there is none. */
  private join(member: ParadeMember, bush: Bush, around: Surroundings, taken: Taken): boolean {
    const body = member.walker;
    if (!body) return false;
    const { feet } = body;
    if (Math.hypot(bush.x - feet.x, bush.z - feet.z) > NEAR_PET) return false;
    const from = Math.atan2(feet.x - bush.x, feet.z - bush.z);
    const radius = body.shape.radius;
    for (const round of [0, 0.7, -0.7]) {
      const d = bush.leaves + radius + BESIDE;
      const x = bush.x + Math.sin(from + round) * d;
      const z = bush.z + Math.cos(from + round) * d;
      if (this.unfit(member, x, z, radius, around, taken) || !strollsTo(body, x, z, around.keepOff, _to)) continue;
      this.bush = bush;
      this.playing.push({ member, choose: choiceStream(`bush ${member.uid} ${this.games}`), phase: 'run', wait: RUN_LONGEST, times: TIMES + Math.floor(this.choose() * TIMES_MORE), peeps: 0, spot: _to.clone() });
      this.asThing.at = { x: bush.x, y: _to.y, z: bush.z };
      return true;
    }
    return false;
  }

  /** Nowhere to stand: her way in somewhere, water, or somebody going there. */
  private unfit(member: ParadeMember, x: number, z: number, radius: number, around: Surroundings, taken: Taken): boolean {
    if (around.keepClear?.(x, z, radius) || taken?.(member, x, z, radius)) return true;
    return around.nearby.some((thing: Interest) => thing.kind === 'water' && Math.hypot(thing.at.x - x, thing.at.z - z) < thing.radius + radius);
  }

  /** One frame of a game for one that is in it: where it is to be, in place of `ParadeMember.stroll`. */
  step(dt: number, member: ParadeMember, around: Surroundings, members: readonly ParadeMember[], taken: Taken): void {
    const one = this.playing.find((each) => each.member === member);
    const { bush } = this;
    const body = member.walker;
    if (!one || !bush || !body) return;
    if (member.leaping) return;
    one.wait -= dt;
    if (member.givingWay) {
      // Out of her way first, and then on with it, if that is not for long.
      if (one.wait <= 0) this.drop(member);
      return;
    }
    member.wander.settle(body.feet, 0.3);
    if (one.phase !== 'run' && one.phase !== 'hidden') member.wander.looking = this.asThing;
    member.goTo(one.spot, RUN_PACE);
    switch (one.phase) {
      case 'run':
        if (Math.hypot(one.spot.x - body.feet.x, one.spot.z - body.feet.z) < 0.3) {
          one.phase = 'ready';
          one.wait = 0.25 + 0.2 * one.choose();
        } else if (one.wait <= 0) this.over(one, around);
        return;
      case 'in':
        // Down among the leaves.
        this.bushes.stir(body.feet, 1);
        one.phase = 'hidden';
        one.wait = 1 + 1.4 * one.choose();
        one.peeps = one.choose() < 0.75 ? 1 : 0;
        if (!this.joined && this.playing.length === 1 && one.choose() < CHASED) this.chaser(members, around, taken);
        return;
      case 'hidden':
        if (one.peeps > 0 && one.wait < 0.75) {
          one.peeps -= 1;
          member.hop(0, PEEP_HOP);
          this.bushes.stir(body.feet, 0.4);
        }
        if (one.wait > 0) return;
        if (this.jumpOut(one, body, bush, around, taken)) {
          this.bushes.stir(body.feet, 0.7);
          one.phase = 'out';
        } else this.over(one, around);
        return;
      case 'out':
        one.times -= 1;
        one.phase = 'beside';
        one.wait = 0.4 + 0.8 * one.choose();
        return;
      default:
        if (one.wait > 0) return;
        if (one.times > 0 && this.jumpIn(one, body, bush, around, taken)) one.phase = 'in';
        // Somebody is in there: it waits its turn.
        else if (one.times > 0 && this.playing.length > 1) {
          one.phase = 'beside';
          one.times -= 1;
          one.wait = 0.8;
        } else this.over(one, around);
    }
  }

  private chaser(members: readonly ParadeMember[], around: Surroundings, taken: Taken): void {
    const { bush } = this;
    if (bush) this.joined = members.some((member) => this.able(member) && this.join(member, bush, around, taken));
  }

  /** Enough: back to her. */
  private over(one: Playing, around: Surroundings): void {
    const { member } = one;
    this.drop(member);
    const feet = member.root.position;
    member.wander.settle(feet, 0.2);
    if (Math.hypot(feet.x - around.her.x, feet.z - around.her.z) > 2.5) member.wander.coming = true;
  }

  /** Onto the ground by the stem, on the side it is on, or a little round. */
  private jumpIn(one: Playing, body: CrowdBody, bush: Bush, around: Surroundings, taken: Taken): boolean {
    const from = Math.atan2(body.feet.x - bush.x, body.feet.z - bush.z);
    const { radius } = body.shape;
    for (const d of [radius + 0.1, radius + 0.25, radius + 0.4]) {
      if (d > bush.leaves) break;
      for (const round of [0, 0.6, -0.6]) {
        if (this.jump(one, body, bush.x + Math.sin(from + round) * d, bush.z + Math.cos(from + round) * d, around, taken, true)) return true;
      }
    }
    return false;
  }

  /** Out on another side: the far one first choice, then nearer round, then where it came in. */
  private jumpOut(one: Playing, body: CrowdBody, bush: Bush, around: Surroundings, taken: Taken): boolean {
    const from = Math.atan2(body.feet.x - bush.x, body.feet.z - bush.z);
    const first = from + (0.25 + 0.5 * one.choose()) * TAU;
    for (let i = 0; i < 8; i += 1) {
      const way = first + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * (TAU / 8);
      const d = bush.leaves + body.shape.radius + BESIDE + 0.4 * one.choose();
      if (this.jump(one, body, bush.x + Math.sin(way) * d, bush.z + Math.cos(way) * d, around, taken, false)) return true;
    }
    return false;
  }

  /** The jump itself, if its body fits where it lands and through all the air between. */
  private jump(one: Playing, body: CrowdBody, x: number, z: number, around: Surroundings, taken: Taken, walkOut: boolean): boolean {
    const { radius } = body.shape;
    if (this.unfit(one.member, x, z, radius, around, taken)) return false;
    const floor = floorBeside(body, x, z);
    if (!floor || around.keepOff?.(floor.x, floor.y, floor.z, radius)) return false;
    if (!body.physics.standsClear(body.shape, floor.x, floor.y, floor.z, { exclude: body.body.collider })) return false;
    // Whatever happens next, it can walk back out of the bush the way it came.
    if (walkOut && !walksStraight(body, floor)) return false;
    const high = JUMPS.find((height) => clearJump(body, floor, height, around));
    if (high === undefined) return false;
    one.spot.set(floor.x, floor.y, floor.z);
    one.member.jumpTo(one.spot, high, JUMP_SECONDS);
    this.jumps += 1;
    return true;
  }
}

/** Where it is `t` (0 to 1) through a jump `high` metres up from `from` to `to`, `up` being the way up there. */
export function jumpAt(from: Readonly<Vector3>, to: Readonly<{ x: number; y: number; z: number }>, up: Readonly<Vector3>, high: number, t: number, out: Vector3): Vector3 {
  const across = 2 * t - 1;
  return out
    .copy(from)
    .lerp(to as Vector3, t)
    .addScaledVector(up, high * (1 - across * across));
}

/** Its body carried along the whole of that jump meets nothing solid, and never crosses ground it must keep off. */
function clearJump(body: CrowdBody, to: { x: number; y: number; z: number }, high: number, around: Surroundings): boolean {
  const { feet, physics } = body;
  const { radius } = body.shape;
  const up = upFor(feet.x, feet.y, feet.z, _up);
  const lift = radius + ASIDE_STEP * 0.5;
  const asking = { exclude: body.body.collider, people: false };
  _last.copy(feet).addScaledVector(up, lift);
  for (let i = 1; i <= 6; i += 1) {
    jumpAt(feet, to, up, high, i / 6, _at);
    _under.copy(feet).lerp(to as Vector3, i / 6);
    if (around.keepOff?.(_under.x, _under.y, _under.z, radius)) return false;
    _at.addScaledVector(up, lift);
    if (!physics.sweepClear(radius, _last.x, _last.y, _last.z, _at.x, _at.y, _at.z, asking)) return false;
    _last.copy(_at);
  }
  return true;
}
