/**
 * **What each stretch of the drawn paving is for** — read off the painted
 * ground, never off the routes that laid it: where it stops
 * ({@link pavingTips}), and what each ribbon adds to the rest
 * ({@link needlessRibbons}).
 *
 * Leaf module, like `pavingReach.ts`: a static import cannot fix the park's
 * seed early.
 */
import type { Mesh } from 'three';
import { LEADS_TO, SAVES_EVERYBODY, meanSaving, savesAWalk } from '../../src/world/pathPurpose.ts';
import { cellCentre, isPaved, rasterisePaving, type PavingRaster } from './pavingReach.ts';

type Spot = readonly [number, number];
/** Something a child can use, and how far it goes out from its middle. */
export interface PathUse {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly reach?: number;
}

/** Raster pitch here, metres: a path is nine cells across, and the walks are measured to a pace. */
export const PURPOSE_CELL = 0.3;
/** A ribbon that paints less than this on its own, square metres, lies on other paving. */
const OWN_PAINT = 4;
/** How much nearer to a thing a ribbon must bring the paving to serve it, metres: a child's own radius. */
const NEARER = 0.62;

export const offUse = (use: PathUse, [x, z]: Spot): number => Math.max(0, Math.hypot(use.x - x, use.z - z) - (use.reach ?? 0));

/**
 * Every place the paving stops: the paint thinned to a line one cell wide
 * (Zhang and Suen's thinning, from both sides alternately), and the ends of
 * that line, each about half a path's width in from where the paint stops.
 */
export function pavingTips(raster: PavingRaster): Spot[] {
  const { cols, rows } = raster;
  const on = Uint8Array.from({ length: cols * rows }, (_, k) => (isPaved(raster, k) ? 1 : 0));
  // Round from north, clockwise. The raster keeps a bare border, so no neighbour is off it.
  const round = [-cols, -cols + 1, 1, cols + 1, cols, cols - 1, -1, -cols - 1];
  const line = Array.from({ length: cols * rows }, (_, k) => k).filter((k) => on[k]);
  for (let changed = true; changed; ) {
    changed = false;
    for (const pass of [0, 1]) {
      const gone = line.filter((k) => {
        if (!on[k]) return false;
        const p = round.map((step) => on[k + step]!);
        const count = p.reduce((sum, v) => sum + v, 0);
        if (count < 2 || count > 6) return false;
        if (p.filter((v, i) => !v && p[(i + 1) % 8]).length !== 1) return false;
        const [n, , e, , s, , w] = p as [number, number, number, number, number, number, number];
        return pass === 0 ? !(n && e && s) && !(e && s && w) : !(n && e && w) && !(n && s && w);
      });
      for (const k of gone) on[k] = 0;
      changed ||= gone.length > 0;
    }
  }
  return line.filter((k) => on[k] && round.filter((step) => on[k + step]).length === 1).map((k) => cellCentre(raster, k));
}

/** A patch of lawn with paving, kerbs and all, on every side of it: its middle, its size, and the clear ground round its roomiest cell. */
export interface EnclosedLawn {
  readonly at: Spot;
  readonly area: number;
  readonly room: number;
}

/** Every {@link EnclosedLawn} of a raster of the paint and its kerbs, `cell` metres to a cell. */
export function enclosedLawns(raster: PavingRaster, cell: number): EnclosedLawn[] {
  const { cols, rows } = raster;
  const seen = new Uint8Array(cols * rows);
  const lawns: EnclosedLawn[] = [];
  for (let start = 0; start < seen.length; start += 1) {
    if (seen[start] || isPaved(raster, start)) continue;
    const patch = [start];
    const rim: Spot[] = [];
    seen[start] = 1;
    let open = false;
    for (let i = 0; i < patch.length; i += 1) {
      const k = patch[i]!;
      const c = k % cols;
      if (c === 0 || c === cols - 1 || k < cols || k >= cols * (rows - 1)) {
        open = true;
        continue;
      }
      for (const n of [k - 1, k + 1, k - cols, k + cols]) {
        if (isPaved(raster, n)) rim.push(cellCentre(raster, n));
        else if (!seen[n]) {
          seen[n] = 1;
          patch.push(n);
        }
      }
    }
    // One with 100 m² in it has room for anybody, and is slow to measure.
    if (open || patch.length * cell ** 2 > 100) continue;
    const room = (k: number): number => {
      const [x, z] = cellCentre(raster, k);
      return rim.reduce((best, [rx, rz]) => Math.min(best, Math.hypot(rx - x, rz - z)), Infinity);
    };
    const best = patch.reduce((b, k) => (room(k) > b.room ? { k, room: room(k) } : b), { k: start, room: 0 });
    lawns.push({ at: cellCentre(raster, best.k), area: patch.length * cell ** 2, room: best.room });
  }
  return lawns;
}

/** The steps of a walk over the raster: to the eight cells round, and the eight knight's moves between. */
const STEPS: readonly (readonly [number, number, number])[] = [-2, -1, 0, 1, 2].flatMap((c) =>
  [-2, -1, 0, 1, 2].flatMap((r): [number, number, number][] => {
    const far = Math.max(Math.abs(c), Math.abs(r));
    return far === 0 || (far === 2 && Math.abs(c) + Math.abs(r) !== 3) ? [] : [[c, r, Math.hypot(c, r) * PURPOSE_CELL]];
  }),
);

