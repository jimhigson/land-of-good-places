import { CHILD_FOOTPRINT } from '../../../art/models/kid';
import type { Physics } from '../../../physics/Physics';
import { terrainHeight } from '../../../world/terrain';
import type { NavGrid } from '../../../world/NavGrid';
import type { AirMap } from './airMap';
import { NOTHING_THERE, OVER } from './flightPath';
import { APART } from './outing';

/**
 * **The nearest spot with nothing overhead**, to go up from or come down on:
 * ground a child can walk to and stand on, clear of everything solid, with no
 * tree, string of lights or ride over it — and, for two or three side by side,
 * the same for each of them, facing one way or another. Looked for ring by
 * ring, a few spots a frame.
 */

/** How far off is still "here", metres, and how far apart the spots tried are. */
export const FURTHEST = 24;
const RING = 1.5;
/** Spots tried a frame. */
const TRIES = 14;
/** Room to stand in, metres round each of them and up. */
const STANDS_IN = 0.75;
const HEADROOM = 2.6;
/** Nothing too tall to fly over this near, metres: there has to be a way off. */
const WAY_OFF = 4;

export class OpenSky {
  state: 'looking' | 'ready' | 'none' = 'none';
  x = 0;
  z = 0;
  /** Which way they face there, side by side. */
  facingX = 0;
  facingZ = 1;

  private fromX = 0;
  private fromZ = 0;
  private many = 1;
  private turned = 0;
  private ring = 0;
  private bearing = 0;

  private readonly air: AirMap | null;
  private readonly physics: Physics;
  private readonly grid: NavGrid;
  private readonly ceiling: number;

  constructor(air: AirMap | null, physics: Physics, grid: NavGrid, ceiling: number) {
    this.ceiling = ceiling;
    this.air = air;
    this.physics = physics;
    this.grid = grid;
  }

  /** Starts looking round `(x, z)`, no nearer than `beyond`; `turned` is the bearing it starts from. */
  look(x: number, z: number, many: number, turned: number, beyond = 0): void {
    this.fromX = x;
    this.fromZ = z;
    this.many = many;
    this.turned = turned;
    this.ring = Math.ceil(beyond / RING);
    this.bearing = 0;
    this.state = 'looking';
  }

  /** A frame's worth of looking. */
  step(): void {
    for (let tries = 0; tries < TRIES && this.state === 'looking'; tries += 1) {
      const out = this.ring * RING;
      const round = Math.max(1, this.ring * 5);
      const angle = this.turned + (this.bearing / round) * Math.PI * 2;
      const fits = this.fits(this.fromX + Math.sin(angle) * out, this.fromZ + Math.cos(angle) * out);
      if (fits === null) return;
      if (fits) {
        this.state = 'ready';
        return;
      }
      this.bearing += 1;
      if (this.bearing < round) continue;
      this.bearing = 0;
      this.ring += 1;
      if (this.ring * RING > FURTHEST) this.state = 'none';
    }
  }

  private fits(x: number, z: number): boolean | null {
    // Side by side, whichever way there is room.
    const ways = this.many === 1 ? 1 : 4;
    for (let k = 0; k < ways; k += 1) {
      const facing = this.turned + (k / ways) * Math.PI;
      const sideX = Math.cos(facing);
      const sideZ = -Math.sin(facing);
      let all = true;
      for (let i = 0; i < this.many && all; i += 1) {
        const side = APART * (i - (this.many - 1) / 2);
        const open = this.open(x + sideX * side, z + sideZ * side);
        if (open === null) return null;
        all = open;
      }
      if (!all) continue;
      this.x = x;
      this.z = z;
      this.facingX = Math.sin(facing);
      this.facingZ = Math.cos(facing);
      return true;
    }
    return false;
  }

  private open(x: number, z: number): boolean | null {
    const y = terrainHeight(x, z);
    if (!this.grid.isOpenAt(x, z, y)) return false;
    const top = this.air ? this.air.topNear(x, z, CHILD_FOOTPRINT / 2) : Infinity;
    if (top === null) return null;
    if (top > NOTHING_THERE) return false;
    const round = this.air?.topNear(x, z, WAY_OFF) ?? null;
    if (round === null) return null;
    return round + OVER <= this.ceiling && this.physics.groundClear(x, z, STANDS_IN, HEADROOM);
  }
}
