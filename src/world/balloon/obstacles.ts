import { InstancedMesh, Matrix4, Mesh, Vector3, type BufferGeometry, type Object3D } from 'three';
import { isOutlineMesh } from '../../art/style/materials';
import type { Collider, Physics } from '../../physics/Physics';
import { EDGE_IN_THE_BALLOONS_WAY, PARK_EDGE_SOLID } from '../parkEdgeLeash';
import type { BoundaryExtent } from '../boundary';
import { parkPointOfWorld, worldOf } from '../geo/parkPoint';
import { altitudeAt, liftFromGround, planetRadiusAt, terrainHeight, upAt } from '../terrain';
import type { ObstacleTops } from './route';

/**
 * **How tall the park stands, as built** — the balloon's one source for what
 * it must fly over (`flight.ts`).
 *
 * Two readings, because neither alone sees everything a child can see:
 *
 * - **What is drawn.** Every mesh in the park written into a 2 m grid over
 *   the flight's whole reach: a small one by its own box, leant as it is
 *   placed (a box is taller than the thing in it, the safe way to be wrong);
 *   a big one vertex by vertex. This sees what has no collider: the ferris
 *   wheel's rim, the treeline past the wall, the garlands. Read once, as the
 *   park is finished ({@link DrawnTops.read}), before the live game batches
 *   its statics.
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
 * A big mesh is read by its vertices because its world box means nothing on
 * a sphere: a lawn patch 40 m across at the park's edge has a box whose top
 * corner stands 15 m over the ground (seed 5's first try refused every spot
 * in the park as "something drawn on it"). Anything floating more than
 * {@link FLOATING} over the ground is the sky's own, and left out; the rails
 * that run round the park are added point by point, each with what rides on
 * it ({@link DrawnTops.addPoint}).
 */

/** The grid's cell, metres. */
const CELL = 2;
/** An instance no wider than this in plan, metres, is read by its own box; a wider one by its vertices. */
const SMALL = 8;
/** A thing whose bottom is this far over the ground, metres, is sky, not park. */
const FLOATING = 45;
/** How high the rays start, metres over the ground. */
const RAY_FROM = 160;

