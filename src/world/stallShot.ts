import { Matrix4, Vector3 } from 'three';
import { cameraOffset } from '../core/cameraRig';
import { CAMERA_TINY_SHOT_ZOOM_MAX, cameraViewHalfHeight } from '../core/constants';
import { DEG } from '../core/mathUtils';
import { crossed, crowded, type Surroundings } from './surroundings';
import type { ShotPose } from './shotPose';
import { playBoundsAt } from './spaceBounds';
import { TAP_FINGER_PIXELS } from './tapSpacing';
import { eyeForFocus } from './up';

/**
 * **Where the camera stands to look at a stall**: the one rule for all of them,
 * on any screen, in place of an angle for each.
 *
 * Jim, 27 December 2026: *"we need some generic camera positioning rules here
 * that takes into account the position of everything for sale and the player,
 * and awareness of which parts of the player's body need to be visible after
 * they purchase something"*, and of an upright phone: *"Rather than zooming
 * out, I think in portrait the view could just be more from the side."*
 *
 * It is told what must be seen ({@link ShotPart}) and the part of the screen
 * nothing else covers ({@link ShotScreen}). It tries a fan of places to stand,
 * finds for each the closest the picture can be, and takes the one that shows
 * the things for sale biggest and furthest apart with nothing in front of any
 * of them. Round to the side a row of things is narrower and so may be nearer,
 * which is what an upright screen wants; a wide one has no need of it, and
 * square on is what is liked.
 */

/** Something of a part, as a ball stretched to its size: what it hides of the others. */
export interface Bulk {
  /** The world to a ball of radius one. */
  readonly inverse: Matrix4;
}

export interface ShotPart {
  readonly what: string;
  /** All of these are inside the picture. */
  readonly frame: readonly Vector3[];
  /** …and these are looked at: nothing may be in front of them. */
  readonly sight: readonly Vector3[];
  /** How many of {@link sight} have to be seen, as a share. */
  readonly seen: number;
  readonly bulks: readonly Bulk[];
  /** One of the things she chooses from: as big as can be, and a finger from the next. */
  readonly choice?: Vector3;
}

/** The screen, CSS pixels, and what of it is taken. */
export interface ShotScreen {
  readonly width: number;
  readonly height: number;
  /** Taken all the way across, at the top and at the foot. */
  readonly top: number;
  readonly foot: number;
  /** The ✕'s own corner, top right: how far in from the right it reaches, and how far down. */
  readonly cornerWide: number;
  readonly cornerHigh: number;
}

/** The angles tried. */
export interface ShotFan {
  /** Degrees round from {@link yaw}. */
  readonly swings: readonly number[];
  readonly pitches: readonly number[];
  readonly distances: readonly number[];
  /** Square on: the way the stall faces, degrees. */
  readonly yaw: number;
  /** What a degree round from square on is worth, against {@link SIZE_WORTH}. */
  readonly swingCost: number;
  readonly pitch: number;
}

export interface StallShot extends ShotPose {
  readonly eye: Vector3;
  /** 1 when all that had to be seen is. */
  readonly seen: number;
  /** The longer side of the smallest thing for sale, and the nearest two of them middle to middle, CSS pixels. */
  readonly smallest: number;
  readonly apart: number;
}

const SWINGS = [0, 9, -9, 18, -18, 27, -27, 36, -36, 45, -45, 54, -54, 63, -63, 72, -72];

/** While she chooses: over her shoulder, from the end the shopkeeper is not at, so that what is for sale is nearest. */
export const CHOOSING = { swings: SWINGS.filter((swing) => swing <= -27), pitches: [8, 12, 16, 20, 24, 27, 30, 35, 40, 48], distances: [7, 9, 5.6, 4.4], swingCost: 0.001, pitch: 20 } as const;
/** To see what she has been given: her, from the front. */
export const GIVEN = { swings: SWINGS, pitches: [2, 6, 11, 17], distances: [7, 5.6, 4.4], swingCost: 0.012, pitch: 6 } as const;
/** The shopkeeper, saying hello. */
export const HELLO = { swings: SWINGS, pitches: [1, 5, 10, 16, 23], distances: [4.4, 3.4, 5.6], swingCost: 0.02, pitch: 5 } as const;

