import { Quaternion, Vector3 } from 'three';
import { NPC_RADIUS, PLAYER_RADIUS } from '../../core/constants';
import { smoothstep } from '../../core/mathUtils';
import type { NpcCharacter } from '../../entities/npc/NpcCharacter';
import type { Car } from './Coaster';
import type { LiftGuest, RideLift } from '../lift/RideLift';
import {
  FLIGHTS_Z0,
  LANDING_Z1,
  LOWER_FLIGHT_X1,
  SIDE_SIGN,
  STATION_FOOT,
  STATION_LIFT,
  STATION_STAIRS_TOP,
  STATION_WAY_OUT,
  STATION_WAY_UP,
  UPPER_FLIGHT_X0,
  nearTheGate,
  type StationSide,
} from './cruiserStation';
import { STATION_PLATFORM_HALF_LENGTH, STATION_PLATFORM_INNER_X, STATION_PLATFORM_OUTER_X } from './cruiserStationDimensions';
import type { CruiserBoarder, CruiserPassenger, CruiserService } from './cruiserService';

/** A point of the station's own frame (`cruiserStation.ts`): x across the deck from the track, z along it. */
interface Local {
  readonly x: number;
  readonly z: number;
}

/** What the riders need of the ride, answered by `Coaster`. */
export interface CruiserDeck {
  /** The world point on the station's floor — ground, step, landing or deck — at a point of its frame. */
  floorAt(x: number, z: number, into: Vector3): Vector3;
  /** A world point, in the station's frame. */
  toStation(world: Vector3): Local;
  /** The car standing in the station, if one is. */
  stationCar(): Car | null;
  /** Where a rider's feet go in a seat of a car, world metres. */
  seatAt(car: Car, seat: number, into: Vector3): Vector3;
  /** May a child of the crowd take this seat now? She comes first (`Coaster.mayClaim`). */
  mayClaim(car: Car, seat: number): boolean;
  /** Her feet while she is on foot, or null. */
  herFeet(): Vector3 | null;
  /** How a seat of a train faces: the yaw and whole turn of the car it is in, which on a bend is not the front car's. */
  seatTurn(car: Car, seat: number, into: Quaternion): number;
  /** The lift beside a platform's stairs: the way up or down for a child in a wheelchair. */
  lift(side: StationSide): RideLift | null;
}

type Phase =
  | 'atFoot' // handed over at the foot of the entry stairs, waiting for them
  | 'climb' // up them, onto the entry platform
  | 'toSpot' // across it to her place to wait
  | 'waiting' // there, for a car with a seat
  | 'toCar' // to the platform's edge beside her seat
  | 'hopIn'
  | 'riding'
  | 'hopOut' // out of the car, onto the exit platform
  | 'toTop' // across it to just inside the gate
  | 'atTop' // there, waiting for the exit stairs
  | 'descend' // through the gate, down the exit stairs, and off at their foot
  | 'inLift' // up to the entry platform or down from the exit, a child in a wheelchair
  | 'back'; // back the way she came on a staircase, to let her by

interface Rider {
  readonly character: NpcCharacter;
  readonly ticket: number;
  phase: Phase;
  /** Where to wait once `back` is done. */
  resume: 'atFoot' | 'atTop';
  /** Where she is, in the station's frame. Her height is kept apart, eased onto each step. */
  at: Local;
  y: number;
  /** The way she faces, as the pose was last written. */
  facing: number;
  path: Local[];
  leg: number;
  /** Seconds she has been held up by her (on the stairs) or another child (on the deck), this walk. */
  held: number;
  /** Who held her up this frame: her, another child, or nobody. */
  heldBy: 'her' | Rider | null;
  /** On the deck, kept waiting by her past {@link DECK_PATIENCE}: she walks on past her for the rest of this walk. */
  pastHer: boolean;
  /** Her trip in a platform's lift, while she is on one, and whose lift it is. */
  lift: { readonly by: RideLift; readonly guest: LiftGuest; readonly side: StationSide } | null;
  spot: number | null;
  car: Car | null;
  seat: number;
  hop: number;
  readonly from: Vector3;
  readonly to: Vector3;
}

