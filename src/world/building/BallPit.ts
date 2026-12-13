import {
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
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
import { isDrawn } from '../../core/drawn';
import { castAndReceive, softMaterial } from './parts';
import { BALL_PIT_COUNT, PLANET_PULL } from '../../core/constants';
import {
  BALL_PIT_DEPTH,
  BALL_PIT_RIM_RING,
  BALL_PIT_RIM_TUBE,
  BALL_PIT_WALL_FOOT_RADIUS,
  BALL_PIT_WALL_SIDES,
  BALL_PIT_WALL_TOP_RADIUS,
} from './layout';
import { LOOSE_GROUPS, type Physics, type RigidBody } from '../../physics/Physics';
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
 * lets her body slip at 0.01 (`SlideBody`), and without this she skidded
 * across the pit's floor on her back as if it were the chute.
 */
const FLOOR_GRIP = 0.9;

/** The floor's height in the pit's own frame (y = 0 is the grass). */
const FLOOR_Y = -BALL_PIT_DEPTH;
/**
 * **How far the floor reaches past the wall's foot, under the lawn**, so that
 * seen from straight above the floor meets the lawn on every bearing. The pit
 * stands tilted onto the planet, and its floor, `BALL_PIT_DEPTH` down its own
 * axis, sits off the lawn's hole by that depth × the tilt: 7 cm on park 0 when
 * the pit was half a metre deep, where a floor that stopped at the wall's foot
 * left a crescent up to 14 cm wide with no floor under it at all. A tap is picked against floors
 * seen from above (`pickWalkable`), and a steep tap into the pit fell through
 * that crack and walked her nowhere (`check:tap-open-ground`, park 0). Hidden:
 * the wall stands over it from inside, the lawn from outside.
 */
const FLOOR_UNDER_LAWN = 0.2;
/** The floor's radius at its top, where everyone stands. */
const FLOOR_RADIUS = BALL_PIT_WALL_FOOT_RADIUS + FLOOR_UNDER_LAWN;
/**
 * How tall the bowl's wall is, from the floor to its top, metres; the rim sits
 * on its top. The rim's ring and tube are `layout.ts`'s `BALL_PIT_RIM_RING` and
 * `BALL_PIT_RIM_TUBE`: one owner, because how far the rim reaches is also how
 * far paving keeps off the pit (`BALL_PIT_REACH`).
 */
const WALL_HEIGHT = 0.25;
/**
 * Facets round the rim's tube: twelve, so a corner of it is its top and no
 * facet lies flat up there. With ten the top was a level band 9 cm wide, 7 cm
 * over the grass, and where a path runs up to the pit that band and the
 * paving shared a plane (`check:coplanar`, seed 3: 0.067 m², 9 mm apart).
 */
const RIM_TUBE_SIDES = 12;
/**
 * **How high the rim's top stands over the floor**, metres: 0.4, and 0.08
 * over the grass at the pit's middle level (Jim, 11 December 2026: *"the
 * walls should also be lower so more balls leave the pit"*; it was 1.4 over
 * the floor and 0.9 over the grass). The wall and rim are solid to everyone,
 * so this is what she steps over, in and out: well under her step
 * (`BUILDING_STEP_UP`, 0.62), so a route and a tap walk her over it. The pile
 * is one layer, 0.56 tall, brimming over it: a ball lying on the level floor
 * stays, and a knocked one has only the rim's 0.4 to climb.
 *
 * Why not lower: the lawn round the pit slopes against the pit's own plane,
 * up to 0.08 m over the middle's level at the hole and 0.29 m under it
 * (`BALL_PIT_DEPTH`), so the floor must sit 0.32 down to stay under the lawn
 * and the rim's top 0.08 up to stay over it, on every bearing of all sixteen
 * parks. Measured landing off the giant slide on the sixteen parks
 * (`scripts/physics/slide-ride.mts`), 47 balls left the pit in all (0-12 a
 * park), where the metre-deep heap behind the old rim lost 16 (0-9). Seed 4,
 * landed at 60, 90, 120, 144 and 240 frames a second: 19, 14, 12, 19, 17
 * (the old pit 11, 8, 10, 4, 11). The count falls off steeply with the rim:
 * 0.35 over the floor lost 81, 0.45 lost 16, 0.58 lost 21.
 */
const RIM_TOP = WALL_HEIGHT + BALL_PIT_RIM_TUBE;

/** How many spots a ball going home tries before it settles into the lowest. */
const PILE_TRIES = 16;
/** How far each ball of the spawned layer sits off its lattice point, at most, metres: the lattice leaves room for it, so no two touch. */
const PILE_JITTER = 0.02;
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

/**
 * **The balls are drawn in patches of the pit**, each its own instanced mesh
 * with its own bound, so three culls whatever patch is off the screen: an
 * inner and an outer ring, each cut into {@link RING_SECTORS} sectors. As one
 * mesh, a pit half on the screen drew every ball, the half off it too: 486 of
 * 900 balls, 93,312 triangles, at the giant slide's 2 s moment
 * (`check:cull-audit`, the slide). A ball stays in its patch's mesh wherever
 * it rolls; the patch's bound follows it ({@link BallPit.fitBounds}).
 */
const RING_SECTORS = 8;
const BALL_WEDGES = RING_SECTORS * 2;
/** How many balls each patch draws (the last, any fewer). */
const WEDGE_BALLS = Math.ceil(BALL_PIT_COUNT / BALL_WEDGES);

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
 * The bowl is solid as drawn, to everyone: its floor, and its wall and rim as
 * high as they stand — low, so she steps over them ({@link RIM_TOP}). So a
 * ball knocked hard enough goes over the rim and onto the grass, and stays
 * there until she has gone ({@link update}).
 *
 * Drawn as {@link BALL_WEDGES} instanced meshes, a patch of the pit to each,
 * posed from the bodies. A settled pile sleeps (Rapier stops stepping it) and
 * costs nothing until something touches it.
 *
 * Local space — the group sits on the `ballPit` anchor, so y = 0 is the grass.
 */
export class BallPit {
  readonly group = new Group();

  /** The balls, a patch of the pit to a mesh: ball `i` is instance `i % WEDGE_BALLS` of patch `floor(i / WEDGE_BALLS)`. */
  private readonly wedges: InstancedMesh[] = [];
  /** Each wedge's bound, in the group's own frame: sized by {@link fitBounds}. */
  private readonly bounds: Sphere[] = [];
  /** Which wedges had a ball move since they were last written. */
  private readonly moved = new Uint8Array(BALL_WEDGES);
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
  /** Any of the balls drawn (not culled) since the last {@link update}: three calls a mesh's `onBeforeRender` only then. */
  private drawnSinceUpdate = false;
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
        new CylinderGeometry(FLOOR_RADIUS, FLOOR_RADIUS * 0.94, 0.3, BALL_PIT_WALL_SIDES),
        softMaterial(PALETTE.stonePinkLight, 0.9),
      ),
    );
    this.floor.position.y = FLOOR_Y - 0.15;
    this.group.add(this.floor);

    // A wall with a thickness (`wallGeometry`): you look into the bowl at its
    // inside, and from the lawn at its outside where it stands proud.
    this.wall = receiveOnly(new Mesh(wallGeometry(), softMaterial(PALETTE.stonePink, 0.88)));
    this.wall.position.y = FLOOR_Y;
    this.group.add(this.wall);

    this.rim = castAndReceive(
      new Mesh(
        new TorusGeometry(BALL_PIT_RIM_RING, BALL_PIT_RIM_TUBE, RIM_TUBE_SIDES, 44),
        softMaterial(PALETTE.markerPink, 0.6),
      ),
    );
    // Sits at the rim of the hole, not inside it — but it never casts either:
    // like the bowl, its shadow would land on a hole nobody can see into.
    this.rim.castShadow = false;
    this.rim.rotation.x = Math.PI / 2; // flat-ok: object-local, in the pit's group, which stands on the sphere
    this.rim.position.y = FLOOR_Y + WALL_HEIGHT;
    this.group.add(this.rim);

    // The balls: instanced meshes, a patch of the pit to each, posed from
    // their bodies. In the pit's own hole (ARCHITECTURE.md: nothing in a hole
    // casts a shadow — there is nothing down there for it to land on), so
    // casting is off; they still receive, so the pile reads as lit rather
    // than flat.
    const ball = new SphereGeometry(BALL_RADIUS, 12, 9);
    ball.computeBoundingSphere();
    this.ballReach = ball.boundingSphere!.center.length() + ball.boundingSphere!.radius;
    const material = softMaterial(0xffffff, 0.42);
    const markDrawn = (): void => {
      this.drawnSinceUpdate = true;
    };
    for (let w = 0; w < BALL_WEDGES; w += 1) {
      const count = Math.min(WEDGE_BALLS, BALL_PIT_COUNT - w * WEDGE_BALLS);
      const wedge = new InstancedMesh(ball, material, count);
      wedge.name = `balls-${w}`;
      wedge.castShadow = false;
      wedge.receiveShadow = true;
      wedge.onBeforeRender = markDrawn;
      // Ours, not three's — see `fitBounds`.
      const bound = new Sphere(new Vector3(), 0);
      wedge.boundingSphere = bound;
      this.wedges.push(wedge);
      this.bounds.push(bound);
      this.group.add(wedge);
    }

    const colour = new Color();
    for (let i = 0; i < BALL_PIT_COUNT; i += 1) {
      colour.setHex(COLOURS[i % COLOURS.length] ?? PALETTE.ballPitA);
      this.wedges[Math.floor(i / WEDGE_BALLS)]!.setColorAt(i % WEDGE_BALLS, colour);
    }
    for (const wedge of this.wedges) if (wedge.instanceColor) wedge.instanceColor.needsUpdate = true;

    // The pile as it lies when the park opens: one layer on the floor
    // (`layPile`), so it is already at rest — its bodies are made asleep and
    // nothing settles at boot. Then numbered by where they lie, so each
    // patch's balls lie together.
    layPile(this.local, BALL_RADIUS, PILE_SEED);
    byPatch(this.local, WEDGE_BALLS * RING_SECTORS);
    const matrix = new Matrix4();
    for (let i = 0; i < BALL_PIT_COUNT; i += 1) {
      this.wedges[Math.floor(i / WEDGE_BALLS)]!.setMatrixAt(
        i % WEDGE_BALLS,
        matrix.makeTranslation(this.local[i * 3]!, this.local[i * 3 + 1]!, this.local[i * 3 + 2]!),
      );
    }
    for (const wedge of this.wedges) wedge.instanceMatrix.needsUpdate = true;
    this.moved.fill(1);
    this.fitBounds();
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
    // The wall and its rim, exactly as high as they are drawn, and solid to
    // everyone: the balls are kept in by them and go over them if thrown hard
    // enough, and a child steps over them ({@link RIM_TOP}).
    const wall = colliderFor(R, drawnPieces([this.wall, this.rim]), 'mesh');
    if (wall) physics.addStatic(wall, 'ball pit wall');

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
   *
   * **Drawn only where somebody can see it**: the balls' matrices are written
   * only while the pit's space is drawn ({@link isDrawn}). Indoors the bodies
   * still settle and their places are still read, so a ball is still known to
   * be away and still goes home; the patches they moved in are written once,
   * on her first frame back in the park. `check:undrawn-still` found a pile
   * still settling rewriting all sixteen patches on every frame she spent in
   * each room.
   */
  update(): void {
    const physics = this.physics;
    if (!physics) return;
    const drawn = this.drawnSinceUpdate;
    this.drawnSinceUpdate = false;

    physics.world.forEachActiveRigidBody((body) => {
      const i = this.ballOf.get(body.handle);
      if (i === undefined) return;
      const p = body.translation();
      this.setLocal(i, _v.set(p.x, p.y, p.z).applyMatrix4(this.toLocal));
      this.moved[Math.floor(i / WEDGE_BALLS)] = 1;
    });

    if (this.awayCount > 0 && !drawn && this.farFromHer()) this.bringHome();
    if (this.moved.includes(1) && isDrawn(this.group)) this.redraw();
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
      this.moved[Math.floor(i / WEDGE_BALLS)] = 1;
      pile.add(i);
      const body = this.bodies[i]!;
      this.worldOf(i, _v);
      body.setTranslation(_v, false);
      body.setLinvel({ x: 0, y: 0, z: 0 }, false);
      body.setAngvel({ x: 0, y: 0, z: 0 }, false);
      body.sleep();
    }
    // Written by `update`, once the pit is drawn.
  }

  /** Writes the matrices of every wedge a ball of moved in, from {@link local}, and fits the bounds. */
  private redraw(): void {
    for (let w = 0; w < BALL_WEDGES; w += 1) {
      if (!this.moved[w]) continue;
      const wedge = this.wedges[w]!;
      const matrices = wedge.instanceMatrix.array as Float32Array;
      const first = w * WEDGE_BALLS;
      for (let k = 0; k < wedge.count; k += 1) {
        // A ball's matrix is a translation alone: only its last column moves.
        const i = first + k;
        matrices[k * 16 + 12] = this.local[i * 3]!;
        matrices[k * 16 + 13] = this.local[i * 3 + 1]!;
        matrices[k * 16 + 14] = this.local[i * 3 + 2]!;
      }
      wedge.instanceMatrix.needsUpdate = true;
    }
    this.fitBounds();
  }

  /**
   * **The spheres three culls the balls by, kept true as they move.** three
   * works out an instanced mesh's bound on its first cull and never looks
   * again, and a ball thrown onto the grass is metres past the one it would
   * have cached for the settled pile — the whole pit was then free to be culled
   * with balls on screen (`check:cull-audit`'s stale-bound sweep). So the pit
   * owns its bounds: each wedge's, a sphere round the box its balls lie in,
   * re-measured — one pass, no allocation — only for a wedge a ball of moved
   * in, which is none at all once the pile sleeps.
   */
  private fitBounds(): void {
    for (let w = 0; w < BALL_WEDGES; w += 1) {
      if (!this.moved[w]) continue;
      this.moved[w] = 0;
      const first = w * WEDGE_BALLS;
      const last = first + this.wedges[w]!.count;
      let minX = Infinity;
      let minY = Infinity;
      let minZ = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      let maxZ = -Infinity;
      for (let i = first; i < last; i += 1) {
        const x = this.local[i * 3]!;
        const y = this.local[i * 3 + 1]!;
        const z = this.local[i * 3 + 2]!;
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        minZ = Math.min(minZ, z);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
        maxZ = Math.max(maxZ, z);
      }
      const bound = this.bounds[w]!;
      bound.center.set((minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2);
      let furthest = 0;
      for (let i = first; i < last; i += 1) {
        const x = this.local[i * 3]! - bound.center.x;
        const y = this.local[i * 3 + 1]! - bound.center.y;
        const z = this.local[i * 3 + 2]! - bound.center.z;
        furthest = Math.max(furthest, x * x + y * y + z * z);
      }
      bound.radius = Math.sqrt(furthest) + this.ballReach;
    }
  }
}

