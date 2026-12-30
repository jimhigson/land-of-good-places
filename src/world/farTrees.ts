import {
  BufferGeometry,
  Color,
  CylinderGeometry,
  Frustum,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Quaternion,
  Sphere,
  Vector3,
  type Camera,
} from 'three';
import { toonMaterial } from '../art/style/materials';
import { lodModeFromUrl, type LodMode } from '../core/instancedLod';
import { hashString, Rng, smoothstep, TAU } from '../core/mathUtils';
import { hidesTheArrivingBus } from './entrance/arrivalSightline';
import { ROAD_HALF_WIDTH } from './entrance/road';
import { distanceToEntranceCorridor, entranceRoadStations } from './entrance/roadRoute';
import { CULLS_ITSELF_KEY, groundInSightAngle, inSightAngle, type FarGround } from './farGround';
import { distanceToFarRoad } from './farRoadRoute';
import { PLANET_CENTRE_WORLD_Y, PLANET_RADIUS } from './geo';
import { PARK_SEED } from './parkManifest';
import { savedAnswer } from './prebuilt/answers';
import { GROUND_WAVE_MAX_DIP } from './terrain';
import { bareGeometry, facetted, TREELINE_TREE, TREELINE_TREE_REACH, TREELINE_TREE_TOP, treelineTreeParts } from './treeModel';

/**
 * **The countryside past the park: trees on the planet, out to the horizon.**
 *
 * Jim, 21 December 2026: *"Yes the road should continue, as should the trees.
 * These should be culled by the horizon almost all the time, but in theory it
 * should be possible to view far away trees and the hot air balloon should do
 * this in practice."*
 *
 * ## What is planted
 *
 * The treeline's own tree (`TREELINE_TREE`: its parts, its rolls, its greens),
 * all over the ball beyond the terrain disc's rim, in **woods and open
 * meadow**: a smooth field of a few long sine waves over the sphere says how
 * wooded each place is, and a candidate is kept with a chance between
 * {@link MEADOW_CHANCE} and {@link WOODS_CHANCE} by it. Deterministic from the
 * park's seed, on its own stream — so nothing the solved park decides moves.
 *
 * ## What is refused
 *
 * A tree may not stand on the road, through another tree, through the
 * treeline (`TreeObstacle`s, measured off the built woodland), over the disc,
 * or in front of the arriving bus (`hidesTheArrivingBus`, as the treeline
 * asks). A refused candidate is **moved**, up to {@link RETRIES} times, a few
 * metres to a fresh spot, and dropped only if none clears — a different
 * decision, never an accepted collision. Every test is made against the tree
 * as drawn: its canopy's centre and reach, its trunk's run.
 *
 * ## What is drawn
 *
 * Never anything past the horizon. Trees are grouped into patches on a
 * cube-sphere grid; when the far ground's cap is chosen again (rarely — see
 * `farGround.ts`) the patches inside it become the candidates, and each frame
 * the candidates are held to the true horizon for the eye's height and the
 * camera's frustum — a dot product and six planes a patch — and only those
 * that pass are packed into the instanced meshes. The meshes are rewritten
 * only when that set changes.
 *
 * **Levels of detail by distance**: the treeline's own parts up close, a
 * twenty-faced blob on a four-sided trunk past {@link FAR_LEVEL_FROM}. Jim:
 * *"if fps is poor on the balloon ride, LOD for the trees is probably the
 * answer"*. `?treeLod=off` draws every far tree at full detail, to compare.
 */

/** A thing far trees may not grow through: a sphere, in world metres. */
export interface TreeObstacle {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radius: number;
}

/** One far tree as drawn, for whatever measures the planted countryside. World metres. */
export interface FarTreeFact {
  /** Where its trunk meets the ground. */
  readonly foot: Vector3;
  /** Its trunk's top, on the same radial. */
  readonly trunkTop: Vector3;
  /** The trunk's radius as drawn. */
  readonly trunkRadius: number;
  readonly canopy: Vector3;
  /** How far the canopy reaches from its centre, on any axis. */
  readonly reach: number;
}

export interface FarTreesStats {
  readonly trees: number;
  readonly patches: number;
  /** Patches inside the far ground's cap: what each frame tests. */
  readonly candidates: number;
  /** Patches over the horizon and in the frustum, last frame, at each level. */
  readonly patchesNear: number;
  readonly patchesFar: number;
  readonly treesNear: number;
  readonly treesFar: number;
  readonly triangles: number;
  readonly packs: number;
  readonly chooses: number;
  readonly chooseMsTotal: number;
  readonly slowestChooseMs: number;
  readonly lod: LodMode;
  /** The last choosing camera's height over the planet's mean surface, metres. */
  readonly eyeHeight: number;
}