// The entry platform, in the station's frame: the edge beside the cars, a lane
// along it, and the places to wait — far from the head of the stairs and from
// where she is stood to wait (`STATION_ENTRY_SPOT`, x 3.8 z 1.4), each more
// than her body and one of theirs from it, and a body from the lane. The exit
// platform is its mirror (x < 0): out of the car at its edge, and across it to
// the gate.
/** A platform's edge beside the car, where a rider hops in or out from — hers too (`Coaster`'s moves). */
export const BOARD_X = STATION_PLATFORM_INNER_X + 0.6;
const LANE_X = 2.6;
const WAIT_X = STATION_PLATFORM_OUTER_X - 0.6;
const WAIT_SPOTS: readonly Local[] = [
  { x: WAIT_X, z: -2.3 },
  { x: WAIT_X, z: -0.9 },
];
/** Where a climber's way onto the platform leaves the head of the stairs. */
const OFF_THE_TOP: Local = { x: 4.2, z: 1.6 };
/** Just inside the exit's gate, to one side of it: where the ones going down wait their turn for the exit stairs. */
const TOP_WAIT: Local = { x: STATION_STAIRS_TOP.x, z: STATION_STAIRS_TOP.z - 0.4 };
/** Foot of the entry's lower flight to the head of its upper: `STATION_WAY_UP` without its first point (on the ground) or last (where she is stood to wait). */
const UP_THE_STAIRS: readonly Local[] = STATION_WAY_UP.slice(1, -1).map(({ x, z }) => ({ x, z }));
/** Through the gate and down the exit stairs, and a step off their bottom tread: where the ride hands her back. */
const DOWN_THE_STAIRS: readonly Local[] = STATION_WAY_OUT.map(({ x, z }) => ({ x, z }));
const WALK_SPEED = 1.5;
export const HOP_SECONDS = 0.7;
/** A hop over the deck's rail into the car, and out — a cartoon one: the rail is closed on the track side. */
export const HOP_LIFT = 1.2;
/** How far along the deck from beside her seat she will hop in or out from, when beside it is taken. */
const ALONG_THE_DECK = 1.2;
/** Held up this long on the stairs by her, a child goes back to where she started and lets her by. */
const GIVE_WAY = 1;
/** Held up this long on the deck by her, or by a child she is holding up in turn, she walks on past (see `inTheWay`). */
const DECK_PATIENCE = 2;
const ME_AND_HER = PLAYER_RADIUS + NPC_RADIUS + 0.05;
const ME_AND_YOU = 2 * NPC_RADIUS;
/** The phases spent standing or walking on the deck, or about to land on it: the places the next child in or out keeps clear of. */
const ON_THE_DECK: ReadonlySet<Phase> = new Set<Phase>(['toSpot', 'waiting', 'toCar', 'toTop', 'atTop', 'hopOut']);
/** Going through the exit's one-way gate: the ones it opens for. Not the ones waiting inside it for the stairs. */
const LEAVING: ReadonlySet<Phase> = new Set<Phase>(['descend']);
/** On her feet — anywhere, the stairs too: the ones a child walking the deck keeps a body apart from. */
const ON_FOOT: ReadonlySet<Phase> = new Set<Phase>(['atFoot', 'climb', 'toSpot', 'waiting', 'toCar', 'toTop', 'atTop', 'descend', 'back']);
/** The phases that hold, or are coming for, one of the deck's places to wait. */
const QUEUING: ReadonlySet<Phase> = new Set<Phase>(['atFoot', 'climb', 'toSpot', 'waiting', 'toCar', 'hopIn']);
/** How many of the crowd are put on her train when nobody is waiting on the deck as she boards. */
const SUMMONED = 3;
/** How far from the foot of the stairs a child may be and still be put on her train, metres: the park round the ride, not another building. */
const SUMMON_REACH = 100;

/**
 * **The Sky Cruiser's own riders, from the foot of the entry stairs to the foot
 * of the exit stairs** — the ride's half of `CruiserTrip`. Jim, 17 Dec 2026:
 * *"NPCs should climb the stairs to get on the ride"*, *"npcs or the player get
 * the next car"*, and *"there should be two platforms - one on each side of
 * the track for entry and exit"*.
 *
 * A child at the foot of the entry stairs holding a ticket is the ride's until
 * she is down the exit stairs: walked up a tread at a time, stood on the entry
 * platform to wait, walked to its edge beside her seat and hopped in; carried
 * round; hopped out onto the exit platform, across it, through the one-way
 * gate and down. Scripted throughout (`NpcCharacter.beginScripted`), the
 * arrival bus's way, so a walk the ride writes never jams on a flight.
 *
 * Each staircase takes one of the crowd at a time going its way, none sets off
 * on one while she is on it or at its foot, and one she meets on it goes back
 * to where it started to let her by. On a platform a child steps no nearer
 * her, or another child there, than their two bodies; she can always walk
 * round.
 */
