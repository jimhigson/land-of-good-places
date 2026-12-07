/**
 * SPIKE (physics engine evaluation, `spike/physics-engine`, 7 Dec 2026).
 *
 * **Her body, moved by Rapier's kinematic character controller.** A capsule
 * as wide as she is (`PLAYER_RADIUS`) and as tall (`KID_HEIGHT`), moved by
 * collide-and-slide: the controller casts the capsule along the asked move,
 * stops it at the first contact a skin's width short, slides the rest along
 * the surface, and repeats. It never puts her inside anything, so there is
 * nothing to push her out of.
 *
 * Everything this file decides for itself is one of the **named rules** below,
 * and there are only these:
 *
 * 1. **UP** — up is away from the planet's centre out in the park and `+Y`
 *    indoors (`upFor`, the game's one owner). The controller, the capsule's
 *    lean and gravity all take it, fresh every frame.
 * 2. **GRAVITY AND JUMP** — her speed along up falls at `GRAVITY`; a jump
 *    pressed while anything holds her up sets it to `JUMP_SPEED`. "Anything"
 *    is deliberate: held up by the edge of a fence and the side of a train,
 *    she is on nothing she could stand on, and she can still jump out.
 * 3. **WALK ON THE GROUND** — the stick's bearing, laid onto the ground's
 *    tangent plane at her feet, at the speed asked. No chart metres: the
 *    capsule moves in real 3-D, so a metre asked is a metre walked.
 * 4. **KEEP WHAT YOU MOVED** — her velocity afterwards is what the move
 *    actually carried her, every way: walking into a wall stops her walk,
 *    landing stops her fall, a ceiling stops her rise, and a slope too steep
 *    to stand on lets her fall only as fast as it slides her.
 *
 * And four library settings (not code): the skin (`OFFSET`), the steepest
 * slope she walks up (`MAX_CLIMB`), snap-to-ground (`SNAP`), and autostep
 * (off, or a height — the "step up onto a bench without jumping" question,
 * which is Jim's to rule on).
 */
import type RAPIER_NS from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import type { UpField } from '../entities/movement/gravity';
import { upFor } from '../world/up';

type Rapier = typeof RAPIER_NS;

/** The skin the controller keeps between her and everything, metres. */
const OFFSET = 0.01;

export interface MoverOptions {
  readonly radius: number;
  readonly height: number;
  readonly gravity: number;
  readonly jumpSpeed: number;
  /** Autostep height, metres; `0` for none (she jumps onto anything with an edge). */
  readonly autostep?: number;
  /** Snap-to-ground distance, metres. */
  readonly snap?: number;
  /** Steepest slope she walks up, degrees from level. */
  readonly maxClimbDeg?: number;
  readonly up?: UpField;
}

const Y = /* @__PURE__ */ new Vector3(0, 1, 0);
/** A contact whose normal leans up by more than this (cosine) holds her up, for a jump. */
const HELD_UP = 0.2;

export class KinematicMover {
  /** Her feet: the bottom of the capsule. */
  readonly feet = new Vector3();
  /** Her speed along up, m/s. */
  vUp = 0;
  grounded = false;
  /** Held up by anything at all (RULE 2's jump). */
  held = false;
  readonly collider: RAPIER_NS.Collider;
  private readonly controller: RAPIER_NS.KinematicCharacterController;
  private readonly world: RAPIER_NS.World;
  private readonly o: Required<Omit<MoverOptions, 'up'>> & { up: UpField };
  /** Her up, as of the last step. */
  readonly up = new Vector3(0, 1, 0);
  private readonly q = new Quaternion();
  private readonly centre = new Vector3();
  private readonly ask = new Vector3();
  private readonly tangent = new Vector3();
  private hit: RAPIER_NS.CharacterCollision | undefined;

  constructor(R: Rapier, world: RAPIER_NS.World, options: MoverOptions) {
    this.world = world;
    this.o = {
      autostep: 0,
      snap: 0.3,
      maxClimbDeg: 50,
      up: upFor,
      ...options,
    } as Required<Omit<MoverOptions, 'up'>> & { up: UpField };
    const halfHeight = Math.max(0, this.o.height / 2 - this.o.radius);
    // Parentless: its position is set directly, frame by frame.
    this.collider = world.createCollider(R.ColliderDesc.capsule(halfHeight, this.o.radius));
    this.controller = world.createCharacterController(OFFSET);
    this.controller.setMaxSlopeClimbAngle((this.o.maxClimbDeg * Math.PI) / 180);
    this.controller.setMinSlopeSlideAngle((this.o.maxClimbDeg * Math.PI) / 180);
    if (this.o.snap > 0) this.controller.enableSnapToGround(this.o.snap);
    else this.controller.disableSnapToGround();
    if (this.o.autostep > 0) this.controller.enableAutostep(this.o.autostep, 0.2, false);
    else this.controller.disableAutostep();
    this.controller.setSlideEnabled(true);
  }

