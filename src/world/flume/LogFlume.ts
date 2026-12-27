import { Group, Mesh, Quaternion, Vector3 } from 'three';
import type { FrameContext } from '../../core/types';
import { PALETTE } from '../../core/palette';
import { addSmoothOutline, inkTint, solid } from '../../art/style/materials';
import { JUMP_APEX_HEIGHT, type Player } from '../../entities/Player';
import type { Physics } from '../../physics/Physics';
import { RidePlace } from '../thrillRide/frame';
import { buildStation } from '../thrillRide/station';
import { ThrillRide, type ThrillRideOptions } from '../thrillRide/ThrillRide';
import type { RideShot, ThrillRideSystem } from '../thrillRide/types';
import type { RideThrill } from '../thrillRide/mood';
import { keepRigidOnSphere } from '../geo/warp';
import type { RideLifts } from '../lift/RideLifts';
import { waterLookAsked, type WaterBody } from '../parkWater/ParkWater';
import { buildChannel, FLUME_STATION } from './channel';
import { FLUME_CIRCUIT, FLUME_LENGTH, FLUME_MARKS, FLUME_WATER } from './circuit';
import { FLUME_WAY, flumeCourse, type FlumeClock } from './course';
import { FLUME_ENVELOPE, FLUME_FEET, FLUME_FLOOR, FLUME_LOG_DRAUGHT, FLUME_LOG_HALF_LENGTH, FLUME_LOG_HALF_WIDTH, FLUME_LOG_SIDE, FLUME_ROWS, FLUME_SEAT_X } from './dimensions';
import { FaceLight } from './faceLight';
import { flumePiece, joined, paintedMaterial } from './kit';
import { inTrough } from './inFlume';
import { inPool } from './pool';
import { FLUME_FOOTPRINT_RADIUS, FLUME_PLOT_CENTRE, FLUME_PLOT_ID } from './plot';
import { FootSlide } from './footSlide';
import type { SlidingLine } from './petSlides';
import { FlumeSound } from './sound';
import { FlumeSplash, PLOUGH } from './splash';
import { buildWater, type FlumeWater } from './water';

/** How many seconds behind the first each log is as the park opens: with that at the platform, the others are on level water. */
export const FLUME_LAGS = [0, 10, 33.5] as const;
/** With her on foot in the channel, the logs wait while one is this near behind her, or nearly level with her, metres from its middle. */
const NEAR_BEHIND = 8;
const LEVEL = 1.9;
/** …and with her in the pool, one waits this far before the top of the fall. */
const BEFORE_FALL = 5;
/** The hole a log knocks in the pool as it lands, and how deep one pushes it as it floats on, metres. */
const HIT = { wide: 1.1, depth: 0.75 } as const;
const HULL = 0.07;
/** …and the hole she knocks in it, without one. */
const HER_HIT = { wide: 0.7, depth: 0.5 } as const;
/** …and one of her pets. */
const PET_HIT = { wide: 0.45, depth: 0.2 } as const;
/** The ride's name, which its solids are built under too. */
const NAME = 'logFlume';
/** Which log the duck rides, sat on its stern behind the seats, and how big it is beside the one modelled. */
const DUCKS_LOG = 1;
const DUCK_SIZE = 0.45;

/**
 * **What she sees, by where her log is.** Her eyes round to the lift, over the
 * top of the drop and out of the pool; her face on the climb and as it falls;
 * the log from outside winding along the top and hitting the water.
 */
export const FLUME_SHOTS: readonly RideShot[] = [
  { from: 0, view: 'eyes' },
  { from: FLUME_MARKS.liftFoot + 5, view: 'her' },
  { from: FLUME_MARKS.liftTop + 3, view: 'outside', eye: [-2, 16.5, 3], across: 12 },
  { from: FLUME_MARKS.lip - 19, view: 'eyes' },
  { from: FLUME_MARKS.lip + 5.5, view: 'her' },
  { from: FLUME_MARKS.splash - 4.5, view: 'outside', eye: [-7.5, 2.5, 4.4], across: 11 },
  // Two thirds of a second on, with the spray still coming down all round her.
  { from: FLUME_MARKS.splash + 7, view: 'eyes' },
];

