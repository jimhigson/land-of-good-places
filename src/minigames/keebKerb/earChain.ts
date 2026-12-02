import { Matrix4, Quaternion, Vector3 } from 'three';

/**
 * **Ragdoll ears.** Jim, 2 December 2026: *"can we make the ears use ragdoll
 * physics? ... if we can, do it - ragdoll ears"*.
 *
 * Each ear is a chain of short stiff segments, hinged end to end. The root is
 * pinned to the head; every other joint is a point mass that keeps its own
 * momentum (verlet), falls under gravity, and springs back towards the bend it
 * has at rest. So the ears answer the body's *real* motion, whatever caused
 * it: a jump leaves them behind, a landing slams them down and they bounce, a
 * turn swings them round, the puffed float lifts them and a squash bobs them.
 * Nothing here is told *why* the head moved; it only sees where it went.
 *
 * - **A fixed step** ({@link EAR_STEP}): however fast the frames come, the
 *   chain steps the same, so the ears move the same at 30 fps or 144, and a
 *   check run is deterministic. A step that falls between two frames sees
 *   the head part of the way from one to the other (position, turn and
 *   squash), not where the next frame will leave it.
 * - **Joint limits**: the root swings at most `earRootLimit` from where the
 *   pose aims it, every other joint bends at most `earBendLimit`.
 * - **Collision**: the body is a solid of revolution (the bean), and no joint,
 *   and no segment's middle, is ever left inside it, grown by the ear's half
 *   width. The root segment grows out of the head, so it is exempt along its
 *   own length but swings no further in than its `reach` allows.
 *
 * Motion is integrated in world space (so momentum is real momentum); the
 * springs, limits, lengths and collision are worked in the frame the ear hangs
 * in (the head), where the body sits still and the meshes have their own
 * lengths. This drives today's primitive ears and is written for the Blender
 * glb's ear bones too: it hands back one direction per segment.
 */

/** How the ears feel. `TUNING` in `tuning.ts` is the one owner of these numbers. */
export interface EarTuning {
  /** Pull of gravity on the ears, body widths per second squared. */
  readonly earGravity: number;
  /** How hard the root joint springs back to where the pose aims it, per second squared. */
  readonly earStiffness: number;
  /** …and the tip joint, back to straight. The joints between go smoothly from one to the other. */
  readonly earTipStiffness: number;
  /** How fast a swing dies away, per second: the ears' own wobble, never the body's motion. */
  readonly earDrag: number;
  /** Radians the root can swing from where the pose aims it. */
  readonly earRootLimit: number;
  /** Radians each joint past the root can bend. */
  readonly earBendLimit: number;
  /** Body widths per second squared: the inhale's wind, sucking them towards the mouth. */
  readonly earInhaleWind: number;
}

/**
 * The body the ears must stay out of: a solid of revolution about the frame's
 * y axis, as its outline from the bottom pole to the top (frame units).
 */
export interface EarBody {
  readonly heights: readonly number[];
  readonly radii: readonly number[];
}

/** What drives one ear for one frame, in the frame it hangs in unless said. */
export interface EarDrive {
  /** The frame's world matrix (the head's `matrixWorld`). */
  readonly frame: Matrix4;
  /** Where the ear is pinned. */
  readonly anchor: Vector3;
  /** Unit: which way the root segment points at rest. */
  readonly rest: Vector3;
  /** Metres to one body width, for gravity. */
  readonly scale: number;
  /** Multiplies every joint's stiffness: over 1 a stiffer ear (Spark), under 1 a springier one (Boing). */
  readonly stiffness: number;
  /** Multiplies the drag: under 1 it wobbles for longer. */
  readonly drag: number;
  /** An extra pull, body widths per second squared, in the frame: the inhale's wind. */
  readonly wind: Vector3;
  /**
   * How far down the root segment must clear the body, frame units. The root
   * segment's own length for a bendy ear; a power's whole stiff ear, which
   * hangs rigid off the root, wants its whole length.
   */
  readonly reach: number;
}

/** Seconds per physics step. */
export const EAR_STEP = 1 / 120;
/** The most steps one frame may take: a long stall is not caught up all at once. */
const MAX_STEPS = 12;
/** The anchor jumping this many body widths in one frame is a teleport (a respawn, a new level): start again at rest. */
const TELEPORT = 3;
/** Collision and length passes per step: each lets the other settle. */
const PASSES = 3;

const DOWN = new Vector3(0, -1, 0);

/**
 * Moves `point` (frame units) out of `body` grown by `margin`, along the
 * outline's own normal. Returns whether it moved. `side` picks which way a
 * point exactly on the axis goes.
 */