/** Candidates thrown over the whole ball: one per this many square metres. Woods fill to about one tree in 35 m². */
const CANDIDATE_AREA = 18;
/** The chance a candidate is kept in the thickest wood, and in open meadow. */
const WOODS_CHANCE = 1;
const MEADOW_CHANCE = 0.03;
/** The wood field: this many waves over the ball, each this long. */
const WOOD_WAVES = 5;
const WOOD_WAVELENGTH = { min: 110, max: 260 };
/** Where on the field (about −1 to 1) meadow turns to wood. */
const WOOD_EDGE = { from: 0.05, to: 0.3 };
/** Moves tried for a refused candidate, and how far each may go, metres. */
const RETRIES = 3;
const RETRY_STEP = 3;
/** How far the trunk is sunk into the ground, so a slope never shows its foot. */
const TRUNK_SINK = 0.3;
/** The trunk's radius as drawn: the part's base radius times the roll's width. */
const TRUNK_RADIUS = 0.32 * TREELINE_TREE.trunkWidth;
/** Air kept between two trees' canopies, metres. */
const CANOPY_GAP = 0.1;
/** Clearance kept from the road's edge, metres. */
const ROAD_MARGIN = 0.5;
/** Patches a cube face is cut into, each way. */
const PATCH_GRID = 8;
/**
 * Past this many metres from the eye (to a patch's nearest point) a patch is
 * drawn at the far level: a 4 m canopy there is under 4% of a 50° picture.
 */
export const FAR_LEVEL_FROM = 90;
/** The tallest a far tree reaches from the planet's centre: the crest of the grass and the tallest tree on it. */
const TALLEST_RADIUS = PLANET_RADIUS + GROUND_WAVE_MAX_DIP + TREELINE_TREE_TOP;
/**
 * How much further round the ball a tree's top can be seen than the grass:
 * the patches inside the far ground's cap widened by this are every patch a
 * camera that stays inside the cap can see a tree in.
 */
const TOP_ALLOWANCE = inSightAngle(PLANET_RADIUS + 1000, TALLEST_RADIUS) - groundInSightAngle(PLANET_RADIUS + 1000);

const _up = new Vector3();
const _tilt = new Quaternion();
const _spin = new Quaternion();
const _matrix = new Matrix4();
const _scale = new Vector3();
const _position = new Vector3();
const _treeUp = new Vector3();
const _colour = new Color();
const _eye = new Vector3();
const _frustum = new Frustum();
const _viewProjection = new Matrix4();
const _sphere = new Sphere();
const _treeSphere = new Sphere();
// flat-ok: the local axis a tree's quaternion is applied to; the tree is oriented along its own local up.
const Y = new Vector3(0, 1, 0);

interface Planted {
  readonly dir: Vector3;
  readonly ground: number;
  readonly height: number;
  readonly radius: number;
  readonly stretch: number;
  readonly trunkYaw: number;
  readonly canopyYaw: number;
  readonly trunkColour: number;
  readonly canopyColour: number;
  readonly canopy: Vector3;
  readonly reach: number;
}

export class FarTrees {
  /** Near trunks, near canopies, far trunks, far canopies. */
  readonly meshes: readonly InstancedMesh[];
  private readonly count: number;
  private readonly trunkMatrices: Float32Array;
  private readonly canopyMatrices: Float32Array;
  private readonly trunkColours: Float32Array;
  private readonly canopyColours: Float32Array;
  private readonly facts: readonly FarTreeFact[];
  private readonly patchStart: Int32Array;
  private readonly patchCount: Int32Array;
  /** Each patch's bounding sphere, world: x, y, z, r. */
  private readonly patchSphere: Float32Array;
  /**
   * Each patch's reach from that same middle, measured as three and the checks
   * measure an instance: by the sphere round its part, scaled by its longest
   * axis. A trunk's is wider than the trunk, so a patch's own sphere, cut to
   * the trees as drawn, does not hold it. What the packed meshes are bound by.
   */
  private readonly patchDrawnReach: Float32Array;
  /** Each patch's middle as a unit direction from the planet's centre, and its angular reach. */
  private readonly patchDirection: Float32Array;
  private readonly patchAngle: Float32Array;
  private readonly patches: number;
  private readonly ground: FarGround;
  private candidates: Int32Array = new Int32Array(0);
  private candidatesFor = -1;
  /** This frame's choice and the last one packed: `patch * 2 + level`. */
  private choice: Int32Array;
  private choiceLength = 0;
  private packed: Int32Array;
  private packedLength = -1;
  private lod: LodMode = lodModeFromUrl('treeLod');
  private packCount = 0;
  private chooseCount = 0;
  private chooseMsTotal = 0;
  private slowestChooseMs = 0;
  private last = { patchesNear: 0, patchesFar: 0, treesNear: 0, treesFar: 0 };
  private eyeHeight = 0;
  /** False under `?farCull=0`: every tree drawn at full detail, as built. */
  private culling = true;
  private readonly trianglesPerTree: readonly [number, number];

