import {
  Box3,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Quaternion,
  Mesh,
  Object3D,
  Sphere,
  SphereGeometry,
  Vector3,
} from 'three';
import { savedAnswer } from './prebuilt/answers';
import { edgeRadiusAt, PARK_BOUNDARY, TERRAIN_APRON } from './boundary';
/** Where the screening woodland starts, beyond the edge. Was 71.5 against a 60 m wall. */
const TREELINE_OUTSET_INNER = 11.5;
import { PALETTE } from '../core/palette';
import { BUILDING_STEP_UP, COPLANAR_SEAM_ANGLE, COPLANAR_SEAM_BAND, PLAYER_RADIUS } from '../core/constants';
import { TiledInstances, type TileSlot } from '../core/tiledInstances';

import { Rng, TAU } from '../core/mathUtils';
import { fenceBoards, fencePosts, layFenceBoards, layFencePost, layWallStone, wallStone } from '../art/style/fences';
import { toonMaterial } from '../art/style/materials';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SKULL_RADIUS } from '../art/models/kid';
import { highlightInstance, type HighlightTarget } from './highlight';
import { TRAIN_PLAN, platformsOf } from './train/plan';
import { isInBridgeFootprint } from './train/bridgeKeepout';
import { placeOnSphere, standOnSphere, terrainHeight, upAt } from './terrain';
import { COASTER_PLANS } from './coaster/plan';
import { hidesTheArrivingBus } from './entrance/arrivalSightline';
import { distanceToEntranceCorridor } from './entrance/roadRoute';
import { CART_ENVELOPE } from './coaster/cart';
import { ASK_PAST_PEOPLE, type Collider, type Physics, type Solid } from '../physics/Physics';
// **The trees are not this file's to define.** See `world/treeModel.ts`: the
// lane the cat bus drives up plants the same trees from the same rolls, so
// they live in a module neither scene owns and both ask.
import { CANOPY_GREENS, FOLIAGE_GEOMETRY, facetted, fileTreeParts, foliageMaterial, icosahedronLevels, makeInstanced, TREELINE_TREE, treelineTreeParts, type InstanceItem, type RolledTree, type TreeKind, type TreePart } from './treeModel';
import { distanceToFarRoad } from './farRoadRoute';
import { RAIL_RACE_PLAN } from './railRace/plan';
import { PLANET_CENTRE_WORLD_Y } from './geo';
import { BALL_PLANTED_AT, BUSH_GIVE, LEAVES_MARGIN, publishLeaves } from './leaves';
import { ROAD_HALF_WIDTH } from './entrance/road';
import { type Claim } from '../boot/groundClaims';

/**
 * Everything scattered across the lawn: lollipop trees, bushes, flowers, the
 * wooden hiding walls and the low pink stone walls.
 *
 * Two rules keep this fast and tidy:
 *  1. Anything that appears many times is an InstancedMesh, so the whole park's
 *     foliage costs a handful of draw calls.
 *  2. Placement is seeded (see `Rng`), so the park is laid out identically on
 *     every reload — no wandering trees between playtests.
 */

/** Which palette a run is built from — and how thick it therefore is. */
type WallKind = 'wood' | 'stone';

/** One straight length of wall, in world metres. */
export interface WallRun {
  readonly from: readonly [number, number];
  readonly to: readonly [number, number];
  readonly height: number;
  readonly kind: WallKind;
  /**
   * Runs belonging to one deliberately-joined structure — the two arms of an
   * L-shaped maze piece, which meet at a shared corner on purpose. Distinct
   * pieces must keep {@link WALL_RUN_GAP} apart; arms of the same piece are
   * exempt, because "these two touch" is the whole point of an L.
   */
  readonly piece: number;
}

/**
 * Half the thickness of a run, for clearance maths.
 *
 * Taken from what is actually built: the stone runs' coping stone is the
 * widest part of them at 0.72 m (`buildStoneWalls`), wider than the 0.55 m
 * wall below it. Measuring the wall would let two copings touch while the
 * walls still read as clear.
 */
export const WALL_HALF_WIDTH: Record<WallKind, number> = { wood: 0.24, stone: 0.36 };

/**
 * A lollipop tree with a generous enough canopy to climb (see
 * `world/TreeClimbing.ts`). Read-only geometry facts only — Scenery has no
 * opinion about climbing itself, it just tells the truth about where its own
 * trees are.
 */
export interface ClimbableTreeSeed {
  readonly x: number;
  readonly z: number;
  /** World-space height of the top of the canopy — where a head pops out. */
  readonly canopyTopY: number;
  /** The trunk's radius at its foot, so a caller can stand a character just outside it. */
  readonly trunkRadius: number;
  /** What it is drawn from, in the flat frame `x`/`z` are in — for its chip's picture (`createTreeModel`). */
  readonly parts: readonly TreePart[];
  /** Its own trunk and canopy, as the park draws them. */
  readonly drawn: HighlightTarget[];
}

/**
 * One trunk, canopy blob or cone layer belonging to a {@link FoliageOccluder}
 * — everything a stand-in needs to look exactly like the instanced original
 * it is briefly replacing. See `world/FoliageFade.ts`.
 *
 * The park's name for `treeModel.ts`'s {@link TreePart}: same thing, and the
 * alias exists only so the fade machinery keeps reading in the vocabulary of
 * the file it was written against.
 */
export type FoliagePart = TreePart;

/**
 * A whole tree, as far as `world/FoliageFade.ts` is concerned: enough to test
 * "does this sit between the camera and the player" cheaply (a bounding
 * sphere, not the real silhouette) and enough to stand a translucent
 * look-alike in its place the moment it does. Read-only geometry facts only —
 * Scenery has no opinion about fading itself, exactly as it has none about
 * climbing (see {@link ClimbableTreeSeed} above).
 */
export interface FoliageOccluder {
  readonly x: number;
  readonly z: number;
  /**
   * **The flat-frame column this tree stands in** — the very `(x, z)` its trunk
   * was rolled standing on, and the one {@link ClimbableTreeSeed} records.
   *
   * {@link x}/{@link z} are *not* that, and have not been since the trees
   * started leaning: they are the **drawn** centre of the widest canopy blob,
   * which `placeOnSphere` slides outward along the local up. Measured on the
   * canonical seed, the two are **1.67 m apart at a radius of 80 m and 2.94 m
   * at 176 m** — so any code that used `x`/`z` as "where this tree is on the
   * ground" silently stopped finding it.
   *
   * Two live bugs came from exactly that, both found by `check:climb-wave`
   * going red on the sphere branch: {@link Scenery.clearTreesNear} matched a
   * felled tree against {@link climbableTrees} by `x`/`z` and so **never**
   * matched — a felled tree stayed climbable — and the fell search itself
   * probed the canopy's slid centre against the trunk's own radius. Both ask
   * about the foot, so both ask this.
   */
  readonly footX: number;
  /** See {@link footX}. */
  readonly footZ: number;
  /** Vertical centre of the tree's widest canopy blob — the occlusion test's reference point. */
  readonly centreY: number;
  /** Radius of that widest blob. */
  readonly radius: number;
  /**
   * Trunk plus every canopy/cone blob, for a matching stand-in — **in the flat
   * frame, not in world space.** Each `position` is an `(x, z)` and a height
   * above the ground in that column, exactly as the tree was rolled; the drawn
   * instance is that part put through `placeOnSphere` (`makeInstanced`,
   * `FoliageFade`), which lifts it along the leaning local up and so slides it
   * outward. Anything that measures these against drawn geometry must map them
   * the same way first, or it counts the lean zero times or twice — `TreeFact`
   * did the latter and reported a tree standing on the railway (#653, #661).
   * For where the tree itself stands, use {@link footX}/{@link footZ}.
   */
  readonly parts: readonly FoliagePart[];
}

/** One instance inside one of the foliage `InstancedMesh`es, hideable on demand. */
interface HideableInstance {
  readonly mesh: InstancedMesh;
  readonly index: number;
  /** The instance's real transform, to restore when it stops being hidden. */
  readonly matrix: Matrix4;
}

/**
 * One tree's own solid, indexed exactly as {@link FoliageOccluder} — see
 * {@link Scenery.clearTreesNear}.
 */
interface TreeCollider {
  /** The ground its trunk claims about its foot — what "does this tree block that spot" asks against. */
  readonly radius: number;
  /** Its trunk's solid in the physics world, made from the drawn trunk; taken away with it when felled. */
  readonly solids: Solid[];
}

/**
 * One bush clump's own collision registration, indexed exactly as the
 * `bushes` array {@link Scenery} publishes — the bush equivalent of
 * {@link TreeCollider}. A clump is two or three blob *instances* in the one
 * shared `bushes` `InstancedMesh` rather than a single instance, so felling
 * one has to hide a contiguous run rather than one index.
 */
interface BushCollider {
  /** Its solid in the physics world: its stem ({@link bushStem}). `null` for a bush too small to have one, or whose stem would shut a way ({@link clearTightStems}). */
  stem: Collider | null;
  /** First instance index in the shared `bushes` mesh this clump's blobs occupy. */
  readonly instanceStart: number;
  /** How many consecutive instances, starting there, belong to this clump. */
  readonly instanceCount: number;
}

/** Degenerate matrix that renders an instance as nothing — cheaper than touching instance count. */
const HIDDEN_MATRIX = new Matrix4().makeScale(0, 0, 0);

const ballMatrix = new Matrix4();

/** Scratch for leaning a tree's sightline sphere onto the sphere. */
const occluderFlat = new Vector3();
const occluderCentre = new Vector3();
const occluderSpin = new Quaternion();
/** Scratches for testing the treeline's corridor gate where the canopy is *drawn*. */
const canopyFlat = new Vector3();
const canopyDrawn = new Vector3();
const canopySpin = new Quaternion();

/**
 * A wall run as actually built — the run plus the half-width it occupies.
 *
 * Published for the same reason {@link FoliageOccluder} is: a check that wants
 * to prove no two walls cross should measure the walls that exist, not
 * re-derive them from the rules that made them. Re-deriving would only ever
 * prove the rules agree with themselves.
 */
export interface PlacedWallRun {
  readonly from: readonly [number, number];
  readonly to: readonly [number, number];
  readonly height: number;
  readonly kind: WallKind;
  /** Runs sharing this are one structure and may touch. See {@link WallRun}. */
  readonly piece: number;
  /** Half the widest part of it, in metres. See {@link WALL_HALF_WIDTH}. */
  readonly halfWidth: number;
}

/**
 * One planted bush clump — where it stands and how far it spreads.
 *
 * Published for exactly the reason {@link PlacedWallRun} is: the scatter had no
 * observable output at all for bushes, so nothing in the test suite could see
 * one move. That is not a hypothetical gap — bushes shared a generator with the
 * trees, so every tree gained or lost anywhere in the park silently re-rolled
 * all 108 clumps, and no check could have noticed.
 *
 * The clump, not its individual blobs: the blobs are a rendering detail, while
 * the clump is the thing that occupies ground.
 */
