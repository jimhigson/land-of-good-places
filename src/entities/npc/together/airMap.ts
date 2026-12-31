import { Vector3 } from 'three';
import type { Physics } from '../../../physics/Physics';
import { solidTopAt, type DrawnTops } from '../../../world/balloon/obstacles';
import type { ParkBoundary } from '../../../world/boundary';
import { parkPointOfWorld, worldOf } from '../../../world/geo/parkPoint';
import { groundRadiusAt, planetRadiusAt, yAtRadius } from '../../../world/terrain';

/**
 * **The air over the park, for children with jet packs**: how high over the
 * ground everything stands, in the park as built. A flight is planned over it
 * (`flightPath.ts`), so she goes over a tree and round a tower before she
 * meets it; her body, a solid like anybody's, is what stops her if she does.
 *
 * Every spot is **the ground straight below, along the planet's up** — not the
 * world column. The two part by metres near the park's edge, where the ground
 * leans, and a tree's top is over its own roots either way.
 *
 * Two readings in one: what is drawn (`DrawnTops`, read once as the park is
 * finished, with the rides' cars at every point of their tracks) and what is
 * solid (rays, asked a cell at a time the first time a flight wants the cell,
 * and kept). Something that moves with no fixed track to read — the big wheel,
 * the balloon over its deck — is a {@link KeepOut}: no flight goes over it.
 */

/** A cell, metres. */
const CELL = 2;
/** Where in a cell the rays go down, metres from its middle each way. */
const RAYS = [-0.5, 0.5] as const;

/** A round nobody flies over, however high. */
export interface KeepOut {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

/** A point on something that passes there, for its top: a rail, with the car on it. World metres. */
export interface PassingTop {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

const _foot = /* @__PURE__ */ new Vector3();

export class AirMap {
  private readonly physics: Physics;
  private readonly boundary: ParkBoundary;
  private readonly minX: number;
  private readonly minZ: number;
  private readonly columns: number;
  private readonly rows: number;
  /** The highest thing over each cell, metres over its ground; 0 where there is nothing. */
  private readonly tops: Float32Array;
  /** 1 once the solids over a cell have been asked. */
  private readonly asked: Uint8Array;
  /** How many cells may still be asked this frame ({@link beginFrame}). */
  private left = Infinity;

  constructor(physics: Physics, boundary: ParkBoundary, drawn: DrawnTops, passing: Iterable<PassingTop>, keepOuts: readonly KeepOut[]) {
    this.physics = physics;
    this.boundary = boundary;
    const { extent } = boundary;
    this.minX = extent.minX;
    this.minZ = extent.minZ;
    this.columns = Math.ceil((extent.maxX - extent.minX) / CELL) + 1;
    this.rows = Math.ceil((extent.maxZ - extent.minZ) / CELL) + 1;
    this.tops = new Float32Array(this.columns * this.rows);
    this.asked = new Uint8Array(this.columns * this.rows);
    drawn.forEachTop((x, z, top) => {
      const y = yAtRadius(x, z, top);
      if (Number.isFinite(y)) this.add(x, y, z);
    });
    for (const { x, y, z } of passing) this.add(x, y, z);
    for (const { x, z, radius } of keepOuts) this.keepOut(x, z, radius);
  }

  /** At most this many cells' solids are looked at until the next call. */
  beginFrame(cells: number): void {
    this.left = cells;
  }

  /**
   * How high over the ground at (x, z) the tallest thing within `radius` of it
   * stands, metres: 0 over open ground, `Infinity` where nobody may fly.
   * `null`: not known yet, and this frame has no more looking left in it.
   */
  topNear(x: number, z: number, radius: number): number | null {
    // Nothing of hers over the park's edge, however high.
    if (this.boundary.distanceToEdge(x, z) < radius) return Infinity;
    let top = 0;
    const reach = Math.ceil(radius / CELL);
    const cx = Math.round((x - this.minX) / CELL);
    const cz = Math.round((z - this.minZ) / CELL);
    for (let row = cz - reach; row <= cz + reach; row += 1) {
      for (let column = cx - reach; column <= cx + reach; column += 1) {
        // The nearest of the cell to the spot.
        const dx = Math.max(0, Math.abs(this.minX + column * CELL - x) - CELL / 2);
        const dz = Math.max(0, Math.abs(this.minZ + row * CELL - z) - CELL / 2);
        if (dx * dx + dz * dz > radius * radius) continue;
        if (row < 0 || column < 0 || row >= this.rows || column >= this.columns) continue;
        const cell = row * this.columns + column;
        if (this.asked[cell] === 0 && this.tops[cell] !== Infinity) {
          if (this.left <= 0) return null;
          this.left -= 1;
          this.ask(cell, this.minX + column * CELL, this.minZ + row * CELL);
        }
        top = Math.max(top, this.tops[cell]!);
      }
    }
    return top;
  }

  private ask(cell: number, x: number, z: number): void {
    this.asked[cell] = 1;
    for (const dx of RAYS) {
      for (const dz of RAYS) {
        const top = solidTopAt(this.physics, x + dx, z + dz);
        if (top !== -Infinity) this.tops[cell] = Math.max(this.tops[cell]!, top - groundRadiusAt(x + dx, z + dz));
      }
    }
  }

  private add(x: number, y: number, z: number): void {
    const foot = worldOf(parkPointOfWorld(x, y, z), 0, _foot);
    const column = Math.round((foot.x - this.minX) / CELL);
    const row = Math.round((foot.z - this.minZ) / CELL);
    if (row < 0 || column < 0 || row >= this.rows || column >= this.columns) return;
    const cell = row * this.columns + column;
    // From the planet's centre, so a foundation under the grass is no top at all.
    this.tops[cell] = Math.max(this.tops[cell]!, planetRadiusAt(x, y, z) - planetRadiusAt(foot.x, foot.y, foot.z));
  }

  private keepOut(x: number, z: number, radius: number): void {
    for (let row = 0; row < this.rows; row += 1) {
      for (let column = 0; column < this.columns; column += 1) {
        if (Math.hypot(this.minX + column * CELL - x, this.minZ + row * CELL - z) <= radius) this.tops[row * this.columns + column] = Infinity;
      }
    }
  }
}
