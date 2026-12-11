import {
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  Quaternion,
  Sphere,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { PALETTE } from '../../core/palette';
import { castAndReceive, softMaterial } from './parts';
import { BALL_PIT_COUNT, PLANET_PULL } from '../../core/constants';
import {
  BALL_PIT_DEPTH,
  BALL_PIT_RADIUS,
  BALL_PIT_WALL_FOOT_RADIUS,
  BALL_PIT_WALL_SIDES,
  BALL_PIT_WALL_TOP_RADIUS,
} from './layout';
import { KEEPS_IN_GROUPS, LOOSE_GROUPS, type Physics, type RigidBody } from '../../physics/Physics';
import { colliderFor, drawnPieces } from '../../physics/solids';
import type { Player } from '../../entities/Player';

/** The bowl takes light but does not cast: it sits in its own hole. */
function receiveOnly(mesh: Mesh): Mesh {
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return mesh;
}

/** How big a ball is, metres: about the size of her head. */
const BALL_RADIUS = 0.28;

/**
 * **A ball, as the physics has it: a hollow plastic ball.** Light, so anything
 * moving into it shoves it easily and it leaves faster than what hit it; slowed
 * by the air, so it floats down rather than flying like a cannonball (it falls
 * no faster than 9.81 / 0.4 ≈ 25 m/s, and is a long way off that when it
 * lands); bouncy. Set by eye from frames of her landing off the giant slide.
 */
/** What one weighs, kg: a beach ball's, next to her 21 kg. */
const BALL_MASS = 0.06;
/** How fast the air takes its speed away, per second (Rapier's linear damping): the floatiness. */
const BALL_AIR = 0.4;
/** How fast its spin dies, per second. */
const BALL_SPIN_DAMPING = 0.8;
/** How much of a hit it gives back. */
const BALL_BOUNCE = 0.7;
/** How much it grips what it rolls on. */
const BALL_GRIP = 0.4;

/**
 * **How much the pit's padded floor grips what lands on it**, and it wins
 * against whatever rubs on it (Rapier's `Max` rule): the slide's own plastic
 * lets her body slip at 0.05 (`SlideBody`), and without this she skidded
 * across the pit's floor on her back as if it were the chute.
 */
const FLOOR_GRIP = 0.9;

/** The floor's height in the pit's own frame (y = 0 is the grass). */
const FLOOR_Y = -BALL_PIT_DEPTH;
/** How tall the bowl's wall is, from the floor to its top, metres; the rim sits on its top. */
const WALL_HEIGHT = 1.1;
/** The rim: a ring this far out, its tube this thick, on top of the wall. */
const RIM_RING = BALL_PIT_RADIUS + 0.4;
const RIM_TUBE = 0.3;

/** How many spots each ball of the spawned pile tries before it settles into the lowest. */
const PILE_TRIES = 16;
/** How far inside the wall the spawned pile keeps, metres: never touching it. */
const PILE_WALL_GAP = 0.03;
/** The spawned pile's seed. */
const PILE_SEED = 90210;

/**
 * **How far she must be from the pit before a ball that left it is put back**,
 * metres, and then only with none of the pit's balls on screen (see
 * {@link BallPit.update}). Far enough that she has walked away, not just
 * turned round.
 */
const HOME_DISTANCE = 30;
/** Where a ball that went home is put down: somewhere on the pile within this radius of the middle. */
const HOME_RADIUS = 3;

const COLOURS = [
  PALETTE.ballPitA,
  PALETTE.ballPitB,
  PALETTE.ballPitC,
  PALETTE.ballPitD,
  PALETTE.ballPitE,
];

const _v = /* @__PURE__ */ new Vector3();
const _q = /* @__PURE__ */ new Quaternion();
const _down = /* @__PURE__ */ new Vector3();

/**
 * The pit of balls the ginormous slide lands in.
 *
 * **Every ball is a real body in the park's physics world** (Jim, 11 December
 * 2026: *"the balls are a perfect use case for a physics engine … there should
 * be no invisible walls and they fly out at will"*): a light sphere the planet
 * pulls on, the air slows and everything else knocks about. Nothing here
 * splashes them: her body arriving off the slide, her wading, a child or a pet
 * walking in, all shove them because all of those are solid in the same world.
 * The bowl is solid only as drawn: its floor (to everyone) and its wall and rim
 * as high as they stand (to the balls and to a body sliding in; a walker wades
 * over them — see `Physics`'s groups). So a ball knocked hard enough goes over
 * the rim and onto the grass, and stays there until she has gone
 * ({@link update}).
 *
 * One instanced mesh, one draw call, posed from the bodies. A settled pile
 * sleeps (Rapier stops stepping it) and costs nothing until something touches
 * it.
 *
 * Local space — the group sits on the `ballPit` anchor, so y = 0 is the grass.
 */
export class BallPit {
  readonly group = new Group();

  private readonly mesh: InstancedMesh;
  /** Every ball's centre in the group's own frame, as last drawn. */
  private readonly local = new Float32Array(BALL_PIT_COUNT * 3);
  /** Whether each ball has left the bowl (and is waiting to be put back). */
  private readonly away = new Uint8Array(BALL_PIT_COUNT);
  private awayCount = 0;
  private physics: Physics | null = null;
  private bodies: RigidBody[] = [];
  /** Body handle to ball index, for the bodies the engine says are awake. */
  private readonly ballOf = new Map<number, number>();
  /** From the world into the group's own frame, and back: the anchor never moves. */
  private readonly toLocal = new Matrix4();
  private readonly toWorld = new Matrix4();
  /** Handed in by `Building.attachPlayer`: how far she is decides when strays go home. */
  private player: Player | null = null;
  /** Drawn (not culled) since the last {@link update}: three calls the mesh's `onBeforeRender` only then. */
  private drawnSinceUpdate = false;
  /** The balls' bound, in the mesh's own space — centred on the floor, sized by {@link fitBound}. */
  private readonly bound = new Sphere(new Vector3(0, FLOOR_Y + BALL_RADIUS, 0), 0);
  /** How far one ball's drawn sphere reaches from its centre, as three bounds it. */
  private readonly ballReach: number;
  private readonly floor: Mesh;
  private readonly wall: Mesh;
  private readonly rim: Mesh;

  constructor() {
    this.group.name = 'ball-pit';

    // The scooped floor and a chunky rim to sit on.
    this.floor = receiveOnly(
      new Mesh(
        new CylinderGeometry(BALL_PIT_WALL_FOOT_RADIUS, BALL_PIT_WALL_FOOT_RADIUS * 0.94, 0.3, BALL_PIT_WALL_SIDES),
        softMaterial(PALETTE.stonePinkLight, 0.9),
      ),
    );
    this.floor.position.y = FLOOR_Y - 0.15;
    this.group.add(this.floor);

    // Open-ended cylinder, drawn on both sides: you look into the bowl.
    const wallMaterial = softMaterial(PALETTE.stonePink, 0.88);
    wallMaterial.side = DoubleSide;
    this.wall = receiveOnly(
      new Mesh(
        new CylinderGeometry(BALL_PIT_WALL_TOP_RADIUS, BALL_PIT_WALL_FOOT_RADIUS, WALL_HEIGHT, BALL_PIT_WALL_SIDES, 1, true),
        wallMaterial,
      ),
    );
    this.wall.position.y = FLOOR_Y + WALL_HEIGHT / 2;
    this.group.add(this.wall);

    this.rim = castAndReceive(
      new Mesh(
        new TorusGeometry(RIM_RING, RIM_TUBE, 10, 44),
        softMaterial(PALETTE.markerPink, 0.6),
      ),
    );
    // Sits at the rim of the hole, not inside it — but it never casts either:
    // like the bowl, its shadow would land on a hole nobody can see into.
    this.rim.castShadow = false;
    this.rim.rotation.x = Math.PI / 2; // flat-ok: object-local, in the pit's group, which stands on the sphere
    this.rim.position.y = FLOOR_Y + WALL_HEIGHT;
    this.group.add(this.rim);

    // The balls: one instanced mesh, posed from their bodies. In the pit's own
    // hole (ARCHITECTURE.md: nothing in a hole casts a shadow — there is
    // nothing down there for it to land on), so casting is off; they still
    // receive, so the pile reads as lit rather than flat.
    this.mesh = new InstancedMesh(
      new SphereGeometry(BALL_RADIUS, 12, 9),
      softMaterial(0xffffff, 0.42),
      BALL_PIT_COUNT,
    );
    this.mesh.name = 'balls';
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
    this.mesh.onBeforeRender = () => {
      this.drawnSinceUpdate = true;
    };
    this.group.add(this.mesh);
    // Ours, not three's — see `fitBound`.
    const ball = this.mesh.geometry;
    ball.computeBoundingSphere();
    this.ballReach = ball.boundingSphere!.center.length() + ball.boundingSphere!.radius;
    this.mesh.boundingSphere = this.bound;

    const colour = new Color();
    for (let i = 0; i < BALL_PIT_COUNT; i += 1) {
      colour.setHex(COLOURS[i % COLOURS.length] ?? PALETTE.ballPitA);
      this.mesh.setColorAt(i, colour);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;

    // The pile as it lies when the park opens: dropped in one ball at a time,
    // each into the lowest of a few spots (`layPile`), so it is already at
    // rest — its bodies are made asleep and nothing settles at boot.
    layPile(this.local, BALL_RADIUS, PILE_SEED);
    const matrix = new Matrix4();
    for (let i = 0; i < BALL_PIT_COUNT; i += 1) {
      this.mesh.setMatrixAt(i, matrix.makeTranslation(this.local[i * 3]!, this.local[i * 3 + 1]!, this.local[i * 3 + 2]!));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.fitBound();
  }

  /**
   * **Makes the pit solid, and its balls bodies**, in the park's physics
   * world. Called once the pit's group is in its place in the park
   * (`Building`), since every body is made where the drawing stands.
   */
  addToWorld(physics: Physics): void {
    this.physics = physics;
    const R = physics.R;
    this.group.updateWorldMatrix(true, true);
    this.toWorld.copy(this.group.matrixWorld);
    this.toLocal.copy(this.toWorld).invert();

    // The floor: what everybody in the pit stands on, as drawn — she wades
    // down onto it, because the drawn grass stops at the bowl's wall
    // (`Garden.ts` cuts it). It reaches the wall's foot, so no gap shows.
    // Made as its hull — the drawn slab is convex, so that is its shape
    // exactly — and not its triangles: four hundred balls rest on it, and a
    // ball on a hull is a fraction of the work of a ball on a triangle mesh.
    const floor = colliderFor(R, drawnPieces(this.floor), 'hull');
    if (floor) {
      physics.addStatic(
        floor.setFriction(FLOOR_GRIP).setFrictionCombineRule(R.CoefficientCombineRule.Max),
        'ball pit floor',
      );
    }
    // The wall and its rim, exactly as high as they are drawn: the balls and a
    // body sliding in are kept in by them, and go over them if thrown hard
    // enough. A child walking wades in over them (`Physics`: keeps in).
    const wall = colliderFor(R, drawnPieces([this.wall, this.rim]), 'mesh');
    if (wall) physics.addStatic(wall.setCollisionGroups(KEEPS_IN_GROUPS), 'ball pit wall');

    // Down, in the world: the pit's own. A ball never gets far enough from it
    // for the planet's down to have turned by a degree.
    this.group.getWorldQuaternion(_q);
    _down.set(0, -1, 0).applyQuaternion(_q); // flat-ok: the pit group's own down, turned onto the sphere by its quaternion
    const pull = { x: _down.x * BALL_MASS * PLANET_PULL, y: _down.y * BALL_MASS * PLANET_PULL, z: _down.z * BALL_MASS * PLANET_PULL };
    const still = { x: 0, y: 0, z: 0, w: 1 };
    this.bodies = [];
    for (let i = 0; i < BALL_PIT_COUNT; i += 1) {
      this.worldOf(i, _v);
      const desc = R.ColliderDesc.ball(BALL_RADIUS)
        .setMass(BALL_MASS)
        .setRestitution(BALL_BOUNCE)
        .setFriction(BALL_GRIP)
        .setCollisionGroups(LOOSE_GROUPS);
      const { body } = physics.addFreeBody(_v.x, _v.y, _v.z, still, desc, 'a ball', false);
      body.setLinearDamping(BALL_AIR);
      body.setAngularDamping(BALL_SPIN_DAMPING);
      // The planet's pull: a steady force, set once. Rapier keeps a force
      // until it is reset, and a force does not keep a body awake.
      body.addForce(pull, false);
      body.sleep();
      this.bodies.push(body);
      this.ballOf.set(body.handle, i);
    }
  }

  /** Hands the pit the player: how far she is decides when strays go home. */
  attachPlayer(player: Player): void {
    this.player = player;
  }

  /**
   * **Draws the balls where their bodies are**, and puts back the ones that
   * left. Run every frame, wherever she is: only the balls the engine has
   * awake are read, so a sleeping pile costs nothing.
   *
   * **Going home, one rule**: a ball that has left the bowl is put back on
   * the pile on a frame when none of the pit's balls was drawn (three culled
   * the whole bound, or the park is not the space being drawn) **and** she is
   * at least {@link HOME_DISTANCE} from the pit. Nobody sees one vanish, and
   * she does not turn round to find the grass she just played on tidied.
   */
  update(): void {
    const physics = this.physics;
    if (!physics) return;
    const drawn = this.drawnSinceUpdate;
    this.drawnSinceUpdate = false;

    let moved = false;
    physics.world.forEachActiveRigidBody((body) => {
      const i = this.ballOf.get(body.handle);
      if (i === undefined) return;
      const p = body.translation();
      this.setLocal(i, _v.set(p.x, p.y, p.z).applyMatrix4(this.toLocal));
      moved = true;
    });
    if (moved) this.redraw();

    if (this.awayCount > 0 && !drawn && this.farFromHer()) this.bringHome();
  }

  /** How many balls are out of the bowl now. */
  get ballsAway(): number {
    return this.awayCount;
  }

  /** How many balls the engine has awake now, for whoever measures. */
  get ballsAwake(): number {
    let awake = 0;
    for (const body of this.bodies) if (!body.isSleeping()) awake += 1;
    return awake;
  }

  /** Ball `i`'s centre, in the world. */
  ballPosition(i: number, target: Vector3): Vector3 {
    return this.worldOf(i, target);
  }

  private worldOf(i: number, target: Vector3): Vector3 {
    return target.set(this.local[i * 3]!, this.local[i * 3 + 1]!, this.local[i * 3 + 2]!).applyMatrix4(this.toWorld);
  }

  /** Records ball `i` at `at` (the group's frame), and whether that is out of the bowl. */
  private setLocal(i: number, at: Vector3): void {
    this.local[i * 3] = at.x;
    this.local[i * 3 + 1] = at.y;
    this.local[i * 3 + 2] = at.z;
    // Out of the bowl: past its wall's foot, or (never, but not for ever) under its floor.
    const out = Math.hypot(at.x, at.z) > BALL_PIT_WALL_FOOT_RADIUS || at.y < FLOOR_Y - 1 ? 1 : 0;
    if (out !== this.away[i]) {
      this.away[i] = out;
      this.awayCount += out ? 1 : -1;
    }
  }

  private farFromHer(): boolean {
    const player = this.player;
    if (!player) return true;
    _v.copy(player.position).applyMatrix4(this.toLocal);
    return Math.hypot(_v.x, _v.z) >= HOME_DISTANCE;
  }

  /**
   * Every ball that has left the bowl, put down on the pile near the middle:
   * into the lowest of a few spots, as the pile was laid, so it lands at rest.
   */
  private bringHome(): void {
    let seed = (PILE_SEED + this.awayCount * 7919) >>> 0;
    const random = (): number => {
      seed = (seed + 0x6d2b79f5) >>> 0;
      return mulberry(seed);
    };
    const pile = new PileGrid(this.local, BALL_PIT_COUNT, BALL_RADIUS, (i) => this.away[i] === 0);
    for (let i = 0; i < BALL_PIT_COUNT; i += 1) {
      if (!this.away[i]) continue;
      const spot = pile.lowestSpot(PILE_TRIES, random, HOME_RADIUS);
      this.setLocal(i, _v.set(spot.x, spot.y, spot.z));
      pile.add(i);
      const body = this.bodies[i]!;
      this.worldOf(i, _v);
      body.setTranslation(_v, false);
      body.setLinvel({ x: 0, y: 0, z: 0 }, false);
      body.setAngvel({ x: 0, y: 0, z: 0 }, false);
      body.sleep();
    }
    this.redraw();
  }

  /** Writes every ball's matrix from {@link local}, and fits the bound. */
  private redraw(): void {
    const matrices = this.mesh.instanceMatrix.array as Float32Array;
    for (let i = 0; i < BALL_PIT_COUNT; i += 1) {
      // A ball's matrix is a translation alone: only its last column moves.
      matrices[i * 16 + 12] = this.local[i * 3]!;
      matrices[i * 16 + 13] = this.local[i * 3 + 1]!;
      matrices[i * 16 + 14] = this.local[i * 3 + 2]!;
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.fitBound();
  }

  /**
   * **The sphere three culls the balls by, kept true as they move.** three
   * works out an instanced mesh's bound on its first cull and never looks
   * again, and a ball thrown onto the grass is metres past the one it would
   * have cached for the settled pile — the whole pit was then free to be culled
   * with balls on screen (`check:cull-audit`'s stale-bound sweep). So the pit
   * owns its bound: a sphere on the floor's centre reaching the furthest ball,
   * re-measured — one pass, no allocation — only on a frame a ball moved,
   * which is none at all once the pile sleeps.
   */
  private fitBound(): void {
    const centreY = this.bound.center.y;
    let furthest = 0;
    for (let i = 0; i < BALL_PIT_COUNT; i += 1) {
      const x = this.local[i * 3]!;
      const y = this.local[i * 3 + 1]! - centreY;
      const z = this.local[i * 3 + 2]!;
      furthest = Math.max(furthest, x * x + y * y + z * z);
    }
    this.bound.radius = Math.sqrt(furthest) + this.ballReach;
  }
}

/** The bowl's inner radius at height `y` in the pit's frame: its wall leans in a little towards the top, and the rim is narrower still. */
function bowlRadiusAt(y: number): number {
  const along = Math.min(1, Math.max(0, (y - FLOOR_Y) / WALL_HEIGHT));
  // The wall is a polygon: its faces stand at its corners' radius times this.
  const faces = Math.cos(Math.PI / BALL_PIT_WALL_SIDES);
  const wall = (BALL_PIT_WALL_FOOT_RADIUS + (BALL_PIT_WALL_TOP_RADIUS - BALL_PIT_WALL_FOOT_RADIUS) * along) * faces;
  const rimLow = FLOOR_Y + WALL_HEIGHT - RIM_TUBE;
  return y + BALL_RADIUS > rimLow ? Math.min(wall, RIM_RING - RIM_TUBE) : wall;
}

/** One number in [0, 1) from a 32-bit state (mulberry32's output step). */
function mulberry(state: number): number {
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/**
 * **Where a ball dropped into the pile comes to rest**: the balls already
 * there, in columns one ball across, so a drop asks only its neighbours.
 */
class PileGrid {
  private readonly cells = new Map<number, number[]>();
  private readonly at: Float32Array;
  private readonly radius: number;
  private readonly cell: number;

  constructor(at: Float32Array, count: number, radius: number, include: (i: number) => boolean) {
    this.at = at;
    this.radius = radius;
    this.cell = radius * 2;
    for (let i = 0; i < count; i += 1) if (include(i)) this.add(i);
  }

  private key(cx: number, cz: number): number {
    return (cx + 512) * 1024 + (cz + 512);
  }

  add(i: number): void {
    const key = this.key(Math.floor(this.at[i * 3]! / this.cell), Math.floor(this.at[i * 3 + 2]! / this.cell));
    let list = this.cells.get(key);
    if (!list) {
      list = [];
      this.cells.set(key, list);
    }
    list.push(i);
  }

  /** How high a ball dropped at `(x, z)` stops: on the floor, or on the highest ball under it. */
  restingY(x: number, z: number): number {
    const reach = this.radius * 2;
    let y = FLOOR_Y + this.radius;
    const cx = Math.floor(x / this.cell);
    const cz = Math.floor(z / this.cell);
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        const list = this.cells.get(this.key(cx + dx, cz + dz));
        if (!list) continue;
        for (const j of list) {
          const ox = this.at[j * 3]! - x;
          const oz = this.at[j * 3 + 2]! - z;
          const flat = ox * ox + oz * oz;
          if (flat >= reach * reach) continue;
          y = Math.max(y, this.at[j * 3 + 1]! + Math.sqrt(reach * reach - flat));
        }
      }
    }
    return y;
  }

  /** The lowest of `tries` random spots within `within` of the middle (and inside the bowl). */
  lowestSpot(tries: number, random: () => number, within: number): { x: number; y: number; z: number } {
    let best = { x: 0, y: Infinity, z: 0 };
    for (let k = 0; k < tries; k += 1) {
      const angle = random() * Math.PI * 2;
      const out = Math.sqrt(random()) * within;
      const x = Math.cos(angle) * out;
      const z = Math.sin(angle) * out;
      const y = this.restingY(x, z);
      if (Math.hypot(x, z) > bowlRadiusAt(y) - this.radius - PILE_WALL_GAP) continue;
      if (y < best.y) best = { x, y, z };
    }
    // Nowhere inside the bowl at all (it cannot happen with the middle in reach): on top, in the middle.
    if (!Number.isFinite(best.y)) best = { x: 0, y: this.restingY(0, 0), z: 0 };
    return best;
  }
}

/**
 * **The pile as the park opens**: `count` balls dropped into the empty bowl
 * one at a time, each into the lowest of {@link PILE_TRIES} random spots (so
 * it rolls into a hollow, as a dropped ball does), written into `into` in the
 * pit's frame. Every ball rests on the floor or on balls under it, so the pile
 * is at rest from the first frame.
 */
function layPile(into: Float32Array, radius: number, seed: number): void {
  const count = into.length / 3;
  let state = seed >>> 0;
  const random = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    return mulberry(state);
  };
  const pile = new PileGrid(into, 0, radius, () => false);
  const within = bowlRadiusAt(FLOOR_Y) - radius - PILE_WALL_GAP;
  for (let i = 0; i < count; i += 1) {
    const spot = pile.lowestSpot(PILE_TRIES, random, within);
    into[i * 3] = spot.x;
    into[i * 3 + 1] = spot.y;
    into[i * 3 + 2] = spot.z;
    pile.add(i);
  }
}
