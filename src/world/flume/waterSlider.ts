import { Quaternion, Vector3 } from 'three';
import type { Physics } from '../../physics/Physics';
import { SlideFrame } from '../building/SlideRide';
import { SLIDE_AIR, SLIDE_TUNING, SlideBody, type SlideRider, type SlideWater, type SlideWay } from '../slide/SlideBody';
import type { RidePlace } from '../thrillRide/frame';
import type { CoursePose, RideCourse } from '../thrillRide/types';
import { upFor } from '../up';
import { FLUME_CHANNEL_TO } from './channel';
import { FLUME_MARKS, FLUME_WATER } from './circuit';
import { FLUME_WAY } from './course';

/**
 * The longest step while somebody is on the fall, seconds. A body goes down it at 15 m/s, twice as fast as down the big slide,
 * and in steps of the big slide's length it was held almost still for a frame on its way down: at 60 fps, two steps a frame and it never is.
 */
const STEP = 1 / 100;
/** What is slid along: from this far before the fall to this far past the splash, all of it in line with the fall. */
const BEFORE = 14;
const PAST = 13;
export const FALL_FROM = FLUME_MARKS.lip - BEFORE;
export const FALL_LENGTH = FLUME_MARKS.splash + PAST - FALL_FROM;
/** How much of the pool's water a body has to push out of its way: its speed falls by this share of itself each metre. */
const POOL_DRAG = 0.34;
/** Its middle this near the pool's water is in it, metres; and slower than this there it is stopping, m/s. */
const HER_WATER = { inAt: 0.3, stopping: 1.1 };
/** It has stopped after so long of it, seconds. */
const STOPPED_FOR = 0.25;
/** Held up on the fall this long, seconds, or this far from it, metres, it goes no further by itself. */
const HELD_FOR = 2;
const OFF_IT = 3;

/** The water's own way down the fall and across the pool, in the world. */
export class FallWay implements SlideWay {
  readonly length = FALL_LENGTH;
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
    this.course.poseAt(FALL_FROM + Math.min(1, Math.max(0, t)) * FALL_LENGTH, this.pose);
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

/**
 * **One body going down the fall in the water**: her, or one of her pets
 * after her. The planet pulls it, the channel holds it and the water bears it
 * up, down into the pool, which stops it.
 */
export class WaterSlider implements SlideWater {
  drag = SLIDE_AIR;
  readonly body: SlideBody;
  readonly way: FallWay;
  /** How far round it hit the pool, or null while it has not. */
  struckAt: number | null = null;
  /** Drag of its own on the fall, paddling back from the one in front. */
  held = 0;
  /** The fall where it is. */
  readonly frame = new SlideFrame();
  private readonly place: RidePlace;
  private readonly water: typeof HER_WATER;
  private slow = 0;
  private readonly probe = new SlideFrame();
  private readonly spot = new Vector3();

  constructor(physics: Physics, place: RidePlace, way: FallWay, water: typeof HER_WATER = HER_WATER, groups?: number) {
    this.water = water;
    this.place = place;
    this.way = way;
    this.body = new SlideBody(physics, way, { ...SLIDE_TUNING, push: 0, step: STEP }, groups);
  }

  /** How far round it is, metres, or null when it is not sliding. */
  get along(): number | null {
    return this.body.sliding ? FALL_FROM + this.body.t * FALL_LENGTH : null;
  }

  board(t: number, speed: number, rider: SlideRider): void {
    this.body.board(t, speed, rider);
    this.slow = 0;
    this.struckAt = null;
  }

  /** One frame of it, before the world steps: `false` once it has stopped, or can go no further. `at` is where its middle is, in the ride's flat frame. */
  step(dt: number, at: Vector3): boolean {
    const { body } = this;
    body.follow();
    this.way.frameAt(body.t, this.frame);
    const round = FALL_FROM + body.t * FALL_LENGTH;
    this.place.design(body.position(this.spot), at);
    if (this.struckAt === null && round > FLUME_CHANNEL_TO && at.y < FLUME_WATER + this.water.inAt) this.struckAt = round;
    this.slow = body.speed < this.water.stopping ? this.slow + dt : 0;
    if (this.slow > (this.struckAt === null ? HELD_FOR : STOPPED_FOR) || body.out || body.offLine > OFF_IT) return false;
    this.drag = this.struckAt === null ? SLIDE_AIR + this.held : POOL_DRAG;
    body.drive(dt, this);
    return true;
  }

  /** How far under the water a place is: the channel's, or the pool's once it is past the end of that. */
  depthAt(p: Vector3, up: Vector3): number {
    const { way, body, probe } = this;
    let t = body.t;
    for (let i = 0; i < 2; i += 1) {
      way.frameAt(t, probe);
      t += this.spot.subVectors(p, probe.position).dot(probe.tangent) / FALL_LENGTH;
    }
    if (FALL_FROM + t * FALL_LENGTH > FLUME_CHANNEL_TO) {
      upFor(p.x, p.y, p.z, up);
      return FLUME_WATER - this.place.design(p, this.spot).y;
    }
    up.copy(way.frameAt(t, probe).up);
    return -this.spot.subVectors(p, probe.position).dot(up);
  }
}
