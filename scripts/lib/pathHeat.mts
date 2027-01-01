/**
 * **The heatmap of everybody's walks** (Jim, 1 Jan 2027). The park is a grid,
 * each square a node with 8 edges. Every attraction is walked to every other;
 * the walks add up to heat; worn ground is easier to walk on, down to what
 * paving costs, so the next walks gather on it and lines near each other become
 * one. When it settles, the middle lines of the hot squares are where paths
 * could go; `pathCost.mts` decides which pay.
 */
import type { World } from '../../src/world/World.ts';
import { GARDEN_PLAY_BOUNDARY } from '../../src/world/boundary.ts';
import { PLAZA, type PathEdge } from '../../src/world/paths.ts';
import { distanceToPath } from '../../src/world/pathGraph.ts';
import { MAX_LEVEL_GAP, NAV_CELL, WALKER_PRICES } from '../../src/world/NavGrid.ts';
import { playerGrid, type WalkView } from '../../procgen/world/pavedRoutes.ts';
import { standingLevel } from '../../procgen/world/floorUnderfoot.ts';
import { far, insideOne, lengthOf, lineOf, nearestOn, straightened, type Place, type Spot } from './pathRefine.mts';
import { along, edgeOf, type solidsOf } from './pathRule.mts';

/** Strength of pull: the heat, in walks, at which grass is half way to being as easy to walk on as paving. */
export type Pull = number;
/** Ground with no room for a path is this much dearer, so lines gather where one fits. */
const TIGHT = 1.5;
/** A walk warms the ground this far to either side: about a path's half width. */
const WARMS = 1;
/** Times round for one settling. */
const MOST = 24;

/** Everywhere a child can stand, half a metre to a cell, a node for each floor of it. */
export interface Ground {
  readonly side: number;
  readonly first: Int32Array;
  readonly cell: Int32Array;
  readonly height: Float32Array;
  readonly tight: Uint8Array;
  readonly at: (cell: number) => Spot;
  readonly cellOf: (x: number, z: number) => number;
  readonly starts: readonly number[];
}
const C = NAV_CELL;
export function groundOf(view: WalkView, places: readonly Place[], solids: ReturnType<typeof solidsOf>, today: readonly (readonly Spot[])[]): Ground {
  const grid = playerGrid(view, WALKER_PRICES);
  const half = Math.ceil(GARDEN_PLAY_BOUNDARY.maxRadius / C) + 2;
  const side = half * 2 + 1;
  const at = (cell: number): Spot => [((cell % side) - half) * C, (Math.floor(cell / side) - half) * C];
  const cellOf = (x: number, z: number): number => (Math.round(z / C) + half) * side + Math.round(x / C) + half;
  const first = new Int32Array(side * side + 1);
  const cells: number[] = [];
  const heights: number[] = [];
  // Where one of today's paths runs there is room for one, however near its walls are.
  const tight = new Uint8Array(side * side);
  for (let cell = 0; cell < side * side; cell += 1) {
    first[cell] = cells.length;
    const [x, z] = at(cell);
    if (GARDEN_PLAY_BOUNDARY.distanceToEdge(x, z) < 0.3) continue;
    for (const y of grid.levelsAt(x, z)) if (grid.isOpenAt(x, z, y)) { cells.push(cell); heights.push(y); }
    if (cells.length > first[cell]! && (solids(x, z, 1.25) || insideOne(x, z)) && nearestOn(today, [x, z]).off > 0.6) tight[cell] = 1;
  }
  first[side * side] = cells.length;
  const starts = places.map(({ x, z }) => {
    const y = standingLevel(view, x, z);
    let best = -1;
    let off = Infinity;
    const [cx, cz] = [Math.round(x / C) + half, Math.round(z / C) + half];
    for (let dz = -6; dz <= 6; dz += 1) for (let dx = -6; dx <= 6; dx += 1) {
      const cell = (cz + dz) * side + cx + dx;
      for (let n = first[cell]!; n < first[cell + 1]!; n += 1) {
        const d = far(at(cell), [x, z]) + 3 * Math.abs(heights[n]! - y);
        if (d < off) { off = d; best = n; }
      }
    }
    return best;
  });
  return { side, first, cell: Int32Array.from(cells), height: Float32Array.from(heights), tight, at, cellOf, starts };
}

