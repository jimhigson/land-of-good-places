/**
 * **Which ribbons of a network are for nothing** (`pathPurpose.ts`'s rules), one
 * measure with two askers: the generator, of the paving it is about to lay
 * (`planSolver.ts`), and `everyPathEarnsItsPaving`, of the paint of the park
 * that was built (`test/procgen/pavingPurpose.ts`).
 *
 * Leaf module: it reads no park state, so the invariants may import it statically.
 */
import { LEADS_TO, SAVES_EVERYBODY, meanSaving, savesAWalk } from '../../src/world/pathPurpose';

type Spot = readonly [number, number];
/** The ground in square cells, each known by one number, row by row. */
export interface PurposeGrid {
  readonly cell: number;
  readonly minX: number;
  readonly minZ: number;
  readonly cols: number;
  readonly rows: number;
}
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

const cellCentre = (grid: PurposeGrid, k: number): Spot => {
  const c = k % grid.cols;
  return [grid.minX + (c + 0.5) * grid.cell, grid.minZ + ((k - c) / grid.cols + 0.5) * grid.cell];
};

/** The steps of a walk over the raster: to the eight cells round, and the eight knight's moves between. */
const STEPS: readonly (readonly [number, number, number])[] = [-2, -1, 0, 1, 2].flatMap((c) =>
  [-2, -1, 0, 1, 2].flatMap((r): [number, number, number][] => {
    const far = Math.max(Math.abs(c), Math.abs(r));
    return far === 0 || (far === 2 && Math.abs(c) + Math.abs(r) !== 3) ? [] : [[c, r, Math.hypot(c, r) * PURPOSE_CELL]];
  }),
);

