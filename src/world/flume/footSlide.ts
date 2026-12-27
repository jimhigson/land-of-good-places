import { Quaternion, Vector3 } from 'three';
import { discoverSecret } from '../../state/secrets';
import type { Player, RideHolder } from '../../entities/Player';
import type { Physics } from '../../physics/Physics';
import { liftClear, SlideFrame } from '../building/SlideRide';
import type { RidePlace } from '../thrillRide/frame';
import { upFor } from '../up';
import { FLUME_CHANNEL_TO } from './channel';
import { FLUME_CIRCUIT, FLUME_DROP_LANE, FLUME_MARKS, FLUME_TOP, FLUME_WATER } from './circuit';
import { FLUME_WAY } from './course';
import { FLUME_FLOOR } from './dimensions';
import { inTrough } from './inFlume';
import type { FlumeSound } from './sound';
import { PetSlides } from './petSlides';
import type { PloughingLog } from './splash';
import { FALL_FROM, FALL_LENGTH, FallWay, WaterSlider } from './waterSlider';

/**
 * **On foot, and onto the fall: down she slides** (Jim, 27 Dec 2026: *"if the
 * player runs in the log flume and onto the fall, they should slide down"*).
 *
 * Nobody boards it. The fall is as steep as a child can stand on and it is
 * running with water, so her feet go from under her wherever she comes onto
 * it, and from there she is the body that goes down the ginormous slide
 * (`slide/SlideBody.ts`): the planet pulls her, the channel holds her and the
 * water bears her up, down into the pool, which stops her. Then she gets up.
 */
export const FLUME_SLIDE_SECRET = 'secret.flumeSlide';

/** Steeper than this the water has her feet, degrees. */
const SLIPPY = 14;
/** Metres over the channel's floor within which her feet are in the water: hopping or not, it has them. */
const ON_IT = 0.3;
/** How far down the slope her feet go as they shoot out from under her, metres. */
const FEET_OUT = 0.6;
/** Landing on the fall from a hop takes the rest of her speed out of her, m/s. */
const FASTEST_IN = 6;
/** Seconds her standing self takes to go over into her lying one. */
const TUMBLE = 0.28;
/** Where in the pool she is put if she never reached it, by x. */
const POOL_SPOT = -4;

const START = FLUME_CIRCUIT.find((c) => c.s > FLUME_MARKS.lip && -c.t[1] > Math.sin((SLIPPY * Math.PI) / 180))!.s;
/** From above here it was the whole fall, or most of it. */
const MOST = (FLUME_TOP + FLUME_WATER) / 2;

export class FootSlide {
  /** Who comes down after her. */
  readonly pets: PetSlides;
  /** The water has just taken her: whatever was walking her is over. */
  onSwept: (() => void) | null = null;
  private readonly physics: Physics;
  private readonly place: RidePlace;
  private readonly sound: FlumeSound;
  /** She hits the pool, at a place in the ride's frame. */
  private readonly onPool: (at: Vector3) => void;
  private player: Player | null = null;
  /** Made the first time she needs it. */
  private slider: WaterSlider | null = null;
  private way: FallWay | null = null;
  private since = 0;
  private fromTop = false;
  private readonly frame = new SlideFrame();
  private readonly at = new Vector3();
  private readonly turn = new Quaternion();
  private readonly fromAt = new Vector3();
  private readonly fromTurn = new Quaternion();
  private readonly spot = new Vector3();
  private readonly hit = { position: new Vector3(), quaternion: new Quaternion(), into: 0, speed: 0 };

  constructor(physics: Physics, place: RidePlace, sound: FlumeSound, onPool: (at: Vector3) => void, onPet: (at: Vector3) => void) {
    this.physics = physics;
    this.place = place;
    this.sound = sound;
    this.onPool = onPool;
    this.pets = new PetSlides(physics, place, () => this.fallWay(), START, onPet);
  }

  private readonly holder: RideHolder = {
    holding: 'the log flume’s fall',
    letGo: () => this.finish(),
    companion: 'each after her, by the ride',
  };

  attachPlayer(player: Player): void {
    this.player = player;
  }

