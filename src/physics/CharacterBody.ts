/**
 * **A character's body: a capsule moved by a character controller.**
 *
 * This is how most games move a person. The capsule is not a free physics
 * body: each frame the game asks for a move, and Rapier's
 * `KinematicCharacterController` sweeps the capsule along it, stops it a skin's
 * width short of whatever it meets, and slides the rest along the surface. It
 * never ends a move inside anything.
 *
 * What this class decides for itself is short:
 *
 * 1. **Up** is away from the planet's centre out in the park and straight up
 *    indoors (`upFor`). The capsule stands along it, gravity pulls against it,
 *    and the controller climbs and steps along it.
 * 2. **Gravity**: her speed along up falls at `gravity`. A jump, a jet pack's
 *    thrust or a bounce is whoever owns the character setting {@link vUp}.
 * 3. **The walk** is {@link velocity}, laid onto the ground at her feet.
 * 4. **Keep what you moved**: afterwards, her velocity is what the move
 *    actually carried her. Walking into a wall stops her walk, landing stops
 *    her fall, a ceiling stops her rise.
 * 5. **The step and the snap**, the way most games do them: held back on the
 *    floor, she steps up onto anything no higher than her step
 *    ({@link stepUp}: up, across, down); off the floor without a jump, she
 *    goes down onto the ground within her snap ({@link snapDown}), and on an
 *    edge with a floor under her within a step she is on her feet. The
 *    library's own autostep and snap are both off: they stepped her up 0.8 m
 *    walls at one frame rate and not 0.5 m ones at another
 *    (`scripts/physics/step-walk.mts`), and jittered a body standing still
 *    (`scripts/physics/stand-still.mts`).
 *
 * And the two things moving things do to anybody, run by `Physics.step`
 * after everything has moved ({@link afterStep}):
 *
 * - **Standing on something that moves carries her with it**: a carriage, a
 *   lift, a deck.
 * - **Something that moves into her moves her out of its way**.
 *
 * Everything else is a setting ({@link CharacterRules}): the skin, the steepest
 * slope she walks up, how high she steps up without a hop, and how far down
 * she stays on the ground going down a slope or a stair
 * (`scripts/physics/stairs-slopes.mts`).
 */
import type RAPIER_NS from '@dimforge/rapier3d-compat';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { BUILDING_STEP_UP, GRAVITY } from '../core/constants';
import { FOOT_HALF_WIDTH } from '../world/measuredTop';
import { upFor } from '../world/up';
import { ASK, ASK_PAST_PEOPLE, isPerson, SKIN, type Collider, type Mover, type Physics } from './Physics';
import { rapier } from './rapier';

/** Her size: a capsule `radius` round and `height` tall, feet to crown. */
export interface CharacterShape {
  readonly radius: number;
  readonly height: number;
}

/** The library's settings for how a character moves. */
export interface CharacterRules {
  /** Metres per second per second along -up. */
  readonly gravity: number;
  /** The tallest edge she walks up onto without a hop, metres. */
  readonly stepHeight: number;
  /** The steepest slope she walks up, degrees from level. */
  readonly maxClimbDeg: number;
  /** How far down she stays stuck to the ground on a slope or a stair, metres. */
  readonly snap: number;
  /** The gap the controller keeps between her and everything, metres. */
  readonly skin: number;
}

export const DEFAULT_RULES: CharacterRules = {
  gravity: GRAVITY,
  stepHeight: BUILDING_STEP_UP,
  maxClimbDeg: 50,
  snap: 0.62,
  skin: SKIN,
};

/** Up, as a field: which way up is at a point. */
export type UpAt = (x: number, y: number, z: number, target: Vector3) => Vector3;

/**
 * How far over the game's step the tallest edge she walks onto may be: an
 * edge of exactly the step must not be a coin toss.
 */
const STEP_MARGIN = 0.005;
/**
 * **Where a step leaves her standing on an edge**, degrees short of the
 * steepest slope she stands on: her rounded bottom rests on the top's edge
 * leaning this much less than a slope she would slide down, so the walk on
 * from there rides her up onto the top rather than off it.
 */
const STEP_EDGE_LEAN = 5;
/**
 * **A wall, to her step's way down**: a face leaning no more than this off
 * her up, degrees from upright. Her step comes down along it rather than
 * onto it ({@link CharacterBody.stepUp}).
 */
const STEP_DOWN_WALL_DEG = 10;
/** Two normals this close are one face met the same way, degrees ({@link CharacterBody.againstFace}). */
const STEP_DOWN_SAME_FACE_DEG = 1;
/** A rise cut short by less than this, metres, was not cut short: see `move`. */
const RISE_SHORT = 1e-4;
/** In the air, a lift past her own rise by more than this, metres, is a lift: see `move`. */
const AIR_LIFT = 1e-3;
/**
 * Out of the air, how far round her rounded bottom from straight down an edge
 * may meet her and be stood on, degrees: 0.06 m up her side for her, and 0.26
 * m out from her middle. Further round, she slides off it (see `move`).
 */
const EDGE_FOOTING_DEG = 25;
/** The steepest way down she may have and still be wedged (see `wedged`), degrees below level. */
const WEDGE_TOLERANCE_DEG = 2;
/** How far into something a way down may run and still be clear of it (`wedged`): its cosine. */
const WEDGE_CLEAR = 1e-3;
/** The slowest she slides down a way out of the air she is held on (see `move`), m/s. */
const SLIDE_MIN_SPEED = 1;
/** Bearings the way off a narrow perch is looked for along ({@link CharacterBody.leavePerch}). */
const PERCH_BEARINGS = 24;
/** How finely along each bearing, metres. */
const PERCH_STEP = 0.05;
/** The steepest slope a place she is put off a perch onto may be, degrees: the floor under her middle no further below her feet than this slope puts it. */
const PERCH_FLOOR_DEG = 30;
/** The most higher than where she was held a place she is put off a perch onto may be, metres: off it, not up. */
const PERCH_RISE = 0.05;
/** Moved less than this in a frame, metres, she is resting where she is held (see {@link CharacterBody.leavePerch}). */
const PERCH_STILL = 0.003;
/**
 * How fast she hops off a narrow perch, metres a second along the way
 * ({@link CharacterBody.leavePerch}): up, across and down in about half a
 * second, never a frame's leap further across than she runs.
 */
const PERCH_HOP_SPEED = 5;
/** The hop's legs: up, across, down. */
const PERCH_LEGS = 3;
/** How far off what holds her a slide starts, metres ({@link CharacterBody.clearOfHolds}): past the controller's skin, so it can sweep along. */
const SLIDE_CLEAR = 5e-4;
/** The most things touching her that `wedged` weighs. */
const WEDGE_MAX_CONTACTS = 8;
/** A walk held back by less than this, metres, was not held back: no step is looked for. */
const STEP_SHORT = 1e-4;
/** A contact whose normal leans up by more than this (cosine) holds her up, for a jump. */
const HELD_UP = 0.2;
/** How far off a wall's side she is stood to go down along it, metres. */
const OFF_WALL = 0.002;
/** How many times on one way down she may be stood off a wall's side. */
const SNAP_GOES = 4;
/** How deep in something her way down may leave her, metres: touching it. */
const SNAP_TOUCH = 1e-3;
/**
 * How much slimmer the body that looks for her ground is, metres: more than
 * the skin, so the side of whatever she is pressed against is out of reach.
 */
const FOOTING_SLIMMER = 0.03;
/** How far below her feet the ground is looked for after a move, metres. */
const GROUND_PROBE = 0.05;
/**
 * **How far over what is under her she is still on it**, metres, by her
 * footing's sweep: two skins, and her footing's slimness (on a top's edge her
 * footing is further off than she is). The controller looks this far ahead
 * for the ground too, near enough: it called her grounded 6 cm up.
 */
const GROUND_REACH = 2 * SKIN + FOOTING_SLIMMER;
/** Moved less than this, metres, her collider is not written: see `CharacterBody.pose`. */
const POSE_STILL = SKIN / 50;
/** Within this many skins of the ground she is resting on it, as the controller leaves her. */
const SETTLED_SKINS = 1.5;
/** The gap the ground is asked for again at, when asked at none found nothing, metres: see `groundHit`. */
const GROUND_RETRY_GAP = 0.001;
/** Overlaps shallower than this are left to the controller's skin, metres. */
const PUSH_SLOP = 0.002;
/** Rounds of push-out per step; each takes the deepest overlap out. */
const PUSH_ROUNDS = 4;
/**
 * Deeper in something than this, metres, after a sweep that began clear of it,
 * and the sweep went through it (`CharacterBody.sweep`): one skin. A sweep
 * that does its job leaves her a skin *off* what she meets, never in it, so a
 * whole skin in is well past its slop.
 *
 * **It was two skins, and two skins in is already inside**: check:exits'
 * inside test is her body less two skins, kept clear by 0.9 of a skin
 * (`Physics.standsClear`), so it calls anything past 1.1 skins inside. Stood
 * wedged between seed 5's castle tower and its curtain wall with Keeb-Kerb
 * beside her, she was taken from a standstill 3.3 cm sideways by one sweep,
 * 19.94 mm into the tower. That was 0.06 mm short of this line, so the
 * sweep stood, and she was inside for the rest of the walk-out (check:exits
 * 2c, heading 45°). It stays under the check's line.
 */
const SWEPT_INTO = SKIN;
/** A sweep that went into something is walked again in this many short sweeps. */
const SWEEP_RETRIES = 4;
/**
 * Within this of her body, she touches it, metres: two skins — the
 * controller leaves her one off what she leans on, and a push out of
 * something else must slide along it, never into it ({@link CharacterBody.pushOut}).
 */
const TOUCHING = 0.02;
/** Held up: her walk got less than this share of itself ({@link CharacterBody.personAhead}). */
const HELD_UP_SHARE = 1 / 3;
/** Met against her walk: what she met faces back along it at least this much (cosine) — a glancing touch she slides past is not "in her way", one that turns her into a corner is (a library child met a pet at 61°, check:library). */
const HELD_UP_FACING = 0.2;
/**
 * In the air, a person this far under her feet or nearer is one she is
 * coming down on, metres ({@link CharacterBody.personUnder}): more than her
 * hop's whole rise (`JUMP_RISE` 1.28 m), so one standing on its landing hears
 * of it from her take-off.
 */
const UNDER_REACH = 1.5;
/** Sunk into her skin by more than this share of it, she is put back up to it ({@link CharacterBody.restOnSkin}). */
const SKIN_KEPT = 0.5;
/** Put further than this from where it was, metres, a body is put down rather than moved: queries must see it (`Physics.seePlaced`). */
const PLACED_FAR = 0.25;
const _placedFrom = new Vector3();
/** A push slid off what she touches to less than this of itself is a push into a corner: she stays. */
const BOXED_IN = 0.05;
/**
 * **How far off head-on a wall may be met and still be slid along at her full
 * walk**, degrees ({@link CharacterBody.slideAlong}). Nearer head-on she goes
 * along it at the projection's share of her walk scaled up by 1 / sin of this
 * (√2 at 45°): a wall met at 60° to it, 30° off head-on, keeps 71% of her
 * walk rather than 50%; one 10° off head-on, 25%; head-on, nothing.
 */
const FULL_SLIDE_DEG = 45;
/** A face leaning down past this (cosine of its normal with her up) is a ceiling, not a wall she slides along. */
const SLIDE_CEILING = -0.5;
/** Two walls whose normals agree this closely (cosine, 10°) are one wall met twice. */
const SLIDE_SAME_WALL = Math.cos((10 * Math.PI) / 180);
/** The most walls {@link CharacterBody.slideAlong} weighs. */
const SLIDE_MAX_WALLS = 4;
/** Walking into a wall by at least this (cosine), or a way along going into another one by it. */
const SLIDE_INTO = 0.02;
/**
 * **How far ahead a way in is looked for**, metres ({@link CharacterBody.wayIn}):
 * a third of a second at her walk, far enough that the turn into the
 * ginormous slide's mouth begins before she reaches its rim.
 */
const WAY_LOOK = 2.4;
/** The headings tried either side of her walk, degrees apart ({@link CharacterBody.wayIn}). */
const WAY_STEP_DEG = 10;
/**
 * **The most her walk is ever turned into a way in**, degrees: 30. A thumb
 * aimed within 30° of a doorway is aimed at it; one further off is aimed
 * somewhere else, and is left to go there.
 */
const WAY_MAX_TURN_DEG = 30;
/** A way runs between solids when her body meets one this near, metres, on each side ({@link CharacterBody.flanked}). */
const WAY_FLANK = 0.75;
/** How many points along the way its sides are looked for at. */
const WAY_FLANK_SAMPLES = 3;
/** Her floor, her walk on it, and her way along a wall ({@link CharacterBody.slideAlong}). */
const _slideGround = /* @__PURE__ */ new Vector3();
const _slideWalk = /* @__PURE__ */ new Vector3();
const _slideWay = /* @__PURE__ */ new Vector3();