/**
 * Renumbers the balls in `local` (x, y, z a ball) by where they lie: the
 * `inner` nearest the middle first, then the rest, each lot by its bearing
 * round the pit — so each patch's balls lie together.
 */
function byPatch(local: Float32Array, inner: number): void {
  const count = local.length / 3;
  const out = (i: number): number => Math.hypot(local[i * 3]!, local[i * 3 + 2]!);
  const bearing = (i: number): number => Math.atan2(local[i * 3 + 2]!, local[i * 3]!);
  const byOut = Array.from({ length: count }, (_, i) => i).sort((a, b) => out(a) - out(b));
  const order = [
    ...byOut.slice(0, inner).sort((a, b) => bearing(a) - bearing(b)),
    ...byOut.slice(inner).sort((a, b) => bearing(a) - bearing(b)),
  ];
  const copy = local.slice();
  order.forEach((from, to) => {
    local[to * 3] = copy[from * 3]!;
    local[to * 3 + 1] = copy[from * 3 + 1]!;
    local[to * 3 + 2] = copy[from * 3 + 2]!;
  });
}

/**
 * **The bowl's wall, as a solid thing with an inside and an outside**: its
 * inner face the cone from the floor's edge (`BALL_PIT_WALL_FOOT_RADIUS`) in
 * to `BALL_PIT_WALL_TOP_RADIUS` at its top, its outer face upright at the
 * foot's radius — the very polygon the lawn's hole is cut round
 * (`cutRoundHole`, corner for corner), so the lawn meets it along its edge —
 * and a top between them, inside the rim's tube. Its own frame, the floor at
 * y = 0. No underside: it stands on the floor.
 *
 * It was one open cone drawn on both sides, which a ray cannot tell the
 * inside of from the outside: `check:collider-fit` read a probe that met its
 * back as one starting inside it, and the wall as 0.21 m off its collider on
 * seed 4 — when the collider is these very triangles (`drawnPieces`).
 */
