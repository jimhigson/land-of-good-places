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
import { Matrix4, Quaternion, Vector3, type InstancedMesh, type Object3D } from 'three';
import { rapier, type Rapier } from './rapier';
import type { CharacterBody } from './CharacterBody';
import { colliderFor, drawnPieces, instancePiece, type DrawnPiece, type SolidShape } from './solids';

export type { SolidShape } from './solids';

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

/**
 * A solid made from a drawing. Its collider is built when the world is next
 * stepped or asked anything (so a builder may register a part before it has
 * finished placing the group it sits in), and it can be taken away again.
 */
export class Solid {
  readonly what: string;
  /** Its collider, once built; `null` before, and for a drawing with no volume. */
  collider: Collider | null = null;
  constructor(what: string) {
    this.what = what;
  }
}

interface PendingSolid {
  readonly solid: Solid;
  readonly owner: string;
  readonly pieces: () => readonly DrawnPiece[];
  readonly shape: SolidShape;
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

/**
 * **Who meets whom.** Two groups, packed as Rapier wants them (members in the
 * top sixteen bits, what they meet in the bottom sixteen); everything else is
 * in every group and meets everything.
 *
 * - People: her body, the crowd, the pets and the owl.
 * - A slider: a body sliding down the slide.
 *
 * The one pair that does not meet is a slider and a person, because the
 * people on the slide are her own pets, riding down behind her in seats the
 * ride gives them; they are carried, not sliding, and a pet's body posed into
 * hers would shove her along the chute.
 */
const PEOPLE = 0x0001;
const SLIDER = 0x0002;
const ALL = 0xffff;
export const PEOPLE_GROUPS = ((PEOPLE << 16) | (ALL & ~SLIDER)) >>> 0;
export const SLIDER_GROUPS = ((SLIDER << 16) | (ALL & ~PEOPLE)) >>> 0;

const _position = /* @__PURE__ */ new Vector3();
const _rotation = /* @__PURE__ */ new Quaternion();
const _scale = /* @__PURE__ */ new Vector3();

/**
 * The longest step a free body takes in one go: a frame longer than this (a
 * tab coming back from the background) is taken as this long, so a slider
 * cannot jump a bend.
 */
const MAX_STEP = 1 / 20;

export class Physics {
  readonly R: Rapier;
  readonly world: RAPIER_NS.World;
  private readonly info = new Map<number, SolidInfo>();
  private readonly movers = new Map<number, Mover>();
  private readonly moverOfCollider = new Map<number, Mover>();
  private readonly characters = new Set<CharacterBody>();
  private ownerNow = 'park';
  private pending: PendingSolid[] = [];
  /** Solids whose drawing had no volume to build a collider from. */
  readonly unbuildable: string[] = [];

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

  /**
   * **A solid from a drawing**: `drawn` (a mesh, or a group and everything
   * in it) is solid in the shape `shape` (see `solids.ts`). It never moves.
   */
  solid(drawn: Object3D | readonly Object3D[], shape: SolidShape, what: string): Solid {
    const solid = new Solid(what);
    this.pending.push({ solid, owner: this.ownerNow, pieces: () => drawnPieces(drawn), shape });
    return solid;
  }

  /** One solid per instance of an instanced mesh (`indices`, or all of them). */
  solidInstances(mesh: InstancedMesh, shape: SolidShape, what: string, indices?: readonly number[]): Solid[] {
    const which = indices ?? Array.from({ length: mesh.count }, (_, i) => i);
    return which.map((index) => {
      const solid = new Solid(what);
      this.pending.push({ solid, owner: this.ownerNow, pieces: () => [instancePiece(mesh, index)], shape });
      return solid;
    });
  }

  /** Takes a solid away (a tree felled to make room). */
  removeSolid(solid: Solid): void {
    const waiting = this.pending.findIndex((p) => p.solid === solid);
    if (waiting !== -1) this.pending.splice(waiting, 1);
    if (solid.collider) this.remove(solid.collider);
    solid.collider = null;
  }