export function clearOfBody(point: Vector3, body: EarBody, margin: number, side: number): boolean {
  const r = Math.hypot(point.x, point.z);
  const y = point.y;
  const { heights, radii } = body;
  let best = Infinity;
  let cr = 0;
  let cy = 0;
  let nr = 0;
  let ny = 0;
  for (let k = 1; k < heights.length; k++) {
    const ar = radii[k - 1]!;
    const ay = heights[k - 1]!;
    const dr = radii[k]! - ar;
    const dy = heights[k]! - ay;
    const length2 = dr * dr + dy * dy;
    if (length2 === 0) continue;
    const f = Math.max(0, Math.min(1, ((r - ar) * dr + (y - ay) * dy) / length2));
    const pr = ar + dr * f;
    const py = ay + dy * f;
    const distance = Math.hypot(r - pr, y - py);
    if (distance < best) {
      best = distance;
      cr = pr;
      cy = py;
      // Outward: the outline runs bottom to top, so outward is to its right.
      const length = Math.sqrt(length2);
      nr = dy / length;
      ny = -dr / length;
    }
  }
  const inside = y > heights[0]! && y < heights[heights.length - 1]! && r < radiusAt(body, y);
  if (!inside && best >= margin) return false;
  if (!inside && best > 1e-9) {
    nr = (r - cr) / best;
    ny = (y - cy) / best;
  }
  const outR = Math.max(0, cr + nr * margin);
  const outY = cy + ny * margin;
  if (r > 1e-9) {
    point.x *= outR / r;
    point.z *= outR / r;
  } else {
    point.x = side * outR;
    point.z = 0;
  }
  point.y = outY;
  return true;
}

/** The body's radius at height `y` (frame units); 0 off either end. */
export function radiusAt(body: EarBody, y: number): number {
  const { heights, radii } = body;
  if (y <= heights[0]! || y >= heights[heights.length - 1]!) return 0;
  for (let k = 1; k < heights.length; k++) {
    if (y <= heights[k]!) {
      const f = (y - heights[k - 1]!) / (heights[k]! - heights[k - 1]! || 1);
      return radii[k - 1]! + (radii[k]! - radii[k - 1]!) * f;
    }
  }
  return 0;
}

/** Turns unit `dir` towards unit `towards` until it is no more than `limit` radians off it. */
function limitBend(dir: Vector3, towards: Vector3, limit: number, spare: Vector3): void {
  const cos = Math.max(-1, Math.min(1, dir.dot(towards)));
  if (Math.acos(cos) <= limit) return;
  spare.copy(dir).addScaledVector(towards, -cos);
  if (spare.lengthSq() < 1e-12) {
    // Folded straight back: bend out sideways, any way will do.
    spare.set(1, 0, 0).addScaledVector(towards, -towards.x);
    if (spare.lengthSq() < 1e-12) spare.set(0, 0, 1).addScaledVector(towards, -towards.z);
  }
  spare.normalize();
  dir.copy(towards).multiplyScalar(Math.cos(limit)).addScaledVector(spare, Math.sin(limit));
}

/** One ear. */
export class EarChain {
  /** Frame-unit lengths of the segments, root to tip. */
  readonly lengths: readonly number[];
  private readonly body: EarBody;
  /** Frame units: how far every joint stays out of the body. */
  private readonly margin: number;
  /** -1 left, 1 right. */
  private readonly side: number;
  /** World positions of the joints, root first, and where each was a step ago. */
  private readonly now: Vector3[];
  private readonly then: Vector3[];
  /** The same joints in the frame, while a step works on them. */
  private readonly local: Vector3[];
  private readonly anchorWas = new Vector3();
  private readonly anchorNow = new Vector3();
  private readonly inverse = new Matrix4();
  /** The head's world matrix at the last frame, and at the step being worked. */
  private readonly framePrevious = new Matrix4();
  private readonly frameStep = new Matrix4();
  private readonly fromPosition = new Vector3();
  private readonly fromTurn = new Quaternion();
  private readonly fromScale = new Vector3();
  private readonly toPosition = new Vector3();
  private readonly toTurn = new Quaternion();
  private readonly toScale = new Vector3();
  private readonly turnStep = new Quaternion();
  /** How far the anchor moved this step, world. */
  private readonly anchorMoved = new Vector3();
  private readonly windWorld = new Vector3();
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private readonly c = new Vector3();
  private readonly d = new Vector3();
  private carry = 0;
  private live = false;
  /** Fastest any joint moved in the last step, body widths per second, against the anchor. */
  private lastMotion = 0;

  constructor(lengths: readonly number[], body: EarBody, margin: number, side: number) {
    this.lengths = lengths;
    this.body = body;
    this.margin = margin;
    this.side = side;
    const joints = lengths.length + 1;
    this.now = Array.from({ length: joints }, () => new Vector3());
    this.then = Array.from({ length: joints }, () => new Vector3());
    this.local = Array.from({ length: joints }, () => new Vector3());
  }