function wallGeometry(): BufferGeometry {
  const sides = BALL_PIT_WALL_SIDES;
  const foot = BALL_PIT_WALL_FOOT_RADIUS;
  const top = BALL_PIT_WALL_TOP_RADIUS;
  const positions: number[] = [];
  const normals: number[] = [];
  // Corners as `CylinderGeometry` lays them (the first on +Z), so the faces
  // stand where the cone's did and where the lawn's hole was cut.
  const at = (r: number, k: number, y: number): [number, number, number] => {
    const theta = (k / sides) * Math.PI * 2;
    return [r * Math.sin(theta), y, r * Math.cos(theta)];
  };
  const radial = (k: number): [number, number] => {
    const theta = (k / sides) * Math.PI * 2;
    return [Math.sin(theta), Math.cos(theta)];
  };
  // The inner face leans in towards its top: its normal points in, and down by the lean.
  const lean = (foot - top) / WALL_HEIGHT;
  const innerN = (k: number): [number, number, number] => {
    const [x, z] = radial(k);
    const l = Math.hypot(1, lean);
    return [-x / l, -lean / l, -z / l];
  };
  const outerN = (k: number): [number, number, number] => {
    const [x, z] = radial(k);
    return [x, 0, z];
  };
  const upN = (): [number, number, number] => [0, 1, 0];
  /** A quad of four corners, wound to face the way its corners' normals do. */
  const quad = (
    corners: [number, number, number][],
    normalAt: [number, number, number][],
  ): void => {
    const [a, b, c] = corners as [[number, number, number], [number, number, number], [number, number, number]];
    const want = normalAt.reduce((sum, n) => [sum[0]! + n[0], sum[1]! + n[1], sum[2]! + n[2]], [0, 0, 0]);
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [ab[1]! * ac[2]! - ab[2]! * ac[1]!, ab[2]! * ac[0]! - ab[0]! * ac[2]!, ab[0]! * ac[1]! - ab[1]! * ac[0]!];
    const flip = n[0]! * want[0]! + n[1]! * want[1]! + n[2]! * want[2]! < 0;
    const order = flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
    for (const i of order) {
      positions.push(...corners[i]!);
      normals.push(...normalAt[i]!);
    }
  };
  for (let k = 0; k < sides; k += 1) {
    const k1 = k + 1;
    quad([at(foot, k, 0), at(foot, k1, 0), at(top, k1, WALL_HEIGHT), at(top, k, WALL_HEIGHT)], [innerN(k), innerN(k1), innerN(k1), innerN(k)]);
    quad([at(foot, k, 0), at(foot, k1, 0), at(foot, k1, WALL_HEIGHT), at(foot, k, WALL_HEIGHT)], [outerN(k), outerN(k1), outerN(k1), outerN(k)]);
    quad([at(top, k, WALL_HEIGHT), at(top, k1, WALL_HEIGHT), at(foot, k1, WALL_HEIGHT), at(foot, k, WALL_HEIGHT)], [upN(), upN(), upN(), upN()]);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geometry.computeBoundingSphere();
  return geometry;
}

/** The bowl's inner radius at height `y` in the pit's frame: its wall leans in a little towards the top, and the rim is narrower still. */
function bowlRadiusAt(y: number): number {
  const along = Math.min(1, Math.max(0, (y - FLOOR_Y) / WALL_HEIGHT));
  // The wall is a polygon: its faces stand at its corners' radius times this.
  const faces = Math.cos(Math.PI / BALL_PIT_WALL_SIDES);
  const wall = (BALL_PIT_WALL_FOOT_RADIUS + (BALL_PIT_WALL_TOP_RADIUS - BALL_PIT_WALL_FOOT_RADIUS) * along) * faces;
  const rimLow = FLOOR_Y + WALL_HEIGHT - BALL_PIT_RIM_TUBE;
  return y + BALL_RADIUS > rimLow ? Math.min(wall, BALL_PIT_RIM_RING - BALL_PIT_RIM_TUBE) : wall;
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
 * **The pile as the park opens: one layer, packed**, written into `into` in
 * the pit's frame. The balls lie on the floor on a hexagonal lattice, each a
 * little off its point ({@link PILE_JITTER}, which the lattice leaves room
 * for) and the points left empty taken at random, so it reads as a pit of
 * balls and not as a grid. One layer is what the rim holds ({@link RIM_TOP}):
 * dropped in at random instead, balls jam with half the floor covered and heap
 * up past a rim this low. Any more than the layer holds are dropped on top,
 * each into the lowest of {@link PILE_TRIES} spots. Every ball rests on the
 * floor or on balls under it, so the pile is at rest from the first frame.
 */
function layPile(into: Float32Array, radius: number, seed: number): void {
  const count = into.length / 3;
  let state = seed >>> 0;
  const random = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    return mulberry(state);
  };
  const y = FLOOR_Y + radius;
  const points = pileLattice(radius);
  // Which points are filled: all of them in a random order, the first `count`.
  for (let i = points.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [points[i], points[j]] = [points[j]!, points[i]!];
  }
  const layer = Math.min(count, points.length);
  for (let i = 0; i < layer; i += 1) {
    const angle = random() * Math.PI * 2;
    const off = random() * PILE_JITTER;
    into[i * 3] = points[i]!.x + Math.cos(angle) * off;
    into[i * 3 + 1] = y;
    into[i * 3 + 2] = points[i]!.z + Math.sin(angle) * off;
  }
  const pile = new PileGrid(into, layer, radius, () => true);
  const within = bowlRadiusAt(y) - radius - PILE_WALL_GAP;
  for (let i = layer; i < count; i += 1) {
    const spot = pile.lowestSpot(PILE_TRIES, random, within);
    into[i * 3] = spot.x;
    into[i * 3 + 1] = spot.y;
    into[i * 3 + 2] = spot.z;
    pile.add(i);
  }
}

/**
 * The opening layer's lattice points, in the pit's frame: a hexagonal lattice
 * of balls `radius` round with room for {@link PILE_JITTER} between them,
 * every point whose ball, moved that far, stays inside the bowl.
 */
function pileLattice(radius: number): { x: number; z: number }[] {
  const within = bowlRadiusAt(FLOOR_Y + radius) - radius - PILE_WALL_GAP - PILE_JITTER;
  const spacing = radius * 2 + PILE_JITTER * 2;
  const rowStep = (spacing * Math.sqrt(3)) / 2;
  const points: { x: number; z: number }[] = [];
  const rows = Math.floor(within / rowStep);
  const columns = Math.ceil(within / spacing) + 1;
  for (let row = -rows; row <= rows; row += 1) {
    const shift = row % 2 === 0 ? 0 : spacing / 2;
    for (let column = -columns; column <= columns; column += 1) {
      const x = column * spacing + shift;
      const z = row * rowStep;
      if (Math.hypot(x, z) <= within) points.push({ x, z });
    }
  }
  return points;
}

/** How many balls one layer of the opening pile holds ({@link layPile}), for whoever sizes the pile. */
export function ballPitLayer(): number {
  return pileLattice(BALL_RADIUS).length;
}
