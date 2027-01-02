import { Group, Quaternion, Vector3, type Object3D, type PerspectiveCamera } from 'three';
import { CloseUp } from '../../art/closeUp';
import type { FrameContext } from '../../core/types';
import type { CompanionSeat, Player, RideHolder } from '../../entities/Player';
import { KID_EYE_HEIGHT, KID_HIP_HEIGHT } from '../../art/models/kid';
import { highlightObject } from '../highlight';
import { pressAction, type InteractZone } from '../interact';
import { RideShots } from './shots';
import { keepRigidOnSphere } from '../geo/warp';
import type { RideLift } from '../lift/RideLift';
import type { NpcCharacter } from '../../entities/npc/NpcCharacter';
import { RideMoods, type RideMood, type RideThrill } from './mood';
import { ThrillRiders } from './riders';
import { setThrillRideService, type ThrillRideName } from './service';
import type { RidePlace } from './frame';
import type { StationSpots } from './station';
import type { CoursePose, RideCourse, RideEnvelope, RideShot, ShotCut, ThrillRideSystem } from './types';
import type { Actor, ParkPlayers } from '../players';
import { aboard, lookWith, Riders, type Boarding } from '../rides/aboard';
import { Passenger } from '../rides/passenger';

/** One place to sit: which car of the train, and where its rider's feet go in that car's frame. */
export interface RideSeat {
  readonly car: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** How several trains share one track, in seconds: see {@link ThrillRide}. */
export interface RideTiming {
  /** How long after the first each comes to the platform, as the park opens. */
  readonly lags: readonly number[];
  /** The least time between one leaving the platform and the next stopping there. */
  readonly clear: number;
  /** How long one stands there with nobody getting on, when they are evenly spread. */
  readonly stand: number;
}

export interface ThrillRideOptions {
  readonly name: ThrillRideName;
  /** "Rollercoaster": the chip reads "Ride Rollercoaster". */
  readonly title: string;
  readonly place: RidePlace;
  /** As designed; the ride curves it with the ground. */
  readonly course: RideCourse;
  /**
   * **The trains, each its cars from first to last** (the flume's are one log
   * each), and metres from one car to the next. Any of them may be ridden, so
   * {@link seats} are those of every one.
   */
  readonly trains: readonly (readonly Object3D[])[];
  readonly pitch: number;
  /** How the trains share the one track. One train alone needs none. */
  readonly timing?: RideTiming;
  /** The space a full car sweeps. */
  readonly envelope: RideEnvelope;
  /** How many children each train should have in it. Left out, whoever comes by. */
  readonly company?: number;
  /** Where riders gasp and cheer. Left out, the train's own tilt says. */
  readonly thrills?: readonly RideThrill[];
  /** While true, and with her not riding, everything stands still: she is in its way. */
  readonly hold?: () => boolean;
  /** Hers first, then her pet's beside her, then everyone else's. */
  readonly seats: readonly RideSeat[];
  readonly station: StationSpots;
  readonly lift: RideLift;
  readonly shots: readonly RideShot[];
  /** In the first car's frame: where the camera that looks back at her is bolted. */
  readonly herEye: readonly [number, number, number];
  /** How fast the ride goes and whether she is on it, each frame she is: its wind and its wheels. */
  readonly sound?: { start(): void; update(speed: number, dt: number): void; stop(): void };
}

/** Seconds a train stands in the station: while her view goes into her eyes, and with nobody getting on. */
const HER_WAIT = 2.2;
const EMPTY_WAIT = 16;
/** …and with one child in it and the other on the platform or the stairs, who may get in beside her. */
const FRIEND_WAIT = 12;
/** …and with children sat in it and her on the platform, who may be about to get in. */
const LONGEST_WAIT = 30;
/** How far a pet bounces off its cushion when the ride drops, metres. */
const PET_BOUNCE = 0.16;
/** How long pulling away and rolling in take: the course is run at its own pace between. */
const PULL_AWAY = 1.6;
const ROLL_IN = 0.8;
const CREEP = 0.06;
/** A train always stands this long at least: time for whoever came round in it to hop out. */
const LEAST_STAND = 3;
/** …and nobody starts to hop into one that must go sooner than this. */
const HOP_ROOM = 1;

/** Seconds until a train with `left` of its lap to run stands at the platform, rolling in and all. */
const untilStopped = (left: number): number => {
  const rolling = ROLL_IN * (1 - CREEP);
  const roll = (from: number): number => ROLL_IN * Math.log((CREEP + from / ROLL_IN) / CREEP);
  return left > rolling ? left - rolling + roll(rolling) : roll(Math.max(0, left));
};

/** One train's own clock. */
interface Run {
  /** Seconds into its lap, or null standing at the platform. */
  lap: number | null;
  /** How long it has stood there. */
  stood: number;
}
const REACH = 9;

/**
 * **A big ride, running**: a train round a fixed course by the clock, her in
 * the front of it, and the view cut between her eyes, her face and the train
 * going by (`shots.ts`). The rollercoaster and the log flume are this with
 * their own course, cars and station.
 *
 * **Several trains share the track by time alone.** Every lap is run the same,
 * so two that leave the platform far enough apart in time are apart all the way
 * round, and the platform is the only place one could meet another. So one
 * standing there goes, whoever is still on the platform, in time for it to be
 * clear when the next comes in ({@link RideTiming.clear}). No train ever waits
 * anywhere else, and nothing holds up her own ride.
 */
export class ThrillRide implements ThrillRideSystem {
  readonly name: ThrillRideName;
  readonly group: Group;
  readonly shots: RideShots;
  /** All that moves round the track: the culler follows each. */
  readonly cars: readonly Object3D[];
  onRideChange: ((riding: boolean) => void) | null = null;
  onCut: ShotCut | null = null;