/** To the 8 squares beside, and for measuring, as a knight moves too: 8 ways alone make a walk up to 8% too long. */
const WAYS = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1], [1, 2], [2, 1], [-1, 2], [2, -1], [1, -2], [-2, 1], [-1, -2], [-2, -1]] as const;

/** One search from a spot, over everywhere or until every goal is reached: what each node costs, and the node before it. */
export function searchFrom(ground: Ground, price: Float32Array, from: number, goals: readonly number[] | null, ways: 8 | 16, askew: Float32Array = price): { cost: Float32Array; back: Int32Array } {
  const { side, first, cell, height } = ground;
  const n = cell.length;
  const cost = new Float32Array(n).fill(Infinity);
  const back = new Int32Array(n).fill(-1);
  const shut = new Uint8Array(n);
  const wants = new Set(goals ?? [-1]);
  let heapN: Int32Array = new Int32Array(1 << 16);
  let heapC: Float32Array = new Float32Array(1 << 16);
  let size = 0;
  const push = (node: number, c: number): void => {
    if (size === heapN.length) {
      const [a, b] = [new Int32Array(size * 2), new Float32Array(size * 2)];
      a.set(heapN); b.set(heapC);
      heapN = a; heapC = b;
    }
    let i = size;
    size += 1;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (heapC[up]! <= c) break;
      heapN[i] = heapN[up]!; heapC[i] = heapC[up]!;
      i = up;
    }
    heapN[i] = node; heapC[i] = c;
  };
  cost[from] = 0;
  push(from, 0);
  while (size > 0 && wants.size > 0) {
    const node = heapN[0]!;
    size -= 1;
    const [ln, lc] = [heapN[size]!, heapC[size]!];
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= size) break;
      if (c + 1 < size && heapC[c + 1]! < heapC[c]!) c += 1;
      if (heapC[c]! >= lc) break;
      heapN[i] = heapN[c]!; heapC[i] = heapC[c]!;
      i = c;
    }
    heapN[i] = ln; heapC[i] = lc;
    if (shut[node]) continue;
    shut[node] = 1;
    wants.delete(node);
    const at = cell[node]!;
    for (let w = 0; w < ways; w += 1) {
      const [dx, dz] = WAYS[w]!;
      const to = at + dz * side + dx;
      const long = w < 4 ? C : w < 8 ? C * Math.SQRT2 : C * Math.sqrt(5);
      // A long step passes over two cells: both are to be open.
      if (w >= 8) {
        const a = at + Math.trunc(dz / 2) * side + Math.trunc(dx / 2);
        const b = to - (Math.trunc(dz / 2) * side + Math.trunc(dx / 2));
        if (first[a] === first[a + 1] || first[b] === first[b + 1]) continue;
      } else if (w >= 4) {
        if (first[at + dx] === first[at + dx + 1] || first[at + dz * side] === first[at + dz * side + 1]) continue;
      }
      for (let m = first[to]!; m < first[to + 1]!; m += 1) {
        if (shut[m] || Math.abs(height[m]! - height[node]!) > MAX_LEVEL_GAP * (w < 8 ? 1 : 1.5)) continue;
        const c = cost[node]! + (w < 4 ? long * (price[at]! + price[to]!) : long * (askew[at]! + askew[to]!)) / 2;
        if (c < cost[m]!) { cost[m] = c; back[m] = node; push(m, c); }
      }
    }
  }
  return { cost, back };
}

const DISC: readonly (readonly [number, number])[] = (() => {
  const r = Math.ceil(WARMS / C);
  const out: [number, number][] = [];
  for (let z = -r; z <= r; z += 1) for (let x = -r; x <= r; x += 1) if (Math.hypot(x, z) * C <= WARMS + 0.01) out.push([x, z]);
  return out;
})();