const _corner = /* @__PURE__ */ new Vector3();
const _under = /* @__PURE__ */ new Vector3();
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
  /** 1 in each cell a big ride's cars pass over, however high. */
  private readonly rides: Uint8Array;
  private physics: Physics | null = null;

  constructor(extent: BoundaryExtent, margin: number) {
    this.minX = extent.minX - margin;
    this.minZ = extent.minZ - margin;
    this.columns = Math.ceil((extent.maxX + margin - this.minX) / CELL) + 1;
    this.rows = Math.ceil((extent.maxZ + margin - this.minZ) / CELL) + 1;
    this.tops = new Float32Array(this.columns * this.rows).fill(Number.NEGATIVE_INFINITY);
    this.rides = new Uint8Array(this.columns * this.rows);
  }

  /**
   * Every mesh at or under `roots`, but none under `skip`, written in. An
   * instance (a tree, a bush, a lamp) by its own box, turned and leant as it is
   * placed, so its top is its real top; a big instance, and every mesh that is
   * not instanced (built in world space, where its own box is the world's),
   * vertex by vertex — so a path ribbon or a lawn that follows the ground reads
   * as the ground it is, and a garland as the line it is.
   */
  read(roots: readonly Object3D[], skip: readonly Object3D[]): void {
    const skipped = new Set(skip);
    const visit = (object: Object3D): void => {
      if (skipped.has(object)) return;
      if (object instanceof Mesh && !isOutlineMesh(object) && object.geometry.getAttribute('position')) {
        const geometry = object.geometry;
        if (!geometry.boundingBox) geometry.computeBoundingBox();
        object.updateWorldMatrix(true, false);
        if (object instanceof InstancedMesh) {
          for (let i = 0; i < object.count; i += 1) {
            object.getMatrixAt(i, _instance);
            this.addMesh(geometry, _matrix.multiplyMatrices(object.matrixWorld, _instance), true);
          }
        } else {
          this.addMesh(geometry, object.matrixWorld, false);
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

  /** A point of a ride's cars, in the world: kept for the ground it is over along the planet's up. */
  addRide(x: number, y: number, z: number): void {
    const under = worldOf(parkPointOfWorld(x, y, z), 0, _under);
    const i = this.cellOf(under.x, under.z);
    if (i >= 0) this.rides[i] = 1;
  }

  underRide(x: number, z: number, radius: number): boolean {
    const reach = Math.ceil(radius / CELL);
    const cx = Math.round((x - this.minX) / CELL);
    const cz = Math.round((z - this.minZ) / CELL);
    for (let row = Math.max(0, cz - reach); row <= Math.min(this.rows - 1, cz + reach); row += 1) {
      for (let column = Math.max(0, cx - reach); column <= Math.min(this.columns - 1, cx + reach); column += 1) {
        if (this.rides[row * this.columns + column] === 0) continue;
        // The nearest of the cell to the spot.
        const dx = Math.max(0, Math.abs(this.minX + column * CELL - x) - CELL / 2);
        const dz = Math.max(0, Math.abs(this.minZ + row * CELL - z) - CELL / 2);
        if (Math.hypot(dx, dz) <= radius) return true;
      }
    }
    return false;
  }

  /** Every cell something is drawn in: its middle in plan, and its highest top as a radius from the planet's centre. For a map of the air of another shape (`entities/npc/together/airMap.ts`). */
  forEachTop(visit: (x: number, z: number, top: number) => void): void {
    for (let row = 0; row < this.rows; row += 1) {
      for (let column = 0; column < this.columns; column += 1) {
        const top = this.tops[row * this.columns + column]!;
        if (top !== Number.NEGATIVE_INFINITY) visit(this.minX + column * CELL, this.minZ + row * CELL, top);
      }
    }
  }

  /** Lets the solid reading in too ({@link topNear}'s rays). */
  askSolids(physics: Physics): void {
    this.physics = physics;
  }

  topNear(x: number, z: number, radius: number): number {
    return this.tallestNear(x, z, radius, false);
  }

  topUnder(x: number, z: number, radius: number): number {
    return this.tallestNear(x, z, radius, true);
  }

  /** {@link topNear} and {@link topUnder}: `drawnOnly` leaves the park edge's undrawn leash out of the solid reading. */
  private tallestNear(x: number, z: number, radius: number, drawnOnly: boolean): number {
    let top = Number.NEGATIVE_INFINITY;
    const reach = Math.ceil(radius / CELL);
    const cx = Math.round((x - this.minX) / CELL);
    const cz = Math.round((z - this.minZ) / CELL);
    for (let dz = -reach; dz <= reach; dz += 1) {
      for (let dx = -reach; dx <= reach; dx += 1) {
        // A cell counts if any of it can be within the radius: its middle within radius + its half-diagonal.
        if ((dx * dx + dz * dz) * CELL * CELL > (radius + CELL * Math.SQRT1_2) ** 2) continue;
        const column = cx + dx;
        const row = cz + dz;
        if (column < 0 || row < 0 || column >= this.columns || row >= this.rows) continue;
        const value = this.tops[row * this.columns + column]!;
        if (value > top) top = value;
      }
    }
    if (this.physics) {
      // The middle and a ring round it at the radius: what is solid there.
      top = Math.max(top, this.solidTop(x, z, drawnOnly));
      for (let k = 0; k < 8; k += 1) {
        const a = (k / 8) * Math.PI * 2;
        top = Math.max(top, this.solidTop(x + Math.sin(a) * radius, z + Math.cos(a) * radius, drawnOnly));
        top = Math.max(top, this.solidTop(x + Math.sin(a) * radius * 0.5, z + Math.cos(a) * radius * 0.5, drawnOnly));
      }
    }
    return top;
  }

  /** The radius from the planet's centre of the top of whatever is solid straight down the planet's up at (x, z), or -Infinity. */
  private solidTop(x: number, z: number, drawnOnly: boolean): number {
    return this.physics ? solidTopAt(this.physics, x, z, drawnOnly) : Number.NEGATIVE_INFINITY;
  }

  /** One mesh (or one instance of it) placed by `matrix`: by its own box if it may be (`byBox`) and is small, else by its vertices. */
  private addMesh(geometry: BufferGeometry, matrix: Matrix4, byBox: boolean): void {
    const box = geometry.boundingBox!;
    if (box.isEmpty()) return;
    let top = Number.NEGATIVE_INFINITY;
    let floating = true;
    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minZ = Number.POSITIVE_INFINITY;
    let maxZ = Number.NEGATIVE_INFINITY;
    for (let k = 0; k < 8; k += 1) {
      // flat-ok: the geometry's own box, in its own frame — leant onto the planet by `matrix` on this same line's next step
      _corner.set(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z).applyMatrix4(matrix);
      top = Math.max(top, planetRadiusAt(_corner.x, _corner.y, _corner.z));
      // Only whether it is all of it up there is asked, so one corner that is not will do.
      floating &&= altitudeAt(_corner.x, _corner.y, _corner.z) > FLOATING;
      minX = Math.min(minX, _corner.x);
      maxX = Math.max(maxX, _corner.x);
      minZ = Math.min(minZ, _corner.z);
      maxZ = Math.max(maxZ, _corner.z);
    }
    if (floating) return;
    if (byBox && maxX - minX <= SMALL && maxZ - minZ <= SMALL) {
      this.fill(minX, maxX, minZ, maxZ, top);
      return;
    }
    const position = geometry.getAttribute('position');
    for (let v = 0; v < position.count; v += 1) {
      _corner.fromBufferAttribute(position, v).applyMatrix4(matrix);
      const i = this.cellOf(_corner.x, _corner.z);
      if (i < 0) continue;
      const radius = planetRadiusAt(_corner.x, _corner.y, _corner.z);
      // The ground's height is the dear half: asked only of a vertex that would raise its cell.
      if (radius > this.tops[i]! && altitudeAt(_corner.x, _corner.y, _corner.z) <= FLOATING) this.tops[i] = radius;
    }
  }

  /** `top` written into every cell the plan rectangle touches. */
  private fill(minX: number, maxX: number, minZ: number, maxZ: number, top: number): void {
    const c0 = Math.max(0, Math.floor((minX - this.minX) / CELL));
    const c1 = Math.min(this.columns - 1, Math.ceil((maxX - this.minX) / CELL));
    const r0 = Math.max(0, Math.floor((minZ - this.minZ) / CELL));
    const r1 = Math.min(this.rows - 1, Math.ceil((maxZ - this.minZ) / CELL));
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

/**
 * The radius from the planet's centre of the top of whatever is solid straight
 * down the planet's up onto the ground at (x, z), or -Infinity: nothing that
 * moves, and with `drawnOnly` not the park edge's undrawn leash either.
 */
export function solidTopAt(physics: Physics, x: number, z: number, drawnOnly = false): number {
  const R = physics.R;
  liftFromGround(x, z, RAY_FROM, _from);
  upAt(x, terrainHeight(x, z), z, _up);
  const ray = new R.Ray({ x: _from.x, y: _from.y, z: _from.z }, { x: -_up.x, y: -_up.y, z: -_up.z });
  /** How far down the ray the first of these is, or -1. */
  const first = (wanted: (what: string | undefined, collider: Collider) => boolean): number =>
    physics.world.castRay(ray, RAY_FROM, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, undefined, (collider) => wanted(physics.infoOf(collider)?.what, collider))?.timeOfImpact ?? -1;
  let down = first((what, collider) => what !== 'ground' && what !== PARK_EDGE_SOLID && physics.moverOf(collider) === undefined);
  // The edge stands much higher than this for her: only the lowest of it counts.
  if (!drawnOnly && first((what) => what === PARK_EDGE_SOLID) >= 0) down = Math.min(down < 0 ? Infinity : down, RAY_FROM - EDGE_IN_THE_BALLOONS_WAY);
  if (down < 0) return Number.NEGATIVE_INFINITY;
  return planetRadiusAt(_from.x - _up.x * down, _from.y - _up.y * down, _from.z - _up.z * down);
}