  private readonly options: ThrillRideOptions;
  private readonly course: RideCourse;
  /** Who is playing: either child may ride, one at a time (first come, first served: it has one front seat). */
  private readonly who = new Riders();
  /** The child in it, while one is. */
  private rider: Actor | null = null;
  /** What her screen is told while she rides (`rides/aboard.ts`): the shots' one camera, cut as the ride goes. */
  private boarding: Boarding | null = null;
  private riding = false;
  /**
   * **The other child, in the seat beside her** (two playing): both in one
   * train is one picture of both from outside. With two playing that seat is
   * always the other child's, and each one's pets ride in her backpack.
   */
  private friend: Passenger | null = null;
  /** The train {@link friend} is in: hers still if the first child gets off and she rides on. */
  private friendsTrain = 0;

  /** The child riding, or else player one: whose feet the platform and the crowd ask after. */
  private get player(): Player | null {
    return (this.rider ?? this.who.first)?.player ?? null;
  }
  /** Her smooth edges, made as the ride sets off and worn in the shots that face her. */
  private closeUp: CloseUp | null = null;
  private readonly runs: readonly Run[];
  /** The train she is in, or else the last that stopped at the platform. */
  private front = 0;
  /** Seconds since a train last left the platform. */
  private sinceLeft = Infinity;
  private readonly riders: ThrillRiders;
  /** One for each train. */
  private readonly moods: readonly RideMoods[];
  /** Her eyes' mount, in whichever car she gets into. */
  private readonly eyes: Group;
  private elapsed = 0;
  private readonly pose: CoursePose = { position: new Vector3(), turn: new Quaternion() };
  private readonly at = new Vector3();
  private readonly turn = new Quaternion();
  private readonly ahead = new Vector3();

