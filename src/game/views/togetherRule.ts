import { CAMERA_ZOOM_MAX, CAMERA_ZOOM_MIN, cameraViewHalfHeight } from '../../core/constants';

/**
 * **When two children on foot share one picture, and how far out it is.**
 * Pure arithmetic: no camera, no DOM. `Together.ts` asks it every frame.
 *
 * Jim, 1 Jan 2027: *"we should be joint when close together, both at the
 * start and any time they become close enough. If just quite far away, the
 * view should zoom out until they can no longer fit at minimum zoom, and then
 * should split. When coming together, again, should start at minimum zoom,
 * and zoom in as the two get closer or further away, without automatically
 * going very close. If the user overrides zoom, that should be respected and
 * treated as fixed until the next split or join."*
 *
 * Every threshold is what the camera can show (`cameraViewHalfHeight`, the
 * zoom's own limits), never a bare distance: on a tall phone they split
 * sooner across the screen than on a wide one.
 */

/** Room kept round each child inside the picture, metres on the screen's own axes: her body, her name and the pets at her heels; her hat and her name above, her feet below. */
export const ROOM_BESIDE = 3;
export const ROOM_ABOVE = 3;

/** They join only when both would fit at the furthest-out zoom with this much to spare, so a child walking along the limit does not make the screen flicker. */
export const JOIN_SPARE = 1.15;

/** The least time the screen stays joined or split before the distance may change it, seconds. */
export const HOLD_SECONDS = 1;

/** The automatic zoom comes in no closer than this: the ordinary framing a child starts with. */
export const COMFORT_ZOOM = 1;

/** Half of what a picture `width` by `height` pixels shows at zoom 1, at the point the camera looks at, metres. */
export function pictureHalf(width: number, height: number, out: { across: number; up: number }): { across: number; up: number } {
  const aspect = width / Math.max(1, height);
  out.up = cameraViewHalfHeight(aspect);
  out.across = out.up * aspect;
  return out;
}

/**
 * **The closest zoom at which both children are in one picture** that looks
 * at the point between them. `apartAcross` and `apartUp` are how far apart
 * they are along the screen's own right and up, metres; `halfAcross` and
 * `halfUp` are {@link pictureHalf}.
 */
export function fitZoom(apartAcross: number, apartUp: number, halfAcross: number, halfUp: number): number {
  const byWidth = halfAcross / (Math.abs(apartAcross) / 2 + ROOM_BESIDE);
  const byHeight = halfUp / (Math.abs(apartUp) / 2 + ROOM_ABOVE);
  return Math.min(byWidth, byHeight);
}

/**
 * The shared picture's zoom: as close as still holds them both, and no closer
 * than `closest`, which is {@link COMFORT_ZOOM} until a child chooses a zoom
 * herself and hers from then on. So a zoom she chose is kept, and gives way
 * only as far as is needed to keep both children in the picture.
 */
export function sharedZoom(fit: number, closest: number): number {
  return Math.min(CAMERA_ZOOM_MAX, Math.max(CAMERA_ZOOM_MIN, Math.min(closest, fit)));
}

/** Whether the screen is one picture, and for how long it has been what it is. */
export interface TogetherState {
  joined: boolean;
  held: number;
}

/**
 * The first answer, with nothing to be steady against: at the start, and
 * when whatever had the whole screen gives it back. One picture if they fit
 * comfortably, as {@link decide} would join them.
 */
export function decideAfresh(state: TogetherState, fit: number, apart: boolean): boolean {
  state.joined = !apart && fit >= CAMERA_ZOOM_MIN * JOIN_SPARE;
  state.held = 0;
  return state.joined;
}

/**
 * **This frame's answer**, into `state`, `dt` seconds after the last.
 *
 * - `apart`: they cannot be one picture whatever the distance (different
 *   spaces, or something else has a camera). Split at once.
 * - Joined, and {@link fitZoom} is under the furthest-out zoom: one of them
 *   would leave the picture. Split.
 * - Split, and they would fit at the furthest-out zoom with
 *   {@link JOIN_SPARE}: join.
 * - Neither within {@link HOLD_SECONDS} of the last change.
 */
export function decide(state: TogetherState, fit: number, apart: boolean, dt: number): boolean {
  state.held += dt;
  if (apart) {
    if (state.joined) {
      state.joined = false;
      state.held = 0;
    }
    return false;
  }
  if (state.held < HOLD_SECONDS) return state.joined;
  const wanted = state.joined ? fit >= CAMERA_ZOOM_MIN : fit >= CAMERA_ZOOM_MIN * JOIN_SPARE;
  if (wanted !== state.joined) {
    state.joined = wanted;
    state.held = 0;
  }
  return state.joined;
}

/** How many metres one pixel covers at the point looked at, in a picture `width` by `height` pixels at `zoom`. */
export function metresPerPixel(zoom: number, width: number, height: number): number {
  return (2 * cameraViewHalfHeight(width / Math.max(1, height))) / (zoom * Math.max(1, height));
}

/** The zoom at which a picture `width` by `height` pixels shows `scale` metres to the pixel: {@link metresPerPixel} the other way. */
export function zoomForScale(scale: number, width: number, height: number): number {
  return (2 * cameraViewHalfHeight(width / Math.max(1, height))) / (Math.max(scale, 1e-9) * Math.max(1, height));
}

/** Eases 0..1 in and out. */
export function eased(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}
