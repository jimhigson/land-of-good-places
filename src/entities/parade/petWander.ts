/**
 * **A pet's own mind**: whether it is in her line or off about its own
 * business, and what that business is — Jim, 25 Dec 2026 (#1057): *"they
 * should walk around, look at things … they should only fall into a line
 * behind the player when the player is actually walking a distance that is more
 * than a little bit, otherwise they should wander as they please here and
 * there, but not go more than maybe 10 metres from the player"*.
 *
 * Wandering is the ordinary state. It strolls to a spot near her or up to
 * something worth looking at (`interests.ts`), stops, looks at it, perhaps
 * hops, and goes on to the next. How far, how often, how long and what at are
 * its {@link Personality}. Its body is `ParadeMember`'s: this only says where
 * it would like to be and what it is looking at.
 */
import { Vector3 } from 'three';
import { TAU } from '../../core/mathUtils';
import { PLAYER_RADIUS } from '../../core/constants';
import { upFor } from '../../world/up';
import type { CrowdBody } from '../npc/crowdBody';
import { HerWay, type WayPoint } from './herWay';
import type { Interest } from './interests';
import { segmentDistance, strollsTo } from './petFooting';
import { choiceStream, personalityOf, type Personality } from './personality';

/** Clear air it keeps between its body and hers when it picks a spot or walks by, metres. */
const CLEAR_OF_HER = 0.35;
/** The longest stroll in one go, metres: further than that it goes in stages. */
const STROLL_MOST = 6;
/** …and the shortest worth taking. */
const STROLL_LEAST = 0.7;
/** Now and then it goes further than it usually does: how often, and how many times as far. */
const FURTHER_SHARE = 0.12;
const FURTHER = 1.4;
/** Past this many times as far as it usually goes (and {@link LEASH_LEAST} metres), it comes back to her; to this much of it. */
const LEASH = 1.3;
const LEASH_LEAST = 5;
const BACK_TO = 0.6;
/** She is off somewhere, not pottering, once she has walked this far, metres: a pet as far off as it goes runs after her. */
const LEFT_BEHIND_AFTER = 4;
/** How well clear of a scene's floor it stops and walks, metres: a brush from another pet does not put it on. */
export const OFF_STAGE_BY = 0.3;
/** How fast it gets off a scene's floor, metres a second. */
const OFF_STAGE_PACE = 3.5;
/** …and how far from her it may go to be off it, metres, however little it roams. */
const OFF_STAGE_MOST = 8;
/** Having found nowhere to go this many times running, it stays put a while, seconds. */
const TRIES = 8;
const NOWHERE_REST = 1;
/** The things it looked at last, which it leaves alone for now. */
const REMEMBERED = 4;
/** Something it is in line past is worth leaving the line for within this, metres. */
const STRAY_REACH = 4.5;
/** How often it considers it, seconds. */
const STRAY_ASK = 5;
/** How far a thing that moves may get from where the pet is looking from before it loses interest, metres. */
const LOST_INTEREST = 5;

const _spotOnWay: WayPoint = { along: 0, off: 0, side: 1 };
const _feet = /* @__PURE__ */ new Vector3();
const _up = /* @__PURE__ */ new Vector3();
const _to = /* @__PURE__ */ new Vector3();

/** What is round it this frame, from the parade. One object, refilled. */
export interface Surroundings {
  /** Where she is, and the way she is about to walk or is facing. */
  her: Readonly<Vector3>;
  way: HerWay;
  /** How long she has stood still, seconds, and how far she has walked since she last did, metres. */
  stillFor: number;
  walked: number;
  /** Her, to look at. */
  herself: Interest;
  /** What there is to look at near her. */
  nearby: readonly Interest[];
  /** Ground it may not go on, and spots it may not stop on: see `Parade`. */
  keepOff: ((x: number, y: number, z: number, radius: number) => boolean) | null;
  keepClear: ((x: number, z: number, radius: number) => boolean) | null;
  /** On a long tapped journey, the world running fast (`tapDash.ts`), until she next stands: nobody strays from her line. */
  journeying: boolean;
  /** On a scene's own floor ({@link Parade.keepOffStage}), or `null` with none on. */
  onStage: ((x: number, z: number, radius: number) => boolean) | null;
  /** How many times anybody has fallen in: counts up. */
  fallenIn: number;
  /** This one's turn to look for somewhere to go: one pet a frame, so eight never all think at once. One on a scene's floor does not wait for it. */
  turn: boolean;
}

