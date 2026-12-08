/**
 * **The park's physics world.**
 *
 * One Rapier `World` holds every solid in the game: the ground, every wall,
 * prop, floor and stair (static colliders), everything that moves under its
 * own steam — the train, the owl, the lifts, the ride decks (kinematic bodies
 * that follow their drawn objects), and every character's capsule. The spaces
 * (the park, each castle floor, each hotel room, the library…) are hundreds of
 * metres apart, so one world holds them all and they never meet.
 *
 * Solids are made where things are built, from what is drawn: see
 * `solids.ts`. Characters move through `CharacterBody`.
 *
 * **The frame.** Movers and characters move during the frame; {@link step}
 * runs once, after all of them, before the frame is drawn:
 *
 * 1. every mover's body is posed from its drawn object's matrix (the
 *    transform that places a mesh is the one owner of where its collider is);
 * 2. the world steps, so every query from here on sees the new poses;
 * 3. anybody standing on a mover is carried with it, and anybody a mover has
 *    walked into is moved out of its way.
 *
 * **Why `physicsPipeline.step` and not `World.step`.** `World.step` ends by
 * re-mapping every collider and body handle in JavaScript (it exists for
 * colliders the engine makes on its own when soft bodies tear), which costs
 * ~55 ns per collider every frame: 0.3 ms with five thousand solids. Nothing
 * here asks the engine to create or remove a collider on its own; every one is
 * made and removed through this class, which keeps Rapier's own handle map
 * exact. The pipeline step alone is ~15 µs at ten thousand solids
 * (`scripts/physics/stepbench3.mts`).
 */
