import { Box3, InstancedMesh, Matrix4, Mesh, Vector3, type Object3D } from 'three';
import { isOutlineMesh } from '../../art/style/materials';
import type { Physics } from '../../physics/Physics';
import type { BoundaryExtent } from '../boundary';
import { altitudeAt, liftFromGround, planetRadiusAt, terrainHeight, upAt } from '../terrain';
import type { ObstacleTops } from './flight';

/**
 * **How tall the park stands, as built** — the balloon's one source for what
 * it must fly over (`flight.ts`).
 *
 * Two readings, because neither alone sees everything a child can see:
 *
 * - **What is drawn.** Every mesh in the park, its box's top written into a
 *   2 m grid over the flight's whole reach. This sees what has no collider:
 *   the Skyride's rails, the ferris wheel's rim, the treeline past the wall,
 *   the castle roof's clouds. A box is taller than the thing in it, which is
 *   the safe way to be wrong. Read once, as the park is finished
 *   ({@link DrawnTops.read}), before the live game batches its statics.
 * - **What is solid.** A ray down the planet's up through the physics world,
 *   for the meshes too big for a box to mean anything (the castle's shell, the
 *   hotel tower, the slide's chute): their own triangles answer.
 *
 * **Every top is kept as its radius from the planet's centre**, never as a
 * world `y`: the ground leans by up to a metre of `y` per metre out at the
 * park's edge, so a `y` read a few metres away from where it is compared is
 * mostly planet. A radius against the ground's own radius
 * (`groundRadiusAt`) is the height a child would see.
 *
 * A mesh wider than {@link WIDEST_BOX} is left to the second reading (a path
 * ribbon's box is the whole park), and so is anything floating more than
 * {@link FLOATING} over the ground (the sky's own things); so are lines that
 * run round the park, which the routes add point by point instead
 * ({@link DrawnTops.addPoint}).
 */

/** The grid's cell, metres. */
const CELL = 2;
/** A mesh whose box is wider than this, metres, is measured by its collider instead. */
const WIDEST_BOX = 45;
/** A box whose bottom is this far over the ground, metres, is sky, not park. */
const FLOATING = 45;
/** How high the rays start, metres over the ground. */
const RAY_FROM = 160;

const _box = /* @__PURE__ */ new Box3();
const _instance = /* @__PURE__ */ new Matrix4();
const _matrix = /* @__PURE__ */ new Matrix4();
const _from = /* @__PURE__ */ new Vector3();
const _up = /* @__PURE__ */ new Vector3();

export class DrawnTops implements ObstacleTops {
  private readonly minX: number;
  private readonly minZ: number;
  private readonly columns: number;
  private readonly rows: number;
  /** The highest top in each cell, as its radius from the planet's centre; -Infinity where nothing stands. */
  private readonly tops: Float32Array;
  private physics: Physics | null = null;

  constructor(extent: BoundaryExtent, margin: number) {
    this.minX = extent.minX - margin;
    this.minZ = extent.minZ - margin;
    this.columns = Math.ceil((extent.maxX + margin - this.minX) / CELL) + 1;
    this.rows = Math.ceil((extent.maxZ + margin - this.minZ) / CELL) + 1;
    this.tops = new Float32Array(this.columns * this.rows).fill(Number.NEGATIVE_INFINITY);
  }

  /** Every mesh at or under `roots`, but none under `skip`, its box's top written in. */
  read(roots: readonly Object3D[], skip: readonly Object3D[]): void {
    const skipped = new Set(skip);
    const visit = (object: Object3D): void => {
      if (skipped.has(object)) return;
      if (object instanceof InstancedMesh) {
        const geometry = object.geometry;
        if (!geometry.boundingBox) geometry.computeBoundingBox();
        object.updateWorldMatrix(true, false);
        for (let i = 0; i < object.count; i += 1) {
          object.getMatrixAt(i, _instance);
          _matrix.multiplyMatrices(object.matrixWorld, _instance);
          this.addBox(_box.copy(geometry.boundingBox!).applyMatrix4(_matrix));
        }
      } else if (object instanceof Mesh && !isOutlineMesh(object)) {
        const geometry = object.geometry;
        if (geometry.getAttribute('position')) {
          if (!geometry.boundingBox) geometry.computeBoundingBox();
          object.updateWorldMatrix(true, false);
          this.addBox(_box.copy(geometry.boundingBox!).applyMatrix4(object.matrixWorld));
        }
      }
      for (const child of object.children) visit(child);
    };
    for (const root of roots) visit(root);
  }

