/**
 * **A child sliding down the ginormous slide, as a body the physics moves.**
 *
 * She is a free body in the chute as drawn (`SlideRide`'s meshes, solid with
 * their seams smoothed): the planet pulls her down it, the chute holds her in
 * and slows her by rubbing, the air slows her the faster she goes, and on a
 * bend she rides up the outside wall because that is where her speed carries
 * her. Nothing sets her speed.
 *
 * **And she pushes herself along when she is slow** (Jim, 8 December 2026:
 * *"should be self-propelled under a certain speed"*). The chute's top runs
 * level along the castle roof before it tips down, on every park, and a child
 * on a level slide shoves herself along with her hands; so does she, up to
 * {@link SLIDE_PUSH_BELOW}. Above that the slope carries her and she lets it.
 *
 * Her body here is a ball the width of her hips, held from rolling: she lies on
 * her back and slides. The ride reads where along the chute the ball is
 * ({@link SlideBody.t}), how far across and up the trough
 * ({@link SlideBody.across}, {@link SlideBody.lift}) and how fast
 * ({@link SlideBody.speed}), and lays her drawn body there.
 */
import { Vector3 } from 'three';
import type { Physics, RigidBody } from '../../physics/Physics';
import { SLIDER_GROUPS } from '../../physics/Physics';
import { SlideFrame, troughFloorAt, type SlideRide } from '../building/SlideRide';
import { upFor } from '../up';

/** The planet's pull, m/s². The same as hers on foot (`GRAVITY`). */
const PULL = 9.81;

/** Her body's radius in the chute: half the width of a six-year-old's hips. */
export const SLIDE_RIDER_RADIUS = 0.3;

/** How fast she pushes herself along, m/s: below this she shoves, above it she rides. */
export const SLIDE_PUSH_BELOW = 4;

/** How hard she shoves, m/s²: from a standing start, about a second to full push. */
export const SLIDE_PUSH = 3;

/** How much the chute rubs: a child in shorts on plastic. */
export const SLIDE_FRICTION = 0.05;

/** How much the air slows her, per metre: the faster she goes, the more. */
export const SLIDE_AIR = 0.015;

export interface SlideTuning {
  readonly push: number;
  readonly pushBelow: number;
  readonly friction: number;
  readonly air: number;
}

export const SLIDE_TUNING: SlideTuning = {
  push: SLIDE_PUSH,
  pushBelow: SLIDE_PUSH_BELOW,
  friction: SLIDE_FRICTION,
  air: SLIDE_AIR,
};

/** How finely the chute's line is sampled to find where she is along it, per metre. */
const SAMPLES_PER_METRE = 20;

const _up = /* @__PURE__ */ new Vector3();
const _here = /* @__PURE__ */ new Vector3();
const _off = /* @__PURE__ */ new Vector3();

export class SlideBody {
  private readonly physics: Physics;
  private readonly slide: SlideRide;
  private readonly tuning: SlideTuning;
  private readonly samples: Vector3[];
  private readonly frame = new SlideFrame();
  private body: RigidBody | null = null;

  /** How far down the chute she is, 0 at the top to 1 at the mouth. */
  t = 0;
  /** How far across the trough she is from its middle, metres (along the frame's right). */
  across = 0;
  /** How far her middle is above the trough's centre line, metres (along the frame's up). */
  lift = 0;
  /** How fast she is going, m/s. */
  speed = 0;
  /** How fast she is going down the chute, m/s (negative if she is sliding back). */
  along = 0;

  constructor(physics: Physics, slide: SlideRide, tuning: SlideTuning = SLIDE_TUNING) {
    this.physics = physics;
    this.slide = slide;
    this.tuning = tuning;
    const count = Math.max(2, Math.ceil(slide.length * SAMPLES_PER_METRE));
    this.samples = Array.from({ length: count + 1 }, (_, i) => slide.pointAt(i / count, new Vector3()).clone());
  }

  /** True while she is in the chute. */
  get sliding(): boolean {
    return this.body !== null;
  }