  constructor(options: ThrillRideOptions) {
    this.options = options;
    this.name = options.name;
    this.group = options.place.root;
    this.course = options.place.curvedCourse(options.course);
    // Whole on the track, wherever they are on it: never curved with what stands still.
    this.cars = options.trains.flat();
    for (const car of this.cars) this.group.add(keepRigidOnSphere(car));
    this.runs = options.trains.map((_, train) => ({ lap: train === 0 ? null : options.course.seconds - options.timing!.lags[train]!, stood: 0 }));
    const seat = options.seats[0]!;
    const car = this.carOf(seat);
    // A camera looks down its own −Z and a car goes along its +Z.
    const eyes = new Group();
    eyes.position.set(seat.x, seat.y, seat.z);
    eyes.rotation.y = Math.PI;
    car.add(eyes);
    this.eyes = eyes;
    this.shots = new RideShots(options.shots, {
      eyeMount: eyes,
      eye: { x: 0, y: KID_EYE_HEIGHT, z: 0 },
      car: () => this.options.trains[this.watched]![seat.car]!,
      herEye: options.herEye,
      herAim: [seat.x * 0.45, seat.y + KID_EYE_HEIGHT * 0.82, seat.z],
      place: options.place,
    });
    this.moods = options.trains.map(() => new RideMoods(options.thrills));
    this.place();
    // Everybody else's seats: hers and her pet's are the first two. Every train has them.
    const crowd = options.trains.flatMap((_, train) => options.seats.slice(2).map((each) => ({ ...each, train })));
    const along = crowd.map((each) => {
      options.course.poseAt(this.aheadOf(each.car), this.pose);
      const seatAt = new Vector3(each.x, each.y, each.z).applyQuaternion(this.pose.turn).add(this.pose.position);
      return { x: seatAt.x, near: seatAt.z > this.pose.position.z };
    });
    this.riders = new ThrillRiders({
      name: options.name,
      place: options.place,
      station: options.station,
      lift: options.lift,
      seats: crowd.length,
      trains: options.trains.length,
      company: options.company ?? 0,
      seatAt: (index, at, turn) => {
        const each = crowd[index]!;
        const in_ = options.trains[each.train]![each.car]!;
        in_.updateWorldMatrix(true, false);
        in_.localToWorld(at.set(each.x, each.y, each.z));
        return this.yawOf(in_.getWorldQuaternion(turn));
      },
      seatAlong: (index) => along[index]!,
      open: (index) => {
        const { train } = crowd[index]!;
        const { lap, stood } = this.runs[train]!;
        return lap === null && stood < (this.riding && train === this.front ? HER_WAIT : LONGEST_WAIT) && this.untilNext() > this.clear + HOP_ROOM;
      },
      trainOf: (index) => crowd[index]!.train,
      standing: (index) => this.runs[crowd[index]!.train]!.lap === null,
      mood: (index) => this.moodOf(crowd[index]!.train),
      herFeet: () => (this.player && !this.player.riding ? this.player.position : null),
    });
    setThrillRideService(options.name, this.riders);
  }

  /** The crowd's turn, after the train has moved: everybody else on it, or on their way to it. */
  carryRiders(crowd: readonly NpcCharacter[], dt: number): void {
    this.riders.carry(crowd, dt);
  }

  /** What each child the ride has is doing — for instruments. */
  riderPhases(): readonly string[] {
    return this.riders.phases();
  }

  /** The first car of every train: what its headlights are on. */
  get frontCars(): readonly Object3D[] {
    return this.options.trains.map((cars) => cars[0]!);
  }

  get trainCount(): number {
    return this.runs.length;
  }

  /** How many of the crowd's children are sat in a train. */
  childrenIn(train: number): number {
    return this.riders.in(train);
  }

  get camera(): PerspectiveCamera {
    return this.shots.camera;
  }

  get vehicle(): Object3D {
    return this.cars[0]!;
  }

  /** Player one is riding it. */
  get isRiding(): boolean {
    return this.riding && (this.rider?.index ?? 0) === 0;
  }

  get eyesOnly(): boolean {
    return this.shots.eyesOnly;
  }

  set eyesOnly(only: boolean) {
    this.shots.eyesOnly = only;
  }

  get showsHer(): boolean {
    return this.shots.view !== 'eyes';
  }

  /** The lift up to its platform (`World.rideLifts` keeps it). */
  get lift(): RideLift {
    return this.options.lift;
  }

  /** How far round the course the middle of her train is, or else of the last that stopped at the platform, metres. */
  get along(): number {
    return this.alongOf(this.front);
  }

  /** Puts that train at a moment of its lap, and the others as far from it as they began — for a check or a picture. */
  setLap(seconds: number): void {
    const { lags } = this.options.timing ?? { lags: [0] };
    const lap = this.course.seconds;
    this.runs.forEach((run, train) => {
      if (run.lap === null) this.riders.depart(train);
      run.lap = (((seconds - lags[train]! + lags[this.front]!) % lap) + lap) % lap;
    });
    this.sinceLeft = Math.min(...this.runs.map((run) => run.lap!));
  }

  attachPlayer(player: Player): void {
    this.who.attachFirst(player);
  }

  /** The park's list of players, once: whoever asks is the one who rides. */
  attachPlayers(players: ParkPlayers): void {
    this.who.attach(players);
  }

  resize(width: number, height: number): void {
    this.shots.resize(width, height);
  }

  lampFeet(): Vector3[] {
    const { lamps, deckY } = this.options.station;
    return lamps.map(({ x, z }) => this.options.place.world({ x, y: deckY, z }, new Vector3()));
  }

