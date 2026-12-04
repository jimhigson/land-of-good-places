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
 * - **Collision**: the body is a solid of revolution (the bean). No joint, and
 *   no segment's middle, ever sinks into it (the shortest way, see
 *   {@link sinkInto}) deeper than the figure's margin allows: the approved
 *   ears rest half sunk into her sides, so the figure lets them sink exactly
 *   that far, and never further; the Artist's stand clear, and are kept so. The root segment grows out of the head, so
 *   only its far end (or, for a power's stiff ear, its whole `reach`) is held
 *   to that.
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

/** A flat segment's width, at rest. */
export interface EarRim {
  /** Unit, in the frame, square to the segment at rest: the way it is wide. */
  readonly across: Vector3;
  /** Frame units either side of the line through the joints. */
  readonly half: number;
}

/** What drives one ear for one frame, in the frame it hangs in unless said. */
export interface EarDrive {
  /** The frame's world matrix (the head's `matrixWorld`). */
  readonly frame: Matrix4;
  /** Where the ear is pinned. */
  readonly anchor: Vector3;
  /** Unit: which way the root segment points at rest. */
  readonly rest: Vector3;
  /**
   * Unit, one per segment, root first: the whole ear's shape at rest, for an
   * ear that is not straight (the Artist's arches out over the shoulder and
   * then hangs). Each segment springs to its own bend from the one before.
   * Omitted: every segment rests straight on from its parent. The first is
   * `rest`'s direction.
   */
  readonly bends?: readonly Vector3[];
  /** Metres to one body width, for gravity. */
  readonly scale: number;
  /**
   * Unit, world: which way is down where she stands. Not the world's -Y: the
   * park is a planet, and a pet at its edge leans 16 degrees from it.
   */
  readonly down: Vector3;
  /**
   * The ear holds its modelled shape up against gravity (the Artist's, which
   * arches out over her shoulder before it hangs): its springs bear gravity's
   * pull along her own down, so standing upright it rests in the shape it was
   * modelled in, and gravity moves it only as far as she tips. Momentum swings
   * it as ever. Omitted, gravity pulls it all the way (today's ears hang).
   */
  readonly holds?: boolean;
  /**
   * One per segment, root first: a flat ear's width, which the joints alone
   * do not keep out of her. Each segment's two edges (half its width either
   * side, along `across` turned as the segment has turned from its rest) are
   * kept out at its middle and its end, as its joints are. Omitted, only the
   * line through the joints is kept out (today's round ears).
   */
  readonly rims?: readonly EarRim[];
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


/** The nearest point of a body's outline, and the outline's outward normal there: (radius, height). */
interface OutlineHit {
  r: number;
  y: number;
  normalR: number;
  normalY: number;
}

const hit: OutlineHit = { r: 0, y: 0, normalR: 0, normalY: 0 };

/**
 * How far a point at radius `r` and height `y` (frame units) is into `body`,
 * the shortest way (positive inside, negative outside): its distance from the
 * body's outline in the half-plane through the axis, which is the shortest
 * way out of a solid of revolution. Fills `into` with the outline's nearest
 * point and its outward normal. The outline closes across the axis at both
 * poles, so an ear standing up over her head is measured from the top of it
 * and pushed up, not sideways off a radius that is not there.
 */
function outline(body: EarBody, r: number, y: number, into: OutlineHit): number {
  const { heights, radii } = body;
  const last = heights.length - 1;
  let best = Infinity;
  // The outline: across the bottom from the axis, up the side, back across the top.
  for (let k = -1; k <= last; k++) {
    const ar = k < 0 ? 0 : radii[k]!;
    const ay = heights[Math.max(0, k)]!;
    const br = k < last ? radii[k + 1]! : 0;
    const by = heights[Math.min(last, k + 1)]!;
    // A segment wholly further away in height than the best so far cannot be nearer.
    if (Math.min(ay, by) - y >= best || y - Math.max(ay, by) >= best) continue;
    const dr = br - ar;
    const dy = by - ay;
    const length2 = dr * dr + dy * dy;
    const t = length2 > 0 ? Math.max(0, Math.min(1, ((r - ar) * dr + (y - ay) * dy) / length2)) : 0;
    const qr = ar + dr * t;
    const qy = ay + dy * t;
    const distance = Math.hypot(r - qr, y - qy);
    if (distance < best) {
      best = distance;
      into.r = qr;
      into.y = qy;
      const length = Math.sqrt(length2) || 1;
      into.normalR = dy / length;
      into.normalY = -dr / length;
    }
  }
  const inside = y > heights[0]! && y < heights[last]! && r < radiusAt(body, y);
  // The way out: from the point to the outline (inside) or on away from it
  // (outside); along the outline's own normal when it is on it.
  const away = inside ? -1 : 1;
  const nr = (r - into.r) * away;
  const ny = (y - into.y) * away;
  const n = Math.hypot(nr, ny);
  if (n > 1e-9) {
    into.normalR = nr / n;
    into.normalY = ny / n;
  }
  return inside ? best : -best;
}

/**
 * How far `point` (frame units) is into `body`, the shortest way: positive
 * inside, negative outside (see {@link outline}).
 */
export function sinkInto(point: Vector3, body: EarBody): number {
  return outline(body, Math.hypot(point.x, point.z), point.y, hit);
}

/**
 * Moves `point` (frame units) the shortest way out of `body` until it is no
 * more than `-margin` into it (a negative margin lets it sink that far; a
 * positive one keeps it that far clear). Returns whether it moved. `side`
 * picks which way a point on the axis goes.
 */
export function clearOfBody(point: Vector3, body: EarBody, margin: number, side: number): boolean {
  const r = Math.hypot(point.x, point.z);
  if (outline(body, r, point.y, hit) <= -margin) return false;
  const out = Math.max(0, hit.r + hit.normalR * margin);
  point.y = hit.y + hit.normalY * margin;
  if (r > 1e-9) {
    point.x *= out / r;
    point.z *= out / r;
  } else {
    point.x = side * out;
    point.z = 0;
  }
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
  /**
   * Frame units: how far every joint stays out of the body; negative, how far
   * it may sink in. A figure whose ears change shape (a power's own ears)
   * sets it again for each.
   */
  margin: number;
  /** Frame units: the same for a flat segment's edges ({@link EarDrive.rims}). Starts as `margin`. */
  edgeMargin: number;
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
  /** The head's move over a frame, in the world about where it was: {@link advance}. */
  private readonly frameMove = new Matrix4();
  private readonly pivot = new Matrix4();
  private readonly pivotBack = new Matrix4();
  private readonly b3 = new Matrix4();
  private readonly toPosition = new Vector3();
  private readonly toTurn = new Quaternion();
  private readonly toScale = new Vector3();
  private readonly turnStep = new Quaternion();
  /** How far the anchor moved this step, world. */
  private readonly anchorMoved = new Vector3();
  private readonly windWorld = new Vector3();
  private readonly bend = new Quaternion();
  private readonly headUp = new Vector3();
  private readonly rimNow = new Vector3();
  private readonly rimAcross = new Vector3();
  private readonly rimEdge = new Vector3();
  private readonly rimWas = new Vector3();
  private readonly rimTurn = new Quaternion();
  private readonly rimSwing = new Quaternion();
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
    this.edgeMargin = margin;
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
    for (let i = 1; i < local.length; i++) local[i]!.copy(local[i - 1]!).addScaledVector(drive.bends?.[i - 1] ?? drive.rest, this.lengths[i - 1]!);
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
      // The frame's move, in the world, about where the head was. The head's
      // own matrix is not a position, turn and scale: a figure squashed one
      // way and turned another is sheared, which no decomposition holds, so
      // pulling the two ends apart and lerping them gave every step between
      // frames a different head from the one the frames themselves show (an
      // ear joint up to 0.6 off at 30 fps, 0.5 at 144, against 120, where
      // every step is on a frame). The move over one frame is nearly rigid:
      // it is what is pulled apart, and the shear stays where it is.
      this.a.setFromMatrixPosition(this.framePrevious);
      this.pivot.makeTranslation(this.a.x, this.a.y, this.a.z);
      this.pivotBack.makeTranslation(-this.a.x, -this.a.y, -this.a.z);
      this.frameMove.copy(this.pivotBack).multiply(drive.frame).multiply(this.b3.copy(this.framePrevious).invert()).multiply(this.pivot);
      this.frameMove.decompose(this.toPosition, this.toTurn, this.toScale);
    }
    for (let k = 1; k <= steps; k++) {
      // The head as it was at this step's moment within the frame.
      const along = Math.min(1, (k * EAR_STEP - carried) / dt);
      if (still || along >= 1) this.frameStep.copy(drive.frame);
      else {
        this.frameStep
          .compose(this.a.copy(this.toPosition).multiplyScalar(along), this.turnStep.identity().slerp(this.toTurn, along), this.b.set(1, 1, 1).lerp(this.toScale, along))
          .premultiply(this.pivot)
          .multiply(this.pivotBack)
          .multiply(this.framePrevious);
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
    // The pull this step: gravity along her own down, and the wind.
    const pull = wind.addScaledVector(drive.down, tuning.earGravity * drive.scale);
    // flat-ok: the head's own up, turned into the world by its frame (not the world's +Y)
    if (drive.holds) pull.addScaledVector(this.headUp.set(0, 1, 0).transformDirection(frame), tuning.earGravity * drive.scale);
    pull.multiplyScalar(h * h);
    const swing = this.c;
    let fastest = 0;
    for (let i = 1; i < now.length; i++) {
      const p = now[i]!;
      const was = then[i]!;
      // Its move last step, less the anchor's, damped; then the anchor's back on.
      swing.copy(p).sub(was).sub(anchorMoved).multiplyScalar(keep).add(anchorMoved);
      was.copy(p);
      p.add(swing).add(pull);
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

  /**
   * Which way joint `i`'s segment points at rest: the pose's aim for the
   * root; after that, on from its parent as it is now, straight or bent as
   * the rest shape bends there.
   */
  private towards(i: number, drive: EarDrive): Vector3 {
    if (i === 1) return drive.rest;
    const local = this.local;
    const parent = this.b.copy(local[i - 1]!).sub(local[i - 2]!);
    if (parent.lengthSq() <= 1e-12) return parent.copy(drive.bends?.[i - 1] ?? drive.rest);
    parent.normalize();
    const bends = drive.bends;
    if (!bends) return parent;
    // The rest bend carried along with the parent: turn the whole rest shape
    // the least way that lays the parent's rest on where the parent is now.
    this.bend.setFromUnitVectors(bends[i - 2]!, parent);
    return parent.copy(bends[i - 1]!).applyQuaternion(this.bend);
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
        this.clear(i, drive);
      }
    }
  }

  /** Keeps joint `i` (and its segment) out of the body, at its own length from its parent. */
  private clear(i: number, drive: EarDrive): void {
    const reach = drive.reach;
    const rim = i > 1 ? drive.rims?.[i - 1] : undefined;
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
        if (rim && rim.half > 0 && this.clearRims(i, rim, drive)) moved = true;
      }
      if (!moved) return;
      dir.copy(point).sub(base);
      if (dir.lengthSq() < 1e-12) return;
      point.copy(base).addScaledVector(dir.normalize(), length);
    }
  }

  /** Keeps segment `i`'s two edges out of the body, at its middle and its end; whether it moved. */
  private clearRims(i: number, rim: EarRim, drive: EarDrive): boolean {
    const base = this.local[i - 1]!;
    const point = this.local[i]!;
    // How the segment has turned from its rest: each segment's least swing
    // from where its parent carried it, root first, as the figure turns its
    // joints, so the edges are where the drawn ear's edges are.
    const turn = this.rimTurn.identity();
    for (let k = 1; k <= i; k++) {
      const now = this.rimNow.copy(this.local[k]!).sub(this.local[k - 1]!);
      if (now.lengthSq() < 1e-12) continue;
      const carried = this.rimAcross.copy(drive.bends?.[k - 1] ?? drive.rest).applyQuaternion(turn);
      turn.premultiply(this.rimSwing.setFromUnitVectors(carried, now.normalize()));
    }
    const across = this.rimAcross.copy(rim.across).applyQuaternion(turn);
    let moved = false;
    for (const share of [0.5, 1]) {
      for (const sign of [-1, 1]) {
        const edge = this.rimEdge.copy(base).lerp(point, share).addScaledVector(across, sign * rim.half);
        const was = this.rimWas.copy(edge);
        if (clearOfBody(edge, this.body, this.edgeMargin, this.side)) {
          // Moving the end by this much over the share moves the edge out.
          point.addScaledVector(edge.sub(was), 1 / share);
          moved = true;
        }
      }
    }
    return moved;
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
      if (dir.lengthSq() < 1e-12) dir.copy(drive.bends?.[i - 1] ?? drive.rest);
      local[i]!.copy(local[i - 1]!).addScaledVector(dir.normalize(), this.lengths[i - 1]!);
      this.clear(i, drive);
      out[i - 1]!.copy(local[i]!).sub(local[i - 1]!).normalize();
    }
  }
}
