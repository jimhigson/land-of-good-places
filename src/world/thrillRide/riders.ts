import { Quaternion, Vector3 } from 'three';
import { NPC_RADIUS, PLAYER_RADIUS } from '../../core/constants';
import { smoothstep } from '../../core/mathUtils';
import type { NpcCharacter } from '../../entities/npc/NpcCharacter';
import type { CruiserService } from '../coaster/cruiserService';
import type { LiftGuest, RideLift } from '../lift/RideLift';
import type { RidePlace } from './frame';
import type { RideMood } from './mood';
import type { ThrillBoarder, ThrillPassenger, ThrillRideName } from './service';
import type { StationSpots, StationWay } from './station';

/**
 * **The children who ride a big ride**: up the stairs (or the lift), a wait on
 * the platform, a hop into the train, round, a hop out and down again. The
 * ride has each of them from the foot of the way in to the foot of the way
 * out, scripted throughout, as the Skyride has its own
 * (`coaster/cruiserRiders.ts`) — that one is drawn to its two-deck station, so
 * this is the same idea on one deck.
 */
type Phase =
  | 'atFoot'
  | 'inLift'
  | 'climb'
  | 'toSpot'
  | 'waiting'
  | 'hopIn'
  | 'riding'
  | 'hopOut'
  | 'toTop'
  | 'atTop'
  | 'descend'
  | 'back';

interface Rider {
  readonly character: NpcCharacter;
  readonly ticket: number;
  phase: Phase;
  /** Where to wait again once `back` is done. */
  resume: 'atFoot' | 'atTop';
  /** Where she is, as the ride is designed. */
  readonly at: { x: number; z: number };
  facing: number;
  path: readonly StationWay[];
  leg: number;
  held: number;
  /** Kept waiting on the platform too long: she walks on past whoever it is. */
  pushing: boolean;
  spot: number;
  /** Which of {@link RidersDeps.seats}, or -1. */
  seat: number;
  /** The train has set off with her in it. */
  ridden: boolean;
  /** Times round without getting out. */
  goes: number;
  hop: number;
  readonly from: Vector3;
  readonly to: Vector3;
  guest: LiftGuest | null;
}

export interface RidersDeps {
  readonly name: ThrillRideName;
  readonly place: RidePlace;
  readonly station: StationSpots;
  readonly lift: RideLift;
  /** How many children each train should have in it, if the park can spare them. */
  readonly company: number;
  readonly trains: number;
  /** How many seats the crowd may have: hers and her pet's are not among them. */
  readonly seats: number;
  /** Where a rider's feet go in one of those seats now, world, and how it is turned. Returns the yaw. */
  seatAt(seat: number, at: Vector3, turn: Quaternion): number;
  /** The seat's place along the platform with the train standing in the station, and which side of the car it is on (1 the platform's). */
  seatAlong(seat: number): { readonly x: number; readonly near: boolean };
  /** Is the train with this seat standing in the station, and may still be got into? */
  open(seat: number): boolean;
  /** Which train a seat is in. */
  trainOf(seat: number): number;
  /** Is it standing there at all? Whoever came round in it gets out. */
  standing(seat: number): boolean;
  /** How whoever is in this seat feels just now. */
  mood(seat: number): RideMood;
  /** Her feet while she is on foot, or null. */
  herFeet(): Vector3 | null;
}

const WALK_SPEED = 1.5;
const HOP_SECONDS = 0.7;
const HOP_LIFT = 1.2;
/** Held this long by her on the stairs, a child goes back and lets her by; on the platform, she squeezes past. */
const GIVE_WAY = 1;
const PATIENCE = 2;
const ME_AND_HER = PLAYER_RADIUS + NPC_RADIUS + 0.05;
const ME_AND_YOU = 2 * NPC_RADIUS;
/** Put on the train with her when nobody is waiting, and from how near. */
const SUMMONED = 3;
const SUMMON_REACH = 110;
/** How often a child may stay in for another go. */
const GOES = 4;
/** With her this far from the ride and from a child, she does not see that child turn up in a train. */
const UNSEEN = 60;
const QUEUING: ReadonlySet<Phase> = new Set<Phase>(['atFoot', 'climb', 'toSpot', 'waiting', 'hopIn']);
const ON_THE_DECK: ReadonlySet<Phase> = new Set<Phase>(['toSpot', 'waiting', 'toTop', 'atTop']);

