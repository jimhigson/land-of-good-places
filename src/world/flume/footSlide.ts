import { Quaternion, Vector3 } from 'three';
import { discoverSecret } from '../../state/secrets';
import type { Player, RideHolder } from '../../entities/Player';
import type { Physics } from '../../physics/Physics';
import { liftClear, SlideFrame } from '../building/SlideRide';
import { petSeatOnSlide, type PetSlideLink } from '../slide/petRiders';
import { SLIDE_AIR, SLIDE_TUNING, SlideBody, type SlideWater, type SlideWay } from '../slide/SlideBody';
import type { RidePlace } from '../thrillRide/frame';
import type { CoursePose, RideCourse } from '../thrillRide/types';
import { upFor } from '../up';
import { FLUME_CHANNEL_TO } from './channel';
import { FLUME_CIRCUIT, FLUME_DROP_LANE, FLUME_MARKS, FLUME_TOP, FLUME_WATER } from './circuit';
import { FLUME_WAY } from './course';
import { FLUME_CHANNEL_HALF, FLUME_FLOOR } from './dimensions';
import type { FlumeSound } from './sound';
import type { PloughingLog } from './splash';

/**
 * **On foot, and onto the fall: down she slides** (Jim, 27 Dec 2026: *"if the
 * player runs in the log flume and onto the fall, they should slide down"*).
 *
 * Nobody boards it. The fall is as steep as a child can stand on and it is
 * running with water, so her feet go from under her wherever she comes onto
 * it, and from there she is the body that goes down the ginormous slide
 * ({@link SlideBody}): the planet pulls her, the channel holds her and the
 * water bears her up, down into the pool, which stops her. Then she gets up.
 */
export const FLUME_SLIDE_SECRET = 'secret.flumeSlide';

/** Steeper than this the water has her feet, degrees. */
const SLIPPY = 14;
/** Metres over the channel's floor within which her feet are in the water: hopping or not, it has them. */
const ON_IT = 0.3;
/** What she slides along: from this far before the fall, where her pets are behind her, to this far past the splash, all of it in line with the fall. */
const BEFORE = 14;
const PAST = 13;
/** How far down the slope her feet go as they shoot out from under her, metres. */
const FEET_OUT = 0.6;
/** How much of the pool's water she has to push out of her way: her speed falls by this share of itself each metre. */
const POOL_DRAG = 0.34;
/** Slower than this in the pool she is stopping, m/s, and gets up after so long of it, seconds. */
const STOPPING = 1.1;
const STOPPED_FOR = 0.25;
/** Landing on the fall from a hop takes the rest of her speed out of her, m/s. */
const FASTEST_IN = 6;
/** Held up on the fall this long, seconds, or this far from it, metres, she is put in the pool instead. */
const HELD_FOR = 2;
const OFF_IT = 3;
/** Seconds her standing self takes to go over into her lying one. */
const TUMBLE = 0.28;
/** Where in the pool she is put if she never reached it, by x. */
const POOL_SPOT = -4;

const START = FLUME_CIRCUIT.find((c) => c.s > FLUME_MARKS.lip && -c.t[1] > Math.sin((SLIPPY * Math.PI) / 180))!.s;
const FROM = FLUME_MARKS.lip - BEFORE;
const LENGTH = FLUME_MARKS.splash + PAST - FROM;
/** From above here it was the whole fall, or most of it. */
const MOST = (FLUME_TOP + FLUME_WATER) / 2;

/** The water's own way down the fall and across the pool, in the world. */
class FallWay implements SlideWay {
  readonly length = LENGTH;
  private readonly place: RidePlace;
  private readonly course: RideCourse;
  private readonly lean: Quaternion;
  private readonly pose: CoursePose = { position: new Vector3(), turn: new Quaternion() };

  constructor(place: RidePlace) {
    this.place = place;
    this.course = place.curvedCourse(FLUME_WAY);
    this.lean = place.root.getWorldQuaternion(new Quaternion());
  }

  private at(t: number): CoursePose {
    this.course.poseAt(FROM + Math.min(1, Math.max(0, t)) * LENGTH, this.pose);
    this.place.root.localToWorld(this.pose.position);
    this.pose.turn.premultiply(this.lean);
    return this.pose;
  }

  pointAt(t: number, target: Vector3): Vector3 {
    return target.copy(this.at(t).position);
  }

  tangentAt(t: number, target: Vector3): Vector3 {
    return target.set(0, 0, 1).applyQuaternion(this.at(t).turn);
  }