/** How many walks pass within a metre of each cell. */
function heatOf(ground: Ground, price: Float32Array, askew: Float32Array): { heat: Uint16Array; lost: number } {
  const heat = new Uint16Array(ground.side ** 2);
  const last = new Int32Array(ground.side ** 2).fill(-1);
  let walkNo = 0;
  let lost = 0;
  ground.starts.forEach((from, i) => {
    const goals = ground.starts.slice(i + 1);
    const { cost, back } = searchFrom(ground, price, from, goals, 8, askew);
    for (const goal of goals) {
      if (cost[goal] === Infinity) { lost += 1; continue; }
      const way: number[] = [];
      for (let k = goal; k >= 0; k = back[k]!) way.push(ground.cell[k]!);
      walkNo += 1;
      for (const mid of way) for (const [dx, dz] of DISC) {
        const c = mid + dz * ground.side + dx;
        if (last[c] !== walkNo) { last[c] = walkNo; heat[c] = heat[c]! + 1; }
      }
    }
  });
  return { heat, lost };
}

/** Walks again and again until the heat stays where it is. */
export function settle(ground: Ground, half: Pull, diagonalCost: number, say: (s: string) => void): { first: Uint16Array; last: Uint16Array; times: number; settled: boolean; seconds: number } {
  const cells = ground.side ** 2;
  const began = performance.now();
  const ground0 = new Float32Array(cells);
  for (let c = 0; c < cells; c += 1) {
    if (ground.first[c] === ground.first[c + 1]) continue;
    const [x, z] = ground.at(c);
    const off = distanceToPath(x, z);
    ground0[c] = off < 0 ? (off > -0.5 ? WALKER_PRICES.edge : 1) : WALKER_PRICES.grass * (ground.tight[c] ? TIGHT : 1);
  }
  const price = new Float32Array(cells);
  // Across the grid, worn ground pulls that much less: lines gather along x and z.
  const askew = new Float32Array(cells);
  const warm = new Float32Array(cells);
  let first: Uint16Array | null = null;
  let last = new Uint16Array(cells);
  let times = 0;
  let settled = false;
  while (times < MOST && !settled) {
    for (let c = 0; c < cells; c += 1) {
      const eased = ((ground0[c]! - Math.min(1, ground0[c]!)) * warm[c]!) / (warm[c]! + half);
      price[c] = ground0[c]! - eased;
      askew[c] = ground0[c]! - eased / diagonalCost;
    }
    const { heat, lost } = heatOf(ground, price, askew);
    times += 1;
    let moved = 0;
    let all = 0;
    for (let c = 0; c < cells; c += 1) { moved += Math.abs(heat[c]! - last[c]!); all += heat[c]!; }
    if (lost) say(`  ${lost} walks found no way`);
    first ??= heat;
    settled = times > 1 && moved < all * 0.01;
    last = heat;
    // Wear gathers: half the old and half the new, or two ways equally good would take turns.
    for (let c = 0; c < cells; c += 1) warm[c] = times === 1 ? heat[c]! : (warm[c]! + heat[c]!) / 2;
    if (settled || times === MOST) say(`  walked ${times} times, ${((performance.now() - began) / times / 1000).toFixed(2)} s each: ${((moved / all) * 100).toFixed(1)}% of the heat moved`);
  }
  return { first: first!, last, times, settled, seconds: (performance.now() - began) / times / 1000 };
}

/** Thins a shape to lines one cell wide (Zhang and Suen). */
function thin(mask: Uint8Array, side: number): void {
  const around = [-side, -side + 1, 1, side + 1, side, side - 1, -1, -side - 1];
  for (let changed = true; changed; ) {
    changed = false;
    for (const pass of [0, 1]) {
      const off: number[] = [];
      for (let c = side; c < mask.length - side; c += 1) {
        if (!mask[c]) continue;
        const p = around.map((d) => mask[c + d]!);
        const n = p.reduce((a, b) => a + b, 0);
        if (n < 2 || n > 6) continue;
        let turns = 0;
        for (let i = 0; i < 8; i += 1) if (!p[i] && p[(i + 1) % 8]) turns += 1;
        if (turns !== 1) continue;
        const [N, , E, , S, , W] = p as [number, number, number, number, number, number, number, number];
        if (pass === 0 ? (N && E && S) || (E && S && W) : (N && E && W) || (N && S && W)) continue;
        off.push(c);
      }
      for (const c of off) mask[c] = 0;
      changed ||= off.length > 0;
    }
  }
}

