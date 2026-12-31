/**
 * **A child sliding down the ginormous slide, as bodies the physics moves.**
 *
 * She is three pieces — her legs, her middle (arms and backpack with it) and
 * her head (hair and hat with it) — each one solid in the shape of the part of
 * her that is drawn, joined at the hips and the neck. That is a ragdoll, the
 * way most games do a body that falls or slides: the planet pulls each piece
 * down the chute, the chute holds them in and rubs, the air slows them, and
 * where the trough curves under her she bends with it instead of lying across
 * it like a plank (Jim, 8 December 2026: *"it seems reasonable for the rider's
 * body to not be totally rigid … our physics engine supports joints, so that's
 * the answer"*). The joints are springy, not limp: they pull her back towards
 * lying straight, as a child holds herself on a slide.
 *
 * **And she pushes herself along when she is slow** (Jim, the same day:
 * *"should be self-propelled under a certain speed"*). The chute's top runs
 * level along the castle roof before it tips down, on every park, and a child
 * on a level slide shoves herself along with her hands; so does she, up to
 * {@link SLIDE_PUSH_BELOW}. Above that the slope carries her and she lets it.
 *
 * The ride reads where along the chute she is ({@link SlideBody.t}), how fast
 * ({@link SlideBody.speed}), and lays her drawn self where the pieces are
 * ({@link SlideBody.pose}).
 */
import { Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import type { BufferAttribute, BufferGeometry, Mesh } from 'three';
import type { Physics, RigidBody } from '../../physics/Physics';
import { FINE_STEP, SLIDER_GROUPS } from '../../physics/Physics';
import { SlideFrame } from '../building/SlideRide';
import { heightAlongUp, upFor } from '../up';
import { PLANET_PULL } from '../../core/constants';

/** The planet's pull, m/s². */
const PULL = PLANET_PULL;

/**
 * **How firmly she keeps her feet pointing down the slide**, with her hands on
 * its sides as a child does: turned off it by an angle, she turns back at this
 * many radians per second per second for each radian, damped by
 * {@link STEER_DAMPING}. Left to itself the physics turned her up to 36° in the
 * trough on park 5, and feet first is how she rides (Jim, 6 August 2026).
 * Where across the trough she rides is still the physics' alone.
 */
const STEER_STIFFNESS = 30;
const STEER_DAMPING = 8;

/** How far ahead the slide's turn under her is read, metres. */
const TURN_PROBE = 0.25;

/** How fast she pushes herself along, m/s: below this she shoves, above it she rides. */
export const SLIDE_PUSH_BELOW = 4;

/** How hard she shoves, m/s²: from a standing start, about a second to full push. */
export const SLIDE_PUSH = 3;

/**
 * How much the chute rubs: a child in shorts on polished plastic. Was 0.05
 * until Jim, 11 December 2026: *"the slide should be faster"*. Measured on the
 * sixteen parks (`scripts/physics/slide-ride.mts`), friction was the lesser
 * brake: at 0.005 air, taking it 0.05 → 0.02 changed her top speed by −0.2 to
 * +0.8 m/s; the air was the greater (see {@link SLIDE_AIR}).
 */
export const SLIDE_FRICTION = 0.01;

/**
 * How much the air slows her, per metre: the faster she goes, the more. Was
 * 0.015, which at her 6–8 m/s took 0.5–1 m/s² off her — as much as a gentle
 * stretch of the chute gives — and was what held her top speed down most.
 */
export const SLIDE_AIR = 0.003;

/**
 * How far her solid pieces stand out from her drawn skin, metres: the gap the
 * chute keeps from what you can see of her, so no part of her is ever drawn
 * into it.
 */
const SKIN_OUT = 0.03;

/**
 * **How firmly she holds herself straight**: her hips and neck spring back
 * towards how she lay down, at this many radians per second per second for
 * each radian bent, damped by {@link HOLD_DAMPING}. Firm enough that she does
 * not fold up, soft enough that a curve in the trough bends her.
 */
const HOLD_STIFFNESS = 300;
const HOLD_DAMPING = 30;

/**
 * **Out of the mouth, nothing gives her energy**: no push, no hands, only the
 * planet, the air and the balls, and balls only take it. So all of her — every
 * piece's motion and spin, and its height at the planet's pull — never comes
 * to more than the least she has had since the mouth and this much lifting of
 * her whole weight, metres: the give in her hip and neck springs and in the
 * solver's sums, and no more.
 *
 * It is the engine that breaks the rule, not the pit. Park 2 at 60 fps
 * (`scripts/physics/launch-hunt.mts --fps=60 --rng=13 --pets=1`, ride 7): lying
 * still in the balls, her legs pressed into the pit's floor by her own hip
 * spring went from 8.8 to 101 rad/s and up at 14.5 m/s in one 18 ms frame, on a
 * 196 N·s push from the floor, and all of her went 5 m up. Her look-ahead
 * ({@link LOOK_AHEAD_STEPS}) stops the way found first; this holds against that
 * one and whatever way is next. Limiting the spring's strength instead blew
 * her up in the chute at 30 fps, legs at 260 m/s with nothing touching them,
 * so the springs are left as they were. It cannot slow a fair ride: falling,
 * landing and wading only spend energy.
 */
const SPARE_LIFT = 0.05;

/**
 * **What each piece of her weighs, kg**: a six-year-old's 21 kg, shared the way
 * a child's is. Not from her drawn size: as drawn she is a chibi, and her head
 * alone came out at 60% of her, swinging the rest of her about.
 */
const PIECE_MASS: Readonly<Record<PieceName, number>> = { legs: 7, middle: 10, head: 4 };

/**
 * **How far ahead each piece of her looks for what it is about to hit**, in
 * steps of her own way: Rapier's soft swept collision (`setSoftCcdPrediction`),
 * which makes her contacts with whatever lies along the coming step *before*
 * the step, so the step stops her at it rather than carrying her into it.
 *
 * Without it, one long frame threw her into the sky (Jim, riding #909's
 * preview at 120 Hz: *"in one run the player clipped into the ground and was
 * shot into the sky"*, about one ride in five). A contact is made only within
 * 2 cm of a body, so a step longer than her way through 2 cm carried her
 * straight into the balls under her: park 2, a 46.7 ms frame with her middle
 * going down at 2.7 m/s 5.5 cm over the pit's floor, and every ball pressed
 * between her and the floor was then pushed back out of her at once — 9.2 m/s
 * up, all of her 3.3 m over the floor. Swept collision that stops and
 * re-solves in the step (`ccd`) is what flung her at 110 m/s off one ball, and
 * stays off (`Physics.addFreeBody`): this one only looks.
 *
 * Twice the step her speed takes her, and never less than her skin, so a piece
 * the joints swing faster than her middle within the step is still seen
 * (`scripts/physics/launch-hunt.mts`). **Only once she is out of the mouth**:
 * in the chute she lies touching the trough every step, and looking ahead
 * there found the trough's own triangles ahead of her and slowed her the more
 * the longer the frame — out of the mouth at 9.8 s instead of 9.2 at 120 fps,
 * 13.0 s instead of 9.3 at 30 fps, on park 2.
 */
const LOOK_AHEAD_STEPS = 2;

/**
 * **How quickly her pieces stop tumbling, per second**: a child lying still,
 * not a ball rolling.
 *
 * Was 4 until 13 December 2026. Since the slide got faster (#897), a tight bend
 * throws her up the chute's straight side wall, and at 4 she could go over
 * there — her back's normal ending up pointing down the chute — and ride the
 * rest of the way head first, which is what `check:slide-rider` caught on park
 * 5: a trackside camera seeing 12,001 px of her head and none of her body.
 * Which rides went over was chaotic, not a matter of frame rate: park 5 at 60,
 * 110, 119 and 121 fps but not at 50, 90, 100, 120, 130 or 144; main's parks 6
 * and 14 at 60. At 8, park 9 still went over at 120 fps; firmer feet-first
 * steering ({@link STEER_STIFFNESS} 60) did not stop it either. At 10, none of
 * the sixteen parks turned more than 55° from feet first at 60 or 120 fps, nor
 * park 5 at 61–144 (`scripts/physics/slide-ride.mts`, `--tumble=` to try
 * another).
 */
const TUMBLE_DAMPING = 10;

/** How finely the chute's line is sampled to find where she is along it, per metre. */
const SAMPLES_PER_METRE = 20;

/**
 * **What a child slides down**: the line of it from its top (0) to its mouth
 * (1), and how it lies at each place. The ginormous slide's chute
 * (`SlideRide`) is one; the log flume's fall (`flume/footSlide.ts`) another.
 */
export interface SlideWay {
  readonly length: number;
  pointAt(t: number, target: Vector3): Vector3;
  tangentAt(t: number, target: Vector3): Vector3;
  frameAt(t: number, target: SlideFrame): SlideFrame;
}

/** The water she is sliding in, if it is a wet slide: see {@link SlideBody.drive}. */
export interface SlideWater {
  /** How much the water slows her where she is, per metre: {@link SLIDE_AIR}'s place, and much more of it. */
  readonly drag: number;
  /** How far `p` is under the water's surface, metres (negative over it), and into `up` the way the water lifts there. */
  depthAt(p: Vector3, up: Vector3): number;
}

/** A piece of her floats with its middle at the surface: it is lifted twice its weight right under, and not at all right out. */
const FLOAT_HALF = 0.24;
/** How quickly the water stills her bobbing, per second, right under. */
const BOB_DAMPING = 7;

export interface SlideTuning {
  readonly push: number;
  readonly pushBelow: number;
  readonly friction: number;
  readonly air: number;
  readonly tumble: number;
  /** The longest step of the world while it is in the chute, seconds (`Physics.stepFinelyFor`). */
  readonly step: number;
}

export const SLIDE_TUNING: SlideTuning = {
  push: SLIDE_PUSH,
  pushBelow: SLIDE_PUSH_BELOW,
  friction: SLIDE_FRICTION,
  air: SLIDE_AIR,
  tumble: TUMBLE_DAMPING,
  step: FINE_STEP,
};

/** Her drawn self, as the ride lays it: the whole of her, and the parts that bend. */
export interface SlideRider {
  /** All of her: placed by the ride. */
  readonly group: Object3D;
  /** Her body's own root, under which everything of her is drawn. */
  readonly root: Object3D;
  /** Her head and legs, which bend. A pet has none that do: it is one piece. */
  readonly head?: Object3D;
  readonly leftLeg?: Object3D;
  readonly rightLeg?: Object3D;
  /**
   * **What of her is drawn, part by part**: each part's geometry and the node
   * that places it in the world. Left out, every visible mesh under
   * {@link root} — her own model. One of the crowd is drawn instanced, from
   * empty stand-ins (`InstancedCrowd`), so it says here what it draws.
   */
  readonly drawnParts?: (visit: (node: Object3D, geometry: BufferGeometry) => void) => void;
  /**
   * Whether the ride bends her legs and head at the hips and neck as her
   * pieces bend ({@link SlideBody.pose}). Yes unless said: one of the crowd is
   * posed by her own update after the ride has placed her, which would undo
   * the bend, so she lies straight on her middle.
   */
  readonly bends?: boolean;
}

type PieceName = 'legs' | 'middle' | 'head';

interface Piece {
  readonly name: PieceName;
  readonly body: RigidBody;
}

/**
 * A drawn part that goes with a piece: where it was in that piece and how it
 * was turned as she lay down, and its parent's place within her.
 */
interface Bend {
  readonly part: Object3D;
  readonly piece: Piece;
  /** Its own turn as she lay down. */
  readonly rest: Quaternion;
  /** Its own place as she lay down: where it goes back to when she gets out. */
  readonly restAt: Vector3;
  /** Its pivot, in the piece's own axes, from the piece's middle. */
  readonly inPiece: Vector3;
  /** Its parent's turn relative to her whole self, as she lay down. */
  readonly parentInHer: Quaternion;
  /** From her whole self's axes into its parent's: her `group` to its parent, inverted. */
  readonly herToParent: Matrix4;
}

const _up = /* @__PURE__ */ new Vector3();
const _here = /* @__PURE__ */ new Vector3();
const _off = /* @__PURE__ */ new Vector3();
const _seg = /* @__PURE__ */ new Vector3();
const _q = /* @__PURE__ */ new Quaternion();
const _qa = /* @__PURE__ */ new Quaternion();
const _qb = /* @__PURE__ */ new Quaternion();
const _v = /* @__PURE__ */ new Vector3();
const _feet = /* @__PURE__ */ new Vector3();
const _back = /* @__PURE__ */ new Vector3();
const _down = /* @__PURE__ */ new Vector3();
const _cross = /* @__PURE__ */ new Vector3();
const _ahead = /* @__PURE__ */ new Vector3();
const _w = /* @__PURE__ */ new Vector3();

/** Each slide's line, sampled once for all who go down it. */
const SAMPLED = /* @__PURE__ */ new WeakMap<SlideWay, Vector3[]>();
function samplesOf(slide: SlideWay): Vector3[] {
  let samples = SAMPLED.get(slide);
  if (!samples) {
    const count = Math.max(2, Math.ceil(slide.length * SAMPLES_PER_METRE));
    samples = Array.from({ length: count + 1 }, (_, i) => slide.pointAt(i / count, new Vector3()).clone());
    SAMPLED.set(slide, samples);
  }
  return samples;
}

export class SlideBody {
  private readonly physics: Physics;
  private readonly slide: SlideWay;
  private readonly tuning: SlideTuning;
  /** Who her pieces meet (`Physics.ts`): hers by default, the crowd's for one of the crowd. */
  private readonly groups: number;
  private readonly samples: Vector3[];
  private readonly frame = new SlideFrame();
  private pieces: Piece[] = [];
  private middle: Piece | null = null;
  private legs: Piece | null = null;
  /**
   * Her toes, in her legs' own axes from her hips: what says how far down the
   * chute she is ({@link t}), as the ride has always meant it — the chase
   * camera lays its chord back from her feet, and she is out when they leave
   * the mouth. Her hips are half a metre behind them.
   */
  private readonly toes = new Vector3();
  /**
   * How far ahead of her middle her toes lay as she boarded, metres along the
   * chute: {@link t} is her middle's place and this. Her middle is her
   * heaviest piece and the steadiest; her toes, on legs that bend at the hips,
   * swing a few centimetres a frame, and the chase camera hangs off {@link t}
   * (`check:pet-slide`: the lens jumped 10.7 mm/frame² against 10).
   */
  private toesAhead = 0;
  private bends: Bend[] = [];
  /** Where along the chute her middle is, for its frame. */
  private middleT = 0;
  /**
   * **She has left the chute's mouth**: set the first step her middle passes
   * it, and kept until she gets off — see {@link out}.
   */
  private flown = false;
  /** The most energy she may have, joules, once out of the mouth ({@link SPARE_LIFT}); infinite before. */
  private ceiling = Number.POSITIVE_INFINITY;

  /** How far down the chute her feet are, 0 at the top to 1 at the mouth. */
  t = 0;
  /** How far across the trough her middle is from its centre line, metres (along the frame's right). */
  across = 0;
  /** How far her middle is above the trough's centre line, metres (along the frame's up). */
  lift = 0;
  /** How fast she is going, m/s. */
  speed = 0;
  /** How fast she is going down the chute, m/s (negative if she is sliding back). */
  along = 0;

  constructor(physics: Physics, slide: SlideWay, tuning: SlideTuning = SLIDE_TUNING, groups: number = SLIDER_GROUPS) {
    this.physics = physics;
    this.slide = slide;
    this.tuning = tuning;
    this.groups = groups;
    this.samples = samplesOf(slide);
  }

  /** True while she is in the chute. */
  get sliding(): boolean {
    return this.middle !== null;
  }

  /** Where her middle is. */
  position(target: Vector3): Vector3 {
    const p = this.middle!.body.translation();
    return target.set(p.x, p.y, p.z);
  }

  /** How fast her middle is going, and which way. */
  velocity(target: Vector3): Vector3 {
    const v = this.middle!.body.linvel();
    return target.set(v.x, v.y, v.z);
  }

  /**
   * **Lays her in the chute as she is drawn now** — `rider` already placed
   * lying in it, her feet `t` of the way down — moving down it at `speed`.
   * Her three pieces are made from her drawn parts where they are.
   */
  board(t: number, speed: number, rider: SlideRider): void {
    this.leave();
    this.toes.set(0, 0, 0);
    rider.group.updateMatrixWorld(true);
    // Her root too: one of the crowd's is not under `group` (see `SlideRider`).
    rider.root.updateMatrixWorld(true);
    const her = rider.group.getWorldQuaternion(new Quaternion());
    const herAt = rider.group.getWorldPosition(new Vector3());
    const { leftLeg, rightLeg } = rider;
    const limbs = leftLeg && rightLeg && rider.head ? { leftLeg, rightLeg, head: rider.head } : null;
    const hips = limbs ? leftLeg!.getWorldPosition(new Vector3()).add(rightLeg!.getWorldPosition(new Vector3())).multiplyScalar(0.5) : herAt;
    const neck = limbs ? limbs.head.getWorldPosition(new Vector3()) : herAt;
    const front = limbs ? 'legs' : 'middle';
    const points: Record<PieceName, number[]> = { legs: [], middle: [], head: [] };
    const take = (node: Object3D, position: BufferAttribute | undefined): void => {
      if (!position) return;
      const name = pieceOf(node, rider);
      const list = points[name];
      for (let i = 0; i < position.count; i += 1) {
        _v.fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld);
        list.push(_v.x, _v.y, _v.z);
      }
    };
    if (rider.drawnParts) {
      rider.drawnParts((node, geometry) => take(node, geometry.getAttribute('position') as BufferAttribute | undefined));
    } else {
      rider.root.traverseVisible((node) => {
        const mesh = node as Partial<Mesh> & Object3D;
        take(mesh, mesh.isMesh ? (mesh.geometry?.getAttribute('position') as BufferAttribute | undefined) : undefined);
      });
    }
    const origins: Record<PieceName, Vector3> = { legs: hips, middle: herAt, head: neck };
    const R = this.physics.R;
    const inverse = her.clone().invert();
    const made: Partial<Record<PieceName, Piece>> = {};
    for (const name of limbs ? (['legs', 'middle', 'head'] as const) : (['middle'] as const)) {
      const origin = origins[name];
      const world = points[name];
      const local = new Float32Array(world.length);
      for (let i = 0; i < world.length; i += 3) {
        _v.set(world[i]! - origin.x, world[i + 1]! - origin.y, world[i + 2]! - origin.z).applyQuaternion(inverse);
        local[i] = _v.x;
        local[i + 1] = _v.y;
        local[i + 2] = _v.z;
        // Her toes: the furthest of her legs towards her feet (her +z).
        if (name === front && _v.z > this.toes.z) this.toes.set(0, 0, _v.z);
      }
      const desc = R.ColliderDesc.roundConvexHull(local, SKIN_OUT);
      if (!desc) throw new Error(`a slide: her ${name} has no shape to slide on`);
      desc
        .setFriction(this.tuning.friction)
        .setFrictionCombineRule(R.CoefficientCombineRule.Min)
        .setRestitution(0)
        .setMass(PIECE_MASS[name])
        .setCollisionGroups(this.groups);
      const { body } = this.physics.addFreeBody(origin.x, origin.y, origin.z, her, desc, 'a child on the slide');
      body.setAngularDamping(this.tuning.tumble);
      made[name] = { name, body };
    }
    const middle = made.middle!;
    const legs = made.legs ?? middle;
    const head = made.head ?? middle;
    this.pieces = [middle];
    if (limbs) {
      this.join(middle, legs, hips, her);
      this.join(middle, head, neck, her);
      this.pieces = [legs, middle, head];
    }
    this.middle = middle;
    this.legs = legs;
    const herInverse = rider.group.matrixWorld.clone().invert();
    this.bends = (rider.bends === false || !limbs ? [] : [limbs.leftLeg, limbs.rightLeg, limbs.head]).map((part) => {
      const piece = part === limbs?.head ? head : legs;
      const origin = origins[piece.name];
      return {
        part,
        piece,
        rest: part.quaternion.clone(),
        restAt: part.position.clone(),
        inPiece: part.getWorldPosition(new Vector3()).sub(origin).applyQuaternion(inverse),
        parentInHer: inverse.clone().multiply(part.parent!.getWorldQuaternion(new Quaternion())),
        herToParent: herInverse.clone().multiply(part.parent!.matrixWorld).invert(),
      };
    });
    const tangent = this.slide.tangentAt(t, new Vector3());
    for (const piece of this.pieces) {
      piece.body.setLinvel({ x: tangent.x * speed, y: tangent.y * speed, z: tangent.z * speed }, true);
    }
    this.t = t;
    this.middleT = t;
    this.flown = false;
    this.ceiling = Number.POSITIVE_INFINITY;
    this.toesAhead = 0;
    this.speed = speed;
    this.along = speed;
    // Where her toes and her middle lie along the chute as she boards, once.
    {
      const at = legs.body.translation();
      const turn = legs.body.rotation();
      _here.copy(this.toes).applyQuaternion(_q.set(turn.x, turn.y, turn.z, turn.w)).add(_v.set(at.x, at.y, at.z));
      const toesT = this.nearestT(_here, t);
      const m = middle.body.translation();
      this.middleT = this.nearestT(_here.set(m.x, m.y, m.z), t);
      this.toesAhead = (toesT - this.middleT) * this.slide.length;
    }
    this.physics.stepFinelyFor(this, this.tuning.step);
    this.follow();
  }

  /** Joins `piece` to `middle` at `at`, as she lay down, springing back to it. */
  private join(middle: Piece, piece: Piece, at: Vector3, her: Quaternion): void {
    const R = this.physics.R;
    const inverse = her.clone().invert();
    const m = middle.body.translation();
    const p = piece.body.translation();
    const inMiddle = _v.set(at.x - m.x, at.y - m.y, at.z - m.z).applyQuaternion(inverse).clone(); // flat-ok: a 3-D offset from one body to the joint, turned into her own frame; no height in it
    const inPiece = new Vector3(at.x - p.x, at.y - p.y, at.z - p.z).applyQuaternion(inverse); // flat-ok: as `inMiddle` above
    const joint = this.physics.world.createImpulseJoint(R.JointData.spherical(inMiddle, inPiece), middle.body, piece.body, true);
    joint.setContactsEnabled(false);
    // **Springing back to straight**, about all three of its turns. Asked of
    // the joint set directly: the library hands a ball joint back as its
    // generic kind, which has no spring to set (`type()` reports 6 where a ball
    // is 5, so `ImpulseJoint.newTyped` picks the wrong class), though the
    // joint itself is a ball and takes one. Measured: a bend of 0.15 rad is
    // back to 0.006 in two thirds of a second, where without it the same push
    // folds on to 1.8 rad.
    const set = (joint as unknown as { rawSet: { jointConfigureMotorPosition(...args: number[]): void } }).rawSet;
    for (const axis of [R.JointAxis.AngX, R.JointAxis.AngY, R.JointAxis.AngZ]) {
      set.jointConfigureMotorPosition(joint.handle, axis, 0, HOLD_STIFFNESS, HOLD_DAMPING);
    }
  }

  /**
   * **Out of the chute**: her middle has passed its mouth, and she is flying
   * into the balls, or in them. From there the planet, the air and whatever
   * she hits have her, and nothing else: no push and no hands on the sides.
   *
   * **Once out, out for the rest of the ride** (#906). It was asked afresh
   * every frame, of where along the chute her middle was nearest, and a
   * landing can carry her back within the chute's line: on park 5 at 60 fps
   * she went out of the mouth, a ball in the pit flung her back at 109 m/s
   * (swept collision, since turned off — `Physics.addFreeBody`), and her
   * nearest point on the chute came back to 98% down it. The ride then took
   * her for still in the chute and thrown off it (`Building.advanceRide`),
   * and put her down in the middle of the balls; balls flew 815 m.
   */
  get out(): boolean {
    return this.middle !== null && this.flown;
  }

  /**
   * **Before the world steps:** the pull of the planet on every piece of her,
   * the air, and — in the chute — her own push if she is slow and her hands
   * keeping her feet first. `dt` is the step the world is about to take. In
   * `water` each piece of her is lifted by what of it is under.
   */
  drive(dt: number, water?: SlideWater): void {
    if (!this.middle || dt <= 0) return;
    const frame = this.slide.frameAt(this.middleT, this.frame);
    const v = this.middle.body.linvel();
    const along = v.x * frame.tangent.x + v.y * frame.tangent.y + v.z * frame.tangent.z;
    const inChute = !this.out;
    const shove = inChute && along < this.tuning.pushBelow ? Math.min(this.tuning.push * dt, this.tuning.pushBelow - along) : 0;
    for (const { body } of this.pieces) {
      const p = body.translation();
      const w = body.linvel();
      upFor(p.x, p.y, p.z, _up);
      let vx = w.x - _up.x * PULL * dt + frame.tangent.x * shove;
      let vy = w.y - _up.y * PULL * dt + frame.tangent.y * shove;
      let vz = w.z - _up.z * PULL * dt + frame.tangent.z * shove;
      if (water) {
        const depth = water.depthAt(_here.set(p.x, p.y, p.z), _down);
        const under = Math.min(1, Math.max(0, 0.5 + depth / (2 * FLOAT_HALF)));
        const rising = vx * _down.x + vy * _down.y + vz * _down.z;
        // Square to the surface, and the less the steeper it runs, as water that is falling too.
        const lift = under * (2 * PULL * dt * Math.max(0, _down.dot(_up)) - rising * (1 - Math.exp(-BOB_DAMPING * dt)));
        vx += _down.x * lift;
        vy += _down.y * lift;
        vz += _down.z * lift;
      }
      const speed = Math.hypot(vx, vy, vz);
      const keep = 1 / (1 + (water?.drag ?? this.tuning.air) * speed * dt);
      vx *= keep;
      vy *= keep;
      vz *= keep;
      body.setLinvel({ x: vx, y: vy, z: vz }, true);
      body.setSoftCcdPrediction(inChute ? 0 : Math.max(SKIN_OUT, speed * keep * dt * LOOK_AHEAD_STEPS));
    }
    if (!inChute) return;
    // And her feet kept pointing down the slide: how far she has turned from it
    // about her own back's normal — on a bend she lies tipped up the trough's
    // wall, so that and not the trough's up is the axis she turns about — and
    // how fast she is turning, steered back.
    const r = this.middle.body.rotation();
    _q.set(r.x, r.y, r.z, r.w);
    _back.set(0, 1, 0).applyQuaternion(_q); // flat-ok: her body's own +Y (its back's normal) turned by its own rotation, an object-local axis
    _feet.set(0, 0, 1).applyQuaternion(_q);
    _down.copy(frame.tangent).addScaledVector(_back, -frame.tangent.dot(_back)).normalize();
    const turned = Math.atan2(_cross.crossVectors(_down, _feet).dot(_back), _down.dot(_feet));
    // How fast she turns **against the slide**, which itself turns under her
    // on a bend: damping her absolute turning instead held her back from
    // turning with it, and she settled 18° behind on park 5's bends.
    const ahead = Math.min(1, this.middleT + TURN_PROBE / this.slide.length);
    this.slide.tangentAt(ahead, _ahead);
    const slideTurns = _cross.crossVectors(frame.tangent, _ahead).dot(_back) * (along / ((ahead - this.middleT) * this.slide.length || 1));
    const spin = this.middle.body.angvel();
    const turning = spin.x * _back.x + spin.y * _back.y + spin.z * _back.z - slideTurns;
    const steer = -(STEER_STIFFNESS * turned + STEER_DAMPING * turning) * dt;
    this.middle.body.setAngvel(
      { x: spin.x + _back.x * steer, y: spin.y + _back.y * steer, z: spin.z + _back.z * steer },
      true,
    );
  }

  /**
   * **After the world has stepped:** where along the chute she got to — and
   * once she is out of it ({@link out}), the mouth, for good: where she flies
   * and lands is measured against the chute's last frame.
   */
  follow(): void {
    const middle = this.middle;
    const legs = this.legs;
    if (!middle || !legs) return;
    const p = middle.body.translation();
    _here.set(p.x, p.y, p.z);
    if (!this.flown) this.middleT = this.nearestT(_here, this.middleT);
    if (this.middleT >= 1) {
      this.middleT = 1;
      this.flown = true;
      this.physics.stepFinelyFor(this, 0);
    }
    if (this.flown) this.holdEnergy();
    this.t = this.flown ? 1 : Math.min(1, this.middleT + this.toesAhead / this.slide.length);
    const frame = this.slide.frameAt(this.middleT, this.frame);
    _off.copy(_here).sub(frame.position);
    this.across = _off.dot(frame.right);
    this.lift = _off.dot(frame.up);
    const v = middle.body.linvel();
    this.speed = Math.hypot(v.x, v.y, v.z);
    this.along = v.x * frame.tangent.x + v.y * frame.tangent.y + v.z * frame.tangent.z;
  }

  /**
   * **Her energy kept to what she has had** ({@link SPARE_LIFT}): over it,
   * every piece's motion and spin are slowed alike until it is not. Hands
   * back the joules taken, 0 on a fair step.
   */
  private holdEnergy(): number {
    let kinetic = 0;
    let height = 0;
    let mass = 0;
    for (const { body } of this.pieces) {
      const p = body.translation();
      const v = body.linvel();
      const m = body.mass();
      mass += m;
      height += m * PULL * heightAlongUp(p.x, p.y, p.z);
      kinetic += 0.5 * m * (v.x * v.x + v.y * v.y + v.z * v.z);
      // Spin, about the piece's own principal axes.
      const w = body.angvel();
      const r = body.rotation();
      const f = body.principalInertiaLocalFrame();
      _q.set(r.x, r.y, r.z, r.w).multiply(_qa.set(f.x, f.y, f.z, f.w)).invert();
      _v.set(w.x, w.y, w.z).applyQuaternion(_q); // flat-ok: her spin turned into the piece's own principal axes, no height in it
      const i = body.principalInertia();
      kinetic += 0.5 * (i.x * _v.x * _v.x + i.y * _v.y * _v.y + i.z * _v.z * _v.z);
    }
    let taken = 0;
    if (kinetic + height > this.ceiling) {
      const allowed = Math.max(0, this.ceiling - height);
      const keep = kinetic > 0 ? Math.sqrt(allowed / kinetic) : 0;
      for (const { body } of this.pieces) {
        const v = body.linvel();
        const w = body.angvel();
        body.setLinvel({ x: v.x * keep, y: v.y * keep, z: v.z * keep }, true);
        body.setAngvel({ x: w.x * keep, y: w.y * keep, z: w.z * keep }, true);
      }
      taken = kinetic - allowed;
      kinetic = allowed;
    }
    this.ceiling = Math.min(this.ceiling, kinetic + height + mass * PULL * SPARE_LIFT);
    return taken;
  }

  /** How far her middle is from the chute's centre line, metres. */
  get offLine(): number {
    return Math.hypot(this.across, this.lift);
  }

  /**
   * **Lays her drawn self where her pieces are**: all of her with her middle,
   * and her legs and head turned at the hips and neck as far as theirs are
   * from her middle's. Hands back where she is and how she is turned, for the
   * ride to place her with; the bends are written onto her parts. Called after
   * her own pose for the frame, which this turns her legs and head on from.
   */
  pose(position: Vector3, orientation: Quaternion): void {
    const middle = this.middle;
    if (!middle) return;
    const p = middle.body.translation();
    const r = middle.body.rotation();
    position.set(p.x, p.y, p.z);
    orientation.set(r.x, r.y, r.z, r.w);
    const herInverse = _qa.copy(orientation).invert();
    for (const bend of this.bends) {
      const q = bend.piece.body.rotation();
      const at = bend.piece.body.translation();
      // The piece's turn against her middle's, in her own axes …
      _q.set(q.x, q.y, q.z, q.w).premultiply(herInverse);
      // … carried into the part's parent's axes, and laid on the part as it lay.
      _qb.copy(bend.parentInHer).invert().multiply(_q).multiply(bend.parentInHer);
      bend.part.quaternion.copy(_qb).multiply(bend.rest);
      // And its pivot where the piece carries it: in the world, then in her
      // axes, then in its parent's. Turning it about its own pivot alone put
      // a leg's foot 7 cm off its piece at a 50° bend, into the trough.
      _w.copy(bend.inPiece).applyQuaternion(_q.set(q.x, q.y, q.z, q.w)).add(_v.set(at.x, at.y, at.z));
      _w.sub(position).applyQuaternion(herInverse).applyMatrix4(bend.herToParent);
      bend.part.position.copy(_w);
    }
  }

  /**
   * Takes her pieces out of the chute, and puts her legs and head back as
   * they were on her: her own pose writes their turn only about one axis,
   * and their place not at all, so a bend left on them would walk off with her.
   */
  leave(): void {
    this.physics.stepFinelyFor(this, 0);
    for (const bend of this.bends) {
      bend.part.quaternion.copy(bend.rest);
      bend.part.position.copy(bend.restAt);
    }
    for (const piece of this.pieces) this.physics.removeFreeBody(piece.body);
    this.pieces = [];
    this.bends = [];
    this.middle = null;
    this.legs = null;
    this.flown = false;
    this.ceiling = Number.POSITIVE_INFINITY;
  }

  /**
   * **How far down the chute `p` is**, 0 to 1: the nearest sample, searched a
   * little behind and further ahead of `near`, then onto the line between it
   * and its nearer neighbour. Not the sample alone: that moved in 5 cm steps,
   * and the chase camera, hung off it, jerked with them.
   */
  private nearestT(p: Vector3, near: number): number {
    const samples = this.samples;
    const n = samples.length - 1;
    const from = Math.max(0, Math.floor(near * n) - 2 * SAMPLES_PER_METRE);
    const to = Math.min(n, Math.ceil(near * n) + 6 * SAMPLES_PER_METRE);
    let best = Math.max(0, Math.min(n, Math.round(near * n)));
    let bestD = Infinity;
    for (let i = from; i <= to; i += 1) {
      const d = samples[i]!.distanceToSquared(p);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    let at = best;
    for (const [a, b] of [
      [best - 1, best],
      [best, best + 1],
    ] as const) {
      if (a < 0 || b > n) continue;
      _seg.subVectors(samples[b]!, samples[a]!);
      const length2 = _seg.lengthSq();
      if (length2 < 1e-12) continue;
      const f = _off.subVectors(p, samples[a]!).dot(_seg) / length2;
      if (f >= 0 && f <= 1) {
        at = a + f;
        break;
      }
    }
    return at / n;
  }
}

/** Which of her pieces a drawn mesh of her goes with: by which part it hangs from. */
function pieceOf(mesh: Object3D, rider: SlideRider): PieceName {
  for (let node: Object3D | null = mesh; node && node !== rider.root; node = node.parent) {
    if (node === rider.leftLeg || node === rider.rightLeg) return 'legs';
    if (node === rider.head) return 'head';
  }
  return 'middle';
}

