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
import { PURPOSE_CELL, needlessAmong, type Needless, type PathUse } from '../../procgen/world/needlessRibbons.ts';
import { cellCentre, isPaved, rasterisePaving, type PavingRaster } from './pavingReach.ts';

type Spot = readonly [number, number];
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

/**
 * **The ribbons the park would not miss** (`needlessAmong`, which the generator
 * asks of the network it is about to lay), read off the paint. Asked last-laid
 * first. A ribbon all of whose paint lies on other paving paints nothing, and is
 * not looked at; `unseen` counts those.
 */
export function needlessRibbons(surface: Mesh, uses: readonly PathUse[], spots: readonly { readonly x: number; readonly z: number }[], widthOf: (name: string) => number | null): Needless {
  const owners = surface.userData['vertexOwners'] as Int32Array;
  const names = surface.userData['ownerNames'] as readonly string[];
  // A scrap paved over is there only for the paths round it, so it stands in for none of them.
  const scraps = new Set(surface.userData['scrapOwners'] as readonly number[] | undefined);
  const raster = rasterisePaving([surface], PURPOSE_CELL);
  const ribbons = [...new Set(owners)]
    .filter((owner) => !scraps.has(owner))
    .sort((a, b) => b - a)
    .map((owner) => {
      // The same mesh, so the same raster: cell for cell.
      const one = rasterisePaving([surface], PURPOSE_CELL, (_, vertex) => owners[vertex] !== owner);
      const cells: number[] = [];
      for (let k = 0; k < raster.lo.length; k += 1) if (isPaved(one, k)) cells.push(k);
      return { name: names[owner] ?? '', width: owner >= 0 ? widthOf(names[owner]!) : null, cells };
    });
  return needlessAmong(raster, ribbons, uses, spots);
}
