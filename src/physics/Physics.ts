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
import { Matrix4, Quaternion, Vector3, type BufferGeometry, type InstancedMesh, type Mesh, type Object3D } from 'three';
import { rapier, type Rapier } from './rapier';
import type { CharacterBody } from './CharacterBody';
import { colliderFor, drawnPieces, instancePiece, type DrawnPiece, type SolidShape } from './solids';
import { colliderBounds, isStill } from './colliderOutline';
import { upFor } from '../world/up';
import { isBentOntoSphere } from '../world/geo/warp';
import { BUILDING_STEP_UP } from '../core/constants';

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
  /**
   * Part of a thing warped onto the planet (`world/geo/warp.ts`'s
   * `bendOntoSphere`): built from its bent drawing, or stood in its bent frame.
   * `check:collider-fit` leaves these kinds out — it measures in flat slices,
   * which cannot read a bent mesh.
   */
  readonly warped?: true;
  /** She may stand on it, but nobody is ever put down on it: a track, along which a train comes. */
  readonly track?: true;
  /**
   * **The drawing it was made from**, where it was made from one: the objects
   * handed to {@link Physics.solid} or {@link Physics.movingSolid} (each with
   * everything it holds), one instance of an instanced mesh
   * ({@link Physics.solidInstances}), or what a builder of its own collider
   * says it drew it from ({@link Physics.addStatic}'s `drawn`). Absent for a
   * solid with no drawing (a blocker, a person). `check:collider-fit` holds a
   * solid against this drawing and no other, so another thing drawn beside or
   * over it is never read as its own top or side.
   */
  readonly drawn?: readonly DrawnSource[];
}