  /** How far round the flume she is as she slides, metres, or null. */
  get along(): number | null {
    return this.slider?.along ?? null;
  }

  /** Her, as she hits the pool and ploughs on through it, in the ride's frame. */
  get splashing(): PloughingLog | null {
    return this.slider?.body.sliding && this.slider.struckAt !== null ? this.hit : null;
  }

  update(dt: number): void {
    const { player } = this;
    if (!player || dt <= 0) return;
    if (!this.slider?.body.sliding) {
      const s = this.onFall(player);
      if (s !== null) this.fall(player, s);
    }
    if (this.slider?.body.sliding) this.slide(player, this.slider, dt);
    this.pets.update(dt, player);
  }

  private fallWay(): FallWay {
    return (this.way ??= new FallWay(this.place));
  }

  /** How far round she is if her feet are on the fall, or null. */
  private onFall(player: Player): number | null {
    if (!player.onOwnFeet) return null;
    const s = inTrough(this.place.design(player.position, this.at), ON_IT, START);
    return s !== null && s <= FLUME_CHANNEL_TO ? s : null;
  }

  /** Her feet go from under her. */
  private fall(player: Player, s: number): void {
    const way = this.fallWay();
    const slider = (this.slider ??= new WaterSlider(this.physics, this.place, way));
    const t = (s + FEET_OUT - FALL_FROM) / FALL_LENGTH;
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
    slider.board(t, speed, { group, root: model.root, head: model.head, leftLeg: model.leftLeg, rightLeg: model.rightLeg });
    this.fromAt.sub(this.at);
    this.since = 0;
    this.pets.begin(s);
    this.sound.start();
    this.onSwept?.();
  }

  private slide(player: Player, slider: WaterSlider, dt: number): void {
    const { body } = slider;
    const wasDry = slider.struckAt === null;
    this.since += dt;
    const going = slider.step(dt, this.spot);
    const { x, z } = this.spot;
    this.frame.tangent.copy(slider.frame.tangent);
    if (wasDry && slider.struckAt !== null) this.splash(player);
    if (!going) {
      this.finish();
      return;
    }
    body.pose(this.at, this.turn);
    if (slider.struckAt !== null) {
      const round = slider.along!;
      this.place.root.worldToLocal(this.place.world({ x, y: FLUME_WATER, z }, this.hit.position));
      FLUME_WAY.poseAt(round, { position: this.spot, turn: this.hit.quaternion });
      this.hit.into = round - slider.struckAt;
      this.hit.speed = body.speed;
      if (this.hit.into === 0) this.onPool(this.hit.position);
    }
    // Over she goes: from how she stood, into how she lies.
    const k = 1 - Math.min(1, this.since / TUMBLE);
    if (k > 0) {
      this.at.addScaledVector(this.fromAt, k * k);
      this.turn.slerp(this.fromTurn, k * k);
    }
    player.setRideFrame(this.at, this.turn, this.heading());
    this.sound.update(body.speed, dt);
  }

  private splash(player: Player): void {
    player.rideFace = 'happy';
    this.sound.splash(1);
    if (this.fromTop) discoverSecret(FLUME_SLIDE_SECRET);
  }

  private heading(): number {
    return Math.atan2(this.frame.tangent.x, this.frame.tangent.z);
  }

  /** She gets up in the pool, where she stopped: or in the middle of it, if she was let go on the way. */
  private finish(): void {
    const { player, slider } = this;
    if (!player || !slider?.body.sliding) return;
    const { body, way } = slider;
    const swam = slider.struckAt !== null;
    way.frameAt(body.t, this.frame);
    const lying = swam ? player.lyingPose() : null;
    const { x, z } = this.place.design(body.position(this.at), this.spot);
    body.leave();
    player.group.rotation.order = 'XYZ';
    const floor = this.place.world({ x: swam ? x : POOL_SPOT, y: FLUME_WATER + FLUME_FLOOR, z: swam ? z : FLUME_DROP_LANE }, this.at);
    player.endRide({ x: floor.x, y: floor.y, z: floor.z, facing: this.heading() });
    if (lying) player.getUpFrom(lying);
    this.sound.stop();
  }
}