  constructor(ground: FarGround, obstacles: readonly TreeObstacle[]) {
    this.ground = ground;
    // Where each tree found room is a fact about the park, saved with it.
    const tries = savedAnswer('farTrees', () => plant(ground, obstacles, null).tries);
    const { planted } = plant(ground, obstacles, tries);
    const count = planted.length;
    this.count = count;

    // --- into patches ----------------------------------------------------
    const patches = 6 * PATCH_GRID * PATCH_GRID;
    this.patches = patches;
    const patchOf = planted.map((tree) => patchIndex(tree.dir));
    const order = planted.map((_, i) => i).sort((a, b) => (patchOf[a] as number) - (patchOf[b] as number) || a - b);
    const patchStart = new Int32Array(patches);
    const patchCount = new Int32Array(patches);
    for (const i of order) {
      const p = patchOf[i] as number;
      patchCount[p] = (patchCount[p] as number) + 1;
    }
    for (let p = 1; p < patches; p += 1) patchStart[p] = (patchStart[p - 1] as number) + (patchCount[p - 1] as number);

    this.trunkMatrices = new Float32Array(count * 16);
    this.canopyMatrices = new Float32Array(count * 16);
    this.trunkColours = new Float32Array(count * 3);
    this.canopyColours = new Float32Array(count * 3);
    const facts: FarTreeFact[] = [];
    order.forEach((i, slot) => {
      const tree = planted[i] as Planted;
      _up.copy(tree.dir);
      _tilt.setFromUnitVectors(Y, _up);
      const centre = (radius: number): Vector3 =>
        new Vector3(_up.x * radius, _up.y * radius + PLANET_CENTRE_WORLD_Y, _up.z * radius);
      // Trunk: from a hand under the ground to the top of its height.
      const trunkLength = tree.height + TRUNK_SINK;
      _position.copy(centre(tree.ground - TRUNK_SINK + trunkLength / 2));
      _spin.setFromAxisAngle(Y, tree.trunkYaw).premultiply(_tilt);
      _scale.set(TREELINE_TREE.trunkWidth, trunkLength, TREELINE_TREE.trunkWidth);
      _matrix.compose(_position, _spin, _scale).toArray(this.trunkMatrices, slot * 16);
      _colour.setHex(tree.trunkColour >>> 8).multiplyScalar((tree.trunkColour & 0xff) / 255);
      _colour.toArray(this.trunkColours, slot * 3);
      // Canopy.
      _spin.setFromAxisAngle(Y, tree.canopyYaw).premultiply(_tilt);
      _scale.set(tree.radius, tree.radius * tree.stretch, tree.radius);
      _matrix.compose(tree.canopy, _spin, _scale).toArray(this.canopyMatrices, slot * 16);
      _colour.setHex(tree.canopyColour >>> 8).multiplyScalar((tree.canopyColour & 0xff) / 255);
      _colour.toArray(this.canopyColours, slot * 3);
      facts.push({
        foot: centre(tree.ground),
        trunkTop: centre(tree.ground + tree.height),
        trunkRadius: TRUNK_RADIUS,
        canopy: tree.canopy.clone(),
        reach: tree.reach,
      });
    });
    this.facts = facts;

    // Each patch's sphere, round everything drawn in it.
    const patchSphere = new Float32Array(patches * 4);
    const patchDirection = new Float32Array(patches * 3);
    const patchAngle = new Float32Array(patches);
    const middle = new Vector3();
    for (let p = 0; p < patches; p += 1) {
      const start = patchStart[p] as number;
      const n = patchCount[p] as number;
      if (n === 0) continue;
      middle.set(0, 0, 0);
      for (let k = start; k < start + n; k += 1) middle.add((facts[k] as FarTreeFact).canopy);
      middle.divideScalar(n);
      let radius = 0;
      for (let k = start; k < start + n; k += 1) {
        const fact = facts[k] as FarTreeFact;
        radius = Math.max(radius, fact.canopy.distanceTo(middle) + fact.reach, fact.foot.distanceTo(middle) + TRUNK_RADIUS);
      }
      patchSphere.set([middle.x, middle.y, middle.z, radius], p * 4);
      const fromCentre = _position.set(middle.x, middle.y - PLANET_CENTRE_WORLD_Y, middle.z);
      fromCentre.normalize();
      patchDirection.set([fromCentre.x, fromCentre.y, fromCentre.z], p * 3);
      // The angle round that middle the patch's trees reach, tree by tree:
      // each stands on its own radial, and nothing of it strays further from
      // that radial than its canopy's reach at the canopy, or its trunk's
      // radius at the foot. Not the bounding sphere's angle — that sphere is
      // a tree's height deep as well as a patch wide, and seen from the
      // planet's centre the depth widened the cone by about a degree, so
      // patches whose every tree was over the horizon were still drawn
      // (`check:far-ground`, 323 such sightings across its eyes).
      let angle = 0;
      for (let k = start; k < start + n; k += 1) {
        const fact = facts[k] as FarTreeFact;
        const canopy = _treeUp.set(fact.canopy.x, fact.canopy.y - PLANET_CENTRE_WORLD_Y, fact.canopy.z);
        const canopyDistance = canopy.length();
        const footDistance = Math.hypot(fact.foot.x, fact.foot.y - PLANET_CENTRE_WORLD_Y, fact.foot.z);
        const off = Math.acos(Math.min(1, Math.max(-1, canopy.divideScalar(canopyDistance).dot(fromCentre))));
        const spread = Math.max(
          Math.asin(Math.min(1, fact.reach / canopyDistance)),
          Math.asin(Math.min(1, fact.trunkRadius / footDistance)),
        );
        angle = Math.max(angle, off + spread);
      }
      patchAngle[p] = angle;
    }
    this.patchStart = patchStart;
    this.patchCount = patchCount;
    this.patchSphere = patchSphere;
    this.patchDirection = patchDirection;
    this.patchAngle = patchAngle;
    this.choice = new Int32Array(patches);
    this.packed = new Int32Array(patches);

    // --- the meshes ----------------------------------------------------------
    const near = treelineTreeParts();
    const far = farParts();
    this.patchDrawnReach = new Float32Array(patches);
    for (const [geometry, matrices] of [
      [near.trunk, this.trunkMatrices],
      [far.trunk, this.trunkMatrices],
      [near.canopy, this.canopyMatrices],
      [far.canopy, this.canopyMatrices],
    ] as const) {
      if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
      for (let p = 0; p < patches; p += 1) {
        middle.fromArray(patchSphere, p * 4);
        const start = patchStart[p] as number;
        for (let k = start; k < start + (patchCount[p] as number); k += 1) {
          _sphere.copy(geometry.boundingSphere as Sphere).applyMatrix4(_matrix.fromArray(matrices, k * 16));
          const reach = Math.max(_sphere.center.distanceTo(middle) + _sphere.radius, patchSphere[p * 4 + 3] as number);
          this.patchDrawnReach[p] = Math.max(this.patchDrawnReach[p] as number, reach);
        }
      }
    }
    const material = toonMaterial(0xffffff);
    const make = (name: string, geometry: BufferGeometry): InstancedMesh => {
      const mesh = new InstancedMesh(geometry, material, Math.max(1, count));
      mesh.name = name;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.matrixAutoUpdate = false;
      mesh.userData[CULLS_ITSELF_KEY] = 'far trees: packed round the camera';
      mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(Math.max(1, count) * 3), 3);
      mesh.instanceMatrix.array.fill(0);
      mesh.count = 0;
      mesh.visible = false;
      return mesh;
    };
    this.meshes = [
      make('far-trees-trunks', near.trunk),
      make('far-trees-canopies', near.canopy),
      make('far-trees-trunks-far', far.trunk),
      make('far-trees-canopies-far', far.canopy),
    ];
    const triangles = (geometry: BufferGeometry): number =>
      (geometry.index ? geometry.index.count : geometry.getAttribute('position').count) / 3;
    this.trianglesPerTree = [triangles(near.trunk) + triangles(near.canopy), triangles(far.trunk) + triangles(far.canopy)];