export class PetWander {
  readonly personality: Personality;
  /** In her line, or going about its own business. */
  inLine = true;
  /** Which of them fell in when: the line forms in that order, whoever is there first right behind her. */
  fellIn = 0;
  /** Too far from her: on its way back. */
  coming = false;
  /** Where it is strolling to, or resting. */
  readonly spot = new Vector3();
  state: 'rest' | 'walk' = 'rest';
  /** What it has stopped to look at. */
  looking: Interest | null = null;
  /** A little hop to give, once: taken by `ParadeMember`. */
  hopDue = false;
  /** How fast it is strolling this time, metres a second. */
  pace: number;
  /** For the instruments: how many things it has stopped to look at. */
  looks = 0;

  private readonly uid: string;
  /** Her, as something to look at: from the parade's list. */
  private herself: Interest | null = null;
  private readonly choose: () => number;
  private wait = 0;
  private going: Interest | null = null;
  private tries = 0;
  private joinAt = 0;
  private strayIn = STRAY_ASK;
  private readonly lately: string[] = [];

  constructor(uid: string, itemId: string) {
    this.uid = uid;
    this.personality = personalityOf(itemId);
    this.pace = this.personality.pace;
    this.choose = choiceStream(`${itemId} ${uid}`);
    this.joinAt = this.personality.joinAfter;
  }

  /** How far from her it may be, while she stands, before it comes back, metres. */
  get leash(): number {
    return Math.max(LEASH_LEAST, this.personality.roams * LEASH);
  }

  /**
   * **In her line or not**, asked once a frame. It falls in once she has
   * really walked — {@link Personality.joinAfter} metres from where she last
   * stood — if it feels like it, and thinks again further on if not. It drops
   * out when she has stood a moment, or to look at something by the way.
   */
  follows(dt: number, feet: Readonly<Vector3>, around: Surroundings): boolean {
    this.herself ??= around.herself;
    const p = this.personality;
    const away = Math.hypot(feet.x - around.her.x, feet.z - around.her.z);
    const { leash } = this;
    if (around.onStage) {
      if (this.inLine) this.leaveLine(feet, 0);
      this.coming = false;
      return false;
    }
    if (around.walked < 0.5) this.joinAt = p.joinAfter * (0.85 + 0.3 * this.choose());
    if (this.inLine) {
      this.coming = false;
      if (around.stillFor > p.lingers) this.leaveLine(feet, 0.2 + this.choose() * 1.2);
      else if (around.stillFor === 0 && !around.journeying && away < p.roams) {
        this.strayIn -= dt;
        if (this.strayIn <= 0) {
          this.strayIn = STRAY_ASK * (0.6 + 0.8 * this.choose());
          if (this.choose() < p.strays) this.strayTo(feet, around);
        }
      }
      return this.inLine;
    }
    // Left behind by a walk, however it feels: it runs to catch her up.
    const left = around.walked > LEFT_BEHIND_AFTER && away > Math.max(LEASH_LEAST, p.roams);
    if (around.stillFor === 0 && (left || around.walked >= this.joinAt)) {
      if (left || this.choose() < p.joins) {
        this.inLine = true;
        this.fellIn = ++around.fallenIn;
        this.strayIn = STRAY_ASK;
        this.looking = null;
        this.coming = false;
        return true;
      }
      this.joinAt = around.walked + p.joinAfter * (0.4 + 0.5 * this.choose());
    }
    if (this.coming) {
      if (away < Math.max(2.5, p.roams * BACK_TO)) this.settle(feet, this.choose());
    } else if (away > leash) {
      this.coming = true;
      this.looking = null;
    }
    return false;
  }

  /** Put down behind her with the rest: in line until she has stood a while. */
  formUp(): void {
    this.inLine = true;
    this.fellIn = 0;
    this.coming = false;
    this.looking = null;
    this.going = null;
  }

  /** Stops where it stands, for `wait` seconds. */
  settle(feet: Readonly<Vector3>, wait: number): void {
    this.state = 'rest';
    this.coming = false;
    this.spot.copy(feet);
    this.wait = wait;
    this.looking = null;
    this.going = null;
  }

  /** Stops here for `wait` seconds and looks at her. */
  attend(feet: Readonly<Vector3>, wait: number): void {
    this.settle(feet, wait);
    this.looking = this.herself;
  }

