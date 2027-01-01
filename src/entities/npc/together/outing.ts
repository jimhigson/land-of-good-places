import { Vector3 } from 'three';
import { CHILD_FOOTPRINT } from '../../../art/models/kid';
import { clamp, clamp01, damp, type Rng } from '../../../core/mathUtils';
import { SPACE_GARDEN } from '../../../world/spaces';
import { altitudeAt, liftFromGround, terrainHeight } from '../../../world/terrain';
import { parkPointOfWorld, worldOf } from '../../../world/geo/parkPoint';
import { upFor } from '../../../world/up';
import { outdoorAttraction, type Attraction } from '../attractions';
import type { CharacterIntent } from '../driver';
import { Journey } from '../journey';
import { NPC_FLY_SPEED, NPC_WALK_SPEED, type NpcCharacter } from '../NpcCharacter';
import { FlightPath, type FlightPoint } from './flightPath';
import { OpenSky } from './openSky';
import type { OutingWorld } from './outings';

/**
 * **An outing: children going somewhere together** — side by side on foot, or
 * side by side in the air (Jim, 30 Dec 2026: *"make the NPCs walk together,
 * side by side sometimes, and also fly together in their jet packs"*). A child
 * flying by herself is an outing of one: there is one way of flying, and one
 * way of keeping together, and this is both.
 *
 * What moves is **a point**, along the way they are going: on foot, a
 * {@link Journey} steers it as it would steer one child; in the air, it runs
 * along a {@link FlightPath}. Each of them has a place beside it, an even
 * distance apart, and makes for that ({@link steer}). Where there is no room
 * abreast — a gap, a narrow path, a tree beside the way — the line they stand
 * in turns until it is single file, along the way the point has come, and
 * turns back when there is. And the point waits for whoever is behind.
 *
 * Nobody is placed: every one of them walks or flies her own solid body, and
 * is stopped by whatever stops anybody.
 */

/** How far apart two of them keep, metres: room for both heads, and past the crowd's own stepping aside. */
export const APART = CHILD_FOOTPRINT + 0.1;
/** Metres between the spots kept of the way the point has come, and how many. */
const TRAIL_STEP = 0.3;
const TRAIL = 32;
/** How quickly the line turns between abreast and single file, radians a second. */
const FILES_AT = 2.2;
/** How often room abreast is looked for, seconds, and how far ahead of them, seconds of the way. */
const LOOKS_EVERY = 0.12;
const LOOKS_AHEAD = [0.15, 0.6, 1.1] as const;
/** How far over to one side they will all move for room abreast, metres, nearest first; how quickly; and how far off the paving a foot may be. */
const MOVES_OVER = [0, 0.5, -0.5, 1, -1, 1.5, -1.5] as const;
const MOVES_OVER_AT = 0.9;
const VERGE = 0.35;
/** The point slows for somebody this far off her place, metres, and has stopped by the second: on foot, and in the air. */
const WAITS_ON_FOOT = [0.8, 2.2] as const;
const WAITS_IN_THE_AIR = [2.2, 5.5] as const;
/** How strongly each makes for her place, per second, and how much faster than the point she may go to catch it up. */
const MAKES_FOR = 2.6;
const CATCHES_UP = 1.4;
/** Close enough to her place to stand still, metres. */
const THERE = 0.3;
/** Seconds they have to find each other, and one of them may be held up on the way, before it is off. */
const GATHERS_FOR = 9;
const HELD_UP_FOR = 7;
/** Seconds they will walk to where there is sky overhead: it is round by somewhere else if it takes longer. */
const WALKS_TO_SKY_FOR = 25;
/** Further than this from her place, metres, she is no longer with them. */
const LOST = 14;
/** Metres a second a second she speeds up and slows down along a flight. */
const SPEEDS_UP = 4.5;
/** Straight up and down, metres a second; the last of the way down; and the height over the ground that is. */
const GOES_UP = 3.6;
const COMES_DOWN = 2.8;
const TOUCHES_DOWN = 1.1;
const LAST_OF_IT = 1.4;
/** How far over somebody she waits to land, metres, and for how long before she lands somewhere else. */
const OVER_THEIR_HEADS = 4;
const WAITS_TO_LAND = 5;
/** …this far from there, metres. */
const LANDS_ELSEWHERE_BY = 6;
/** Ways round something she has met in the air before she just comes down. */
const MOST_WAYS = 5;
/** Another flyer this near along the ground and this near in height, metres, and one of them goes over. */
const NEAR_IN_THE_AIR = 8;
const LEVEL_WITH = 3.4;
/** Before a flight for the flight's own sake, seconds: whoever came to watch is looking by then. */
const READY_IN = 2.5;
/** How long they stay and talk when they get there, seconds. */
const TALKS_FOR = [2.5, 6] as const;