/** One drawing a solid was made from: an object and all it holds, or one instance (`instance`) of an instanced mesh. */
export interface DrawnSource {
  readonly object: Object3D;
  readonly instance?: number;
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
  readonly drawn: readonly DrawnSource[];
  readonly groups?: number;
  /** Not solid until its collider is enabled. */
  readonly off?: true;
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
 * **Who meets whom.** Three groups, packed as Rapier wants them (members in the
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
 *
 * - Loose: a thing the step throws about on its own, light enough that
 *   anything moving into it shoves it aside: the ball pit's balls. It meets
 *   everything.
 *
 * **No question asked of the world sees a loose thing** ({@link ASK}): a ball
 * is never in anybody's way. A walker wades through the balls and her body
 * shoves them in the step, the way most games let a character through light
 * debris. The pit's wall and rim are ordinary solids, to her and to everyone
 * (Jim, 11 December 2026: *"the walls are not solid (can run right through
 * them)"*): low enough that she steps over them (`BallPit`).
 */
const PEOPLE = 0x0001;
const SLIDER = 0x0002;
const LOOSE = 0x0004;
const ALL = 0xffff;
/** What no question sees: see the note above. */
const UNASKED = LOOSE;
/** A walker held up by a person in front of it ({@link Physics.noteHeldUp}): where it stands, which way it wants to go (unit, across up), how wide it is. */
export interface HeldUp {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly dirX: number;
  readonly dirY: number;
  readonly dirZ: number;
  readonly radius: number;
}
export const PEOPLE_GROUPS = ((PEOPLE << 16) | (ALL & ~SLIDER)) >>> 0;
/** Whether this is somebody walking ({@link PEOPLE_GROUPS}), whether or not the loose things are in play ({@link Physics.meetLoose}). */
export function isPerson(collider: Collider): boolean {
  return collider.collisionGroups() >>> 16 === PEOPLE;
}
/** How long the step that lets queries see a body put down is, seconds: long enough to step at all (a zero step rebuilds nothing). */
const SEE_PLACED_DT = 1e-6;
/** And with somebody jointed in the world (`Physics.seePlaced`), when the last frame was a paused one and so has no length to give, seconds. */
const FIRST_JOINED_DT = 1 / 60;
export const SLIDER_GROUPS = ((SLIDER << 16) | (ALL & ~PEOPLE)) >>> 0;
/**
 * **One of the crowd sliding down the slide** (`world/slide/roofRiders.ts`): a
 * slider that meets everything a slider meets but another slider. She can
 * board the chute from the top while one of the crowd is still on it, and two
 * bodies pressed together in a trough are a launch (`SlideBody`'s
 * `SPARE_LIFT` note) — so the crowd's sliders never touch hers.
 */
export const CROWD_SLIDER_GROUPS = ((SLIDER << 16) | (ALL & ~PEOPLE & ~SLIDER)) >>> 0;
/**
 * **A solid no slider meets**: a leg of the slide, whose flat top under the
 * sloping chute comes up to 6 cm through its floor. Everyone else meets it.
 */
export const UNDER_SLIDE_GROUPS = ((ALL << 16) | (ALL & ~SLIDER)) >>> 0;
/** A ball: meets everything. */
export const LOOSE_GROUPS = ((LOOSE << 16) | ALL) >>> 0;
/**
 * **What every question asked of the world sees**: everything but the loose
 * things. Pass it wherever a query or the
 * character controller takes collision groups; Rapier's default is every
 * collider, balls and all.
 */
export const ASK = ((ALL << 16) | (ALL & ~UNASKED)) >>> 0;
/** A question that does not count people as in the way: it sees everything else {@link ASK} does. */
export const ASK_PAST_PEOPLE = ((ALL << 16) | (ALL & ~PEOPLE & ~UNASKED)) >>> 0;

/** A standing body's size: a capsule `radius` round and `height` tall, feet to crown, stood along up. */
export interface BodyShape {
  readonly radius: number;
  readonly height: number;
}

/** Who a question about a body leaves out. */
export interface Asking {
  /** The asker's own body, which is never in its own way. */
  readonly exclude?: Collider | null;
  /** Whether people (her, the crowd, the pets) count as in the way. Yes unless said. */
  readonly people?: boolean;
}

/**
 * **The gap a character keeps between itself and everything**, metres: the
 * character controller's skin. A body put down is put a skin clear of the
 * floor, where the controller itself would leave it.
 */
export const SKIN = 0.01;
/**
 * How much of the skin a body asked "is it clear here?" must be clear by all
 * round: most of it, short of all — its feet are a skin over the floor there,
 * and a body a whole skin fatter would touch it.
 */
const CLEAR_OF_SKIN = 0.9;
/**
 * How far up from where it was let down a body is asked whether it fits,
 * metres: half a skin. See `fitsAt` for the measurement.
 */
const FIT_PLAY = SKIN / 2;
// flat-ok: a capsule's own axis in its own frame — Rapier's capsules stand along local +Y, and are turned onto up.
const _Y = /* @__PURE__ */ new Vector3(0, 1, 0);
const _askUp = /* @__PURE__ */ new Vector3();
const _askFrom = /* @__PURE__ */ new Vector3();
const _askTurn = /* @__PURE__ */ new Quaternion();

const _position = /* @__PURE__ */ new Vector3();
const _boxAt = /* @__PURE__ */ new Vector3();
const _boxHalf = /* @__PURE__ */ new Vector3();
const _rotation = /* @__PURE__ */ new Quaternion();
const _scale = /* @__PURE__ */ new Vector3();

/**
 * The longest step a free body takes in one go: a frame longer than this (a
 * tab coming back from the background) is taken as this long, so a slider
 * cannot jump a bend.
 */
export const MAX_STEP = 1 / 20;

/**
 * **The longest step while somebody is sliding down the chute**, seconds: a
 * longer frame is stepped in slices ({@link Physics.stepFinelyFor}). The
 * trough holds a slider step by step, so a long one let her gather speed the
 * trough would have rubbed off: at 20 fps she did 11.8 m/s where she does 7.8
 * at 60, took off at the bump 53 m down and cleared the wall of the bend after
 * it (#1142: the first ride after a load, whose frames are the longest).
 * Sliced, she tops out at 7.7-9.7 m/s at every rate from 15 to 60 fps. A
 * little longer than a 60 fps frame, so that one arriving late is not two.
 */
export const FINE_STEP = 1 / 50;

/** The slices a frame of `dt` seconds needs for none to be longer than {@link MAX_STEP}. */
export function substepsFor(dt: number): number {
  return Math.max(1, Math.ceil(dt / MAX_STEP - 1e-9));
}

/**
 * How many changes to the still world {@link Physics.forEachChangeSince} keeps.
 * A lazy room adds a few hundred solids at once; a reader further behind than
 * this reads the world again whole.
 */
const CHANGES_KEPT = 8192;

/** How high over the park {@link Physics.groundClear} looks down for the ground from: over everything built. */
const GROUND_ASK_FROM = 1000;
/** Where {@link Physics.groundClear} looks down from, over `(x, z)`: there, and a hair off it if that is a triangle's edge. */
const GROUND_RAY_NUDGES = [0, 1e-4] as const;

/**
 * The ways {@link Physics.shellRound} looks out from a point: six, each well
 * off the world's axes and each other, so no ray runs along a wall or down a
 * seam of a drawing made square to them. Unit length.
 */
const SHELL_RAYS: readonly (readonly [number, number, number])[] = [
  [0.8, 0.36, 0.48],
  [-0.64, 0.6, 0.48],
  [0.48, 0.6, -0.64],
  [-0.6, 0.48, -0.64],
  [0.36, -0.8, 0.48],
  [-0.48, -0.64, -0.6],
];
/** How far {@link Physics.shellRound}'s rays look, metres: further than any building is across. */
const SHELL_RAY_REACH = 150;
/** The most surfaces one ray counts across one solid before giving up. */
const SHELL_RAY_HITS = 64;
/** Along how many of the {@link SHELL_RAYS} a solid must be crossed an odd number of times to be round the point. */
const SHELL_RAYS_ODD = 5;
/** The box {@link Physics.shellRound} asks which solids hold the point with: the point, give or take a millimetre. */
const SHELL_POINT_BOX = { x: 1e-3, y: 1e-3, z: 1e-3 } as const;
/** How far past a surface a ray starts again: a millimetre, less than any drawn wall is thick. */
const SHELL_RAY_PAST = 1e-3;

export class Physics {
  readonly R: Rapier;
  readonly world: RAPIER_NS.World;
  private readonly info = new Map<number, SolidInfo>();
  private readonly movers = new Map<number, Mover>();
  private readonly moverOfCollider = new Map<number, Mover>();
  private readonly characters = new Set<CharacterBody>();
  private ownerNow = 'park';
  private pending: PendingSolid[] = [];
  /** Everybody's colliders, walking or sliding: who shoves the loose things about. */
  private readonly bodily = new Set<Collider>();
  private looseMet = true;
  /** Counts the engine's own steps, for whoever must wait for one. */
  steps = 0;
  /** Solids whose drawing had no volume to build a collider from. */
  readonly unbuildable: string[] = [];

  /**
   * **Which version of the still world this is** — bumped once for every
   * solid that never moves as it comes (built at a {@link flush}, or
   * {@link addStatic}) and as it goes ({@link remove}, {@link removeSolid}).
   * Sensors count (a closure is part of where the routes go); people and
   * movers do not: a body is posed every frame and a mover every step, and
   * nothing that reads the still world keeps them.
   *
   * What it is for: the route map (`world/NavGrid.ts`) is laid from the still
   * world once and kept, and a room that furnishes itself when she first walks
   * in (the arcade, the hotel's rooms) changes the world under it. A counter
   * every change goes through makes the map's "am I still right?" a comparison,
   * and {@link forEachChangeSince} says where, so it redoes only those cells.
   */
  private revisionNow = 0;
  /** The change log: per change since {@link changesFrom}, the collider (null once gone), its handle, and its plan extent. */
  private changeColliders: (Collider | null)[] = [];
  private changeHandles: number[] = [];
  private changeExtents: number[] = [];
  /** The revision just before the oldest change still in the log. */
  private changesFrom = 0;
  private readonly changeBounds = new Float64Array(4);

  constructor() {
    this.R = rapier();
    // No gravity in the engine: up is a direction per point (towards the
    // planet's centre outdoors), not one vector for the world. Characters fall
    // along their own up; a free body is pulled by whoever made it — a slider
    // piece by piece every step (`SlideBody.drive`), a ball by a steady force
    // set once (`BallPit`).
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
   * `groups`: who meets it, when not everyone does.
   */
  solid(drawn: Object3D | readonly Object3D[], shape: SolidShape, what: string, groups?: number): Solid {
    const solid = new Solid(what);
    const sources = (Array.isArray(drawn) ? drawn : [drawn]) as readonly Object3D[];
    this.pending.push({ solid, owner: this.ownerNow, pieces: () => drawnPieces(drawn), shape, drawn: sources.map((object) => ({ object })), ...(groups === undefined ? {} : { groups }) });
    return solid;
  }

  /** One solid per instance of an instanced mesh (`indices`, or all of them). */
  solidInstances(mesh: InstancedMesh, shape: SolidShape, what: string, indices?: readonly number[]): Solid[] {
    const which = indices ?? Array.from({ length: mesh.count }, (_, i) => i);
    return which.map((index) => {
      const solid = new Solid(what);
      this.pending.push({ solid, owner: this.ownerNow, pieces: () => [instancePiece(mesh, index)], shape, drawn: [{ object: mesh, instance: index }] });
      return solid;
    });
  }

  /**
   * **One solid per part of every instance**, for an instanced mesh whose
   * geometry is several parts merged into one draw: `parts` are those parts'
   * geometries in the mesh's own frame, as they were merged. Each part of each
   * instance is its own solid, as it would be were each part a mesh — a lamp's
   * foot, shaft and head, where one hull round the whole lamp would fill the
   * air round its shaft — and each is drawn by its instance
   * ({@link SolidInfo.drawn}).
   */
  solidInstanceParts(mesh: InstancedMesh, parts: readonly BufferGeometry[], shape: SolidShape, what: string | ((instance: number) => string)): Solid[] {
    const solids: Solid[] = [];
    for (let index = 0; index < mesh.count; index += 1) {
      for (const geometry of parts) {
        const solid = new Solid(typeof what === 'string' ? what : what(index));
        this.pending.push({ solid, owner: this.ownerNow, pieces: () => [{ geometry, matrix: instancePiece(mesh, index).matrix }], shape, drawn: [{ object: mesh, instance: index }] });
        solids.push(solid);
      }
    }
    return solids;
  }

  /**
   * **A solid of one part of a mesh drawn as several parts baked into one**
   * (`style/bake.ts`): `part` is that part's geometry in the first mesh's own
   * frame, as it was baked. A plain mesh's {@link solidInstanceParts}: a
   * ride lift's roof ball, baked into its frame to save its draws, is its own
   * solid rather than inside the frame's box. Drawn by `drawn`, every mesh of
   * it, as {@link solid}'s are. `off`: not solid until its collider is enabled —
   * a door as it stands open, which starts shut.
   */
  solidPart(drawn: Mesh | readonly Mesh[], part: BufferGeometry, shape: SolidShape, what: string, options: { readonly off?: true } = {}): Solid {
    const sources = (Array.isArray(drawn) ? drawn : [drawn]) as readonly Mesh[];
    const frame = sources[0];
    if (!frame) throw new Error(`${what}: a solid part needs the mesh it is drawn in`);
    const solid = new Solid(what);
    this.pending.push({
      solid,
      owner: this.ownerNow,
      pieces: () => {
        frame.updateWorldMatrix(true, false);
        return [{ geometry: part, matrix: frame.matrixWorld.clone() }];
      },
      shape,
      drawn: sources.map((object) => ({ object })),
      ...options,
    });
    return solid;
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
    const sources = (Array.isArray(parts) ? parts : [parts]) as readonly Object3D[];
    return this.addMover(object, [desc], what, sources.map((source) => ({ object: source })));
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

  /**
   * A body put somewhere by hand since the engine last stepped — far enough
   * that queries no longer find it ({@link seePlaced}).
   */
  private placedSinceStep = false;

  /** A body was put down, turned on, or teleported: the next question must see where (see {@link seePlaced}). */
  notePlaced(): void {
    this.placedSinceStep = true;
  }

  /**
   * **A body put down between steps is seen by the next question.** Rapier's
   * queries read a tree that only its step rebuilds, and a collider moved by
   * hand since the last step is in none of them — not where it was, not
   * where it is — until the next one (`scripts/physics/query-after-place.mts`:
   * a capsule moved 10 m is found at neither place). Her body put up on a
   * train carriage was a ghost to her own pets' put-downs that same frame:
   * they were stood inside her, and the step after shoved her 0.9 m off the
   * carriage (check:solids clause 13); check:exits measured the same shove as
   * 1.25-1.28 m frames. A step a microsecond long rebuilds the tree; the free
   * bodies (the slide's) are put back exactly as they were, so it moves
   * nothing. About 10 µs on seed 5's 3929 colliders.
   *
   * **With anybody on the slide it is a step as long as her last one, not a
   * microsecond.** A body put back is not a body left alone: the pushes at her
   * joints and against the chute that the solver starts the next step from are
   * the ones this step ended with, and a microsecond's are nothing like a
   * frame's. Her hips and neck then flung her: at 36 to 103 m/s, out of the
   * chute in the last bend, in 18 rides of 20 in the running game (#1142),
   * with only the chute touching her (a child of the crowd on the
   * rollercoaster then asked for one of these nearly every frame).
   * `check:slide-launch` rides her down with one asked for every few frames.
   */
  private seePlaced(): void {
    this.placedSinceStep = false;
    const free: { body: RigidBody; t: RAPIER_NS.Vector; r: RAPIER_NS.Rotation; v: RAPIER_NS.Vector; w: RAPIER_NS.Vector }[] = [];
    this.world.forEachRigidBody((body) => {
      // Asleep, it is not moved by any step: nothing to put back.
      if (body.isDynamic() && !body.isSleeping()) free.push({ body, t: body.translation(), r: body.rotation(), v: body.linvel(), w: body.angvel() });
    });
    const params = this.world.integrationParameters;
    const dt = params.dt;
    const joined = this.world.impulseJoints.len() > 0;
    params.dt = joined ? (dt > 0 ? dt : FIRST_JOINED_DT) : SEE_PLACED_DT;
    this.stepWorld();
    params.dt = dt;
    for (const { body, t, r, v, w } of free) {
      body.setTranslation(t, false);
      body.setRotation(r, false);
      body.setLinvel(v, false);
      body.setAngvel(w, false);
    }
  }

  /**
   * A collider, without the library's own copy of what it was made from. It
   * keeps the shape it was given to answer `collider.shape`, which nothing here
   * asks: the park's 2700 hulls and meshes are a million drawn vertices, 15 MB
   * the engine has already taken its own copy of. Asked, it reads one back.
   */
  private build(desc: ColliderDesc, body?: RigidBody): Collider {
    const collider = this.world.createCollider(desc, body);
    collider.clearShapeCache();
    const groups = collider.collisionGroups();
    const member = groups >>> 16;
    if (member === PEOPLE || member === SLIDER) {
      this.bodily.add(collider);
      if (!this.looseMet) collider.setCollisionGroups((groups & ~LOOSE) >>> 0);
    }
    return collider;
  }

  /**
   * **Whether people and the loose things meet at all.** Off, a child goes
   * through the ball pit's balls as if they were not there, and wakes none of
   * them; everything else about her is the same.
   */
  meetLoose(on: boolean): void {
    if (on === this.looseMet) return;
    this.looseMet = on;
    for (const collider of this.bodily) {
      const groups = collider.collisionGroups();
      collider.setCollisionGroups((on ? groups | LOOSE : groups & ~LOOSE) >>> 0);
    }
  }

  /** Everybody's colliders, walking or sliding, that are turned on. */
  forEachBodily(each: (collider: Collider) => void): void {
    for (const collider of this.bodily) if (collider.isEnabled()) each(collider);
  }

  /** Builds every solid registered since the last build, and steps so queries see them — and anything put down since ({@link seePlaced}). */
  flush(): void {
    if (this.pending.length === 0) {
      if (this.placedSinceStep) this.seePlaced();
      return;
    }
    const pending = this.pending;
    this.pending = [];
    for (const { solid, owner, pieces, shape, drawn: sources, groups, off } of pending) {
      const drawn = pieces();
      const desc = colliderFor(this.R, drawn, shape);
      if (!desc) {
        this.unbuildable.push(`${owner}: ${solid.what}`);
        continue;
      }
      if (groups !== undefined) desc.setCollisionGroups(groups);
      if (off) desc.setEnabled(false);
      const collider = this.build(desc);
      const warped = drawn.some((piece) => isBentOntoSphere(piece.geometry));
      this.info.set(collider.handle, warped ? { owner, what: solid.what, warped: true, drawn: sources } : { owner, what: solid.what, drawn: sources });
      solid.collider = collider;
      this.noteChange(collider, true);
    }
    this.stepWorld();
  }

  /**
   * A solid that never moves, from a shape described directly (an invisible
   * blocker, a test). `warped`: stood in the bent frame of a thing warped onto
   * the planet ({@link SolidInfo.warped}). `drawn`: what it was built from,
   * when its builder made it from a drawing ({@link SolidInfo.drawn}).
   */
  addStatic(desc: ColliderDesc, what: string, options: { readonly warped?: true; readonly track?: true; readonly drawn?: readonly DrawnSource[] } = {}): Collider {
    const collider = this.build(desc);
    this.info.set(collider.handle, {
      owner: this.ownerNow,
      what,
      ...(options.warped ? { warped: true } : {}),
      ...(options.track ? { track: true } : {}),
      ...(options.drawn ? { drawn: options.drawn } : {}),
    });
    this.noteChange(collider, true);
    return collider;
  }

  /** See {@link revision}. */
  get revision(): number {
    return this.revisionNow;
  }

  /**
   * **Every change to the still world since `revision`**, oldest first:
   * `visit` gets its plan extent, the collider (`null` when it is going, or
   * has gone since), and its handle. False when the log no longer reaches
   * back that far ({@link CHANGES_KEPT}) and the reader must read the world
   * again whole.
   */
  forEachChangeSince(
    revision: number,
    visit: (minX: number, minZ: number, maxX: number, maxZ: number, collider: Collider | null, handle: number) => void,
  ): boolean {
    if (revision < this.changesFrom || revision > this.revisionNow) return false;
    for (let r = revision; r < this.revisionNow; r += 1) {
      const i = r - this.changesFrom;
      const e = i * 4;
      visit(
        this.changeExtents[e] ?? 0,
        this.changeExtents[e + 1] ?? 0,
        this.changeExtents[e + 2] ?? 0,
        this.changeExtents[e + 3] ?? 0,
        this.changeColliders[i] ?? null,
        this.changeHandles[i] ?? -1,
      );
    }
    return true;
  }

  /** Records one still collider coming (`added`) or going; see {@link revision}. */
  private noteChange(collider: Collider, added: boolean): void {
    if (!isStill(collider)) return;
    const bounds = this.changeBounds;
    if (!colliderBounds(collider, bounds)) bounds.set([-Infinity, -Infinity, Infinity, Infinity]);
    if (!added) {
      // Whoever reads an older entry for it must find it gone.
      for (let i = this.changeColliders.length - 1; i >= 0; i -= 1) {
        if (this.changeColliders[i] === collider) this.changeColliders[i] = null;
      }
    }
    this.changeColliders.push(added ? collider : null);
    this.changeHandles.push(collider.handle);
    this.changeExtents.push(bounds[0] ?? 0, bounds[1] ?? 0, bounds[2] ?? 0, bounds[3] ?? 0);
    this.revisionNow += 1;
    if (this.changeColliders.length > CHANGES_KEPT * 2) {
      const drop = this.changeColliders.length - CHANGES_KEPT;
      this.changeColliders.splice(0, drop);
      this.changeHandles.splice(0, drop);
      this.changeExtents.splice(0, drop * 4);
      this.changesFrom += drop;
    }
  }

  /**
   * A solid that moves with a drawn object. `descs` are shaped in the
   * object's own frame (its world scale baked in; see `solids.ts`); the body
   * is posed from `object.matrixWorld` at every {@link step}.
   */
  addMover(object: Object3D, descs: readonly ColliderDesc[], what: string, drawn?: readonly DrawnSource[]): Mover {
    object.updateWorldMatrix(true, false);
    const now = object.matrixWorld.clone();
    now.decompose(_position, _rotation, _scale);
    const body = this.world.createRigidBody(
      this.R.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(_position.x, _position.y, _position.z)
        .setRotation({ x: _rotation.x, y: _rotation.y, z: _rotation.z, w: _rotation.w }),
    );
    const colliders = descs.map((desc) => {
      const collider = this.build(desc, body);
      this.info.set(collider.handle, drawn ? { owner: this.ownerNow, what, drawn } : { owner: this.ownerNow, what });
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
   * **A free body**: one the engine moves, by the pushes it is given, what it
   * runs into and the joints it hangs on: the pieces of a child sliding down
   * the slide (`slide/SlideBody.ts`) and the ball pit's balls
   * (`building/BallPit.ts`). Posed at `(x, y, z)`, turned by `rotation`.
   *
   * `ccd`, **off unless said**: Rapier's continuous collision detection,
   * which sweeps a body between steps and, where it would hit something,
   * re-solves it in a sub-step of what is left. It was on for her on the
   * slide, so she could not pass through the chute's thin trough in one step,
   * and in the ball pit it blew her up (#906): a ball caught between her and
   * the pit's floor, re-solved over a sliver of a step, flung her at 110 m/s
   * (park 5 at 60 fps; park 10 at 20 or 30 fps, 136 m/s). Without it her
   * ride down the chute measured the same on all sixteen parks at 20, 30, 60
   * and 120 fps — the same speeds at the mouth, and the same few low-frame-
   * rate rides thrown out of it either way (`scripts/physics/slide-ride.mts`)
   * — because she never comes at the trough fast: she lies in it, touching
   * it, every step. A ball never needed it: it moves less than its own radius
   * in a step.
   */
  addFreeBody(
    x: number,
    y: number,
    z: number,
    rotation: { readonly x: number; readonly y: number; readonly z: number; readonly w: number },
    desc: ColliderDesc,
    what: string,
    ccd = false,
  ): { readonly body: RigidBody; readonly collider: Collider } {
    const body = this.world.createRigidBody(
      this.R.RigidBodyDesc.dynamic()
        .setTranslation(x, y, z)
        .setRotation({ x: rotation.x, y: rotation.y, z: rotation.z, w: rotation.w })
        .setCcdEnabled(ccd),
    );
    const collider = this.build(desc, body);
    this.info.set(collider.handle, { owner: this.ownerNow, what });
    return { body, collider };
  }

  /** Takes a free body out of the world for good. */
  removeFreeBody(body: RigidBody): void {
    for (let i = 0; i < body.numColliders(); i += 1) {
      this.info.delete(body.collider(i).handle);
      this.bodily.delete(body.collider(i));
    }
    this.world.removeRigidBody(body);
  }

  /** Takes a solid out of the world for good. */
  remove(collider: Collider): void {
    this.noteChange(collider, false);
    this.info.delete(collider.handle);
    this.bodily.delete(collider);
    this.moverOfCollider.delete(collider.handle);
    this.world.removeCollider(collider, false);
  }

  /** Takes a mover and all its colliders out of the world for good. */
  removeMover(mover: Mover): void {
    for (const collider of mover.colliders) {
      this.info.delete(collider.handle);
      this.bodily.delete(collider);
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
  /** Who is in the chute: see {@link stepFinelyFor}. */
  private readonly finely = new Map<object, number>();

  /**
   * `who` is sliding down the chute, or no longer is: while anybody is, no
   * step is longer than `longest` seconds, 0 for no longer. Not for as long as she is a free
   * body: out in the ball pit every ball is awake, and stepping them twice a
   * frame is dear on a slow phone and buys her landing nothing.
   */
  stepFinelyFor(who: object, longest: number): void {
    if (longest > 0) this.finely.set(who, longest);
    else this.finely.delete(who);
  }

  /**
   * **Who is in whose way, this frame**: a walker (her, a child of the
   * crowd, a companion) whose walk a person in front of it took mostly away
   * (`CharacterBody.move`), by the collider of the one in the way. Read by
   * whoever can step aside (`ParadeMember.stepAside`); forgotten each step.
   */
  private readonly inTheWay = new Map<number, HeldUp>();

  /** `walker` was held up this frame by `by`, a person in front of it. */
  noteHeldUp(by: Collider, walker: HeldUp): void {
    this.inTheWay.set(by.handle, walker);
  }

  /** The walker `me` is in the way of this frame, if any. */
  heldUpBy(me: Collider): HeldUp | undefined {
    return this.inTheWay.get(me.handle);
  }

  /**
   * Everything has moved this frame: the world catches up. `substeps` slices
   * the frame's `dt` for the free bodies — a fast-forwarded frame
   * (`entities/timeWarp.ts`) is longer than {@link MAX_STEP}, and sliced it is
   * simulated rather than slowed down ({@link substepsFor}). Movers are placed
   * once, at the frame's end, and riders carried once, by the whole frame's
   * motion.
   */
  step(dt = 1 / 60, substeps = 1): void {
    this.inTheWay.clear();
    this.flush();
    const slices = Math.max(1, Math.floor(substeps), this.finely.size > 0 ? Math.ceil(dt / Math.min(...this.finely.values()) - 1e-9) : 1);
    this.world.integrationParameters.dt = Math.min(Math.max(dt / slices, 0), MAX_STEP);
    for (const mover of this.movers.values()) {
      mover.was.copy(mover.now);
      mover.object.updateWorldMatrix(true, false);
      mover.now.copy(mover.object.matrixWorld);
      // **Not moved, not written**: a body written is a body moved, to the
      // engine, and everything touching it is woken — a child of the crowd
      // standing in the ball pit kept all its balls awake for as long as she
      // stood there.
      if (mover.now.equals(mover.was)) continue;
      mover.now.decompose(_position, _rotation, _scale);
      // Placed, not driven: a body given a *next* pose gets the velocity
      // that pose implies, and the character controller would then add that
      // velocity to anybody standing on it as well as {@link CharacterBody}'s
      // own carry. Riders are carried once, exactly, by the drawn object's
      // own motion (`CharacterBody.afterStep`).
      mover.body.setTranslation(_position, false);
      mover.body.setRotation(_rotation, false);
    }
    for (let slice = 0; slice < slices; slice += 1) this.stepWorld();
    for (const character of this.characters) character.afterStep();
  }

  /**
   * **Whatever may be moving in a box** (half sizes `hx`, `hy`, `hz` round
   * `(x, y, z)`, square to the world): people, loose things and movers, by the
   * engine's own index of the world, as of the last step. Not a question of
   * what is in anybody's way, so it sees the loose things {@link ASK} leaves out.
   */
  moversIn(x: number, y: number, z: number, hx: number, hy: number, hz: number, each: (collider: Collider) => void): void {
    this.eachMover = each;
    this.world.collidersWithAabbIntersectingAabb(_boxAt.set(x, y, z), _boxHalf.set(hx, hy, hz), this.ifMover);
  }

  private eachMover: (collider: Collider) => void = () => undefined;
  private readonly ifMover = (collider: Collider): boolean => {
    const member = collider.collisionGroups() >>> 16;
    if (collider.isEnabled() && !collider.isSensor() && (member === PEOPLE || member === SLIDER || member === LOOSE || this.moverOfCollider.has(collider.handle))) this.eachMover(collider);
    return true;
  };

  /** Steps the engine itself; see the class note for why not `World.step`. */
  stepWorld(): void {
    this.placedSinceStep = false;
    this.steps += 1;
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

  // ---------------------------------------------------------------- questions

  private readonly bodies = new Map<string, { readonly capsule: RAPIER_NS.Capsule; readonly clear: RAPIER_NS.Capsule }>();

  /** The capsules a body of `shape` is asked about with: as it is, and a skin fatter. */
  private bodyOf(shape: BodyShape): { readonly capsule: RAPIER_NS.Capsule; readonly clear: RAPIER_NS.Capsule } {
    const key = `${shape.radius}:${shape.height}`;
    let body = this.bodies.get(key);
    if (!body) {
      const half = Math.max(0, shape.height / 2 - shape.radius);
      body = { capsule: new this.R.Capsule(half, shape.radius), clear: new this.R.Capsule(half, shape.radius + SKIN * CLEAR_OF_SKIN) };
      this.bodies.set(key, body);
    }
    return body;
  }

  /** The body's middle and turn, stood along up with its feet at `(x, y, z)`. */
  private standAt(shape: BodyShape, x: number, y: number, z: number): Vector3 {
    upFor(x, y, z, _askUp);
    _askFrom.set(x, y, z).addScaledVector(_askUp, shape.height / 2);
    _askTurn.setFromUnitVectors(_Y, _askUp);
    return _askUp;
  }

  /**
   * **Is a body of `shape` clear of everything, standing with its feet at
   * `(x, y, z)`?** Clear by most of a skin, as a character controller keeps
   * itself. Sensors (triggers) are never in the way.
   */
  standsClear(shape: BodyShape, x: number, y: number, z: number, asking: Asking = {}): boolean {
    return this.clearAt(shape, x, y, z, asking, false);
  }

  /**
   * {@link standsClear}, and with `measured`, every solid the overlap test
   * names asked its true distance: only nearer than the clear capsule is in
   * the way (a solid named with nothing of it within two skins — her body
   * wholly inside it — still is).
   *
   * **For a body just let down** ({@link fitsAt}). The drop leaves it a skin
   * off what it lands on, a tenth of a skin outside the clear capsule, and
   * Rapier's yes/no overlap of a capsule with a mesh is not exact to that
   * millimetre: at the foot of seed 5's bridge ramp a body let down 10.0 mm
   * off the bridge's mesh overlapped it at 9.0 mm and not at 9.5 mm, and only
   * in some processes, so the same point was standable in one run and not in
   * the next (#891). The drop measured the distance; so must the question
   * about where it left the body. Measuring was not enough on its own — the
   * drop's own resting distance wanders by more than that tenth of a skin —
   * which is why `fitsAt` also asks from half a skin higher.
   */
  private clearAt(shape: BodyShape, x: number, y: number, z: number, asking: Asking, measured: boolean): boolean {
    this.flush();
    this.standAt(shape, x, y, z);
    const body = this.bodyOf(shape);
    let clear = true;
    this.world.intersectionsWithShape(
      _askFrom,
      _askTurn,
      body.clear,
      (collider) => {
        if (measured) {
          const contact = collider.contactShape(body.capsule, _askFrom, _askTurn, 2 * SKIN);
          if (contact !== null && contact.distance >= SKIN * CLEAR_OF_SKIN) return true;
        }
        clear = false;
        return false;
      },
      this.R.QueryFilterFlags.EXCLUDE_SENSORS,
      asking.people === false ? ASK_PAST_PEOPLE : ASK,
      asking.exclude ?? undefined,
    );
    return clear;
  }

  /** The balls {@link sweepClear} asks with, by radius. */
  private readonly sweepBalls = new Map<number, RAPIER_NS.Ball>();

  /**
   * **Does a ball `radius` round, carried straight from `(fromX, fromY,
   * fromZ)` to `(toX, toY, toZ)`, meet nothing solid on the way?** Sensors are
   * never in the way; people are unless asked otherwise. What a body that
   * leaves its feet (a pet's hop into its bed) asks of the air it crosses.
   */
  sweepClear(radius: number, fromX: number, fromY: number, fromZ: number, toX: number, toY: number, toZ: number, asking: Asking = {}): boolean {
    if (Math.hypot(toX - fromX, toY - fromY, toZ - fromZ) < 1e-9) {
      this.flush();
      return this.world.intersectionWithShape({ x: fromX, y: fromY, z: fromZ }, { x: 0, y: 0, z: 0, w: 1 }, this.sweepBall(radius), this.R.QueryFilterFlags.EXCLUDE_SENSORS, asking.people === false ? ASK_PAST_PEOPLE : ASK, asking.exclude ?? undefined) === null;
    }
    return this.sweepMeets(radius, fromX, fromY, fromZ, toX, toY, toZ, asking) === null;
  }

  /** {@link sweepClear}'s ball: the first solid it meets on the way and how far along that is, metres, or `null`. */
  sweepMeets(radius: number, fromX: number, fromY: number, fromZ: number, toX: number, toY: number, toZ: number, asking: Asking = {}): { readonly collider: Collider; readonly distance: number } | null {
    this.flush();
    const dx = toX - fromX;
    const dy = toY - fromY;
    const dz = toZ - fromZ;
    const length = Math.hypot(dx, dy, dz);
    if (length < 1e-9) return null;
    const hit = this.world.castShape(
      { x: fromX, y: fromY, z: fromZ },
      { x: 0, y: 0, z: 0, w: 1 },
      { x: dx / length, y: dy / length, z: dz / length },
      this.sweepBall(radius),
      0,
      length,
      true,
      this.R.QueryFilterFlags.EXCLUDE_SENSORS,
      asking.people === false ? ASK_PAST_PEOPLE : ASK,
      asking.exclude ?? undefined,
    );
    return hit && { collider: hit.collider, distance: hit.time_of_impact };
  }

  private sweepBall(radius: number): RAPIER_NS.Ball {
    let ball = this.sweepBalls.get(radius);
    if (!ball) {
      ball = new this.R.Ball(radius);
      this.sweepBalls.set(radius, ball);
    }
    return ball;
  }

  /**
   * **The floor a body of `shape` lands on**, dropped along -up from feet at
   * `(x, y, z)` no further than `distance`: where its feet stop, a skin clear
   * of the floor (where a character controller leaves them), or `null` with
   * nothing there or the body already within a skin of something where it
   * starts.
   */
  floorBelow(shape: BodyShape, x: number, y: number, z: number, distance: number, asking: Asking = {}): { x: number; y: number; z: number; readonly collider: Collider } | null {
    this.flush();
    const up = this.standAt(shape, x, y, z);
    const hit = this.world.castShape(
      _askFrom,
      _askTurn,
      { x: -up.x, y: -up.y, z: -up.z },
      this.bodyOf(shape).capsule,
      SKIN,
      distance,
      true,
      this.R.QueryFilterFlags.EXCLUDE_SENSORS,
      asking.people === false ? ASK_PAST_PEOPLE : ASK,
      asking.exclude ?? undefined,
    );
    if (!hit || hit.time_of_impact <= 0) return null;
    const t = hit.time_of_impact;
    return { x: x - up.x * t, y: y - up.y * t, z: z - up.z * t, collider: hit.collider };
  }

  /**
   * **Where a body of `shape` could stand, nearest `(x, y, z)`**: the spot
   * itself if there is a floor under it within a step of `y` and the body fits
   * there, else the nearest such spot on rings `ringStep` apart out to `reach`
   * metres; `null` if there is none. How most games find a spot to put a
   * character down: drop its body onto the floor and see whether it fits.
   * `accepts`, given, must also take the spot (the put-down's "and she can
   * walk away from it").
   */
  standingSpot(
    shape: BodyShape,
    x: number,
    y: number,
    z: number,
    reach: number,
    asking: Asking = {},
    ringStep = 0.25,
    accepts?: (spot: { x: number; y: number; z: number }) => boolean,
  ): { x: number; y: number; z: number } | null {
    const here = this.fitsAt(shape, x, y, z, asking);
    if (here && (!accepts || accepts(here))) return here;
    // Round it on the ground's own lean: at one flat height, 1.5 m uphill was
    // near enough a step higher for a pet to be stood on the balloon's basket.
    const up = upFor(x, y, z, new Vector3());
    for (let ring = ringStep; ring <= reach + 1e-9; ring += ringStep) {
      const samples = Math.max(8, Math.round((ring * Math.PI * 2) / ringStep));
      for (let i = 0; i < samples; i += 1) {
        const angle = (i / samples) * Math.PI * 2;
        const dx = Math.cos(angle) * ring;
        const dz = Math.sin(angle) * ring;
        const spot = this.fitsAt(shape, x + dx, y - (up.x * dx + up.z * dz) / up.y, z + dz, asking);
        if (spot && (!accepts || accepts(spot))) return spot;
      }
    }
    return null;
  }

  /**
   * The floor under `(x, z)` within a step of `y`, if a body of `shape` fits standing on it.
   *
   * **Asked {@link FIT_PLAY} up from where the drop left it, not there.** The
   * drop leaves the body a skin off its floor only to within Rapier's own
   * precision: let down at 5157 points of seed 2's park it came to rest 8.6 to
   * 10.8 mm off, and "clear by {@link CLEAR_OF_SKIN} of a skin" (9 mm) was
   * then deciding, by that noise, whether the floor it had just been stood on
   * was in its way — one point refused by its own floor, two whose answer
   * flipped 0.2 mm either side, a Rail Race rival "not on clear ground" on
   * seed 2 and the foot of seed 5's bridge ramp in some runs and not others
   * (#891). Half a skin up, the floor is ~4 mm clear of the question on every
   * slope she can stand on, so nothing ties on it; walls beside her are
   * asked exactly as before. The floor returned is still the one she lands on.
   */
  private fitsAt(shape: BodyShape, x: number, y: number, z: number, asking: Asking): { x: number; y: number; z: number } | null {
    const up = upFor(x, y, z, new Vector3());
    const step = BUILDING_STEP_UP;
    // People are never the floor, only in the way: a pet once came off the
    // balloon perched on the next one's shoulder, 0.7 m up (#1046).
    const floor = this.floorBelow(shape, x + up.x * step, y + up.y * step, z + up.z * step, step * 2, { ...asking, people: false });
    if (floor === null || this.info.get(floor.collider.handle)?.track) return null;
    upFor(floor.x, floor.y, floor.z, up);
    const asked = { x: floor.x + up.x * FIT_PLAY, y: floor.y + up.y * FIT_PLAY, z: floor.z + up.z * FIT_PLAY };
    if (!this.clearAt(shape, asked.x, asked.y, asked.z, asking, true)) return null;
    return floor;
  }

  /**
   * **The ground under a point**: the first solid straight down along -up from
   * `(x, y, z)`, no further than `reach`, and what it is. People are not
   * ground unless asked (`people: true`); triggers never are. A point already
   * inside a solid finds that solid's top only if it is hollow to the ray — ask
   * from above what you want to find.
   */
  groundBelow(
    x: number,
    y: number,
    z: number,
    reach: number,
    asking: Asking = {},
  ): { readonly x: number; readonly y: number; readonly z: number; readonly collider: Collider } | null {
    this.flush();
    const up = upFor(x, y, z, _askUp);
    const ray = new this.R.Ray({ x, y, z }, { x: -up.x, y: -up.y, z: -up.z });
    const hit = this.world.castRay(
      ray,
      reach,
      false,
      this.R.QueryFilterFlags.EXCLUDE_SENSORS,
      asking.people === true ? ASK : ASK_PAST_PEOPLE,
      asking.exclude ?? undefined,
    );
    if (!hit) return null;
    const t = hit.timeOfImpact;
    return { x: x - up.x * t, y: y - up.y * t, z: z - up.z * t, collider: hit.collider };
  }

  /**
   * **How far along a line the first thing that never moves is**, metres, or
   * `null` for nothing within `reach`: a roof, a tree, a rail, the ground —
   * never a person, a train or a trigger. The direction is a unit one.
   */
  stillBelow(x: number, y: number, z: number, dx: number, dy: number, dz: number, reach: number): number | null {
    this.flush();
    const ray = (this._stillRay ??= new this.R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }));
    ray.origin = { x, y, z };
    ray.dir = { x: dx, y: dy, z: dz };
    const hit = this.world.castRay(ray, reach, true, this.R.QueryFilterFlags.EXCLUDE_SENSORS, ASK_PAST_PEOPLE, undefined, undefined, isStill);
    return hit ? hit.timeOfImpact : null;
  }

  private _stillRay: RAPIER_NS.Ray | null = null;

  /**
   * **Is anything drawn on the way** from `origin` along the unit `direction`,
   * before `reach` metres: a wall, a roof, a hill, a train. Not `thing` or any
   * part of it, not a person, and not a solid nobody sees (a tall wall round a
   * room, a storey that is put away).
   */
  hides(origin: Readonly<Vector3>, direction: Readonly<Vector3>, reach: number, thing: Object3D | null): boolean {
    this.flush();
    const ray = (this._stillRay ??= new this.R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }));
    ray.origin = origin;
    ray.dir = direction;
    this.hidesWhat = thing;
    return this.world.castRay(ray, reach, true, this.R.QueryFilterFlags.EXCLUDE_SENSORS, ASK_PAST_PEOPLE, undefined, undefined, this.couldHide) !== null;
  }

  private hidesWhat: Object3D | null = null;
  private readonly couldHide = (collider: Collider): boolean =>
    this.info.get(collider.handle)?.drawn?.some(({ object }) => {
      for (let at: Object3D | null = object; at; at = at.parent) if (!at.visible || at === this.hidesWhat) return false;
      return true;
    }) === true;

  /**
   * **The solid built of its own triangles that closes round `(x, y, z)`**, or
   * `null`: a point inside a hollow drawn shell — a crystal of the hotel, the
   * Reptile House's head — where a body fits, touching nothing, and nothing
   * would ever push it out (a mesh is only its surface).
   *
   * The way a renderer or a mesh tool tells inside from outside: a ray from
   * the point crosses a closed surface an odd number of times from inside and
   * an even number from outside, whichever way it goes. Each solid whose box
   * holds the point is asked on its own, along the {@link SHELL_RAYS}, and is
   * round the point when it is crossed an odd number of times along
   * {@link SHELL_RAYS_ODD} of them. One solid at a time, because where two
   * pieces share a surface (a spire grown out of the tower's trunk) a ray cast
   * at both stops at one and steps past the other's crossing unseen. Five of
   * six, not six, so one ray that grazes an edge cannot hide a shell. A
   * drawing that does not close (an awning, a porch roof) is crossed oddly
   * only along the rays that happen to meet it, and two of the six look down,
   * under any roof. Only
   * solids that never move and are their own triangles (`'mesh'`), and not
   * the ground. A ray stops at {@link SHELL_RAY_REACH}.
   */
  shellRound(x: number, y: number, z: number): Collider | null {
    this.flush();
    const R = this.R;
    const ray = (this._shellRay ??= new R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }));
    const shells: Collider[] = [];
    this.world.collidersWithAabbIntersectingAabb({ x, y, z }, SHELL_POINT_BOX, (c) => {
      if (c.shapeType() === R.ShapeType.TriMesh && !c.isSensor() && isStill(c) && this.info.get(c.handle)?.what !== 'ground') shells.push(c);
      return true;
    });
    for (const shell of shells) {
      const only = (c: Collider): boolean => c.handle === shell.handle;
      let odd = 0;
      for (const [dx, dy, dz] of SHELL_RAYS) {
        let crossings = 0;
        let ox = x;
        let oy = y;
        let oz = z;
        let left = SHELL_RAY_REACH;
        for (let n = 0; n < SHELL_RAY_HITS && left > 0; n += 1) {
          ray.origin = { x: ox, y: oy, z: oz };
          ray.dir = { x: dx, y: dy, z: dz };
          const hit = this.world.castRay(ray, left, false, undefined, undefined, undefined, undefined, only);
          if (!hit) break;
          crossings += 1;
          // On past the surface it crossed, by less than any wall is thick.
          const t = hit.timeOfImpact + SHELL_RAY_PAST;
          ox += dx * t;
          oy += dy * t;
          oz += dz * t;
          left -= t;
        }
        if (crossings % 2 === 1) odd += 1;
      }
      if (odd >= SHELL_RAYS_ODD) return shell;
    }
    return null;
  }

  private _shellRay: RAPIER_NS.Ray | null = null;
  private _restRay: RAPIER_NS.Ray | null = null;

  /**
   * **Where a body of `shape` rests on the floor under `(x, z)`, if it fits
   * there**: the floor straight down from `climb` over `y`, no further than
   * `climb` under it, no steeper than `steepest` degrees — and the body stood
   * on it, its rounded bottom resting on the floor's slope a skin clear (as a
   * character controller leaves it), touching nothing. Its feet and the
   * floor, or `null` when there is no such floor or the body does not fit.
   *
   * **Touching nothing, not clear by a skin** ({@link standsClear}): a floor
   * is not flat under a whole body — terrain rises a millimetre or two across
   * a child's width — and a body a skin over the floor under its middle was
   * within most of a skin of it on one point in forty of the park's open
   * ground for her width (measured 8 Dec 2026).
   * A body let down instead (a shape cast) is exact, and costs twice the ray
   * (11 µs against 6: ~160 µs a frame for the crowd).
   *
   * The question a body walking open ground asks instead of a sweep: a ray
   * and one "does it touch anything?" (`scripts/physics/crowd-lab3.mts`:
   * about 7 µs on the park's ground, against ~90 for a controller's move).
   * Anything it cannot answer yes to — a kerb, a wall, somebody in the way, a
   * drop — is the controller's.
   */
  restsAt(
    shape: BodyShape,
    x: number,
    y: number,
    z: number,
    climb: number,
    steepest: number,
    asking: Asking = {},
  ): { readonly x: number; readonly y: number; readonly z: number; readonly floor: Collider } | null {
    this.flush();
    const up = upFor(x, y, z, _askUp);
    const ray = (this._restRay ??= new this.R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }));
    ray.origin = { x: x + up.x * climb, y: y + up.y * climb, z: z + up.z * climb };
    ray.dir = { x: -up.x, y: -up.y, z: -up.z };
    const hit = this.world.castRayAndGetNormal(
      ray,
      climb * 2,
      false,
      this.R.QueryFilterFlags.EXCLUDE_SENSORS,
      ASK_PAST_PEOPLE,
      asking.exclude ?? undefined,
    );
    if (!hit) return null;
    const n = hit.normal;
    const cos = Math.abs(n.x * up.x + n.y * up.y + n.z * up.z);
    if (cos < Math.cos((steepest * Math.PI) / 180)) return null;
    // Its round bottom touches a slope `θ` where the slope rises under its
    // middle by `r / cos θ − r`: lifted that much, and a skin, it rests.
    const along = climb - hit.timeOfImpact + shape.radius / cos - shape.radius + SKIN;
    const fx = x + up.x * along;
    const fy = y + up.y * along;
    const fz = z + up.z * along;
    this.standAt(shape, fx, fy, fz);
    let touches = false;
    this.world.intersectionsWithShape(
      _askFrom,
      _askTurn,
      this.bodyOf(shape).capsule,
      () => {
        touches = true;
        return false;
      },
      this.R.QueryFilterFlags.EXCLUDE_SENSORS,
      asking.people === false ? ASK_PAST_PEOPLE : ASK,
      asking.exclude ?? undefined,
    );
    return touches ? null : { x: fx, y: fy, z: fz, floor: hit.collider };
  }

  /** The columns {@link groundClear} asks with, by size. */
  private readonly columns = new Map<string, RAPIER_NS.Cylinder>();

  /**
   * **Is the ground clear here?** Nothing but the ground itself in a column
   * `radius` round, standing on the ground at `(x, z)` and `height` tall
   * along up: what a placement asks before it builds something on the ground,
   * or sends somebody to stand there. The ground is the park's drawn terrain
   * (`'ground'`); any other floor on it (a deck, a platform, a bridge's ramp)
   * is something built there, and is in the way. So is ground the routes
   * keep off where nothing drawn stands — a closure, the railway's corridor:
   * a sensor, which no body meets but nothing is put on. No ground under
   * `(x, z)` is not clear. People are not in the way unless asked
   * (`people: true`).
   *
   * A solid made of its own triangles (`'mesh'`) is in the way only where the
   * column meets them: a column wholly inside a hollow shell reads clear, so a
   * placement keeps out of buildings by their ground claims, as it always has.
   */
  groundClear(x: number, z: number, radius: number, height: number, asking: Asking = {}): boolean {
    let clear = true;
    const onGround = this.onTheGround(x, z, radius, height, asking, () => {
      clear = false;
      return false;
    });
    return onGround && clear;
  }

  /**
   * **What is in the way here** — every collider {@link groundClear} would
   * find in the column, for a measure that has to say what stopped it; or
   * `null` where there is no ground under `(x, z)`.
   */
  groundBlockers(x: number, z: number, radius: number, height: number, asking: Asking = {}): Collider[] | null {
    const found: Collider[] = [];
    const onGround = this.onTheGround(x, z, radius, height, asking, (c) => {
      found.push(c);
      return true;
    });
    return onGround ? found : null;
  }

  /** {@link groundClear}'s column, every collider in it handed to `each` (return `false` to stop); `false` where there is no ground. */
  private onTheGround(x: number, z: number, radius: number, height: number, asking: Asking, each: (collider: Collider) => boolean): boolean {
    this.flush();
    const R = this.R;
    const isGround = (c: Collider): boolean => this.info.get(c.handle)?.what === 'ground';
    // Plumb down onto the ground at (x, z): a ray along -up from far over it
    // would land on a different (x, z), the up turning with the planet. A ray
    // straight down an edge of the ground's triangles misses both of them —
    // every point on x = 0 or z = 0 did (seed 5: 893 of 113,369 points 0.5 m
    // apart) — so a miss is asked again a tenth of a millimetre over.
    let ground: RAPIER_NS.RayColliderHit | null = null;
    for (const nudge of GROUND_RAY_NUDGES) {
      ground = this.world.castRay(
        new R.Ray({ x: x + nudge, y: GROUND_ASK_FROM, z: z + nudge }, { x: 0, y: -1, z: 0 }),
        2 * GROUND_ASK_FROM,
        true,
        R.QueryFilterFlags.EXCLUDE_SENSORS,
        undefined,
        undefined,
        undefined,
        isGround,
      );
      if (ground) break;
    }
    if (!ground) return false;
    const y = GROUND_ASK_FROM - ground.timeOfImpact;
    const up = upFor(x, y, z, _askUp);
    _askFrom.set(x, y, z).addScaledVector(up, height / 2);
    _askTurn.setFromUnitVectors(_Y, up);
    const key = `${radius}:${height}`;
    let column = this.columns.get(key);
    if (!column) {
      column = new R.Cylinder(height / 2, radius);
      this.columns.set(key, column);
    }
    this.world.intersectionsWithShape(
      _askFrom,
      _askTurn,
      column,
      each,
      undefined,
      asking.people === true ? ASK : ASK_PAST_PEOPLE,
      asking.exclude ?? undefined,
      undefined,
      (c) => !isGround(c),
    );
    return true;
  }

  /** Frees the engine's memory. The world cannot be used afterwards. */
  dispose(): void {
    this.pending = [];
    this.characters.clear();
    this.movers.clear();
    this.moverOfCollider.clear();
    this.info.clear();
    this.bodily.clear();
    this.world.free();
  }
}
