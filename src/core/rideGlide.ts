import { MathUtils, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { upFor } from '../world/up';

/** Seconds the view takes into a first-person shot, or out of one: the Skyride's way out, a ride's, the star show's. One child's in her own half takes as long (`world/players/OwnSweep.ts`). */
export const EYE_SWEEP_SECONDS = 1.2;
/** Her model is not drawn while the moving view is this near her eyes, metres: it would be inside her head. */
export const HIDE_HER_WITHIN = 0.9;

/** Where a move that does not go the plain way has got to ({@link RideGlide.blend}): each a share of its own, 0 to 1. */
export interface Detour {
  /** How far round, and how much nearer. */
  readonly round: number;
  readonly near: number;
  /** Higher than the straight climb by this much here, radians. */
  readonly over: number;
  /** The long way round. */
  readonly otherWay: boolean;
}

/** No detour's lens is wider than this: half its height over its distance. */
const WIDEST = 1.1;

/**
 * **A camera move from one camera to another, round her** — the Skyride's
 * getting in and out (Jim, 19 Dec 2026: *"zoom into the player when getting on
 * to smoothly show them getting on the ride and them transition via camera
 * movement to first person"*): from the park's camera, close on her, into her
 * eyes in the car; and home, out of her eyes back to the park's camera.
 *
 * Each end is held as what it looks at (the point on its line of sight nearest
 * her), the way back from there to its lens, how far, its up, and **how much
 * of the world its frame holds there**. The move carries the first, swings the
 * second, and always looks at the first — `Game.glideHome`'s swing — but it
 * carries the *framing* rather than the lens: the park's camera stands 90 m
 * back on a narrow lens and the ride's eye 1 m from what it looks at on a wide
 * one, and blending distance and lens each on their own opens the frame to
 * thirty metres half-way before closing it again. Here the distance and the
 * frame go by the same share of their ratio each frame, and the lens is what
 * makes them meet: what is on screen grows or shrinks steadily from one end
 * to the other while the view comes round.
 *
 * The start is taken once ({@link start}); the end is asked of its camera on
 * every frame ({@link blend}), so a camera still following her is met where it
 * is, not where it was.
 */
export class RideGlide {
  /** The camera drawn through while the move lasts. */
  readonly camera = new PerspectiveCamera();
  private readonly from = new GlideEnd();
  private readonly to = new GlideEnd();
  private readonly focus = new Vector3();
  private readonly way = new Vector3();
  /** Her up, which the swing turns round and climbs along. */
  private readonly upHere = new Vector3();

  /** Takes `from` as it is now — looking at `subject`, her feet — as where the move starts. */
  start(from: PerspectiveCamera, subject: Readonly<Vector3>): void {
    this.from.read(from, subject);
  }

  /** The view `k` (0 to 1, eased by the caller) of the way from the start to `to` as it is this frame. `detour`: not the plain way. */
  blend(to: PerspectiveCamera, subject: Readonly<Vector3>, k: number, detour?: Detour): void {
    const a = this.from;
    const b = this.to.read(to, subject);
    const glide = this.camera;
    this.focus.lerpVectors(a.focus, b.focus, k);
    swingRound(a.way, b.way, upFor(subject.x, subject.y, subject.z, this.upHere), detour?.round ?? k, this.way, detour?.over, detour?.otherWay);
    const frame = a.frame * Math.pow(b.frame / a.frame, k);
    let reach = a.reach * Math.pow(b.reach / a.reach, detour?.near ?? k);
    if (detour && k < 1) reach = Math.max(reach, Math.min(frame / (2 * WIDEST), a.reach * Math.pow(b.reach / a.reach, k)));
    glide.position.copy(this.focus).addScaledVector(this.way, reach);
    glide.up.lerpVectors(a.up, b.up, k);
    if (glide.up.lengthSq() < 1e-6) glide.up.copy(b.up);
    glide.up.normalize();
    glide.lookAt(this.focus);
    glide.fov = MathUtils.radToDeg(2 * Math.atan(frame / (2 * reach)));
    glide.aspect = to.aspect;
    glide.near = Math.min(a.near, b.near);
    glide.far = Math.max(a.far, b.far);
    glide.updateProjectionMatrix();
    glide.updateMatrixWorld(true);
  }
}

/**
 * **The way back to the lens, `k` of the way from `from` to `to`, swung round
 * `up` and climbed along it** — into `out`.
 *
 * Not the shortest arc between the two. That was the first cut's, and it was
 * right only while the two ends looked roughly the same way: boarding the
 * ferris wheel, whose eye looks back towards the park's camera, the two ways
 * were nearly opposite, the shortest arc went *under* her, and half-way the
 * view looked up at the park from beneath its ground — trees hanging from
 * the top of the screen. Here the bearing round her turns by the shorter way
 * and the height above her horizon goes straight from one end's to the
 * other's, so a move between two views from above her never dips below.
 */
function swingRound(from: Readonly<Vector3>, to: Readonly<Vector3>, up: Readonly<Vector3>, k: number, out: Vector3, over = 0, otherWay = false): Vector3 {
  const fromRise = from.dot(up);
  const toRise = to.dot(up);
  FROM_FLAT.copy(from).addScaledVector(up, -fromRise);
  TO_FLAT.copy(to).addScaledVector(up, -toRise);
  // Straight down (or up) her has no bearing: take the other end's.
  if (FROM_FLAT.lengthSq() < 1e-8) FROM_FLAT.copy(TO_FLAT);
  if (TO_FLAT.lengthSq() < 1e-8) TO_FLAT.copy(FROM_FLAT);
  if (FROM_FLAT.lengthSq() < 1e-8) return out.copy(to);
  FROM_FLAT.normalize();
  TO_FLAT.normalize();
  let bearing = Math.atan2(CROSS.crossVectors(FROM_FLAT, TO_FLAT).dot(up), FROM_FLAT.dot(TO_FLAT));
  if (otherWay) bearing -= Math.sign(bearing || 1) * Math.PI * 2;
  const straight = MathUtils.lerp(Math.asin(MathUtils.clamp(fromRise, -1, 1)), Math.asin(MathUtils.clamp(toRise, -1, 1)), k);
  const climb = over > 0 ? Math.max(straight, Math.min(STEEPEST, straight + over)) : straight;
  out.copy(FROM_FLAT).applyAxisAngle(up, bearing * k).multiplyScalar(Math.cos(climb)).addScaledVector(up, Math.sin(climb));
  return out.normalize();
}

/** A detour goes no nearer straight overhead than this, radians. */
const STEEPEST = 1.35;
const FROM_FLAT = /* @__PURE__ */ new Vector3();
const TO_FLAT = /* @__PURE__ */ new Vector3();
const CROSS = /* @__PURE__ */ new Vector3();
/** The nearest a glide's end looks at, metres — the ride's eye looks a metre ahead, as `Game.glideHome` reads it. */
const NEAREST_LOOK = 1;
const TO_HER = /* @__PURE__ */ new Vector3();
const ITS_TURN = /* @__PURE__ */ new Quaternion();

/** One end of a {@link RideGlide}: see its note for what is held. */
class GlideEnd {
  readonly focus = new Vector3();
  readonly way = new Vector3();
  readonly up = new Vector3();
  reach = 1;
  /** The frame's height at {@link focus}, metres. */
  frame = 1;
  near = 0.1;
  far = 1000;

  read(camera: PerspectiveCamera, subject: Readonly<Vector3>): this {
    camera.updateMatrixWorld();
    camera.getWorldPosition(this.way);
    camera.getWorldDirection(this.focus);
    this.reach = Math.max(NEAREST_LOOK, TO_HER.copy(subject).sub(this.way).dot(this.focus));
    this.focus.multiplyScalar(this.reach).add(this.way);
    this.way.sub(this.focus).normalize();
    this.up.set(0, 1, 0).applyQuaternion(camera.getWorldQuaternion(ITS_TURN)); // flat-ok: the camera's own up, turned as it is
    this.frame = 2 * this.reach * Math.tan(MathUtils.degToRad(camera.fov) / 2);
    this.near = camera.near;
    this.far = camera.far;
    return this;
  }
}