/** Clear of the screen's edges, CSS pixels. */
const EDGE = 12;
/** Twice the size is worth this much of {@link ShotFan.swingCost}'s degrees. */
const SIZE_WORTH = 1;
/** A thing this share of the screen's narrower side is big enough: bigger, and it is all there is to see. */
const PLENTY = 0.36;
/** Things this far apart are easy to press; more is no better. */
const ROOMY_PIXELS = 95;
/** Two things nearer than this are pressed by mistake. */
const NEAREST_PIXELS = TAP_FINGER_PIXELS * 1.12;
/** She may be this many times nearer than what she chooses from, in doublings. */
const LOOMING = 0.45;
/** The least clear air round the camera, metres. */
const EYE_CLEAR = 0.3;
const PASSES = 8;
/** How far outside its room a point may be drawn after them, CSS pixels: from close to, the picture may not settle. */
const SLACK = 4;

/** The longer side of a part's picture, CSS pixels. `aim` first. */
function acrossOf(part: ShotPart, { eye, zoom }: Fit, distance: number, screen: ShotScreen): number {
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let foot = -Infinity;
  for (const point of part.frame) {
    onScreen(point, eye, zoom, distance, screen, _a);
    left = Math.min(left, _a.x);
    right = Math.max(right, _a.x);
    top = Math.min(top, _a.y);
    foot = Math.max(foot, _a.y);
  }
  return Math.max(right - left, foot - top); // flat-ok: pixels
}

const _up = /* @__PURE__ */ new Vector3();
const _ahead = /* @__PURE__ */ new Vector3();
const _right = /* @__PURE__ */ new Vector3();
const _over = /* @__PURE__ */ new Vector3();
const _to = /* @__PURE__ */ new Vector3();
const _a = /* @__PURE__ */ new Vector3();
const _b = /* @__PURE__ */ new Vector3();

/** The part of the screen a picture is fitted into, and whether it must also keep out of the ✕'s corner. */
interface Room {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  readonly corner: boolean;
}

function roomsOf(screen: ShotScreen): Room[] {
  const { width, height, top, foot, cornerWide, cornerHigh } = screen;
  const whole = { left: EDGE, right: width - EDGE, top: top + EDGE, bottom: height - foot - EDGE };
  return [
    { ...whole, corner: true },
    { ...whole, top: Math.max(whole.top, cornerHigh + EDGE / 2), corner: false },
    { ...whole, right: width - cornerWide - EDGE / 2, corner: false },
  ];
}

interface Fit {
  readonly focus: Vector3;
  readonly eye: Vector3;
  readonly zoom: number;
}

/** The axes of a camera at `eye` looking at `focus`, into the scratch vectors. */
function aim(eye: Readonly<Vector3>, focus: Readonly<Vector3>, up: Readonly<Vector3>): void {
  _ahead.copy(focus).sub(eye).normalize();
  _right.crossVectors(_ahead, up).normalize();
  _over.crossVectors(_right, _ahead);
}

/** The closest picture from this angle that has every point in `room`: the aim is moved and the lens drawn in until it does. */
function fit(points: readonly Vector3[], start: Readonly<Vector3>, yaw: number, pitch: number, distance: number, screen: ShotScreen, room: Room): Fit | null {
  const offset = cameraOffset(yaw * DEG, pitch * DEG, distance);
  const focus = start.clone();
  const eye = new Vector3();
  const half = screen.height / 2;
  let lens = 0;
  for (let pass = 0; pass < PASSES; pass += 1) {
    eyeForFocus(focus, offset, eye, _up);
    aim(eye, focus, _up);
    let left = Infinity;
    let right = -Infinity;
    let low = Infinity;
    let high = -Infinity;
    for (const point of points) {
      _to.copy(point).sub(eye);
      const depth = _to.dot(_ahead);
      if (depth < 0.4) return null;
      const x = _to.dot(_right) / depth;
      const y = _to.dot(_over) / depth;
      left = Math.min(left, x);
      right = Math.max(right, x);
      low = Math.min(low, y);
      high = Math.max(high, y);
    }
    // The tangent of half the lens's height, for the picture to fill the room one way or the other.
    lens = Math.max(((right - left) * half) / (room.right - room.left), ((high - low) * half) / (room.bottom - room.top));
    const acrossTo = (((room.left + room.right) / 2 - screen.width / 2) / half) * lens;
    const upTo = ((half - (room.top + room.bottom) / 2) / half) * lens;
    focus.addScaledVector(_right, ((left + right) / 2 - acrossTo) * distance).addScaledVector(_over, ((low + high) / 2 - upTo) * distance);
  }
  // Moved once more since it was measured: by nothing to speak of.
  eyeForFocus(focus, offset, eye, _up);
  aim(eye, focus, _up);
  const zoom = Math.min(cameraViewHalfHeight(screen.width / screen.height) / (lens * distance), CAMERA_TINY_SHOT_ZOOM_MAX);
  for (const point of points) {
    onScreen(point, eye, zoom, distance, screen, _a);
    if (_a.x < room.left - SLACK || _a.x > room.right + SLACK || _a.y < room.top - SLACK || _a.y > room.bottom + SLACK) return null;
    if (room.corner && _a.x > screen.width - screen.cornerWide && _a.y < screen.cornerHigh) return null;
  }
  return { focus, eye, zoom };
}