type Phase =
  /** One of them is waiting for another to land beside her. */
  | 'waiting'
  /** Coming together. */
  | 'gather'
  /** On foot, to where they are going. */
  | 'walk'
  /** On foot, to where there is sky overhead. */
  | 'toOpenSky'
  /** Stood there, planning the way. */
  | 'plan'
  | 'up'
  | 'fly'
  | 'down'
  /** There, turned to each other. */
  | 'talk'
  | 'over';

const _up = /* @__PURE__ */ new Vector3();
const _right = /* @__PURE__ */ new Vector3();
const _to = /* @__PURE__ */ new Vector3();
const _slot = /* @__PURE__ */ new Vector3();
const _way = /* @__PURE__ */ new Vector3();

export class Outing {
  readonly members: NpcCharacter[];
  phase: Phase;
  /** Where they are all going. */
  goal: Attraction;
  /** On jet packs. */
  readonly byAir: boolean;
  /** Whether it got off the ground. */
  flew = false;
  /** On foot: whose own trip it is, that the others came along on. */
  guide: NpcCharacter | null = null;
  /** The outing of whoever she is going to join, and whether she has reached her. */
  comingTo: Outing | null = null;
  reachedHer = false;
  /** What happens once it is over: whoever she flew to is told she has come. */
  then: (() => void) | null = null;
  /** For the flight itself: up from here and back to here. */
  private readonly roundTrip: boolean;
  /** Whoever of them is stopped to talk to the player, and whoever has on this stop. */
  private readonly chatting: NpcCharacter[] = [];
  private readonly chatted: NpcCharacter[] = [];
  /** Who one of them is waiting for (`'waiting'`). */
  expecting: Outing | null = null;

  /** The point they keep to: in the world, the way it is going, and how fast, metres a second. */
  readonly at = new Vector3();
  private readonly ahead = new Vector3(0, 0, 1);
  private speed = 0;
  /** The spot on the ground it is over, and how high, in the air. */
  private readonly spot: FlightPoint = { x: 0, z: 0, height: 0 };
  /** Metres along {@link path}. */
  private along = 0;
  /** The extra height to go over somebody else. */
  private dodge = 0;

  /** 0 abreast, up to a quarter-turn for single file. */
  private line = 0;
  private room = true;
  /** How far to the right of the point they walk, metres: over to where the path has room for them all. */
  private over = 0;
  private wantsOver = 0;
  private looksIn = 0;
  private readonly trail = new Float32Array(TRAIL * 3);
  private trailLength = 0;
  /** Each one's place, by member. */
  private readonly places: Vector3[] = [];

  private readonly world: OutingWorld;
  private readonly rng: Rng;
  private readonly journey: Journey;
  private readonly move = { x: 0, z: 0 };
  private readonly path: FlightPath | null;
  /** Where they go up from, and where they come down. */
  private readonly sky: OpenSky | null;
  private readonly landing: OpenSky;
  /** Seconds in this phase, and since everybody was last near her place. */
  private since = 0;
  private heldUp = 0;
  private talksFor = 0;
  /** Which way they stand to go up, or come down. */
  private readonly stance = new Vector3(0, 0, 1);

  constructor(world: OutingWorld, members: readonly NpcCharacter[], goal: Attraction, byAir: boolean, rng: Rng, roundTrip = false) {
    this.roundTrip = roundTrip;
    this.world = world;
    this.members = [...members];
    this.goal = goal;
    this.byAir = byAir;
    this.rng = rng;
    this.journey = new Journey(rng);
    this.path = byAir && world.air ? new FlightPath(world.air, world.boundary, rng, world.ceiling) : null;
    this.sky = byAir && world.air ? new OpenSky(world.air, world.physics, world.grid, world.ceiling) : null;
    this.landing = new OpenSky(world.air, world.physics, world.grid, world.ceiling);
    for (let i = 0; i < 3; i += 1) this.places.push(new Vector3());
    this.phase = 'gather';
    this.meet();
  }

