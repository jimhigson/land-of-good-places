import { Vector3, type PerspectiveCamera } from 'three';
import type { ViewRect } from './ViewLayout';

/**
 * **Which way the other child is, as her half of the screen shows it.** Jim,
 * 1 Jan 2027: *"Each half has an arrow at its edge towards the other player.
 * Indoors the arrow points at the door of the building she is in."*
 *
 * The arithmetic and nothing else: no DOM, and no allocation (the scratch
 * vectors are the module's own). `ui/FindArrows.ts` draws with it.
 */

const _rel = /* @__PURE__ */ new Vector3();
const _flat = /* @__PURE__ */ new Vector3();

/**
 * Whether `point` is in the picture `camera` draws, with `insetX` and
 * `insetY` of the half-picture taken off each side (0.1 leaves the middle
 * 90 %; a negative one reaches past the edge).
 *
 * Worked from the camera's own axes and its projection with no divide, so a
 * point behind the eye is never "in the picture" (`Vector3.project` flips
 * its signs there and says it is), and it is right under a shifted frame
 * (`IsoCamera.shiftFrame`), which moves the picture's middle. Not
 * `IsoCamera.isOnScreen`: that is a box at the focus's depth, and answers
 * true for everything before the camera is first aimed.
 *
 * `camera.matrixWorld` must be this frame's.
 */
export function seenIn(camera: PerspectiveCamera, point: Readonly<Vector3>, insetX = 0, insetY = 0): boolean {
  const m = camera.matrixWorld.elements;
  const p = camera.projectionMatrix.elements;
  const x = point.x - m[12]!;
  const y = point.y - m[13]!;
  const z = point.z - m[14]!;
  const cx = x * m[0]! + y * m[1]! + z * m[2]!;
  const cy = x * m[4]! + y * m[5]! + z * m[6]!;
  const depth = -(x * m[8]! + y * m[9]! + z * m[10]!);
  if (!(depth > camera.near)) return false;
  // Clip x is P0·cx + P8·cz and cz is -depth; on the screen when |clip x| < w, and w is depth.
  return Math.abs(p[0]! * cx - p[8]! * depth) < depth * (1 - insetX) && Math.abs(p[5]! * cy - p[9]! * depth) < depth * (1 - insetY);
}

/** Two points nearer than this over the ground are the same place: the arrow keeps the way it last pointed. Metres. */
const SAME_PLACE = 0.05;

/**
 * The way from `me` to `target` as it lies on her screen, into `out`:
 * `x` to the right and `y` **down** the screen (a page's own way up), not
 * made one long. `up` is her own up where she stands (`upAt` outdoors, +Y
 * in a room) and `rightAxis`, `upAxis` the screen's right and up in the
 * world (the first two columns of `camera.matrixWorld`).
 *
 * The part of the difference along her up is taken off first. The ground is
 * a ball: the straight line to a child 150 m away dips under the grass, and
 * on the screen that dip is an arrow pointing many degrees too low.
 *
 * False, with `out` left as it was, when the two are the same place.
 */
export function wayOnScreen(
  me: Readonly<Vector3>,
  target: Readonly<Vector3>,
  up: Readonly<Vector3>,
  rightAxis: Readonly<Vector3>,
  upAxis: Readonly<Vector3>,
  out: { x: number; y: number },
): boolean {
  _rel.subVectors(target, me);
  _flat.copy(_rel).addScaledVector(up, -_rel.dot(up));
  if (_flat.lengthSq() < SAME_PLACE * SAME_PLACE) return false;
  out.x = _flat.dot(rightAxis);
  out.y = -_flat.dot(upAxis);
  return true;
}

/** Where on the edge of a rectangle something pointing out of it sits, and which way it points. */
export interface EdgeSpot {
  /** Page pixels, in whatever the rectangle was measured in. */
  x: number;
  y: number;
  /** The way pointed, radians clockwise from "to the right" as a page turns things (`rotate()`). */
  angle: number;
}

/**
 * Where the ray from the middle of `rect` along (`dx`, `dy`) meets its edge,
 * `inset` pixels in from each side, into `out`. `dy` is down the screen. A
 * zero direction is the middle of the right-hand edge, so nothing is ever
 * not a number.
 */