/** Where a point is drawn, CSS pixels. `aim` first. */
function onScreen(point: Readonly<Vector3>, eye: Readonly<Vector3>, zoom: number, distance: number, screen: ShotScreen, out: Vector3): Vector3 {
  _to.copy(point).sub(eye);
  const depth = _to.dot(_ahead);
  const lens = cameraViewHalfHeight(screen.width / screen.height) / (zoom * distance);
  const scale = screen.height / 2 / (lens * depth);
  return out.set(screen.width / 2 + _to.dot(_right) * scale, screen.height / 2 - _to.dot(_over) * scale, scale);
}

/** Whether a stretched ball is between the two. */
function behind(bulk: Bulk, eye: Readonly<Vector3>, target: Readonly<Vector3>): boolean {
  _a.copy(eye).applyMatrix4(bulk.inverse);
  _b.copy(target).applyMatrix4(bulk.inverse).sub(_a);
  const long = _b.lengthSq();
  const along = Math.max(0, Math.min(1, -_a.dot(_b) / long));
  return _a.addScaledVector(_b, along).lengthSq() < 1;
}

/** How many of a part's {@link ShotPart.sight} nothing is in front of, as a share. */
export function seenOf(part: ShotPart, parts: readonly ShotPart[], around: Surroundings, eye: Readonly<Vector3>): number {
  let seen = 0;
  for (const target of part.sight) {
    if (parts.some((other) => other !== part && other.bulks.some((bulk) => behind(bulk, eye, target)))) continue;
    if (!crossed(around, eye, target)) seen += 1;
  }
  return part.sight.length === 0 ? 1 : seen / part.sight.length;
}