// flat-ok: a capsule's own axis in its own frame — Rapier's capsules stand along local +Y, and are turned onto her up.
const Y = /* @__PURE__ */ new Vector3(0, 1, 0);
const _p = /* @__PURE__ */ new Vector3();
const _moved = /* @__PURE__ */ new Vector3();
const _sweptTo = /* @__PURE__ */ new Vector3();
const _sweptFrom = /* @__PURE__ */ new Vector3();
const _sweepAsk = /* @__PURE__ */ new Vector3();
const _moveUp = /* @__PURE__ */ new Vector3();
const _start = /* @__PURE__ */ new Vector3();
const _walked = /* @__PURE__ */ new Vector3();
const _raised = /* @__PURE__ */ new Vector3();
const _dir = /* @__PURE__ */ new Vector3();
const _flat = /* @__PURE__ */ new Vector3();
const _push = /* @__PURE__ */ new Vector3();
const _flatDir = /* @__PURE__ */ new Vector3();
const _flatNormal = /* @__PURE__ */ new Vector3();
const _down = /* @__PURE__ */ new Vector3();
/** Her step's way down ({@link CharacterBody.stepUp}): straight down her up, or down along a wall she is against. */
const _stepDown = /* @__PURE__ */ new Vector3();
const _away = /* @__PURE__ */ new Vector3();
const _atEdge = /* @__PURE__ */ new Vector3();
const _boxTurn = /* @__PURE__ */ new Quaternion();
const _boxAxis = /* @__PURE__ */ new Vector3();
const _snapOff = /* @__PURE__ */ new Vector3();
const _snapWay = /* @__PURE__ */ new Vector3();
const _snapFrom = /* @__PURE__ */ new Vector3();
const _risen = /* @__PURE__ */ new Vector3();
const _way = /* @__PURE__ */ new Vector3();
const _perchFrom = /* @__PURE__ */ new Vector3();
const _perchRaised = /* @__PURE__ */ new Vector3();
const _perchBest = /* @__PURE__ */ new Vector3();
const _perchSide = /* @__PURE__ */ new Vector3();
const _perchAcross = /* @__PURE__ */ new Vector3();
const _perchOver = /* @__PURE__ */ new Vector3();
const _perchWay = /* @__PURE__ */ new Vector3();
const _inverse = /* @__PURE__ */ new Matrix4();
const _delta = /* @__PURE__ */ new Matrix4();

/**
 * **Whether a thing's top is narrower than her foot**: its two sides across
 * her up, either less than {@link FOOT_HALF_WIDTH} from its middle — or a
 * standing post's (a cylinder: a bush's stem), by its radius. A box's top and a
 * post's are their whole width, read off the shape; any other shape is never
 * narrow here. Her step's one rule for it ({@link CharacterBody}),
 * asked by the checks too, never restated.
 */
export function narrowTopped(collider: RAPIER_NS.Collider, up: Vector3): boolean {
  if (collider.shapeType() === rapier().ShapeType.Cylinder) {
    const turn = collider.rotation();
    _boxTurn.set(turn.x, turn.y, turn.z, turn.w);
    // flat-ok: the post's own axis, turned into the world by its rotation and then measured against her up
    return collider.radius() < FOOT_HALF_WIDTH && Math.abs(_boxAxis.set(0, 1, 0).applyQuaternion(_boxTurn).dot(up)) > Math.SQRT1_2;
  }
  const half = collider.shapeType() === rapier().ShapeType.Cuboid ? collider.halfExtents() : null;
  if (!half) return false;
  const turn = collider.rotation();
  _boxTurn.set(turn.x, turn.y, turn.z, turn.w);
  const ux = Math.abs(_boxAxis.set(1, 0, 0).applyQuaternion(_boxTurn).dot(up));
  const uy = Math.abs(_boxAxis.set(0, 1, 0).applyQuaternion(_boxTurn).dot(up)); // flat-ok: the box's own local Y axis, turned into the world by its rotation and then measured against her up; not a world up
  const uz = Math.abs(_boxAxis.set(0, 0, 1).applyQuaternion(_boxTurn).dot(up));
  // Its height is the axis nearest her up; its top, the other two.
  const top = uy >= ux && uy >= uz ? Math.min(half.x, half.z) : ux >= uz ? Math.min(half.y, half.z) : Math.min(half.x, half.y);
  return top < FOOT_HALF_WIDTH;
}

export class CharacterBody {
  /** Her feet: the bottom of the capsule. */
  readonly feet = new Vector3();
  /** Her up, as of her last move. */
  readonly up = new Vector3();
  /** Her walk, world metres per second; only its part along the ground counts. */
  readonly velocity = new Vector3();
  /** Her speed along up, metres per second (positive rising). */
  vUp = 0;
  /** Standing on something she can stand on. */
  grounded = false;
  /** Held up by anything at all, however steep: she may jump. */
  supported = false;
  /** What she stands on, if anything. */
  ground: Collider | null = null;
  /** What that is called, or null. */
  get standsOn(): string | null {
    return this.ground ? (this.physics.infoOf(this.ground)?.what ?? null) : null;
  }
  /** How far the last step carried her, and how much it turned her (radians about up). */
  readonly carried = new Vector3();
  carriedYaw = 0;
  /** How far the last step pushed her out of the way of something that moved. */
  readonly pushed = new Vector3();
  /** Told after every step, once she has been carried and pushed: where she is now is final for the frame. */
  onSettled: (() => void) | null = null;
  /**
   * **Slides along what she walks into at close to her walk** ({@link slideAlong}):
   * the player's body, whose walk a thumb steers, and her companions', who walk
   * the ground she did. Off for everyone else, whose walks are steered by the
   * game.
   */
  slideAssist = false;
  /**
   * **What her walk is asked to be**, world metres per second across up: the
   * stick, before her walk eases towards it. {@link slideAlong} slides her at
   * a share of this, in its direction; zero, it goes by her walk itself.
   * Without it the slide eroded itself: the ease turned her kept walk back
   * into the wall a little every frame, and against a wall met at 60° she
   * settled at 63% of her walk, not the 71% asked for.
   */
  readonly walkIntent = new Vector3();
  /** Scratch for {@link slideAlong}: the walls her sweep met. */
  private readonly slideWalls: Vector3[] = [];
  readonly collider: Collider;
  readonly shape: CharacterShape;
  readonly rules: CharacterRules;
  private readonly physics: Physics;
  private readonly R: Physics['R'];
  private readonly controller: RAPIER_NS.KinematicCharacterController;
  private readonly capsule: RAPIER_NS.Capsule;
  /** Her body a {@link TOUCHING} fatter: what {@link pushOut} asks for what she already touches. */
  private readonly touchShape: RAPIER_NS.Capsule;
  /**
   * Her body a little slimmer, with her feet where they are: what looks for
   * the ground under her, so a wall she is pressed against is never taken
   * for it.
   */
  private readonly footing: RAPIER_NS.Capsule;
  /** Her body a few skins fatter, for {@link wedged}: made once. */
  private reachShape: RAPIER_NS.Capsule | null = null;
  /** Her body above a step, for {@link clearAhead}: made the first time it is asked. */
  private aheadShape: RAPIER_NS.Cylinder | null = null;
  /** Scratch for `wedged`: the push of each thing touching her. */
  private readonly wedgeNormals: Vector3[] = [];
  /** How many of {@link wedgeNormals} the last {@link wedged} filled. */
  private wedgeCount = 0;
  /** `wedged`'s answer when she is not: her steepest way down, and its drop per metre. */
  private readonly slideDir = new Vector3();
  private slideDrop = 0;
  /** How fast she is sliding down a way she is held on in the air (see `move`), m/s; 0 when she is not. */
  private slideSpeed = 0;
  /** The ray {@link floorUnderFeet} asks down her middle, made once. */
  private _ray: RAPIER_NS.Ray | null = null;
  private readonly upAt: UpAt;
  private readonly centre = new Vector3();
  private readonly rotation = new Quaternion();
  /** Where the collider was last put, and how it was turned: see {@link pose}. */
  private readonly posedAt = new Vector3(Number.NaN, Number.NaN, Number.NaN);
  private readonly tangent = new Vector3();
  private readonly ask = new Vector3();
  private enabled = true;
  /** Something holds her still, and will say again next frame where ({@link place}'s `carried`): nothing that moves into her moves her. */
  private held = false;
  /** Her hop off a narrow perch ({@link leavePerch}): the end of each leg, and the leg she is on, or -1. */
  private readonly perchPath = [new Vector3(), new Vector3(), new Vector3()];
  private perchLeg = -1;

  constructor(physics: Physics, shape: CharacterShape, what: string, rules: CharacterRules = DEFAULT_RULES, upAt: UpAt = upFor) {
    this.physics = physics;
    this.R = physics.R;
    this.shape = shape;
    this.rules = rules;
    this.upAt = upAt;
    const halfHeight = Math.max(0, shape.height / 2 - shape.radius);
    this.capsule = new this.R.Capsule(halfHeight, shape.radius);
    this.footing = new this.R.Capsule(halfHeight + FOOTING_SLIMMER, shape.radius - FOOTING_SLIMMER);
    this.touchShape = new this.R.Capsule(halfHeight, shape.radius + TOUCHING);
    this.collider = physics.addCharacterCollider(this.R.ColliderDesc.capsule(halfHeight, shape.radius), what);
    const controller = physics.world.createCharacterController(rules.skin);
    controller.setMaxSlopeClimbAngle((rules.maxClimbDeg * Math.PI) / 180);
    controller.setMinSlopeSlideAngle((rules.maxClimbDeg * Math.PI) / 180);
    // Her step ({@link stepUp}) and her snap down onto the ground
    // ({@link snapDown}) are her own, not the controller's. Its step put her
    // 4 cm inside a 0.72 m block's face for a frame (its nudge, then its snap
    // down), and from there she was up onto blocks taller than her step on
    // some frames and not others (`scripts/physics/step-walk.mts`). Its snap,
    // on a body standing still on the planet 96 m out, set her feet anywhere
    // from 1.8 mm *into* the ground to a skin over it, frame by frame; with
    // her own, she stands at the skin (`scripts/physics/stand-still.mts`).
    controller.disableSnapToGround();
    controller.disableAutostep();
    controller.setSlideEnabled(true);
    this.controller = controller;
    physics.enrol(this);
  }

  /**
   * Stands her with her feet at `(x, y, z)`, at rest. `carried`: whatever held
   * her last frame holds her still, and has moved her on (a rollercoaster).
   */
  place(x: number, y: number, z: number, carried = false): void {
    // Further than a frame's walk: a put-down, which queries must see before
    // the next step (`Physics.seePlaced`); a seat's frame-by-frame hold is
    // not, however fast the seat goes. Told by the distance alone, a child of
    // the crowd on the rollercoaster asked for a step of the whole world at
    // the next question, nearly every frame.
    if (!carried && (this.feet.distanceToSquared(_placedFrom.set(x, y, z)) > PLACED_FAR * PLACED_FAR || !Number.isFinite(this.feet.x))) this.physics.notePlaced();
    this.feet.set(x, y, z);
    this.vUp = 0;
    this.velocity.set(0, 0, 0);
    this.grounded = false;
    this.supported = false;
    this.ground = null;
    this.perchLeg = -1;
    this.held = carried;
    this.pose();
  }