    // Until a camera has chosen, every tree is drawn up close: a headless park,
    // which draws no frames, is the whole countryside.
    for (let p = 0; p < patches; p += 1) this.choice[p] = p * 2;
    this.choiceLength = patches;
    this.pack();
  }

  /** Every far tree as drawn, for the invariants. */
  planted(): readonly FarTreeFact[] {
    return this.facts;
  }

  /** Stops choosing: every tree stays drawn up close, as built. Only for `?farCull=0`. */
  stopCulling(): void {
    this.culling = false;
  }

  /** Sets the level-of-detail mode from the next frame (`?treeLod=`); for a harness comparing. */
  setLodMode(mode: LodMode): void {
    this.lod = mode;
    this.packedLength = -1;
  }

  /**
   * **Chooses the patches `camera` can see, at their level, and packs them** —
   * see the module header. Call before the park is drawn through `camera`
   * (`chooseFarScenery`), after the far ground has followed it.
   */
  chooseFor(camera: Camera): void {
    const e = camera.matrixWorld.elements;
    const eyeX = e[12] as number;
    const eyeY = e[13] as number;
    const eyeZ = e[14] as number;
    this.eyeHeight = Math.hypot(eyeX, eyeY - PLANET_CENTRE_WORLD_Y, eyeZ) - PLANET_RADIUS;
    if (!this.culling) return;
    const started = performance.now();
    const ground = this.ground;
    if (ground.rebuilds !== this.candidatesFor) this.chooseCandidates();

    _eye.set(eyeX, eyeY - PLANET_CENTRE_WORLD_Y, eyeZ);
    const eyeRadius = _eye.length();
    _eye.divideScalar(eyeRadius || 1);
    const horizon = inSightAngle(eyeRadius, TALLEST_RADIUS);
    _viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_viewProjection, camera.coordinateSystem, camera.reversedDepth);

    let length = 0;
    const directions = this.patchDirection;
    const spheres = this.patchSphere;
    for (const p of this.candidates) {
      const dot =
        (directions[p * 3] as number) * _eye.x +
        (directions[p * 3 + 1] as number) * _eye.y +
        (directions[p * 3 + 2] as number) * _eye.z;
      if (Math.acos(Math.min(1, Math.max(-1, dot))) - (this.patchAngle[p] as number) > horizon) continue;
      _sphere.center.set(spheres[p * 4] as number, spheres[p * 4 + 1] as number, spheres[p * 4 + 2] as number);
      _sphere.radius = spheres[p * 4 + 3] as number;
      if (!_frustum.intersectsSphere(_sphere) || !this.anyTreeIn(p)) continue;
      const nearest = Math.hypot(_sphere.center.x - eyeX, _sphere.center.y - eyeY, _sphere.center.z - eyeZ) - _sphere.radius;
      const level = this.lod === 'off' ? 0 : this.lod === 'low' ? 1 : nearest < FAR_LEVEL_FROM ? 0 : 1;
      this.choice[length] = p * 2 + level;
      length += 1;
    }
    this.choiceLength = length;
    if (!this.sameAsPacked()) this.pack();

    const took = performance.now() - started;
    this.chooseCount += 1;
    this.chooseMsTotal += took;
    this.slowestChooseMs = Math.max(this.slowestChooseMs, took);
  }

  /** Whether any tree of patch `p` is in the picture, `_frustum`: at its edge there are often none, only the patch's room. */
  private anyTreeIn(p: number): boolean {
    const start = this.patchStart[p] as number;
    for (let k = start; k < start + (this.patchCount[p] as number); k += 1) {
      const fact = this.facts[k] as FarTreeFact;
      if (_frustum.intersectsSphere(_treeSphere.set(fact.canopy, fact.reach))) return true;
      const half = fact.canopy.distanceTo(fact.foot) / 2 + fact.trunkRadius;
      if (_frustum.intersectsSphere(_treeSphere.set(_treeUp.copy(fact.foot).lerp(fact.canopy, 0.5), half))) return true;
    }
    return false;
  }

  /** The patches inside the far ground's cap, widened by how far round a tree's top can still be seen. */
  private chooseCandidates(): void {
    const { middle, angle } = this.ground.cap();
    const reach = angle + TOP_ALLOWANCE;
    const list: number[] = [];
    for (let p = 0; p < this.patches; p += 1) {
      if ((this.patchCount[p] as number) === 0) continue;
      const dot =
        (this.patchDirection[p * 3] as number) * middle.x +
        (this.patchDirection[p * 3 + 1] as number) * middle.y +
        (this.patchDirection[p * 3 + 2] as number) * middle.z;
      if (Math.acos(Math.min(1, Math.max(-1, dot))) - (this.patchAngle[p] as number) > reach) continue;
      list.push(p);
    }
    this.candidates = Int32Array.from(list);
    this.candidatesFor = this.ground.rebuilds;
  }

  private sameAsPacked(): boolean {
    if (this.choiceLength !== this.packedLength) return false;
    for (let i = 0; i < this.choiceLength; i += 1) if (this.choice[i] !== this.packed[i]) return false;
    return true;
  }

  /** Copies the chosen patches' trees into the meshes of their level, and draws only those. */
  private pack(): void {
    const [nearTrunks, nearCanopies, farTrunks, farCanopies] = this.meshes as [InstancedMesh, InstancedMesh, InstancedMesh, InstancedMesh];
    const counts = [0, 0];
    const patchesAt = [0, 0];
    const bounds = [new Sphere(), new Sphere()];
    const meshesAt = [
      [nearTrunks, nearCanopies],
      [farTrunks, farCanopies],
    ] as const;
    for (let i = 0; i < this.choiceLength; i += 1) {
      const code = this.choice[i] as number;
      const p = code >> 1;
      const level = code & 1;
      const start = this.patchStart[p] as number;
      const n = this.patchCount[p] as number;
      const at = counts[level] as number;
      const [trunks, canopies] = meshesAt[level] as readonly [InstancedMesh, InstancedMesh];
      (trunks.instanceMatrix.array as Float32Array).set(this.trunkMatrices.subarray(start * 16, (start + n) * 16), at * 16);
      (canopies.instanceMatrix.array as Float32Array).set(this.canopyMatrices.subarray(start * 16, (start + n) * 16), at * 16);
      (trunks.instanceColor!.array as Float32Array).set(this.trunkColours.subarray(start * 3, (start + n) * 3), at * 3);
      (canopies.instanceColor!.array as Float32Array).set(this.canopyColours.subarray(start * 3, (start + n) * 3), at * 3);
      counts[level] = at + n;
      patchesAt[level] = (patchesAt[level] as number) + 1;
      _sphere.center.set(this.patchSphere[p * 4] as number, this.patchSphere[p * 4 + 1] as number, this.patchSphere[p * 4 + 2] as number);
      _sphere.radius = this.patchDrawnReach[p] as number;
      const bound = bounds[level] as Sphere;
      if (bound.isEmpty()) bound.copy(_sphere);
      else bound.union(_sphere);
      this.packed[i] = code;
    }
    this.packedLength = this.choiceLength;
    for (let level = 0; level < 2; level += 1) {
      const n = counts[level] as number;
      for (const mesh of meshesAt[level] as readonly InstancedMesh[]) {
        mesh.count = n;
        mesh.visible = n > 0;
        // Three culls the whole mesh by this before drawing it: exactly the
        // patches packed, so it is never stale and never wider than it must be.
        mesh.boundingSphere = (bounds[level] as Sphere).clone();
        mesh.instanceMatrix.clearUpdateRanges();
        mesh.instanceMatrix.addUpdateRange(0, Math.max(1, n) * 16);
        mesh.instanceMatrix.needsUpdate = true;
        const colours = mesh.instanceColor!;
        colours.clearUpdateRanges();
        colours.addUpdateRange(0, Math.max(1, n) * 3);
        colours.needsUpdate = true;
      }
    }
    this.last = {
      patchesNear: patchesAt[0] as number,
      patchesFar: patchesAt[1] as number,
      treesNear: counts[0] as number,
      treesFar: counts[1] as number,
    };
    this.packCount += 1;
  }

  stats(): FarTreesStats {
    return {
      trees: this.count,
      patches: this.patches,
      candidates: this.candidates.length,
      ...this.last,
      triangles: this.last.treesNear * this.trianglesPerTree[0] + this.last.treesFar * this.trianglesPerTree[1],
      packs: this.packCount,
      chooses: this.chooseCount,
      chooseMsTotal: Math.round(this.chooseMsTotal * 100) / 100,
      slowestChooseMs: Math.round(this.slowestChooseMs * 100) / 100,
      lod: this.lod,
      eyeHeight: Math.round(this.eyeHeight * 10) / 10,
    };
  }
}