export class ThrillRiders implements CruiserService {
  readonly foot: { readonly x: number; readonly z: number };
  readonly liftFoot: { readonly x: number; readonly z: number };
  private readonly deps: RidersDeps;
  private readonly riders: Rider[] = [];
  private readonly taken: (Rider | null)[];
  /** Tickets given and not given back: true once the ride has had her. */
  private readonly tickets = new Map<number, boolean>();
  private readonly done = new Set<number>();
  private nextTicket = 1;
  /** She has got on, and her train is to be filled as soon as the crowd is here to fill it. */
  private filling = false;
  private sinceLooked = 0;
  private readonly here = new Vector3();
  private readonly there = new Vector3();
  private readonly her = new Vector3();
  private herIsHere = false;
  private readonly turn = new Quaternion();

  constructor(deps: RidersDeps) {
    this.deps = deps;
    this.taken = Array.from({ length: deps.seats }, () => null);
    const foot = this.floor(deps.station.wayUp[0]!, new Vector3());
    this.foot = { x: foot.x, z: foot.z };
    const beside = deps.lift.asideAt(0);
    this.liftFoot = { x: beside.x, z: beside.z };
  }

  // ------------------------------------------------------- the crowd's side

  join(): number | null {
    let queuing = 0;
    for (const had of this.tickets.values()) if (!had) queuing += 1;
    for (const r of this.riders) if (QUEUING.has(r.phase) || (r.phase === 'inLift' && !r.ridden)) queuing += 1;
    if (queuing >= this.deps.station.queue.length) return null;
    const ticket = this.nextTicket;
    this.nextTicket += 1;
    this.tickets.set(ticket, false);
    return ticket;
  }

  finished(ticket: number): boolean {
    return this.done.delete(ticket) || !this.tickets.has(ticket);
  }

  leave(ticket: number): void {
    this.tickets.delete(ticket);
    this.done.delete(ticket);
    const rider = this.riders.find((r) => r.ticket === ticket);
    if (rider) this.letGo(rider);
  }

  // -------------------------------------------------------- the ride's side

  /** What each child the ride has is doing — for instruments. */
  phases(): readonly string[] {
    return this.riders.map((r) => r.phase);
  }

  /** How many are sat in a train. */
  in(train: number): number {
    return this.riders.filter((r) => r.phase === 'riding' && this.deps.trainOf(r.seat) === train).length;
  }

  /** Somebody is in the air, getting in or out: the train waits for them. */
  get settling(): boolean {
    return this.riders.some((r) => r.phase === 'hopIn' || r.phase === 'hopOut' || (r.phase === 'riding' && r.ridden && this.deps.standing(r.seat)));
  }

  /** An empty seat in what is standing in the station, or -1. */
  private freeSeat(): number {
    return this.taken.findIndex((rider, seat) => rider === null && this.deps.open(seat));
  }

  /** A train is off: whoever is in it is on her way round. */
  depart(train: number): void {
    this.filling = false;
    for (const rider of this.riders) if (rider.phase === 'riding' && this.deps.trainOf(rider.seat) === train) rider.ridden = true;
  }

  /** She has got on: whoever is waiting hops in, or the nearest few children are sat in the train at once. */
  fillTrain(): void {
    this.filling = true;
  }

  dispose(): void {
    for (const rider of [...this.riders]) this.letGo(rider);
    this.tickets.clear();
    this.done.clear();
  }

  /** Once a frame, after the train has moved and before the crowd's own update draws them. */
  carry(crowd: readonly NpcCharacter[], dt: number): void {
    const her = this.deps.herFeet();
    this.herIsHere = her !== null;
    if (her) this.deps.place.design(her, this.her);
    for (const character of crowd) {
      const ticket = this.ticketOf(character);
      if (ticket !== null && this.tickets.get(ticket) === false) this.take(character, ticket, 'atFoot');
    }
    if (this.filling && crowd.length > 0) {
      this.filling = false;
      // One still on her way to a spot would miss it.
      if (!this.riders.some((r) => r.phase === 'waiting')) this.summon(crowd);
    }
    this.sinceLooked += dt;
    if (this.sinceLooked > 1) {
      this.sinceLooked = 0;
      if (her) this.keepCompany(crowd, her);
    }
    for (let i = this.riders.length - 1; i >= 0; i -= 1) {
      const rider = this.riders[i]!;
      if (this.ticketOf(rider.character) !== rider.ticket) this.leave(rider.ticket);
      else this.step(rider, dt);
    }
  }

