/**
 * **A character's body: a capsule moved by a character controller.**
 *
 * This is how most games move a person. The capsule is not a free physics
 * body: each frame the game asks for a move, and Rapier's
 * `KinematicCharacterController` sweeps the capsule along it, stops it a skin's
 * width short of whatever it meets, slides the rest along the surface, steps
 * it up onto anything low enough, and keeps it on the ground going down. It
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
 *
 * And the two things moving things do to anybody, run by `Physics.step`
 * after everything has moved ({@link afterStep}):
 *
 * - **Standing on something that moves carries her with it**: a carriage, a
 *   lift, a deck.
 * - **Something that moves into her moves her out of its way**.
 *
 * Everything else is a setting of the library: the skin, the steepest slope
 * she walks up, how high she steps up without a hop, and how far down she
 * stays stuck to the ground going down a slope or a stair.
 */
import type RAPIER_NS from '@dimforge/rapier3d-compat';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { BUILDING_STEP_UP, GRAVITY } from '../core/constants';
import { upFor } from '../world/up';
import type { Collider, Mover, Physics } from './Physics';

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
  skin: 0.01,
};

/** Up, as a field: which way up is at a point. */
export type UpAt = (x: number, y: number, z: number, target: Vector3) => Vector3;

/**
 * How far over the game's step the tallest edge she walks onto may be: an
 * edge of exactly the step must not be a coin toss.
 */
const STEP_MARGIN = 0.01;
/**
 * A contact whose normal leans up by more than this (cosine) lifts her as
 * she walks into it: her rounded bottom rides up it.
 */
const LIFTS = 0.05;
/** A move that lifts her more than this over what she asked is checked as a step, metres. */
const STEP_CHECK = 0.01;

/** The narrowest top she steps up onto, metres: room for her feet. */
const STEP_MIN_WIDTH = 0.2;
/** A contact whose normal leans up by more than this (cosine) holds her up, for a jump. */
const HELD_UP = 0.2;
/**
 * How much slimmer the body that looks for her ground is, metres: more than
 * the skin, so the side of whatever she is pressed against is out of reach.
 */
const FOOTING_SLIMMER = 0.03;
/**
 * How much of the skin a put-down spot must be clear by all round her: most
 * of it, short of all — her feet are a skin over the floor there, and a body
 * a whole skin fatter would touch it.
 */
const CLEARANCE_OF_SKIN = 0.9;
/** How far below her feet the ground is looked for after a move, metres. */
const GROUND_PROBE = 0.05;
/** Overlaps shallower than this are left to the controller's skin, metres. */
const PUSH_SLOP = 0.002;
/** Rounds of push-out per step; each takes the deepest overlap out. */
const PUSH_ROUNDS = 4;