export interface PlacedBush {
  readonly x: number;
  readonly z: number;
  /** Radius of the ground the clump occupies ({@link BUSH_COLLIDER}). */
  readonly radius: number;
}

export class Scenery {
  readonly group = new Group();
  /** Every wall run standing in the park. See {@link PlacedWallRun}. */
  readonly wallRuns: readonly PlacedWallRun[];
  /**
   * The subset of trees big enough to climb. See {@link ClimbableTreeSeed}.
   * Mutable internally — {@link clearTreesNear} strikes a felled tree out —
   * exposed read-only because nothing outside this file plants or fells one.
   */
  private readonly climbableTreesMutable: ClimbableTreeSeed[];
  get climbableTrees(): readonly ClimbableTreeSeed[] {
    return this.climbableTreesMutable;
  }
  /**
   * Every tree big enough to hide the player. See {@link FoliageOccluder}.
   * Indexed exactly as {@link hideableInstances} and {@link treeColliders} —
   * the three are filled by the same loop, one push apiece, per tree — so
   * {@link clearTreesNear} can remove all three at once by index.
   */
  private readonly occludersMutable: FoliageOccluder[];
  get foliageOccluders(): readonly FoliageOccluder[] {
    return this.occludersMutable;
  }
  /**
   * Every bush clump standing in the park. See {@link PlacedBush}. Mutable
   * internally for the same reason {@link occludersMutable} is — a felled
   * clump comes out of this list too.
   */
  private readonly bushesMutable: PlacedBush[];
  get bushes(): readonly PlacedBush[] {
    return this.bushesMutable;
  }
  private readonly hideableInstances: HideableInstance[][];
  private readonly treeColliders: TreeCollider[];
  private readonly bushColliders: BushCollider[];
  /** What draws every bush: `world/SoftBushes.ts` leans the ones being pushed through. */
  readonly bushMesh: TiledInstances;

  /** The ball round clump `i` of {@link bushes} as it is drawn: every blob, lean and all. */
  bushBounds(i: number, target: Sphere): Sphere {
    const { instanceStart, instanceCount } = this.bushColliders[i]!;
    const blob = new Sphere();
    const matrix = new Matrix4();
    target.makeEmpty();
    for (let b = 0; b < instanceCount; b += 1) {
      this.bushMesh.getMatrixAt(instanceStart + b, matrix);
      target.union(blob.set(blob.center.set(0, 0, 0), 1).applyMatrix4(matrix));
    }
    return target;
  }

  private readonly physics: Physics;

  /**
   * Draws the decisions the world phase made (`worldPhase.ts`): every tree,
   * bush and wall run here was placed by its own {@link FeatureBuilder}
   * against the claims registry, and nothing is decided in this constructor.
   */
  constructor(physics: Physics, decisions: SceneryDecisions) {
    this.group.name = 'scenery';
    this.physics = physics;
    const foliage = buildFoliage(physics, decisions);
    this.group.add(foliage.group);
    this.climbableTreesMutable = foliage.climbableTrees;
    this.occludersMutable = foliage.occluders;
    this.bushesMutable = foliage.bushes;
    this.hideableInstances = foliage.hideableInstances;
    this.treeColliders = foliage.treeColliders;
    this.bushColliders = foliage.bushColliders;
    this.bushMesh = foliage.bushMesh;
    publishLeaves((sink) => this.forEachBushBall((x, z, radius) => sink(x, z, radius + LEAVES_MARGIN)));
    this.group.add(buildTreeline());
    const built: PlacedWallRun[] = [];
    const runs = decisions.walls.filter((run): run is WallRun => run !== null);
    this.group.add(buildWoodenWalls(physics, built, runs.filter((run) => run.kind === 'wood')));
    this.group.add(buildStoneWalls(physics, built, runs.filter((run) => run.kind === 'stone')));
    this.wallRuns = built;
  }

  /**
   * Every ball of leaves of every bush standing: where its middle is in plan,
   * its radius, and which instance of {@link bushMesh} draws it.
   */
  forEachBushBall(visit: (x: number, z: number, radius: number, instance: number) => void): void {
    for (const { instanceStart, instanceCount } of this.bushColliders) {
      for (let i = instanceStart; i < instanceStart + instanceCount; i += 1) {
        const e = this.bushMesh.getMatrixAt(i, ballMatrix).elements;
        visit(e[12]!, e[14]!, Math.hypot(e[0]!, e[1]!, e[2]!), i);
      }
    }
  }

  /** Every bush standing: its middle, and how far its leaves reach from there. */
  forEachBush(visit: (x: number, z: number, leaves: number) => void): void {
    this.bushesMutable.forEach(({ x, z }, i) => {
      const { instanceStart, instanceCount } = this.bushColliders[i]!;
      let leaves = 0;
      for (let at = instanceStart; at < instanceStart + instanceCount; at += 1) {
        const e = this.bushMesh.getMatrixAt(at, ballMatrix).elements;
        leaves = Math.max(leaves, Math.hypot(e[12]! - x, e[14]! - z) + Math.hypot(e[0]!, e[1]!, e[2]!));
      }
      visit(x, z, leaves);
    });
  }

  /**
   * **A stem stands only where she can walk all the way round it.** Any other
   * is taken out, and its bush is all leaves: in a thicket two stems can be
   * nearer together than she is wide, and one beside a fence or a lamp shuts
   * the gap between them, and pushing on through the leaves would stop her dead
   * on something she cannot see.
   *
   * Called once, with everything solid in the park built and nobody yet
   * planning a walk through it. Returns how many went.
   */
  clearTightStems(): number {
    const { physics } = this;
    physics.flush();
    physics.stepWorld();
    // What stops a walker: from over her step to over her head.
    const low = BUILDING_STEP_UP + 0.05;
    const high = 2.1;
    // What is near something else goes first, so no stem gives way to one that then goes itself.
    let went = 0;
    const clear = (bush: BushCollider, stem: Collider): void => {
      physics.remove(stem);
      bush.stem = null;
      went += 1;
    };
    for (const bush of this.bushColliders) {
      const { stem } = bush;
      if (!stem) continue;
      const round = new physics.R.Cylinder((high - low) / 2, stem.radius() + 2 * PLAYER_RADIUS + WALK_ROUND_SPARE);
      const turn = stemTurn.copy(stem.rotation() as Quaternion);
      const at = stemCentre.copy(stem.translation() as Vector3);
      // flat-ok: the stem's own axis, turned with it to the planet's up
      at.addScaledVector(stemFlat.set(0, 1, 0).applyQuaternion(turn), (low + high) / 2 - (BUSH_STEM_TOP - BUSH_STEM_SINK) / 2);
      let tight = false;
      physics.world.intersectionsWithShape(
        at,
        turn,
        round,
        (c) => {
          const what = physics.infoOf(c)?.what;
          tight = what !== 'bush' && what !== 'ground' && !physics.moverOf(c);
          return !tight;
        },
        physics.R.QueryFilterFlags.EXCLUDE_SENSORS,
        ASK_PAST_PEOPLE,
      );
      if (tight) clear(bush, stem);
    }
    // Then of any two too near each other, the later planted.
    const kept: Collider[] = [];
    for (const bush of this.bushColliders) {
      const { stem } = bush;
      if (!stem) continue;
      const own = stem.translation();
      const tight = kept.some((other) => {
        const there = other.translation();
        // flat-ok: a straight 3-D distance between two stems, not a height
        return Math.hypot(there.x - own.x, there.y - own.y, there.z - own.z) < stem.radius() + other.radius() + 2 * PLAYER_RADIUS + WALK_ROUND_SPARE;
      });
      if (tight) clear(bush, stem);
      else kept.push(stem);
    }
    return went;
  }