  /** In the air, or on the way up into it or down out of it. */
  get aloft(): boolean {
    return this.phase === 'up' || this.phase === 'fly' || this.phase === 'down';
  }

  /** How high the point is over the ground, metres. */
  get height(): number {
    return this.spot.height;
  }

  /** Walking or flying side by side just now, not in file or stood still. */
  get abreast(): boolean {
    return this.members.length > 1 && this.line < 0.1;
  }

  placeOf(member: NpcCharacter): Readonly<Vector3> {
    return this.places[this.members.indexOf(member)] ?? this.at;
  }

  /** One of them is off doing something else. */
  leave(member: NpcCharacter): void {
    const i = this.members.indexOf(member);
    if (i < 0) return;
    this.members.splice(i, 1);
    this.talks(member, false);
    const [place] = this.places.splice(i, 1);
    if (place) this.places.push(place);
    if (this.members.length === 0 || (!this.byAir && this.members.length < 2)) this.end();
  }

  /** `member` has come to join them, and they are all off to `goal`. */
  join(member: NpcCharacter, goal: Attraction): void {
    this.members.push(member);
    this.goal = goal;
    this.expecting = null;
    this.meet();
    this.enter('gather');
  }

  /** `member` is, or is not, stopped to talk to the player: they all stop for it, and then walk on. */
  talks(member: NpcCharacter, now: boolean): void {
    const i = this.chatting.indexOf(member);
    if (now === i >= 0) return;
    if (now) {
      this.chatting.push(member);
      if (!this.chatted.includes(member)) this.chatted.push(member);
    } else this.chatting.splice(i, 1);
    if (this.chatting.length === 0) this.chatted.length = 0;
  }

  /** Whether `member` is to join in with one of them who has stopped to talk to the player. */
  joinsIn(member: NpcCharacter): boolean {
    return this.chatting.length > 0 && !this.chatted.includes(member);
  }

  end(): void {
    this.journey.abandon();
    this.phase = 'over';
  }

  /** Waits for `other` to come: here, or where they come down if they are up. */
  waitFor(other: Outing): void {
    this.expecting = other;
    if (!this.aloft && this.phase !== 'toOpenSky' && this.phase !== 'plan') this.enter('waiting');
  }

  // ------------------------------------------------------------- every frame

  update(dt: number): void {
    if (this.phase === 'over') return;
    this.flew ||= this.aloft;
    this.since += dt;
    this.dropStragglers();
    if ((this.phase as Phase) === 'over') return;
    if (this.chatting.length > 0) {
      this.speed = 0;
      this.since -= dt;
      return;
    }
    const behind = this.furthestOffHerPlace();
    this.heldUp = behind < (this.aloft ? WAITS_IN_THE_AIR[1] : WAITS_ON_FOOT[1]) ? 0 : this.heldUp + dt;

    switch (this.phase) {
      case 'waiting':
        if (!this.expecting || this.expecting.phase === 'over' || this.since > this.world.waitsFor) {
          this.expecting = null;
          // She has been and gone, or never came: on by herself.
          if (this.flew) this.end();
          else this.enter('gather');
        }
        break;
      case 'gather':
        this.gather(behind);
        break;
      case 'walk':
        if (this.walk(dt, behind)) {
          this.reachedHer = this.comingTo !== null;
          if (this.reachedHer) this.end();
          else this.talk();
        }
        else if (this.heldUp > HELD_UP_FOR || (this.comingTo && this.since > this.world.waitsFor)) this.end();
        break;
      case 'toOpenSky':
        this.toOpenSky(dt, behind);
        break;
      case 'plan':
        this.plan(behind);
        break;
      case 'up':
        this.goUp(dt, behind);
        break;
      case 'fly':
        this.fly(dt, behind);
        break;
      case 'down':
        this.comeDown(dt);
        break;
      case 'talk':
        if (this.since > this.talksFor) this.end();
        break;
    }
    this.place(dt);
  }

