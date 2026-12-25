import { Matrix4, Quaternion, Vector3 } from 'three';
import { courseOf } from '../thrillRide/course';
import type { CoursePose, RideCourse } from '../thrillRide/types';
import { FLUME_CIRCUIT, FLUME_LENGTH, FLUME_MARKS } from './circuit';

/** The water's own way round: the middle of its surface, square to it. What the channel is laid along. */
export const FLUME_WAY: RideCourse = /* @__PURE__ */ courseOf(FLUME_CIRCUIT, FLUME_LENGTH);

/** Seconds, for what moves while a log stands still. */
export interface FlumeClock {
  now: number;
}

/** A log rests on the water at two places, this far each way from its middle. */
const REST = 1.05;
/** …and its ends reach this far, which the foot of the lift and of the drop lift it by. */
const ENDS = 1.55;
/** How far the water swings a log from side to side, noses it about, rolls it and lifts it. */
const SWING = 0.07;
const NOSE = 0.032;
const ROLL = 0.045;
const BOB = 0.035;
/** Metres over which the water's hold fades in and out at the lift and the drop. */
const FADE = 3;

const between = (s: number, from: number, to: number): number => Math.min(1, Math.max(0, Math.min(s - from, to - s) / FADE));
const wrap = (s: number): number => ((s % FLUME_LENGTH) + FLUME_LENGTH) % FLUME_LENGTH;

/** How freely a log floats, 0 on the lift's belt and on the drop, 1 on open water. */
export function afloat(distance: number): number {
  const s = wrap(distance);
  const { liftFoot, liftTop, lip, splash } = FLUME_MARKS;
  return Math.max(between(s, -FADE, liftFoot), between(s, liftTop, lip), between(s, splash + 1, FLUME_LENGTH + FADE));
}

/** A push from side to side that lingers at each wall and comes off it with a knock. */
function drift(s: number): number {
  const wave = Math.sin(s * 0.55) + 0.45 * Math.sin(s * 0.93 + 1.3);
  return Math.max(-1, Math.min(1, wave * 1.15));
}

/**
 * **The course as a log runs it**: carried along the water, resting on it near
 * its nose and its tail, so it bridges the bends and tips over the edge of the
 * drop whole. On open water it swings, noses about, rolls and bobs; where, by
 * how far round it is, so every run is the same, with a little bobbing by
 * `clock` for a log that is standing.
 */
export function flumeCourse(clock: FlumeClock): RideCourse {
  const back: CoursePose = { position: new Vector3(), turn: new Quaternion() };
  const front: CoursePose = { position: new Vector3(), turn: new Quaternion() };
  const tail: CoursePose = { position: new Vector3(), turn: new Quaternion() };
  const nose: CoursePose = { position: new Vector3(), turn: new Quaternion() };
  const way = new Vector3();
  const side = new Vector3();
  const up = new Vector3();
  const lean = new Quaternion();
  const frame = new Matrix4();
  const X = new Vector3(1, 0, 0);
  // flat-ok: the log's own up, in its own frame, turned by the way it is on
  const Y = new Vector3(0, 1, 0);
  const Z = new Vector3(0, 0, 1);
  return {
    ...FLUME_WAY,
    poseAt(distance: number, into: CoursePose) {
      FLUME_WAY.poseAt(distance - REST, back);
      FLUME_WAY.poseAt(distance + REST, front);
      FLUME_WAY.poseAt(distance, into);
      FLUME_WAY.poseAt(distance - ENDS, tail);
      FLUME_WAY.poseAt(distance + ENDS, nose);
      way.subVectors(front.position, back.position).normalize();
      side.crossVectors(Y, way).normalize();
      up.crossVectors(way, side);
      const free = afloat(distance);
      const s = wrap(distance);
      const t = clock.now;
      // Half way from the water's middle to the line between the two ends: as far from the wall inside a bend as outside.
      const { position } = into;
      position.x += ((front.position.x + back.position.x) / 2 - position.x) / 2;
      position.z += ((front.position.z + back.position.z) / 2 - position.z) / 2;
      position.y = Math.max(position.y, (front.position.y + back.position.y) / 2, (nose.position.y + tail.position.y) / 2);
      position.addScaledVector(side, free * SWING * drift(s));
      position.y += free * BOB * (Math.sin(s * 1.7) * 0.6 + Math.sin(t * 1.9 + s) * 0.4);
      into.turn.setFromRotationMatrix(frame.makeBasis(side, up, way));
      into.turn.multiply(lean.setFromAxisAngle(Y, free * NOSE * Math.cos(s * 0.55 + 0.4)));
      into.turn.multiply(lean.setFromAxisAngle(Z, free * ROLL * (Math.sin(s * 1.1) * 0.6 + Math.sin(t * 1.3 + s) * 0.4)));
      // The pool throws its nose up as it ploughs in, and lets it down again.
      const into_ = s - FLUME_MARKS.splash;
      const plough = into_ > 0 && into_ < 13 ? Math.sin((Math.PI * into_) / 13) * Math.cos(into_ * 0.75) : 0;
      into.turn.multiply(lean.setFromAxisAngle(X, -0.13 * plough + free * 0.02 * Math.sin(s * 1.35)));
    },
  };
}