  /**
   * Swaps one tree (indexed exactly as {@link foliageOccluders}) between its
   * ordinary instanced rendering and invisible.
   *
   * `world/FoliageFade.ts` calls this the instant a tree starts (or stops)
   * standing between the camera and the player, so it can put a translucent
   * look-alike in its place instead — an `InstancedMesh` has no per-instance
   * opacity to animate directly. Always flipped at full opacity on both
   * sides (the look-alike starts solid and only fades after the swap), so
   * there is nothing to see at the moment it happens.
   */
  setTreeHidden(occluderIndex: number, hidden: boolean): void {
    const instances = this.hideableInstances[occluderIndex];
    if (!instances) return;
    // A trunk's solid is made from its drawn instance when the physics world
    // next builds; build it now, before the instance is swapped to nothing,
    // or a tree hidden on the first frame would be a ghost for good.
    this.physics.flush();
    for (const { mesh, index, matrix } of instances) {
      mesh.setMatrixAt(index, hidden ? HIDDEN_MATRIX : matrix);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /**
   * **Fells every tree and bush clump standing in a disc at (x, z, radius).**
   *
   * The mechanism a park already has for making a tree disappear
   * ({@link setTreeHidden}'s swap to {@link HIDDEN_MATRIX}) — a permanent
   * felling is the same swap, just never swapped back — plus taking the
   * plant's own solid out of the physics world, so the ground it stood on
   * genuinely reads as clear afterwards rather than looking clear while still
   * refusing anything that asks. A bush clump gets the identical treatment: its blob
   * instances are a contiguous run in the shared `bushes` mesh rather than a
   * `hideableInstances` entry, so they are hidden by index range instead, but
   * the swap and the collision removal are the same two moves.
   *
   * This is for `coaster/pylons.ts`: a support spot that is otherwise good
   * but has foliage standing on it should get that foliage cleared rather
   * than be skipped, the way a real park would clear ground to hold its own
   * ride up (issue #301) — Jim's own example was a dense tree-and-bush
   * cluster, not trees alone. It is **not** a general "remove any collider"
   * escape hatch — only this file's own trees and bush clumps are
   * candidates, found by walking the same lists {@link foliageOccluders} and
   * {@link bushes} publish, so nothing outside a plant's own footprint is
   * ever at risk of being cleared by a support search.
   *
   * Trees are removed from {@link occludersMutable}, {@link hideableInstances}
   * and {@link treeColliders} by splicing every index that matched; bushes
   * from {@link bushesMutable} and {@link bushColliders} the same way. Both
   * loops walk from the end backwards so an earlier splice never invalidates
   * a later index still to be checked. A felled tree that happened to be
   * climbable also comes out of {@link climbableTreesMutable} (matched by
   * `footX`/`footZ`, since that list is a *subset* of the trees and does not
   * share their indices — and **not** by `x`/`z`, which is the canopy's drawn
   * centre and is metres away from the foot on the sphere; see
   * {@link FoliageOccluder.footX}).
   *
   * Must run before anything reads these lists and keeps its own copy of an
   * index into them — `World.ts` builds the Sky Cruiser (and so calls this)
   * before `TreeLights` strings a garland between trees or `NpcSystem` hands
   * climbable trees to its wander drivers, which is what makes felling here
   * safe rather than merely convenient.
   *
   * Returns how many plants were actually felled in total, so a caller can
   * tell "the spot is clear now" from "there was nothing here to clear".
   */
  /**
   * Non-mutating twin of {@link clearTreesNear} — "would felling here find
   * anything", not "fell it now". Same matching rule (a tree or bush clump
   * whose own radius brings it within `radius` of `(x, z)`), zero side
   * effects.
   *
   * Exists for `train/bridgeFootprint.ts`'s search (issues #317, #319,
   * scatterDecoupling regression found reviewing PR #330): the width/shift
   * backtracking loop tries many candidates before settling on one, and only
   * the *winning* candidate should ever actually fell a tree — a rejected
   * candidate that happened to probe a point near a tree must not remove it,
   * or which trees end up standing becomes a function of every candidate the
   * search happened to *consider*, not just the one it *kept*. The search
   * uses this to ask "is this candidate viable, felling included" without
   * committing to the fell; the one, final commit for whichever candidate is
   * actually kept calls {@link clearTreesNear} for real.
   */
  hasFellableTreeNear(x: number, z: number, radius: number): boolean {
    for (let i = 0; i < this.occludersMutable.length; i += 1) {
      const tree = this.occludersMutable[i]!;
      const trunk = this.treeColliders[i]!;
      // The **foot**, not the canopy's drawn centre: `trunk.radius` is the
      // trunk's own, standing at `(footX, footZ)`. See `footX`.
      if (Math.hypot(tree.footX - x, tree.footZ - z) < radius + trunk.radius) return true;
    }
    for (let i = 0; i < this.bushesMutable.length; i += 1) {
      const bush = this.bushesMutable[i]!;
      if (Math.hypot(bush.x - x, bush.z - z) < radius + bush.radius) return true;
    }
    return false;
  }

  clearTreesNear(x: number, z: number, radius: number): number {
    let felled = 0;
    for (let i = this.occludersMutable.length - 1; i >= 0; i -= 1) {
      const tree = this.occludersMutable[i]!;
      const trunk = this.treeColliders[i]!;
      if (Math.hypot(tree.footX - x, tree.footZ - z) >= radius + trunk.radius) continue;
      this.setTreeHidden(i, true);
      for (const solid of trunk.solids) this.physics.removeSolid(solid);
      const climbableIndex = this.climbableTreesMutable.findIndex(
        (seed) => seed.x === tree.footX && seed.z === tree.footZ,
      );
      if (climbableIndex !== -1) this.climbableTreesMutable.splice(climbableIndex, 1);
      this.occludersMutable.splice(i, 1);
      this.hideableInstances.splice(i, 1);
      this.treeColliders.splice(i, 1);
      felled += 1;
    }
    for (let i = this.bushesMutable.length - 1; i >= 0; i -= 1) {
      const bush = this.bushesMutable[i]!;
      const clump = this.bushColliders[i]!;
      if (Math.hypot(bush.x - x, bush.z - z) >= radius + bush.radius) continue;
      for (let b = 0; b < clump.instanceCount; b += 1) {
        this.bushMesh.setMatrixAt(clump.instanceStart + b, HIDDEN_MATRIX);
      }
      this.bushMesh.commit();
      if (clump.stem) this.physics.remove(clump.stem);
      this.bushesMutable.splice(i, 1);
      this.bushColliders.splice(i, 1);
      felled += 1;
    }
    return felled;
  }
}

// ------------------------------------------------------------------ foliage

/**
 * **How big the ball at the top of a tree must be for a child to climb it.**
 *
 * Taken from the head that has to come out of it, not from the range the
 * scatter happens to roll. A climbing child sits down in the canopy with her
 * head clear of it (`world/TreeClimbing.ts`), and that head is a deliberately
 * enormous cartoon one — `SKULL_RADIUS`, 0.66 m. The ball she comes out of is
 * asked to be **twice** it, so she reads as emerging *from* foliage rather than
 * balancing on top of a pea.
 *
 * Expressed against `SKULL_RADIUS` rather than as the 1.32 it currently works
 * out at, because the two are only meaningful together: shrink the kid's head
 * and a smaller ball would do; grow it and this must follow. It is the same
 * rule ART-AGENT-NOTES §2 keeps asking for — one owner, everybody else asks.
 *
 * ## What it actually admits, measured
 *
 * Every `lollipop` and every `blossom` — their main ball rolls 1.75–2.5, always
 * clear. No `pine`, which has cones and no ball for {@link noteBall} to record.
 * And, **contrary to what this comment claimed until it was checked, some
 * `stack` trees**: 4 / 3 / 3 / 5 / 3 of them across the five CI seeds.
 *
 * The reason is that a stack's three layers roll their radii *independently* —
 * `rng.range(1.6, 2.05) * (1 - i * 0.22)`, so layer 0 spans 1.600–2.050,
 * layer 1 spans **1.248–1.599** and layer 2 spans 0.896–1.148 — and each
 * layer's height offset is scaled by **its own** radius. A fat layer 1 under a
 * thin layer 2 therefore tops the tree. Measured on the built park, the topmost
 * ball of every climbable stack is layer 1, radius 1.381–1.593: layer 1's range
 * straddles this 1.32 bar, which is exactly why a few stacks qualify and most
 * do not. Layer 0 never tops out on any of them.
 *
 * **The geometry is right, and only the old comment was wrong**: those climbers
 * still sit on a ball of at least 1.32 with nothing above it, which is all this
 * constant asks, and `check:climb-wave` passes on those trees like any other.
 * The old wording was written from the *intent* of the kind list it replaced
 * rather than from what the arithmetic does — which is the same fault as the
 * `2.05` bar this rule supersedes, and the reason `climbableTrees` is asked of
 * the finished tree a few hundred lines below instead of guessed at per kind.
 */
export const CLIMBABLE_MIN_CANOPY_RADIUS = 2 * SKULL_RADIUS;

/** One tree the world phase decided. */
export interface TreeDecision {
  readonly x: number;
  readonly z: number;
  readonly kind: TreeKind;
  readonly tree: RolledTree;
  /** Planted to be climbed (the climb-cover pass, the climbable floor), so it must stay climbable if it is ever moved. */
  readonly climbable: boolean;
  /** The scatter's state before this tree's search — `back()` restores it exactly. */
  readonly resume: { readonly attempts: number; readonly phase: 'scatter' | 'cover' | 'floor'; readonly cell: number };
  /** Which tree this is, independent of how many were planted before it — see `scatterIdentity` (procgen/world/sceneryBuilders.ts). */
  readonly identity: number;
}

/**
 * One clump's blobs, rolled from `rng` — the one owner of a bush's shape, so a
 * clump re-rolled from its recorded {@link BushDecision.rollState} (a prebuilt
 * park) is the clump the scatter rolled.
 */
export function rollBush(rng: Rng, x: number, z: number): InstanceItem[] {
  const blobs = rng.int(2, 3);
  const colour = rng.pick(CANOPY_GREENS);
  const y = terrainHeight(x, z);
  const items: InstanceItem[] = [];
  for (let i = 0; i < blobs; i += 1) {
    const radius = rng.range(0.7, 1.3);
    const offset = rng.range(0, TAU);
    const spread = i === 0 ? 0 : rng.range(0.4, 0.85);
    items.push({
      position: new Vector3(x + Math.cos(offset) * spread, y + radius * BALL_PLANTED_AT, z + Math.sin(offset) * spread),
      scale: new Vector3(radius, radius * rng.range(0.72, 0.9), radius),
      rotationY: rng.range(0, TAU),
      colour,
      shade: rng.range(0.9, 1.1),
    });
  }
  return items;
}

/** One bush clump the world phase decided: its blobs, rolled once, drawn later. */
export interface BushDecision {
  readonly x: number;
  readonly z: number;
  /** The stream's {@link Rng.state} the clump was rolled from — {@link rollBush} rolls it again. */
  readonly rollState: number;
  readonly blobs: readonly InstanceItem[];
  readonly resume: number;
  /** Which clump this is, independent of how many were planted before it — see `scatterIdentity` (procgen/world/sceneryBuilders.ts). */
  readonly identity: number;
}

/** The bush scatter's legal ground, measured by its own gate (`bushScatterLedger`, procgen/world/sceneryBuilders.ts). */
export interface BushGround {
  readonly parkM2: number;
  readonly legalM2: number;
  readonly refusals: Readonly<Record<string, number>>;
}

export interface SceneryDecisions {
  readonly trees: readonly TreeDecision[];
  readonly bushes: readonly BushDecision[];
  /** A run the walls builder placed, or `null` where one stepped aside for a later feature. */
  readonly walls: readonly (WallRun | null)[];
}

/** The ground a tree claims: its trunk, which is what a child walks into. */
export const TREE_TRUNK_CLAIM = 0.6;
/** Radius of the ground a bush clump occupies: about its drawn blobs, as planned. */
export const BUSH_COLLIDER = 0.85;
/**
 * **A bush's solid is its stem and nothing else** — Jim, 26 December 2026: *"I
 * think bushes shouldn't be completely blocking - it should be possible to
 * push through them, with only a little collider at the very centre of each
 * bush."* The leaves are `world/SoftBushes.ts`'s: they slow her a little and
 * give way.
 *
 * The stem's radius, as a share of the middle ball of leaves'. That ball is
 * 0.7 to 1.3 m, so a stem is up to 0.0975 m: always thinner than
 * `FOOT_HALF_WIDTH`, so nobody can come to rest standing on one
 * (`narrowTopped`, `physics/CharacterBody.ts`).
 */
export const BUSH_STEM_SHARE = 0.075;
/** A stem thinner than this is none at all, metres: the smallest sixth of the bushes. */
export const BUSH_STEM_LEAST = 0.06;
/**
 * How tall every stem stands, metres: a hair over what she steps up onto
 * (`BUILDING_STEP_UP`, 0.62), so to a planned walk it is something to go round,
 * not a floor. And no taller: come down on, it is a rail end she is never left
 * on, and her body only hops off one with the ground within a step below it
 * (`CharacterBody`'s `leavePerch`). At 0.9 she stayed up there for good.
 */
export const BUSH_STEM_TOP = 0.64;
/** How much wider than she is the way round a stem must be, metres. */
const WALK_ROUND_SPARE = 0.1;
/** How far a stem goes on into the ground, metres. */
const BUSH_STEM_SINK = 0.3;

/** How thick a bush's stem is: its radius, metres, or 0 for a bush with none. */
export function bushStemRadius(blobs: readonly InstanceItem[]): number {
  const radius = BUSH_STEM_SHARE * (blobs[0]?.scale.x ?? 0);
  return radius < BUSH_STEM_LEAST ? 0 : radius;
}

/** The ground a tree claims — its trunk. One owner for the builder and a prebuilt park. */
export function treeClaim(x: number, z: number): Claim {
  return disc(x, z, TREE_TRUNK_CLAIM);
}

/** The ground a bush clump claims. One owner for the builder and a prebuilt park. */
export function bushClaim(x: number, z: number): Claim {
  return disc(x, z, BUSH_COLLIDER);
}

export function disc(x: number, z: number, radius: number): Claim {
  return { kind: 'footprint', shape: { shape: 'disc', x, z, radius } };
}

/** Draw the decided foliage: instanced meshes, colliders, occluders and climbable seeds. */
function buildFoliage(
  physics: Physics,
  decisions: SceneryDecisions,
): {
  group: Group;
  climbableTrees: ClimbableTreeSeed[];
  occluders: FoliageOccluder[];
  bushes: PlacedBush[];
  hideableInstances: HideableInstance[][];
  treeColliders: TreeCollider[];
  bushColliders: BushCollider[];
  bushMesh: TiledInstances;
} {
  const group = new Group();
  group.name = 'foliage';

  const trunks: InstanceItem[] = [];
  const roundCanopies: InstanceItem[] = [];
  const coneCanopies: InstanceItem[] = [];
  const bushes: InstanceItem[] = [];
  const climbableTrees: ClimbableTreeSeed[] = [];
  const occluders: FoliageOccluder[] = [];
  const occluderRefs: { kind: 'trunk' | 'round' | 'cone'; index: number }[][] = [];
  const treeColliders: TreeCollider[] = [];
  const drawnAs: HighlightTarget[][] = [];

  for (const { x, z, tree } of decisions.trees) {
    const lean = tree.lean;
    const parts = tree.parts;
    const drawn: HighlightTarget[] = [];
    drawnAs.push(drawn);
    const refs = fileTreeParts(parts, { trunk: trunks, round: roundCanopies, cone: coneCanopies });
    if (tree.topBallRadius >= CLIMBABLE_MIN_CANOPY_RADIUS) {
      climbableTrees.push({ x, z, canopyTopY: tree.topBallTopY, trunkRadius: 0.55 * lean, parts, drawn });
    }
    occluderFlat.set(x, tree.wideCentreY, z);
    placeOnSphere(occluderFlat, 0, occluderCentre, occluderSpin);
    occluders.push({
      x: occluderCentre.x,
      z: occluderCentre.z,
      footX: x,
      footZ: z,
      centreY: occluderCentre.y,
      radius: tree.wideRadius,
      parts,
    });
    occluderRefs.push(refs);
    treeColliders.push({ radius: 0.55 * lean, solids: [] });
  }

  const bushClumps: PlacedBush[] = [];
  const bushColliders: BushCollider[] = [];
  for (const clump of decisions.bushes) {
    const instanceStart = bushes.length;
    for (const blob of clump.blobs) bushes.push(blob);
    bushColliders.push({ stem: null, instanceStart, instanceCount: clump.blobs.length });
    bushClumps.push({ x: clump.x, z: clump.z, radius: BUSH_COLLIDER });
  }

  // Flat facets sit inside the ball they are cut from, so an 80-triangle blob
  // drawn at radius 1 is a smaller bush than the 180-triangle one the park was
  // laid out with. 1.025 gives it that blob's volume back (3.94 m³ a unit ball).
  const bushGeometry = icosahedronLevels((detail) => facetted(new IcosahedronGeometry(1.025, detail)), [1, 0], 4);
  // Perf step 10 (frustum culling): each of these was ONE mesh over the whole
  // park, so every tree and bush was submitted whenever one was on screen.
  // `TiledInstances` re-groups the very same instances into ground tiles that
  // three culls one by one; an instance keeps the index it has here, and
  // `locate` hands back the tile mesh and row that now hold it.
  const trunkMesh = TiledInstances.fromInstancedMesh(makeInstanced('tree-trunks', FOLIAGE_GEOMETRY.trunk, foliageMaterial('bark'), trunks, true));
  const canopyMesh = TiledInstances.fromInstancedMesh(makeInstanced('tree-canopies', FOLIAGE_GEOMETRY.round, foliageMaterial('leaves'), roundCanopies, true));
  const coneMesh = TiledInstances.fromInstancedMesh(makeInstanced('tree-cones', FOLIAGE_GEOMETRY.cone, foliageMaterial('needles'), coneCanopies, true));
  const bushMesh = TiledInstances.fromInstancedMesh(makeInstanced('bushes', bushGeometry, foliageMaterial('leaves', { ball: true }), bushes, true));
  group.add(trunkMesh.group, canopyMesh.group, coneMesh.group, bushMesh.group);

  // **Solid as drawn.** A tree is its trunk (a hull of the drawn trunk): the
  // canopy is leaves. A bush is leaves too, round its stem ({@link bushStem}).
  occluderRefs.forEach((refs, tree) => {
    for (const { kind, index } of refs) {
      if (kind !== 'trunk') continue;
      const { mesh, row } = trunkMesh.locate(index);
      treeColliders[tree]!.solids.push(...physics.solidInstances(mesh, 'hull', 'tree', [row]));
    }
  });
  decisions.bushes.forEach((clump, i) => {
    bushColliders[i] = { ...bushColliders[i]!, stem: bushStem(physics, clump, bushMesh.locate(bushColliders[i]!.instanceStart)) };
  });
  bushMesh.nudgeable(BUSH_GIVE);

  const scratchMatrix = new Matrix4();
  const hideableInstances: HideableInstance[][] = occluderRefs.map((refs, tree) =>
    refs.map(({ kind, index }) => {
      const tiles = kind === 'trunk' ? trunkMesh : kind === 'round' ? canopyMesh : coneMesh;
      // Hiding and restoring writes a zero matrix or this original one, both of
      // which the tile's built bound already contains, so writing straight to
      // the tile mesh (as `setTreeHidden` does) never needs a bounds refresh.
      const { mesh, row } = tiles.locate(index);
      mesh.getMatrixAt(row, scratchMatrix);
      drawnAs[tree]!.push(highlightInstance(mesh, row));
      return { mesh, index: row, matrix: scratchMatrix.clone() };
    }),
  );

  return { group, climbableTrees, occluders, bushes: bushClumps, hideableInstances, treeColliders, bushColliders, bushMesh };
}

const stemFlat = new Vector3();
const stemCentre = new Vector3();
const stemTurn = new Quaternion();

/**
 * **A bush's solid: its stem**, a post at the very middle of the clump, standing
 * up off the planet there. `ball` is the ball of leaves it stands in: what
 * `check:collider-fit` holds it to the middle of.
 */
function bushStem(physics: Physics, clump: BushDecision, ball: TileSlot): Collider | null {
  const radius = bushStemRadius(clump.blobs);
  if (radius === 0) return null;
  stemFlat.set(clump.x, terrainHeight(clump.x, clump.z) + (BUSH_STEM_TOP - BUSH_STEM_SINK) / 2, clump.z);
  placeOnSphere(stemFlat, 0, stemCentre, stemTurn);
  const desc = physics.R.ColliderDesc.cylinder((BUSH_STEM_TOP + BUSH_STEM_SINK) / 2, radius)
    .setTranslation(stemCentre.x, stemCentre.y, stemCentre.z)
    .setRotation(stemTurn);
  return physics.addStatic(desc, 'bush', { drawn: [{ object: ball.mesh, instance: ball.row }] });
}

/** How many trees the band tries to stand. */
const TREELINE_TRIES = 540;
/** What became of a try: refused before its last draws, refused after them, or planted. */
const EARLY = '0';
const LATE = '1';
const PLANTED = '2';

/**
 * The band's trees, a letter a try in `verdicts` saying what became of each.
 * With `answered` (a scatter's own `verdicts`, saved with the park) nothing is
 * asked again: the same draws are taken, and the letters say which trees stand.
 */
function scatterTreeline(
  { trunk: trunkPart, canopy: canopyPart }: ReturnType<typeof treelineTreeParts>,
  answered: string | null,
): { readonly trunks: InstanceItem[]; readonly canopies: InstanceItem[]; readonly verdicts: string } {
  const rng = new Rng(0x7e3711);
  const trunks: InstanceItem[] = [];
  const canopies: InstanceItem[] = [];
  let verdicts = '';
  /** Every planted tree's faces, as drawn, for the next to be held against. */
  const plantedFaces: TreeFaces[] = [];

  /** Whether this tree may stand, with every draw it takes taken; if so, the next is held against it. */
  const standsClear = (trunk: InstanceItem, canopy: InstanceItem): boolean => {
    // **No face of this tree in another tree's plane.** Scattered at random,
    // two canopies that overlap can land with a facet each in one plane: on
    // seed 15 two 3.8 mm apart, on seed 14 two 4.4 mm apart, a seam that
    // shimmers as the camera moves (`check:coplanar`, #946). It was there
    // while the band was instanced too, only unmeasured — the sweep never
    // holds one instanced mesh's instances against each other. So a tree is
    // refused if any face of it, as drawn, would share a plane with a planted
    // tree's: the sweep's own question (`treeFacesSharePlane`). The test comes
    // after every draw this tree takes, so a refusal does not shift the
    // stream, and every other tree stands exactly where it did.
    // **And no part of it, as drawn, in the bus's road.** The gate above asks
    // the corridor about the canopy's centre and its radius; out here the
    // planet leans a tree by as much as 37 degrees, so a trunk four metres
    // tall spreads over two of ground and a canopy stretched up by its roll
    // spreads wider than its radius. `parkFacts.ts`'s sweep measures each part
    // from its drawn vertices — its middle and its reach round that — and so
    // does this, after the draws, so a refusal moves no other tree.
    if (partInTheBusRoad(trunkPart, trunk) || partInTheBusRoad(canopyPart, canopy)) return false;
    // **Nor on the road where it carries on past the tails** (`farRoadRoute.ts`):
    // the same move for the same reason — the road round the planet is a pure
    // plan, made before any tree exists, so the woodland gives way to it. Asked
    // after every draw this tree takes, so a refusal moves no other tree.
    if (partOnTheFarRoad(trunkPart, trunk) || partOnTheFarRoad(canopyPart, canopy)) return false;

    // **Nor in the Rail Race's track.** Where its lanes change places the outside
    // one dips (`railRace/laneSwaps.ts`), low enough for a tall tree to stand in.
    if (partInTheRailRace(trunkPart, trunk) || partInTheRailRace(canopyPart, canopy)) return false;

    const faces = treeFaces([
      [trunkPart, trunk],
      [canopyPart, canopy],
    ]);
    if (plantedFaces.some((planted) => treeFacesSharePlane(faces, planted))) return false;

    plantedFaces.push(faces);
    return true;
  };

  // The band is a distance *beyond the park's edge*, not a pair of radii. It
  // has to sit the same way relative to the cut on every bearing, or it screens
  // the terrain edge on one side of the park and stands out on bare hillside on
  // the other. These are the old numbers restated: the treeline used to begin
  // 11.5 m outside the masonry and finish 22 m outside it.
  const bandInner = TREELINE_OUTSET_INNER;
  const bandOuter = TERRAIN_APRON - 1.5;
  const colours = TREELINE_TREE.canopyColours;
  const { height: heightRoll, radius: radiusRoll } = TREELINE_TREE;

  for (let i = 0; i < TREELINE_TRIES; i += 1) {
    const angle = rng.range(0, TAU);
    const outset = rng.range(bandInner, bandOuter);
    const distance = edgeRadiusAt(PARK_BOUNDARY, angle) + outset;
    const x = Math.cos(angle) * distance;
    const z = Math.sin(angle) * distance;
    const ground = terrainHeight(x, z);

    // Slightly taller towards the rim so the band reads as depth, but kept low
    // enough that it screens the terrain edge without swallowing the sky.
    const rimness = (outset - bandInner) / (bandOuter - bandInner);
    const height = rng.range(heightRoll.min, heightRoll.max) + rimness * heightRoll.rim;
    const radius = rng.range(radiusRoll.min, radiusRoll.max) + rimness * radiusRoll.rim;

    // **The band starts 11.5 m outside the park, and the cat bus stops 9 m
    // outside it.** So on the gate's bearing this woodland begins two and a half
    // metres behind the kerb, squarely between the camera and the bus — and
    // because it is scattered here rather than through `isPlantable`, it has
    // never asked the entrance keep-out anything. That is what put trees across
    // the lower-left of the bus in every captured frame from t = 3 to t = 6.
    //
    // Refused rather than moved: an outset nudged along the same bearing is
    // still on the same bearing, and the whole point is to be off it.
    //
    // **This does shift the RNG stream, and an earlier version of this comment
    // claimed it did not.** The `continue` sits above the draws that finish a
    // tree, so a refused one leaves them untaken and every tree after it reads
    // the stream one tree out of step. Measured on the sibling clause below:
    // 436 trunks against 494, and only 115 of the 436 survivors stand where
    // they did — they diverge from the second tree onward. That is cosmetic
    // rather than a fault (the woodland is scattered either way, and the seed
    // still determines it exactly), but it is not what the old sentence
    // promised, and a promise about determinism is worth more than the
    // convenience of leaving it unread.
    //
    // The canopy's own top, not the trunk's: `top = ground + height + radius *
    // 0.35` is where the blob's centre goes and it stands `radius * 1.15` up
    // from there at its tallest roll.
    if (answered === null && hidesTheArrivingBus(x, z, ground + height + radius * 1.5, radius)) {
      verdicts += EARLY;
      continue;
    }

    // **And nothing stands in the road.** Jim, 3 September 2026: the bus drives
    // through trees on its final approach. It does, and structurally rather
    // than by bad luck on one seed — measured on the built park
    // (`scripts/probe-road-trees.mts`), **64 to 106 of these instances per seed
    // reach into the corridor the bus sweeps**, standing at outsets of 13.7 to
    // 21.1 m. That is not a coincidence: this band runs from 11.5 m out to
    // `TERRAIN_APRON - 1.5`, and the road's tails climb from the kerb to
    // `ENTRANCE_ROAD_TAIL_OUTSET` right through it, so the road and the
    // woodland occupy the same annulus by construction.
    //
    // **The trees give way, not the road**, and which way round that goes is a
    // measurement rather than a preference: `roadRoute.ts` derives the corridor
    // from `PARK_BOUNDARY` alone — no scenery, no rides, nothing built — so it
    // is a pure pre-scene plan in exactly the sense {@link onRailway} describes
    // for the train's route, and at the moment it solves, not one tree exists to
    // avoid. The road also has nowhere to go: `check:entrance-road`'s own
    // impossibility proof pins its outset between the bus door's pavement and
    // the rim, with the two bounds crossing by 0.15 m. So the road claims its
    // corridor and the woodland respects it, which is the same move pylon
    // placement makes when it fells foliage.
    //
    // Refused rather than moved, for the reason above. **It shifts the RNG
    // stream**, though — the `continue` is above the draws that finish a tree,
    // so every tree after a refused one reads the stream one tree out of step.
    // Measured: 436 trunks against 494 (so 58 felled is right), and only 115 of
    // the 436 survivors stand where they did, diverging from the second tree.
    // Cosmetic — the woodland is still exactly determined by the seed — but the
    // old sentence here claimed the opposite and was simply false.
    // What a player sees is a cleared run through the woodland where the road
    // comes over the brow, which is what a road through woodland looks like.
    // **One owner for where this canopy's centre sits.** It is used twice — to
    // ask the corridor about the canopy's drawn position, and to place the
    // canopy itself six lines below — and two copies of one expression kept in
    // step by hand is this repo's commonest bug by a distance. It was two
    // copies in the very commit that fixed a variant of the same disease.
    const canopyCentreY = ground + height + radius * TREELINE_TREE.canopyLift;

    // **Tested where the canopy is DRAWN, not where its trunk stands.**
    //
    // `makeInstanced` puts every instance through `placeOnSphere`, which
    // re-measures a part's authored height along the *local* up — so a canopy,
    // being metres above the ground, is drawn further out than the trunk it
    // grew from. Gating on the trunk's `(x, z)` therefore asks the corridor
    // about a patch of ground the canopy does not occupy.
    //
    // Measured on the canonical seed at the park's authored scale: every one of
    // the 460 surviving treeline instances is displaced outward between plant
    // time and draw time — **median 1.80 m, worst 3.21 m** — and 18 canopies
    // landed in the bus's corridor with the gate reporting them clear. The
    // worst sat 0.49 m from the corridor while reaching 2.86 m, so it was
    // 2.37 m into a road the bus drives down.
    //
    // This is the same correction the occluder above already makes, for the
    // same reason and with the same call; its comment has said "at the park's
    // edge that is over a metre sideways" all along. The gate simply never had
    // it.
    if (answered === null) {
      canopyFlat.set(x, canopyCentreY, z);
      placeOnSphere(canopyFlat, 0, canopyDrawn, canopySpin);
      if (distanceToEntranceCorridor(canopyDrawn.x, canopyDrawn.z) < radius) {
        verdicts += EARLY;
        continue;
      }
    } else if (answered[i] === EARLY) {
      continue;
    }

    const trunk: InstanceItem = {
      position: new Vector3(x, ground + height / 2, z),
      scale: new Vector3(TREELINE_TREE.trunkWidth, height, TREELINE_TREE.trunkWidth),
      rotationY: rng.range(0, TAU),
      colour: TREELINE_TREE.trunkColour,
      shade: rng.range(TREELINE_TREE.trunkShade.min, TREELINE_TREE.trunkShade.max),
    };
    const canopy: InstanceItem = {
      position: new Vector3(x, canopyCentreY, z),
      scale: new Vector3(radius, radius * rng.range(TREELINE_TREE.canopyStretch.min, TREELINE_TREE.canopyStretch.max), radius),
      rotationY: rng.range(0, TAU),
      colour: rng.pick(colours),
      shade: rng.range(TREELINE_TREE.canopyShade.min, TREELINE_TREE.canopyShade.max),
    };

    if (answered === null ? !standsClear(trunk, canopy) : answered[i] !== PLANTED) {
      verdicts += LATE;
      continue;
    }
    verdicts += PLANTED;
    trunks.push(trunk);
    canopies.push(canopy);
  }
  return { trunks, canopies, verdicts };
}

/**
 * A dense band of woodland outside the boundary wall.
 *
 * Its job is to hide the edge of the terrain disc (see `buildTerrain`) so that
 * the ground appears to disappear into trees rather than simply stopping in
 * mid-air. Nothing here is reachable, so none of it registers collision and the
 * trees are cheap: trunk plus one blob.
 *
 * The band starts at {@link TREELINE_INNER_RADIUS} rather than a metre outside
 * the park, because the apron outside the wall is no longer empty — the Rail
 * Race's two rings stand on it (2 August 2026). The count went up with the band:
 * the annulus is about 60% larger in area than the one 340 trees used to fill,
 * and a treeline that thins out is a treeline you can see the edge of the world
 * through, which is the one thing it exists to prevent.
 */
function buildTreeline(): Group {
  const group = new Group();
  group.name = 'treeline';
  const parts = treelineTreeParts();
  const { trunk: trunkPart, canopy: canopyPart } = parts;
  // Which trees stand clear of the road, the track and each other is a fact
  // about the park, saved with it (`prebuilt/answers.ts`).
  const verdicts = savedAnswer('treeline', () => scatterTreeline(parts, null).verdicts, (saved) => saved.length === TREELINE_TRIES);
  const { trunks, canopies } = scatterTreeline(parts, verdicts);

  // **One mesh a tree, trunk and canopy together**, each part placed as
  // `makeInstanced` places it and coloured in its vertices, all under one
  // white toon material: the park's static batcher (`world/parkStatics.ts`'s
  // scenery area) then draws the band a tile at a time, one draw a tile. It
  // was an instanced mesh of trunks and another of canopies, each tiled, so
  // two draws a tile — and the Rail Race, looking across the park, drew six
  // of them with not one tree on its screen (`check:cull-audit`, #946). The
  // tree stands where its trunk was stood, its canopy carried into the
  // trunk's frame, so it is still a thing stood on the planet at its own
  // origin, as each instance was.
  //
  // No shadows out here: the treeline sits far outside the sun's shadow frustum
  // and adding it would only cost fill rate.
  const material = toonMaterial(0xffffff, { vertexColors: true });
  const toTrunk = new Matrix4();
  for (let i = 0; i < trunks.length; i += 1) {
    const trunk = trunks[i]!;
    const mesh = new Mesh(undefined, material);
    placeOnSphere(trunk.position, trunk.rotationY, mesh.position, mesh.quaternion);
    toTrunk.compose(mesh.position, mesh.quaternion, UNIT_SCALE).invert();
    // A geometry group a part (one material, so still one draw): what reads
    // the built park part by part — `parkFacts.ts`'s sweep of what is planted
    // by the bus's road — finds the trunk and the canopy each.
    const tree = mergeGeometries([placedPart(trunkPart, trunk, toTrunk), placedPart(canopyPart, canopies[i]!, toTrunk)], true);
    if (!tree) throw new Error('Scenery: a treeline tree\'s trunk and canopy would not merge');
    mesh.geometry = tree;
    mesh.name = 'treeline-tree';
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    group.add(mesh);
  }

  return group;
}


const _partMatrix = new Matrix4();
const _partPosition = new Vector3();
const _partQuaternion = new Quaternion();
const _partColour = new Color();

const UNIT_SCALE = new Vector3(1, 1, 1);

/** Where {@link makeInstanced} draws `item`: its part's own frame into the world. */
function placementOf(item: InstanceItem, target: Matrix4): Matrix4 {
  placeOnSphere(item.position, item.rotationY, _partPosition, _partQuaternion);
  return target.compose(_partPosition, _partQuaternion, item.scale);
}

/** A copy of `part` placed and coloured as {@link makeInstanced} places and colours `item`, carried by `toFrame` from the world into its mesh's frame. */
function placedPart(part: BufferGeometry, item: InstanceItem, toFrame: Matrix4): BufferGeometry {
  const placed = part.clone().applyMatrix4(placementOf(item, _partMatrix).premultiply(toFrame));
  _partColour.setHex(item.colour).multiplyScalar(item.shade);
  const count = placed.getAttribute('position').count;
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) colours.set([_partColour.r, _partColour.g, _partColour.b], i * 3);
  placed.setAttribute('color', new BufferAttribute(colours, 3));
  return placed;
}

/** A tree's faces in the world, as drawn ({@link FACE} numbers each), and the box round them. */
interface TreeFaces {
  readonly faces: Float64Array;
  readonly box: Box3;
}

/** Per face: its unit normal, its three corners, its middle, and its reach from that middle. */
const FACE = 16;

/** Every face of a tree's parts, each placed as {@link placedPart} draws it. Parts are unindexed ({@link bareGeometry}). */
function treeFaces(parts: readonly (readonly [BufferGeometry, InstanceItem])[]): TreeFaces {
  let total = 0;
  for (const [part] of parts) total += part.getAttribute('position').count / 3;
  const faces = new Float64Array(total * FACE);
  const box = new Box3();
  const corners = [new Vector3(), new Vector3(), new Vector3()] as const;
  const [a, b, c] = corners;
  const normal = new Vector3();
  const middle = new Vector3();
  let count = 0;
  for (const [part, item] of parts) {
    const position = part.getAttribute('position');
    placementOf(item, _partMatrix);
    for (let k = 0; k + 2 < position.count; k += 3) {
      a.fromBufferAttribute(position, k).applyMatrix4(_partMatrix);
      b.fromBufferAttribute(position, k + 1).applyMatrix4(_partMatrix);
      c.fromBufferAttribute(position, k + 2).applyMatrix4(_partMatrix);
      normal.subVectors(b, a).cross(middle.subVectors(c, a));
      if (normal.lengthSq() === 0) continue;
      normal.normalize();
      middle.copy(a).add(b).add(c).divideScalar(3);
      const at = count * FACE;
      faces[at] = normal.x;
      faces[at + 1] = normal.y;
      faces[at + 2] = normal.z;
      for (let corner = 0; corner < 3; corner += 1) {
        const p = corners[corner]!;
        faces[at + 3 + corner * 3] = p.x;
        faces[at + 4 + corner * 3] = p.y;
        faces[at + 5 + corner * 3] = p.z;
        box.expandByPoint(p);
      }
      faces[at + 12] = middle.x;
      faces[at + 13] = middle.y;
      faces[at + 14] = middle.z;
      faces[at + 15] = Math.max(a.distanceTo(middle), b.distanceTo(middle), c.distanceTo(middle));
      count += 1;
    }
  }
  return { faces: faces.subarray(0, count * FACE), box };
}

const _drawn = new Vector3();

/**
 * Does `part`, drawn as {@link placedPart} draws `item`, reach into the cat
 * bus's road: its middle (the centre of its drawn extent on the ground) closer
 * to the corridor than its reach round that middle — what `parkFacts.ts`'s
 * sweep of planted things asks of the built park.
 */
function partInTheBusRoad(part: BufferGeometry, item: InstanceItem): boolean {
  const position = part.getAttribute('position');
  placementOf(item, _partMatrix);
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  const xs = new Float64Array(position.count);
  const zs = new Float64Array(position.count);
  for (let k = 0; k < position.count; k += 1) {
    _drawn.fromBufferAttribute(position, k).applyMatrix4(_partMatrix);
    xs[k] = _drawn.x;
    zs[k] = _drawn.z;
    minX = Math.min(minX, _drawn.x);
    maxX = Math.max(maxX, _drawn.x);
    minZ = Math.min(minZ, _drawn.z);
    maxZ = Math.max(maxZ, _drawn.z);
  }
  const x = (minX + maxX) / 2;
  const z = (minZ + maxZ) / 2;
  let reach = 0;
  for (let k = 0; k < position.count; k += 1) reach = Math.max(reach, Math.hypot(xs[k]! - x, zs[k]! - z));
  return distanceToEntranceCorridor(x, z) < reach;
}

/**
 * Does `part`, drawn as {@link placedPart} draws `item`, reach over the road
 * where it carries on round the planet: its middle, carried down its radial
 * to the ground, nearer the road's centre line than half the road's width, a
 * hand's breadth, and as far as the part spreads across the ground there —
 * every drawn corner's distance from the middle, square to the planet's up.
 * A footprint, not a corner at a time, so a wide canopy cannot straddle the
 * road with its corners either side of it.
 */
function partOnTheFarRoad(part: BufferGeometry, item: InstanceItem): boolean {
  const position = part.getAttribute('position');
  placementOf(item, _partMatrix);
  _partBox.makeEmpty();
  for (let k = 0; k < position.count; k += 1) _partBox.expandByPoint(_drawn.fromBufferAttribute(position, k).applyMatrix4(_partMatrix));
  const middle = _partBox.getCenter(_partMiddle);
  const up = _partUp.set(middle.x, middle.y - PLANET_CENTRE_WORLD_Y, middle.z).normalize();
  let reach = 0;
  for (let k = 0; k < position.count; k += 1) {
    const offset = _drawn.fromBufferAttribute(position, k).applyMatrix4(_partMatrix).sub(middle);
    const along = offset.dot(up);
    reach = Math.max(reach, Math.sqrt(Math.max(0, offset.lengthSq() - along * along)));
  }
  const keep = FAR_ROAD_KEEP_CLEAR + reach;
  return distanceToFarRoad(middle.x, middle.y, middle.z, keep + 1) < keep;
}

/** Does any drawn corner of `part` stand in a lane of the race ring, or in the supports beside one? */
function partInTheRailRace(part: BufferGeometry, item: InstanceItem): boolean {
  placementOf(item, _partMatrix);
  for (const corner of cornersOf(part)) {
    if (RAIL_RACE_PLAN.raceRing.tracksReach(_drawn.copy(corner).applyMatrix4(_partMatrix))) return true;
  }
  return false;
}

/**
 * Where `part` has corners, each place once: its faces share none
 * ({@link bareGeometry}), so its vertices are five or six to a corner, and the
 * same question asked of each was most of a second of the park's build.
 */
function cornersOf(part: BufferGeometry): readonly Vector3[] {
  let corners = _corners.get(part);
  if (!corners) {
    const position = part.getAttribute('position');
    const places = new Map<string, Vector3>();
    for (let k = 0; k < position.count; k += 1) {
      const corner = new Vector3().fromBufferAttribute(position, k);
      places.set(`${corner.x},${corner.y},${corner.z}`, corner);
    }
    corners = [...places.values()];
    _corners.set(part, corners);
  }
  return corners;
}
const _corners = new WeakMap<BufferGeometry, readonly Vector3[]>();

const _partBox = new Box3();
const _partMiddle = new Vector3();
const _partUp = new Vector3();

const FAR_ROAD_KEEP_CLEAR = ROAD_HALF_WIDTH + 0.5;

const _reach = new Box3();
const COS_SEAM_ANGLE = Math.cos(COPLANAR_SEAM_ANGLE);

/**
 * Would a face of one tree share a plane with a face of the other —
 * `check:coplanar`'s question (`scripts/coplanar-sweep.mts`): facing the same
 * way within {@link COPLANAR_SEAM_ANGLE}, every corner of each within
 * {@link COPLANAR_SEAM_BAND} of the other's plane. Where the sweep then asks
 * how much the two overlap, this asks only whether they could — their middles
 * closer than their reaches — so it refuses a little more than the sweep
 * would report, never less.
 */
function treeFacesSharePlane(one: TreeFaces, other: TreeFaces): boolean {
  if (!_reach.copy(other.box).expandByScalar(COPLANAR_SEAM_BAND).intersectsBox(one.box)) return false;
  const p = one.faces;
  const q = other.faces;
  for (let i = 0; i < p.length; i += FACE) {
    const nx = p[i]!;
    const ny = p[i + 1]!;
    const nz = p[i + 2]!;
    for (let j = 0; j < q.length; j += FACE) {
      const mx = q[j]!;
      const my = q[j + 1]!;
      const mz = q[j + 2]!;
      if (nx * mx + ny * my + nz * mz < COS_SEAM_ANGLE) continue;
      const apart = Math.hypot(p[i + 12]! - q[j + 12]!, p[i + 13]! - q[j + 13]!, p[i + 14]! - q[j + 14]!);
      if (apart >= p[i + 15]! + q[j + 15]!) continue;
      let separation = 0;
      for (let corner = 3; corner < 12; corner += 3) {
        separation = Math.max(
          separation,
          Math.abs((q[j + corner]! - p[i + 3]!) * nx + (q[j + corner + 1]! - p[i + 4]!) * ny + (q[j + corner + 2]! - p[i + 5]!) * nz),
          Math.abs((p[i + corner]! - q[j + 3]!) * mx + (p[i + corner + 1]! - q[j + 4]!) * my + (p[i + corner + 2]! - q[j + 5]!) * mz),
        );
      }
      if (separation <= COPLANAR_SEAM_BAND) return true;
    }
  }
  return false;
}


/**
 * The rail corridor, the platforms, and every bridge's deck and ramps. The
 * dependency used to point the other way — the route was solved against the
 * finished collision world and bent around trees — but the route is a pure
 * pre-scene plan now (`train/plan.ts`), so the trees are the ones that give
 * way. The bridge check is the same trick one step further: issue #116's
 * bridges are pure geometry off that same plan, not yet built either, so
 * asking `isInBridgeFootprint` costs nothing that was not already being
 * spent — see that module's own header for why a plant needs to know at all
 * (a lamp planted well clear of the *old*, narrow corridor still landed on
 * a ramp's own low end).
 */
export function onRailway(x: number, z: number, clearance: number): boolean {
  const route = TRAIN_PLAN.route;
  const near = route.pointAt(route.distanceNear(x, z), railProbe);
  // Fence at 2.0 m either side, plus the plant's own clearance.
  if (Math.hypot(near.x - x, near.z - z) < 2.6 + clearance) return true;
  for (const station of TRAIN_PLAN.stations.flatMap(platformsOf)) {
    if (Math.hypot(station.standX - x, station.standZ - z) < 5.2 + clearance) return true;
  }
  if (isInBridgeFootprint(x, z)) return true;
  return false;
}
const railProbe = new Vector3();

/**
 * **Somewhere the railway does not already own** — the corridor, its
 * platforms, and every bridge's deck and ramps.
 *
 * The public face of {@link onRailway}, and it exists for the same reason
 * {@link clearOfCruiser} does: a scatter that is not routed through
 * {@link isPlantable} still has to ask *the* owner of "is this the railway",
 * rather than growing a second idea of where the track is.
 *
 * The meadow is that scatter (`world/Flowers.ts`). It asked about paths,
 * plots, tap zones and the Sky Cruiser and never about the train, so a flower
 * could sprout between the rails: found on 3 September 2026 by
 * `check:coplanar`, as `living-flower-stems` sharing a plane with
 * `track-ballast` on pool seed 225. The seam was the symptom; a flower growing
 * out of the ballast, inside a fence a child cannot cross, was the defect.
 */
export function clearOfRailway(x: number, z: number, clearance: number): boolean {
  return !onRailway(x, z, clearance);
}

/**
 * **Where the Sky Cruiser flies too low for this plant to stand under it.**
 *
 * Issue #198: the ride flew through a tree canopy and a bush beside its station
 * on every one of the five CI seeds, and through a wooden wall run on seed 5.
 *
 * The dependency has to point this way round, and not because it is tidier —
 * because the other way is impossible. `COASTER_PLANS` is a module-load
 * constant (`coaster/plan.ts`), so the loop is fully solved before `new World()`
 * runs, while the scatter below happens inside that constructor. **At the moment
 * the route solves, not one tree exists to avoid.** That is the same inversion
 * {@link onRailway} describes for the train, for the same reason, and it is why
 * the fix #198 originally proposed — widening the solver's station window —
 * could not have worked: `groundClearOfPlots` reads `PARK_LAYOUT`, which holds
 * twelve plots and no foliage whatsoever. The bush the canonical seed struck
 * was 3.5 m from the platform, already inside the window that was there.
 *
 * ### Why it asks the plant's own height instead of keeping a flat corridor
 *
 * The cruise floor's comment used to claim 6.2 m "clears the trees". Measured,
 * a canopy reaches **6.68 m** above its own ground and the car's underside at
 * cruise is 6.04 m, so a tall tree under the cruise line is a strike waiting for
 * a seed to place one. But a flat keep-out sized for the tallest possible tree
 * would then apply along most of the loop and take a wide swathe out of a lawn
 * that is already tight enough that the scatter runs out of attempts before it
 * runs out of targets.
 *
 * So the test is the real one: is the car's underside, anywhere it passes near
 * enough, **below this plant's own top**. A bush lives happily under track a
 * lollipop tree cannot, which is both true and cheap.
 *
 * Thresholds come from the ride ({@link CART_ENVELOPE} in `coaster/cart.ts`),
 * never from the generator's `CORRIDOR_RADIUS` — asserting a solver's own target
 * proves only that it can do arithmetic.
 */
interface CruiserSample {
  readonly x: number;
  readonly z: number;
  /** World height of the underside of the car's envelope here. */
  readonly underY: number;
}

/**
 * Grid cell for {@link cruiserGrid}, in metres.
 *
 * Comfortably wider than the widest question anything asks of it (a lollipop's
 * 3.55 m reach plus the car's 0.75 m half-width), so a lookup never has to walk
 * more than a 2x2 block of cells.
 */
const CRUISER_CELL = 8;

let cachedCruiserGrid: Map<string, CruiserSample[]> | null = null;

/**
 * The loop, once, bucketed by ground position.
 *
 * Memoised like {@link wallPlan}: every candidate plant asks the same question
 * of the same solved route. Sampled at half-metre steps, so nothing thin is
 * stepped over — the same spacing `coaster/clearance.ts` sweeps its rays at.
 *
 * Bucketed rather than kept as one list because this is asked a *lot*: the tree
 * scatter alone rejection-samples a quarter of a million candidates, and
 * scanning all ~370 samples for each of them doubled the headless park build
 * from 0.9 s to 1.8 s. Against the grid it is four cells and a handful of
 * distances.
 */
function cruiserGrid(): Map<string, CruiserSample[]> {
  if (cachedCruiserGrid) return cachedCruiserGrid;
  const route = COASTER_PLANS.cruiser.route;
  const grid = new Map<string, CruiserSample[]>();
  const point = new Vector3();
  for (let d = 0; d < route.length; d += 0.5) {
    route.pointAt(d, point);
    const sample: CruiserSample = {
      x: point.x,
      z: point.z,
      underY: point.y - CART_ENVELOPE.below,
    };
    const key = `${Math.floor(sample.x / CRUISER_CELL)},${Math.floor(sample.z / CRUISER_CELL)}`;
    const cell = grid.get(key);
    if (cell) cell.push(sample);
    else grid.set(key, [sample]);
  }
  cachedCruiserGrid = grid;
  return grid;
}

/**
 * Is there room here for something `reach` wide and `topY` tall, clear of the
 * Sky Cruiser?
 *
 * `topY` is metres above this spot's own ground, so it is compared against the
 * car in world height — the track and the plant stand on different terrain.
 */
/** Exported for `LampPosts`, which keeps its poles out from under the same
 * low stretches — one grid, one definition of "the cruiser flies low here". */
export function clearOfCruiser(x: number, z: number, reach: number, topY: number): boolean {
  const plantTop = terrainHeight(x, z) + topY;
  const needed = reach + CART_ENVELOPE.halfWidth;
  const grid = cruiserGrid();
  const minCellX = Math.floor((x - needed) / CRUISER_CELL);
  const maxCellX = Math.floor((x + needed) / CRUISER_CELL);
  const minCellZ = Math.floor((z - needed) / CRUISER_CELL);
  const maxCellZ = Math.floor((z + needed) / CRUISER_CELL);
  for (let cellX = minCellX; cellX <= maxCellX; cellX += 1) {
    for (let cellZ = minCellZ; cellZ <= maxCellZ; cellZ += 1) {
      const cell = grid.get(`${cellX},${cellZ}`);
      if (!cell) continue;
      for (const sample of cell) {
        // The car is over the top of this plant here, so it may stand under it.
        if (sample.underY >= plantTop) continue;
        if (Math.hypot(sample.x - x, sample.z - z) < needed) return false;
      }
    }
  }
  return true;
}


/**
 * Wooden walls at various heights — the design doc asks for things "to run
 * around and hide behind", so these are laid out as a loose, open maze rather
 * than a fence line.
 */
/** A wooden wall's corner post at its foot. */
const POST_FOOT_RADIUS = 0.21;

function buildWoodenWalls(physics: Physics, built: PlacedWallRun[], runs: readonly WallRun[]): Group {
  const group = new Group();
  group.name = 'wooden-walls';

  // Generated, not authored (Decision 5): five L-shaped pieces of hiding
  // maze, seeded off PARK_SEED, each validated against the generated paths
  // and plots. Heights come from a palette that deliberately skips the
  // 1.0-1.5 m band: her jump clears 1.0 m and strands on anything up to
  // ~1.43 m, so a wall is either honestly
  // hoppable or honestly solid, never in the trap between.

  const boardMaterial = fenceBoards();
  const postMaterial = fencePosts();
  const postGeometry = new CylinderGeometry(0.19, POST_FOOT_RADIUS, 1, 8);
  layFencePost(postGeometry, 2);

  /**
   * **One post per corner, however many runs end there.**
   *
   * The maze is L-shaped pieces, so an L's two arms share an endpoint — and
   * each arm used to stand its own post at it. Two
   * eight-sided posts on the same spot put every one of their facets in one
   * plane: nine coplanar seams and 3.13 m² of it, at 1.3 m from a child who is
   * hiding behind that exact corner (#472). The shorter post is entirely
   * inside the taller one, so per `ART_DIRECTION.md` §7 it should not be drawn
   * at all rather than held off by anything.
   *
   * Collected across every run first, then built once each below. A corner
   * takes the **lowest** base and the **highest** top of the runs meeting
   * there, so the surviving post still reaches from the ground each arm stands
   * on to the top of the taller arm — exactly what the pair of them covered
   * between them, in one mesh.
   */
  interface Corner {
    x: number;
    z: number;
    base: number;
    top: number;
  }
  const corners: Corner[] = [];
  /** Same corner, allowing for the endpoints being written twice over. */
  const cornerAt = (x: number, z: number): Corner | undefined =>
    corners.find((corner) => Math.hypot(corner.x - x, corner.z - z) < 0.05);

  for (const run of runs) {
    const [x1, z1] = run.from;
    const [x2, z2] = run.to;
    const length = Math.hypot(x2 - x1, z2 - z1);

    const geometry = new BoxGeometry(length, run.height, WOOD_BOARD_DEPTH);
    // Keep the plank scale constant regardless of how long the wall is.
    scaleUvs(geometry, length / 2.4, run.height / 2.4);
    layFenceBoards(geometry);
    const boards = new Mesh(geometry, boardMaterial);
    // Along the ground, while its two corner posts below stand upright at
    // their own feet, as a fence on a hill does.
    placeWoodBoards(run, boards);
    boards.castShadow = true;
    boards.receiveShadow = true;
    group.add(boards);
    // Solid as drawn, to its real top: a jump that clears the boards lands on
    // them, and she can walk along them.
    physics.solid(boards, 'box', 'wooden garden wall');

    for (const [px, pz] of [run.from, run.to]) {
      // From its own ground, let in a little: a post on a hillside has a downhill side.
      const base = terrainHeight(px, pz) - 0.1;
      const top = base + 0.1 + run.height + 0.32;
      const existing = cornerAt(px, pz);
      if (existing) {
        existing.base = Math.min(existing.base, base);
        existing.top = Math.max(existing.top, top);
      } else {
        corners.push({ x: px, z: pz, base, top });
      }
    }

    built.push({ ...run, halfWidth: WALL_HALF_WIDTH[run.kind] });
  }

  for (const corner of corners) {
    const postHeight = corner.top - corner.base;
    const post = new Mesh(postGeometry, postMaterial);
    post.position.set(corner.x, corner.base + postHeight / 2, corner.z);
    standOnSphere(post);
    post.scale.y = postHeight;
    post.castShadow = true;
    post.receiveShadow = true;
    group.add(post);

    // The post as drawn: taller than the boards either side by a third of a
    // metre, so a child walking along a wall's top meets it (or steps up onto it).
    physics.solid(post, 'hull', 'wooden wall post');
  }

  return group;
}

/**
 * **A stone wall has no top face, because its coping always covers it.**
 *
 * The coping stone is placed from the same foot along the same up, 0.2 m
 * longer and 0.17 m wider than the wall, with its underside exactly on the
 * wall's top — so the wall's own top face is never seen from anywhere. It was
 * still drawn, and where a wall runs into a hillside the ground climbs to meet
 * it: the wall's foot was then the *lower* of its two ends' ground, so at the
 * uphill end the terrain reached the top of the wall and lay in that face's
 * plane, pointing the same way. `check:coplanar` found it on seed 10 at its
 * recorded restart: `terrain | stone-walls`, 0.115 m² at a 9 mm stand-off,
 * the run at (66.8, 1.0). A face nobody can see is a hidden face, and
 * ART_DIRECTION.md §7 says delete it rather than nudge the wall.
 *
 * (Not the underside. That was this fix's first guess, and the sweep proved it
 * wrong: the sweep only pairs faces pointing the *same* way, and the underside
 * points away from the ground it stands on, so it never fights it.)
 *
 * `BoxGeometry` builds its six faces in the order +x, -x, +y, -y, +z, -z, each
 * `widthSegments * heightSegments * 6` (here one segment, six) indices; the
 * top is the third. Its groups go with it — one material, so they carried
 * nothing, and a group pointing at the wrong triangles is worse than none.
 */
function withoutBoxTop(geometry: BoxGeometry): BoxGeometry {
  const index = geometry.getIndex();
  const perFace = 6;
  if (
    !index ||
    index.count !== 6 * perFace ||
    geometry.parameters.widthSegments !== 1 ||
    geometry.parameters.heightSegments !== 1 ||
    geometry.parameters.depthSegments !== 1
  ) {
    throw new Error(
      `Scenery.ts: withoutBoxTop wants a one-segment box (36 indices), got ${index?.count ?? 0}`,
    );
  }
  const all = Array.from(index.array);
  geometry.setIndex([...all.slice(0, 2 * perFace), ...all.slice(3 * perFace)]);
  geometry.clearGroups();
  return geometry;
}

/** **How far a stone wall's coping runs past each end of the wall.** */
const COPING_END_OVERHANG = 0.1;

/** A wall ball's collar: a sphere's radius, how much wider it is drawn, and the stone left showing past it at the wall's end. */
const COLLAR_RADIUS = 0.13;
const COLLAR_WIDEN = 1.45;
const COLLAR_EDGE = 0.01;

/** A wooden wall's boards, front to back; a stone wall's coping stone, its thickness and its depth. */
const WOOD_BOARD_DEPTH = 0.28;
const COPING_HEIGHT = 0.16;
const COPING_DEPTH = 0.72;

const _wallFrom = new Vector3();
const _wallTo = new Vector3();
const _wallUp = new Vector3();
const _wallBasis = new Matrix4();

/**
 * **Where a straight piece of a wall stands, its middle `height` up the wall**
 * — the one owner of how a wall lies on a hill. It runs from the ground at one
 * end to the ground at the other, so neither end is buried and neither hangs,
 * upright across its own run; and is let into the ground as far as that dips
 * under it anywhere between.
 */
function placeOnWall(run: WallRun, height: number, position: Vector3, quaternion: Quaternion): void {
  const [x1, z1] = run.from;
  const [x2, z2] = run.to;
  _wallFrom.set(x1, terrainHeight(x1, z1), z1);
  _wallTo.set(x2, terrainHeight(x2, z2), z2);
  position.addVectors(_wallFrom, _wallTo).multiplyScalar(0.5);
  upAt(position.x, position.y, position.z, _wallUp);
  let into = 0;
  for (let k = 1; k < WALL_LOOKS; k += 1) {
    const t = k / WALL_LOOKS;
    const x = x1 + (x2 - x1) * t;
    const z = z1 + (z2 - z1) * t;
    // flat-ok: a straight line's own y part of the way along, set against the ground under it there
    into = Math.max(into, (_wallFrom.y + (_wallTo.y - _wallFrom.y) * t - terrainHeight(x, z)) * _wallUp.y);
  }
  const along = _wallTo.sub(_wallFrom).normalize();
  _wallUp.addScaledVector(along, -_wallUp.dot(along)).normalize();
  const across = _wallFrom.crossVectors(along, _wallUp);
  quaternion.setFromRotationMatrix(_wallBasis.makeBasis(along, _wallUp, across));
  position.addScaledVector(_wallUp, height - into);
}
/** Places along a wall the ground under it is looked at, less one. */
const WALL_LOOKS = 8;

/** **A wooden wall's boards, posed** — the one owner of where they stand, for the drawer and for {@link wallTopFace}. */
function placeWoodBoards(run: WallRun, boards: Object3D): void {
  placeOnWall(run, run.height / 2, boards.position, boards.quaternion);
}

/** **A stone wall's coping stone, posed** — the one owner of where it stands, for the drawer and for {@link wallTopFace}. */
function placeCoping(run: WallRun, coping: Object3D): void {
  placeOnWall(run, run.height + COPING_HEIGHT / 2, coping.position, coping.quaternion);
}

/**
 * **The face a wall turns to the sky** — the wooden boards' top, or the stone
 * coping's (the stone wall's own top is never drawn: {@link withoutBoxTop}).
 * What the ground under a wall must stay clear of by `COPLANAR_SEAM_BAND`, or
 * the two lie in one plane and shimmer: `check:coplanar`'s `terrain |
 * wooden-walls` and `terrain | stone-walls`, where a hillside climbed to the
 * top of a wall stood from its lower end. Posed by the drawer's own
 * {@link placeWoodBoards} and {@link placeCoping}, so it is the face drawn.
 */
export function wallTopFace(run: WallRun): {
  readonly centre: Vector3;
  readonly up: Vector3;
  readonly along: Vector3;
  readonly across: Vector3;
  readonly halfLength: number;
  readonly halfDepth: number;
} {
  const pose = new Object3D();
  const length = Math.hypot(run.to[0] - run.from[0], run.to[1] - run.from[1]);
  const stone = run.kind === 'stone';
  if (stone) placeCoping(run, pose);
  else placeWoodBoards(run, pose);
  // flat-ok: the board's/coping's own local +Y, carried into the world by its pose
  const up = new Vector3(0, 1, 0).applyQuaternion(pose.quaternion);
  return {
    centre: pose.position.clone().addScaledVector(up, stone ? COPING_HEIGHT / 2 : run.height / 2),
    up,
    along: new Vector3(1, 0, 0).applyQuaternion(pose.quaternion),
    across: new Vector3(0, 0, 1).applyQuaternion(pose.quaternion),
    halfLength: length / 2 + (stone ? COPING_END_OVERHANG : 0),
    halfDepth: (stone ? COPING_DEPTH : WOOD_BOARD_DEPTH) / 2,
  };
}

/** Low pink stone walls: garden-bed edging around the plaza and a few benches
 *  of stonework out on the lawn. */
function buildStoneWalls(physics: Physics, built: PlacedWallRun[], runs: readonly WallRun[]): Group {
  const group = new Group();
  group.name = 'stone-walls';

  // Four tangent-aligned beds around the plaza plus four lawn benches,
  // generated from the layout (Decision 5). Every stone height is honestly
  // hoppable (<= 1.0 m): the first generated roll put 1.2 m benches in the
  // 1.0-1.43 m trap band and the boot assert refused the park, which is
  // that assert doing exactly its job.

  const wallMaterial = wallStone();
  const copingMaterial = toonMaterial(PALETTE.stonePinkLight);
  const finialMaterial = toonMaterial(PALETTE.stonePink);

  // Ball finial + collar at each end of every run — the one detail that makes a
  // wall look cared for rather than extruded. Instanced, because two extra draw
  // calls for the whole park is affordable and thirty-two is not.
  const placed = runs;
  const finials: Matrix4[] = [];
  const collars: Matrix4[] = [];

  for (const run of placed) {
    const [x1, z1] = run.from;
    const [x2, z2] = run.to;
    const length = Math.hypot(x2 - x1, z2 - z1);

    const geometry = withoutBoxTop(new BoxGeometry(length, run.height, 0.55));
    scaleUvs(geometry, length / 3, run.height / 1.2);
    layWallStone(geometry, 3, 1.2);
    // **Wall and coping lean as one piece: both measured up from the same
    // foot, along the same up** ({@link placeOnWall}). They used to be leant each about its own centre
    // (`standOnSphere`), and those centres are at different heights, so the
    // lean slid the coping sideways off the wall by its height times the tilt:
    // about 9 cm on the canonical seed, which ate its 8.5 cm overhang on one
    // side and put its face 8 mm from the wall's, same way round —
    // `check:coplanar` `stone-walls` Box|Box, 0.152 m². Measured from one foot
    // the coping sits centred on its wall wherever the park leans.
    const wall = new Mesh(geometry, wallMaterial);
    placeOnWall(run, run.height / 2, wall.position, wall.quaternion);
    wall.name = 'stone-wall';
    wall.castShadow = true;
    wall.receiveShadow = true;
    group.add(wall);

    // A rounded coping stone along the top — reads as "sit on me".
    const coping = new Mesh(new BoxGeometry(length + 2 * COPING_END_OVERHANG, COPING_HEIGHT, COPING_DEPTH), copingMaterial);
    placeCoping(run, coping);
    coping.name = 'stone-wall-coping';
    coping.castShadow = true;
    coping.receiveShadow = true;
    group.add(coping);
    // Solid as drawn: the coping's top is a place she can land on and walk along.
    physics.solid(wall, 'box', 'stone garden wall');
    physics.solid(coping, 'box', 'stone garden wall coping');

    // Seated so the ball OVERLAPS its collar and the collar overlaps the
    // coping. Floating them clear leaves a visible gap between ball and wall.
    //
    // **Placed in the coping's own frame**, never from the ground at the wall's
    // end: the wall is one straight piece leaning with the planet at its
    // middle, so its end is not above the ground there by the height it is
    // built at, and balls placed that way floated up to 80 cm off it.
    coping.updateMatrix();
    const onCoping = (x: number, height: number, scale: Vector3): Matrix4 =>
      new Matrix4().compose(new Vector3(x, COPING_HEIGHT / 2 + height, 0).applyMatrix4(coping.matrix), coping.quaternion, scale);
    // In from the coping's end by the collar's own reach, so all of the collar is on the stone.
    const seat = length / 2 + COPING_END_OVERHANG - COLLAR_RADIUS * COLLAR_WIDEN - COLLAR_EDGE;
    for (const end of [-seat, seat]) {
      // The collar is a half ball, open underneath: its rim goes just inside the stone.
      collars.push(onCoping(end, -0.005, new Vector3(COLLAR_WIDEN, 0.55, COLLAR_WIDEN)));
      finials.push(onCoping(end, 0.16, new Vector3(1, 1.15, 1)));
    }

    built.push({ ...run, halfWidth: WALL_HALF_WIDTH[run.kind] });
  }

  // Tiled for frustum culling (perf step 10, `core/tiledInstances.ts`): one mesh spanned every wall in the park.
  const finialTiles = new TiledInstances({
    name: 'wall-finials',
    geometry: new SphereGeometry(0.19, 10, 5),
    material: finialMaterial,
    matrices: finials,
    colors: finials.map(() => new Color(PALETTE.stonePink)),
    castShadow: true,
    receiveShadow: true,
  });
  const collarTiles = new TiledInstances({
    name: 'wall-collars',
    // A half ball of three rows with its top row left out: that row is wholly inside the finial, so it was never seen.
    geometry: new SphereGeometry(COLLAR_RADIUS, 10, 2, 0, Math.PI * 2, Math.PI / 6, Math.PI / 3),
    material: copingMaterial,
    matrices: collars,
    colors: collars.map(() => new Color(PALETTE.stonePinkLight)),
  });
  group.add(collarTiles.group, finialTiles.group);
  // The ball at each end of the coping is solid too; its collar sits inside it and the coping.
  for (const tile of finialTiles.tiles) physics.solidInstances(tile, 'hull', 'stone garden wall finial');

  return group;
}

// ----------------------------------------------------------------- helpers

/** Multiplies a geometry's UVs so a tiling texture keeps a constant scale. *//** Multiplies a geometry's UVs so a tiling texture keeps a constant scale. */
function scaleUvs(geometry: BufferGeometry, sx: number, sy: number): void {
  const uv = geometry.getAttribute('uv');
  if (!uv) return;
  for (let i = 0; i < uv.count; i += 1) {
    uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sy);
  }
  uv.needsUpdate = true;
}

