import { PATH_KERB_OVERHANG, PATH_SURFACE_LIFT } from '../core/constants';
import { smoothstep } from '../core/mathUtils';
import type { PathSample } from './pathGraph';

/**
 * **How a path is rounded: the one owner.** Jim, 31 Dec 2026: *"slightly raised
 * in the middle pls, like a real path, rounded in shape"*. The drawn paving
 * (`pathGraph.ts`) and the ground feet meet on it are both laid by this.
 */

/** How high a path's middle stands over its edges, for each metre of half its width. */
const CROWN_RATE = 0.075;
/** The most it does, metres. */
export const CROWN_MOST = 0.12;
/** How near in height two paths' crowns are where they start to run into one another, metres. */
const SADDLE = 0.05;
/** How long a path takes to round up from somewhere flat, metres. */
const RUN_OUT = 2.5;

/** **The profile**: how high paving stands over its edge, `off` metres from the middle of a path `half` metres either side. */
export function crownAt(off: number, half: number): number {
  const share = Math.min(1, off / half);
  return Math.min(CROWN_MOST, CROWN_RATE * half) * (1 - share * share);
}

/** Somewhere the paving lies flat. */
export interface FlatPlace {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  /** Feet stand on the ground under it there (a door's sill, a bridge's deck, the railway), not on the paving. */
  readonly sill: boolean;
}

/** A disc of paving with no middle of its own to be raised. */
export interface PavedDisc {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

export interface Camber {
  /** How far the paving stands over where it would lie flat. */
  rise(x: number, z: number): number;
  /** How far what feet meet stands over the ground: up the kerb, and on the paving. */
  underfoot(x: number, z: number): number;
}

const CELL = 4;
const cellOf = (x: number, z: number): number => (Math.floor(x / CELL) + 32768) * 65536 + Math.floor(z / CELL) + 32768;

/** Things found by where they are: each is filed under every cell within its `reach`. */
class Near<T> {
  private readonly cells = new Map<number, T[]>();

  add(thing: T, ax: number, az: number, bx: number, bz: number, reach: number): void {
    for (let i = Math.floor((Math.min(ax, bx) - reach) / CELL); i <= Math.floor((Math.max(ax, bx) + reach) / CELL); i += 1) {
      for (let j = Math.floor((Math.min(az, bz) - reach) / CELL); j <= Math.floor((Math.max(az, bz) + reach) / CELL); j += 1) {
        const key = cellOf(i * CELL, j * CELL);
        const list = this.cells.get(key);
        if (list) list.push(thing);
        else this.cells.set(key, [thing]);
      }
    }
  }

  at(x: number, z: number): readonly T[] {
    return this.cells.get(cellOf(x, z)) ?? [];
  }
}

function offSegment(a: PathSample, b: PathSample, x: number, z: number): number {
  const [dx, dz] = [b.x - a.x, b.z - a.z];
  const long = dx * dx + dz * dz;
  const t = long > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / long)) : 0;
  return Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
}

/**
 * The higher of two crowns, run into one another where they are near a height:
 * a soft saddle where paths cross, not a crease. No more than either where one is nothing.
 */
function meet(a: number, b: number): number {
  const over = Math.min(SADDLE, 2 * Math.min(a, b));
  const near = over - Math.abs(a - b);
  return Math.max(a, b) + (near > 0 ? (near * near) / (4 * over) : 0);
}

export function camberOf(samples: readonly PathSample[], discs: readonly PavedDisc[], flats: readonly FlatPlace[]): Camber {
  const paths = new Near<readonly [PathSample, PathSample]>();
  const paved = new Near<PavedDisc>();
  const level = new Near<FlatPlace>();
  samples.forEach((b, i) => {
    const a = samples[i - 1];
    if (a?.run === b.run) paths.add([a, b], a.x, a.z, b.x, b.z, b.halfWidth + PATH_KERB_OVERHANG);
    // One alone is a scrap of lawn paved over.
    else if (samples[i + 1]?.run !== b.run) paved.add({ x: b.x, z: b.z, radius: b.halfWidth }, b.x, b.z, b.x, b.z, b.halfWidth + PATH_KERB_OVERHANG);
  });
  for (const disc of discs) paved.add(disc, disc.x, disc.z, disc.x, disc.z, disc.radius + PATH_KERB_OVERHANG);
  for (const flat of flats) level.add(flat, flat.x, flat.z, flat.x, flat.z, flat.radius + RUN_OUT);

  /** 0 on somewhere flat, up to 1 clear of it. */
  const clearOf = (x: number, z: number, sillsOnly: boolean): number => {
    let least = 1;
    for (const flat of level.at(x, z)) {
      if (sillsOnly && !flat.sill) continue;
      least = Math.min(least, smoothstep(0, RUN_OUT, Math.hypot(x - flat.x, z - flat.z) - flat.radius));
    }
    return least;
  };
  const rise = (x: number, z: number): number => {
    const nearest = new Map<number, number>();
    const halves = new Map<number, number>();
    for (const [a, b] of paths.at(x, z)) {
      const off = offSegment(a, b, x, z);
      if (off >= b.halfWidth || off >= (nearest.get(b.run) ?? Infinity)) continue;
      nearest.set(b.run, off);
      halves.set(b.run, b.halfWidth);
    }
    if (nearest.size === 0) return 0;
    const crowns = [...nearest].map(([run, off]) => crownAt(off, halves.get(run)!)).sort((a, b) => b - a);
    return Math.min(CROWN_MOST, crowns.reduce(meet)) * clearOf(x, z, false);
  };
  const underfoot = (x: number, z: number): number => {
    let past = Infinity;
    for (const [a, b] of paths.at(x, z)) past = Math.min(past, offSegment(a, b, x, z) - b.halfWidth);
    for (const disc of paved.at(x, z)) past = Math.min(past, Math.hypot(x - disc.x, z - disc.z) - disc.radius);
    const up = 1 - Math.max(0, past) / PATH_KERB_OVERHANG;
    return up <= 0 ? 0 : PATH_SURFACE_LIFT * up * clearOf(x, z, true) + rise(x, z);
  };
  return { rise, underfoot };
}