let farPartsCache: { readonly trunk: BufferGeometry; readonly canopy: BufferGeometry } | null = null;

/** The far level: the same unit shapes with fewer faces — a four-sided trunk, a twenty-faced blob. */
function farParts(): { readonly trunk: BufferGeometry; readonly canopy: BufferGeometry } {
  farPartsCache ??= {
    trunk: bareGeometry(new CylinderGeometry(0.2, 0.32, 1, 4, 1, true)),
    canopy: bareGeometry(facetted(new IcosahedronGeometry(1, 0))),
  };
  return farPartsCache;
}

/** Which patch of the far trees a unit direction from the planet's centre falls in: for a check grouping what is drawn. */
export function farTreePatch(direction: Readonly<Vector3>): number {
  return patchIndex(direction);
}

/** The furthest from the planet's centre any far tree can reach: what the horizon test is made against. */
export const FAR_TREE_TALLEST_RADIUS = TALLEST_RADIUS;

/** Which patch a unit direction falls in: the cube face it points through, then a cell of that face. */
function patchIndex(direction: Readonly<Vector3>): number {
  const ax = Math.abs(direction.x);
  const ay = Math.abs(direction.y);
  const az = Math.abs(direction.z);
  let face: number;
  let u: number;
  let v: number;
  if (ax >= ay && ax >= az) {
    face = direction.x > 0 ? 0 : 1;
    u = direction.y / ax;
    v = direction.z / ax;
  } else if (ay >= az) {
    face = direction.y > 0 ? 2 : 3;
    u = direction.x / ay;
    v = direction.z / ay;
  } else {
    face = direction.z > 0 ? 4 : 5;
    u = direction.x / az;
    v = direction.y / az;
  }
  const cell = (t: number): number => Math.min(PATCH_GRID - 1, Math.max(0, Math.floor(((t + 1) / 2) * PATCH_GRID)));
  return face * PATCH_GRID * PATCH_GRID + cell(u) * PATCH_GRID + cell(v);
}

