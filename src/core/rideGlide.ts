import { MathUtils, PerspectiveCamera, Quaternion, Vector3 } from 'three';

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
  private readonly swing = new Quaternion();
  private readonly turn = new Quaternion();

  /** Takes `from` as it is now — looking at `subject`, her feet — as where the move starts. */
  start(from: PerspectiveCamera, subject: Readonly<Vector3>): void {
    this.from.read(from, subject);
  }

  /** The view `k` (0 to 1, eased by the caller) of the way from the start to `to` as it is this frame. */
  blend(to: PerspectiveCamera, subject: Readonly<Vector3>, k: number): void {
    const a = this.from;
    const b = this.to.read(to, subject);
    const glide = this.camera;
    this.focus.lerpVectors(a.focus, b.focus, k);
    // Two quaternions, not one: `slerpQuaternions(a, b)` copies `a` into itself
    // before it reads `b` (`Game.advanceGlide`'s note).
    this.swing.setFromUnitVectors(a.way, b.way);
    this.turn.slerpQuaternions(STILL, this.swing, k);
    this.way.copy(a.way).applyQuaternion(this.turn);
    const reach = a.reach * Math.pow(b.reach / a.reach, k);
    const frame = a.frame * Math.pow(b.frame / a.frame, k);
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

/** No turn: where {@link RideGlide.blend}'s swing starts from. */
const STILL = /* @__PURE__ */ new Quaternion();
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
