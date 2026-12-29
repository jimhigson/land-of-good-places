import { type PerspectiveCamera, Vector3 } from 'three';
import { clamp, lerp } from '../../core/mathUtils';
import { fitCameraToViewport } from '../../core/RideCamera';
import { OUTSIDE_FROM, OUTSIDE_TO } from './flight';
import { eased } from './wheelPace';

/**
 * **Her car seen from outside as it flies off the wheel** (Jim, 28 Dec 2026:
 * *"switch to outside perspective tracking the ascent for some of the flying
 * upwards"*): the camera goes up beside it, in front and to one side, slowly
 * coming round and over it, so that the park falls away behind and below.
 *
 * It is the ride's own camera moved out of the car and back, by a clean cut
 * each way. In the frame of the wheel's hub.
 */

/** Vertical field of view, degrees, on a wide screen. */
const FOV = 50;
/** From the camera to the car, metres. */
const AWAY = 11.5;
/** Off straight ahead of her, and above level, radians: as it lets go, and as the clouds come. */
const ROUND = [0.2, 1] as const;
const OVER = [0.3, 0.46] as const;
/** What it looks at, over the car's floor: the car above the middle of the picture, its fire in the lower half. */
const LOOKS_AT = 0.7;
/**
 * The near side of what is drawn, metres: all of it by the wheel; and in the
 * clouds only what is about the car and past it, or a cloud comes between.
 */
const NEAR = [0.1, 8.2] as const;
/** How far she may turn the view round the car by hand, radians. */
const BY_HAND = 0.6;

const aim = new Vector3();

/**
 * Puts `camera` (a child of the hub's frame) beside a car whose floor is at
 * `floor`. `side`: 1 or -1, along the axle. `turned`: how far she has turned
 * her head since the cut. `calm`: it keeps its place and nothing goes round.
 */
export function frameFromOutside(camera: PerspectiveCamera, floor: Readonly<Vector3>, clock: number, side: number, turned: number, calm: boolean): void {
  const along = calm ? 0.35 : eased((clock - OUTSIDE_FROM) / (OUTSIDE_TO - OUTSIDE_FROM));
  const round = side * lerp(ROUND[0], ROUND[1], along) - clamp(turned, -BY_HAND, BY_HAND);
  const over = lerp(OVER[0], OVER[1], along);
  aim.copy(floor);
  aim.y += LOOKS_AT;
  camera.position.set(Math.sin(round) * Math.cos(over), Math.sin(over), -Math.cos(round) * Math.cos(over)).multiplyScalar(AWAY).add(aim);
  // The hub's own frame turns with the park's ground, so the turn is worked out in it.
  aim.sub(camera.position).normalize();
  const near = NEAR[clock > (OUTSIDE_FROM + OUTSIDE_TO) / 2 ? 1 : 0];
  if (camera.near !== near) setNear(camera, near);
  camera.rotation.set(Math.asin(aim.y), Math.atan2(-aim.x, -aim.z), 0, 'YXZ');
}

function setNear(camera: PerspectiveCamera, near: number): void {
  camera.near = near;
  camera.updateProjectionMatrix();
}

export function fitOutsideView(camera: PerspectiveCamera, width: number, height: number): void {
  fitCameraToViewport(camera, FOV, width, height);
}