/** How far it is on foot from one cell to every other over the cells `open` takes, metres. */
function walksFrom(raster: PurposeGrid, start: number, open: Uint8Array): Float64Array {
  const far = new Float64Array(raster.cols * raster.rows).fill(Infinity);
  const steps = STEPS.map(([c, r, step]) => [c + r * raster.cols, step] as const);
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
      for (const [by, step] of steps) {
        const n = k + by;
        if (open[n] === 1 && d + step < far[n]! - 1e-9) put(n, d + step);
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

/** One ribbon, as the cells it paints: `width` null, and it is paving that is there for good and not asked. */
export interface PaintedRibbon {
  readonly name: string;
  readonly width: number | null;
  readonly cells: readonly number[];
  /** Cells that some other paving must cover before it can go: a crossing it goes over. */
  readonly held?: readonly number[];
}

/**
 * What a planned path must save over what a painted one must, metres, on some
 * walk and on the average: the paint is drawn a little off the plan, and a path
 * that only just earned its paving on the plan was found needless in the park
 * built from it, 10 minutes later.
 */
const ON_THE_PLAN = { some: 0.6, mean: 0.05 } as const;

export interface Needless {
  readonly needless: readonly NeedlessRibbon[];
  readonly asked: readonly string[];
  readonly unseen: number;
}

/**
 * **The ribbons the park would not miss**: take its paint away, and no thing a
 * child can use is left further from the paving, and no walk over the paving
 * grows by more than a path's breadth (`savesAWalk`), nor the average walk
 * between `spots` by {@link SAVES_EVERYBODY}. Asked in the order given,
 * and a needless one is left off for the rest, so of two that lie on each other
 * one is found and not both.
 */
export function needlessAmong(raster: PurposeGrid, ribbons: readonly PaintedRibbon[], uses: readonly PathUse[], spots: readonly { readonly x: number; readonly z: number }[], over: { readonly some: number; readonly mean: number } = { some: 0, mean: 0 }): Needless {
  const layers = new Uint16Array(raster.cols * raster.rows);
  for (const { cells } of ribbons) for (const k of cells) layers[k]! += 1;
  const offCell = (spot: { readonly x: number; readonly z: number }, k: number): number => {
    const [x, z] = cellCentre(raster, k);
    return Math.hypot(spot.x - x, spot.z - z);
  };
  /** The walks from a cell over all the paving still there: the dearest thing here, and asked for again and again. */
  let asItStands = new Map<number, Float64Array>();
  const needless: NeedlessRibbon[] = [];
  const asked: string[] = [];
  let unseen = 0;
  for (const { name, width, cells: painted, held } of ribbons) {
    if (width === null) continue;
    const own = painted.filter((k) => layers[k] === 1);
    const area = own.length * PURPOSE_CELL ** 2;
    if (area < OWN_PAINT) {
      unseen += 1;
      continue;
    }
    asked.push(name);
    const all = Uint8Array.from(layers, (n) => (n > 0 ? 1 : 0));
    const rest = all.slice();
    for (const k of own) rest[k] = 0;
    if (held?.some((k) => rest[k] !== 1)) continue;
    const serves = uses.some((use) => {
      let by = Infinity;
      for (const k of own) by = Math.min(by, offUse(use, cellCentre(raster, k)));
      if (by > LEADS_TO) return false;
      const reach = Math.ceil(((use.reach ?? 0) + by + NEARER) / raster.cell);
      const middle = Math.floor((use.x - raster.minX) / raster.cell) + Math.floor((use.z - raster.minZ) / raster.cell) * raster.cols;
      for (let r = -reach; r <= reach; r += 1) {
        for (let c = -reach; c <= reach; c += 1) {
          const k = middle + c + r * raster.cols;
          if (rest[k] === 1 && offUse(use, cellCentre(raster, k)) <= by + NEARER) return false;
        }
      }
      return true;
    });
    if (serves) continue;
    const joins = [...new Set(own.flatMap((k) => [k - 1, k + 1, k - raster.cols, k + raster.cols]))].filter((k) => rest[k] === 1);
    let saves = 0;
    for (let i = 0; i < 8 && !savesAWalk(saves, 0, width + over.some); i += 1) {
      const from = joins[Math.floor((i * joins.length) / 8)];
      if (from === undefined) break;
      const [withIt, without] = [walksFrom(raster, from, all), walksFrom(raster, from, rest)];
      for (const k of joins) saves = Math.max(saves, without[k]! - withIt[k]!);
    }
    if (savesAWalk(saves, 0, width + over.some)) continue;
    const left: number[] = [];
    for (let k = 0; k < layers.length; k += 1) if (rest[k] === 1) left.push(k);
    const from = spots.map((spot) => left.reduce((best, k) => (offCell(spot, k) < offCell(spot, best) ? k : best), left[0]!));
    const round = from.map((k) => walksFrom(raster, k, rest));
    const by = from.map((k) => {
      const known = asItStands.get(k) ?? walksFrom(raster, k, all);
      asItStands.set(k, known);
      return known;
    });
    const mean = meanSaving(from.length, (i, j) => round![i]![from[j]!]!, (i, j) => by![i]![from[j]!]!);
    if (mean >= SAVES_EVERYBODY + over.mean) continue;
    const middle = own.map((k) => cellCentre(raster, k)).reduce<Spot>((sum, p) => [sum[0] + p[0] / own.length, sum[1] + p[1] / own.length], [0, 0]);
    needless.push({ name, at: middle, own: area, saves, mean });
    asItStands = new Map(from.map((k, i) => [k, round[i]!]));
    for (const k of own) layers[k] = 0;
    for (const k of painted) if (rest[k] === 1) layers[k]! -= 1;
  }
  return { needless, asked, unseen };
}

/** A path about to be laid: its drawn centre line, and its breadth, or null where it is never asked. */
export interface PlannedRibbon {
  readonly name: string;
  readonly line: readonly Spot[];
  readonly halfWidth: number;
  readonly asked: boolean;
  /** Where it goes over the railway: it stays unless another path goes over there too. */
  readonly crossings?: readonly Spot[];
}

/** {@link needlessAmong} of paths not laid yet, last-laid first; the `plaza` is paved for good. */
export function needlessPaths(paths: readonly PlannedRibbon[], plaza: { readonly x: number; readonly z: number; readonly radius: number }, uses: readonly PathUse[], spots: readonly { readonly x: number; readonly z: number }[]): Needless {
  const xs = paths.flatMap(({ line }) => line.map(([x]) => x));
  const zs = paths.flatMap(({ line }) => line.map(([, z]) => z));
  const low = (all: readonly number[]): number => all.reduce((a, b) => Math.min(a, b), Infinity) - 5;
  const high = (all: readonly number[]): number => all.reduce((a, b) => Math.max(a, b), -Infinity) + 5;
  const [minX, minZ] = [low(xs), low(zs)];
  const grid = { cell: PURPOSE_CELL, minX, minZ, cols: Math.ceil((high(xs) - minX) / PURPOSE_CELL), rows: Math.ceil((high(zs) - minZ) / PURPOSE_CELL) };
  const ribbons = [...paths].reverse().map(({ name, line, halfWidth, asked, crossings }) => {
    const cells = new Set<number>();
    for (let i = 1; i < line.length; i += 1) {
      const [[ax, az], [bx, bz]] = [line[i - 1]!, line[i]!];
      const length2 = (bx - ax) ** 2 + (bz - az) ** 2;
      const col = (x: number): number => Math.floor((x - minX) / PURPOSE_CELL);
      const row = (z: number): number => Math.floor((z - minZ) / PURPOSE_CELL);
      for (let r = row(Math.min(az, bz) - halfWidth); r <= row(Math.max(az, bz) + halfWidth); r += 1) {
        for (let c = col(Math.min(ax, bx) - halfWidth); c <= col(Math.max(ax, bx) + halfWidth); c += 1) {
          const [x, z] = cellCentre(grid, r * grid.cols + c);
          const t = length2 === 0 ? 0 : ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / length2;
          // A ribbon's two ends are cut square.
          if ((i === 1 && t < 0) || (i === line.length - 1 && t > 1)) continue;
          const at = Math.max(0, Math.min(1, t));
          if (Math.hypot(ax + (bx - ax) * at - x, az + (bz - az) * at - z) <= halfWidth) cells.add(r * grid.cols + c);
        }
      }
    }
    const held = (crossings ?? []).map(([x, z]) => Math.floor((x - minX) / PURPOSE_CELL) + Math.floor((z - minZ) / PURPOSE_CELL) * grid.cols);
    return { name, width: asked ? halfWidth * 2 : null, cells: [...cells], held };
  });
  const disc: number[] = [];
  for (let k = 0; k < grid.cols * grid.rows; k += 1) {
    const [x, z] = cellCentre(grid, k);
    if (Math.hypot(x - plaza.x, z - plaza.z) <= plaza.radius) disc.push(k);
  }
  return needlessAmong(grid, [...ribbons, { name: 'the plaza', width: null, cells: disc }], uses, spots, ON_THE_PLAN);
}