export class CruiserRiders implements CruiserService {
  readonly foot: { readonly x: number; readonly z: number };
  readonly liftFoot: { readonly x: number; readonly z: number };
  private readonly deck: CruiserDeck;
  private readonly riders: Rider[] = [];
  /** Tickets given and not yet given back: true once the ride has had her. */
  private readonly tickets = new Map<number, boolean>();
  private readonly done = new Set<number>();
  private nextTicket = 1;
  private readonly here = new Vector3();
  private readonly there = new Vector3();
  private readonly turn = new Quaternion();
  /** The crowd, as `carry` was last handed it — for {@link fillTrain}, which she can ask for between frames. */
  private crowd: readonly NpcCharacter[] = [];
  /** Her train, and the seats in it to fill, until the crowd is here to fill them from ({@link fillTrain}). */
  private filling: { readonly car: Car; readonly seats: readonly number[] } | null = null;
  /** Scratch for {@link summon}: the children it could seat, nearest first. */
  private readonly summonable: { readonly character: NpcCharacter; readonly reach: number }[] = [];

  constructor(deck: CruiserDeck) {
    this.deck = deck;
    const foot = deck.floorAt(STATION_FOOT.x, STATION_FOOT.z, new Vector3());
    this.foot = { x: foot.x, z: foot.z };
    const aside = deck.lift('entry')?.asideAt(0) ?? foot;
    this.liftFoot = { x: aside.x, z: aside.z };
  }

  join(): number | null {
    let queuing = 0;
    for (const taken of this.tickets.values()) if (!taken) queuing += 1;
    for (const rider of this.riders) if (QUEUING.has(rider.phase) || rider.lift?.side === 'entry' || (rider.phase === 'back' && rider.resume === 'atFoot')) queuing += 1;
    if (queuing >= WAIT_SPOTS.length) return null;
    const ticket = this.nextTicket;
    this.nextTicket += 1;
    this.tickets.set(ticket, false);
    return ticket;
  }

  finished(ticket: number): boolean {
    if (this.done.delete(ticket)) return true;
    return !this.tickets.has(ticket);
  }

  leave(ticket: number): void {
    this.tickets.delete(ticket);
    this.done.delete(ticket);
    const rider = this.riders.find((r) => r.ticket === ticket);
    if (rider) this.letGo(rider);
  }

  /** Each child the ride has, by what she is doing — for instruments. */
  phases(): readonly string[] {
    return this.riders.map((r) => r.phase);
  }

  /**
   * Once a frame, after the cars have moved and before the crowd's own update
   * (which commits each child's pose to its instance buffer): take up the
   * children waiting at the foot, and walk, seat and carry the rest.
   */
  carry(characters: readonly NpcCharacter[], dt: number): void {
    this.crowd = characters;
    if (this.filling) this.fill();
    for (const character of characters) {
      const ticket = (character.driver as Partial<CruiserPassenger>).cruiserTicket;
      if (ticket === null || ticket === undefined || this.tickets.get(ticket) !== false) continue;
      this.take(character, ticket);
    }
    for (const rider of [...this.riders]) {
      const ticket = (rider.character.driver as Partial<CruiserPassenger>).cruiserTicket;
      if (ticket !== rider.ticket) this.leave(rider.ticket);
      else this.step(rider, dt);
    }
  }

  /**
   * **Her train, filled** — Jim, 19 Dec 2026: *"make the sky ride multi-car
   * trains … fill up with waiting children. If nobody waiting, on the player
   * riding, summon a few NPCs instantly to move onto it."* Asked by `Coaster`
   * as she boards, with the seats left free (hers and her pet's taken): every
   * child waiting on the entry platform hops in; with nobody there, the
   * nearest few of the crowd are seated at once. The train waits for anyone
   * still in the air ({@link fillPending}, and the `'claimed'` seats).
   */
  fillTrain(car: Car, seats: readonly number[]): void {
    this.filling = { car, seats };
    if (this.crowd.length > 0) this.fill();
  }