/** Where the camera that looks back at her is bolted, in her log's frame. */
export const FLUME_HER_EYE = [0.1, 1.95, 3.1] as const;

const THRILLS: readonly RideThrill[] = [
  { from: FLUME_MARKS.lip - 0.5, to: FLUME_MARKS.splash + 1, feel: 'gasp' },
  { from: FLUME_MARKS.splash + 1, to: FLUME_MARKS.splash + PLOUGH + 4, feel: 'cheer' },
];

function createLog(index: number): Mesh {
  const pieces = [flumePiece('log')];
  if (index === DUCKS_LOG) pieces.push(flumePiece('duck').scale(DUCK_SIZE, DUCK_SIZE, DUCK_SIZE).translate(0, FLUME_LOG_SIDE, -FLUME_LOG_HALF_LENGTH + 0.12));
  const log = solid(new Mesh(joined(pieces, 'log'), paintedMaterial()));
  log.name = `logFlume:log-${index}`;
  addSmoothOutline(log, 0.018, inkTint(PALETTE.bark));
  return log;
}

class LogFlume extends ThrillRide {
  private readonly works: FlumeWorks;
  readonly waters: readonly WaterBody[];
  private readonly faceLight = new FaceLight();

  constructor(options: ThrillRideOptions, works: FlumeWorks) {
    super(options);
    this.works = works;
    this.waters = works.water.bodies;
    this.group.add(works.splash.root);
  }

  override attachPlayer(player: Player): void {
    super.attachPlayer(player);
    this.works.player = player;
    this.works.foot.attachPlayer(player);
  }

  attachPets(pets: SlidingLine): void {
    this.works.foot.pets.line = pets;
  }

  set onSwept(swept: () => void) {
    this.works.foot.onSwept = swept;
  }

  override update(context: FrameContext): void {
    const { works } = this;
    works.clock.now = context.elapsed;
    works.foot.update(context.dt);
    works.sound.onLift = this.isRiding && this.along > FLUME_MARKS.liftFoot && this.along < FLUME_MARKS.liftTop;
    super.update(context);
    FLUME_LAGS.forEach((_, log) => (works.along[log] = this.alongOf(log)));
    works.update(context, this.herTrain);
    this.faceLight.update(context.dt, this.group, this.isRiding && this.shots.view === 'her' && this.along > FLUME_MARKS.lip);
    if (!this.isRiding) works.splash.dryPicture();
    works.splash.onPicture(context.dt, this.camera, this.isRiding ? this.shots.view : null);
  }
}

/** What moves on the flume besides the logs: its water, the splash, the beaver. */
class FlumeWorks {
  readonly clock: FlumeClock = { now: 0 };
  /** Where each log is, metres round, as last asked. */
  readonly along: number[] = FLUME_LAGS.map(() => 0);
  readonly sound = new FlumeSound();
  readonly splash: FlumeSplash;
  /** Her, down the fall without a log. */
  readonly foot: FootSlide;
  player: Player | null = null;
  private readonly place: RidePlace;
  private readonly logs: readonly Mesh[];
  readonly water: FlumeWater;
  private readonly beaver: Group;
  private readonly was: number[];
  private readonly ends = FLUME_LAGS.flatMap(() => [new Vector3(), new Vector3()]);
  private readonly at = new Vector3();
  // flat-ok: only its first value: the constructor sets it to the pool's own up
  private readonly up = new Vector3(0, 1, 0);
  private readonly hit = { position: new Vector3(), quaternion: new Quaternion(), into: 0, speed: 0 };