  /** A single point's top, world `y` in its own column — a rail's, with the car it carries. */
  addPoint(x: number, z: number, topY: number): void {
    const i = this.cellOf(x, z);
    const top = planetRadiusAt(x, topY, z);
    if (i >= 0 && top > this.tops[i]!) this.tops[i] = top;
  }

  /** Lets the solid reading in too ({@link topNear}'s rays). */
  askSolids(physics: Physics): void {
    this.physics = physics;
  }

  topNear(x: number, z: number, radius: number): number {
    let top = Number.NEGATIVE_INFINITY;
    const reach = Math.ceil(radius / CELL);
    const cx = Math.round((x - this.minX) / CELL);
    const cz = Math.round((z - this.minZ) / CELL);
    for (let dz = -reach; dz <= reach; dz += 1) {
      for (let dx = -reach; dx <= reach; dx += 1) {
        if ((dx * dx + dz * dz) * CELL * CELL > (radius + CELL) * (radius + CELL)) continue;
        const column = cx + dx;
        const row = cz + dz;
        if (column < 0 || row < 0 || column >= this.columns || row >= this.rows) continue;
        const value = this.tops[row * this.columns + column]!;
        if (value > top) top = value;
      }
    }
    if (this.physics) {
      // The middle and a ring round it at the radius: what is solid there.
      top = Math.max(top, this.solidTop(x, z));
      for (let k = 0; k < 8; k += 1) {
        const a = (k / 8) * Math.PI * 2;
        top = Math.max(top, this.solidTop(x + Math.sin(a) * radius, z + Math.cos(a) * radius));
        top = Math.max(top, this.solidTop(x + Math.sin(a) * radius * 0.5, z + Math.cos(a) * radius * 0.5));
      }
    }
    return top;
  }

  /** The radius from the planet's centre of the top of whatever is solid straight down the planet's up at (x, z), or -Infinity. */
  private solidTop(x: number, z: number): number {
    const physics = this.physics;
    if (!physics) return Number.NEGATIVE_INFINITY;
    const R = physics.R;
    liftFromGround(x, z, RAY_FROM, _from);
    upAt(x, terrainHeight(x, z), z, _up);
    const hit = physics.world.castRay(
      new R.Ray({ x: _from.x, y: _from.y, z: _from.z }, { x: -_up.x, y: -_up.y, z: -_up.z }),
      RAY_FROM,
      true,
      R.QueryFilterFlags.EXCLUDE_SENSORS,
      undefined,
      undefined,
      undefined,
      (collider) => physics.infoOf(collider)?.what !== 'ground' && physics.moverOf(collider) === undefined,
    );
    if (!hit) return Number.NEGATIVE_INFINITY;
    return planetRadiusAt(_from.x - _up.x * hit.timeOfImpact, _from.y - _up.y * hit.timeOfImpact, _from.z - _up.z * hit.timeOfImpact);
  }

  private addBox(box: Box3): void {
    if (box.isEmpty()) return;
    if (box.max.x - box.min.x > WIDEST_BOX || box.max.z - box.min.z > WIDEST_BOX) return;
    const cx = (box.min.x + box.max.x) / 2;
    const cz = (box.min.z + box.max.z) / 2;
    if (altitudeAt(cx, box.min.y, cz) > FLOATING) return;
    // The top face's highest corner from the planet's centre: a box's outer
    // corners stand further from it than its middle does.
    let top = Number.NEGATIVE_INFINITY;
    for (const x of [box.min.x, box.max.x]) {
      // flat-ok: a leaning thing's world box tops it by up to its half-diagonal × sin(lean) — over-read, which is the safe side for what the balloon must clear
      for (const z of [box.min.z, box.max.z]) top = Math.max(top, planetRadiusAt(x, box.max.y, z));
    }
    const c0 = Math.max(0, Math.floor((box.min.x - this.minX) / CELL));
    const c1 = Math.min(this.columns - 1, Math.ceil((box.max.x - this.minX) / CELL));
    const r0 = Math.max(0, Math.floor((box.min.z - this.minZ) / CELL));
    const r1 = Math.min(this.rows - 1, Math.ceil((box.max.z - this.minZ) / CELL));
    for (let row = r0; row <= r1; row += 1) {
      for (let column = c0; column <= c1; column += 1) {
        const i = row * this.columns + column;
        if (top > this.tops[i]!) this.tops[i] = top;
      }
    }
  }

  private cellOf(x: number, z: number): number {
    const column = Math.round((x - this.minX) / CELL);
    const row = Math.round((z - this.minZ) / CELL);
    if (column < 0 || row < 0 || column >= this.columns || row >= this.rows) return -1;
    return row * this.columns + column;
  }
}