  /** Where her body's middle is. */
  position(target: Vector3): Vector3 {
    const p = this.body!.translation();
    return target.set(p.x, p.y, p.z);
  }

  /** Lays her in the chute at `t`, lying on its floor, moving down it at `speed`. */
  board(t: number, speed: number): void {
    this.leave();
    const frame = this.slide.frameAt(t, this.frame);
    const at = frame.position.clone().addScaledVector(frame.up, troughFloorAt(0) + SLIDE_RIDER_RADIUS + 0.01);
    const R = this.physics.R;
    const { body } = this.physics.addFreeBody(
      at.x,
      at.y,
      at.z,
      R.ColliderDesc.ball(SLIDE_RIDER_RADIUS)
        .setFriction(this.tuning.friction)
        .setFrictionCombineRule(R.CoefficientCombineRule.Min)
        .setRestitution(0)
        .setCollisionGroups(SLIDER_GROUPS),
      'a child on the slide',
    );
    body.setLinvel({ x: frame.tangent.x * speed, y: frame.tangent.y * speed, z: frame.tangent.z * speed }, true);
    this.body = body;
    this.t = t;
    this.across = 0;
    this.lift = SLIDE_RIDER_RADIUS + troughFloorAt(0);
    this.speed = speed;
    this.along = speed;
  }

  /**
   * **Before the world steps:** the pull of the planet, her own push if she is
   * slow, and the air. `dt` is the step the world is about to take.
   */
  drive(dt: number): void {
    const body = this.body;
    if (!body || dt <= 0) return;
    const p = body.translation();
    const v = body.linvel();
    upFor(p.x, p.y, p.z, _up);
    let vx = v.x - _up.x * PULL * dt;
    let vy = v.y - _up.y * PULL * dt;
    let vz = v.z - _up.z * PULL * dt;
    const frame = this.slide.frameAt(this.t, this.frame);
    const along = vx * frame.tangent.x + vy * frame.tangent.y + vz * frame.tangent.z;
    if (along < this.tuning.pushBelow) {
      const shove = Math.min(this.tuning.push * dt, this.tuning.pushBelow - along);
      vx += frame.tangent.x * shove;
      vy += frame.tangent.y * shove;
      vz += frame.tangent.z * shove;
    }
    const speed = Math.hypot(vx, vy, vz);
    const keep = 1 / (1 + this.tuning.air * speed * dt);
    body.setLinvel({ x: vx * keep, y: vy * keep, z: vz * keep }, true);
  }

  /** **After the world has stepped:** where along the chute she got to. */
  follow(): void {
    const body = this.body;
    if (!body) return;
    const p = body.translation();
    _here.set(p.x, p.y, p.z);
    this.t = this.nearestT(_here, this.t);
    const frame = this.slide.frameAt(this.t, this.frame);
    _off.copy(_here).sub(frame.position);
    this.across = _off.dot(frame.right);
    this.lift = _off.dot(frame.up);
    const v = body.linvel();
    this.speed = Math.hypot(v.x, v.y, v.z);
    this.along = v.x * frame.tangent.x + v.y * frame.tangent.y + v.z * frame.tangent.z;
  }

  /** How far her middle is from the chute's centre line, metres. */
  get offLine(): number {
    return Math.hypot(this.across, this.lift);
  }

  /** Takes her body out of the chute. */
  leave(): void {
    if (!this.body) return;
    this.physics.removeFreeBody(this.body);
    this.body = null;
  }

  /** The sample nearest `p`, searched a little behind and further ahead of `near`. */
  private nearestT(p: Vector3, near: number): number {
    const n = this.samples.length - 1;
    const from = Math.max(0, Math.floor(near * n) - 2 * SAMPLES_PER_METRE);
    const to = Math.min(n, Math.ceil(near * n) + 6 * SAMPLES_PER_METRE);
    let best = near;
    let bestD = Infinity;
    for (let i = from; i <= to; i += 1) {
      const d = this.samples[i]!.distanceToSquared(p);
      if (d < bestD) {
        bestD = d;
        best = i / n;
      }
    }
    return best;
  }
}