  constructor(physics: Physics, place: RidePlace, logs: readonly Mesh[], water: FlumeWater, beaver: Group) {
    this.foot = new FootSlide(physics, place, this.sound, (at) => this.disturb(at, HER_HIT.wide, HER_HIT.depth), (at) => {
      this.disturb(at, PET_HIT.wide, PET_HIT.depth);
      this.splash.little(at);
      this.sound.splash(this.nearness() * 0.6);
    });
    this.place = place;
    this.logs = logs;
    this.water = water;
    this.splash = new FlumeSplash(waterLookAsked() === 'off', (at) => this.disturb(at, 0.3, 0.05));
    this.beaver = beaver;
    this.was = FLUME_LAGS.map(() => 0);
    // The pool's own up, in the ride's frame: what its drops fall against.
    const pool = { x: -6, y: FLUME_WATER, z: FLUME_CIRCUIT[0]!.p[2] };
    place.bent({ ...pool, y: pool.y + 1 }, this.up);
    this.up.sub(place.bent(pool, this.at)).normalize();
  }

  /** `herLog` is the one she is riding, if she is. */
  update({ dt, elapsed }: FrameContext, herLog: number | null): void {
    this.water.update(elapsed);
    this.water.running.logs.fromArray(this.along);
    this.beaver.rotation.x = 0.1 + 0.1 * Math.max(0, Math.sin(elapsed * 9)) * (Math.sin(elapsed * 1.3) > -0.4 ? 1 : 0);
    let ploughing: typeof this.hit | null = null;
    for (let i = 0; i < this.logs.length; i += 1) {
      const into = this.along[i]! - FLUME_MARKS.splash;
      const before = this.was[i]! - FLUME_MARKS.splash;
      this.was[i] = this.along[i]!;
      if (into >= 0 && before < 0 && into < 4) {
        const hers = i === herLog;
        this.sound.splash(hers ? 1 : this.nearness());
        if (hers) this.splash.wetPicture();
      }
      if (into < -0.6 || into > PLOUGH) continue;
      const log = this.logs[i]!;
      if (into >= 0 && before < 0) this.disturb(log.position, HIT.wide, HIT.depth);
      this.hit.position.copy(log.position);
      this.hit.quaternion.copy(log.quaternion);
      this.hit.into = into;
      this.hit.speed = FLUME_WAY.speedAt(this.along[i]!);
      ploughing = this.hit;
    }
    this.splash.update(dt, this.foot.splashing ?? ploughing, this.up);
  }

  /** Each log pushes the pool's water out of its way, in two places along it: `LivePool`'s to ask, while the pool is seen. */
  plough(dt: number): void {
    for (let i = 0; i < this.logs.length; i += 1) {
      const log = this.logs[i]!;
      for (const [k, z] of [FLUME_LOG_HALF_LENGTH * 0.6, -FLUME_LOG_HALF_LENGTH * 0.6].entries()) {
        // flat-ok: along the log, in its own frame
        const end = this.ends[i * 2 + k]!.set(0, -FLUME_LOG_DRAUGHT, z);
        this.water.pool.stir(log.localToWorld(end), dt, FLUME_LOG_HALF_WIDTH * 0.85, HULL);
      }
    }
  }

  /** The pool is pushed down at a place in the ride's frame. */
  private disturb(at: Vector3, wide: number, depth: number): void {
    this.water.pool.splashAt(this.place.root.localToWorld(this.at.copy(at)), wide, depth);
  }

  /** How loud a splash is where she stands, 0 to 0.6. */
  private nearness(): number {
    if (!this.player) return 0;
    const away = this.logs[0]!.parent!.getWorldPosition(this.at).distanceTo(this.player.position);
    return 0.6 * Math.max(0, 1 - away / 45);
  }

  /** How far round she is on foot in the channel, or sliding down it, metres; in the pool; or not in the water at all. */
  private whereSheIs(): number | 'pool' | null {
    const { player } = this;
    if (this.foot.along !== null) return this.foot.along;
    if (!player || player.riding) return null;
    const her = this.place.design(player.position, this.at);
    if (Math.hypot(her.x - FLUME_PLOT_CENTRE.x, her.z - FLUME_PLOT_CENTRE.z) > FLUME_FOOTPRINT_RADIUS) return null;
    // Hopping about in it too, but not under it.
    if (her.y < FLUME_WATER + JUMP_APEX_HEIGHT && her.y > FLUME_WATER + FLUME_FLOOR - 0.15 && inPool(her.x, her.z)) return 'pool';
    return inTrough(her, JUMP_APEX_HEIGHT - FLUME_FLOOR);
  }

