import type { Vector3 } from 'three';
import type { Rng } from '../../../core/mathUtils';
import type { Physics } from '../../../physics/Physics';
import type { ParkBoundary } from '../../../world/boundary';
import type { NavGrid } from '../../../world/NavGrid';
import { SPACE_GARDEN, spaceAt } from '../../../world/spaces';
import { heightAlongUp } from '../../../world/up';
import type { Attraction } from '../attractions';
import type { RoutePlanner } from '../journey';
import type { NpcCharacter } from '../NpcCharacter';
import type { AirMap } from './airMap';
import { APART, Outing } from './outing';

/**
 * **Every outing in the park** ({@link Outing}): who sets off with whom, and
 * when. Stepped once a frame by `NpcSystem`, before the children are.
 *
 * A child asks for nothing: the park notices two or three who are near each
 * other with nothing else to do, and sends them somewhere together. The ones
 * with jet packs set off by air whenever it is far enough to be worth it —
 * together if the other one is free too, who comes to her first if she is not
 * near.
 */

/** Further than this, metres, a child with a jet pack flies there. */
const WORTH_FLYING = 14;
/** One child in so many may be out for a walk with somebody at a time, in twos and threes. */
const WALKS_TOGETHER = 0.34;
/** How often two are looked for, seconds, and how near each other they are, metres. */
const LOOKS_EVERY = 1.5;
const NEAR_EACH_OTHER = 9;
/** How often it is three. */
const THREE = 0.2;
/** How long somebody has had enough of company for, seconds. */
const RESTS_FOR = [8, 30] as const;
/** How often one with a jet pack asks another along, and how long she waits for her, seconds. */
const ASKS_ALONG = 0.75;
const WAITS_FOR_HER = 20;
/** Seconds on the ground between one flight and the next. */
const BETWEEN_FLIGHTS = [1, 4] as const;
/** After a flight that could not be, seconds. */
const WALKS_INSTEAD = 15;
/** Cells of the park's air looked at in a frame, at the most (`AirMap.beginFrame`). */
const AIR_A_FRAME = 40;
/** Somebody this far from the line down, metres, is not under her. */
const UNDER = 1.35;
/** …and this far below her at most: any further, and there is time. */
const UNDER_BY = 5;

/** What an outing asks of the park. */
export interface OutingWorld {
  readonly physics: Physics;
  readonly boundary: ParkBoundary;
  readonly planner: RoutePlanner;
  readonly grid: NavGrid;
  readonly air: AirMap | null;
  /** As high as anybody flies, metres over the ground. */
  readonly ceiling: number;
  readonly waitsFor: number;
  /** Every outing now in the air, the longest up first. */
  readonly aloft: readonly Outing[];
  /** The feet of the player in the park nearest `near` (player one, where none is given), if any is out there. */
  player(near?: Readonly<Vector3>): Readonly<Vector3> | null;
  elsewhere(child: NpcCharacter): boolean;
  /** Too near to be worth going by air. */
  nearerOnFoot(from: Readonly<Vector3>, goal: { readonly x: number; readonly z: number }): boolean;
  /** Is anybody but `them` below her, where she is coming down? */
  somebodyUnder(child: NpcCharacter, them: readonly NpcCharacter[]): boolean;
}

/** What the outings need to know of one child. */
export interface Outgoer {
  readonly character: NpcCharacter;
  readonly jetpack: boolean;
  /** Nothing else is going on: she is on her feet in the park, wandering. */
  free(): boolean;
  /** Where she is going of her own accord, if she has decided. */
  heading(): Attraction | null;
  /** …and where that takes her next: the door, if it is indoors. */
  aim(): { readonly x: number; readonly z: number; readonly y: number } | null;
  set(outing: Outing | null): void;
}

export interface OutingsOptions {
  readonly physics: Physics;
  readonly boundary: ParkBoundary;
  readonly planner: RoutePlanner;
  readonly grid: NavGrid;
  readonly rng: Rng;
  readonly ceiling: number;
  readonly children: readonly Outgoer[];
  /** Everybody she might come down on. */
  readonly everybody: readonly NpcCharacter[];
  player(near?: Readonly<Vector3>): Readonly<Vector3> | null;
  elsewhere(child: NpcCharacter): boolean;
}

export class Outings implements OutingWorld {
  readonly physics: Physics;
  readonly boundary: ParkBoundary;
  readonly planner: RoutePlanner;
  readonly grid: NavGrid;
  readonly ceiling: number;
  readonly waitsFor = WAITS_FOR_HER;
  air: AirMap | null = null;
  readonly aloft: Outing[] = [];
  /** All of them under way. */
  readonly all: Outing[] = [];