  stationAt(): { readonly x: number; readonly z: number } {
    const spot = this.world(this.options.station.foot, this.at);
    return { x: spot.x, z: spot.z };
  }

  get envelope(): RideEnvelope {
    return this.options.envelope;
  }

  tops(): readonly Vector3[] {
    // As wide as a car: by the middle of the track alone, a pet's parachute came down beside it, under the cars.
    const { halfWidth, above } = this.envelope;
    return this.sweep(2).flatMap(({ position, turn }) =>
      [-halfWidth, 0, halfWidth].map((side) => this.at.set(side, above, 0).applyQuaternion(turn).add(position).clone()),
    );
  }

  sweptRoom(): readonly Vector3[] {
    const { halfWidth, ahead, above } = this.envelope;
    const corners = [0, above].flatMap((up) => [0, ahead].flatMap((along) => [-1, -0.5, 0, 0.5, 1].map((side) => new Vector3(side * halfWidth, up, along))));
    return this.sweep(0.5).flatMap(({ position, turn }) => corners.map((corner) => corner.clone().applyQuaternion(turn).add(position)));
  }

  sweep(step: number): readonly CoursePose[] {
    const { course, group } = this;
    const lean = group.getWorldQuaternion(new Quaternion());
    const out: CoursePose[] = [];
    for (let d = 0; d < course.length; d += step) {
      course.poseAt(d, this.pose);
      out.push({ position: group.localToWorld(this.pose.position.clone()), turn: this.pose.turn.clone().premultiply(lean) });
    }
    return out;
  }

  cameraStands(): readonly Vector3[] {
    return this.options.shots.flatMap((shot) => (shot.eye ? [this.world(this.at.fromArray(shot.eye), new Vector3())] : []));
  }

  private world(local: Vector3, into: Vector3): Vector3 {
    return this.options.place.world(local, into);
  }

  private readonly withPet: RideHolder = {
    holding: 'a big ride',
    letGo: () => this.letHerOff(),
    companion: { beside: (seat) => this.companionSeat(seat) },
  };
  /** With two playing the seat beside her is the other child's: her pets ride in her backpack. */
  private readonly withFriend: RideHolder = { holding: 'a big ride', letGo: () => this.letHerOff(), companion: 'in her backpack' };

  private get holder(): RideHolder {
    return this.who.shared ? this.withFriend : this.withPet;
  }

  private companionSeat(seat: CompanionSeat): boolean {
    const place = this.options.seats[1];
    if (!this.riding || !place) return false;
    const car = this.carOf(place);
    car.updateWorldMatrix(true, false);
    // A pet stands on the cushion she would sit on.
    const { posture, face } = this.moodOf(this.front);
    const bounce = posture === 'thrilled' ? Math.abs(Math.sin(this.elapsed * 11)) * PET_BOUNCE : 0;
    car.localToWorld(this.at.set(place.x, place.y + KID_HIP_HEIGHT + bounce, place.z));
    seat.mood = face;
    seat.x = this.at.x;
    seat.y = this.at.y;
    seat.z = this.at.z;
    car.getWorldQuaternion(seat.turn);
    seat.facing = this.yawOf(seat.turn);
    return true;
  }

  private yawOf(turn: Quaternion): number {
    const way = this.ahead.set(0, 0, 1).applyQuaternion(turn);
    return Math.atan2(way.x, way.z);
  }

  /** Is she on foot on the platform? Player one, or the child riding, where none is named. */
  private onPlatform(player: Player | null = this.player): boolean {
    if (!player || player.riding) return false;
    const { station, place } = this.options;
    const local = place.design(player.position, this.at);
    return local.y > station.deckY - 0.5 && station.onDeck(local.x, local.z);
  }

  /** Is she there, or on her way up the stairs? A train that is in waits for her, as long as it can. */
  private get isComing(): boolean {
    const all = this.who.all;
    for (let i = 0; i < all.length; i += 1) if (this.comes(all[i]!.player)) return true;
    return false;
  }

  /** Is the other child on the platform or the stairs, with room beside the one riding? Her train waits a little for her. */
  private get friendComing(): boolean {
    if (!this.who.shared || this.friend) return false;
    const all = this.who.all;
    for (let i = 0; i < all.length; i += 1) if (all[i] !== this.rider && this.comes(all[i]!.player)) return true;
    return false;
  }