/** The letter for a tree no move found room for (`plant`'s `tries`). */
const NO_ROOM = '-';

/** Packs a colour and a shade (0–1, to the 255th) into one number, so a planted tree is plain data. */
function shaded(colour: number, shade: number): number {
  return ((colour << 8) | Math.round(Math.min(1, Math.max(0, shade)) * 255)) >>> 0;
}

/**
 * **Plants the countryside**: candidates over the whole ball, kept by the wood
 * field, each tested as drawn and moved up to {@link RETRIES} times before it
 * is given up. See the module header.
 *
 * `tries` has a letter for each tree the field kept: which move found it room,
 * or {@link NO_ROOM}. Handed back as `answered` it is taken at its word, and
 * nothing is asked of the roads or the other trees again.
 */
function plant(ground: FarGround, obstacles: readonly TreeObstacle[], answered: string | null): { readonly planted: Planted[]; readonly tries: string } {
  const rng = new Rng(hashString(`far-trees:${PARK_SEED}`));
  // The wood field: long waves over the ball.
  const waves = Array.from({ length: WOOD_WAVES }, () => {
    const y = rng.range(-1, 1);
    const around = rng.range(0, TAU);
    const flat = Math.sqrt(1 - y * y);
    const k = TAU / rng.range(WOOD_WAVELENGTH.min, WOOD_WAVELENGTH.max);
    return { x: flat * Math.cos(around) * k, y: y * k, z: flat * Math.sin(around) * k, phase: rng.range(0, TAU) };
  });
  const woodAt = (d: Vector3): number => {
    let sum = 0;
    for (const w of waves) sum += Math.sin((w.x * d.x + w.y * d.y + w.z * d.z) * PLANET_RADIUS + w.phase);
    return smoothstep(WOOD_EDGE.from, WOOD_EDGE.to, sum / Math.sqrt(WOOD_WAVES * 0.5) / 2);
  };

  const planted: Planted[] = [];
  let tries = '';
  let kept = 0;
  const grid = new Map<number, number[]>();
  const obstacleGrid = new Map<number, TreeObstacle[]>();
  if (answered === null) for (const obstacle of obstacles) {
    const key = cellKey(Math.floor(obstacle.x / CELL), Math.floor(obstacle.y / CELL), Math.floor(obstacle.z / CELL));
    const list = obstacleGrid.get(key);
    if (list) list.push(obstacle);
    else obstacleGrid.set(key, [obstacle]);
  }
  // The bus's own road is all near the park: past this, nothing need ask it.
  let busRoadReach = 0;
  if (answered === null) for (const station of entranceRoadStations()) busRoadReach = Math.max(busRoadReach, Math.hypot(station.x, station.z));
  busRoadReach += ROAD_HALF_WIDTH + BUS_SWEEP_SLACK;
  const rimAngle = ground.rimAngle();
  const candidates = Math.round((4 * Math.PI * PLANET_RADIUS * PLANET_RADIUS) / CANDIDATE_AREA);
  const dir = new Vector3();
  const tangentA = new Vector3();
  const tangentB = new Vector3();
  const canopy = new Vector3();
  const foot = new Vector3();
  const trunkTop = new Vector3();
  for (let c = 0; c < candidates; c += 1) {
    // Every draw this candidate could need, up front: the stream is the same
    // whatever is refused, so one refusal moves no other tree.
    const y = rng.range(-1, 1);
    const around = rng.range(0, TAU);
    const keep = rng.unit();
    const rimness = rng.unit();
    const height = rng.range(TREELINE_TREE.height.min, TREELINE_TREE.height.max) + rimness * TREELINE_TREE.height.rim;
    const radius = rng.range(TREELINE_TREE.radius.min, TREELINE_TREE.radius.max) + rimness * TREELINE_TREE.radius.rim;
    const stretch = rng.range(TREELINE_TREE.canopyStretch.min, TREELINE_TREE.canopyStretch.max);
    const trunkYaw = rng.range(0, TAU);
    const canopyYaw = rng.range(0, TAU);
    const trunkShade = rng.range(TREELINE_TREE.trunkShade.min, TREELINE_TREE.trunkShade.max);
    const canopyColour = rng.pick(TREELINE_TREE.canopyColours);
    const canopyShade = rng.range(TREELINE_TREE.canopyShade.min, TREELINE_TREE.canopyShade.max);
    const moves = Array.from({ length: RETRIES * 2 }, () => rng.range(-1, 1) * RETRY_STEP);

    const flat = Math.sqrt(1 - y * y);
    dir.set(flat * Math.cos(around), y, flat * Math.sin(around));
    if (Math.acos(y) < rimAngle) continue; // over the park's own ground
    if (keep >= MEADOW_CHANCE + (WOODS_CHANCE - MEADOW_CHANCE) * woodAt(dir)) continue;
    const answer = answered?.[kept] ?? null;
    kept += 1;
    if (answer === NO_ROOM) continue;

    const reach = radius * Math.max(1, stretch);
    // Two directions across the ground here, for the moves.
    tangentA.crossVectors(dir, Math.abs(dir.y) < 0.9 ? Y : _position.set(1, 0, 0)).normalize();
    tangentB.crossVectors(dir, tangentA);
    const base = dir.clone();
    let found = NO_ROOM;
    for (let attempt = answer === null ? 0 : Number(answer); attempt <= RETRIES; attempt += 1) {
      if (attempt > 0) {
        dir.copy(base)
          .addScaledVector(tangentA, (moves[attempt * 2 - 2] as number) / PLANET_RADIUS)
          .addScaledVector(tangentB, (moves[attempt * 2 - 1] as number) / PLANET_RADIUS)
          .normalize();
      }
      // Its whole canopy beyond the disc's rim.
      if (answer === null && Math.acos(Math.min(1, dir.y)) - (reach + 1) / PLANET_RADIUS < rimAngle) continue;
      const groundRadius = ground.groundRadiusAlong(dir);
      if (!Number.isFinite(groundRadius)) continue;
      const along = (r: number, out: Vector3): Vector3 => out.set(dir.x * r, dir.y * r + PLANET_CENTRE_WORLD_Y, dir.z * r);
      along(groundRadius + height + radius * TREELINE_TREE.canopyLift, canopy);
      along(groundRadius, foot);
      along(groundRadius + height, trunkTop);
      if (answer === null) {
        if (!clearOfRoads(canopy, foot, reach, busRoadReach)) continue;
        if (dir.y > 0 && hidesTheArrivingBus(canopy.x, canopy.z, canopy.y + radius * stretch, reach)) continue;
        if (touchesAny(canopy, reach, foot, trunkTop, obstacleGrid)) continue;
        if (touchesPlanted(canopy, reach, foot, trunkTop, planted, grid)) continue;
      }
      found = String(attempt);

      const index = planted.length;
      planted.push({
        dir: dir.clone(),
        ground: groundRadius,
        height,
        radius,
        stretch,
        trunkYaw,
        canopyYaw,
        trunkColour: shaded(TREELINE_TREE.trunkColour, trunkShade),
        canopyColour: shaded(canopyColour, canopyShade),
        canopy: canopy.clone(),
        reach,
      });
      if (answer === null) {
        const key = cellKey(Math.floor(canopy.x / CELL), Math.floor(canopy.y / CELL), Math.floor(canopy.z / CELL));
        const list = grid.get(key);
        if (list) list.push(index);
        else grid.set(key, [index]);
      }
      break;
    }
    tries += found;
  }
  return { planted, tries };
}

