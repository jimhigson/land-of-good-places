import { Group, Quaternion, Vector3, type Object3D, type PerspectiveCamera } from 'three';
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

/** One place to sit: which car, and where its rider's feet go in that car's frame. */
export interface RideSeat {
  readonly car: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface ThrillRideOptions {
  readonly name: ThrillRideName;
  /** "Rollercoaster": the chip reads "Ride Rollercoaster". */
  readonly title: string;
  readonly place: RidePlace;
  /** As designed; the ride curves it with the ground. */
  readonly course: RideCourse;
  /** The cars, first to last, and metres from one to the next. */
  readonly cars: readonly Object3D[];
  readonly pitch: number;
  /** The space a full car sweeps. */
  readonly envelope: RideEnvelope;
  /**
   * For cars that go round apart (the flume's logs) and not as a train: how
   * many seconds behind the first each is. Any of them may stop at the
   * platform and be ridden, so {@link seats} are the first car's and every
   * other has the same.
   */
  readonly lags?: readonly number[];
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
/** …and with children sat in it and her on the platform, who may be about to get in. */
const LONGEST_WAIT = 30;
/** How far a pet bounces off its cushion when the ride drops, metres. */
const PET_BOUNCE = 0.16;
/** How long pulling away and rolling in take: the course is run at its own pace between. */
const PULL_AWAY = 1.6;
const REACH = 9;

/**
 * **A big ride, running**: a train round a fixed course by the clock, her in
 * the front of it, and the view cut between her eyes, her face and the train
 * going by (`shots.ts`). The rollercoaster and the log flume are this with
 * their own course, cars and station.
 */
export class ThrillRide implements ThrillRideSystem {
  readonly name: ThrillRideName;
  readonly group: Group;
  readonly shots: RideShots;
  onRideChange: ((riding: boolean) => void) | null = null;
  onCut: ShotCut | null = null;

  private readonly options: ThrillRideOptions;
  private readonly course: RideCourse;
  private player: Player | null = null;
  private riding = false;
  /** Of cars that go round apart, the one last at the platform: hers, if she is riding. Always 0 for a train. */
  private front = 0;
  /** Seconds into {@link front}'s lap, or null with it standing in the station. */
  private lap: number | null = null;
  private stood = 0;
  private readonly riders: ThrillRiders;
  /** One for a train, one a car for cars that go round apart. */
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
    for (const car of options.cars) this.group.add(keepRigidOnSphere(car));
    const seat = options.seats[0]!;
    const car = options.cars[seat.car]!;
    // A camera looks down its own −Z and a car goes along its +Z.
    const eyes = new Group();
    eyes.position.set(seat.x, seat.y, seat.z);
    eyes.rotation.y = Math.PI;
    car.add(eyes);
    this.eyes = eyes;
    this.shots = new RideShots(options.shots, {
      eyeMount: eyes,
      eye: { x: 0, y: KID_EYE_HEIGHT, z: 0 },
      car: () => this.carOf(seat),
      herEye: options.herEye,
      herAim: [seat.x * 0.45, seat.y + KID_EYE_HEIGHT * 0.82, seat.z],
      place: options.place,
    });
    this.moods = (options.lags ? options.cars : [0]).map(() => new RideMoods(options.thrills));
    this.place();
    // Everybody else's seats: hers and her pet's are the first two. Cars that go round apart have them each.
    const crowd = options.lags ? options.lags.flatMap((_, i) => options.seats.slice(2).map((each) => ({ ...each, car: i }))) : options.seats.slice(2);
    const along = crowd.map((each) => {
      options.course.poseAt(options.lags ? 0 : this.alongOf(each.car), this.pose);
      const seatAt = new Vector3(each.x, each.y, each.z).applyQuaternion(this.pose.turn).add(this.pose.position);
      return { x: seatAt.x, near: seatAt.z > this.pose.position.z };
    });
    this.riders = new ThrillRiders({
      name: options.name,
      place: options.place,
      station: options.station,
      lift: options.lift,
      seats: crowd.length,
      carOf: (index) => crowd[index]!.car,
      seatAt: (index, at, turn) => {
        const each = crowd[index]!;
        const in_ = options.cars[each.car]!;
        in_.updateWorldMatrix(true, false);
        in_.localToWorld(at.set(each.x, each.y, each.z));
        return this.yawOf(in_.getWorldQuaternion(turn));
      },
      seatAlong: (index) => along[index]!,
      open: (index) => this.lap === null && this.stood < (this.riding ? HER_WAIT : LONGEST_WAIT) && (!options.lags || crowd[index]!.car === this.front),
      mood: (index) => this.moodOf(crowd[index]!.car),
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

  get camera(): PerspectiveCamera {
    return this.shots.camera;
  }

  get vehicle(): Object3D {
    return this.options.cars[0]!;
  }

  get frontCars(): readonly Object3D[] {
    return [this.options.cars[0]!];
  }

  /** All that moves round the track: the culler follows each. */
  get cars(): readonly Object3D[] {
    return this.options.cars;
  }

  get isRiding(): boolean {
    return this.riding;
  }

  get showsHer(): boolean {
    return this.shots.view !== 'eyes';
  }

  /** The lift up to its platform (`World.rideLifts` keeps it). */
  get lift(): RideLift {
    return this.options.lift;
  }

  /** How far round the course the middle of the train is, metres: of cars that go round apart, the {@link front} one. */
  get along(): number {
    return this.lap === null ? 0 : this.course.distanceAt(this.lap);
  }

  /** Puts the train at a moment of its lap — for a check or a picture. */
  setLap(seconds: number): void {
    if (this.lap === null) this.riders.depart();
    this.lap = seconds;
  }

  attachPlayer(player: Player): void {
    this.player = player;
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
    return this.sweep(2).map(({ position, turn }) => position.add(this.at.set(0, this.envelope.above, 0).applyQuaternion(turn)));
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

  private readonly holder: RideHolder = {
    holding: 'a big ride',
    letGo: () => this.letHerOff(),
    companion: { beside: (seat) => this.companionSeat(seat) },
  };

  private companionSeat(seat: CompanionSeat): boolean {
    const place = this.options.seats[1];
    if (!this.riding || !place) return false;
    const car = this.carOf(place);
    car.updateWorldMatrix(true, false);
    // A pet stands on the cushion she would sit on.
    const { posture, face } = this.moodOf(this.options.lags ? this.front : place.car);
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

  /** Is she on foot on the platform? */
  private onPlatform(): boolean {
    const player = this.player;
    if (!player || player.riding) return false;
    const { station, place } = this.options;
    const local = place.design(player.position, this.at);
    return local.y > station.deckY - 0.5 && station.onDeck(local.x, local.z);
  }

  /** Is she there, or on her way up the stairs? A car that is in, or coming in, waits for her. */
  private get isComing(): boolean {
    if (this.onPlatform()) return true;
    const player = this.player;
    if (!player || player.riding) return false;
    const { station, place } = this.options;
    const local = place.design(player.position, this.at);
    // flat-ok: in the ride's own frame, off the lawn and on a step.
    return local.y > station.foot.y + 0.1 && local.y < station.deckY + 1 && station.onStairs(local.x, local.z);
  }

  private get inTheStation(): boolean {
    return this.lap === null;
  }

  interactZones(): InteractZone[] {
    if (!this.inTheStation || this.riding || !this.onPlatform()) return [];
    const { station, cars, title, name } = this.options;
    const stand = this.world(station.enter, new Vector3());
    const standing = cars[this.front]!;
    const car = standing.getWorldPosition(new Vector3());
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
        highlight: highlightObject(standing),
        actions: () => pressAction(`Ride ${title}`, () => void this.board(), 'lift'),
      },
    ];
  }

  requestBoard(): boolean {
    const player = this.player;
    if (!player || player.riding) return false;
    if (!this.onPlatform()) {
      const spot = this.world(this.options.station.enter, this.at);
      player.teleportTo(spot.x, spot.y, spot.z, this.yawOf(this.group.getWorldQuaternion(this.turn)) + Math.PI);
    }
    // Asked for by name: the train is brought in for her.
    this.lap = null;
    return this.board();
  }

  private board(): boolean {
    const player = this.player;
    if (!player || player.riding || !this.inTheStation) return false;
    this.stood = 0;
    this.riding = true;
    this.carOf(this.options.seats[0]!).add(this.eyes);
    player.beginRide(this.holder);
    this.riders.fillTrain();
    this.shots.begin();
    this.place();
    this.seatHer();
    this.shots.update(0, 0, 0);
    this.options.sound?.start();
    this.onRideChange?.(true);
    return true;
  }

  endRide(): void {
    if (this.riding) this.letHerOff();
  }

  /** Off at the head of the way out, whether the ride is over or she asked. */
  private letHerOff(): void {
    if (!this.riding || !this.player) return;
    this.riding = false;
    this.options.sound?.stop();
    const spot = this.world(this.options.station.leave, this.at);
    const facing = this.yawOf(this.group.getWorldQuaternion(this.turn));
    this.player.endRide({ x: spot.x, y: spot.y, z: spot.z, facing });
    this.onRideChange?.(false);
  }

  /** Where a car is just now, metres round the course: about the train's middle, or so many seconds from the front one. */
  protected alongOf(car: number): number {
    const { cars, pitch, lags } = this.options;
    if (!lags) return this.along + ((cars.length - 1) / 2 - car) * pitch;
    const { seconds } = this.course;
    return this.course.distanceAt(((this.lap ?? 0) + seconds - this.behind(car)) % seconds);
  }

  /** Seconds a car that goes round apart is behind the front one: from 0 to a whole lap. */
  private behind(car: number): number {
    const { seconds } = this.course;
    const lags = this.options.lags!;
    return (lags[car]! - lags[this.front]! + seconds) % seconds;
  }

  /** The car she is in or may get into, for one of her own seats. */
  private carOf(seat: RideSeat): Object3D {
    return this.options.cars[this.options.lags ? this.front : seat.car]!;
  }

  /** Which car she is in, or may get into next. */
  protected get herCar(): number {
    return this.options.lags ? this.front : this.options.seats[0]!.car;
  }

  /**
   * **The next car to stop at the platform, and when in the front one's lap.**
   * The front one always does. Any other does too while she is there to get
   * into it or it has children to let out,
   * unless she is riding: nothing holds up her own ride.
   */
  private nextStop(): { readonly car: number; readonly at: number } {
    let next = { car: this.front, at: this.course.seconds };
    if (this.riding || !this.options.lags || this.lap === null) return next;
    const coming = this.isComing;
    for (let car = 0; car < this.options.cars.length; car += 1) {
      if (car === this.front) continue;
      const at = this.behind(car);
      if (at >= this.lap && at < next.at && (coming || this.riders.isIn(car))) next = { car, at };
    }
    return next;
  }

  private moodOf(car: number): RideMood {
    return (this.moods[car] ?? this.moods[0]!).now;
  }

  /** The cars, where they are on the course just now. */
  private place(): void {
    const { cars } = this.options;
    for (let i = 0; i < cars.length; i += 1) {
      this.course.poseAt(this.alongOf(i), this.pose);
      cars[i]!.position.copy(this.pose.position);
      cars[i]!.quaternion.copy(this.pose.turn);
    }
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
    const mood = this.moodOf(this.herCar);
    player.ridePosture = mood.posture;
    player.rideFace = mood.face;
  }

  update(context: FrameContext): void {
    const { dt, elapsed } = context;
    const { course } = this;
    this.elapsed = elapsed;
    if (!this.riding && this.options.hold?.()) return;
    if (this.lap === null) {
      this.stood += dt;
      const due = this.riding ? this.stood >= HER_WAIT : this.stood >= LONGEST_WAIT || (this.stood >= EMPTY_WAIT && !this.isComing);
      if (due && !this.riders.settling) {
        this.lap = 0;
        this.riders.depart();
      }
    } else {
      // Pulling away gently and rolling in to a stop; at the ride's own pace between.
      const stop = this.nextStop();
      const pace = Math.min(1, 0.12 + this.lap / PULL_AWAY, 0.06 + (stop.at - this.lap) / 0.8);
      this.lap += dt * pace;
      if (this.lap >= stop.at - 0.004) {
        this.front = stop.car;
        this.lap = null;
        this.stood = 0;
      }
    }
    const along = this.along;
    this.place();
    for (let i = 0; i < this.moods.length; i += 1) this.moods[i]!.update(this.options.cars[i]!.quaternion, this.alongOf(i), this.lap !== null, dt);
    if (!this.riding) return;
    this.seatHer();
    const cut = this.shots.choose(along);
    const speed = this.lap === null ? 0 : course.speedAt(along);
    this.shots.update(dt, elapsed, speed);
    this.options.sound?.update(speed, dt);
    if (cut) this.onCut?.(this.showsHer);
    if (this.lap === null && this.stood === 0 && dt > 0) this.letHerOff();
  }

  dispose(): void {
    setThrillRideService(this.name, null);
    this.riders.dispose();
    this.options.sound?.stop();
    this.shots.dispose();
  }
}