  /**
   * What one of them does about it, this frame: written into her intent by her
   * driver's `OutTogether`.
   */
  steer(member: NpcCharacter, intent: CharacterIntent): void {
    const i = this.members.indexOf(member);
    const place = this.places[i];
    if (!place) return;
    const flying = this.aloft && !(this.phase === 'down' && this.landed(member));
    _to.subVectors(place, member.position);
    if (flying) {
      intent.flying = true;
      // The place moves on at the point's own speed; she makes up the rest.
      _way.copy(this.ahead).multiplyScalar(this.speed).addScaledVector(_to, MAKES_FOR);
      const most = NPC_FLY_SPEED * CATCHES_UP;
      if (_way.lengthSq() > most * most) _way.setLength(most);
      if (this.phase === 'down') this.downGently(member);
      intent.fly.copy(_way);
      if (this.speed < 0.5) intent.lookAt = Math.atan2(this.ahead.x, this.ahead.z);
      return;
    }
    if (this.phase === 'talk' || this.phase === 'waiting' || this.phase === 'down') {
      const other = this.phase === 'talk' ? this.members[i === 0 ? 1 : 0] : this.expecting?.members[0];
      if (other && other !== member) intent.lookAt = Math.atan2(other.position.x - member.position.x, other.position.z - member.position.z);
      return;
    }
    const talker = this.chatting[0];
    if (talker) {
      intent.lookAt = Math.atan2(talker.position.x - member.position.x, talker.position.z - member.position.z);
      return;
    }
    const away = Math.hypot(_to.x, _to.z);
    if (away < THERE && this.speed < 0.05) {
      if (this.phase === 'plan') intent.lookAt = Math.atan2(this.stance.x, this.stance.z);
      return;
    }
    let vx = this.ahead.x * this.speed + _to.x * MAKES_FOR;
    let vz = this.ahead.z * this.speed + _to.z * MAKES_FOR;
    const speed = Math.hypot(vx, vz);
    const most = NPC_WALK_SPEED * CATCHES_UP;
    if (speed > most) {
      vx *= most / speed;
      vz *= most / speed;
    }
    intent.moveX = vx / NPC_WALK_SPEED;
    intent.moveZ = vz / NPC_WALK_SPEED;
  }

  // ---------------------------------------------------------------- on foot

  /** The point starts between them, or where the first of them is. */
  private meet(): void {
    const first = this.members[0]!;
    this.at.copy(first.position);
    if (this.members.length > 1) {
      _to.set(0, 0, 0);
      for (const member of this.members) _to.addScaledVector(member.position, 1 / this.members.length);
      const y = this.world.grid.floorNear(_to.x, _to.z, first.position.y);
      if (this.world.grid.isOpenAt(_to.x, _to.z, y)) this.at.set(_to.x, y, _to.z);
    }
    this.spot.x = this.at.x;
    this.spot.z = this.at.z;
    this.spot.height = 0;
    this.speed = 0;
    this.trailLength = 0;
    this.line = 0;
    this.heading(Math.sin(first.facingAngle), Math.cos(first.facingAngle));
  }

  private gather(behind: number): void {
    if (this.byAir) {
      if (this.roundTrip && this.since < READY_IN) return;
      if (!this.roundTrip && this.world.nearerOnFoot(this.at, this.goal)) {
        if (this.members.length > 1) this.setOutOnFoot();
        else if (this.comingTo) this.walkToHer();
        else this.end();
        return;
      }
      this.sky?.look(this.at.x, this.at.z, this.members.length, this.rng.range(0, Math.PI * 2));
      this.enter('toOpenSky');
      return;
    }
    // On foot they set off once their way is known and they are beside each other.
    if (this.journey.destination !== this.goal) this.journey.headFor(this.goal, SPACE_GARDEN, this.world.planner);
    this.walk(0, 0);
    if (this.move.x !== 0 || this.move.z !== 0) {
      this.sortAcross();
      if (behind < WAITS_ON_FOOT[0]) this.enter('walk');
    }
    if (this.since > GATHERS_FOR) this.end();
  }

  /** On foot the last of the way to whoever is waiting for her, or will be there. */
  private walkToHer(): void {
    const her = this.comingTo?.members[0];
    if (!her || this.comingTo?.phase !== 'waiting') return this.end();
    const { x, y, z } = her.position;
    this.goal = outdoorAttraction('jetpack:friend', x, z, y);
    this.meet();
    this.setOutOnFoot();
  }