  /** Stand her with her feet at `(x, y, z)`, at rest. */
  place(x: number, y: number, z: number): void {
    this.feet.set(x, y + OFFSET, z);
    this.vUp = 0;
    this.grounded = false;
    this.held = false;
    this.pose();
  }

  /**
   * RULE 3 — WALK ON THE GROUND: the stick's plan bearing `(planX, planZ)`
   * laid onto the ground's tangent plane at her feet, `speed` long, into
   * `target`. A real 3-D move, so a metre asked is a metre walked.
   */
  layOnGround(planX: number, planZ: number, speed: number, target: Vector3): Vector3 {
    this.o.up(this.feet.x, this.feet.y, this.feet.z, this.up);
    target.set(planX, 0, planZ);
    target.addScaledVector(this.up, -target.dot(this.up));
    const l = target.length();
    return l > 1e-9 ? target.multiplyScalar(speed / l) : target.set(0, 0, 0);
  }

  /**
   * One frame. `velocity` is her walk, world m/s along the ground (its part
   * along up is ignored); it is written back with what she actually moved
   * (RULE 4). `jump` is the button's press.
   */
  step(dt: number, velocity: Vector3, jump: boolean): void {
    // RULE 1 — UP.
    this.o.up(this.feet.x, this.feet.y, this.feet.z, this.up);
    this.controller.setUp({ x: this.up.x, y: this.up.y, z: this.up.z });
    this.pose();
    this.tangent.copy(velocity).addScaledVector(this.up, -velocity.dot(this.up));

    // RULE 2 — GRAVITY AND JUMP.
    if (jump && this.held) this.vUp = this.o.jumpSpeed;
    else this.vUp -= this.o.gravity * dt;

    this.ask.copy(this.tangent).multiplyScalar(dt).addScaledVector(this.up, this.vUp * dt);
    this.controller.computeColliderMovement(this.collider, this.ask);
    const moved = this.controller.computedMovement();
    this.centre.x += moved.x;
    this.centre.y += moved.y;
    this.centre.z += moved.z;
    this.feet.copy(this.centre).addScaledVector(this.up, -this.o.height / 2);
    this.grounded = this.controller.computedGrounded();
    this.held = this.grounded || this.touchedFromBelow();

    // RULE 4 — KEEP WHAT YOU MOVED, every way.
    const along = moved.x * this.up.x + moved.y * this.up.y + moved.z * this.up.z;
    if (dt > 0) {
      // Up: no faster than she went (a snap down to the ground is not a fall).
      if (this.vUp > 0) this.vUp = Math.max(0, Math.min(this.vUp, along / dt));
      else if (along / dt > this.vUp) this.vUp = Math.min(0, along / dt);
      velocity.set(moved.x - this.up.x * along, moved.y - this.up.y * along, moved.z - this.up.z * along).multiplyScalar(1 / dt);
    }
    this.pose();
  }

  /** Did this step press her against anything from below, however steep? */
  private touchedFromBelow(): boolean {
    const n = this.controller.numComputedCollisions();
    for (let i = 0; i < n; i += 1) {
      const c = this.controller.computedCollision(i, this.hit);
      if (!c) continue;
      if (c.normal1.x * this.up.x + c.normal1.y * this.up.y + c.normal1.z * this.up.z > HELD_UP) return true;
    }
    return false;
  }

  /** The capsule stood along up, feet at {@link feet}. */
  private pose(): void {
    this.o.up(this.feet.x, this.feet.y, this.feet.z, this.up);
    this.centre.copy(this.feet).addScaledVector(this.up, this.o.height / 2);
    this.q.setFromUnitVectors(Y, this.up);
    this.collider.setTranslation({ x: this.centre.x, y: this.centre.y, z: this.centre.z });
    this.collider.setRotation({ x: this.q.x, y: this.q.y, z: this.q.z, w: this.q.w });
  }

  dispose(): void {
    this.world.removeCharacterController(this.controller);
    this.world.removeCollider(this.collider, false);
  }
}
