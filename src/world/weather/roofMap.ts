import { DataTexture, FloatType, NearestFilter, RedFormat, type Vector3 } from 'three';
import type { Physics } from '../../physics/Physics';
import { GROUND_SPHERE_RADIUS } from '../parkSize';

/** Cells along one side, and how wide one is, metres. */
export const ROOF_CELLS = 64;
export const ROOF_CELL = 0.8;
/** Where a cell not looked at yet says its top is: over any rain, so none falls there until it is known. */
const UNKNOWN = 1e6;
/** Looked down from this high over the planet, and this far. */
const FROM = 120;
const REACH = 160;
/** Looks a frame while any are owed. A whole square is about a second. */
const A_FRAME = 64;

/**
 * **How high the highest solid thing is**, over every 0.8 m of the ground round
 * the middle of the view: what the rain stops at, so it never falls through a
 * roof, and what it splashes on. {@link ROOF_CELLS}² floats, 16 KB.
 *
 * A place is named by its *column*, as the snow's is (`Snowfall.ts`): where the
 * line down to the planet's centre crosses the ground's sphere, seen from
 * above. The square wraps round as the view moves, so only the rows walked into
 * are looked at. Each cell is looked at off its middle, by {@link jitter}, so
 * splashes do not land in rows.
 */
export class RoofMap {
  readonly texture: DataTexture;
  private readonly tops = new Float32Array(ROOF_CELLS * ROOF_CELLS).fill(UNKNOWN);
  /** Which cell of the world each slot holds. */
  private readonly heldX = new Int32Array(ROOF_CELLS * ROOF_CELLS).fill(0x7fffffff);
  private readonly heldZ = new Int32Array(ROOF_CELLS * ROOF_CELLS).fill(0x7fffffff);
  private middleX = Number.NaN;
  private middleZ = Number.NaN;
  private at = 0;
  private settled = false;

  private readonly physics: Physics;

  constructor(physics: Physics) {
    this.physics = physics;
    this.texture = new DataTexture(this.tops, ROOF_CELLS, ROOF_CELLS, RedFormat, FloatType);
    this.texture.minFilter = this.texture.magFilter = NearestFilter;
    this.texture.needsUpdate = true;
  }

  /** Looks at what is owed round `middle`, a world point, a share of it a frame. */
  update(middle: Vector3): void {
    const [cx, cz] = columnOf(middle.x, middle.y, middle.z);
    const mx = Math.floor(cx / ROOF_CELL);
    const mz = Math.floor(cz / ROOF_CELL);
    if (mx !== this.middleX || mz !== this.middleZ) {
      this.middleX = mx;
      this.middleZ = mz;
      this.settled = false;
      this.at = 0;
    }
    if (this.settled) return;
    const half = ROOF_CELLS / 2;
    let looked = 0;
    for (; this.at < ROOF_CELLS * ROOF_CELLS; this.at += 1) {
      const sx = this.at % ROOF_CELLS;
      const sz = (this.at - sx) / ROOF_CELLS;
      // The cell of the world nearest the middle that lands in this slot.
      const x = sx + ROOF_CELLS * Math.round((mx - sx) / ROOF_CELLS);
      const z = sz + ROOF_CELLS * Math.round((mz - sz) / ROOF_CELLS);
      if (Math.abs(x - mx) > half || Math.abs(z - mz) > half) continue;
      if (this.heldX[this.at] === x && this.heldZ[this.at] === z) continue;
      if (looked === A_FRAME) break;
      looked += 1;
      this.heldX[this.at] = x;
      this.heldZ[this.at] = z;
      this.tops[this.at] = this.look((x + jitter(x, z)) * ROOF_CELL, (z + jitter(z, x)) * ROOF_CELL);
    }
    if (looked > 0) this.texture.needsUpdate = true;
    if (this.at >= ROOF_CELLS * ROOF_CELLS) this.settled = true;
  }

  /** Is something solid over a point, more than `clear` above it? No, where it has not been looked at. */
  covers(x: number, y: number, z: number, clear: number): boolean {
    const [cx, cz] = columnOf(x, y, z);
    const ix = Math.floor(cx / ROOF_CELL);
    const iz = Math.floor(cz / ROOF_CELL);
    const slot = wrap(ix) + wrap(iz) * ROOF_CELLS;
    if (this.heldX[slot] !== ix || this.heldZ[slot] !== iz) return false;
    const up = Math.hypot(x, y + GROUND_SPHERE_RADIUS, z) - GROUND_SPHERE_RADIUS;
    return (this.tops[slot] ?? 0) > up + clear;
  }

  dispose(): void {
    this.texture.dispose();
  }

  private look(cx: number, cz: number): number {
    const R = GROUND_SPHERE_RADIUS;
    const nx = cx / R;
    const nz = cz / R;
    const ny = Math.sqrt(Math.max(0, 1 - nx * nx - nz * nz));
    const down = this.physics.stillBelow(nx * (R + FROM), ny * (R + FROM) - R, nz * (R + FROM), -nx, -ny, -nz, REACH);
    return down === null ? -REACH : FROM - down;
  }
}

/** 0.15..0.85 of a cell, the same arithmetic as the splash shader's (`rain.ts`). */
function jitter(a: number, b: number): number {
  const v = a * 0.618 + b * 0.3247;
  return 0.15 + 0.7 * (v - Math.floor(v));
}

function wrap(i: number): number {
  return ((i % ROOF_CELLS) + ROOF_CELLS) % ROOF_CELLS;
}

const column: [number, number] = [0, 0];
function columnOf(x: number, y: number, z: number): readonly [number, number] {
  const scale = GROUND_SPHERE_RADIUS / Math.hypot(x, y + GROUND_SPHERE_RADIUS, z);
  column[0] = x * scale;
  column[1] = z * scale;
  return column;
}