interface Ridge { line: Spot[]; a: number; b: number }
/** The middle lines of a shape, as lines between the knots where they meet or end. */
function ridges(mask: Uint8Array, ground: Ground): { knots: Spot[]; lines: Ridge[] } {
  const { side } = ground;
  thin(mask, side);
  const next = (c: number): number[] => {
    const straight = [1, -1, side, -side].filter((d) => mask[c + d]).map((d) => c + d);
    // A diagonal only where no straight pair of steps goes there.
    const askew = [[1, side], [1, -side], [-1, side], [-1, -side]].filter(([x, z]) => mask[c + x! + z!] && !mask[c + x!] && !mask[c + z!]).map(([x, z]) => c + x! + z!);
    return [...straight, ...askew];
  };
  const on = [...mask.keys()].filter((c) => mask[c]);
  const knotOf = new Map<number, number>();
  const knots: Spot[] = [];
  // Cells of three ways or more that touch are one knot.
  const special = new Set(on.filter((c) => next(c).length !== 2));
  for (const c of special) {
    if (knotOf.has(c)) continue;
    const bunch = [c];
    knotOf.set(c, knots.length);
    if (next(c).length > 2) for (const q of bunch) for (const r of next(q)) if (special.has(r) && !knotOf.has(r) && next(r).length > 2) { knotOf.set(r, knots.length); bunch.push(r); }
    const spots = bunch.map(ground.at);
    knots.push([spots.reduce((n, p) => n + p[0], 0) / spots.length, spots.reduce((n, p) => n + p[1], 0) / spots.length]);
  }
  const lines: Ridge[] = [];
  const done = new Set<string>();
  for (const [c, a] of knotOf) for (const step of next(c)) {
    if (knotOf.get(step) === a || done.has(`${c},${step}`)) continue;
    const cells = [c];
    let [was, now] = [c, step];
    while (!knotOf.has(now)) {
      cells.push(now);
      const on2 = next(now).find((q) => q !== was && !cells.includes(q));
      if (on2 === undefined) break;
      [was, now] = [now, on2];
    }
    if (!knotOf.has(now)) continue;
    cells.push(now);
    done.add(`${now},${cells[cells.length - 2]}`);
    const b = knotOf.get(now)!;
    lines.push({ a, b, line: [knots[a]!, ...cells.slice(1, -1).map(ground.at), knots[b]!] });
  }
  return { knots, lines };
}

/** Knots nearer than this are one. */
const ONE_KNOT = 4;
/** A line to nowhere shorter than this is the edge of a wide hot patch. */
const STUB = 6;
/** A hot line ending this near paving or a place reaches it. */
const REACH = 4.5;