export function edgeSpot(dx: number, dy: number, rect: ViewRect, inset: number, out: EdgeSpot): EdgeSpot {
  const halfWide = Math.max(0, rect.width / 2 - inset);
  const halfTall = Math.max(0, rect.height / 2 - inset);
  const middleX = rect.x + rect.width / 2;
  const middleY = rect.y + rect.height / 2;
  const length = Math.hypot(dx, dy);
  if (!(length > 0) || !Number.isFinite(length)) {
    out.x = middleX + halfWide;
    out.y = middleY;
    out.angle = 0;
    return out;
  }
  const ux = dx / length;
  const uy = dy / length;
  // How far along the ray each pair of edges is; the nearer pair is the one met.
  const toSide = Math.abs(ux) > 1e-9 ? halfWide / Math.abs(ux) : Infinity;
  const toEnd = Math.abs(uy) > 1e-9 ? halfTall / Math.abs(uy) : Infinity;
  const reach = Math.min(toSide, toEnd);
  out.x = middleX + clampTo(ux * reach, halfWide);
  out.y = middleY + clampTo(uy * reach, halfTall);
  out.angle = Math.atan2(uy, ux);
  return out;
}

const clampTo = (value: number, most: number): number => Math.min(most, Math.max(-most, value));

/**
 * {@link edgeSpot} for a child's part of an angled screen
 * (`angledRule.ts`): where the ray from (`fromX`, `fromY`), the middle of
 * her part, along (`dx`, `dy`) leaves it, `inset` pixels short: at the line
 * between the children, or at the edge of a screen `width` by `height`.
 * `toLine` is how far (`fromX`, `fromY`) is from the line, and (`outX`,
 * `outY`) the way across it, one long. Page pixels, into `out`.
 */
export function regionSpot(dx: number, dy: number, fromX: number, fromY: number, width: number, height: number, toLine: number, outX: number, outY: number, inset: number, out: EdgeSpot): EdgeSpot {
  const length = Math.hypot(dx, dy);
  const ux = length > 0 && Number.isFinite(length) ? dx / length : outX;
  const uy = length > 0 && Number.isFinite(length) ? dy / length : outY;
  let reach = Infinity;
  const across = ux * outX + uy * outY;
  if (across > 1e-9) reach = Math.min(reach, (toLine - inset) / across);
  if (ux > 1e-9) reach = Math.min(reach, (width - inset - fromX) / ux);
  else if (ux < -1e-9) reach = Math.min(reach, (fromX - inset) / -ux);
  if (uy > 1e-9) reach = Math.min(reach, (height - inset - fromY) / uy);
  else if (uy < -1e-9) reach = Math.min(reach, (fromY - inset) / -uy);
  reach = Number.isFinite(reach) ? Math.max(0, reach) : 0;
  out.x = fromX + ux * reach;
  out.y = fromY + uy * reach;
  out.angle = Math.atan2(uy, ux);
  return out;
}

/**
 * Slides `spot` along (`alongX`, `alongY`), one long, until it is `room` from
 * (`herX`, `herY`): where the line lies across a wide screen it is so near
 * her that the badge was over her own name. Always the same way along, so a
 * turning line moves it smoothly.
 */
export function clearOfHer(spot: EdgeSpot, herX: number, herY: number, alongX: number, alongY: number, room: number): void {
  const dx = spot.x - herX;
  const dy = spot.y - herY;
  const along = dx * alongX + dy * alongY;
  const off = dx * dx + dy * dy - along * along;
  const need = Math.sqrt(Math.max(0, room * room - off));
  if (need <= Math.abs(along)) return;
  spot.x += (need - along) * alongX;
  spot.y += (need - along) * alongY;
}

/**
 * Where `point` is in a picture `width` by `height` pixels drawn through
 * `camera`, into `out` as pixels from the picture's top-left corner. False,
 * with `out` left alone, for a point that is not in front of the eye.
 * (Whether it is in the picture at all is {@link seenIn}'s to say.)
 */
export function placeInPicture(camera: PerspectiveCamera, point: Readonly<Vector3>, width: number, height: number, out: { x: number; y: number }): boolean {
  const m = camera.matrixWorld.elements;
  const p = camera.projectionMatrix.elements;
  const x = point.x - m[12]!;
  const y = point.y - m[13]!;
  const z = point.z - m[14]!;
  const depth = -(x * m[8]! + y * m[9]! + z * m[10]!);
  if (!(depth > camera.near)) return false;
  const across = (p[0]! * (x * m[0]! + y * m[1]! + z * m[2]!) - p[8]! * depth) / depth;
  const upward = (p[5]! * (x * m[4]! + y * m[5]! + z * m[6]!) - p[9]! * depth) / depth;
  out.x = (across * 0.5 + 0.5) * width;
  out.y = (0.5 - upward * 0.5) * height;
  return true;
}