  /** True while her train is still to be filled — before the crowd has been seen once, on the first frame of a deep link. */
  get fillPending(): boolean {
    return this.filling !== null;
  }

  /** Is a child in the air, getting into this car or out of it? */
  hopping(car: Car): boolean {
    return this.riders.some((rider) => rider.car === car && (rider.phase === 'hopIn' || rider.phase === 'hopOut'));
  }

  private fill(): void {
    const filling = this.filling;
    this.filling = null;
    if (!filling || filling.car.phase !== 'station') return;
    const { car } = filling;
    const free = filling.seats.filter((seat) => car.seats[seat] === 'empty');
    let hopped = 0;
    // Everyone waiting on the deck hops straight in, over the rail.
    for (const rider of this.riders) {
      if (free.length === 0) break;
      if (rider.phase !== 'waiting' && rider.phase !== 'toSpot') continue;
      const seat = free.shift()!;
      rider.car = car;
      rider.seat = seat;
      car.seats[seat] = 'claimed';
      car.claimedAt[seat] = car.dwell;
      rider.phase = 'hopIn';
      rider.hop = 0;
      rider.from.set(rider.character.position.x, rider.y, rider.character.position.z);
      hopped += 1;
    }
    if (hopped === 0) this.summon(car, free);
  }

  /** **A few of the crowd, onto her train at once** — the nearest free to go, each into a seat and riding. */
  private summon(car: Car, free: number[]): void {
    const summonable = this.summonable;
    summonable.length = 0;
    for (const character of this.crowd) {
      if (character.scripted) continue;
      if (typeof (character.driver as Partial<CruiserBoarder>).boardCruiser !== 'function') continue;
      const reach = Math.hypot(character.position.x - this.foot.x, character.position.z - this.foot.z);
      if (reach <= SUMMON_REACH) summonable.push({ character, reach });
    }
    summonable.sort((a, b) => a.reach - b.reach);
    let seated = 0;
    for (const { character } of summonable) {
      if (seated >= SUMMONED || free.length === 0) break;
      const ticket = this.nextTicket;
      if (!(character.driver as unknown as CruiserBoarder).boardCruiser(ticket)) continue;
      this.nextTicket += 1;
      this.tickets.set(ticket, true);
      const seat = free.shift()!;
      character.beginScripted();
      const at = this.deck.seatAt(car, seat, new Vector3());
      this.riders.push({
        character,
        ticket,
        phase: 'riding',
        resume: 'atTop',
        at: this.deck.toStation(at),
        y: at.y,
        facing: 0,
        path: [],
        leg: 0,
        held: 0,
        heldBy: null,
        pastHer: false,
        lift: null,
        spot: null,
        car,
        seat,
        hop: 0,
        from: new Vector3(),
        to: new Vector3(),
      });
      car.seats[seat] = 'aboard';
      const facing = this.deck.seatTurn(car, seat, this.turn);
      character.setScriptedSeat(at.x, at.y, at.z, facing, this.turn);
      seated += 1;
    }
    summonable.length = 0;
  }

  /** Everyone back to the park where they stand: the ride is going. */
  dispose(): void {
    for (const rider of [...this.riders]) this.letGo(rider);
    this.tickets.clear();
    this.done.clear();
    this.filling = null;
  }

  private take(character: NpcCharacter, ticket: number): void {
    this.tickets.set(ticket, true);
    character.beginScripted();
    this.riders.push({
      character,
      ticket,
      phase: 'atFoot',
      resume: 'atFoot',
      at: this.deck.toStation(character.position),
      y: character.position.y,
      facing: 0,
      path: [],
      leg: 0,
      held: 0,
      heldBy: null,
      pastHer: false,
      lift: null,
      spot: null,
      car: null,
      seat: 0,
      hop: 0,
      from: new Vector3(),
      to: new Vector3(),
    });
  }