  private readonly options: OutingsOptions;
  private readonly rng: Rng;
  private looksIn = LOOKS_EVERY;
  /** Seconds until each child would go out with somebody again, or fly again, by her place in the list. */
  private readonly rests: Float32Array;

  constructor(options: OutingsOptions) {
    this.options = options;
    this.physics = options.physics;
    this.boundary = options.boundary;
    this.planner = options.planner;
    this.grid = options.grid;
    this.ceiling = options.ceiling;
    this.rng = options.rng;
    this.rests = new Float32Array(options.children.length);
  }

  player(near?: Readonly<Vector3>): Readonly<Vector3> | null {
    return this.options.player(near);
  }

  elsewhere(child: NpcCharacter): boolean {
    return this.options.elsewhere(child);
  }

  nearerOnFoot(from: Readonly<Vector3>, goal: { readonly x: number; readonly z: number }): boolean {
    return Math.hypot(goal.x - from.x, goal.z - from.z) < WORTH_FLYING;
  }

  somebodyUnder(child: NpcCharacter, them: readonly NpcCharacter[]): boolean {
    const her = this.player(child.position);
    if (her && under(child.position, her)) return true;
    for (const other of this.options.everybody) {
      if (other !== child && !them.includes(other) && under(child.position, other.position)) return true;
    }
    return false;
  }

  update(dt: number): void {
    this.air?.beginFrame(AIR_A_FRAME);
    for (let i = 0; i < this.rests.length; i += 1) this.rests[i]! -= dt;
    for (let i = this.all.length - 1; i >= 0; i -= 1) {
      const outing = this.all[i]!;
      outing.update(dt);
      const up = this.aloft.indexOf(outing);
      if (outing.aloft && up < 0) this.aloft.push(outing);
      if (!outing.aloft && up >= 0) this.aloft.splice(up, 1);
      if (outing.phase !== 'over') continue;
      this.all.splice(i, 1);
      outing.then?.();
    }
    this.sendFlyers();
    this.looksIn -= dt;
    if (this.looksIn > 0) return;
    this.looksIn = LOOKS_EVERY;
    this.sendWalkers();
  }

  /** Children out together on foot now. */
  get walkingTogether(): number {
    let many = 0;
    for (const outing of this.all) if (!outing.byAir) many += outing.members.length;
    return many;
  }

  /** `outing` is over for `child`: she is on her own again, for a while. */
  over(outing: Outing, child: Outgoer): void {
    const i = this.options.children.indexOf(child);
    if (i >= 0) this.rests[i] = outing.byAir ? (outing.flew ? this.rng.range(...BETWEEN_FLIGHTS) : WALKS_INSTEAD) : this.rng.range(...RESTS_FOR);
  }

  /** These set off for `goal` together, now. */
  begin(who: readonly Outgoer[], goal: Attraction, byAir: boolean, roundTrip = false): Outing {
    const outing = new Outing(this, who.map((one) => one.character), goal, byAir, this.rng, roundTrip);
    for (const one of who) one.set(outing);
    this.all.push(outing);
    return outing;
  }

  /** Every child who may go on one, and what she wears. */
  get children(): readonly Outgoer[] {
    return this.options.children;
  }

  /** Whoever wears a jet pack, has somewhere to go, and has been on the ground long enough. */
  private sendFlyers(): void {
    if (!this.air) return;
    const { children } = this.options;
    for (let i = 0; i < children.length; i += 1) {
      const one = children[i]!;
      if (!one.jetpack || this.rests[i]! > 0 || !one.free()) continue;
      const aim = one.aim();
      const heading = one.heading();
      if (!aim || !heading || Math.hypot(aim.x - one.character.position.x, aim.z - one.character.position.z) < WORTH_FLYING) continue;
      const goal = outdoors(heading, aim);
      const other = heading.space === SPACE_GARDEN && this.rng.chance(ASKS_ALONG) ? this.anotherFlyer(one) : null;
      if (!other) {
        this.begin([one], goal, true);
        continue;
      }
      const theirs = this.all.find((outing) => outing.members.includes(other.character));
      if (theirs) {
        // She is up already: off after her, to go on together from where she comes down.
        this.flyTo(one, other, theirs, theirs.goal, goal);
        continue;
      }
      if (this.canWalkTo(one.character, other.character)) {
        this.begin([one, other], goal, true);
        continue;
      }
      // She waits, and the other flies to her.
      const { x, y, z } = one.character.position;
      this.flyTo(other, one, this.begin([one], goal, true), { ...goal, id: 'jetpack:friend', x, y, z }, goal);
    }
  }