  frameAt(t: number, target: SlideFrame): SlideFrame {
    const { position, turn } = this.at(t);
    target.position.copy(position);
    target.tangent.set(0, 0, 1).applyQuaternion(turn);
    target.right.set(-1, 0, 0).applyQuaternion(turn);
    // flat-ok: the water's own up, in its own frame, turned by the way it runs
    target.up.set(0, 1, 0).applyQuaternion(turn);
    return target;
  }
}

/** Metres round, for how far along the slide she is. */
const roundOf = (t: number): number => FROM + t * LENGTH;

export class FootSlide implements SlideWater {
  /** Who comes down behind her. */
  pets: PetSlideLink | null = null;
  /** The water has just taken her: whatever was walking her is over. */
  onSwept: (() => void) | null = null;
  drag = SLIDE_AIR;
  private readonly physics: Physics;
  private readonly place: RidePlace;
  private readonly sound: FlumeSound;
  /** She hits the pool, at a place in the ride's frame. */
  private readonly onPool: (at: Vector3) => void;
  private player: Player | null = null;
  /** Made the first time she needs it. */
  private made: { readonly way: FallWay; readonly body: SlideBody } | null = null;
  private since = 0;
  private slow = 0;
  private fromTop = false;
  private struckAt: number | null = null;
  private readonly frame = new SlideFrame();
  private readonly at = new Vector3();
  private readonly turn = new Quaternion();
  private readonly fromAt = new Vector3();
  private readonly fromTurn = new Quaternion();
  private readonly spot = new Vector3();
  private readonly hit = { position: new Vector3(), quaternion: new Quaternion(), into: 0, speed: 0 };

  constructor(physics: Physics, place: RidePlace, sound: FlumeSound, onPool: (at: Vector3) => void) {
    this.physics = physics;
    this.place = place;
    this.sound = sound;
    this.onPool = onPool;
  }

  private readonly holder: RideHolder = {
    holding: 'the log flume’s fall',
    letGo: () => this.finish(),
    companion: 'carried by the ride',
  };

  attachPlayer(player: Player): void {
    this.player = player;
  }

  /** How far round the flume she is as she slides, metres, or null. */
  get along(): number | null {
    return this.made?.body.sliding ? roundOf(this.made.body.t) : null;
  }

  /** Her, as she hits the pool and ploughs on through it, in the ride's frame. */
  get splashing(): PloughingLog | null {
    return this.struckAt === null ? null : this.hit;
  }

  update(dt: number): void {
    const { player } = this;
    if (!player || dt <= 0) return;
    if (!this.made?.body.sliding) {
      const s = this.onFall(player);
      if (s === null) return;
      this.fall(player, s);
    }
    this.slide(player, dt);
  }

  /** How far round she is if her feet are on the fall, or null. */
  private onFall(player: Player): number | null {
    if (!player.onOwnFeet) return null;
    const her = this.place.design(player.position, this.at);
    if (Math.abs(her.z - FLUME_DROP_LANE) > FLUME_CHANNEL_HALF || her.y > FLUME_TOP + 1 || her.y < FLUME_WATER + FLUME_FLOOR) return null;
    for (let i = Math.floor(START / FLUME_CIRCUIT[1]!.s); i < FLUME_CIRCUIT.length; i += 1) {
      const { s, p, t, up } = FLUME_CIRCUIT[i]!;
      if (s > FLUME_CHANNEL_TO) return null;
      const [x, y] = [her.x - p[0], her.y - p[1]];
      // The first place at or past her, looking down the fall.
      if (x * t[0] + y * t[1] > 0) continue;
      return s > START && x * up[0] + y * up[1] < FLUME_FLOOR + ON_IT ? s : null;
    }
    return null;
  }

  /** Her feet go from under her. */
  private fall(player: Player, s: number): void {
    if (!this.made) {
      const way = new FallWay(this.place);
      this.made = { way, body: new SlideBody(this.physics, way, { ...SLIDE_TUNING, push: 0 }) };
    }
    const { way, body } = this.made;
    const t = (s + FEET_OUT - FROM) / LENGTH;
    way.frameAt(t, this.frame);
    const { velocity, verticalSpeed } = player;
    upFor(player.position.x, player.position.y, player.position.z, this.at).multiplyScalar(verticalSpeed).add(velocity);
    const speed = Math.min(FASTEST_IN, Math.max(0, this.at.dot(this.frame.tangent)));
    this.fromAt.copy(player.group.position);
    this.fromTurn.copy(player.group.quaternion);
    this.fromTop = FLUME_CIRCUIT.some((c) => c.s === s && c.p[1] > MOST);
    player.beginRide(this.holder);
    // As the ginormous slide does, for whoever reads her heading off her turn (`Building.startGiantSlide`).
    player.group.rotation.order = 'YXZ';
    player.ridePosture = 'reclined';
    player.rideFace = 'surprised';
    // Laid on the channel's floor, by the lowest of her, and made solid as she lies.
    const under = player.restingUnderside(() => FLUME_FLOOR, 0.1);
    this.at.copy(this.frame.position).addScaledVector(this.frame.up, liftClear(way, () => FLUME_FLOOR, this.frame, t, under, 0.06));
    player.setRideFrame(this.at, this.frame.orientation(this.turn), this.heading());
    player.group.updateMatrixWorld(true);
    const { model, group } = player;
    body.board(t, speed, { group, root: model.root, head: model.head, leftLeg: model.leftLeg, rightLeg: model.rightLeg });
    this.fromAt.sub(this.at);
    this.since = 0;
    this.slow = 0;
    this.struckAt = null;
    this.sound.start();
    this.onSwept?.();
  }