  /** Back to the park where she stands — the ride is done with her, or she with it. */
  private letGo(rider: Rider): void {
    const index = this.riders.indexOf(rider);
    if (index >= 0) this.riders.splice(index, 1);
    // Her seat, as she left it — and only while it is still hers to give back.
    const car = rider.car;
    const seat = car?.seats[rider.seat];
    // Out of the lift, never left standing in its shaft.
    if (rider.lift) {
      const out = rider.lift.by.dropGuest(rider.lift.guest);
      rider.character.setScriptedPose(out.x, out.y, out.z, rider.facing, 0);
      rider.lift = null;
    }
    const hers =
      ((rider.phase === 'toCar' || rider.phase === 'hopIn') && seat === 'claimed') ||
      (rider.phase === 'riding' && (seat === 'aboard' || seat === 'off')) ||
      (rider.phase === 'hopOut' && seat === 'off');
    if (car && hers) car.seats[rider.seat] = 'empty';
    rider.character.endScripted();
  }

  private walkOn(rider: Rider, phase: Phase, path: readonly Local[]): void {
    rider.phase = phase;
    rider.path = [...path];
    rider.leg = 0;
    rider.held = 0;
    rider.heldBy = null;
    rider.pastHer = false;
  }

  private freeSpot(): number | null {
    for (let spot = 0; spot < WAIT_SPOTS.length; spot += 1) {
      if (!this.riders.some((r) => r.spot === spot)) return spot;
    }
    return null;
  }

  /** Is anybody on a side's stairs — one of the crowd on them, or her on its flights or at its foot? */
  private stairsBusy(side: StationSide): boolean {
    const onThem = (r: Rider): boolean => r.phase === (side === 'entry' ? 'climb' : 'descend') || (r.phase === 'back' && r.resume === (side === 'entry' ? 'atFoot' : 'atTop'));
    if (this.riders.some(onThem)) return true;
    const her = this.deck.herFeet();
    if (!her) return false;
    const at = this.deck.toStation(her);
    const x = at.x * SIDE_SIGN[side];
    const z = at.z;
    const onTheFlights = z > FLIGHTS_Z0 && z <= LANDING_Z1 + 0.5 && x >= UPPER_FLIGHT_X0 - 0.3 && x <= LOWER_FLIGHT_X1 + 0.3;
    const atTheFoot = x > STATION_PLATFORM_OUTER_X && x <= LOWER_FLIGHT_X1 + 0.5 && z > STATION_FOOT.z - 1 && z <= FLIGHTS_Z0;
    return onTheFlights || atTheFoot;
  }

  /** Is one of the crowd leaving the ride at the exit's gate — so it opens (`Coaster`)? */
  leavingAtTheGate(): boolean {
    return this.riders.some((r) => (LEAVING.has(r.phase) || (r.phase === 'back' && r.resume === 'atTop')) && nearTheGate(r.at.x, r.at.z, NPC_RADIUS));
  }

  /**
   * **Into a platform's lift, if it is free** — a child in a wheelchair, who
   * never takes the stairs (Jim, 19 Dec 2026). It takes one person at a time,
   * and her first (`RideLift.takeGuest`): until then she waits beside the door.
   */
  private callLift(rider: Rider, side: StationSide): boolean {
    const by = this.deck.lift(side);
    const guest = by?.takeGuest(side === 'entry' ? 0 : 1);
    if (!by || !guest) return false;
    rider.lift = { by, guest, side };
    rider.phase = 'inLift';
    return true;
  }