/** Where today's paths cross the railway: the bridges and crossings stay, so a line over one takes its path. */
export function crossingsOf(world: World, today: readonly PathEdge[], places: readonly Place[]): PathEdge[] {
  const out: PathEdge[] = [];
  for (const edge of today) {
    if (!edge.paved) continue;
    const line = along(lineOf(edge.route), 0.5);
    const rail = line.map(([x, z]) => (world.physics.groundBlockers(x, z, 1.6, 3) ?? []).some((c) => /^railway/.test(world.physics.infoOf(c)?.what ?? '')));
    // Gaps of a few metres are the track between its two fences.
    for (let i = 0; i < rail.length; i += 1) if (rail[i]) for (let j = i + 1; j < Math.min(rail.length, i + 14); j += 1) if (rail[j]) { rail.fill(true, i, j); break; }
    for (let i = 0, from = -1; i <= rail.length; i += 1) {
      if (rail[i] && from < 0) from = i;
      if (!rail[i] && from >= 0) {
        const piece = line.slice(Math.max(0, from - 2), Math.min(line.length, i + 2));
        if (lengthOf(piece) > 5) {
          // A place on the way over is a place on the path.
          const cuts = new Map<number, Spot>();
          for (const { x, z } of places) { let best = { i: -1, off: 1.6 }; piece.forEach((p, k) => { const off = far(p, [x, z]); if (k > 2 && k < piece.length - 3 && off < best.off) best = { i: k, off }; }); if (best.i >= 0) cuts.set(best.i, [x, z]); }
          const at = [0, ...[...cuts.keys()].sort((p, q) => p - q), piece.length - 1];
          for (let k = 1; k < at.length; k += 1) out.push(edgeOf([cuts.get(at[k - 1]!) ?? piece[at[k - 1]!]!, cuts.get(at[k]!) ?? piece[at[k]!]!], edge.route.width, `crossing-${out.length}`));
        }
        from = -1;
      }
    }
  }
  return out;
}

const inPlaza = (p: Spot, more = 0): boolean => far(p, [PLAZA.x, PLAZA.z]) < PLAZA.radius + more;

/** The middle lines of the ground hotter than this that is not paved. */
export function hotLines(ground: Ground, heat: Uint16Array, threshold: number, paved: readonly PathEdge[], places: readonly Place[]): Spot[][] {
  const mask = new Uint8Array(heat.length);
  for (let c = ground.side * 3; c < mask.length - ground.side * 3; c += 1) {
    if (heat[c]! < threshold) continue;
    const [x, z] = ground.at(c);
    if (distanceToPath(x, z) >= 0.3 && !inPlaza([x, z])) mask[c] = 1;
  }
  close(mask, ground);
  return linesOf(ridges(mask, ground), paved, places);
}

/** Where paths meet or end. */
export function junctionsOf(edges: readonly PathEdge[]): Spot[] {
  const lines = edges.filter((e) => e.paved).map((e) => lineOf(e.route));
  const out: Spot[] = [];
  const put = (p: Spot): void => { if (!out.some((q) => far(p, q) < 1)) out.push(p); };
  lines.forEach((line, i) => {
    put(line[0]!);
    put(line[line.length - 1]!);
    const others = lines.filter((_, j) => j !== i);
    let was: string | null = null;
    for (const p of line) {
      const with_ = others.flatMap((o, j) => (nearestOn([o], p).off < 0.9 ? [j] : [])).join();
      if (was !== null && with_ !== was) put(p);
      was = with_;
    }
  });
  return out;
}

/** Fills cracks and pinholes narrower than three metres where a child can stand. */
function close(mask: Uint8Array, ground: Ground): void {
  const R = 3;
  const disc: number[] = [];
  for (let z = -R; z <= R; z += 1) for (let x = -R; x <= R; x += 1) if (Math.hypot(x, z) <= R) disc.push(z * ground.side + x);
  const fat = new Uint8Array(mask.length);
  for (let c = 0; c < mask.length; c += 1) if (mask[c]) for (const d of disc) fat[c + d] = 1;
  for (let c = ground.side * R; c < mask.length - ground.side * R; c += 1) if (!mask[c] && fat[c] && ground.first[c] !== ground.first[c + 1] && disc.every((d) => fat[c + d])) fat[c] = 2;
  for (let c = 0; c < mask.length; c += 1) if (fat[c] === 2) mask[c] = 1;
}