  /**
   * **Would a log run into her?** Then every one waits until she has moved on.
   * One in front of her floats on out of her way, so it is never the ride that
   * keeps her from the fall, nor she that keeps the ride from running unless
   * she stands in it.
   */
  sheIsInTheWay(logs: readonly number[]): boolean {
    // Nor into one of her pets, waiting its turn at the top or on its way down.
    if (this.inTheWay(this.whereSheIs(), logs)) return true;
    for (const pet of this.foot.pets.along) if (this.inTheWay(pet, logs)) return true;
    return false;
  }

  private inTheWay(her: number | 'pool' | null, logs: readonly number[]): boolean {
    if (her === null) return false;
    return logs.some((log) => {
      // Stood on a log on the fall: it goes from under her, and she slides after it.
      const stoodOnIt = this.foot.along === null && her !== 'pool' && Math.abs(her - log) < LEVEL && log > FLUME_MARKS.lip && log < FLUME_MARKS.splash;
      if (stoodOnIt) return false;
      if (her === 'pool') return log > FLUME_MARKS.lip - BEFORE_FALL && log < FLUME_MARKS.poolOut + LEVEL;
      const ahead = (((her - log + LEVEL) % FLUME_LENGTH) + FLUME_LENGTH) % FLUME_LENGTH;
      return ahead < LEVEL + NEAR_BEHIND;
    });
  }
}

/** The log flume, standing on its plot. */
export function createLogFlume(physics: Physics, lifts: RideLifts): ThrillRideSystem | null {
  return physics.ownedBy(NAME, () => {
    const place = new RidePlace(FLUME_PLOT_ID, FLUME_PLOT_CENTRE);
    const { beaver: at, beaverYaw } = buildChannel(physics, place);
    const water = buildWater(place);
    const station = buildStation(physics, place, FLUME_STATION, NAME, 'Log Flume');

    const beaver = keepRigidOnSphere(new Group());
    beaver.name = 'logFlume:beaver';
    const stand = new Group();
    stand.position.copy(at);
    stand.rotation.y = beaverYaw;
    stand.add(beaver);
    const animal = solid(new Mesh(flumePiece('beaver'), paintedMaterial()));
    addSmoothOutline(animal, 0.012, inkTint(PALETTE.barkDark));
    // Its teeth on the post, which stands where it is put.
    animal.position.z = -0.62;
    beaver.add(animal);
    place.flat.add(stand);
    physics.solid(animal, 'hull', 'flume beaver');
    place.curve();

    const lift = lifts.build(physics, station.lift);
    const logs = FLUME_LAGS.map((_, i) => createLog(i));
    const works = new FlumeWorks(physics, place, logs, water, beaver);
    water.stirred = (dt) => works.plough(dt);
    // Hers on the platform's side, her pet's beside her; two children behind.
    const seats = FLUME_ROWS.flatMap((z) => [-1, 1].map((side) => ({ car: 0, x: side * FLUME_SEAT_X, y: FLUME_FEET, z })));
    const ride: LogFlume = new LogFlume(
      {
        name: NAME,
        title: 'Log Flume',
        place,
        course: flumeCourse(works.clock),
        trains: logs.map((log) => [log]),
        pitch: 0,
        envelope: FLUME_ENVELOPE,
        // Slow past the platform, so a log takes a while to be out of the next one's way.
        timing: { lags: FLUME_LAGS, clear: 8, stand: 12 },
        thrills: THRILLS,
        hold: () => works.sheIsInTheWay(logs.map((_, i) => ride.alongOf(i))),
        seats,
        station: station.spots,
        lift,
        shots: FLUME_SHOTS,
        herEye: FLUME_HER_EYE,
        sound: works.sound,
      },
      works,
    );
    logs.forEach((log, i) => physics.movingSolid(log, 'mesh', `flume log ${i + 1}`));
    return ride;
  });
}