  /**
   * Takes her out of the world while something else holds her (a ride, a
   * seat): nothing meets her, nothing carries or pushes her, and her own
   * collider is out of everybody else's way.
   */
  setEnabled(enabled: boolean): void {
    if (enabled && !this.enabled) this.physics.notePlaced();
    this.enabled = enabled;
    this.collider.setEnabled(enabled);
    if (!enabled) {
      this.ground = null;
      this.grounded = false;
      this.supported = false;
      this.perchLeg = -1;
    }
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  /**
   * One move: her walk ({@link velocity}) and her rise or fall ({@link vUp},
   * with gravity applied first), swept through the world by the controller.
   * Both are written back with what she actually moved.
   */
  move(dt: number, gravity = this.rules.gravity): void {
    if (!this.enabled || dt <= 0) return;
    this.held = false;
    this.pose();
    // Hopping off a narrow perch: the hop is the frame's move ({@link followPerch}).
    if (this.perchLeg >= 0) {
      this.followPerch(dt);
      return;
    }
    if (this.standingStill()) return;
    // **Her up as the move began, copied**: the sweep poses her at its end,
    // which rewrites {@link up} in place, and on the sphere the up where she
    // ends is not the up where she began. Read through the alias, `along`
    // came out as the move along a *different* up, her fall was cut to the
    // frame's mean instead of kept, and she fell at about half gravity while
    // walking (a hop down a 0.3 m ramp landed after 1.417 s against 1.033 s:
    // `test/collision/hopDownhill.test.ts`).
    const up = _moveUp.copy(this.up);
    this.controller.setUp(up);
    // Her walk laid onto the ground at its own speed: a walk is metres over
    // the ground, whichever way up leans.
    const speed = this.velocity.length();
    this.tangent.copy(this.velocity).addScaledVector(up, -this.velocity.dot(up));
    const laid = this.tangent.length();
    if (laid > 1e-9) this.tangent.multiplyScalar(speed / laid);
    // Gravity, integrated exactly: the rise is the frame's mean speed, so a
    // jump reaches the same height at any frame rate.
    const v0 = this.vUp;
    const v1 = v0 - gravity * dt;
    const rise = ((v0 + v1) / 2) * dt;
    this.ask.copy(this.tangent).multiplyScalar(dt).addScaledVector(up, rise);
    _start.copy(this.feet);
    // **A jump is not a step.** She steps up from the floor she stands on, as
    // a character does in most games; once she jumps she has left it, and a
    // step in the air would lift her by its height on top of her jump (one
    // frame went 0.38 → 0.95 m): her running jump landed her on 2.0 m tops
    // against a 1.28 m apex (`scripts/physics/jump-reach.mts`).
    const onFloor = this.grounded && v0 <= 0;
    // The same goes for her snap down onto the ground: it is for a body that
    // was held up by something, going down a stair or a slope — riding a
    // stair's noses down is held up, not stood on. Rapier snapped any move
    // that ended within reach of anything leaning up by a thousandth — a wall
    // stood on the planet's up does, to anybody beside it — and a hop beside a
    // box ended 0.5 m early, snapped down mid-fall
    // (`test/collision/radialFallBesideLean.test.ts`).
    const wasHeld = this.supported && v0 <= 0;
    this.controller.setMinSlopeSlideAngle(onFloor || wasHeld ? (this.rules.maxClimbDeg * Math.PI) / 180 : 0);
    let moved = this.sweep(_start);
    let along = moved.x * up.x + moved.y * up.y + moved.z * up.z;
    // Who met her walk head-on, for "in whose way" below.
    const inTheWay = laid > 1e-9 ? this.personAhead() : null;
    // **A rise the controller refused is asked again.** Its sweep sometimes
    // stops her against nothing: a body a skin over the planet's ball, 96 m
    // out, hopped and rose 1.7 mm of the 0.21 m asked (1 of 730 poses there,
    // `test/collision/radialFallBesideLean.test.ts`'s twin with no box at
    // 30 fps), and the hop was gone. If her own sweep straight up finds the
    // way clear further than the controller let her go, she goes that far.
    if (rise > 0 && along < rise - RISE_SHORT) {
      _walked.copy(this.feet);
      this.feet.copy(_start);
      this.pose();
      const clear = this.castAlong(up, rise, true);
      const reach = clear ? clear.time_of_impact : rise;
      let retaken = false;
      if (reach > along + RISE_SHORT) {
        // Up as far as is clear, then her walk from there; whatever the
        // refused sweep slid her along was against nothing too.
        _risen.copy(_start).addScaledVector(up, reach);
        this.ask.copy(this.tangent).multiplyScalar(dt);
        this.sweep(_risen);
        if (!this.overlapping()) {
          moved = _moved.subVectors(this.feet, _start);
          along = moved.x * up.x + moved.y * up.y + moved.z * up.z;
          retaken = true;
        }
      }
      if (!retaken) {
        this.feet.copy(_walked);
        this.pose();
      }
    }
    // **In the air, nothing steeper than she climbs lifts her.** The
    // controller slides her along whatever she meets, and mid-jump her rounded
    // bottom meeting a top's edge slid her up it, past her own rise: a running
    // jump landed on 1.7 m tops against a 1.28 m apex
    // (`scripts/physics/jump-reach.mts`), and every reptile-house enclosure
    // could be jumped into. On her feet the same slide is a slope she walks
    // up, and only up to her steepest; in the air the same limit, the one rule
    // a game character's controller keeps: a contact steeper than she climbs
    // never carries her higher than her jump does. She rises (or falls) as she
    // was, then goes along, sliding round what she meets, never up it.
    //
    // **And a lift is a landing only on ground under her.** Her rounded bottom
    // meeting a top's edge leans like a slope (the edge 0.22 m up her side is
    // 50° on), and kept that alone landed her 0.22 m over her apex (1.5 m
    // tops). A slope she lands on is under her middle; an edge she rides never
    // is — her middle over the top would be inside it.
    if (!onFloor && along > rise + AIR_LIFT && (this.liftedBySteepContact(up) || !this.landedOnSlope(up))) {
      this.ask.copy(up).multiplyScalar(rise);
      this.sweep(_start);
      this.walkFlat(_flat.copy(this.tangent).multiplyScalar(dt), up);
      moved = _moved.subVectors(this.feet, _start);
      along = moved.x * up.x + moved.y * up.y + moved.z * up.z;
    }
    const controllerGrounded = this.controller.computedGrounded();
    this.grounded = controllerGrounded;
    let ground = this.grounded ? this.groundHit() : null;
    let stepped = false;
    // **Held back on the floor: is it a step?** Only if the walk asked for
    // more than it got; the step is taken if it carries her further.
    const want = laid > 1e-9 ? speed * dt : 0;
    if (onFloor && this.rules.stepHeight > 0 && want > STEP_SHORT) {
      _dir.copy(this.tangent).normalize();
      const got = moved.x * _dir.x + moved.y * _dir.y + moved.z * _dir.z;
      if (got < want - STEP_SHORT) {
        _walked.copy(this.feet);
        const landed = this.stepUp(_start, _dir, want, up);
        const further = landed !== null && (this.feet.x - _start.x) * _dir.x + (this.feet.y - _start.y) * _dir.y + (this.feet.z - _start.z) * _dir.z > got + STEP_SHORT; // flat-ok: a 3-D displacement dotted with a direction (`got`'s own sum); no height in it
        if (landed && further) {
          stepped = true;
          moved = _moved.subVectors(this.feet, _start);
          along = moved.x * up.x + moved.y * up.y + moved.z * up.z;
          this.grounded = true;
          ground = this.groundHit();
        } else {
          this.feet.copy(_walked);
          this.pose();
        }
      }
    }
    // **Along what she walked into, not stopped by it** — for a body that
    // asks for it ({@link slideAssist}): see {@link slideAlong}.
    if (this.slideAssist && onFloor && !stepped && want > STEP_SHORT && this.slideAlong(up, want, dt, moved)) {
      moved = _moved.subVectors(this.feet, _start);
      along = moved.x * up.x + moved.y * up.y + moved.z * up.z;
      ground = this.grounded ? this.groundHit() : null;
    }
    // **Down onto the ground, not over it.** Off the floor she was on without
    // a step or a jump (a stair, a slope down), she goes down onto the ground
    // below within her snap. And the controller calls her grounded with the
    // ground up to 6 cm below her (its look-ahead), and will not move her
    // down from there: with its own snap gone, a hop landed 7 cm up and sank
    // 0.6 mm a frame, her fall reset every frame by "grounded"
    // (`test/collision/radialFallBesideLean.test.ts`, 120 fps), and a sprint
    // at 30 fps hung 2 cm over the floor. So a body it calls grounded is put
    // down onto what is under it too, as far as that look-ahead — never
    // further, so a hop beside a wall it calls ground is not cut short.
    //
    // Going down a stair her rounded bottom, wider than three treads, rides
    // the noses, and the nose she is rolling over is often the first thing
    // under her, leaning up to 60° — steeper than she stands on. Put down on
    // it she is held up, which is what walking down a stair is for a body her
    // shape; refused, she flew off a 0.3 m-riser stair at a walk. So off a
    // floor she is put down on anything that holds her up; landing, only on
    // ground she stands on.
    //
    // **On an edge with a floor under her within a step, she is on her
    // feet** — the ordinary ledge rule of a game character's footing. Rolling
    // over a nose she was "in the air", arms up, for a tenth of a second on
    // every tread (`scripts/physics/stairs-slopes.mts`: 12-47 frames on six
    // 0.3 m steps at a walk); the hotel's stairs are 0.32 m.
    let snapped = false;
    let onEdge = false;
    // Unless nothing will let her down — straddling a gap narrower than her
    // between two tops, nothing under her middle and nothing to slide off:
    // there she stands (else she hung there for good, unable to walk or jump).
    const offEdge = !wasHeld && !onFloor && !this.landedOnSlope(up) && !this.onEdgeUnderFoot(up) && !this.wedged(up);
    if (offEdge) this.grounded = false;
    // **Held up in the air, she slides off.** Not on her feet, not wedged,
    // and her fall refused: down the steepest way that is clear of what holds
    // her (off an edge, along a slot that tilts), gathering speed as a slide
    // does, never slower than {@link SLIDE_MIN_SPEED}. The controller left to
    // it slid her off a lip at a millimetre a frame and not along a slot at
    // all: she hung there, unable to walk or jump.
    //
    // **Straight down among them.** The way down she finds clear may be
    // straight down, and the controller can still refuse it: beside a
    // standing carriage's side where it tucks under (its face turned 2° past
    // upright, so a fall moves her off it), it met that face a dozen times a
    // frame, gave her none of her fall, and she hung 0.4 m over the ballast
    // for good — not on her feet, not wedged, nothing under her (seed 5's
    // Bluebell Halt, on its 14.5 m bend: check:solids-line, slots beyond
    // carriages 1 and 3). Down is a way off like any other.
    let sliding = false;
    if (offEdge && rise < 0 && along > rise * 0.5 && this.slideDrop > 0) {
      this.slideSpeed = Math.max(SLIDE_MIN_SPEED, this.slideSpeed + gravity * this.slideDrop * dt);
      this.ask.copy(this.slideDir).multiplyScalar(this.slideSpeed * dt);
      _walked.copy(this.feet);
      this.clearOfHolds(_walked);
      this.sweep(_walked);
      moved = _moved.subVectors(this.feet, _start);
      along = moved.x * up.x + moved.y * up.y + moved.z * up.z;
      sliding = true;
    }
    if (!sliding) this.slideSpeed = 0;
    if (!offEdge && !stepped && v0 <= 0 && this.rules.snap > 0 && (wasHeld || controllerGrounded) && !this.settled(ground)) {
      const hit = wasHeld ? this.snapDown(up, this.rules.snap, HELD_UP) : this.snapDown(up, GROUND_REACH, Math.cos((this.rules.maxClimbDeg * Math.PI) / 180));
      if (hit) {
        snapped = true;
        moved = _moved.subVectors(this.feet, _start);
        along = moved.x * up.x + moved.y * up.y + moved.z * up.z;
        ground = this.groundHit();
        const cosClimb = Math.cos((this.rules.maxClimbDeg * Math.PI) / 180);
        const leans = hit.normal1.x * up.x + hit.normal1.y * up.y + hit.normal1.z * up.z;
        this.grounded = leans >= cosClimb;
        if (!this.grounded && wasHeld) {
          if (this.floorUnderFeet(up, this.rules.stepHeight + GROUND_PROBE, cosClimb) !== null) {
            onEdge = true;
            this.grounded = true;
          }
        }
      }
    }
    // **Grounded is something under her.** The controller calls any contact
    // whose normal leans up by a thousandth "ground", and a wall stood on its
    // own up leans that far towards anyone further in than it is (up turns
    // with the planet): she was grounded against the park's edge every frame,
    // and jumped up its face. Her footing sweep never meets a wall's side.
    // And on it, not over it: within {@link GROUND_REACH}.
    if (this.grounded && !onEdge && !this.touching(ground)) this.grounded = false;
    // **And not on her way up.** Rising past a top's edge, her rounded bottom
    // rides the corner and her footing is within reach of it: she was
    // "landed" for three frames at 3.8 m/s upwards, and a run at a 1.0 m block
    // stopped steering there and came down short of it (check:solids clause
    // 3's control). A jump, a bounce or a jet pack's climb leaves the ground.
    if (v1 > 0) this.grounded = false;
    this.supported = this.grounded || snapped || (!offEdge && this.touchedFromBelow());
    // Keep what you moved, along up. Something under her that slowed a fall
    // (a steep side she slides down, the ground) sets her fall to what she
    // actually fell; a ceiling that stopped a rise ends it. A snap down onto
    // a stair below is more than she asked, and is not a fall: it never
    // speeds one up.
    let v = v1;
    if (v < 0 && along > rise + 1e-6) v = Math.min(0, along / dt);
    if (v > 0 && along < rise - 1e-6) v = Math.max(0, Math.min(v, along / dt));
    // On an edge she is on her feet, but nothing under her middle stops her
    // fall: rolling over a nose she goes on down; pressed against the side of
    // a block she walked off, she slides down it (zeroed, she hung on a 1.0 m
    // block's corner 0.6 m up, sinking half a millimetre a frame).
    if (this.grounded && !onEdge && v < 0) v = 0;
    this.vUp = v;
    // …and along the ground: walking into a wall stops her walk. A step
    // carries her onto the top's edge in one frame, further than she walked:
    // that is not speed she chose, so it never comes back as more walk.
    this.velocity.set(moved.x - up.x * along, moved.y - up.y * along, moved.z - up.z * along).multiplyScalar(1 / dt);
    if (stepped) {
      const walked = this.velocity.length();
      if (walked > speed) this.velocity.multiplyScalar(speed / walked);
    }
    this.ground = this.grounded && ground ? ground.collider : null;
    // **On the ground a skin over it, not down in that skin.** Standing still
    // at 120 fps the controller let her into the skin it keeps her clear by,
    // 0.6 mm on some frames and 0.1 mm back on others: from 1 cm over the
    // planet to 3 mm in a third of a second, and beside a box 2-3 mm into
    // the planet, put out a skin and more and dropped again, over and over —
    // she crept 2.6 cm in 3 s standing still, and how she crept decided
    // whether a hop beside the box went 9 mm off her twin's
    // (`test/collision/radialFallBesideLean.test.ts`). Put back up to her skin
    // here, after her walk and fall are written, so it is never speed.
    if (this.grounded && ground && !onEdge && v0 <= 0) this.restOnSkin(ground.collider, up);
    // **Never perched on an edge narrower than her foot.** Resting there —
    // held up, still, nothing she stands on under her footing — she goes to
    // the nearest place she does stand: see {@link leavePerch}.
    if (this.supported && this.vUp <= 0 && this.feet.distanceTo(_start) < PERCH_STILL && this.perchedOnNarrow(up)) this.leavePerch(up, dt);
    // **In whose way**: a person she walked into head-on that took most of
    // her walk, told to the world, so the one in the way can step aside
    // (`ParadeMember.stepAside`) — one rule for every walker.
    if (inTheWay && want > 1e-6) {
      _dir.copy(this.tangent).normalize();
      const got = moved.x * _dir.x + moved.y * _dir.y + moved.z * _dir.z;
      if (got < want * HELD_UP_SHARE) {
        this.physics.noteHeldUp(inTheWay, { x: this.feet.x, y: this.feet.y, z: this.feet.z, dirX: _dir.x, dirY: _dir.y, dirZ: _dir.z, radius: this.shape.radius });
      }
    }
    // **Nobody is stood on.** A person under her, one she stands on or is
    // coming down on, is told so the same way, and steps aside or makes room
    // like one she walked into. check:nav-frame on #998 (20 Dec 2026): her hop
    // back up a 1.2 m ledge at the castle's porch came down on her kitten,
    // waiting at the top where her line had gone over; on its back, between
    // the porch and a storey wall, she could neither walk nor hop off, and
    // nothing ever asked it to move.
    const under = this.personUnder();
    if (under) {
      // Across her walk if she is walking; standing, any way across up.
      _dir.copy(this.tangent);
      if (_dir.lengthSq() < 1e-12) _dir.set(1 - up.x * up.x, -up.x * up.y, -up.x * up.z);
      _dir.normalize();
      this.physics.noteHeldUp(under, { x: this.feet.x, y: this.feet.y, z: this.feet.z, dirX: _dir.x, dirY: _dir.y, dirZ: _dir.z, radius: this.shape.radius });
    }
  }

  /**
   * The person under her, if any: the one she stands on; in the air, one
   * holding her up from below (on its back or its shoulder, wedged against a
   * wall: the porch, the second time, at CI's pace); or the first thing
   * straight down within {@link UNDER_REACH}, when that is a person. People
   * are everyone that walks (`PEOPLE_GROUPS`): her pets, the crowd.
   */
  private personUnder(): RAPIER_NS.Collider | null {
    if (this.grounded) return this.ground && isPerson(this.ground) ? this.ground : null;
    const up = this.up;
    for (let i = 0; i < this.controller.numComputedCollisions(); i += 1) {
      const c = this.controller.computedCollision(i);
      const other = c?.collider;
      if (!c || !other || !isPerson(other)) continue;
      if (c.normal1.x * up.x + c.normal1.y * up.y + c.normal1.z * up.z > HELD_UP) return other;
    }
    const hit = this.physics.groundBelow(this.feet.x, this.feet.y, this.feet.z, UNDER_REACH, { people: true, exclude: this.collider });
    return hit && isPerson(hit.collider) ? hit.collider : null;
  }

  /**
   * **Along what she walked into, at close to her walk** — the forgiving
   * slide (Jim, 17 Dec 2026: *"more sliding collision… walking up the slide
   * shouldn't need such a precise direction inputting"*, and *"the player
   * should basically be a cylinder with low friction collision-wise"*).
   *
   * The controller already takes away only the part of her walk that goes
   * into a wall, on its own: against one flat wall it keeps exactly the rest
   * (`scripts/measure-forgiving-movement.mts`: 86% of her walk at 30°, 50%
   * at 60°). Two things it does not do, which this does:
   *
   * 1. **A crease is a way along, not a trap.** Where a wall meets the floor
   *    at a slant — the ginormous slide's chute, whose outer wall leans in
   *    over her on a banked bend — it clips her walk off the wall, then off
   *    the floor, then off the wall again, and loses most of it zig-zagging
   *    between the two: pushed 20° off the chute's line she crawled to
   *    under 1 m/s, stuck in its corner, where the crease runs on up the
   *    chute at 94% of her walk. Here she goes along the line where the two
   *    meet, `ground × wall`, which touches neither.
   * 2. **Along at nearly her walk, not at the projection's share of it.**
   *    Met {@link FULL_SLIDE_DEG} or more off head-on she goes along at her
   *    full walk; nearer head-on it falls off with the projection, scaled up
   *    by 1 / sin({@link FULL_SLIDE_DEG}), to nothing head-on. Walking straight
   *    at a wall still stops her.
   *
   * An inside corner (two walls, the way along one going into the other)
   * is left as the controller left it: she stops there, as she should. Her
   * way along is swept like any walk (`sweep`), so it is stopped by whatever
   * is in it and never ends inside anything. Returns whether it moved her.
   */
  private slideAlong(up: Vector3, want: number, dt: number, moved: { x: number; y: number; z: number }): boolean {
    const cosClimb = Math.cos((this.rules.maxClimbDeg * Math.PI) / 180);
    // What she stands on, as the sweep met it — the most upward face she can
    // stand on — or her up, met nothing of the kind.
    let groundLean = -Infinity;
    _slideGround.copy(up);
    let walls = 0;
    const count = this.controller.numComputedCollisions();
    for (let i = 0; i < count; i += 1) {
      const hit = this.controller.computedCollision(i);
      if (!hit) continue;
      // `normal1` points from what she met back at her.
      const n = hit.normal1;
      const lean = n.x * up.x + n.y * up.y + n.z * up.z;
      if (lean >= cosClimb) {
        if (lean > groundLean) {
          groundLean = lean;
          _slideGround.set(n.x, n.y, n.z);
        }
        continue;
      }
      if (lean < SLIDE_CEILING) continue;
      let same = false;
      for (let k = 0; k < walls && !same; k += 1) same = this.slideWalls[k]!.x * n.x + this.slideWalls[k]!.y * n.y + this.slideWalls[k]!.z * n.z > SLIDE_SAME_WALL;
      if (same || walls >= SLIDE_MAX_WALLS) continue;
      (this.slideWalls[walls] ??= new Vector3()).set(n.x, n.y, n.z);
      walls += 1;
    }
    if (walls === 0) return false;
    // Her walk as asked, on the floor she stands on.
    const g = _slideGround;
    const asked = this.walkIntent.lengthSq() > 1e-12;
    _slideWalk.copy(asked ? this.walkIntent : this.tangent);
    _slideWalk.addScaledVector(up, -_slideWalk.dot(up)).normalize();
    _slideWalk.addScaledVector(g, -_slideWalk.dot(g));
    if (_slideWalk.lengthSq() < 1e-9) return false;
    _slideWalk.normalize();
    // The wall she walked into most nearly head-on.
    let wall: Vector3 | null = null;
    let into = -SLIDE_INTO;
    for (let k = 0; k < walls; k += 1) {
      const w = this.slideWalls[k]!;
      const facing = _slideWalk.dot(w);
      if (facing < into) {
        into = facing;
        wall = w;
      }
    }
    if (!wall) return false;
    // Along the line where her floor and that wall meet, her way.
    _slideWay.crossVectors(g, wall);
    if (_slideWay.lengthSq() < 1e-9) return false;
    _slideWay.normalize();
    let share = _slideWay.dot(_slideWalk);
    if (share < 0) {
      _slideWay.negate();
      share = -share;
    }
    if (share < 1e-3) return false;
    // An inside corner: that way goes into another wall she met.
    for (let k = 0; k < walls; k += 1) {
      const w = this.slideWalls[k]!;
      if (w !== wall && _slideWay.dot(w) < -SLIDE_INTO) return false;
    }
    const reach = asked ? this.walkIntent.length() * dt : want;
    const target = reach * Math.min(1, share / Math.sin((FULL_SLIDE_DEG * Math.PI) / 180));
    const already = moved.x * _slideWay.x + moved.y * _slideWay.y + moved.z * _slideWay.z;
    const more = target - already;
    if (more < STEP_SHORT) return false;
    this.ask.copy(_slideWay).multiplyScalar(more);
    _walked.copy(this.feet);
    this.sweep(_walked);
    return true;
  }

  /** The person her last sweep met most nearly head-on along her walk, if any ({@link HELD_UP_FACING}). */
  private personAhead(): RAPIER_NS.Collider | null {
    const speed = this.tangent.length();
    if (speed < 1e-9) return null;
    let best: RAPIER_NS.Collider | null = null;
    let facing = HELD_UP_FACING;
    for (let i = 0; i < this.controller.numComputedCollisions(); i += 1) {
      const hit = this.controller.computedCollision(i);
      const other = hit?.collider;
      if (!hit || !other || !isPerson(other)) continue;
      // `normal1` points from what she met back at her: head-on, against her walk.
      const n = hit.normal1;
      const against = -(n.x * this.tangent.x + n.y * this.tangent.y + n.z * this.tangent.z) / speed;
      if (against > facing) {
        facing = against;
        best = other;
      }
    }
    return best;
  }

  /**
   * Her body lifted along `up` until it is a skin clear of `ground` again,
   * when it has sunk more than half that into it; never into anything over her.
   */
  private restOnSkin(ground: RAPIER_NS.Collider, up: Vector3): void {
    const skin = this.rules.skin;
    const contact = this.collider.contactCollider(ground, skin);
    if (!contact || contact.distance >= skin * SKIN_KEPT) return;
    // `normal1` points from her into the ground: how much of a lift along up opens the gap.
    const opens = -(contact.normal1.x * up.x + contact.normal1.y * up.y + contact.normal1.z * up.z);
    if (opens < 0.5) return;
    const lift = (skin - contact.distance) / opens;
    if (this.castAlong(up, lift) < lift - 1e-6) return;
    this.feet.addScaledVector(up, lift);
    this.pose();
  }

  /**
   * **Her step**, the way most games step a character up: from where she
   * stood (`from`, on the floor) her body goes up by her step, across by her
   * walk (`want` metres along `dir`), and down onto what is there, all along
   * the `up` her move began with (heights are compared along one up). It is a
   * step only if what she lands on is no more than her step above the floor
   * she stood on, measured where her body touches each, and she can stand on
   * it there. Her feet are left where it put her; returns what she stands on,
   * or `null` (her feet then somewhere along the way — the caller puts them
   * back).
   *
   * Her bottom is rounded, as wide as her step is tall, so landing on a
   * block's top a walk past its face rests her on its edge leaning more
   * steeply than she can stand on: she would slide back off it. Then she goes
   * on, straight at the edge, until it is under her within
   * {@link STEP_EDGE_LEAN} of the steepest slope she stands on — the most a
   * step ever carries her past her walk is her radius less that lean's reach
   * (0.18 m), much as the controller's own step nudged her up to 0.2 m.
   *
   * Straight at the edge, not on along her walk: met aslant (a garden wall's
   * coping, its edge 0.43 m to her side), the walk's way closes on the edge
   * at a slant, and it carried her 0.35 m past her walk in one frame — 0.61 m
   * with the walk, more than she can run (check:exits, her body on walks).
   */
  private stepUp(from: Vector3, dir: Vector3, want: number, up: Vector3): RAPIER_NS.ColliderShapeCastHit | null {
    const rules = this.rules;
    this.feet.copy(from);
    this.pose();
    // The floor she steps from, and the highest top she may step onto: along
    // up. Her footing's, or — on an edge, held by her rounded side with her
    // footing over nothing — her feet, over a floor within a step (a deck
    // bench's corner held her 0.1 m over the floor, grounded, and with no
    // footing she was never stepped up onto the bench: check:solids clause 9).
    //
    // **And a floor is under her feet, not beside her.** Pressed into a
    // balustrade, her footing met it at once, 0.75 m over her feet, and her
    // step measured from there walked her up onto its 0.9 m top and over it,
    // 5.44 m above the lobby (check:hotel, the gallery's east balustrade). What
    // she stands on is no higher over her feet than her rounded bottom meets
    // her steepest slope (0.22 m for her).
    const cosClimb = Math.cos((rules.maxClimbDeg * Math.PI) / 180);
    const feetAt = from.x * up.x + from.y * up.y + from.z * up.z;
    const under = this.groundHit();
    const met = under ? under.witness1.x * up.x + under.witness1.y * up.y + under.witness1.z * up.z : null;
    const underFeet = met !== null && met <= feetAt + this.shape.radius * (1 - cosClimb) + rules.skin;
    // **Held up off the floor by an edge up her side, she steps from where she
    // is held** — her feet, never the floor further down. Dropped beside a
    // standing carriage on the far side from the platform, the slot between
    // its side and the railway fence (1.135 m) is narrower than she is: she
    // came to rest on the fence rail's inner edge 0.41 m off the ballast,
    // pressed into the carriage, and stepped from the ballast the rail's
    // 0.67 m was past her step — she could not walk a centimetre either way,
    // and the train, which waits for anyone beside it, waited for good
    // (check:solids-line, #895, seed 5, Sunny Side). Stepped from her feet,
    // the rail is 0.26 m up and she walks out over it. On the floor her feet
    // are the floor, so a balustrade met beside her is still measured from
    // the floor she stands on (check:hotel, the gallery's east balustrade).
    const held = !underFeet && met !== null && met > feetAt;
    // **And never from higher than her feet.** Her rounded bottom meets a
    // slope up her side, not under her: stepping off the railway's ballast,
    // its 33-degree side met her 0.08 m over her feet, and her step measured
    // from there took her 0.65 m up onto the fence rail, past her 0.62 m
    // (check:walk-reach, seed 5, the station at (69.8, 3.8), 12 fps). A
    // footing under her feet counts from where it meets her, or from her feet
    // when that is higher, the same as one holding her up by her side.
    //
    // **Held by an edge her footing misses, the same: from her feet.** Her
    // footing is slimmer than she is, so an edge far enough up her rounded side
    // is out of its reach, and her step was measured from the floor 0.28 m
    // below her: a garden wall coming out of a slope, 0.36 m over her feet and
    // 0.64 m over that floor, held her for good at a walk on one frame clock in
    // six, 2 cm further off it than the walks that stepped up (check:solids
    // clause 9, seed 5, the wall at (-45.2, 14.4)). There must still be a floor
    // under her within a step: over a drop she is not stood, and does not step.
    const below = underFeet || held ? feetAt : this.floorUnderFeet(up, rules.stepHeight + GROUND_PROBE, cosClimb);
    if (below === null) return null;
    const floor = underFeet ? Math.min(met, feetAt) : feetAt;
    const highest = floor + rules.stepHeight + STEP_MARGIN;
    // Up: until her feet clear the highest top she may step onto, by a skin.
    const lift = highest + rules.skin - feetAt;
    if (lift <= 0) return null;
    const rose = this.castAlong(up, lift);
    this.feet.addScaledVector(up, rose);
    this.pose();
    _raised.copy(this.feet);
    // Across, as far as she walked.
    const across = this.castAlong(dir, want);
    this.feet.addScaledVector(dir, across);
    this.pose();
    // Down, onto what is there.
    let hit = this.stepDown(up, rose + GROUND_PROBE);
    if (!hit) return null;
    if (!this.below(hit, highest, up)) return null;
    const cosStand = Math.cos(((rules.maxClimbDeg - STEP_EDGE_LEAN / 2) * Math.PI) / 180);
    if (hit.normal1.x * up.x + hit.normal1.y * up.y + hit.normal1.z * up.z < cosStand) {
      // On the edge too steeply: on across until the edge is under her
      // leaning no more than she can stand on.
      const reach = this.shape.radius * Math.sin(((rules.maxClimbDeg - STEP_EDGE_LEAN) * Math.PI) / 180);
      const w = hit.witness1;
      let dx = w.x - this.feet.x;
      let dy = w.y - this.feet.y; // flat-ok: one component of the 3-D vector from her feet to the witness point, whose part along her up is taken off next
      let dz = w.z - this.feet.z;
      const dUp = dx * up.x + dy * up.y + dz * up.z;
      dx -= up.x * dUp;
      dy -= up.y * dUp;
      dz -= up.z * dUp;
      const off = Math.hypot(dx, dy, dz);
      // Ahead of her, or it is no edge her walk rode onto.
      if (dx * dir.x + dy * dir.y + dz * dir.z <= 0) return null;
      const more = off - reach;
      if (more <= 0 || more > this.shape.radius) return null;
      _atEdge.set(dx / off, dy / off, dz / off);
      const went = this.castAlong(_atEdge, more);
      if (went < more - STEP_SHORT) return null;
      this.feet.addScaledVector(_atEdge, went);
      this.pose();
      hit = this.stepDown(up, rose + GROUND_PROBE);
      if (!hit || !this.below(hit, highest, up)) return null;
      // Nudged, what she lands on need only be no steeper than she stands on:
      // the nudge aims at a sharp corner, and a rounded one (a log pile's
      // faceted hull) met her 49.5° on, refused at 120 fps against 47.5° and
      // taken at 30 and 60 (check:solids clause 9, the woodpile).
      if (hit.normal1.x * up.x + hit.normal1.y * up.y + hit.normal1.z * up.z < Math.cos((rules.maxClimbDeg * Math.PI) / 180)) return null;
    }
    // **An edge is not a ledge** (`measuredTop.ts`'s FOOT_HALF_WIDTH: a fence's
    // rail — she hops it, she does not climb it, Jim 19 Oct). Her step never
    // puts her on a top narrower than her foot. The railway fence stood 4-5 cm
    // over her step from the ground, and that margin was all that held her:
    // off the 0.1 m ballast bed beside it, on the bed or still held up by its
    // side, the rail was in her step and she walked up onto it and over
    // (check:solids clause 9, seed 5, six faces at 30 and 60 fps). Unless it is
    // what already holds her: rested on a rail's inner edge in the slot
    // between a carriage and the fence, she steps out over it (#895).
    if (hit.collider !== under?.collider && narrowTopped(hit.collider, up)) return null;
    // Down onto it, a skin clear, where the controller would rest her.
    this.feet.addScaledVector(_stepDown, hit.time_of_impact);
    this.pose();
    return this.overlapping() ? null : hit;
  }

  /**
   * **Her step's way down**, `drop` metres along `up`: straight down — or, if
   * that meets a wall she was walking against (a face within
   * {@link STEP_DOWN_WALL_DEG} of upright that the way down closes on,
   * {@link againstFace}), down along the wall's face instead, and on down. What she meets, the way down
   * left in {@link _stepDown}.
   *
   * A wall a hair off her up stops a body straight down it as she passes:
   * stood against the engine's back in the gap behind it, her up the
   * planet's and the train's up its track's, its face leaned 0.6° off hers,
   * and every step she tried came down on the engine's face 2 cm short of the
   * floor — she was stopped dead there for good (#891, check:solids clause 13:
   * walking off carriage 1 onto the platform).
   */
  private stepDown(up: Vector3, drop: number): RAPIER_NS.ColliderShapeCastHit | null {
    _stepDown.copy(up).negate();
    const hit = this.castAlong(_stepDown, drop, true);
    if (!hit) return null;
    const n = hit.normal1;
    const nUp = n.x * up.x + n.y * up.y + n.z * up.z;
    const into = n.x * _stepDown.x + n.y * _stepDown.y + n.z * _stepDown.z;
    if (Math.abs(nUp) > Math.sin((STEP_DOWN_WALL_DEG * Math.PI) / 180) || into >= 0 || !this.againstFace(hit)) return hit;
    _stepDown.set(_stepDown.x - n.x * into, _stepDown.y - n.y * into, _stepDown.z - n.z * into).normalize();
    // As far down her up as asked, along the wall.
    const down = -(_stepDown.x * up.x + _stepDown.y * up.y + _stepDown.z * up.z);
    return this.castAlong(_stepDown, drop / Math.max(down, 0.5), true);
  }

  /**
   * Is she on `ground` (her footing's sweep down), not over it? Her footing is
   * slimmer than she is, so on a top's edge, held by her rounded bottom, it is
   * further off than her skin: 2.9 cm with the edge leaning 45°.
   */
  private touching(ground: RAPIER_NS.ColliderShapeCastHit | null): ground is RAPIER_NS.ColliderShapeCastHit {
    return ground !== null && ground.time_of_impact <= GROUND_REACH;
  }

  /**
   * **Standing still on her feet, she stays put**: on the ground last frame,
   * asked for no walk and no rise, and still resting on a floor she stands on
   * a skin under her — then there is no move to make, and none is made. Swept
   * anyway, the controller settled her weight against the floor a few
   * micrometres a frame, along it wherever it is not quite square to her up
   * (a flat floor out in the park, off the point where it touches the
   * planet's curve): she crept 0.8 mm/s across the ball pit's floor, and every
   * frame her collider was written the engine woke every ball
   * touching her, for as long as she stood there. Her collider is not written
   * at all on such a frame ({@link pose}).
   */
  private standingStill(): boolean {
    if (!this.grounded || this.vUp > 0) return false;
    const up = this.up;
    const v = this.velocity;
    const along = v.x * up.x + v.y * up.y + v.z * up.z;
    if (v.lengthSq() - along * along > 1e-18) return false;
    const ground = this.groundHit();
    if (ground === null || !this.settled(ground)) return false;
    // At rest on a top narrower than her foot (a bush's stem) is no floor to
    // stay on: the move goes ahead, and ends by hopping her off ({@link leavePerch}).
    if (narrowTopped(ground.collider, up)) return false;
    const n = ground.normal1;
    if (n.x * up.x + n.y * up.y + n.z * up.z < Math.cos((this.rules.maxClimbDeg * Math.PI) / 180)) return false;
    this.vUp = 0;
    this.velocity.set(0, 0, 0);
    this.ground = ground.collider;
    return true;
  }

  /** Is she resting on `ground` a skin over it, as the controller leaves her: nothing to put down? */
  private settled(ground: RAPIER_NS.ColliderShapeCastHit | null): boolean {
    return ground !== null && ground.time_of_impact <= this.rules.skin * SETTLED_SKINS;
  }

  /**
   * **Down onto the ground**, the way most games keep a character on a
   * slope or a stair going down: her body swept down along `up`, no further
   * than `reach`, onto something whose face where she meets it leans up by at
   * least `minUp` (the cosine of its slope), and left a skin over it. Her
   * feet stay where they were if there is no such thing. Returns what her
   * body met.
   */
  private snapDown(up: Vector3, reach: number, minUp: number): RAPIER_NS.ColliderShapeCastHit | null {
    _snapFrom.copy(this.feet);
    _snapWay.copy(up).negate();
    let left = reach;
    for (let go = 0; go < SNAP_GOES && left > 0; go += 1) {
      const hit = this.castAlong(_snapWay, left, true);
      if (!hit) break;
      this.feet.addScaledVector(_snapWay, hit.time_of_impact);
      this.pose();
      left -= hit.time_of_impact;
      const lean = this.leanOf(hit.normal1, up);
      if (lean >= minUp) {
        // By how deep she is, not whether: the engine's yes or no calls her in
        // a wall's side a centimetre off (`test/collision/downBesideWall`).
        if (!this.overlapping() || this.overlapDepth() < SNAP_TOUCH) return hit;
        break;
      }
      // **A wall's side is not what is under her.** Pressed to a rail or a
      // wall, the least bit of lean to her up (up turns with the planet) has it
      // met before the ground is: refused for it, she left the stairs at a run
      // with her shoulder to their rail, and the stairs fell away under her
      // until she was over it (the Rollercoaster's, 31 Dec 2026). So she is
      // stood a hair off it, and goes on down along it.
      this.clearOfSide(hit.normal1, up);
      _snapWay.copy(up).negate();
      if (lean > 0) _snapWay.addScaledVector(_snapOff.set(hit.normal1.x, hit.normal1.y, hit.normal1.z), lean).normalize();
    }
    this.feet.copy(_snapFrom);
    this.pose();
    return null;
  }

  /** How far a face with this normal leans along `up`: 1 a floor, 0 a wall's side. */
  private leanOf(normal: { readonly x: number; readonly y: number; readonly z: number }, up: Vector3): number {
    return normal.x * up.x + normal.y * up.y + normal.z * up.z;
  }

  /** Stands her {@link OFF_WALL} off a wall's side, level, as far as there is room to. */
  private clearOfSide(normal: { readonly x: number; readonly y: number; readonly z: number }, up: Vector3): void {
    _snapOff.set(normal.x, normal.y, normal.z);
    _snapOff.addScaledVector(up, -_snapOff.dot(up));
    if (_snapOff.lengthSq() < 1e-6) return;
    _snapOff.normalize();
    this.feet.addScaledVector(_snapOff, this.castAlong(_snapOff, OFF_WALL));
    this.pose();
  }

  /**
   * Is her body, where it stands now, inside anything? Asked of a place her
   * own sweeps put her ({@link stepUp}, {@link snapDown}): a sweep that
   * misses what it should meet (Rapier's sweeps of her body down onto the
   * planet's ball do, now and then) must not leave her in it.
   */
  private overlapping(): boolean {
    return this.physics.world.intersectionWithShape(this.centre, this.rotation, this.capsule, this.R.QueryFilterFlags.EXCLUDE_SENSORS, ASK, this.collider) !== null;
  }

  /** Is the point her body touches `hit` at no higher, along up, than `highest`? */
  private below(hit: RAPIER_NS.ColliderShapeCastHit, highest: number, up: Vector3): boolean {
    const w = hit.witness1;
    return w.x * up.x + w.y * up.y + w.z * up.z <= highest;
  }

  /**
   * Her body swept from where it is along the unit `direction`, no further
   * than `distance`, stopping a skin short of anything: how far it got, or
   * with `hit`, what it met (`null` for nothing).
   */
  private castAlong(direction: Vector3, distance: number, hit?: false, groups?: number): number;
  private castAlong(direction: Vector3, distance: number, hit: true, groups?: number): RAPIER_NS.ColliderShapeCastHit | null;
  private castAlong(direction: Vector3, distance: number, hit = false, groups = ASK): number | RAPIER_NS.ColliderShapeCastHit | null {
    const found = this.physics.world.castShape(
      this.centre,
      this.rotation,
      direction,
      this.capsule,
      this.rules.skin,
      distance,
      false,
      this.R.QueryFilterFlags.EXCLUDE_SENSORS,
      groups,
      this.collider,
    );
    if (hit) return found;
    return found ? found.time_of_impact : distance;
  }

  /**
   * Did the controller's last sweep meet something that leans up but is
   * steeper than she climbs — a top's edge on her rounded side, a steep face?
   */
  private liftedBySteepContact(up: Vector3): boolean {
    const cosClimb = Math.cos((this.rules.maxClimbDeg * Math.PI) / 180);
    for (let i = 0; i < this.controller.numComputedCollisions(); i += 1) {
      const hit = this.controller.computedCollision(i);
      if (!hit) continue;
      const n = hit.normal1;
      const leans = n.x * up.x + n.y * up.y + n.z * up.z;
      if (leans > 0 && leans < cosClimb) return true;
    }
    return false;
  }

  /**
   * Is there ground she stands on straight under her middle, as close as a
   * slope she stands on is under a body her shape resting on it? A slope θ is
   * `r (1/cos θ − 1)` under her feet there.
   */
  private landedOnSlope(up: Vector3): boolean {
    const cosClimb = Math.cos((this.rules.maxClimbDeg * Math.PI) / 180);
    return this.floorUnderFeet(up, this.shape.radius * (1 / cosClimb - 1) + GROUND_PROBE, cosClimb) !== null;
  }

  /**
   * Is the edge she meets near enough her middle to stand on — under her
   * foot, {@link EDGE_FOOTING_DEG} or less round her bottom from straight
   * down? A ledge a few centimetres past her middle is stood on, as in any
   * game; one up her side (50° on, 0.22 m up) is slid off, not landed on.
   */
  private onEdgeUnderFoot(up: Vector3): boolean {
    const hit = this.groundHit();
    if (!hit) return false;
    const n = hit.normal1;
    return n.x * up.x + n.y * up.y + n.z * up.z >= Math.cos((EDGE_FOOTING_DEG * Math.PI) / 180);
  }

  /**
   * Is she wedged — held up by what touches her so that **no way down is
   * open**: straddling a gap between two tops, or on an edge with a wall
   * beyond it? Asks for the steepest way down that slides clear of
   * everything touching her — straight down, down along one thing's face
   * (off an edge), or down along the line where two meet (along a slot
   * between an edge and a wall); none dropping more than
   * {@link WEDGE_TOLERANCE_DEG} and she is wedged. Otherwise that way is kept
   * in `slideDir` (and how steep it is, in `slideDrop`), and she is not
   * standing but sliding. Asked of what touches her within a few skins; a
   * ceiling is not asked.
   */
  private wedged(up: Vector3): boolean {
    let count = 0;
    const normals = this.wedgeNormals;
    this.physics.world.intersectionsWithShape(
      this.centre,
      this.rotation,
      (this.reachShape ??= new this.R.Capsule(this.capsule.halfHeight, this.shape.radius + this.rules.skin * 3)),
      (other) => {
        const contact = this.collider.contactCollider(other, this.rules.skin * 3);
        if (!contact) return true;
        // `normal1` points out of her towards the other: it pushes her the other way.
        const n = (normals[count] ??= new Vector3()).set(-contact.normal1.x, -contact.normal1.y, -contact.normal1.z);
        if (n.dot(up) < -HELD_UP) return true;
        count += 1;
        return count < WEDGE_MAX_CONTACTS;
      },
      this.R.QueryFilterFlags.EXCLUDE_SENSORS,
      ASK,
      this.collider,
    );
    let best = -1;
    const clear = (d: Vector3): boolean => {
      for (let k = 0; k < count; k += 1) if (d.dot(normals[k]!) < -WEDGE_CLEAR) return false;
      return true;
    };
    const consider = (d: Vector3): void => {
      const drop = -d.dot(up);
      if (drop > best && clear(d)) {
        best = drop;
        this.slideDir.copy(d);
      }
    };
    _way.copy(up).negate();
    consider(_way);
    for (let i = 0; i < count && best < 0.999; i += 1) {
      const a = normals[i]!;
      // Down along a's face.
      _way.copy(up).negate().addScaledVector(a, a.dot(up));
      if (_way.lengthSq() > 1e-9) consider(_way.normalize());
      for (let j = i + 1; j < count; j += 1) {
        // Down along the line where a and b meet.
        _way.crossVectors(a, normals[j]!);
        if (_way.lengthSq() < 1e-9) continue;
        _way.normalize();
        if (_way.dot(up) > 0) _way.negate();
        consider(_way);
      }
    }
    this.slideDrop = best;
    this.wedgeCount = count;
    return best < Math.sin((WEDGE_TOLERANCE_DEG * Math.PI) / 180);
  }

  /**
   * **Is she perched on a narrow top's edge** — held up by a solid whose top
   * is narrower than her foot ({@link narrowTopped}: a fence's rail), with
   * nothing she stands on under her footing? An edge is not a ledge (Jim, 19
   * Oct 2026: she hops a fence rail, she does not climb it), so this is never
   * somewhere she rests.
   */
  private perchedOnNarrow(up: Vector3): boolean {
    const cosClimb = Math.cos((this.rules.maxClimbDeg * Math.PI) / 180);
    const footing = this.groundHit();
    if (footing && footing.normal1.x * up.x + footing.normal1.y * up.y + footing.normal1.z * up.z >= cosClimb && !narrowTopped(footing.collider, up)) return false;
    let perched = false;
    this.physics.world.intersectionsWithShape(
      this.centre,
      this.rotation,
      (this.reachShape ??= new this.R.Capsule(this.capsule.halfHeight, this.shape.radius + this.rules.skin * 3)),
      (other) => {
        if (isPerson(other)) return true;
        const contact = this.collider.contactCollider(other, this.rules.skin * 3);
        if (!contact) return true;
        // `normal1` points out of her towards the other: it holds her up when it points down.
        const holds = -(contact.normal1.x * up.x + contact.normal1.y * up.y + contact.normal1.z * up.z);
        if (holds > HELD_UP && narrowTopped(other, up)) perched = true;
        return !perched;
      },
      this.R.QueryFilterFlags.EXCLUDE_SENSORS,
      ASK,
      this.collider,
    );
    return perched;
  }

  /** Is there a floor she stands on, not narrow, straight under her middle and as near as a {@link PERCH_FLOOR_DEG} slope puts it? */
  private floorUnderMiddle(up: Vector3): boolean {
    const cosClimb = Math.cos((this.rules.maxClimbDeg * Math.PI) / 180);
    const reach = this.shape.radius * (1 / Math.cos((PERCH_FLOOR_DEG * Math.PI) / 180) - 1) + GROUND_PROBE;
    _snapFrom.copy(this.feet).addScaledVector(up, this.rules.skin);
    const ray = (this._ray ??= new this.R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }));
    ray.origin = { x: _snapFrom.x, y: _snapFrom.y, z: _snapFrom.z };
    ray.dir = { x: -up.x, y: -up.y, z: -up.z };
    const hit = this.physics.world.castRayAndGetNormal(ray, reach + this.rules.skin, true, this.R.QueryFilterFlags.EXCLUDE_SENSORS, ASK, this.collider);
    return hit !== null && hit.normal.x * up.x + hit.normal.y * up.y + hit.normal.z * up.z >= cosClimb && !narrowTopped(hit.collider, up);
  }

  /**
   * **Off a narrow perch, to the nearest place she stands** — the squeeze-trap
   * rule (Jim, 5 Dec 2026: traps between two solids are fixed in the engine,
   * which always resolves her to a free spot). Up by no more than her step,
   * across, and down onto a floor she stands on that is not itself narrow
   * and no higher than where she was held:
   * every leg swept with her own body, so never through anything, and never
   * anywhere a hop would not take her. Of every bearing, the landing nearest
   * her feet. Nowhere within two of her widths, she stays.
   *
   * Dropped beside a standing carriage on seed 5's bends, the slot between
   * its side and the railway fence (1.05-1.15 m) is narrower than she is: she
   * came to rest on the rail's inner edge 0.3-0.4 m up, pressed into the
   * carriage, and no walk took her anywhere — a fence post taller than the
   * rail in the way of the step out over it, and along the slot the
   * controller met the rail and the carriage in turn and gave her nothing
   * (check:solids-line, Bluebell Halt and Sunny Side).
   *
   * **Hopped, not put there**: the way found, she goes along it over the
   * frames that follow ({@link followPerch}), at {@link PERCH_HOP_SPEED}. Put
   * at its end in one go, she was thrown 1.1-1.37 m in a single frame — out of
   * the slot between a standing train and the railway fence on seed 5's
   * northern bend, back over the rail she was pressed against (check:exits,
   * her body on walks: 7 walk-outs, the longest 1.35 m in one frame against
   * the 0.52 m a sprint can) — a jump any child would see.
   */
  private leavePerch(up: Vector3, dt: number): boolean {
    const rules = this.rules;
    const cosClimb = Math.cos((rules.maxClimbDeg * Math.PI) / 180);
    _perchFrom.copy(this.feet);
    const lift = this.castAlong(up, rules.stepHeight + rules.skin);
    _perchRaised.copy(this.feet).addScaledVector(up, lift);
    // Two directions square to her up, to turn the bearings in.
    _perchSide.set(1, 0, 0).addScaledVector(up, -up.x); // flat-ok: any direction off her up, made square to it
    if (_perchSide.lengthSq() < 1e-6) _perchSide.set(0, 0, 1).addScaledVector(up, -up.z);
    _perchSide.normalize();
    const reach = this.shape.radius * 2 + 0.2;
    const drop = lift + rules.stepHeight + GROUND_PROBE;
    let best = Infinity;
    for (let k = 0; k < PERCH_BEARINGS; k += 1) {
      const angle = (2 * Math.PI * k) / PERCH_BEARINGS;
      _perchAcross.copy(_perchSide).applyAxisAngle(up, angle);
      this.feet.copy(_perchRaised);
      this.pose();
      const clear = this.castAlong(_perchAcross, reach);
      for (let d = PERCH_STEP; d <= clear && d < best; d += PERCH_STEP) {
        this.feet.copy(_perchRaised).addScaledVector(_perchAcross, d);
        this.pose();
        const hit = this.castAlong(_down.copy(up).negate(), drop, true);
        if (!hit) continue;
        if (hit.normal1.x * up.x + hit.normal1.y * up.y + hit.normal1.z * up.z < cosClimb || narrowTopped(hit.collider, up)) continue;
        this.feet.addScaledVector(_down, hit.time_of_impact);
        this.pose();
        if (this.overlapping()) continue;
        // And stood there, not perched again: a floor straight under her
        // middle, not narrow, as near as a {@link PERCH_FLOOR_DEG} slope's.
        // Her sweep met a fence post's rim and reported its flat top, and
        // she was put on the rim with the rail under her middle.
        if (!this.floorUnderMiddle(up)) continue;
        // Off it, never up onto something: a fence post beside the rail is
        // a top she stands on, 0.5 m over where she was held.
        if ((this.feet.x - _perchFrom.x) * up.x + (this.feet.y - _perchFrom.y) * up.y + (this.feet.z - _perchFrom.z) * up.z > PERCH_RISE) continue; // flat-ok: a 3-D displacement dotted with her up
        const far = this.feet.distanceTo(_perchFrom);
        if (far < best) {
          best = far;
          _perchBest.copy(this.feet);
          _perchOver.copy(_perchRaised).addScaledVector(_perchAcross, d);
        }
        break;
      }
    }
    this.feet.copy(_perchFrom);
    this.pose();
    if (!Number.isFinite(best)) return false;
    this.perchPath[0]!.copy(_perchRaised);
    this.perchPath[1]!.copy(_perchOver);
    this.perchPath[2]!.copy(_perchBest);
    this.perchLeg = 0;
    this.grounded = false;
    this.supported = false;
    this.vUp = 0;
    this.ground = null;
    this.followPerch(dt);
    return true;
  }

  /**
   * **One frame of her hop off a narrow perch** ({@link leavePerch}): on along
   * the way it found — up, across, down — at {@link PERCH_HOP_SPEED}, every
   * leg swept with her own body. Anything come into the way since (a pet, a
   * carriage pulling out) ends the hop where it stops her, and from there she
   * falls like anybody in the air; the way down stopped by the floor is her
   * landing, on her feet.
   */
  private followPerch(dt: number): void {
    let left = PERCH_HOP_SPEED * dt;
    this.velocity.set(0, 0, 0);
    this.vUp = 0;
    while (this.perchLeg >= 0 && this.perchLeg < PERCH_LEGS && left > 1e-9) {
      _perchWay.subVectors(this.perchPath[this.perchLeg]!, this.feet);
      const far = _perchWay.length();
      if (far < 1e-6) {
        this.perchLeg += 1;
        continue;
      }
      _perchWay.divideScalar(far);
      const go = Math.min(far, left);
      const went = this.castAlong(_perchWay, go);
      this.feet.addScaledVector(_perchWay, went);
      this.pose();
      left -= went;
      if (went >= far - 1e-4) this.perchLeg += 1;
      else if (went < go - 1e-4) this.perchLeg = this.perchLeg === PERCH_LEGS - 1 ? PERCH_LEGS : -1;
    }
    if (this.perchLeg < PERCH_LEGS) return;
    this.perchLeg = -1;
    this.grounded = true;
    this.supported = true;
    this.ground = this.groundHit()?.collider ?? null;
  }

  /**
   * Is `hit` the face of something her walk's sweep was against — the same
   * thing, met the same way ({@link STEP_DOWN_SAME_FACE_DEG})? Only such a
   * face is one her step comes down along: a top's edge met on her side as she
   * comes down is not, or she was carried down round it onto a 0.2 m wall top
   * (check:solids, the suite: 590 places on its walls, its toilet's privacy
   * roof reached).
   */
  private againstFace(hit: RAPIER_NS.ColliderShapeCastHit): boolean {
    const same = Math.cos((STEP_DOWN_SAME_FACE_DEG * Math.PI) / 180);
    const n = hit.normal1;
    for (let i = 0; i < this.controller.numComputedCollisions(); i += 1) {
      const met = this.controller.computedCollision(i);
      if (!met || met.collider?.handle !== hit.collider.handle) continue;
      const m = met.normal1;
      if (m.x * n.x + m.y * n.y + m.z * n.z >= same) return true;
    }
    return false;
  }

  /**
   * `from` moved {@link SLIDE_CLEAR} off what holds her ({@link wedged}'s
   * contacts), where that way is clear. Resting exactly her skin off an edge,
   * the controller meets it at once going any way but away from it — along
   * it too — and a slide off it went nowhere: she hung on a carriage's rim,
   * 44° round her bottom, in the air for good, and could not jump again
   * (#891, check:solids clause 13, jumping on carriage 2). A fifth of a
   * millimetre off, the same slide goes all the way.
   */
  private clearOfHolds(from: Vector3): void {
    _away.set(0, 0, 0);
    for (let k = 0; k < this.wedgeCount; k += 1) _away.add(this.wedgeNormals[k]!);
    if (_away.lengthSq() < 1e-12) return;
    _away.normalize();
    this.feet.copy(from);
    this.pose();
    const went = this.castAlong(_away, SLIDE_CLEAR);
    from.addScaledVector(_away, went);
  }

  /**
   * Her feet moved `by` (across up), swept with her own body, and **never
   * lifted**: what she meets stops her, and what is left of the move slides
   * along it, flat. Changes `by`.
   */
  private walkFlat(by: Vector3, up: Vector3): void {
    for (let i = 0; i < 3; i += 1) {
      const length = by.length();
      if (length < 1e-6) return;
      _flatDir.copy(by).divideScalar(length);
      const hit = this.castAlong(_flatDir, length, true);
      const went = hit ? Math.max(0, hit.time_of_impact) : length;
      this.feet.addScaledVector(_flatDir, went);
      this.pose();
      if (!hit) return;
      by.copy(_flatDir).multiplyScalar(length - went);
      // What is left, along what she met: its face laid flat, never up it.
      _flatNormal.set(hit.normal1.x, hit.normal1.y, hit.normal1.z);
      _flatNormal.addScaledVector(up, -_flatNormal.dot(up));
      const flat = _flatNormal.length();
      if (flat < 1e-6) return;
      _flatNormal.divideScalar(flat);
      const into = by.dot(_flatNormal);
      if (into < 0) by.addScaledVector(_flatNormal, -into);
    }
  }

  /**
   * Her move ({@link ask}) swept from her feet at `from`, applied: her feet
   * and capsule are where it took her. Returns what she moved.
   */
  private sweep(from: Vector3): { x: number; y: number; z: number } {
    this.sweepOnce(from);
    // **A sweep never leaves her inside something she was clear of.** The
    // controller's sweep now and then misses what is in front of her when
    // she starts it a skin off something else as well — her feet a skin over
    // the ground and her side a skin off a wall she has been sliding along —
    // and the whole move went through: on seed 4 she walked downhill into a
    // castle tower's foot, slid a step along it, and the next step carried her
    // 0.92 m into it, 0.82 m deep (`test/procgen/invariants.ts`, "every castle
    // corner turret is solid"). The same move from a pose a tenth of a
    // millimetre away stops her, so it is no shape's fault; asked straight,
    // the world's own sweep meets the tower at once. So she is never left
    // there: the move is walked again in short sweeps from where it began,
    // each kept only if it leaves her clear, and she stops where one does not.
    if (this.overlapDepth() > SWEPT_INTO) {
      _sweptTo.copy(this.feet);
      this.feet.copy(from);
      this.pose();
      if (this.overlapDepth() > SWEPT_INTO) {
        // In it before she moved (something moved into her): not the sweep's doing.
        this.feet.copy(_sweptTo);
        this.pose();
      } else {
        _sweepAsk.copy(this.ask);
        this.ask.multiplyScalar(1 / SWEEP_RETRIES);
        for (let i = 0; i < SWEEP_RETRIES; i += 1) {
          _sweptFrom.copy(this.feet);
          this.sweepOnce(_sweptFrom);
          if (this.overlapDepth() > SWEPT_INTO) {
            this.feet.copy(_sweptFrom);
            this.pose();
            break;
          }
        }
        this.ask.copy(_sweepAsk);
      }
    }
    return _moved.subVectors(this.feet, from);
  }

  /** The controller's sweep of {@link ask} from feet at `from`, applied. */
  private sweepOnce(from: Vector3): void {
    this.feet.copy(from);
    this.pose();
    this.controller.computeColliderMovement(this.collider, this.ask, this.R.QueryFilterFlags.EXCLUDE_SENSORS, ASK);
    const m = this.controller.computedMovement();
    this.feet.x += m.x;
    this.feet.y += m.y;
    this.feet.z += m.z;
    this.pose();
  }

  /** How deep her body, where it stands now, is in the deepest thing it is in: 0 for nothing. */
  private overlapDepth(): number {
    const world = this.physics.world;
    if (world.intersectionWithShape(this.centre, this.rotation, this.capsule, this.R.QueryFilterFlags.EXCLUDE_SENSORS, ASK, this.collider) === null) return 0;
    let deepest = 0;
    world.intersectionsWithShape(
      this.centre,
      this.rotation,
      this.capsule,
      (other) => {
        const contact = this.collider.contactCollider(other, 0);
        if (contact && -contact.distance > deepest) deepest = -contact.distance;
        return true;
      },
      this.R.QueryFilterFlags.EXCLUDE_SENSORS,
      ASK,
      this.collider,
    );
    return deepest;
  }

  /**
   * Moved `by` without walking: a shove, an escalator's step, a push from a
   * crowd. Swept like a walk, so it is stopped by what is in the way, and
   * it changes neither her walk nor her fall.
   */
  shove(by: { x: number; y: number; z: number }): void {
    if (!this.enabled) return;
    this.pose();
    this.controller.setUp(this.up);
    this.ask.set(by.x, by.y, by.z);
    this.controller.computeColliderMovement(this.collider, this.ask, this.R.QueryFilterFlags.EXCLUDE_SENSORS, ASK);
    const moved = this.controller.computedMovement();
    this.feet.x += moved.x;
    this.feet.y += moved.y;
    this.feet.z += moved.z;
    this.pose();
  }

  /**
   * How far below her feet the nearest thing she could land on is, along
   * up, looking no further than `reach`: `Infinity` when there is nothing.
   */
  drop(reach: number): number {
    if (!this.enabled) return Infinity;
    const up = this.up;
    const hit = this.physics.world.castShape(
      this.centre,
      this.rotation,
      { x: -up.x, y: -up.y, z: -up.z },
      this.capsule,
      0,
      reach,
      true,
      this.R.QueryFilterFlags.EXCLUDE_SENSORS,
      ASK,
      this.collider,
    );
    return hit ? hit.time_of_impact : Infinity;
  }

  /** What is solid straight under the middle of her feet, no further than `reach`: where, and which way its surface faces. False for nothing. */
  under(reach: number, point: Vector3, normal: Vector3): boolean {
    if (!this.enabled) return false;
    const { up } = this;
    const ray = (this._ray ??= new this.R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }));
    ray.origin.x = this.feet.x;
    ray.origin.y = this.feet.y;
    ray.origin.z = this.feet.z;
    ray.dir.x = -up.x;
    ray.dir.y = -up.y;
    ray.dir.z = -up.z;
    const hit = this.physics.world.castRayAndGetNormal(
      ray,
      reach,
      true,
      this.R.QueryFilterFlags.EXCLUDE_SENSORS,
      ASK,
      this.collider,
    );
    if (!hit) return false;
    point.copy(this.feet).addScaledVector(up, -hit.timeOfImpact);
    normal.set(hit.normal.x, hit.normal.y, hit.normal.z);
    return true;
  }

  /**
   * **Is the way ahead of her clear?** Her body from a step over her feet to
   * the top of her head — a cylinder her own width, so anything she could not
   * step onto counts however low it is — carried `distance` metres along
   * `(dirX, dirZ)` laid across her up: true when it meets nothing solid on
   * the way. Sensors never count; people do. What she stands on and anything
   * she would step up onto are under it, and so never in the way.
   *
   * Conservative by construction: ground rising more than a step within
   * `distance` reads as in the way, and so does her being already pressed
   * against something.
   */
  clearAhead(dirX: number, dirZ: number, distance: number): boolean {
    if (!this.enabled) return false;
    this.pose();
    return distance > 0 && this.wayAlong(this.feet.x, this.feet.z, dirX, dirZ, distance, ASK) >= distance;
  }

  /**
   * **How far her body above a step goes** from feet at `(fromX, fromZ)` (at
   * her own height and up) along `(dirX, dirZ)` laid across her up, no
   * further than `distance`: {@link clearAhead}'s body, asked of the world
   * filtered by `groups`. `distance` when nothing is in the way; 0 for a
   * direction with no length.
   */
  private wayAlong(fromX: number, fromZ: number, dirX: number, dirZ: number, distance: number, groups: number): number {
    const up = this.up;
    // The direction laid across up: on the planet, the ground's own level.
    const along = dirX * up.x + dirZ * up.z;
    const wx = dirX - up.x * along;
    const wy = -up.y * along;
    const wz = dirZ - up.z * along;
    const length = Math.hypot(wx, wy, wz);
    if (!(length > 1e-6) || !(distance > 0)) return 0;
    const step = this.rules.stepHeight;
    const tall = Math.max(this.shape.radius, this.shape.height - step);
    this.aheadShape ??= new this.R.Cylinder(tall / 2, this.shape.radius);
    // `centre` is her middle; the cylinder's is half of `tall` over the step.
    const lift = step + tall / 2 - this.shape.height / 2;
    const hit = this.physics.world.castShape(
      { x: this.centre.x + fromX - this.feet.x + up.x * lift, y: this.centre.y + up.y * lift, z: this.centre.z + fromZ - this.feet.z + up.z * lift },
      this.rotation,
      { x: wx / length, y: wy / length, z: wz / length },
      this.aheadShape,
      0,
      distance,
      true,
      this.R.QueryFilterFlags.EXCLUDE_SENSORS,
      groups,
      this.collider,
    );
    return hit ? hit.time_of_impact : distance;
  }

  /**
   * **The turn that walks her into the narrow way she is heading roughly
   * at**, radians about her up (positive turns `(dirX, dirZ)` towards +x from
   * +z), or 0 for none: the entry half of the forgiving walk (Jim, 17 Dec
   * 2026: *"walking up the slide shouldn't need such a precise direction
   * inputting"*). Asked by the player each frame her thumb is on the stick.
   *
   * One rule, from the solids round her and nothing placed by hand: when the
   * way straight ahead is blocked within {@link WAY_LOOK}, the headings
   * {@link WAY_STEP_DEG} apart either side of it, out to
   * {@link WAY_MAX_TURN_DEG}, are tried nearest first, and the first that is
   * clear all that way **and runs between solids on both sides** (within
   * {@link WAY_FLANK} of her, somewhere along it) is taken. The second half
   * is what makes it an *entry*: open ground round the side of a stall is
   * clear too, but has nothing on its far side, so a child walking up to
   * the stall is never steered past it. A way clear both sides of the
   * obstacle at the same turn is no choice she made, and is not taken.
   *
   * Only a direction: she is still moved by her own sweep, so it can never
   * put her anywhere she could not walk. People do not count (they move);
   * the world's solids do.
   */
  wayIn(dirX: number, dirZ: number): number {
    if (!this.enabled) return 0;
    this.pose();
    const length = Math.hypot(dirX, dirZ);
    if (length < 1e-9) return 0;
    const dx = dirX / length;
    const dz = dirZ / length;
    const x = this.feet.x;
    const z = this.feet.z;
    if (this.wayAlong(x, z, dx, dz, WAY_LOOK, ASK_PAST_PEOPLE) >= WAY_LOOK) return 0;
    for (let turn = WAY_STEP_DEG; turn <= WAY_MAX_TURN_DEG + 1e-9; turn += WAY_STEP_DEG) {
      let found = 0;
      let both = false;
      for (const side of [1, -1]) {
        const a = (side * turn * Math.PI) / 180;
        const hx = dx * Math.cos(a) + dz * Math.sin(a);
        const hz = -dx * Math.sin(a) + dz * Math.cos(a);
        if (this.wayAlong(x, z, hx, hz, WAY_LOOK, ASK_PAST_PEOPLE) < WAY_LOOK) continue;
        if (!this.flanked(x, z, hx, hz)) continue;
        if (found !== 0) both = true;
        else found = a;
      }
      if (both) return 0;
      if (found !== 0) return found;
    }
    return 0;
  }

  /**
   * Does the way from feet at `(x, z)` along the unit `(hx, hz)` run between
   * solids on both sides — her body, stood at one of {@link WAY_FLANK_SAMPLES}
   * points along {@link WAY_LOOK}, meeting something within {@link WAY_FLANK}
   * to its left and to its right?
   */
  private flanked(x: number, z: number, hx: number, hz: number): boolean {
    for (let i = 1; i <= WAY_FLANK_SAMPLES; i += 1) {
      const at = (WAY_LOOK * i) / WAY_FLANK_SAMPLES;
      const px = x + hx * at;
      const pz = z + hz * at;
      if (this.wayAlong(px, pz, hz, -hx, WAY_FLANK, ASK_PAST_PEOPLE) < WAY_FLANK && this.wayAlong(px, pz, -hz, hx, WAY_FLANK, ASK_PAST_PEOPLE) < WAY_FLANK) return true;
    }
    return false;
  }

  /**
   * **Where she could stand, nearest `(x, y, z)`**: the spot itself if there
   * is a floor under it within a step of `y` and her body fits there, else
   * the nearest such spot on rings `ringStep` apart out to `reach` metres.
   * `null` if there is none. Asked when something puts her down — a ride's
   * exit, a teleport — the way most games find a spot to respawn a
   * character: drop her body onto the floor, and see whether it fits.
   * Her own body takes no part: the queries name it as excluded, because
   * switching it off does not take it out of them until the next step (it
   * once found nowhere to stand exactly where she stood).
   */
  standingSpot(x: number, y: number, z: number, reach: number, ringStep = 0.25): { x: number; y: number; z: number } | null {
    return this.physics.standingSpot(this.shape, x, y, z, reach, { exclude: this.collider }, ringStep);
  }

  /**
   * **The floor her body would land on**, dropped along -up from feet at
   * `(x, y, z)` no further than `distance`: where her feet would stop — a
   * skin clear of it, where the controller itself leaves her — or `null`
   * with nothing there (or her body already within a skin of something where
   * it starts). She takes no part in it.
   *
   * A skin clear, not on it: put down touching the floor, she stayed inside
   * the controller's skin for as long as she stood there (0.1–0.3 mm off the
   * ground, frame after frame), because it keeps a gap it is given but does
   * not open one; put down a skin up, she is already where it would rest her.
   */
  floorBelow(x: number, y: number, z: number, distance: number): { x: number; y: number; z: number } | null {
    return this.physics.floorBelow(this.shape, x, y, z, distance, { exclude: this.collider });
  }

  /**
   * After the world's step: carried by what she stands on, then moved out of
   * the way of anything that moved into her. Called by `Physics.step`.
   */
  afterStep(): void {
    this.carried.set(0, 0, 0);
    this.carriedYaw = 0;
    this.pushed.set(0, 0, 0);
    // Held, as a child riding in a flume's log is: asked how far she is into
    // the log round her, which is a mesh, she cost 1.3 ms a frame, and was put
    // back in it the next.
    if (!this.enabled || this.held) return;
    const mover = this.ground ? this.physics.moverOf(this.ground) : undefined;
    if (mover) this.carryOn(mover);
    this.pushOut();
    this.onSettled?.();
  }

  /** Carried by a mover she stands on: her feet go where its motion takes them. */
  private carryOn(mover: Mover): void {
    _delta.multiplyMatrices(mover.now, _inverse.copy(mover.was).invert());
    _p.copy(this.feet).applyMatrix4(_delta);
    this.carried.subVectors(_p, this.feet);
    this.feet.copy(_p);
    // How far it turned her about her own up: the yaw of the delta's rotation.
    const e = _delta.elements;
    // The delta's +Z axis, laid onto her ground plane, against +Z laid the same way.
    const zx = e[8]!;
    const zz = e[10]!;
    this.carriedYaw = Math.atan2(zx, zz);
    this.pose();
  }

  /**
   * Moved out of anything overlapping her by more than the skin: something
   * moved into her (the train, a lift's car, a landing owl). Each round takes
   * the deepest overlap out along its own normal, and nobody stops her leaving
   * one of the world's solids: people give way. Wedged between a pet and the ferris
   * wheel's low brace, her own move put her 2 cm into the brace, and the pet a
   * centimetre behind her stopped every push out of it, so she stayed in it
   * until he walked off (check:exits, 30 Dec 2026).
   */
  private pushOut(): void {
    const world = this.physics.world;
    for (let round = 0; round < PUSH_ROUNDS; round += 1) {
      let deepest = -PUSH_SLOP;
      let nx = 0;
      let ny = 0;
      let nz = 0;
      let from: RAPIER_NS.Collider | null = null;
      let inSolid = false;
      world.intersectionsWithShape(
        this.centre,
        this.rotation,
        this.capsule,
        (other) => {
          const contact = this.collider.contactCollider(other, 0);
          if (contact && contact.distance < deepest) {
            inSolid = !isPerson(other);
            deepest = contact.distance;
            nx = contact.normal1.x;
            ny = contact.normal1.y;
            nz = contact.normal1.z;
            from = other;
          }
          return true;
        },
        this.R.QueryFilterFlags.EXCLUDE_SENSORS,
        ASK,
        this.collider,
      );
      if (deepest >= -PUSH_SLOP) return;
      // `normal1` points out of her towards the other; she goes the other way,
      // **swept with her own body, so never through anything**: put out by
      // its depth in one go, three companions formed up inside her shoved her
      // 2.4 m in a frame, through a 0.4 m wall (check:exits, its walled-in
      // control). What she is in is no obstacle to leaving it; what is beyond
      // her stops her a skin short, and boxed in she stays where she is.
      const out = -deepest + this.rules.skin;
      _push.set(-nx, -ny, -nz);
      // **Along what she touches, never into it.** The sweep below passes
      // through anything her body starts within its skin of — that is how it
      // leaves what she is in — so a wall she leans on was no obstacle to a
      // push slanting into it: a pet on her in a hotel garden corner, 5.6°
      // off the wall's line, put her 1.7 cm into it, and rounds after the
      // first went on from a skin off it (check:exits; scripts/physics/
      // shove-wall.mts, slants 80-85°: 3 of 2520 into the wall).
      if (!this.slideOffTouching(_push, from)) return;
      const go = this.castAlong(_push, out, false, inSolid ? ASK_PAST_PEOPLE : ASK);
      if (go <= 1e-6) return;
      this.feet.addScaledVector(_push, go);
      this.pushed.addScaledVector(_push, go);
      this.pose();
    }
  }

  /**
   * `direction` (unit) with every part of it into what she already touches
   * — the world's solids within {@link TOUCHING}, not people, and not
   * `except`, the thing she is being put out of —
   * taken away, and made unit again: false when there is nothing left of it
   * (boxed in, she stays).
   */
  private slideOffTouching(direction: Vector3, except: RAPIER_NS.Collider | null): boolean {
    for (let pass = 0; pass < 2; pass += 1) {
      let slid = false;
      this.physics.world.intersectionsWithShape(
        this.centre,
        this.rotation,
        this.touchShape,
        (other) => {
          if (other === except || (except && other.handle === except.handle)) return true;
          // People give way to each other — each is put out of the others by
          // its own push — so only the world's solids turn her push. Slid off
          // her pets too, she was boxed in among them and could not walk away
          // (check:exits: 4 put-downs she walked at most 0.38-1.16 m from).
          if (isPerson(other)) return true;
          const contact = this.collider.contactCollider(other, TOUCHING);
          if (!contact) return true;
          const n = contact.normal1;
          const into = direction.x * n.x + direction.y * n.y + direction.z * n.z;
          if (into > 1e-6) {
            direction.x -= into * n.x;
            direction.y -= into * n.y;
            direction.z -= into * n.z;
            slid = true;
          }
          return true;
        },
        this.R.QueryFilterFlags.EXCLUDE_SENSORS,
        ASK,
        this.collider,
      );
      const left = direction.length();
      if (left < BOXED_IN) return false;
      direction.multiplyScalar(1 / left);
      if (!slid) return true;
    }
    return true;
  }

  /** Did the last move press her against anything from below, however steep? */
  private touchedFromBelow(): boolean {
    const up = this.up;
    const n = this.controller.numComputedCollisions();
    for (let i = 0; i < n; i += 1) {
      const c = this.controller.computedCollision(i);
      if (!c) continue;
      if (c.normal1.x * up.x + c.normal1.y * up.y + c.normal1.z * up.z > HELD_UP) return true;
    }
    return false;
  }

  /**
   * What she is standing on, and where she touches it: a short sweep of her
   * body down along up.
   *
   * **Asked twice when the first answer is nothing.** Rapier's shape cast
   * sometimes misses a floor it is plainly over: her footing a skin over the
   * planet's ball, 96 m out, at one exact pose, found nothing at a gap of
   * zero and the ball at a gap of a millimetre (3 of 400 poses within a
   * centimetre of it missed). She stood on the ground every other frame and
   * in the air the rest, and a hop beside a box landed 12 frames late
   * (`test/collision/plumbBesideRadialHop.test.ts`). The second question
   * stops a millimetre short, so it meets the floor from a different start.
   */
  private groundHit(): RAPIER_NS.ColliderShapeCastHit | null {
    return this.footingCast(0) ?? this.footingCast(GROUND_RETRY_GAP);
  }

  /**
   * **The floor straight under her feet**, no steeper than she stands on and
   * within `reach`: its height along `up`, or null. A ray down her middle: on
   * a stair's nose, or a bench's corner, her body meets the edge first, and
   * this asks what she would stand on past it.
   */
  private floorUnderFeet(up: Vector3, reach: number, cosClimb: number): number | null {
    _snapFrom.copy(this.feet).addScaledVector(up, this.rules.skin);
    const ray = (this._ray ??= new this.R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }));
    ray.origin = { x: _snapFrom.x, y: _snapFrom.y, z: _snapFrom.z };
    ray.dir = { x: -up.x, y: -up.y, z: -up.z };
    const hit = this.physics.world.castRayAndGetNormal(ray, reach + this.rules.skin, true, this.R.QueryFilterFlags.EXCLUDE_SENSORS, ASK, this.collider);
    if (!hit || hit.normal.x * up.x + hit.normal.y * up.y + hit.normal.z * up.z < cosClimb) return null;
    return _snapFrom.x * up.x + _snapFrom.y * up.y + _snapFrom.z * up.z - hit.timeOfImpact;
  }

  private footingCast(gap: number, reach = GROUND_PROBE + this.rules.skin * 2): RAPIER_NS.ColliderShapeCastHit | null {
    const up = this.up;
    return this.physics.world.castShape(
      this.centre,
      this.rotation,
      { x: -up.x, y: -up.y, z: -up.z },
      this.footing,
      gap,
      reach,
      true,
      this.R.QueryFilterFlags.EXCLUDE_SENSORS,
      ASK,
      this.collider,
    );
  }

  /**
   * The capsule stood along up at her feet. **Only written when it moved
   * more than {@link POSE_STILL}**: a collider written is a collider moved, to
   * the engine, and everything touching it is woken. A child standing still
   * in the ball pit kept every ball awake for as long as she stood
   * there, and so did one of the crowd wedged under the slide's mouth, her
   * blocked walk trembling 0.16 mm to and fro every frame. So her collider
   * keeps still through a tremble that small, and is at most that far from her
   * feet — a fiftieth of the skin she keeps off everything.
   */
  private pose(): void {
    this.upAt(this.feet.x, this.feet.y, this.feet.z, this.up);
    this.centre.copy(this.feet).addScaledVector(this.up, this.shape.height / 2);
    this.rotation.setFromUnitVectors(Y, this.up);
    // `!(… <= …)`: never posed yet, the distance is NaN, and that writes.
    if (!(this.centre.distanceToSquared(this.posedAt) <= POSE_STILL * POSE_STILL)) {
      this.collider.setTranslation(this.centre);
      this.collider.setRotation(this.rotation);
      this.posedAt.copy(this.centre);
    }
  }

  dispose(): void {
    this.physics.unenrol(this);
    this.physics.world.removeCharacterController(this.controller);
    this.physics.remove(this.collider);
  }
}