  private setOutOnFoot(): void {
    this.journey.headFor(this.goal, SPACE_GARDEN, this.world.planner);
    this.enter('walk');
  }

  /** The point's step along its journey. True once it is there. */
  private walk(dt: number, behind: number): boolean {
    const { at, move } = this;
    const there = this.journey.steer(SPACE_GARDEN, at.x, at.z, at.y, dt, this.world.planner, move);
    const wants = move.x === 0 && move.z === 0 ? 0 : NPC_WALK_SPEED * waitsFor(behind, WAITS_ON_FOOT);
    this.speed = damp(this.speed, wants, 0.12, dt);
    if (wants > 0) this.heading(move.x, move.z, dt);
    if (this.speed > 0 && wants > 0) {
      // Metres over the ground, whichever way it leans.
      upFor(at.x, at.y, at.z, _up);
      _way.set(move.x, 0, move.z);
      _way.addScaledVector(_up, -_way.dot(_up)).normalize();
      const x = at.x + _way.x * this.speed * dt;
      const z = at.z + _way.z * this.speed * dt;
      this.moveTo(x, this.world.grid.floorNear(x, z, at.y + _way.y * this.speed * dt), z);
    }
    return there;
  }

  private talk(): void {
    this.speed = 0;
    this.talksFor = this.rng.range(...TALKS_FOR);
    this.enter('talk');
  }

  // ------------------------------------------------------------- in the air

  private toOpenSky(dt: number, behind: number): void {
    const { sky, journey } = this;
    if (!sky || sky.state === 'none' || this.heldUp > HELD_UP_FOR || this.since > WALKS_TO_SKY_FOR) {
      this.end();
      return;
    }
    if (sky.state === 'looking') {
      sky.step();
      if ((sky.state as string) === 'ready') {
        const y = terrainHeight(sky.x, sky.z);
        journey.headFor(outdoorAttraction('jetpack:sky', sky.x, sky.z, y), SPACE_GARDEN, this.world.planner);
      }
      return;
    }
    if (!this.walk(dt, behind)) return;
    const away = Math.hypot(sky.x - this.at.x, sky.z - this.at.z);
    if (away > 3) {
      // Nowhere to walk to it by.
      this.end();
      return;
    }
    this.speed = 0;
    this.stance.set(sky.facingX, 0, sky.facingZ);
    this.landing.look(this.goal.x, this.goal.z, this.members.length, this.rng.range(0, Math.PI * 2));
    this.planned = false;
    this.enter('plan');
  }

  /** Stood on the spot, side by side, while the way is found. */
  private plan(behind: number): void {
    const { path, sky, spot, landing } = this;
    if (!path || !sky) return this.end();
    // Onto the spot itself, and turned the way there is room to stand abreast.
    this.at.lerp(_to.set(sky.x, terrainHeight(sky.x, sky.z), sky.z), 0.08);
    this.heading(sky.facingX, sky.facingZ, 0.02);
    if (landing.state === 'looking') {
      landing.step();
      return;
    }
    if (landing.state === 'none' || this.since > 12) return this.end();
    if (!this.planned) {
      this.planned = true;
      path.plan(sky.x, sky.z, landing.x, landing.z, this.members.length > 1);
    }
    path.look();
    if (path.state === 'none') return this.end();
    if (path.state !== 'ready' || (behind > 0.5 && this.since < 4)) return;
    spot.x = sky.x;
    spot.z = sky.z;
    spot.height = 0;
    this.along = 0;
    this.enter('up');
  }
  private planned = false;

  private goUp(dt: number, behind: number): void {
    const { path, spot } = this;
    if (!path) return;
    const to = path.pointAt(0, _point).height;
    // Off gently, and gently into the way along.
    const wants = GOES_UP * clamp01(Math.min(0.3 + this.since * 1.4, 0.25 + Math.abs(to - spot.height) * 0.6)) * waitsFor(behind, WAITS_IN_THE_AIR);
    spot.height = approach(spot.height, to, wants * dt);
    // Turned only once over everything round the spot.
    path.pointAt(2, _point);
    if (to - spot.height < 0.8) this.heading(_point.x - spot.x, _point.z - spot.z, dt);
    this.liftTo();
    if (Math.abs(to - spot.height) < 0.4) this.enter('fly');
    if (this.heldUp > HELD_UP_FOR) this.enter('down');
  }