import type RAPIER_NS from '@dimforge/rapier3d-compat';
import { Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import { rapier, type Rapier } from './rapier';
import type { CharacterBody } from './CharacterBody';

export type Collider = RAPIER_NS.Collider;
export type ColliderDesc = RAPIER_NS.ColliderDesc;
export type RigidBody = RAPIER_NS.RigidBody;

/** What a collider is, for whoever asks what they met. */
export interface SolidInfo {
  /** The building or system that made it: `'castle'`, `'hotel'`, `'park'`. */
  readonly owner: string;
  /** What it is: `'bench'`, `'tree'`, `'train carriage'`. */
  readonly what: string;
}

/** A kinematic body that follows a drawn object. */
export interface Mover {
  readonly body: RigidBody;
  readonly object: Object3D;
  readonly colliders: readonly Collider[];
  /** Where it was before this frame's step, and where it is now. */
  readonly was: Matrix4;
  readonly now: Matrix4;
}

const _position = /* @__PURE__ */ new Vector3();
const _rotation = /* @__PURE__ */ new Quaternion();
const _scale = /* @__PURE__ */ new Vector3();

export class Physics {
  readonly R: Rapier;
  readonly world: RAPIER_NS.World;
  private readonly info = new Map<number, SolidInfo>();
  private readonly movers = new Map<number, Mover>();
  private readonly moverOfCollider = new Map<number, Mover>();
  private readonly characters = new Set<CharacterBody>();
  private ownerNow = 'park';

  constructor() {
    this.R = rapier();
    // No gravity in the engine: nothing here is a free body. Characters fall
    // along their own up (towards the planet's centre outdoors), which is a
    // direction per point, not one vector for the world.
    this.world = new this.R.World({ x: 0, y: 0, z: 0 });
  }

  /**
   * Builds whatever `build` builds with every solid it makes owned by `owner`:
   * the castle's solids report `'castle'`, the hotel's `'hotel'`.
   */
  ownedBy<T>(owner: string, build: () => T): T {
    const before = this.ownerNow;
    this.ownerNow = owner;
    try {
      return build();
    } finally {
      this.ownerNow = before;
    }
  }

  /** A solid that never moves. */
  addStatic(desc: ColliderDesc, what: string): Collider {
    const collider = this.world.createCollider(desc);
    this.info.set(collider.handle, { owner: this.ownerNow, what });
    return collider;
  }

  /**
   * A solid that moves with a drawn object. `descs` are shaped in the
   * object's own frame (its world scale baked in; see `solids.ts`); the body
   * is posed from `object.matrixWorld` at every {@link step}.
   */
  addMover(object: Object3D, descs: readonly ColliderDesc[], what: string): Mover {
    object.updateWorldMatrix(true, false);
    const now = object.matrixWorld.clone();
    now.decompose(_position, _rotation, _scale);
    const body = this.world.createRigidBody(
      this.R.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(_position.x, _position.y, _position.z)
        .setRotation({ x: _rotation.x, y: _rotation.y, z: _rotation.z, w: _rotation.w }),
    );
    const colliders = descs.map((desc) => {
      const collider = this.world.createCollider(desc, body);
      this.info.set(collider.handle, { owner: this.ownerNow, what });
      return collider;
    });
    const mover: Mover = { body, object, colliders, was: now.clone(), now };
    this.movers.set(body.handle, mover);
    for (const collider of colliders) this.moverOfCollider.set(collider.handle, mover);
    return mover;
  }

  /** A character's own collider: posed by its `CharacterBody`, never by a step. */
  addCharacterCollider(desc: ColliderDesc, what: string): Collider {
    return this.addStatic(desc, what);
  }

  /** Takes a solid out of the world for good. */
  remove(collider: Collider): void {
    this.info.delete(collider.handle);
    this.moverOfCollider.delete(collider.handle);
    this.world.removeCollider(collider, false);
  }

  /** Takes a mover and all its colliders out of the world for good. */
  removeMover(mover: Mover): void {
    for (const collider of mover.colliders) {
      this.info.delete(collider.handle);
      this.moverOfCollider.delete(collider.handle);
    }
    this.movers.delete(mover.body.handle);
    this.world.removeRigidBody(mover.body);
  }

  /** What a collider is, or `undefined` for one this class did not make. */
  infoOf(collider: Collider): SolidInfo | undefined {
    return this.info.get(collider.handle);
  }

  /** The mover a collider belongs to, if it moves. */
  moverOf(collider: Collider): Mover | undefined {
    return this.moverOfCollider.get(collider.handle);
  }

  /** How many solids the world holds. */
  get colliderCount(): number {
    return this.world.colliders.len();
  }

  /** @internal Called by `CharacterBody`: it is carried and pushed at every step. */
  enrol(character: CharacterBody): void {
    this.characters.add(character);
  }

  /** @internal Called by `CharacterBody.dispose`. */
  unenrol(character: CharacterBody): void {
    this.characters.delete(character);
  }

  /**
   * The frame's step: movers posed from their drawn objects, the world
   * stepped, riders carried, and anybody a mover walked into moved aside.
   * Run once per frame, after everything has moved.
   */
  step(): void {
    for (const mover of this.movers.values()) {
      mover.was.copy(mover.now);
      mover.object.updateWorldMatrix(true, false);
      mover.now.copy(mover.object.matrixWorld);
      mover.now.decompose(_position, _rotation, _scale);
      // Placed, not driven: a body given a *next* pose gets the velocity
      // that pose implies, and the character controller would then add that
      // velocity to anybody standing on it as well as {@link CharacterBody}'s
      // own carry. Riders are carried once, exactly, by the drawn object's
      // own motion (`CharacterBody.afterStep`).
      mover.body.setTranslation(_position, false);
      mover.body.setRotation(_rotation, false);
    }
    this.stepWorld();
    for (const character of this.characters) character.afterStep();
  }

  /** Steps the engine itself; see the class note for why not `World.step`. */
  stepWorld(): void {
    const w = this.world;
    w.physicsPipeline.step(
      w.gravity,
      w.integrationParameters,
      w.islands,
      w.broadPhase,
      w.narrowPhase,
      w.bodies,
      w.colliders,
      w.softBodies,
      w.impulseJoints,
      w.multibodyJoints,
      w.ccdSolver,
    );
  }

  /** Frees the engine's memory. The world cannot be used afterwards. */
  dispose(): void {
    this.characters.clear();
    this.movers.clear();
    this.moverOfCollider.clear();
    this.info.clear();
    this.world.free();
  }
}