  private step(rider: Rider, dt: number): void {
    switch (rider.phase) {
      case 'inLift': {
        const lift = rider.lift;
        if (!lift) return this.letGo(rider);
        const { at, facing, pace, done } = lift.guest;
        rider.facing = facing;
        rider.y = at.y;
        rider.at = this.deck.toStation(at);
        rider.character.setScriptedPose(at.x, at.y, at.z, facing, pace);
        if (!done) return;
        rider.lift = null;
        if (lift.side === 'exit') return this.handBack(rider);
        const spot = WAIT_SPOTS[rider.spot ?? 0]!;
        this.walkOn(rider, 'toSpot', [{ x: rider.at.x, z: spot.z }, spot]);
        return;
      }

      case 'atFoot': {
        if (rider.character.usesWheelchair) {
          this.stand(rider, dt, { x: STATION_LIFT.x, z: STATION_LIFT.z });
          const spot = this.freeSpot();
          if (spot !== null && this.callLift(rider, 'entry')) rider.spot = spot;
          return;
        }
        this.stand(rider, dt, UP_THE_STAIRS[0]!);
        if (this.stairsBusy('entry')) return;
        const spot = this.freeSpot();
        if (spot === null) return;
        rider.spot = spot;
        this.walkOn(rider, 'climb', [...UP_THE_STAIRS, OFF_THE_TOP]);
        return;
      }

      case 'climb':
      case 'descend': {
        const going = this.walk(rider, dt, false);
        if (going === 'arrived' && rider.phase === 'climb') {
          const spot = WAIT_SPOTS[rider.spot ?? 0]!;
          // The far place by the lane, so the walk never passes through whoever waits at the near one.
          this.walkOn(rider, 'toSpot', spot === WAIT_SPOTS[0] ? [{ x: LANE_X, z: OFF_THE_TOP.z - 0.7 }, { x: LANE_X, z: spot.z }, spot] : [spot]);
        } else if (going === 'arrived') {
          this.handBack(rider);
        } else if (going === 'held' && rider.held > GIVE_WAY) {
          const climbing = rider.phase === 'climb';
          if (climbing) rider.spot = null;
          rider.resume = climbing ? 'atFoot' : 'atTop';
          const start = climbing ? { x: STATION_FOOT.x, z: STATION_FOOT.z } : TOP_WAIT;
          this.walkOn(rider, 'back', [...rider.path.slice(0, rider.leg).reverse(), start]);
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
        const spot = WAIT_SPOTS[rider.spot ?? 0]!;
        this.stand(rider, dt, { x: 0, z: spot.z });
        const car = this.deck.stationCar();
        // One at a time to the train, so a child walking to her seat never meets one hopping into the next.
        if (!car || this.riders.some((r) => r.phase === 'toCar' || r.phase === 'hopIn')) return;
        for (let seat = 0; seat < car.seats.length; seat += 1) {
          if (!this.deck.mayClaim(car, seat)) continue;
          rider.seat = seat;
          const board = this.besideTheSeat(rider, car, 'entry');
          if (!board) return;
          car.seats[seat] = 'claimed';
          car.claimedAt[seat] = car.dwell;
          rider.car = car;
          this.walkOn(rider, 'toCar', [{ x: LANE_X, z: spot.z }, { x: LANE_X, z: board.z }, board]);
          return;
        }
        return;
      }

      case 'toCar': {
        const car = rider.car;
        if (!car || car.phase !== 'station' || car.seats[rider.seat] !== 'claimed') {
          // Gone without her (she was held up past `BOARD_TIMEOUT`): back to her place, for the next.
          rider.car = null;
          const spot = WAIT_SPOTS[rider.spot ?? 0]!;
          this.walkOn(rider, 'toSpot', [{ x: LANE_X, z: rider.at.z }, { x: LANE_X, z: spot.z }, spot]);
          return;
        }
        if (this.walk(rider, dt, true) !== 'arrived') return;
        rider.phase = 'hopIn';
        rider.hop = 0;
        rider.from.set(rider.character.position.x, rider.y, rider.character.position.z);
        // A hop takes a moment: the claim's clock starts again, so the car never leaves with her in the air.
        car.claimedAt[rider.seat] = car.dwell;
        return;
      }

      case 'hopIn': {
        const car = rider.car;
        if (!car) return this.letGo(rider);
        this.deck.seatAt(car, rider.seat, rider.to);
        if (!this.hop(rider, dt)) return;
        car.seats[rider.seat] = 'aboard';
        rider.spot = null;
        rider.phase = 'riding';
        return;
      }

      case 'riding': {
        const car = rider.car;
        if (!car) return this.letGo(rider);
        const landing = car.phase === 'station' && car.seats[rider.seat] === 'off' ? this.besideTheSeat(rider, car, 'exit') : null;
        if (landing) {
          rider.phase = 'hopOut';
          rider.hop = 0;
          this.deck.seatAt(car, rider.seat, rider.from);
          this.deck.floorAt(landing.x, landing.z, rider.to);
          rider.at = landing;
          return;
        }
        const seat = this.deck.seatAt(car, rider.seat, this.here);
        const facing = this.deck.seatTurn(car, rider.seat, this.turn);
        rider.character.setScriptedSeat(seat.x, seat.y, seat.z, facing, this.turn);
        return;
      }

      case 'hopOut': {
        if (!this.hop(rider, dt)) return;
        rider.y = rider.to.y;
        // Out, and her seat is free: where the next child hops in from is
        // chosen clear of where she landed (`besideTheSeat`).
        const car = rider.car;
        if (car && car.seats[rider.seat] === 'off') car.seats[rider.seat] = 'empty';
        rider.car = null;
        // Across the exit platform by its lane, clear of the car's edge where the next one lands.
        // Or, in a wheelchair, the other way: to beside the lift's top door.
        const lift = rider.character.usesWheelchair ? this.deck.lift('exit') : null;
        const wait = lift ? this.deck.toStation(lift.asideAt(1)) : TOP_WAIT;
        this.walkOn(rider, 'toTop', [{ x: -LANE_X, z: rider.at.z }, { x: -LANE_X, z: wait.z }, { x: wait.x, z: wait.z }]);
        return;
      }

      case 'toTop':
        if (this.walk(rider, dt, true) === 'arrived') rider.phase = 'atTop';
        return;

      case 'atTop':
        if (rider.character.usesWheelchair && this.deck.lift('exit')) {
          this.stand(rider, dt, { x: -STATION_LIFT.x, z: STATION_LIFT.z });
          this.callLift(rider, 'exit');
          return;
        }
        this.stand(rider, dt, DOWN_THE_STAIRS[1]!);
        if (!this.stairsBusy('exit')) this.walkOn(rider, 'descend', DOWN_THE_STAIRS);
        return;
    }
  }

  /** Down on the ground at the end of her go: her ticket is done, and the park has her back. */
  private handBack(rider: Rider): void {
    this.tickets.delete(rider.ticket);
    this.done.add(rider.ticket);
    this.letGo(rider);
  }

  /**
   * **Where she hops in from (the entry platform), or out to (the exit)**: on
   * that platform's edge beside her seat, else a step further onto it, else a
   * step along it either way. Clear of her — put down at the exit's door,
   * beside the seats, off every ride — and of every other child on a platform
   * or landing on one. Null while there is nowhere: a child getting out stays
   * in her seat, still `'off'`, so the car waits; one getting in waits her turn.
   */
  private besideTheSeat(rider: Rider, car: Car, side: StationSide): Local | null {
    const beside = this.boardSpot(car, rider.seat);
    const sign = SIDE_SIGN[side];
    const her = this.deck.herFeet();
    const herAt = her ? this.deck.toStation(her) : null;
    for (const along of [0, -ALONG_THE_DECK, ALONG_THE_DECK]) {
      const z = beside.z + along;
      if (Math.abs(z) > STATION_PLATFORM_HALF_LENGTH - NPC_RADIUS - 0.1) continue;
      for (const x of [sign * BOARD_X, sign * (BOARD_X + 0.85)]) {
        if (herAt && Math.hypot(herAt.x - x, herAt.z - z) < ME_AND_HER) continue;
        const crowded = this.riders.some(
          (other) =>
            other !== rider &&
            ON_THE_DECK.has(other.phase) &&
            Math.hypot(other.at.x - x, other.at.z - z) < ME_AND_YOU,
        );
        if (!crowded) return { x, z };
      }
    }
    return null;
  }

  /** On the deck's edge beside a seat of the car standing in the station, in the station's frame. */
  private boardSpot(car: Car, seat: number): Local {
    const at = this.deck.toStation(this.deck.seatAt(car, seat, this.there));
    return { x: BOARD_X, z: at.z };
  }

  /** Stood where she is, turned to look at a point of the station's frame. */
  private stand(rider: Rider, dt: number, toward: Local): void {
    const here = this.ground(rider, dt);
    const there = this.deck.floorAt(toward.x, toward.z, this.there);
    rider.facing = Math.atan2(there.x - here.x, there.z - here.z);
    rider.character.setScriptedPose(here.x, rider.y, here.z, rider.facing, 0);
  }

  /** Her feet where she stands, and her height eased onto the floor there — a tread's rise taken as a step, not a snap. */
  private ground(rider: Rider, dt: number): Vector3 {
    const here = this.deck.floorAt(rider.at.x, rider.at.z, this.here);
    // flat-ok: one column: her eased height against the floor under her own feet
    rider.y += (here.y - rider.y) * Math.min(1, dt * 14);
    return here;
  }

  /**
   * One frame along her path, at a walk: `'held'` if the step would take her
   * nearer her than their two bodies (anywhere), or nearer another child on
   * the deck than theirs (`deckToo`).
   */
  private walk(rider: Rider, dt: number, deckToo: boolean): 'walking' | 'held' | 'arrived' {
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
    const next = { x: rider.at.x + (dx / length) * stride, z: rider.at.z + (dz / length) * stride };
    const heldBy = this.inTheWay(rider, next, deckToo);
    if (heldBy) {
      rider.held += dt;
      rider.heldBy = heldBy;
      // Kept waiting by her on the deck: she walks on past her, and keeps
      // going for the rest of this walk. Let go after one stride instead (the
      // hold clock restarts on every step), a child stuck behind her crept
      // 2 cm every 2 s, parked in the lane for the next child to walk into.
      if (heldBy === 'her' && deckToo && rider.held > DECK_PATIENCE) rider.pastHer = true;
      const here = this.ground(rider, dt);
      rider.character.setScriptedPose(here.x, rider.y, here.z, rider.facing, 0);
      return 'held';
    }
    rider.held = 0;
    rider.heldBy = null;
    const from = this.deck.floorAt(rider.at.x, rider.at.z, this.there);
    const fromX = from.x;
    const fromZ = from.z;
    rider.at = next;
    if (stride >= length - 1e-3) rider.leg += 1;
    const here = this.ground(rider, dt);
    if (stride > 1e-6) rider.facing = Math.atan2(here.x - fromX, here.z - fromZ);
    rider.character.setScriptedPose(here.x, rider.y, here.z, rider.facing, dt > 0 ? stride / dt : 0);
    return rider.leg >= rider.path.length ? 'arrived' : 'walking';
  }

  private inTheWay(rider: Rider, next: Local, deckToo: boolean): 'her' | Rider | null {
    const nearer = (other: Local, reach: number): boolean => {
      const after = Math.hypot(next.x - other.x, next.z - other.z);
      return after < reach && after < Math.hypot(rider.at.x - other.x, rider.at.z - other.z);
    };
    // On the deck, a child kept waiting by her walks on, brushing past her
    // (`pastHer`): the deck is 2.6 m across and she, stood at the door in its
    // middle (where the lane passes 0.3 m from her), leaves nobody room to go
    // round. Her body is pushed aside by the child's, as in any crowd. On the
    // stairs a child never does: it goes back down to let her by (`GIVE_WAY`).
    const her = this.deck.herFeet();
    // flat-ok: a same-deck test between two people a step apart; the planet leans that by a few cm, against 1.3 m of slack and a 1.5 m storey
    if (!rider.pastHer && her && Math.abs(her.y - rider.y) < 1.3 && nearer(this.deck.toStation(her), ME_AND_HER)) return 'her';
    if (!deckToo) return null;
    // Another child she waits for — unless that one is waiting for her, or for
    // somebody who is, however many there are in the ring: that would be for
    // ever, the platform full and the cars behind held with it. Then, after a
    // moment, she walks on. Only then: brushing past a child who was merely stood in the way put two of
    // the crowd 0.39 m apart (seed 5, 17 Dec).
    for (const other of this.riders) {
      if (other === rider || !ON_FOOT.has(other.phase) || !nearer(other.at, ME_AND_YOU)) continue;
      if (rider.held > DECK_PATIENCE && this.waitsOn(other, rider)) continue;
      return other;
    }
    return null;
  }

  /** Is one child held up by another — or by somebody who is, and so on? */
  private waitsOn(one: Rider, other: Rider): boolean {
    let next = one.heldBy;
    for (let i = 0; i < this.riders.length && next !== null && next !== 'her'; i += 1) {
      if (next === other) return true;
      next = next.heldBy;
    }
    return false;
  }

  /** One frame of a hop from `from` to `to`, over the rail: true once she has landed. */
  private hop(rider: Rider, dt: number): boolean {
    rider.hop += dt;
    const u = Math.min(1, rider.hop / HOP_SECONDS);
    const s = smoothstep(0, 1, u);
    const x = rider.from.x + (rider.to.x - rider.from.x) * s;
    const z = rider.from.z + (rider.to.z - rider.from.z) * s;
    // flat-ok: a straight lerp between two world points, not a height
    const y = rider.from.y + (rider.to.y - rider.from.y) * s + Math.sin(Math.PI * u) * HOP_LIFT;
    rider.facing = Math.atan2(rider.to.x - rider.from.x, rider.to.z - rider.from.z);
    rider.character.setScriptedPose(x, y, z, rider.facing, 0);
    return u >= 1;
  }
}