  private ticketOf(character: NpcCharacter): number | null {
    return (character.driver as Partial<ThrillPassenger>).thrillTicket?.(this.deps.name) ?? null;
  }

  private take(character: NpcCharacter, ticket: number, phase: Phase): Rider {
    this.tickets.set(ticket, true);
    character.beginScripted();
    const at = this.deps.place.design(character.position, this.here);
    const rider: Rider = {
      character,
      ticket,
      phase,
      resume: 'atFoot',
      at: { x: at.x, z: at.z },
      facing: 0,
      path: [],
      leg: 0,
      held: 0,
      pushing: false,
      spot: -1,
      seat: -1,
      ridden: false,
      goes: 0,
      hop: 0,
      from: new Vector3(),
      to: new Vector3(),
      guest: null,
    };
    this.riders.push(rider);
    return rider;
  }

  private summon(crowd: readonly NpcCharacter[]): void {
    const near = crowd
      .filter((c) => !c.scripted && typeof (c.driver as Partial<ThrillBoarder>).boardThrill === 'function')
      .map((c) => ({ c, reach: Math.hypot(c.position.x - this.foot.x, c.position.z - this.foot.z) }))
      .filter(({ reach }) => reach < SUMMON_REACH)
      .sort((a, b) => a.reach - b.reach);
    let seated = 0;
    for (const { c } of near) {
      const seat = this.freeSeat();
      if (seated >= SUMMONED || seat < 0) return;
      if (this.sit(c, seat)) seated += 1;
    }
  }

  /** Puts a child in a seat at once, from wherever she is. Null if she is busy. */
  private sit(character: NpcCharacter, seat: number): Rider | null {
    const ticket = this.nextTicket;
    if (!(character.driver as unknown as ThrillBoarder).boardThrill(this.deps.name, ticket)) return null;
    this.nextTicket += 1;
    const rider = this.take(character, ticket, 'riding');
    rider.seat = seat;
    this.taken[seat] = rider;
    return rider;
  }

  /** While she is too far off to see it, children turn up in any train that has too few, wherever it is. */
  private keepCompany(crowd: readonly NpcCharacter[], her: Vector3): void {
    const { company, trains } = this.deps;
    const away = (at: { readonly x: number; readonly z: number }): number => Math.hypot(at.x - her.x, at.z - her.z);
    if (company === 0 || away(this.foot) < UNSEEN) return;
    for (let train = 0; train < trains; train += 1) {
      const seat = this.taken.findIndex((rider, i) => rider === null && this.deps.trainOf(i) === train);
      if (seat < 0 || this.in(train) >= company) continue;
      // One a second: nobody is in a hurry, and whoever is asked may be busy.
      for (const c of crowd) {
        if (c.scripted || away(c.position) < UNSEEN || typeof (c.driver as Partial<ThrillBoarder>).boardThrill !== 'function') continue;
        const rider = this.sit(c, seat);
        if (!rider) continue;
        rider.ridden = !this.deps.standing(seat);
        // Not all of them getting out at the same time.
        rider.goes = rider.ticket % GOES;
        return;
      }
    }
  }

  private letGo(rider: Rider): void {
    const index = this.riders.indexOf(rider);
    if (index >= 0) this.riders.splice(index, 1);
    if (rider.seat >= 0 && this.taken[rider.seat] === rider) this.taken[rider.seat] = null;
    if (rider.guest) {
      // Out of the lift, never left standing in its shaft.
      const out = this.deps.lift.dropGuest(rider.guest);
      rider.character.setScriptedPose(out.x, out.y, out.z, rider.facing, 0);
    }
    rider.character.endScripted();
  }

  private handBack(rider: Rider): void {
    this.tickets.delete(rider.ticket);
    this.done.add(rider.ticket);
    this.letGo(rider);
  }

  private walkOn(rider: Rider, phase: Phase, path: readonly StationWay[]): void {
    rider.phase = phase;
    rider.path = path;
    rider.leg = 0;
    rider.held = 0;
    rider.pushing = false;
  }

  private freeSpot(): number {
    return this.deps.station.queue.findIndex((_, spot) => !this.riders.some((r) => r.spot === spot));
  }

  /** Is one of the crowd, or she, on this staircase or at its foot? */
  private stairsBusy(side: -1 | 1): boolean {
    if (this.riders.some((r) => (r.phase === (side < 0 ? 'climb' : 'descend') && r.leg < r.path.length) || (r.phase === 'back' && r.resume === (side < 0 ? 'atFoot' : 'atTop')))) return true;
    return this.herIsHere && this.her.x * side > -0.4 && this.deps.station.onStairs(this.her.x, this.her.z) && !this.deps.station.besideTheLane(this.her.z);
  }