  private comes(player: Player): boolean {
    if (this.onPlatform(player)) return true;
    if (player.riding) return false;
    const { station, place } = this.options;
    const local = place.design(player.position, this.at);
    // flat-ok: in the ride's own frame, off the lawn and on a step.
    return local.y > station.foot.y + 0.1 && local.y < station.deckY + 1 && station.onStairs(local.x, local.z);
  }

  /** The train at the platform, or -1. */
  private get standing(): number {
    return this.runs.findIndex((run) => run.lap === null);
  }

  private get clear(): number {
    return this.options.timing?.clear ?? 0;
  }

  /** Seconds until the next train stops at the platform. */
  private untilNext(): number {
    let least = Infinity;
    for (const { lap } of this.runs) if (lap !== null) least = Math.min(least, untilStopped(this.course.seconds - lap));
    return least;
  }

  interactZones(by?: Actor): InteractZone[] {
    const { standing } = this;
    const asks = this.who.or(by);
    // Offered to the child on the platform: an empty train, or the seat beside the other child while her train still stands there.
    if (standing < 0 || (this.riding && !this.roomBeside(asks)) || !this.onPlatform(asks?.player ?? null)) return [];
    const { station, trains, title, name } = this.options;
    const stand = this.world(station.enter, new Vector3());
    const first = trains[standing]![0]!;
    const car = first.getWorldPosition(new Vector3());
    return [
      {
        id: `${name}-train`,
        label: title,
        x: car.x,
        y: stand.y,
        z: car.z,
        pickRadius: 2.4,
        standX: stand.x,
        standZ: stand.z,
        standY: stand.y,
        standRadius: REACH,
        selectRank: 1,
        verb: 'Ride',
        highlight: highlightObject(first),
        actions: () => pressAction(`Ride ${title}`, (who) => void this.board(who), 'lift'),
        // Whoever presses is the one who rides: nothing under it is player one's alone.
        everyone: true,
      },
    ];
  }

  requestBoard(by?: Actor): boolean {
    const player = this.who.or(by)?.player;
    if (!player || player.riding) return false;
    if (this.riding) return this.board(by);
    if (!this.onPlatform(player)) {
      const spot = this.world(this.options.station.enter, this.at);
      player.teleportTo(spot.x, spot.y, spot.z, this.yawOf(this.group.getWorldQuaternion(this.turn)) + Math.PI);
    }
    // Asked for by name: the next train is brought in for her, and the rest as much further round.
    if (this.standing < 0) {
      const left = this.runs.map(({ lap }) => this.course.seconds - lap!);
      const soonest = Math.min(...left);
      this.runs.forEach((run, train) => {
        if (left[train] === soonest) this.stop(train);
        else run.lap! += soonest;
      });
    }
    return this.board(by);
  }

  private board(by?: Actor): boolean {
    const her = this.who.or(by);
    const player = her?.player;
    if (!her || !player || player.riding || this.standing < 0) return false;
    // The other child is in it already: into the seat beside her, if her train still stands here.
    if (this.riding) return this.roomBeside(her) && this.sitBeside(her);
    this.rider = her;
    this.front = this.standing;
    this.runs[this.front]!.stood = 0;
    this.riding = true;
    this.carOf(this.options.seats[0]!).add(this.eyes);
    player.beginRide(this.holder);
    this.riders.fillTrain();
    this.shots.begin();
    this.closeUp = new CloseUp();
    this.place();
    this.seatHer();
    this.shots.update(0, 0, 0);
    // The other child rides on alone in another train: the shots are this one's now, and hers her own follow camera.
    if (this.friend && this.friendsTrain !== this.front) this.friend.boarding.camera = null;
    this.options.sound?.start();
    lookWith(this.shots.eyes, her, this.who.shared);
    // Her train is the vehicle. Her screen is told each cut (`update`).
    this.boarding = aboard.board(her, { camera: this.shots.camera, vehicle: this.options.trains[this.front]!, showsHer: this.showsHer, end: () => this.endRide(), outside: this.shots.camera, fit: this.fitShots });
    this.together();
    if (her.index === 0) this.onRideChange?.(true);
    return true;
  }

  private readonly fitShots = (shape: number): void => this.shots.resize(shape, 1);