  /** Fastest any joint moved in the last step, body widths per second, against the anchor: 0 is still. */
  motion(): number {
    return this.lastMotion;
  }

  /** Straight out along the rest direction, and still. */
  settle(drive: EarDrive): void {
    const local = this.local;
    local[0]!.copy(drive.anchor);
    for (let i = 1; i < local.length; i++) local[i]!.copy(local[i - 1]!).addScaledVector(drive.rest, this.lengths[i - 1]!);
    for (let i = 0; i < local.length; i++) {
      this.now[i]!.copy(local[i]!).applyMatrix4(drive.frame);
      this.then[i]!.copy(this.now[i]!);
    }
    this.anchorWas.copy(this.now[0]!);
    this.framePrevious.copy(drive.frame);
    this.carry = 0;
    this.live = true;
    this.lastMotion = 0;
  }

  /** Runs the fixed steps that fall in the next `dt` seconds. */
  advance(dt: number, drive: EarDrive, tuning: EarTuning): void {
    this.anchorNow.copy(drive.anchor).applyMatrix4(drive.frame);
    if (!this.live || this.anchorNow.distanceTo(this.anchorWas) > TELEPORT * drive.scale) {
      this.settle(drive);
      return;
    }
    if (dt <= 0) return;
    const carried = this.carry;
    // The nudge keeps a frame that ends exactly on a step from rounding the
    // step into the next frame (half-step frames at 240 fps add up to a step
    // a hair short of EAR_STEP).
    let steps = Math.floor((carried + dt) / EAR_STEP + 1e-6);
    this.carry = Math.max(0, carried + dt - steps * EAR_STEP);
    if (steps > MAX_STEPS) {
      steps = MAX_STEPS;
      this.carry = 0;
    }
    const still = this.framePrevious.equals(drive.frame);
    if (!still) {
      this.framePrevious.decompose(this.fromPosition, this.fromTurn, this.fromScale);
      drive.frame.decompose(this.toPosition, this.toTurn, this.toScale);
    }
    for (let k = 1; k <= steps; k++) {
      // The head as it was at this step's moment within the frame.
      const along = Math.min(1, (k * EAR_STEP - carried) / dt);
      if (still || along >= 1) this.frameStep.copy(drive.frame);
      else {
        this.frameStep.compose(
          this.a.copy(this.fromPosition).lerp(this.toPosition, along),
          this.turnStep.copy(this.fromTurn).slerp(this.toTurn, along),
          this.b.copy(this.fromScale).lerp(this.toScale, along),
        );
      }
      this.inverse.copy(this.frameStep).invert();
      this.step(drive, tuning);
    }
    this.anchorWas.copy(this.anchorNow);
    this.framePrevious.copy(drive.frame);
  }

  /** One step, with the head at `frameStep` (and `inverse` its inverse). */
  private step(drive: EarDrive, tuning: EarTuning): void {
    const now = this.now;
    const then = this.then;
    const local = this.local;
    const h = EAR_STEP;
    const frame = this.frameStep;
    const anchor = this.a.copy(drive.anchor).applyMatrix4(frame);
    const anchorMoved = this.anchorMoved.copy(anchor).sub(now[0]!);
    now[0]!.copy(anchor);
    then[0]!.copy(anchor).sub(anchorMoved);

    // Momentum, gravity and wind, in the world. Drag acts on the swing
    // against the anchor, never on the body's own motion, so walking at a
    // steady speed leaves them hanging and only a change of speed swings them.
    const keep = Math.max(0, 1 - tuning.earDrag * drive.drag * h);
    const wind = this.windWorld.copy(drive.wind).add(drive.anchor).applyMatrix4(frame).sub(anchor);
    const fall = -tuning.earGravity * drive.scale;
    let fastest = 0;
    for (let i = 1; i < now.length; i++) {
      const p = now[i]!;
      const was = then[i]!;
      const vx = (p.x - was.x - anchorMoved.x) * keep + anchorMoved.x;
      const vy = (p.y - was.y - anchorMoved.y) * keep + anchorMoved.y;
      const vz = (p.z - was.z - anchorMoved.z) * keep + anchorMoved.z;
      was.copy(p);
      p.set(p.x + vx + wind.x * h * h, p.y + vy + (fall + wind.y) * h * h, p.z + vz + wind.z * h * h);
    }

    // Into the frame: springs, limits, lengths and the body.
    for (let i = 0; i < now.length; i++) local[i]!.copy(now[i]!).applyMatrix4(this.inverse);
    local[0]!.copy(drive.anchor);
    const count = this.lengths.length;
    for (let i = 1; i <= count; i++) {
      const towards = this.towards(i, drive);
      const spring = this.stiffnessOf(i - 1, tuning) * drive.stiffness;
      const target = this.d.copy(local[i - 1]!).addScaledVector(towards, this.lengths[i - 1]!);
      local[i]!.lerp(target, Math.min(1, spring * h * h));
    }
    this.constrain(drive, tuning);

    // Back into the world.
    for (let i = 1; i < now.length; i++) {
      now[i]!.copy(local[i]!).applyMatrix4(frame);
      const moved = this.c.copy(now[i]!).sub(then[i]!).sub(anchorMoved).length() / h / drive.scale;
      fastest = Math.max(fastest, moved);
    }
    this.lastMotion = fastest;
  }