  private step(rider: Rider, dt: number): void {
    const { station, lift } = this.deps;
    switch (rider.phase) {
      case 'atFoot': {
        const spot = this.freeSpot();
        if (rider.character.usesWheelchair) {
          const door = lift.standAt(0, this.there);
          this.stand(rider, this.deps.place.design(door, this.there));
          const guest = spot >= 0 ? lift.takeGuest(0) : null;
          if (!guest) return;
          rider.spot = spot;
          rider.guest = guest;
          rider.phase = 'inLift';
          return;
        }
        this.stand(rider, station.wayUp[1]!);
        if (spot < 0 || this.stairsBusy(-1)) return;
        rider.spot = spot;
        this.walkOn(rider, 'climb', station.wayUp);
        return;
      }

      case 'inLift': {
        const guest = rider.guest;
        if (!guest) return this.letGo(rider);
        rider.facing = guest.facing;
        const at = this.deps.place.design(guest.at, this.here);
        rider.at.x = at.x;
        rider.at.z = at.z;
        rider.character.setScriptedPose(guest.at.x, guest.at.y, guest.at.z, guest.facing, guest.pace);
        if (!guest.done) return;
        rider.guest = null;
        if (rider.ridden) return this.handBack(rider);
        this.walkOn(rider, 'toSpot', [station.queue[rider.spot]!]);
        return;
      }

      case 'climb':
      case 'descend': {
        const going = this.walk(rider, dt, false);
        if (going === 'arrived') {
          if (rider.phase === 'descend') return this.handBack(rider);
          this.walkOn(rider, 'toSpot', [station.queue[rider.spot]!]);
        } else if (going === 'held' && rider.held > GIVE_WAY) {
          const up = rider.phase === 'climb';
          if (up) rider.spot = -1;
          rider.resume = up ? 'atFoot' : 'atTop';
          this.walkOn(rider, 'back', [...rider.path.slice(0, rider.leg)].reverse());
        }
        return;
      }

      case 'back':
        if (this.walk(rider, dt, false) === 'arrived') rider.phase = rider.resume;
        return;

      case 'toSpot':
        if (this.walk(rider, dt, true) === 'arrived') rider.phase = 'waiting';
        return;

      case 'waiting': {
        this.stand(rider, { x: rider.at.x, z: 0 });
        // Whoever came round in it gets out first.
        if (this.riders.some((r) => r.phase === 'riding' && r.ridden && this.deps.standing(r.seat))) return;
        const seat = this.freeSeat();
        if (seat < 0) return;
        this.taken[seat] = rider;
        rider.seat = seat;
        rider.phase = 'hopIn';
        rider.hop = 0;
        rider.from.copy(rider.character.position);
        return;
      }

      case 'hopIn':
        this.deps.seatAt(rider.seat, rider.to, this.turn);
        if (!this.hop(rider, dt)) return;
        rider.spot = -1;
        rider.phase = 'riding';
        return;

      case 'riding': {
        if (rider.ridden && this.deps.standing(rider.seat) && rider.goes < GOES && this.in(this.deps.trainOf(rider.seat)) <= this.deps.company) {
          rider.ridden = false;
          rider.goes += 1;
        }
        if (rider.ridden && this.deps.standing(rider.seat)) {
          const { x, near } = this.deps.seatAlong(rider.seat);
          const z = near ? station.landNear : station.landFar;
          this.deps.seatAt(rider.seat, rider.from, this.turn);
          this.floor({ x, z }, rider.to);
          rider.at.x = x;
          rider.at.z = z;
          rider.phase = 'hopOut';
          rider.hop = 0;
          rider.character.setScriptedFace(null);
          return;
        }
        const facing = this.deps.seatAt(rider.seat, this.here, this.turn);
        const mood = this.deps.mood(rider.seat);
        rider.character.setScriptedSeat(this.here.x, this.here.y, this.here.z, facing, this.turn, mood.posture);
        rider.character.setScriptedFace(mood.face);
        return;
      }

      case 'hopOut': {
        if (!this.hop(rider, dt)) return;
        this.taken[rider.seat] = null;
        rider.seat = -1;
        if (rider.character.usesWheelchair) {
          const door = this.deps.place.design(lift.asideAt(1), this.there);
          this.walkOn(rider, 'toTop', [{ x: door.x, z: door.z }]);
        } else this.walkOn(rider, 'toTop', [{ x: rider.at.x, z: station.landFar }, station.wayDown[0]!]);
        return;
      }

      case 'toTop':
        if (this.walk(rider, dt, true) === 'arrived') rider.phase = 'atTop';
        return;

      case 'atTop': {
        if (rider.character.usesWheelchair) {
          this.stand(rider, this.deps.place.design(lift.standAt(1, this.there), this.there));
          const guest = lift.takeGuest(1);
          if (!guest) return;
          rider.guest = guest;
          rider.phase = 'inLift';
          return;
        }
        this.stand(rider, station.wayDown[1]!);
        if (!this.stairsBusy(1)) this.walkOn(rider, 'descend', station.wayDown);
        return;
      }
    }
  }