  /** May `her` sit beside the child riding? Two playing, the seat free, and their train still at the platform. */
  private roomBeside(her: Actor | null): boolean {
    const beside = this.options.seats[1];
    return her !== null && beside !== undefined && this.riding && her !== this.rider && this.friend === null && this.who.shared && this.runs[this.front]!.lap === null;
  }

  /** Into the seat beside the child riding: carried with her train, and put down at the way out as she is. */
  private sitBeside(her: Actor): boolean {
    const beside = this.options.seats[1]!;
    const train = this.front;
    this.friendsTrain = train;
    this.friend = new Passenger(her, {
      holding: this.withPet.holding,
      vehicle: this.options.trains[train]!,
      outside: this.shots.camera,
      fit: this.fitShots,
      seat: (at, turn) => {
        const car = this.options.trains[train]![beside.car]!;
        car.updateWorldMatrix(true, false);
        car.localToWorld(at.set(beside.x, beside.y, beside.z));
        return this.yawOf(car.getWorldQuaternion(turn));
      },
      exit: () => {
        const spot = this.world(this.options.station.leave, this.at);
        return { x: spot.x, y: spot.y, z: spot.z, facing: this.yawOf(this.group.getWorldQuaternion(this.turn)) };
      },
      left: () => {
        this.friend = null;
        if (!this.riding) this.options.sound?.stop();
        this.together();
      },
    });
    this.together();
    return true;
  }

  /**
   * The other child in the train the shots are of, beside the first or riding
   * on alone: they never go into one child's eyes, so the one picture shows
   * the two of them, and hers alone still shows her.
   */
  private together(): void {
    const both = this.friend !== null && this.friendsTrain === this.watched;
    if (both === this.shots.outsideOnly) return;
    this.shots.outsideOnly = both;
    // The game shows player one her own body or not by the shot: this is a cut for her.
    if (this.boarding) this.boarding.showsHer = this.showsHer;
    if (this.riding && (this.rider?.index ?? 0) === 0) this.onCut?.(this.showsHer);
  }

  endRide(): void {
    if (this.riding) this.letHerOff();
  }

  /** Off at the head of the way out, whether the ride is over or she asked. */
  private letHerOff(): void {
    if (!this.riding || !this.player) return;
    const her = this.rider;
    this.riding = false;
    this.closeUp?.end();
    this.closeUp = null;
    if (!this.friend) this.options.sound?.stop();
    const spot = this.world(this.options.station.leave, this.at);
    const facing = this.yawOf(this.group.getWorldQuaternion(this.turn));
    this.player.endRide({ x: spot.x, y: spot.y, z: spot.z, facing });
    this.rider = null;
    if (her && this.boarding) aboard.leave(her, this.boarding);
    this.boarding = null;
    this.together();
    if (!her || her.index === 0) this.onRideChange?.(false);
  }

  /** How far round the course the middle of a train is, metres. */
  alongOf(train: number): number {
    const { lap } = this.runs[train]!;
    return lap === null ? 0 : this.course.distanceAt(lap);
  }

  /** How far a car is ahead of the middle of its train. */
  private aheadOf(car: number): number {
    return ((this.options.trains[0]!.length - 1) / 2 - car) * this.options.pitch;
  }

  /** The car she is in or may get into, for one of her own seats. */
  private carOf(seat: RideSeat): Object3D {
    return this.options.trains[this.front]![seat.car]!;
  }

  /** The train the shots are of: hers; or, the first child off and the other riding on, the other's. */
  private get watched(): number {
    return !this.riding && this.friend ? this.friendsTrain : this.front;
  }

  /** Which train she is in, if she is riding. */
  protected get herTrain(): number | null {
    return this.riding ? this.front : null;
  }

  private moodOf(train: number): RideMood {
    return this.moods[train]!.now;
  }

  /** The cars, where they are on the course just now. */
  private place(): void {
    this.options.trains.forEach((cars, train) => {
      const along = this.alongOf(train);
      cars.forEach((car, i) => {
        this.course.poseAt(along + this.aheadOf(i), this.pose);
        car.position.copy(this.pose.position);
        car.quaternion.copy(this.pose.turn);
      });
    });
  }

  private seatHer(): void {
    const player = this.player;
    const seat = this.options.seats[0]!;
    if (!player) return;
    const car = this.carOf(seat);
    car.updateWorldMatrix(true, false);
    car.localToWorld(this.at.set(seat.x, seat.y, seat.z));
    car.getWorldQuaternion(this.turn);
    player.setRideFrame(this.at, this.turn, this.yawOf(this.turn));
    const mood = this.moodOf(this.front);
    player.ridePosture = mood.posture;
    player.rideFace = mood.face;
  }