  private fly(dt: number, behind: number): void {
    const { path, spot } = this;
    if (!path) return;
    const left = path.length - this.along;
    const wants = Math.min(NPC_FLY_SPEED, Math.sqrt(2 * SPEEDS_UP * 0.7 * Math.max(0, left)) + 0.4) * waitsFor(behind, WAITS_IN_THE_AIR);
    this.speed = approach(this.speed, wants, SPEEDS_UP * dt * (wants < this.speed ? 2 : 1));
    this.along += this.speed * dt;
    path.pointAt(this.along, _point);
    this.dodge = damp(this.dodge, this.goesOver(), 0.35, dt);
    spot.x = _point.x;
    spot.z = _point.z;
    spot.height = _point.height + this.dodge;
    path.pointAt(this.along + 1.5, _point);
    if (left > 1.5) this.heading(_point.x - spot.x, _point.z - spot.z, dt);
    this.liftTo();
    if (left < 0.25) {
      this.speed = 0;
      this.stuck = false;
      this.enter('down');
    } else if (this.heldUp > HELD_UP_FOR) this.goAnotherWay();
  }

  /** Something is in the way that was not there when the flight was planned: another from where they are. */
  private goAnotherWay(): void {
    this.ways += 1;
    if (this.ways > MOST_WAYS) return this.end();
    const { x, y, z } = this.members[0]!.position;
    const foot = worldOf(parkPointOfWorld(x, y, z), 0, _slot);
    this.spot.x = foot.x;
    this.spot.z = foot.z;
    this.spot.height = altitudeAt(x, y, z);
    this.speed = 0;
    this.dodge = 0;
    this.stuck = true;
    this.enter('down');
    this.waited = WAITS_TO_LAND + 1;
  }
  /** In the middle of a flight, and not to come down here. */
  private stuck = false;
  private ways = 0;

  /** How much higher, for somebody else in the air near here: the later outing goes over the earlier, and everybody over her. */
  private goesOver(): number {
    let most = 0;
    for (const other of this.world.aloft) {
      if (other === this) break;
      if (!other.aloft || other.at.distanceTo(this.at) > NEAR_IN_THE_AIR) continue;
      if (Math.abs(other.height - (this.height - this.dodge)) < LEVEL_WITH) most = Math.max(most, other.height + LEVEL_WITH - (this.height - this.dodge));
    }
    const her = this.world.player(this.at);
    if (her && her.distanceTo(this.at) < NEAR_IN_THE_AIR) {
      const high = altitudeAt(her.x, her.y, her.z);
      if (Math.abs(high - (this.height - this.dodge)) < LEVEL_WITH) most = Math.max(most, high + LEVEL_WITH - (this.height - this.dodge));
    }
    return Math.min(most, LEVEL_WITH * 2);
  }

  private comeDown(dt: number): void {
    const { spot, landing } = this;
    this.heading(landing.facingX, landing.facingZ, dt);
    if (this.members.every((member) => this.landed(member))) {
      this.spot.height = 0;
      this.touchedDown();
      return;
    }
    const clear = !this.stuck && this.members.every((member) => this.landed(member) || !this.world.somebodyUnder(member, this.members));
    this.waited = clear ? 0 : this.waited + dt;
    // Somebody is standing there: a little up out of their way, and after a while somewhere else.
    const to = clear ? -1 : Math.max(spot.height, OVER_THEIR_HEADS);
    const fast = clear ? (spot.height < LAST_OF_IT ? TOUCHES_DOWN : Math.min(COMES_DOWN, 0.9 + this.since * 2)) : 1.5;
    spot.height = approach(spot.height, to, fast * dt);
    this.liftTo();
    if (this.waited > WAITS_TO_LAND) this.landElsewhere();
  }
  private waited = 0;