  /** Which way joint `i`'s segment points at rest: the pose's aim for the root, straight on from its parent after that. */
  private towards(i: number, drive: EarDrive): Vector3 {
    if (i === 1) return drive.rest;
    const local = this.local;
    const parent = this.b.copy(local[i - 1]!).sub(local[i - 2]!);
    return parent.lengthSq() > 1e-12 ? parent.normalize() : parent.copy(drive.rest);
  }

  private stiffnessOf(segment: number, tuning: EarTuning): number {
    const count = this.lengths.length;
    const f = count > 1 ? segment / (count - 1) : 0;
    return tuning.earStiffness * Math.pow(tuning.earTipStiffness / tuning.earStiffness, f);
  }

  /** Bend limits, lengths and the body, on `local`, a few times over. */
  private constrain(drive: EarDrive, tuning: EarTuning): void {
    const local = this.local;
    const count = this.lengths.length;
    const dir = this.c;
    for (let pass = 0; pass < PASSES; pass++) {
      for (let i = 1; i <= count; i++) {
        const towards = this.towards(i, drive);
        dir.copy(local[i]!).sub(local[i - 1]!);
        if (dir.lengthSq() < 1e-12) dir.copy(towards);
        dir.normalize();
        limitBend(dir, towards, i === 1 ? tuning.earRootLimit : tuning.earBendLimit, this.d);
        local[i]!.copy(local[i - 1]!).addScaledVector(dir, this.lengths[i - 1]!);
        this.clear(i, drive.reach);
      }
    }
  }

  /** Keeps joint `i` (and its segment) out of the body, at its own length from its parent. */
  private clear(i: number, reach: number): void {
    const local = this.local;
    const length = this.lengths[i - 1]!;
    const base = local[i - 1]!;
    const point = local[i]!;
    const dir = this.d;
    for (let tries = 0; tries < 4; tries++) {
      let moved = false;
      if (i === 1) {
        // The root grows out of the head: only its reach must be clear.
        dir.copy(point).sub(base).normalize();
        const lever = this.b.copy(base).addScaledVector(dir, Math.max(reach, length));
        if (clearOfBody(lever, this.body, this.margin, this.side)) {
          dir.copy(lever).sub(base).normalize();
          point.copy(base).addScaledVector(dir, length);
          moved = true;
        }
        if (clearOfBody(point, this.body, this.margin, this.side)) moved = true;
      } else {
        if (clearOfBody(point, this.body, this.margin, this.side)) moved = true;
        const middle = this.b.copy(base).add(point).multiplyScalar(0.5);
        const was = this.a.copy(middle);
        if (clearOfBody(middle, this.body, this.margin, this.side)) {
          point.add(middle.sub(was).multiplyScalar(2));
          moved = true;
        }
      }
      if (!moved) return;
      dir.copy(point).sub(base);
      if (dir.lengthSq() < 1e-12) return;
      point.copy(base).addScaledVector(dir.normalize(), length);
    }
  }

  /**
   * Each segment's direction, root first, in the frame, as it should be drawn
   * this frame: the chain laid out from the anchor where it is now, and
   * cleared of the body once more so a frame between steps never shows an
   * ear inside the head.
   */
  directions(drive: EarDrive, out: Vector3[]): void {
    const local = this.local;
    this.inverse.copy(drive.frame).invert();
    const count = this.lengths.length;
    const dir = this.c;
    local[0]!.copy(drive.anchor);
    // Directions from the stepped chain, laid out again from the anchor.
    for (let i = 1; i <= count; i++) out[i - 1]!.copy(this.now[i]!).sub(this.now[i - 1]!).transformDirection(this.inverse);
    for (let i = 1; i <= count; i++) {
      dir.copy(out[i - 1]!);
      if (dir.lengthSq() < 1e-12) dir.copy(DOWN);
      local[i]!.copy(local[i - 1]!).addScaledVector(dir.normalize(), this.lengths[i - 1]!);
      this.clear(i, drive.reach);
      out[i - 1]!.copy(local[i]!).sub(local[i - 1]!).normalize();
    }
  }
}
