import { PATH_CROWN_MOST, PATH_KERB_OVERHANG, PATH_SURFACE_LIFT } from '../core/constants';
import { smoothstep } from '../core/mathUtils';
import type { PathSample } from './pathGraph';

/**
 * **How a path is rounded: the one owner.** Jim, 31 Dec 2026: *"slightly raised
 * in the middle pls, like a real path, rounded in shape"*. The drawn paving
 * (`pathGraph.ts`) and the ground feet meet on it are both laid by this.
 */

/** How high a path's middle stands over its edges, for each metre of half its width. */
const CROWN_RATE = 0.075;
/** How near in height two paths' crowns are where they start to run into one another, metres. */
const SADDLE = 0.05;
/** How long a path takes to round up from somewhere flat, metres. */
const RUN_OUT = 2.5;

/** **The profile**: how high paving stands over its edge, `off` metres from the middle of a path `half` metres either side. */
export function crownAt(off: number, half: number): number {
  const share = Math.min(1, off / half);
  return Math.min(PATH_CROWN_MOST, CROWN_RATE * half) * (1 - share * share);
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
  /** How far the paving stands over where it would lie flat: nothing at the outside of the network, wherever that is. */
  rise(x: number, z: number): number;
  /** How far what feet meet stands over the ground: on the paving, or on the slope up to it over the kerb. */
  underfoot(x: number, z: number, on: 'paving' | 'kerb'): number;
  /** How far in from the outside of the paving, metres: less than nothing off it. `pathGraph.ts`'s `distanceToPath`, for asking of every corner drawn. */
  within(x: number, z: number): number;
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

/** A length of a path between two samples, and whether the path ends at either. */
interface Length {
  readonly a: PathSample;
  readonly b: PathSample;
  readonly first: boolean;
  readonly last: boolean;
}

/** How far a point is along a length, as a share of it. */
function alongLength({ a, b }: Length, x: number, z: number): number {
  const [dx, dz] = [b.x - a.x, b.z - a.z];
  const long = dx * dx + dz * dz;
  return long > 0 ? ((x - a.x) * dx + (z - a.z) * dz) / long : 0;
}

function offLength({ a, b }: Length, along: number, x: number, z: number): number {
  const t = Math.max(0, Math.min(1, along));
  return Math.hypot(x - a.x - (b.x - a.x) * t, z - a.z - (b.z - a.z) * t);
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
  const paths = new Near<Length>();
  const paved = new Near<PavedDisc>();
  const level = new Near<FlatPlace>();
  samples.forEach((b, i) => {
    const a = samples[i - 1];
    if (a?.run === b.run) paths.add({ a, b, first: samples[i - 2]?.run !== b.run, last: samples[i + 1]?.run !== b.run }, a.x, a.z, b.x, b.z, b.halfWidth + PATH_KERB_OVERHANG);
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
    const nearest = new Map<number, { off: number; half: number; past: boolean }>();
    for (const length of paths.at(x, z)) {
      const along = alongLength(length, x, z);
      const off = offLength(length, along, x, z);
      const { run, halfWidth: half } = length.b;
      if (off < half && off < (nearest.get(run)?.off ?? Infinity)) nearest.set(run, { off, half, past: (length.first && along < 0) || (length.last && along > 1) });
    }
    if (nearest.size === 0) return 0;
    const crowns = (past: boolean): number[] => [...nearest.values()].filter((path) => path.past === past).map(({ off, half }) => crownAt(off, half));
    const beside = crowns(false);
    // Past its end a path's round runs on, round the end, only as far in as there is other paving under it to be raised.
    const under = Math.max(0, ...beside, ...paved.at(x, z).map((disc) => crownAt(Math.hypot(x - disc.x, z - disc.z), disc.radius)));
    const all = [...beside, ...crowns(true).map((crown) => Math.min(crown, under))].sort((one, other) => other - one);
    return Math.min(PATH_CROWN_MOST, all.reduce(meet)) * clearOf(x, z, false);
  };
  const within = (x: number, z: number): number => {
    let most = -Infinity;
    for (const length of paths.at(x, z)) most = Math.max(most, length.b.halfWidth - offLength(length, alongLength(length, x, z), x, z));
    for (const disc of paved.at(x, z)) most = Math.max(most, disc.radius - Math.hypot(x - disc.x, z - disc.z));
    return most;
  };
  const underfoot = (x: number, z: number, on: 'paving' | 'kerb'): number => {
    const clear = clearOf(x, z, true);
    if (on === 'paving') return PATH_SURFACE_LIFT * clear + rise(x, z);
    const up = 1 + within(x, z) / PATH_KERB_OVERHANG;
    return PATH_SURFACE_LIFT * Math.max(0, Math.min(1, up)) * clear;
  };
  return { rise, underfoot, within };
}