  /** Another place near where they are going, flown to from where they are. */
  private landElsewhere(): void {
    const { landing, path, spot } = this;
    if (!path) return;
    if (landing.state !== 'looking' && !this.moving) {
      landing.look(this.goal.x, this.goal.z, this.members.length, this.rng.range(0, Math.PI * 2), LANDS_ELSEWHERE_BY);
      this.moving = true;
    }
    if (landing.state === 'looking') landing.step();
    if (landing.state === 'looking') return;
    if (landing.state === 'ready' && path.state !== 'looking') {
      if (this.asked) {
        this.asked = false;
        this.moving = false;
        this.waited = 0;
        if (path.state === 'ready') {
          this.along = 0;
          this.enter('up');
        }
        return;
      }
      this.asked = true;
      path.plan(spot.x, spot.z, landing.x, landing.z, this.members.length > 1);
    }
    if (landing.state === 'none') {
      this.moving = false;
      this.waited = 0;
      return;
    }
    path.look();
  }
  private moving = false;
  private asked = false;

  private landed(member: NpcCharacter): boolean {
    return member.body.body.grounded && altitudeAt(member.position.x, member.position.y, member.position.z) < OVER_THEIR_HEADS;
  }

  /** The last of the way down is slow, however far under the grass her place now is. */
  private downGently(member: NpcCharacter): void {
    upFor(member.position.x, member.position.y, member.position.z, _up);
    const rise = _way.dot(_up);
    const low = altitudeAt(member.position.x, member.position.y, member.position.z) < LAST_OF_IT;
    const most = low ? TOUCHES_DOWN : COMES_DOWN;
    if (rise < -most) _way.addScaledVector(_up, -most - rise);
  }

  /** Down: on together on foot, if there are more than one of them and it is not a door they are going in by. */
  private touchedDown(): void {
    if (this.members.length < 2) {
      if (this.expecting && this.expecting.phase !== 'over') {
        this.meet();
        this.enter('waiting');
      } else if (this.comingTo) this.walkToHer();
      else this.end();
      return;
    }
    this.meet();
    this.setOutOnFoot();
  }

  // --------------------------------------------------------------- the line

  private enter(phase: Phase): void {
    this.phase = phase;
    this.since = 0;
    this.heldUp = 0;
  }

  /** Turned towards `(x, z)`, at once or over a few frames, along the ground here. */
  private heading(x: number, z: number, dt = Infinity): void {
    const { ahead, at } = this;
    if (x * x + z * z < 1e-8) return;
    upFor(at.x, at.y, at.z, _up);
    _way.set(x, 0, z);
    _way.addScaledVector(_up, -_way.dot(_up)).normalize();
    if (dt === Infinity) ahead.copy(_way);
    else {
      const t = 1 - Math.exp(-dt * 6);
      // Right about: round one way, not through nothing.
      if (ahead.dot(_way) < -0.95) ahead.addScaledVector(_right.crossVectors(ahead, _up), 0.2);
      ahead.lerp(_way, t);
      ahead.addScaledVector(_up, -ahead.dot(_up)).normalize();
    }
  }

  private liftTo(): void {
    liftFromGround(this.spot.x, this.spot.z, this.spot.height, _slot);
    this.moveTo(_slot.x, _slot.y, _slot.z);
  }

  private moveTo(x: number, y: number, z: number): void {
    this.at.set(x, y, z);
    const { trail } = this;
    if (this.trailLength > 0 && Math.hypot(x - trail[0]!, y - trail[1]!, z - trail[2]!) < TRAIL_STEP) return;
    trail.copyWithin(3, 0, (TRAIL - 1) * 3);
    trail[0] = x;
    trail[1] = y;
    trail[2] = z;
    this.trailLength = Math.min(TRAIL, this.trailLength + 1);
  }

  /** `metres` back along the way the point has come. */
  private back(metres: number, target: Vector3): Vector3 {
    target.copy(this.at);
    let left = metres;
    for (let i = 0; i < this.trailLength && left > 1e-4; i += 1) {
      _to.set(this.trail[i * 3]!, this.trail[i * 3 + 1]!, this.trail[i * 3 + 2]!);
      const step = target.distanceTo(_to);
      if (step >= left) {
        target.lerp(_to, left / step);
        return target;
      }
      left -= step;
      target.copy(_to);
    }
    // Not come that far yet: straight back from there.
    return target.addScaledVector(this.ahead, -left);
  }

  /** Who stands to the right and who to the left: as they are, so nobody crosses. */
  private sortAcross(): void {
    upFor(this.at.x, this.at.y, this.at.z, _up);
    _right.crossVectors(this.ahead, _up);
    this.members.sort((a, b) => _to.subVectors(a.position, this.at).dot(_right) - _way.subVectors(b.position, this.at).dot(_right));
  }