/** Clear of the far road and of the bus's own road, canopy and trunk both. */
function clearOfRoads(canopy: Vector3, foot: Vector3, reach: number, busRoadReach: number): boolean {
  const keep = ROAD_HALF_WIDTH + ROAD_MARGIN + reach;
  if (distanceToFarRoad(canopy.x, canopy.y, canopy.z, keep + 1) < keep) return false;
  // The bus's road is a plan on the park's side of the ball, all near the
  // park, laid on the ground: asked about the foot, the ground the canopy
  // stands over (a canopy's own x, z lean off it with the planet's curve).
  if (foot.y > PLANET_CENTRE_WORLD_Y && Math.hypot(foot.x, foot.z) - reach < busRoadReach &&
    distanceToEntranceCorridor(foot.x, foot.z) < reach + ROAD_MARGIN) return false;
  return true;
}

/** The nearest distance from `point` to the trunk's run from `foot` to `top`. */
function toTrunk(point: Vector3, foot: Vector3, top: Vector3): number {
  const dx = top.x - foot.x;
  // flat-ok: a segment between two points in the same frame; its length is the trunk's own, not a height over ground.
  const dy = top.y - foot.y;
  const dz = top.z - foot.z;
  const ll = dx * dx + dy * dy + dz * dz;
  // flat-ok: as above: a segment's own components, not a height over ground.
  const t = ll > 0 ? Math.min(1, Math.max(0, ((point.x - foot.x) * dx + (point.y - foot.y) * dy + (point.z - foot.z) * dz) / ll)) : 0;
  // flat-ok: as above: a segment's own components, not a height over ground.
  return Math.hypot(point.x - foot.x - dx * t, point.y - foot.y - dy * t, point.z - foot.z - dz * t);
}