  private slide(player: Player, dt: number): void {
    const { way, body } = this.made!;
    body.follow();
    this.since += dt;
    way.frameAt(body.t, this.frame);
    const heading = this.heading();
    const round = roundOf(body.t);
    body.position(this.at);
    const { x, y, z } = this.place.design(this.at, this.spot);
    if (this.struckAt === null && round > FLUME_CHANNEL_TO && y < FLUME_WATER + 0.3) this.splash(player, round);
    this.slow = body.speed < STOPPING ? this.slow + dt : 0;
    if (this.slow > (this.struckAt === null ? HELD_FOR : STOPPED_FOR) || body.out || body.offLine > OFF_IT) {
      this.finish();
      return;
    }
    this.drag = this.struckAt === null ? SLIDE_AIR : POOL_DRAG;
    body.drive(dt, this);
    body.pose(this.at, this.turn);
    if (this.struckAt !== null) {
      this.place.root.worldToLocal(this.place.world({ x, y: FLUME_WATER, z }, this.hit.position));
      FLUME_WAY.poseAt(round, { position: this.spot, turn: this.hit.quaternion });
      this.hit.into = round - this.struckAt;
      this.hit.speed = body.speed;
      if (this.hit.into === 0) this.onPool(this.hit.position);
    }
    // Over she goes: from how she stood, into how she lies.
    const k = 1 - Math.min(1, this.since / TUMBLE);
    if (k > 0) {
      this.at.addScaledVector(this.fromAt, k * k);
      this.turn.slerp(this.fromTurn, k * k);
    }
    player.setRideFrame(this.at, this.turn, heading);
    this.pets?.ridePetsDownSlide((slot, seat) => petSeatOnSlide(way, body.t * LENGTH, slot, seat));
    this.sound.update(body.speed, dt);
  }

  private splash(player: Player, round: number): void {
    this.struckAt = round;
    player.rideFace = 'happy';
    this.sound.splash(1);
    if (this.fromTop) discoverSecret(FLUME_SLIDE_SECRET);
  }

  private heading(): number {
    return Math.atan2(this.frame.tangent.x, this.frame.tangent.z);
  }

  /** How far under the water a place is: the channel's, or the pool's once she is past the end of that. */
  depthAt(p: Vector3, up: Vector3): number {
    const { way, body } = this.made!;
    const { frame } = this;
    let t = body.t;
    for (let i = 0; i < 2; i += 1) {
      way.frameAt(t, frame);
      t += this.spot.subVectors(p, frame.position).dot(frame.tangent) / LENGTH;
    }
    if (roundOf(t) > FLUME_CHANNEL_TO) {
      upFor(p.x, p.y, p.z, up);
      return FLUME_WATER - this.place.design(p, this.spot).y;
    }
    up.copy(way.frameAt(t, frame).up);
    return -this.spot.subVectors(p, frame.position).dot(up);
  }

  /** She gets up in the pool, where she stopped: or in the middle of it, if she was let go on the way. */
  private finish(): void {
    const { player } = this;
    if (!player || !this.made?.body.sliding) return;
    const { body, way } = this.made;
    const swam = this.struckAt !== null;
    way.frameAt(body.t, this.frame);
    const lying = swam ? player.lyingPose() : null;
    const { x, z } = this.place.design(body.position(this.at), this.spot);
    body.leave();
    player.group.rotation.order = 'XYZ';
    const floor = this.place.world({ x: swam ? x : POOL_SPOT, y: FLUME_WATER + FLUME_FLOOR, z: swam ? z : FLUME_DROP_LANE }, this.at);
    player.endRide({ x: floor.x, y: floor.y, z: floor.z, facing: this.heading() });
    if (lying) player.getUpFrom(lying);
    this.pets?.callPetsOffSlide();
    this.sound.stop();
    this.struckAt = null;
  }
}