  private leaveLine(feet: Readonly<Vector3>, wait: number): void {
    this.inLine = false;
    this.settle(feet, wait);
  }

  /** Out of her line to look at something it likes that it is passing, if there is anything. */
  private strayTo(feet: Readonly<Vector3>, around: Surroundings): void {
    const thing = this.pickThing(feet, around.nearby, STRAY_REACH);
    if (!thing) return;
    this.leaveLine(feet, 0);
    this.going = thing;
    this.joinAt = around.walked + this.personality.joinAfter * 0.6;
  }

  /** One frame of its own business: {@link spot} is where to be, {@link looking} what to face. */
  stroll(dt: number, body: CrowdBody, around: Surroundings, taken: (x: number, z: number, radius: number) => boolean): void {
    const feet = body.feet;
    this.wait -= dt;
    const radius = body.body.shape.radius;
    // On a scene's floor: off it, now, and no dawdling about where.
    const intrudes = around.onStage?.(feet.x, feet.z, radius) ?? false;
    if (intrudes) {
      if (this.state === 'rest' || around.onStage!(this.spot.x, this.spot.z, radius)) {
        this.state = 'rest';
        this.wait = 0;
        this.tries = 0;
      }
      // Already on its way off it: no strolling either.
      this.pace = Math.max(this.pace, OFF_STAGE_PACE);
      this.going = null;
      this.looking = null;
    } else if (around.onStage && this.state === 'walk' && this.crosses(around.onStage, feet, this.spot.x, this.spot.z, radius)) {
      // Off it now, by another way than it set out for, and what is left of
      // that walk goes back over it: somewhere else, from here.
      this.settle(feet, 0);
    }
    if (this.state === 'walk') {
      if (Math.hypot(this.spot.x - feet.x, this.spot.z - feet.z) > 0.18 && this.wait > 0) return;
      this.arrive(feet);
      return;
    }
    if (this.looking && Math.hypot(this.looking.at.x - feet.x, this.looking.at.z - feet.z) > LOST_INTEREST + this.looking.radius) {
      this.looking = null;
      this.wait = Math.min(this.wait, 0.3);
    }
    if (this.wait > 0 || !(around.turn || intrudes)) return;
    if (this.pickSpot(body, around, taken)) {
      this.tries = 0;
      this.state = 'walk';
      this.looking = null;
      this.pace = intrudes ? OFF_STAGE_PACE : this.personality.pace * (0.85 + 0.3 * this.choose());
      // As long as the walk should take and half as long again: held up, it stops where it is.
      this.wait = 1 + (1.5 * Math.hypot(this.spot.x - feet.x, this.spot.z - feet.z)) / this.pace;
      return;
    }
    // Something else next time: the thing it could not get to is let be.
    if (this.going) this.remember(this.going.id);
    this.going = null;
    this.tries += 1;
    if (this.tries >= TRIES) {
      this.tries = 0;
      this.wait = NOWHERE_REST;
    }
  }

  private arrive(feet: Readonly<Vector3>): void {
    const p = this.personality;
    this.state = 'rest';
    this.spot.copy(feet);
    const thing = this.going;
    // As near as it could be in one stroll, and not there yet: on again.
    if (thing && Math.hypot(thing.at.x - feet.x, thing.at.z - feet.z) > thing.radius + 2.5) {
      this.wait = 0.15 + 0.3 * this.choose();
      return;
    }
    this.going = null;
    this.looking = thing;
    this.wait = p.stays + this.choose() * p.staysMore;
    if (thing) {
      this.looks += 1;
      if (p.loves?.kind === thing.kind) this.wait *= p.loves.longer;
      this.remember(thing.id);
      this.hopDue = this.choose() < p.hops;
    } else this.wait *= 0.6;
  }

  private remember(id: string): void {
    this.lately.push(id);
    if (this.lately.length > REMEMBERED) this.lately.shift();
  }