  /** Everybody's place, this frame. */
  private place(dt: number): void {
    const many = this.members.length;
    const { places, at, ahead } = this;
    if (many === 1) {
      places[0]!.copy(at);
      return;
    }
    if (this.phase === 'waiting') {
      this.members.forEach((member, i) => places[i]!.copy(member.position));
      return;
    }
    upFor(at.x, at.y, at.z, _up);
    _right.crossVectors(ahead, _up).normalize();
    this.looksIn -= dt;
    if (this.looksIn <= 0) {
      this.looksIn = LOOKS_EVERY;
      this.room = false;
      for (const over of MOVES_OVER) {
        if (this.aloft && over !== 0) break;
        if (!this.roomAbreast(over)) continue;
        this.room = true;
        this.wantsOver = over;
        break;
      }
      if (!this.room) this.wantsOver = 0;
    }
    this.over = approach(this.over, this.wantsOver, MOVES_OVER_AT * dt);
    const wants = this.room || this.phase === 'talk' || this.phase === 'up' || this.phase === 'plan' || this.phase === 'down' ? 0 : Math.PI / 2;
    this.line = approach(this.line, wants, FILES_AT * dt);
    const across = Math.cos(this.line) * APART;
    const along = Math.sin(this.line) * APART;
    for (let i = 0; i < many; i += 1) {
      const place = places[i]!;
      this.back(along * i, place).addScaledVector(_right, this.over + across * (i - (many - 1) / 2));
      if (!this.aloft) place.y = this.world.grid.floorNear(place.x, place.z, place.y);
    }
  }

  /** Is there room for all of them side by side, `over` to the right of the way, here and a little further on? */
  private roomAbreast(over: number): boolean {
    const { grid, air } = this.world;
    const many = this.members.length;
    const paved = !this.aloft && grid.isPaved(this.at.x, this.at.z);
    const speed = this.aloft ? this.speed : NPC_WALK_SPEED;
    for (const seconds of LOOKS_AHEAD) {
      for (let i = 0; i < many; i += 1) {
        const side = over + APART * (i - (many - 1) / 2);
        _slot.copy(this.at).addScaledVector(this.ahead, speed * seconds).addScaledVector(_right, side);
        if (this.aloft) {
          // The spot under her: as near as the lean of the ground allows.
          const x = this.spot.x + this.ahead.x * speed * seconds + _right.x * side;
          const z = this.spot.z + this.ahead.z * speed * seconds + _right.z * side;
          const top = air?.topNear(x, z, CHILD_FOOTPRINT / 2);
          if (top === null || top === undefined || top + 0.6 > this.spot.height) return false;
          continue;
        }
        const y = grid.floorNear(_slot.x, _slot.z, _slot.y);
        if (!grid.isOpenAt(_slot.x, _slot.z, y) || grid.isLeafy(_slot.x, _slot.z) || (paved && !grid.isPaved(_slot.x - _right.x * Math.sign(side) * VERGE, _slot.z - _right.z * Math.sign(side) * VERGE))) return false;
      }
    }
    return true;
  }

  private furthestOffHerPlace(): number {
    let most = 0;
    for (let i = 0; i < this.members.length; i += 1) {
      const member = this.members[i]!;
      const place = this.places[i]!;
      most = Math.max(most, this.aloft ? member.position.distanceTo(place) : Math.hypot(member.position.x - place.x, member.position.z - place.z));
    }
    return most;
  }

  private dropStragglers(): void {
    for (let i = this.members.length - 1; i >= 0; i -= 1) {
      const member = this.members[i]!;
      if (this.world.elsewhere(member) || member.position.distanceTo(this.at) > LOST) this.leave(member);
    }
  }
}

const _point: FlightPoint = { x: 0, z: 0, height: 0 };

/** How much of its speed the point keeps with somebody `behind` metres off her place. */
function waitsFor(behind: number, [slows, stops]: readonly [number, number]): number {
  return clamp((stops - behind) / (stops - slows), 0, 1);
}

function approach(value: number, target: number, step: number): number {
  return value < target ? Math.min(target, value + step) : Math.max(target, value - step);
}