/** The best place to look at `parts` from. A little at a time; never nothing: the least bad when none is clear. */
export function* solveStallShot(screen: ShotScreen, parts: readonly ShotPart[], around: Surroundings, fan: ShotFan): Generator<void, StallShot> {
  const points = parts.flatMap((part) => part.frame);
  const middle = new Vector3();
  for (const point of points) middle.addScaledVector(point, 1 / points.length);
  const choices = parts.flatMap((part) => (part.choice ? [part.choice] : []));
  const beside = parts.flatMap((part) => (part.choice ? [] : [part.frame.reduce((sum, at) => sum.addScaledVector(at, 1 / part.frame.length), new Vector3())]));
  const bounds = playBoundsAt(middle.x, middle.z);
  const rooms = roomsOf(screen);
  const plenty = Math.min(screen.width, screen.height) * PLENTY;
  // A wide screen has room for the whole counter, and square on is what is liked there.
  const wide = screen.width > screen.height ? 4 : 1;

  const tries: { readonly fit: Fit; readonly cost: number; readonly yaw: number; readonly pitch: number; readonly distance: number; readonly smallest: number; readonly apart: number }[] = [];
  for (const swing of fan.swings) {
    yield;
    for (const pitch of fan.pitches) {
      for (const [far, distance] of fan.distances.entries()) {
        const yaw = fan.yaw + swing;
        let best: Fit | null = null;
        for (const room of rooms) {
          const one = fit(points, middle, yaw, pitch, distance, screen, room);
          if (one && (!best || one.zoom > best.zoom)) best = one;
        }
        // Not through a wall.
        if (!best || !bounds.contains(best.eye.x, best.eye.z)) continue;
        eyeForFocus(best.focus, cameraOffset(yaw * DEG, pitch * DEG, distance), best.eye, _up);
        aim(best.eye, best.focus, _up);
        let size = 0;
        let smallest = Infinity;
        for (const part of parts) if (part.choice) smallest = Math.min(smallest, acrossOf(part, best, distance, screen));
        let apart = ROOMY_PIXELS;
        const at = choices.map((choice) => onScreen(choice, best.eye, best.zoom, distance, screen, new Vector3()));
        for (const [i, one] of at.entries()) {
          size += one.z / at.length;
          for (const other of at.slice(i + 1)) apart = Math.min(apart, Math.hypot(one.x - other.x, one.y - other.y)); // flat-ok: pixels
        }
        if (at.length === 0) size = screen.height / (2 * (cameraViewHalfHeight(screen.width / screen.height) / best.zoom));
        // Whoever is not for sale, towering over what is.
        let nearest = 0;
        if (at.length > 0) for (const part of beside) nearest = Math.max(nearest, onScreen(part, best.eye, best.zoom, distance, screen, _a).z);
        const looming = at.length > 0 ? Math.max(0, Math.log2(nearest / size) - LOOMING) * 4 : 0;
        const cramped = apart < NEAREST_PIXELS ? 4 * (1 - apart / NEAREST_PIXELS) + 1 : 0;
        const cost = -SIZE_WORTH * Math.log2(at.length > 0 ? Math.min(smallest, plenty) : size) - (at.length > 1 ? 0.6 * Math.log2(apart) : 0) + cramped + looming + Math.abs(swing) * fan.swingCost * wide + Math.abs(pitch - fan.pitch) * 0.012 + far * 0.05;
        tries.push({ fit: best, cost, yaw, pitch, distance, smallest, apart });
      }
    }
  }
  tries.sort((a, b) => a.cost - b.cost);

  let best: { readonly at: (typeof tries)[number]; readonly seen: number } | null = null;
  for (const at of tries) {
    yield;
    const { eye } = at.fit;
    if (crowded(around, eye, EYE_CLEAR)) continue;
    let seen = 0;
    for (const [i, part] of parts.entries()) {
      seen += Math.min(1, seenOf(part, parts, around, eye) / part.seen);
      yield;
      // Not going to beat what there is.
      if (best && (seen + parts.length - i - 1) / parts.length <= best.seen) break;
    }
    seen /= parts.length;
    if (!best || seen > best.seen) best = { at, seen };
    if (seen > 1 - 1e-6) break;
  }
  const { at, seen } = best ?? { at: tries[0]!, seen: 0 };
  return { eye: at.fit.eye, focus: at.fit.focus, zoom: at.fit.zoom, yawDegrees: at.yaw, pitchDegrees: at.pitch, distance: at.distance, seen, smallest: at.smallest, apart: at.apart };
}

// --------------------------------------------------------- what is looked at

/** A box in some frame, as a part: seen all over its front, and hiding what is behind it. */
export function boxPart(what: string, matrix: Matrix4, min: Readonly<Vector3>, max: Readonly<Vector3>, seen: number, choice: boolean): ShotPart {
  const middle = new Vector3().addVectors(min, max).multiplyScalar(0.5);
  const half = new Vector3().subVectors(max, min).multiplyScalar(0.5);
  const at = (x: number, y: number, z: number): Vector3 => new Vector3(middle.x + x * half.x, middle.y + y * half.y, middle.z + z * half.z).applyMatrix4(matrix); // flat-ok: the box's own frame
  const frame = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => at(x, y, z))));
  const ball = new Matrix4().makeScale(half.x * 0.9, half.y * 0.9, half.z * 0.9).setPosition(middle).premultiply(matrix).invert();
  return {
    what,
    frame,
    // What she chooses from is walked round: its sides are seen as well as its front.
    sight: [...(choice ? [at(0, 0, 0.82), at(0, 0, -0.82), at(0, 0.6, 0.55), at(0, 0.6, -0.55), at(0, -0.6, 0.55), at(0, -0.6, -0.55)] : []), at(0, 0, 0), at(0.82, 0, 0), at(-0.82, 0, 0), at(0, 0.82, 0), at(0, -0.82, 0), at(0.55, 0.6, 0), at(-0.55, 0.6, 0), at(0.55, -0.6, 0), at(-0.55, -0.6, 0)],
    seen,
    bulks: [{ inverse: ball }],
    ...(choice ? { choice: at(0, 0, 0) } : {}),
  };
}

/** A ball, so big across and so high. */
export function ballAt(middle: Readonly<Vector3>, wide: number, high: number): Bulk {
  return { inverse: new Matrix4().makeScale(wide, high, wide).setPosition(middle).invert() };
}