/** How far it is on foot from one cell to every other over the cells `open` takes, metres. */
function walksFrom(raster: PavingRaster, start: number, open: (k: number) => boolean): Float64Array {
  const far = new Float64Array(raster.cols * raster.rows).fill(Infinity);
  const queue: number[][] = [];
  const put = (k: number, d: number): void => {
    far[k] = d;
    (queue[Math.floor(d / PURPOSE_CELL)] ??= []).push(k);
  };
  put(start, 0);
  for (let b = 0; b < queue.length; b += 1) {
    const cells = queue[b] ?? [];
    for (let i = 0; i < cells.length; i += 1) {
      const k = cells[i]!;
      const d = far[k]!;
      if (Math.floor(d / PURPOSE_CELL) !== b) continue;
      for (const [c, r, step] of STEPS) {
        const n = k + c + r * raster.cols;
        if (open(n) && d + step < far[n]! - 1e-9) put(n, d + step);
      }
    }
  }
  return far;
}

export interface NeedlessRibbon {
  readonly name: string;
  /** The middle of what it paints on its own. */
  readonly at: Spot;
  /** Square metres. */
  readonly own: number;
  /** The most it shortens any walk on the paving, metres, and a path's breadth with it. */
  readonly saves: number;
  /** What it shortens the average walk by, metres. */
  readonly mean: number;
}

/**
 * **The ribbons the park would not miss**: take its paint away, and no thing a
 * child can use is left further from the paving, and no walk over the paving
 * grows by more than a path's breadth (`savesAWalk`), nor the average walk
 * between `spots` by {@link SAVES_EVERYBODY}. Asked last-laid first,
 * and a needless one is left off for the rest, so of two that lie on each other
 * one is found and not both. A ribbon all of whose paint lies on other paving
 * paints nothing, and is not looked at; `unseen` counts those.
 */
export function needlessRibbons(surface: Mesh, uses: readonly PathUse[], spots: readonly { readonly x: number; readonly z: number }[], widthOf: (name: string) => number | null): { needless: NeedlessRibbon[]; asked: string[]; unseen: number } {
  const owners = surface.userData['vertexOwners'] as Int32Array;
  const names = surface.userData['ownerNames'] as readonly string[];
  // A scrap paved over is there only for the paths round it, so it stands in for none of them.
  const scraps = new Set(surface.userData['scrapOwners'] as readonly number[] | undefined);
  const raster = rasterisePaving([surface], PURPOSE_CELL);
  const layers = new Uint16Array(raster.cols * raster.rows);
  /** The cells each owner painted. */
  const painted = new Map<number, number[]>();
  for (const owner of new Set(owners)) {
    if (scraps.has(owner)) continue;
    // The same mesh, so the same raster: cell for cell.
    const one = rasterisePaving([surface], PURPOSE_CELL, (_, vertex) => owners[vertex] !== owner);
    const cells: number[] = [];
    for (let k = 0; k < layers.length; k += 1) if (isPaved(one, k)) cells.push(k);
    for (const k of cells) layers[k]! += 1;
    painted.set(owner, cells);
  }
  const offCell = (spot: { readonly x: number; readonly z: number }, k: number): number => {
    const [x, z] = cellCentre(raster, k);
    return Math.hypot(spot.x - x, spot.z - z);
  };
  const needless: NeedlessRibbon[] = [];
  const asked: string[] = [];
  let unseen = 0;
  for (const owner of [...painted.keys()].filter((o) => o >= 0).sort((a, b) => b - a)) {
    const name = names[owner]!;
    const width = widthOf(name);
    if (width === null) continue;
    const own = painted.get(owner)!.filter((k) => layers[k] === 1);
    const area = own.length * PURPOSE_CELL ** 2;
    if (area < OWN_PAINT) {
      unseen += 1;
      continue;
    }
    asked.push(name);
    const alone = new Set(own);
    const all = (k: number): boolean => layers[k]! > 0;
    const rest = (k: number): boolean => layers[k]! > 0 && !alone.has(k);
    const nearest = (cells: Iterable<number>, use: PathUse): number => {
      let best = Infinity;
      for (const k of cells) best = Math.min(best, offUse(use, cellCentre(raster, k)));
      return best;
    };
    const left = Array.from({ length: layers.length }, (_, k) => k).filter(rest);
    const serves = uses.some((use) => {
      const by = nearest(own, use);
      return by <= LEADS_TO && nearest(left, use) > by + NEARER;
    });
    if (serves) continue;
    const joins = [...new Set(own.flatMap((k) => [k - 1, k + 1, k - raster.cols, k + raster.cols]))].filter(rest);
    let saves = 0;
    for (let i = 0; i < 8 && !savesAWalk(saves, 0, width); i += 1) {
      const from = joins[Math.floor((i * joins.length) / 8)];
      if (from === undefined) break;
      const [withIt, without] = [walksFrom(raster, from, all), walksFrom(raster, from, rest)];
      for (const k of joins) saves = Math.max(saves, without[k]! - withIt[k]!);
    }
    if (savesAWalk(saves, 0, width)) continue;
    const from = spots.map((spot) => left.reduce((best, k) => (offCell(spot, k) < offCell(spot, best) ? k : best), left[0]!));
    const [round, by] = [rest, all].map((open) => from.map((k) => walksFrom(raster, k, open)));
    const mean = meanSaving(from.length, (i, j) => round![i]![from[j]!]!, (i, j) => by![i]![from[j]!]!);
    if (mean >= SAVES_EVERYBODY) continue;
    const middle = own.map((k) => cellCentre(raster, k)).reduce<Spot>((sum, p) => [sum[0] + p[0] / own.length, sum[1] + p[1] / own.length], [0, 0]);
    needless.push({ name, at: middle, own: area, saves, mean });
    for (const k of own) layers[k] = 0;
    for (const k of painted.get(owner)!) if (!alone.has(k)) layers[k]! -= 1;
  }
  return { needless, asked, unseen };
}