  private floor(at: StationWay, into: Vector3): Vector3 {
    return this.deps.place.world({ x: at.x, y: this.deps.station.floor(at.x, at.z), z: at.z }, into);
  }

  private stand(rider: Rider, toward: StationWay): void {
    const face = this.floor(toward, this.there);
    const { x, z } = face;
    const here = this.floor(rider.at, this.here);
    if (Math.hypot(x - here.x, z - here.z) > 0.05) rider.facing = Math.atan2(x - here.x, z - here.z);
    rider.character.setScriptedPose(here.x, here.y, here.z, rider.facing, 0);
  }

  private walk(rider: Rider, dt: number, onTheDeck: boolean): 'walking' | 'held' | 'arrived' {
    let target = rider.path[rider.leg];
    while (target && Math.hypot(target.x - rider.at.x, target.z - rider.at.z) < 1e-3) {
      rider.leg += 1;
      target = rider.path[rider.leg];
    }
    if (!target) return 'arrived';
    const dx = target.x - rider.at.x;
    const dz = target.z - rider.at.z;
    const length = Math.hypot(dx, dz);
    const stride = Math.min(length, WALK_SPEED * dt);
    const x = rider.at.x + (dx / length) * stride;
    const z = rider.at.z + (dz / length) * stride;
    if (!rider.pushing && this.inTheWay(rider, x, z, onTheDeck)) {
      rider.held += dt;
      if (onTheDeck && rider.held > PATIENCE) rider.pushing = true;
      const here = this.floor(rider.at, this.here);
      rider.character.setScriptedPose(here.x, here.y, here.z, rider.facing, 0);
      return 'held';
    }
    rider.held = 0;
    const from = this.floor(rider.at, this.there);
    const { x: fromX, z: fromZ } = from;
    rider.at.x = x;
    rider.at.z = z;
    const here = this.floor(rider.at, this.here);
    if (stride > 1e-6) rider.facing = Math.atan2(here.x - fromX, here.z - fromZ);
    rider.character.setScriptedPose(here.x, here.y, here.z, rider.facing, dt > 0 ? stride / dt : 0);
    return 'walking';
  }

  /** Would a step to (x, z) take her nearer her, or on the platform another child, than their bodies? */
  private inTheWay(rider: Rider, x: number, z: number, onTheDeck: boolean): boolean {
    const nearer = (ox: number, oz: number, reach: number): boolean => {
      const after = Math.hypot(x - ox, z - oz);
      return after < reach && after < Math.hypot(rider.at.x - ox, rider.at.z - oz);
    };
    if (this.herIsHere && Math.abs(this.her.y - this.deps.station.floor(x, z)) < 1.3 && nearer(this.her.x, this.her.z, ME_AND_HER)) return true;
    return onTheDeck && this.riders.some((o) => o !== rider && ON_THE_DECK.has(o.phase) && nearer(o.at.x, o.at.z, ME_AND_YOU));
  }

  private hop(rider: Rider, dt: number): boolean {
    rider.hop += dt;
    const u = Math.min(1, rider.hop / HOP_SECONDS);
    const at = this.here.lerpVectors(rider.from, rider.to, smoothstep(0, 1, u));
    at.y += Math.sin(Math.PI * u) * HOP_LIFT; // flat-ok: a cartoon hop between two places a stride apart
    rider.facing = Math.atan2(rider.to.x - rider.from.x, rider.to.z - rider.from.z);
    rider.character.setScriptedPose(at.x, at.y, at.z, rider.facing, 0);
    return u >= 1;
  }
}