/** Clean lines from ragged ones: knots near each other made one, stubs dropped, ends brought to what they reach. */
function linesOf({ knots, lines }: { knots: Spot[]; lines: Ridge[] }, paved: readonly PathEdge[], places: readonly Place[]): Spot[][] {
  const old = paved.filter((e) => e.paved).map((e) => lineOf(e.route));
  const reached = (p: Spot): Spot | null => {
    const place = places.find((q) => far([q.x, q.z], p) < REACH);
    if (place) return [place.x, place.z];
    if (inPlaza(p, 2)) { const d = far(p, [PLAZA.x, PLAZA.z]); return [PLAZA.x + ((p[0] - PLAZA.x) / d) * (PLAZA.radius - 1), PLAZA.z + ((p[1] - PLAZA.z) / d) * (PLAZA.radius - 1)]; }
    const near = old.length ? nearestOn(old, p) : null;
    return near && near.off < REACH ? near.at : null;
  };
  // Each knot with the knots near it, shortest joins first.
  const group = knots.map((_, i) => i);
  const root = (i: number): number => (group[i] === i ? i : (group[i] = root(group[i]!)));
  for (const r of [...lines].sort((a, b) => lengthOf(a.line) - lengthOf(b.line))) if (lengthOf(r.line) < ONE_KNOT) group[root(r.a)] = root(r.b);
  const spot = new Map<number, Spot>();
  const degree = new Map<number, number>();
  for (const r of lines) if (root(r.a) !== root(r.b)) for (const k of [root(r.a), root(r.b)]) degree.set(k, (degree.get(k) ?? 0) + 1);
  knots.forEach((_, i) => {
    if (root(i) !== i) return;
    const all = knots.filter((_, j) => root(j) === i);
    const mid: Spot = [all.reduce((n, p) => n + p[0], 0) / all.length, all.reduce((n, p) => n + p[1], 0) / all.length];
    spot.set(i, reached(mid) ?? mid);
  });
  let left = lines.filter((r) => root(r.a) !== root(r.b) || lengthOf(r.line) > 15).map((r) => ({ a: root(r.a), b: root(r.b), line: [spot.get(root(r.a))!, ...r.line.slice(1, -1), spot.get(root(r.b))!] }));
  // Stubs: to nowhere, and short.
  for (let again = true; again; ) {
    const ends = new Map<number, number>();
    for (const r of left) for (const k of [r.a, r.b]) ends.set(k, (ends.get(k) ?? 0) + 1);
    const before = left.length;
    left = left.filter((r) => !(lengthOf(r.line) < STUB && [r.a, r.b].some((k) => ends.get(k) === 1 && !reached(spot.get(k)!))));
    again = left.length < before;
  }
  // Two lines meeting end to end, and nothing else there, are one.
  for (let again = true; again; ) {
    again = false;
    for (const k of spot.keys()) {
      const here = left.filter((r) => r.a === k || r.b === k);
      if (here.length !== 2 || here.some((r) => r.a === r.b) || reached(spot.get(k)!)) continue;
      const [p, q] = here as [Ridge, Ridge];
      const one = p.b === k ? p : { a: p.b, b: p.a, line: [...p.line].reverse() };
      const two = q.a === k ? q : { a: q.b, b: q.a, line: [...q.line].reverse() };
      left = [...left.filter((r) => r !== p && r !== q), { a: one.a, b: two.b, line: [...one.line, ...two.line.slice(1)] }];
      again = true;
      break;
    }
  }
  return left.map((r) => straightened([r.line[0]!, ...r.line.slice(1, -1).filter((p) => far(p, r.line[0]!) > 2.5 && far(p, r.line[r.line.length - 1]!) > 2.5), r.line[r.line.length - 1]!], 1)).sort((a, b) => lengthOf(b) - lengthOf(a));
}

/** Heat a metre to a cell, for the page: the hottest of the cells within. */
export function coarse(heat: Uint16Array): { x: number; z: number; cell: 1; wide: number; heat: number[] } {
  const side = Math.sqrt(heat.length);
  const half = (side - 1) / 2;
  const reach = Math.ceil(half * C);
  const wide = reach * 2 + 1;
  const out = new Array<number>(wide * wide).fill(0);
  heat.forEach((h, c) => {
    const k = (Math.floor((Math.floor(c / side) - half) * C) + reach) * wide + Math.floor(((c % side) - half) * C) + reach;
    if (h > out[k]!) out[k] = h;
  });
  return { x: -reach, z: -reach, cell: 1, wide, heat: out };
}