  /**
   * **A moving solid**: `parts` (default: the object itself and all it holds)
   * shaped `shape`, riding on a body that follows `object`'s drawn pose at
   * every step.
   */
  movingSolid(object: Object3D, shape: SolidShape, what: string, parts: Object3D | readonly Object3D[] = object): Mover {
    object.updateWorldMatrix(true, false);
    const pose = object.matrixWorld.clone();
    pose.decompose(_position, _rotation, _scale);
    const toBody = new Matrix4().compose(_position, _rotation, new Vector3(1, 1, 1)).invert();
    const desc = colliderFor(this.R, drawnPieces(parts), shape, toBody);
    if (!desc) throw new Error(`physics: the moving solid '${what}' has no volume to build a collider from`);
    return this.addMover(object, [desc], what);
  }

  /**
   * **A person or a pet**: a capsule `radius` round and `height` tall, its
   * feet at `object`'s origin and standing along its up, moving with it.
   * Most games give a character exactly this, whatever it is wearing: she
   * bumps into it, stands on it if she can get up there, and is moved out of
   * its way when it walks into her.
   */
  movingCapsule(object: Object3D, radius: number, height: number, what: string): Mover {
    const half = Math.max(0, height / 2 - radius);
    return this.addMover(
      object,
      [this.R.ColliderDesc.capsule(half, radius).setTranslation(0, height / 2, 0).setCollisionGroups(PEOPLE_GROUPS)],
      what,
    );
  }

  /** Takes a mover out of the world for a while (a pet in her backpack, a child up a tree), or puts it back. */
  setMoverEnabled(mover: Mover, enabled: boolean): void {
    if (mover.body.isEnabled() === enabled) return;
    mover.body.setEnabled(enabled);
  }

  /** Builds every solid registered since the last build, and steps so queries see them. */
  flush(): void {
    if (this.pending.length === 0) return;
    const pending = this.pending;
    this.pending = [];
    for (const { solid, owner, pieces, shape } of pending) {
      const desc = colliderFor(this.R, pieces(), shape);
      if (!desc) {
        this.unbuildable.push(`${owner}: ${solid.what}`);
        continue;
      }
      const collider = this.world.createCollider(desc);
      this.info.set(collider.handle, { owner, what: solid.what });
      solid.collider = collider;
    }
    this.stepWorld();
  }

  /** A solid that never moves, from a shape described directly (an invisible blocker, a test). */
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
    return this.addStatic(desc.setCollisionGroups(PEOPLE_GROUPS), what);
  }

  /**
   * **A free body**: one the engine moves, by the pushes it is given and what
   * it runs into. The only one is a child sliding down the slide
   * (`slide/SlideBody.ts`). It turns with nothing: she slides, she does not
   * roll.
   */
  addFreeBody(x: number, y: number, z: number, desc: ColliderDesc, what: string): { readonly body: RigidBody; readonly collider: Collider } {
    const body = this.world.createRigidBody(
      this.R.RigidBodyDesc.dynamic().setTranslation(x, y, z).lockRotations().setCcdEnabled(true),
    );
    const collider = this.world.createCollider(desc, body);
    this.info.set(collider.handle, { owner: this.ownerNow, what });
    return { body, collider };
  }

  /** Takes a free body out of the world for good. */
  removeFreeBody(body: RigidBody): void {
    for (let i = 0; i < body.numColliders(); i += 1) this.info.delete(body.collider(i).handle);
    this.world.removeRigidBody(body);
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
   * Run once per frame, after everything has moved, with the frame's time:
   * that is how far a free body travels (a slider; nothing else is moved by
   * the engine itself). A paused frame (`dt` 0) moves nothing.
   */
  step(dt = 1 / 60): void {
    this.flush();
    this.world.integrationParameters.dt = Math.min(Math.max(dt, 0), MAX_STEP);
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
    this.pending = [];
    this.characters.clear();
    this.movers.clear();
    this.moverOfCollider.clear();
    this.info.clear();
    this.world.free();
  }
}