// flat-ok: a capsule's own axis in its own frame — Rapier's capsules stand along local +Y, and are turned onto her up.
const Y = /* @__PURE__ */ new Vector3(0, 1, 0);
const _p = /* @__PURE__ */ new Vector3();
const _moved = /* @__PURE__ */ new Vector3();
const _start = /* @__PURE__ */ new Vector3();
const _inverse = /* @__PURE__ */ new Matrix4();
const _delta = /* @__PURE__ */ new Matrix4();
const _up = /* @__PURE__ */ new Vector3();
const _from = /* @__PURE__ */ new Vector3();
const _turn = /* @__PURE__ */ new Quaternion();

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
  /** Where her body last touched what she stands on, for the next step's height. */
  private readonly support = new Vector3();
  private hasSupport = false;
  /** The controller's own step: the game's, and the margin. */
  private readonly autostep: number;
  /** How far the last step carried her, and how much it turned her (radians about up). */
  readonly carried = new Vector3();
  carriedYaw = 0;
  /** How far the last step pushed her out of the way of something that moved. */
  readonly pushed = new Vector3();
  /** Told after every step, once she has been carried and pushed: where she is now is final for the frame. */
  onSettled: (() => void) | null = null;
  readonly collider: Collider;
  readonly shape: CharacterShape;
  readonly rules: CharacterRules;
  private readonly physics: Physics;
  private readonly R: Physics['R'];
  private readonly controller: RAPIER_NS.KinematicCharacterController;
  private readonly capsule: RAPIER_NS.Capsule;
  /**
   * Her body a little slimmer, with her feet where they are: what looks for
   * the ground under her, so a wall she is pressed against is never taken
   * for it.
   */
  private readonly footing: RAPIER_NS.Capsule;
  /** Her body a little fatter, for asking whether a spot keeps her a skin clear of everything. */
  private readonly clearance: RAPIER_NS.Capsule;
  private readonly upAt: UpAt;
  private readonly centre = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly tangent = new Vector3();
  private readonly ask = new Vector3();
  private enabled = true;

  constructor(physics: Physics, shape: CharacterShape, what: string, rules: CharacterRules = DEFAULT_RULES, upAt: UpAt = upFor) {
    this.physics = physics;
    this.R = physics.R;
    this.shape = shape;
    this.rules = rules;
    this.upAt = upAt;
    const halfHeight = Math.max(0, shape.height / 2 - shape.radius);
    this.capsule = new this.R.Capsule(halfHeight, shape.radius);
    this.footing = new this.R.Capsule(halfHeight + FOOTING_SLIMMER, shape.radius - FOOTING_SLIMMER);
    this.clearance = new this.R.Capsule(halfHeight, shape.radius + rules.skin * CLEARANCE_OF_SKIN);
    this.collider = physics.addCharacterCollider(this.R.ColliderDesc.capsule(halfHeight, shape.radius), what);
    const controller = physics.world.createCharacterController(rules.skin);
    controller.setMaxSlopeClimbAngle((rules.maxClimbDeg * Math.PI) / 180);
    controller.setMinSlopeSlideAngle((rules.maxClimbDeg * Math.PI) / 180);
    if (rules.snap > 0) controller.enableSnapToGround(rules.snap);
    else controller.disableSnapToGround();
    // The controller's step is a first answer, not the last word: what her
    // rounded bottom rides up after it took her onto a 0.75 m block, and up
    // the fountain rim's round inside. {@link move} holds every step to the
    // height of what she lands on.
    this.autostep = rules.stepHeight + STEP_MARGIN;
    if (rules.stepHeight > 0) controller.enableAutostep(this.autostep, STEP_MIN_WIDTH, true);
    else controller.disableAutostep();
    controller.setSlideEnabled(true);
    this.controller = controller;
    physics.enrol(this);
  }

  /** Stands her with her feet at `(x, y, z)`, at rest. */
  place(x: number, y: number, z: number): void {
    this.hasSupport = false;
    this.feet.set(x, y, z);
    this.vUp = 0;
    this.velocity.set(0, 0, 0);
    this.grounded = false;
    this.supported = false;
    this.ground = null;
    this.pose();
  }

  /**
   * Takes her out of the world while something else holds her (a ride, a
   * seat): nothing meets her, nothing carries or pushes her, and her own
   * collider is out of everybody else's way.
   */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.collider.setEnabled(enabled);
    if (!enabled) {
      this.ground = null;
      this.grounded = false;
      this.supported = false;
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
    this.pose();
    const up = this.up;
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
    let moved = this.sweep(_start);
    let along = moved.x * up.x + moved.y * up.y + moved.z * up.z;
    this.grounded = this.controller.computedGrounded();
    let ground = this.grounded || along > rise + STEP_CHECK ? this.groundHit() : null;
    // **A step is only a step if what she lands on is no taller than her
    // step**, measured where her body touches it, before and after: the way
    // most games hold a character's step up. The controller lifts her by its
    // step and then lets her rounded bottom ride up whatever slants under it,
    // so it would put her on a 0.75 m block, or walk her up the curved inside
    // of the fountain's rim to its 1.1 m crest.
    // A jump leaves the floor she walked from behind.
    if (v0 > 0) this.hasSupport = false;
    if (this.hasSupport && along > rise + STEP_CHECK) {
      if (this.landedHeight(ground) > this.rules.stepHeight + STEP_MARGIN) {
        this.controller.disableAutostep();
        moved = this.sweep(_start);
        this.controller.enableAutostep(this.autostep, STEP_MIN_WIDTH, true);
        along = moved.x * up.x + moved.y * up.y + moved.z * up.z;
        this.grounded = this.controller.computedGrounded();
        ground = this.grounded ? this.groundHit() : null;
      }
    }
    // **Grounded is something under her.** The controller calls any contact
    // whose normal leans up by a thousandth "ground", and a wall stood on its
    // own up leans that far towards anyone further in than it is (up turns
    // with the planet): she was grounded against the park's edge every frame,
    // and jumped up its face. Her footing sweep never meets a wall's side.
    if (this.grounded && !ground) this.grounded = false;
    this.supported = this.grounded || this.touchedFromBelow();
    // Keep what you moved, along up. Something under her that slowed a fall
    // (a steep side she slides down, the ground) sets her fall to what she
    // actually fell; a ceiling that stopped a rise ends it. A snap down onto
    // a stair below is more than she asked, and is not a fall: it never
    // speeds one up.
    let v = v1;
    if (v < 0 && along > rise + 1e-6) v = Math.min(0, along / dt);
    if (v > 0 && along < rise - 1e-6) v = Math.max(0, Math.min(v, along / dt));
    if (this.grounded && v < 0) v = 0;
    this.vUp = v;
    // …and along the ground: walking into a wall stops her walk.
    this.velocity.set(moved.x - up.x * along, moved.y - up.y * along, moved.z - up.z * along).multiplyScalar(1 / dt);
    this.ground = this.grounded && ground ? ground.collider : null;
    // The floor she walks from: kept through a frame or two of riding up an
    // edge with nothing found under her, until she stands on the next one.
    if (ground && this.ground) {
      this.support.set(ground.witness1.x, ground.witness1.y, ground.witness1.z);
      this.hasSupport = true;
    }
  }

  /**
   * How far above the floor she walked from ({@link support}) the highest
   * thing now holding her up is, along up: what is under her, and every
   * contact of the last move that leans up enough to lift her. `Infinity`
   * when nothing is: a lift nothing holds up is not a step (the controller's
   * step left her hanging off the fountain rim's round inside, 0.39 m up).
   */
  private landedHeight(ground: RAPIER_NS.ColliderShapeCastHit | null): number {
    const up = this.up;
    const s = this.support;
    let top = -Infinity;
    if (ground) {
      const w = ground.witness1;
      // flat-ok: a 3-D offset along her own up
      top = (w.x - s.x) * up.x + (w.y - s.y) * up.y + (w.z - s.z) * up.z;
    }
    const n = this.controller.numComputedCollisions();
    for (let i = 0; i < n; i += 1) {
      const c = this.controller.computedCollision(i);
      if (!c) continue;
      if (c.normal1.x * up.x + c.normal1.y * up.y + c.normal1.z * up.z <= LIFTS) continue;
      const w = c.witness1;
      // flat-ok: a 3-D offset along her own up
      top = Math.max(top, (w.x - s.x) * up.x + (w.y - s.y) * up.y + (w.z - s.z) * up.z);
    }
    return top === -Infinity ? Infinity : top;
  }

  /**
   * Her move ({@link ask}) swept from her feet at `from`, applied: her feet
   * and capsule are where it took her. Returns what she moved.
   */
  private sweep(from: Vector3): { x: number; y: number; z: number } {
    this.feet.copy(from);
    this.pose();
    this.controller.computeColliderMovement(this.collider, this.ask, this.R.QueryFilterFlags.EXCLUDE_SENSORS);
    const m = this.controller.computedMovement();
    _moved.set(m.x, m.y, m.z);
    this.feet.add(_moved);
    this.pose();
    return _moved;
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
    this.controller.computeColliderMovement(this.collider, this.ask, this.R.QueryFilterFlags.EXCLUDE_SENSORS);
    const moved = this.controller.computedMovement();
    this.feet.x += moved.x;
    this.feet.y += moved.y;
    this.feet.z += moved.z;
    // What she stood on went with her, as far as the next step's height goes.
    if (this.hasSupport) this.support.add(moved);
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
      undefined,
      this.collider,
    );
    return hit ? hit.time_of_impact : Infinity;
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
    const here = this.fitsAt(x, y, z);
    if (here) return here;
    for (let ring = ringStep; ring <= reach + 1e-9; ring += ringStep) {
      const samples = Math.max(8, Math.round((ring * Math.PI * 2) / ringStep));
      for (let i = 0; i < samples; i += 1) {
        const angle = (i / samples) * Math.PI * 2;
        const spot = this.fitsAt(x + Math.cos(angle) * ring, y, z + Math.sin(angle) * ring);
        if (spot) return spot;
      }
    }
    return null;
  }

  /** The floor under `(x, z)` within a step of `y`, if her body fits standing on it. */
  private fitsAt(x: number, y: number, z: number): { x: number; y: number; z: number } | null {
    const step = this.rules.stepHeight;
    const up = this.upAt(x, y, z, _up);
    const floor = this.dropOnto(x + up.x * step, y + up.y * step, z + up.z * step, step * 2);
    if (floor === null || !this.clearAt(floor.x, floor.y, floor.z)) return null;
    return floor;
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
    return this.dropOnto(x, y, z, distance);
  }

  private dropOnto(x: number, y: number, z: number, distance: number): { x: number; y: number; z: number } | null {
    const up = this.upAt(x, y, z, _up);
    _from.set(x, y, z).addScaledVector(up, this.shape.height / 2);
    _turn.setFromUnitVectors(Y, up);
    const hit = this.physics.world.castShape(
      _from,
      _turn,
      { x: -up.x, y: -up.y, z: -up.z },
      this.capsule,
      this.rules.skin,
      distance,
      true,
      this.R.QueryFilterFlags.EXCLUDE_SENSORS,
      undefined,
      this.collider,
    );
    if (!hit || hit.time_of_impact <= 0) return null;
    const t = hit.time_of_impact;
    return { x: x - up.x * t, y: y - up.y * t, z: z - up.z * t };
  }

  /**
   * Stood with her feet at `(x, y, z)` — a skin over the floor, as
   * {@link dropOnto} puts them — is she clear of everything by (most of) a
   * skin, as the controller keeps her?
   */
  private clearAt(x: number, y: number, z: number): boolean {
    const up = this.upAt(x, y, z, _up);
    _from.set(x, y, z).addScaledVector(up, this.shape.height / 2);
    _turn.setFromUnitVectors(Y, up);
    let clear = true;
    this.physics.world.intersectionsWithShape(
      _from,
      _turn,
      this.clearance,
      () => {
        clear = false;
        return false;
      },
      this.R.QueryFilterFlags.EXCLUDE_SENSORS,
      undefined,
      this.collider,
    );
    return clear;
  }

  /**
   * After the world's step: carried by what she stands on, then moved out of
   * the way of anything that moved into her. Called by `Physics.step`.
   */
  afterStep(): void {
    this.carried.set(0, 0, 0);
    this.carriedYaw = 0;
    this.pushed.set(0, 0, 0);
    if (!this.enabled) return;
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
    if (this.hasSupport) this.support.applyMatrix4(_delta);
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
   * the deepest overlap out along its own normal.
   */
  private pushOut(): void {
    const world = this.physics.world;
    for (let round = 0; round < PUSH_ROUNDS; round += 1) {
      let deepest = -PUSH_SLOP;
      let nx = 0;
      let ny = 0;
      let nz = 0;
      world.intersectionsWithShape(
        this.centre,
        this.rotation,
        this.capsule,
        (other) => {
          const contact = this.collider.contactCollider(other, 0);
          if (contact && contact.distance < deepest) {
            deepest = contact.distance;
            nx = contact.normal1.x;
            ny = contact.normal1.y;
            nz = contact.normal1.z;
          }
          return true;
        },
        this.R.QueryFilterFlags.EXCLUDE_SENSORS,
        undefined,
        this.collider,
      );
      if (deepest >= -PUSH_SLOP) return;
      // `normal1` points out of her towards the other; she goes the other way.
      const out = -deepest + this.rules.skin;
      this.feet.x -= nx * out;
      this.feet.y -= ny * out;
      this.feet.z -= nz * out;
      this.pushed.x -= nx * out;
      this.pushed.y -= ny * out;
      this.pushed.z -= nz * out;
      this.pose();
    }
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

  /** What she is standing on, and where she touches it: a short sweep of her body down along up. */
  private groundHit(): RAPIER_NS.ColliderShapeCastHit | null {
    const up = this.up;
    return this.physics.world.castShape(
      this.centre,
      this.rotation,
      { x: -up.x, y: -up.y, z: -up.z },
      this.footing,
      0,
      GROUND_PROBE + this.rules.skin * 2,
      true,
      this.R.QueryFilterFlags.EXCLUDE_SENSORS,
      undefined,
      this.collider,
    );
  }

  /** The capsule stood along up at her feet. */
  private pose(): void {
    this.upAt(this.feet.x, this.feet.y, this.feet.z, this.up);
    this.centre.copy(this.feet).addScaledVector(this.up, this.shape.height / 2);
    this.rotation.setFromUnitVectors(Y, this.up);
    this.collider.setTranslation(this.centre);
    this.collider.setRotation(this.rotation);
  }

  dispose(): void {
    this.physics.unenrol(this);
    this.physics.world.removeCharacterController(this.controller);
    this.physics.remove(this.collider);
  }
}
