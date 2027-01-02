import { CAMERA_DISTANCE, CAMERA_PITCH_DEGREES, CAMERA_YAW_DEGREES, CAMERA_ZOOM_MAX } from '../../core/constants';
import type { IsoCamera } from '../../core/IsoCamera';
import { lerp, smoothstep } from '../../core/mathUtils';
import type { PlayerSession } from './PlayerSession';

/**
 * **A door's close shot** (`Game.throughDoor`). Seconds from the door
 * taking her to the cut, as the camera comes in close and she walks on into
 * the doorway; the iris closes over the last `IRIS_CLOSE_SECONDS` of it.
 */
export const DOOR_IN_SECONDS = 0.7;
/** Seconds the camera takes back out to her own framing the far side, from the iris starting to open. */
export const DOOR_OUT_SECONDS = 0.75;
/** How far she walks in from a doorway the far side, metres — into the room, or out onto the path. */
export const DOOR_WALK_IN_FROM = 1.8;
/** About this much of the world round her in the close shot, half-width and half-height, metres: her (`KID_HEIGHT` 2.12 m) and the doorway. */
const DOOR_CLOSE_HALF_WIDTH = 3.4;
const DOOR_CLOSE_HALF_HEIGHT = 2.5;
/**
 * The close shot's tilt and stand-back: lower and nearer than the rig's 38°
 * and 90 m, so the camera comes down to her rather than only zooming — on the
 * rig's own bearing, so whatever a room cuts away for the rig stays cut away.
 */
export const DOOR_CLOSE_PITCH_DEGREES = 30;
export const DOOR_CLOSE_DISTANCE = 28;

/** The close shot's zoom for `camera`, whose own was `own`. Never further out than she had it. */
export function doorCloseZoom(camera: IsoCamera, own: number): number {
  return Math.min(CAMERA_ZOOM_MAX, Math.max(own, camera.zoomToFit(DOOR_CLOSE_HALF_WIDTH, DOOR_CLOSE_HALF_HEIGHT, 0)));
}

/** The door's shot, `k` of the way from her own camera's pose and zoom `own` to the close one, at zoom `close`. */
export function doorPose(camera: IsoCamera, own: number, close: number, k: number): void {
  camera.setShotOverride(CAMERA_YAW_DEGREES, lerp(CAMERA_PITCH_DEGREES, DOOR_CLOSE_PITCH_DEGREES, k), CAMERA_DISTANCE * Math.pow(DOOR_CLOSE_DISTANCE / CAMERA_DISTANCE, k));
  camera.setZoomTarget(own * Math.pow(close / own, k));
}

/**
 * **A second child's way into a booth, seen close** as player one's is
 * (`Game.intoBooth`): her own camera comes in on her at its door, its curtain
 * closes over her own half, and when it opens again she walks out a step and
 * her camera goes back to where she had it. On the park's frames, so the real
 * pause holds it.
 */
export class BoothDoorShot {
  private readonly session: PlayerSession;
  private phase: 'in' | 'booth' | 'out' | null = null;
  private since = 0;
  private own = 1;
  private close = 1;
  private then: (() => void) | null = null;

  constructor(session: PlayerSession) {
    this.session = session;
  }

  /** She is at the door, and the booth's curtain has not begun to close. */
  get goingIn(): boolean {
    return this.phase === 'in';
  }

  /** In close on her, and then `then` (the booth's curtain). */
  start(then: () => void): void {
    const { camera, tapNavigator } = this.session;
    if (this.phase === null) this.own = camera.targetZoom;
    this.close = doorCloseZoom(camera, this.own);
    this.phase = 'in';
    this.since = 0;
    this.then = then;
    tapNavigator.cancel();
    camera.cancelLook();
  }

  /** A frame on. `shut`: her booth has her, from its curtain closing to its opening again. */
  update(dt: number, shut: boolean): void {
    const { session, own, close } = this;
    const { camera, player, tapNavigator } = session;
    if (this.phase === null) return;
    if (this.phase === 'booth') {
      if (shut) return;
      this.phase = 'out';
      this.since = 0;
      tapNavigator.cancel();
      const facing = player.facing + Math.PI;
      const { x, y, z } = player.position;
      tapNavigator.walkFor([{ x: x + Math.sin(facing) * DOOR_WALK_IN_FROM, y, z: z + Math.cos(facing) * DOOR_WALK_IN_FROM }], () => undefined, true);
    }
    this.since += dt;
    if (this.phase === 'in') {
      doorPose(camera, own, close, smoothstep(0, 1, this.since / DOOR_IN_SECONDS));
      if (this.since < DOOR_IN_SECONDS) return;
      this.phase = 'booth';
      const { then } = this;
      this.then = null;
      then?.();
      return;
    }
    if (this.since < DOOR_OUT_SECONDS) {
      doorPose(camera, own, close, 1 - smoothstep(0, 1, this.since / DOOR_OUT_SECONDS));
      return;
    }
    this.phase = null;
    camera.clearPoseOverride();
    camera.setZoomTarget(own);
  }
}