/** Grid cell for the neighbour searches, metres: wider than two canopies' reach and a trunk. */
const CELL = 12;
/** How far the bus's swept body can stand out past its road's edge, metres: generous. */
const BUS_SWEEP_SLACK = 10;

/** A cell's key: the planet is under 40 cells across each way. */
function cellKey(ix: number, iy: number, iz: number): number {
  return ((ix + 512) * 1024 + (iy + 512)) * 1024 + (iz + 512);
}

function neighbours<T>(grid: Map<number, T[]>, centre: Vector3, visit: (item: T) => boolean): boolean {
  const ix = Math.floor(centre.x / CELL);
  const iy = Math.floor(centre.y / CELL);
  const iz = Math.floor(centre.z / CELL);
  for (let dx = -1; dx <= 1; dx += 1) {
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        const list = grid.get(cellKey(ix + dx, iy + dy, iz + dz));
        if (!list) continue;
        for (const item of list) if (visit(item)) return true;
      }
    }
  }
  return false;
}

function touchesAny(
  canopy: Vector3,
  reach: number,
  foot: Vector3,
  top: Vector3,
  obstacles: Map<number, TreeObstacle[]>,
): boolean {
  return neighbours(obstacles, canopy, (o) => {
    _position.set(o.x, o.y, o.z);
    return _position.distanceTo(canopy) < reach + o.radius + CANOPY_GAP || toTrunk(_position, foot, top) < o.radius + TRUNK_RADIUS;
  });
}

function touchesPlanted(
  canopy: Vector3,
  reach: number,
  foot: Vector3,
  top: Vector3,
  planted: readonly Planted[],
  grid: Map<number, number[]>,
): boolean {
  return neighbours(grid, canopy, (i) => {
    const other = planted[i] as Planted;
    if (other.canopy.distanceTo(canopy) < reach + other.reach + CANOPY_GAP) return true;
    if (toTrunk(other.canopy, foot, top) < other.reach + TRUNK_RADIUS) return true;
    // Its trunk against this canopy.
    const otherFoot = _scale.copy(other.dir).multiplyScalar(other.ground).setY(other.dir.y * other.ground + PLANET_CENTRE_WORLD_Y);
    const otherTop = _tiltTop.copy(other.dir).multiplyScalar(other.ground + other.height).setY(other.dir.y * (other.ground + other.height) + PLANET_CENTRE_WORLD_Y);
    return toTrunk(canopy, otherFoot, otherTop) < reach + TRUNK_RADIUS;
  });
}
const _tiltTop = new Vector3();

/** For a check that would rather read the bound than restate it: the tallest far tree and its widest reach. */
export const FAR_TREE_BOUNDS = { top: TREELINE_TREE_TOP, reach: TREELINE_TREE_REACH } as const;