  /** `coming` flies to `there`, where `friend`, on her own outing `hers`, waits for her; then they are both off to `goal`. */
  private flyTo(coming: Outgoer, friend: Outgoer, hers: Outing, there: Attraction, goal: Attraction): void {
    const flight = this.begin([coming], there, true);
    flight.comingTo = hers;
    hers.waitFor(flight);
    flight.then = () => {
      if (hers.phase !== 'waiting' || !flight.reachedHer || this.elsewhere(coming.character) || this.elsewhere(friend.character)) return;
      hers.join(coming.character, goal);
      coming.set(hers);
    };
  }

  /** Another with a jet pack: free, or flying by herself with nobody on the way to her. */
  private anotherFlyer(one: Outgoer): Outgoer | null {
    const { children } = this.options;
    for (let i = 0; i < children.length; i += 1) {
      const other = children[i]!;
      if (other === one || !other.jetpack) continue;
      const hers = this.all.find((outing) => outing.members.includes(other.character));
      if (hers ? hers.aloft && hers.members.length === 1 && !hers.expecting && !hers.comingTo : other.free()) return other;
    }
    return null;
  }

  /** Two, now and then three, who are near each other. */
  private sendWalkers(): void {
    const { children } = this.options;
    if (this.walkingTogether + 2 > children.length * WALKS_TOGETHER) return;
    const from = this.rng.int(0, children.length - 1);
    for (let k = 0; k < children.length; k += 1) {
      const i = (from + k) % children.length;
      const one = children[i]!;
      if (!this.wouldWalk(one, i)) continue;
      const with_: Outgoer[] = [one];
      const most = this.rng.chance(THREE) ? 3 : 2;
      for (let j = 0; j < children.length && with_.length < most; j += 1) {
        const other = children[(i + j) % children.length]!;
        if (other === one || !this.wouldWalk(other, (i + j) % children.length) || !this.canWalkTo(one.character, other.character)) continue;
        with_.push(other);
      }
      if (with_.length < 2) continue;
      // Where the first was off to, if that is far enough, and the others go with her; else somewhere they fancy.
      const heading = one.heading();
      const aim = one.aim();
      if (heading && aim && !this.nearerOnFoot(one.character.position, aim)) {
        this.begin(with_, outdoors(heading, aim), false).guide = one.character;
        return;
      }
      const goals = this.planner.destinationsIn(SPACE_GARDEN).filter((a) => a.space === SPACE_GARDEN && !this.nearerOnFoot(one.character.position, a));
      if (goals.length === 0) return;
      this.begin(with_, goals[this.rng.int(0, goals.length - 1)]!, false);
      return;
    }
  }

  private wouldWalk(one: Outgoer, index: number): boolean {
    return !one.jetpack && this.rests[index]! <= 0 && one.free();
  }

  /** Near, with open ground all the way between them. */
  private canWalkTo(one: NpcCharacter, other: NpcCharacter): boolean {
    const a = one.position;
    const b = other.position;
    const away = Math.hypot(b.x - a.x, b.z - a.z);
    if (away > NEAR_EACH_OTHER || spaceAt(b.x, b.z) !== spaceAt(a.x, a.z)) return false;
    let y = a.y;
    const steps = Math.ceil(away / (APART / 3));
    for (let i = 1; i < steps; i += 1) {
      const x = a.x + ((b.x - a.x) * i) / steps;
      const z = a.z + ((b.z - a.z) * i) / steps;
      y = this.grid.floorNear(x, z, y);
      if (!this.grid.isOpenAt(x, z, y)) return false;
    }
    return true;
  }
}

/** Where a trip to `heading` takes her next, out of doors: the castle's own door, for a shop inside it. */
function outdoors(heading: Attraction, aim: { readonly x: number; readonly y: number; readonly z: number }): Attraction {
  return heading.space === SPACE_GARDEN ? heading : { ...heading, x: aim.x, y: aim.y, z: aim.z, space: SPACE_GARDEN };
}

function under(above: Readonly<Vector3>, below: Readonly<Vector3>): boolean {
  const fall = heightAlongUp(above.x, above.y, above.z) - heightAlongUp(below.x, below.y, below.z);
  if (fall < 0.2 || fall > UNDER_BY) return false;
  return above.distanceToSquared(below) - fall * fall < UNDER * UNDER;
}