  private stop(train: number): void {
    const run = this.runs[train]!;
    run.lap = null;
    run.stood = 0;
    if (!this.riding) this.front = train;
  }

  /** Is it time for the train at the platform to go? */
  private due(train: number): boolean {
    const { stood } = this.runs[train]!;
    const next = this.untilNext();
    // Whatever else: the platform must be clear for the next.
    if (next <= this.clear) return true;
    if (this.riders.settling || stood < Math.min(LEAST_STAND, HER_WAIT)) return false;
    if (this.runs.length > 1 && this.sinceLeft < this.clear + LEAST_STAND) return false;
    if (this.riding && train === this.front) return stood >= (this.friendComing ? FRIEND_WAIT : HER_WAIT);
    // The first child got off before it left and the other sits on in it: it goes as it would have.
    if (this.friend && train === this.friendsTrain) return stood >= HER_WAIT;
    // Soon enough that she may still get in as it is about to go.
    if (this.isComing) return stood >= LONGEST_WAIT || next <= this.clear + HER_WAIT;
    const { timing } = this.options;
    if (!timing) return stood >= EMPTY_WAIT;
    return stood >= LEAST_STAND && this.sinceLeft >= (this.course.seconds + timing.stand) / this.runs.length;
  }

  update(context: FrameContext): void {
    const { dt, elapsed } = context;
    const { course } = this;
    this.elapsed = elapsed;
    if (!this.riding && !this.friend && this.options.hold?.()) return;
    this.sinceLeft += dt;
    let arrived = false;
    let home: Passenger | null = null;
    this.runs.forEach((run, train) => {
      if (run.lap === null) {
        run.stood += dt;
        if (!this.due(train)) return;
        run.lap = 0;
        this.sinceLeft = 0;
        this.riders.depart(train);
        return;
      }
      // Pulling away gently and rolling in to a stop; at the ride's own pace between.
      const pace = Math.min(1, 0.12 + run.lap / PULL_AWAY, CREEP + (course.seconds - run.lap) / ROLL_IN);
      run.lap += dt * pace;
      if (run.lap < course.seconds - 0.004) return;
      this.stop(train);
      arrived ||= train === this.front;
      // Home: the child in the second seat is out at the way out, whether or not the first is still aboard.
      if (this.friend && train === this.friendsTrain) home = this.friend;
    });
    const { along } = this;
    this.place();
    this.moods.forEach((moods, train) => moods.update(this.options.trains[train]![0]!.quaternion, this.alongOf(train), this.runs[train]!.lap !== null, dt));
    if (this.friend) {
      this.friend.carry();
      const mood = this.moodOf(this.friendsTrain);
      this.friend.player.ridePosture = mood.posture;
      this.friend.player.rideFace = mood.face;
    }
    if (!this.riding) {
      if (this.friend) this.watchFriend(dt, elapsed);
      return void (home as Passenger | null)?.off();
    }
    this.seatHer();
    const cut = this.shots.choose(along);
    const speed = this.runs[this.front]!.lap === null ? 0 : course.speedAt(along);
    this.shots.update(dt, elapsed, speed);
    if (this.player) {
      const { root } = this.player.model;
      if (this.shots.view === 'her') this.closeUp?.update(root);
      else this.closeUp?.prepare(root);
    }
    this.options.sound?.update(speed, dt);
    if (this.boarding) this.boarding.showsHer = this.showsHer;
    if (cut && (this.rider?.index ?? 0) === 0) this.onCut?.(this.showsHer);
    if (arrived) this.letHerOff();
    (home as Passenger | null)?.off();
  }

  /** The first child is off and the other rides on: the shots and the sound go on for her. */
  private watchFriend(dt: number, elapsed: number): void {
    const along = this.alongOf(this.friendsTrain);
    const speed = this.runs[this.friendsTrain]!.lap === null ? 0 : this.course.speedAt(along);
    this.shots.choose(along);
    this.shots.update(dt, elapsed, speed);
    this.options.sound?.update(speed, dt);
  }

  dispose(): void {
    this.friend?.off();
    setThrillRideService(this.name, null);
    this.riders.dispose();
    this.closeUp?.end();
    this.options.sound?.stop();
    this.shots.dispose();
  }
}