  /** Something to look at within `reach` of it, the likelier the more it likes that kind of thing and the nearer it is. */
  private pickThing(feet: Readonly<Vector3>, nearby: readonly Interest[], reach: number): Interest | null {
    let total = 0;
    let picked: Interest | null = null;
    // Not on another floor, nor up a bank: measured up its own up.
    const up = upFor(feet.x, feet.y, feet.z, _up);
    for (const thing of nearby) {
      const far = Math.hypot(thing.at.x - feet.x, thing.at.z - feet.z) - thing.radius;
      if (far > reach || Math.abs(_to.subVectors(thing.at, feet).dot(up)) > 1 + 0.6 * far || thing.id.endsWith(this.uid) || this.lately.includes(thing.id)) continue;
      const weight = this.personality.likes[thing.kind] / (2 + Math.max(0, far));
      total += weight;
      if (this.choose() * total < weight) picked = thing;
    }
    return picked;
  }

  /** Would a straight walk to `(x, z)` go onto a scene's floor? One that starts on it may walk off it, and not back on: it is an L, and across its notch is no way off. */
  private crosses(onStage: (x: number, z: number, radius: number) => boolean, feet: Readonly<Vector3>, x: number, z: number, radius: number): boolean {
    const steps = Math.ceil((2 * Math.hypot(x - feet.x, z - feet.z)) / radius);
    let off = !onStage(feet.x, feet.z, radius);
    for (let i = 1; i < steps; i += 1) {
      const on = onStage(feet.x + ((x - feet.x) * i) / steps, feet.z + ((z - feet.z) * i) / steps, radius);
      if (on && off) return true;
      off ||= !on;
    }
    return false;
  }

  /** The next spot to stroll to, into {@link spot}: one try, one answer from the physics. */
  private pickSpot(body: CrowdBody, around: Surroundings, taken: (x: number, z: number, radius: number) => boolean): boolean {
    const p = this.personality;
    const feet = body.feet;
    const { her, way } = around;
    const radius = body.body.shape.radius;
    const nearest = PLAYER_RADIUS + radius + CLEAR_OF_HER;
    const furthest = Math.max(nearest + 0.8, around.onStage ? OFF_STAGE_MOST : 0, p.roams * (this.choose() < FURTHER_SHARE ? FURTHER : 1));
    if (around.onStage?.(feet.x, feet.z, radius)) {
      // Off a scene's floor: anywhere round it that is not on it.
    } else if (!this.going && this.choose() < p.curious) this.going = this.pickThing(feet, around.nearby, furthest + 3);
    let x: number;
    let z: number;
    if (this.going) {
      // On its own side of the thing, a little to one side or the other, clear of it.
      const { at, radius: reach } = this.going;
      const from = Math.atan2(feet.x - at.x, feet.z - at.z) + (this.choose() - 0.5) * 1.8;
      const stand = reach + radius + 0.2 + this.choose() * 0.7;
      x = at.x + Math.sin(from) * stand;
      z = at.z + Math.cos(from) * stand;
    } else {
      const a = this.choose() * TAU;
      const d = nearest + Math.sqrt(this.choose()) * (furthest - nearest);
      x = her.x + Math.sin(a) * d;
      z = her.z + Math.cos(a) * d;
    }
    const far = Math.hypot(x - feet.x, z - feet.z);
    if (far > STROLL_MOST) {
      x = feet.x + ((x - feet.x) * STROLL_MOST) / far;
      z = feet.z + ((z - feet.z) * STROLL_MOST) / far;
    }
    // Already there: it only turns to look.
    if (this.going && far < STROLL_LEAST) {
      x = feet.x;
      z = feet.z;
    } else if (far < STROLL_LEAST) return false;
    const fromHer = Math.hypot(x - her.x, z - her.z);
    const now = Math.hypot(feet.x - her.x, feet.z - her.z);
    if (fromHer < nearest || (fromHer > furthest && fromHer > now)) return false;
    // Never to stand in the space in front of her, nor past her too close to miss.
    if (way.blocks(x, z, radius, _spotOnWay)) return false;
    if (segmentDistance(her.x, her.z, feet.x, feet.z, x, z) < Math.min(now, nearest) - 0.05) return false;
    if (around.keepClear?.(x, z, radius) || taken(x, z, radius)) return false;
    if (around.onStage) {
      const by = around.onStage(feet.x, feet.z, radius + OFF_STAGE_BY) ? radius : radius + OFF_STAGE_BY;
      if (this.crosses(around.onStage, feet, x, z, by)) return false;
    }
    if (!strollsTo(body, x, z, around.keepOff, _feet)) return false;
    if (!body.physics.standsClear(body.shape, _feet.x, _feet.y, _feet.z, { exclude: body.body.collider })) return false;
    this.spot.copy(_feet);
    return true;
  }
}
