/**
 * **Which paths to lay, as a fixed-charge network** (Jim, 1 Jan 2027). A graph
 * of every stretch worth thinking about; a set of paths is which of them are
 * paved, and she may walk any of them unpaved at the price of grass. Scored by a
 * search from each place, chosen by annealing from several starts, and measured
 * against a lower bound that no choice of these stretches can beat.
 */
import { PLAZA } from '../../../src/world/paths';
import { far, lengthOf, type Place, type Spot } from './lines';
import { GRASS, RIM, SPEED, onRing, ringPoints, roundRing, slant, type Costing, type Net } from './cost';

/** Lines of the grid of doors nearer than this are one; a door keeps its own way on to it. */
const ONE_LINE = 3;
const SNAP = 1.6;
/** How many of the places nearest each are led to straight from it. */
const NEIGHBOURS = 6;
/** …and the nearest in each of this many directions. */
const WAYS_LOOKED = 12;
/** Grass she may cut across between two junctions in sight. */
const CUT = 14;
/** Grass she may walk between a place and a junction, other than straight to another place. */
const OFF = 70;

export interface Graph {
  readonly spots: readonly Spot[];
  readonly places: number;
  /** Each stretch: its two ends, its line, metres to walk and what laying it is charged as. */
  readonly a: Int32Array;
  readonly b: Int32Array;
  readonly long: Float64Array;
  readonly lay: Float64Array;
  readonly lines: readonly (readonly Spot[])[];
  /** What is always there: paving round the fountain, and grass cut across. */
  readonly always: readonly { readonly a: number; readonly b: number; readonly cost: number }[];
  /** Grass from each place to each junction and place, in metres of paving; Infinity if far. */
  readonly lawn: Float64Array;
  /** Pairs of stretches that leave a junction as a thin wedge. */
  readonly wedges: readonly (readonly number[])[];
  /** Places none of them leads to. */
  readonly alone: readonly Place[];
}

const onAxis = (p: Spot, q: Spot): boolean => Math.min(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1])) < 0.02;

/** Every stretch worth thinking about, each with room for a path. */
export function candidates(costing: Costing, lines: readonly (readonly Spot[])[], say: (s: string) => void): Graph {
  const P = costing.places.length;
  const spots: Spot[] = costing.places.map((p) => [p.x, p.z]);
  const ends = costing.fixed.slice(P + RIM).map((k) => k.at);
  const crossings = [...costing.crossing].map((k) => k.split(',').map((n) => costing.fixed[Number(n)]!.at) as [Spot, Spot]);
  const box = new Map<string, number[]>();
  const keyOf = (x: number, z: number): string => `${Math.floor(x / 4)},${Math.floor(z / 4)}`;
  const file = (i: number): void => { const k = keyOf(...spots[i]!); const b = box.get(k); if (b) b.push(i); else box.set(k, [i]); };
  spots.forEach((_, i) => file(i));
  const near = (p: Spot, reach: number): number => {
    let best = -1;
    let off = reach;
    for (let dx = -1; dx <= 1; dx += 1) for (let dz = -1; dz <= 1; dz += 1) for (const i of box.get(keyOf(p[0] + dx * 4, p[1] + dz * 4)) ?? []) { const d = far(spots[i]!, p); if (d < off) { off = d; best = i; } }
    return best;
  };
  const node = (p: Spot, reach = 0.05): number => { const i = near(p, reach); if (i >= 0) return i; spots.push(p); file(spots.length - 1); return spots.length - 1; };
  const R = PLAZA.radius - 1;
  const inside = (p: Spot): boolean => far(p, [PLAZA.x, PLAZA.z]) < R - 0.05;
  const segs: [number, number][] = [];
  const seen = new Set<string>();
  const seg = (i: number, j: number): void => { const k = `${Math.min(i, j)},${Math.max(i, j)}`; if (i !== j && !seen.has(k)) { seen.add(k); segs.push([i, j]); } };
  const fixed = new Set<string>();
  for (const [p, q] of crossings) { const [i, j] = [node(p), node(q)]; seg(i, j); fixed.add(`${Math.min(i, j)},${Math.max(i, j)}`); }

  // The ring road is always there: paths are cut where they meet it, and it is no choice.
  const ring = ringPoints().map((p) => node(p));
  const isRing = new Set<number>();
  ring.forEach((i, n) => { isRing.add(segs.length); seg(i, ring[(n + 1) % ring.length]!); });
  const ringOf: [number, number][] = [];

  // The grid of doors.
  const marks = [...spots.slice(0, P), ...ends, [PLAZA.x, PLAZA.z] as Spot];
  const grid = ([0, 1] as const).map((axis) => {
    const out: number[] = [PLAZA[axis ? 'z' : 'x']];
    for (const v of marks.map((m) => m[axis]).sort((a, b) => a - b)) if (!out.some((w) => Math.abs(w - v) < ONE_LINE)) out.push(v);
    return out.sort((a, b) => a - b);
  }) as [number[], number[]];
  // Each door's own way along x and z to the first lines it meets.
  const own: [Spot, Spot][] = [];
  for (const m of marks.slice(0, -1)) for (const axis of [0, 1] as const) for (const side of [-1, 1]) {
    const to = grid[axis].filter((v) => (v - m[axis]) * side > 0.05).sort((a, b) => (a - b) * side).slice(0, 2);
    let was = m;
    for (const v of to) { const q: Spot = axis ? [m[0], v] : [v, m[1]]; own.push([was, q]); was = q; }
  }
  const laid: [Spot, Spot][] = [...own];
  const cut = (line: Spot[]): void => { for (let i = 1; i < line.length; i += 1) laid.push([line[i - 1]!, line[i]!]); };
  for (const axis of [0, 1] as const) for (const v of grid[axis]) {
    const other = grid[1 - axis]!;
    const at = [...new Set([...other, ...own.flatMap(([p, q]) => [p, q]).filter((p) => Math.abs(p[axis] - v) < 0.02).map((p) => p[1 - axis]!)])].sort((a, b) => a - b);
    const c = axis ? PLAZA.z : PLAZA.x;
    const d = axis ? PLAZA.x : PLAZA.z;
    if (Math.abs(v - c) < R) { const h = Math.sqrt(R * R - (v - c) ** 2); at.push(d - h, d + h); at.sort((a, b) => a - b); }
    cut(at.map((u): Spot => (axis ? [u, v] : [v, u])));
  }
  // Across a square of the grid.
  for (let i = 1; i < grid[0].length; i += 1) for (let j = 1; j < grid[1].length; j += 1) {
    const [x0, x1, z0, z1] = [grid[0][i - 1]!, grid[0][i]!, grid[1][j - 1]!, grid[1][j]!];
    if (Math.hypot(x1 - x0, z1 - z0) < 32) laid.push([[x0, z0], [x1, z1]], [[x0, z1], [x1, z0]]);
  }
  const fits = (p: Spot, q: Spot): boolean => !(inside(p) || inside(q)) && far(p, q) > 0.2 && (far(p, q) < 0.5 || costing.room(p, q));
  const good = laid.filter(([p, q]) => fits(p, q));
  const gridCount = good.length;
  // The heat's lines, the worn lines: their bends on the knots near them.
  for (const line of lines) for (let i = 1; i < line.length; i += 1) good.push([line[i - 1]!, line[i]!]);
  for (const [p, q] of good.slice(0, gridCount)) seg(node(p), node(q));
  /** The way with room for a path from one to the other, where there is none straight. */
  const wayRound = (i: number, j: number): boolean => {
    const way = costing.bent(spots[i]!, spots[j]!);
    if (!way) return false;
    const ids = way.map((p, m) => (m === 0 ? i : m === way.length - 1 ? j : node(p, 0.3)));
    for (let m = 1; m < ids.length; m += 1) seg(ids[m - 1]!, ids[m]!);
    return true;
  };
  for (const [p, q] of good.slice(gridCount)) {
    const own2 = onAxis(p, q);
    const [i, j] = [node(p, own2 ? 0.5 : SNAP), node(q, own2 ? 0.5 : SNAP)];
    if (i === j) continue;
    if (fits(spots[i]!, spots[j]!)) seg(i, j);
    else if (!inside(spots[i]!) && !inside(spots[j]!)) wayRound(i, j);
  }
  // And between places near each other, and the bridges: as straight as there is room for.
  const stops = [...Array(P).keys(), ...ends.map((p) => node(p))];
  for (const i of stops) {
    const others = stops.filter((k) => k !== i).sort((u, v) => far(spots[i]!, spots[u]!) - far(spots[i]!, spots[v]!));
    // The nearest whichever way, and the nearest each way: a far place with nothing before it is a neighbour too.
    const seen = new Set<number>();
    for (const [n, j] of others.entries()) {
      const way = Math.floor((Math.atan2(spots[j]![1] - spots[i]![1], spots[j]![0] - spots[i]![0]) / (2 * Math.PI) + 1) * WAYS_LOOKED) % WAYS_LOOKED;
      if ((n >= NEIGHBOURS && seen.has(way)) || inside(spots[i]!) || inside(spots[j]!)) continue;
      // One with no way to it, over the railway say, hides nothing behind it.
      if (wayRound(i, j)) seen.add(way);
    }
  }
  // From every place, the ways round to the knots near it, where there is none straight.
  for (let i = 0; i < P; i += 1) {
    const by = spots.map((p, k) => ({ k, off: far(p, spots[i]!) })).filter((o) => o.k >= P && o.off > 2 && o.off < 30).sort((a, b) => a.off - b.off);
    let n = 0;
    for (const { k } of by.slice(0, 24)) {
      const way = costing.bent(spots[i]!, spots[k]!);
      if (!way || lengthOf(way) > far(spots[i]!, spots[k]!) * 1.5 + 2) continue;
      const ids = way.map((p, m) => (m === 0 ? i : m === way.length - 1 ? k : node(p, 0.3)));
      for (let m = 1; m < ids.length; m += 1) seg(ids[m - 1]!, ids[m]!);
      if ((n += 1) >= 5) break;
    }
  }
  // Cut them all where they cross, and where a knot lies on one.
  const at: number[][] = segs.map(() => []);
  const squares = new Map<string, number[]>();
  const over = (i: number, visit: (k: string) => void): void => {
    const [p, q] = [spots[segs[i]![0]]!, spots[segs[i]![1]]!];
    for (let x = Math.floor((Math.min(p[0], q[0]) - 0.3) / 10); x <= Math.floor((Math.max(p[0], q[0]) + 0.3) / 10); x += 1) for (let z = Math.floor((Math.min(p[1], q[1]) - 0.3) / 10); z <= Math.floor((Math.max(p[1], q[1]) + 0.3) / 10); z += 1) visit(`${x},${z}`);
  };
  segs.forEach((_, i) => over(i, (k) => { const s = squares.get(k); if (s) s.push(i); else squares.set(k, [i]); }));
  const isFixed = ([i, j]: readonly [number, number]): boolean => fixed.has(`${Math.min(i, j)},${Math.max(i, j)}`);
  for (const list of squares.values()) for (let u = 0; u < list.length; u += 1) for (let v = u + 1; v < list.length; v += 1) {
    const [s, t] = [segs[list[u]!]!, segs[list[v]!]!];
    if (isFixed(s) || isFixed(t) || s[0] === t[0] || s[0] === t[1] || s[1] === t[0] || s[1] === t[1]) continue;
    const [p, q, m, n] = [spots[s[0]]!, spots[s[1]]!, spots[t[0]]!, spots[t[1]]!];
    const det = (q[0] - p[0]) * (n[1] - m[1]) - (q[1] - p[1]) * (n[0] - m[0]);
    if (Math.abs(det) < 1e-9) continue;
    const e = ((m[0] - p[0]) * (n[1] - m[1]) - (m[1] - p[1]) * (n[0] - m[0])) / det;
    const f = ((m[0] - p[0]) * (q[1] - p[1]) - (m[1] - p[1]) * (q[0] - p[0])) / det;
    if (e < 0 || e > 1 || f < 0 || f > 1) continue;
    const x: Spot = [p[0] + (q[0] - p[0]) * e, p[1] + (q[1] - p[1]) * e];
    const k = node(x, onAxis(p, q) && onAxis(m, n) ? 0.05 : 0.6);
    at[list[u]!]!.push(k);
    at[list[v]!]!.push(k);
  }
  segs.forEach(([i, j], n) => {
    if (isFixed([i, j])) return;
    const [p, q] = [spots[i]!, spots[j]!];
    const long = far(p, q);
    for (let k = 0; k < spots.length; k += 1) {
      const o = spots[k]!;
      const t = ((o[0] - p[0]) * (q[0] - p[0]) + (o[1] - p[1]) * (q[1] - p[1])) / long;
      if (t > 0.1 && t < long - 0.1 && Math.abs((o[0] - p[0]) * (q[1] - p[1]) - (o[1] - p[1]) * (q[0] - p[0])) / long < 0.1) at[n]!.push(k);
    }
  });
  let edges: { a: number; b: number; line: Spot[] }[] = [];
  const had = new Set<string>();
  segs.forEach(([i, j], n) => {
    const order = [...new Set([i, ...at[n]!, j])].filter((k) => k === i || k === j || (far(spots[k]!, spots[i]!) > 0.01 && far(spots[k]!, spots[j]!) > 0.01)).sort((u, v) => far(spots[u]!, spots[i]!) - far(spots[v]!, spots[i]!));
    for (let k = 1; k < order.length; k += 1) {
      const [u, v] = [order[k - 1]!, order[k]!];
      const key = `${Math.min(u, v)},${Math.max(u, v)}`;
      if (u === v || had.has(key)) continue;
      had.add(key);
      if (isRing.has(n)) { ringOf.push([u, v]); continue; }
      edges.push({ a: u, b: v, line: [spots[u]!, spots[v]!] });
    }
  });
  // Ends that lead nowhere go, and two stretches with nothing between them are one.
  const rim = (k: number): boolean => Math.abs(far(spots[k]!, [PLAZA.x, PLAZA.z]) - R) < 0.1;
  const ringKnots = new Set(ringOf.flat());
  const stays = (k: number): boolean => k < P || rim(k) || ringKnots.has(k);
  for (let again = true; again; ) {
    again = false;
    const by = new Map<number, typeof edges>();
    for (const e of edges) for (const k of [e.a, e.b]) { const l = by.get(k); if (l) l.push(e); else by.set(k, [e]); }
    const gone = new Set<(typeof edges)[number]>();
    const more: typeof edges = [];
    for (const [k, list] of by) {
      if (stays(k) || list.some((e) => gone.has(e))) continue;
      if (list.length === 1) { gone.add(list[0]!); again = true; continue; }
      if (list.length !== 2) continue;
      const [e, f] = list as [(typeof edges)[number], (typeof edges)[number]];
      const [p, q] = [e.a === k ? e.b : e.a, f.a === k ? f.b : f.a];
      if (p === q) continue;
      const one = e.b === k ? e.line : [...e.line].reverse();
      const two = f.a === k ? f.line : [...f.line].reverse();
      gone.add(e); gone.add(f);
      more.push({ a: p, b: q, line: [...one, ...two.slice(1)] });
      again = true;
    }
    edges = [...edges.filter((e) => !gone.has(e)), ...more];
  }
  // Of two stretches between the same knots, the better one; then number what is left.
  const paid = (line: readonly Spot[]): number => line.reduce((n, p, i) => n + (i ? far(line[i - 1]!, p) * (crossings.some(([u, v]) => (far(u, p) < 0.1 && far(v, line[i - 1]!) < 0.1) || (far(v, p) < 0.1 && far(u, line[i - 1]!) < 0.1)) ? 1 : slant(line[i - 1]!, p, costing.diagonalCost)) : 0), 0);
  const best = new Map<string, (typeof edges)[number]>();
  for (const e of edges) { const k = `${Math.min(e.a, e.b)},${Math.max(e.a, e.b)}`; const o = best.get(k); if (!o || paid(e.line) + lengthOf(e.line) < paid(o.line) + lengthOf(o.line)) best.set(k, e); }
  edges = [...best.values()];
  const to = new Map<number, number>(costing.places.map((_, i) => [i, i]));
  const kept: Spot[] = spots.slice(0, P);
  for (const e of edges) for (const k of [e.a, e.b]) if (!to.has(k)) { to.set(k, kept.length); kept.push(spots[k]!); }
  for (const k of ringKnots) if (!to.has(k)) { to.set(k, kept.length); kept.push(spots[k]!); }
  const N = kept.length;
  const a = Int32Array.from(edges, (e) => to.get(e.a)!);
  const b = Int32Array.from(edges, (e) => to.get(e.b)!);
  // The plaza, and grass cut across.
  const always: { a: number; b: number; cost: number }[] = [];
  const isRim = kept.map((p) => Math.abs(far(p, [PLAZA.x, PLAZA.z]) - R) < 0.1);
  const rims = kept.map((_, i) => i).filter((i) => isRim[i]).sort((i, j) => Math.atan2(kept[i]![1] - PLAZA.z, kept[i]![0] - PLAZA.x) - Math.atan2(kept[j]![1] - PLAZA.z, kept[j]![0] - PLAZA.x));
  rims.forEach((i, n) => rims.forEach((j, m) => {
    if (m <= n) return;
    const next = m === n + 1 || (n === 0 && m === rims.length - 1);
    const d = far(kept[i]!, kept[j]!);
    if (costing.grass(kept[i]!, kept[j]!)) always.push({ a: i, b: j, cost: d });
    else if (next) always.push({ a: i, b: j, cost: 2 * R * Math.asin(Math.min(1, d / 2 / R)) });
  }));
  for (const [u, v] of ringOf) always.push({ a: to.get(u)!, b: to.get(v)!, cost: roundRing(spots[u]!, spots[v]!) });
  // To the nearest junction in sight each way, of eight.
  const cuts = new Set<string>();
  for (let i = P; i < N; i += 1) {
    const way = new Map<number, { j: number; d: number }[]>();
    for (let j = P; j < N; j += 1) { const d = far(kept[i]!, kept[j]!); if (j === i || d >= CUT || d < 2 || (isRim[i] && isRim[j])) continue; const o = Math.round((Math.atan2(kept[j]![1] - kept[i]![1], kept[j]![0] - kept[i]![0]) * 4) / Math.PI) & 7; way.set(o, [...(way.get(o) ?? []), { j, d }]); }
    for (const list of way.values()) { const to = list.sort((u, v) => u.d - v.d).slice(0, 3).find(({ j }) => costing.grass(kept[i]!, kept[j]!)); if (to) cuts.add(`${Math.min(i, to.j)},${Math.max(i, to.j)}`); }
  }
  for (const k of cuts) { const [i, j] = k.split(',').map(Number) as [number, number]; always.push({ a: i, b: j, cost: far(kept[i]!, kept[j]!) * GRASS }); }
  const lawn = new Float64Array(P * N).fill(Infinity);
  for (let p = 0; p < P; p += 1) for (let i = 0; i < N; i += 1) { if (i === p) { lawn[p * N + i] = 0; continue; } const d = costing.toPlace(p, kept[i]!); if (i < P || d < OFF) lawn[p * N + i] = d * GRASS; }
  // The two ways must cost the same, or a walk and the walk back would differ.
  for (let p = 0; p < P; p += 1) for (let q = 0; q < p; q += 1) lawn[p * N + q] = lawn[q * N + p] = Math.min(lawn[p * N + q]!, lawn[q * N + p]!);
  // Thin wedges.
  const wedges: number[][] = edges.map(() => []);
  const at2: number[][] = kept.map(() => []);
  edges.forEach((_, i) => { at2[a[i]!]!.push(i); at2[b[i]!]!.push(i); });
  const out = (i: number, k: number): Spot => { const l = edges[i]!.line; const [p, q] = a[i] === k ? [l[0]!, l[1]!] : [l[l.length - 1]!, l[l.length - 2]!]; const d = far(p, q) || 1; return [(q[0] - p[0]) / d, (q[1] - p[1]) / d]; };
  at2.forEach((list, k) => { for (const i of list) for (const j of list) if (i !== j) { const [u, v] = [out(i, k), out(j, k)]; if (u[0] * v[0] + u[1] * v[1] > Math.cos((29 * Math.PI) / 180)) wedges[i]!.push(j); } });
  const laidOut = { spots: kept, places: P, a, b, long: Float64Array.from(edges, (e) => lengthOf(e.line)), lay: Float64Array.from(edges, (e) => paid(e.line)), lines: edges.map((e) => e.line), always, lawn, wedges };
  const lone = costing.places.filter((_, i) => at2[i]!.length === 0);
  const reach = new Set([0]);
  const inPlazaRing = new Map<number, number[]>();
  for (const i of rims) inPlazaRing.set(i, rims);
  const round = [...ringKnots].map((k) => to.get(k)!);
  for (const i of round) inPlazaRing.set(i, round);
  for (const k of reach) { for (const i of at2[k]!) { reach.add(a[i]!); reach.add(b[i]!); } for (const r of inPlazaRing.get(k) ?? []) reach.add(r); }
  say(`${edges.length} candidate stretches between ${N} junctions and places (${gridCount} pieces of the grid of doors, ${lines.length} other lines), ${always.length} cuts over grass; ${lone.length ? `no candidate reaches ${lone.map((p) => p.id).join(', ')}` : 'every place has one'}; ${costing.places.filter((_, i) => !reach.has(i)).map((p) => p.id).join(', ') || 'none'} cut off from the gate`);
  return { ...laidOut, alone: costing.places.filter((_, i) => at2[i]!.length === 0 || !reach.has(i)) };
}

/** The same numbers every time. */
export function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const WEDGE_COSTS = 250;

/** Scores sets of paved stretches, changing only the walks a change can touch. */
export class Scorer {
  readonly graph: Graph;
  readonly pathCost: number;
  readonly paved: Uint8Array;
  readonly E: number;
  private readonly N: number;
  private readonly P: number;
  private readonly first: Int32Array;
  private readonly arcTo: Int32Array;
  private readonly arcEdge: Int32Array;
  private readonly arcLong: Float64Array;
  private readonly lawnNear: Int32Array[];
  readonly dist: Float64Array;
  private readonly back: Int32Array;
  private readonly sum: Float64Array;
  private readonly heapN: Int32Array;
  private readonly heapAt: Int32Array;
  private lay = 0;
  wedges = 0;
  scores = 0;
  constructor(graph: Graph, pathCost: number) {
    this.graph = graph;
    this.pathCost = pathCost;
    this.E = graph.a.length;
    this.N = graph.spots.length;
    this.P = graph.places;
    this.paved = new Uint8Array(this.E);
    const arcs: [number, number, number][][] = graph.spots.map(() => []);
    for (let e = 0; e < this.E; e += 1) { arcs[graph.a[e]!]!.push([graph.b[e]!, e, graph.long[e]!]); arcs[graph.b[e]!]!.push([graph.a[e]!, e, graph.long[e]!]); }
    for (const { a, b, cost } of graph.always) { arcs[a]!.push([b, -1, cost]); arcs[b]!.push([a, -1, cost]); }
    this.first = new Int32Array(this.N + 1);
    arcs.forEach((l, i) => { this.first[i + 1] = this.first[i]! + l.length; });
    const flat = arcs.flat();
    this.arcTo = Int32Array.from(flat, (x) => x[0]);
    this.arcEdge = Int32Array.from(flat, (x) => x[1]);
    this.arcLong = Float64Array.from(flat, (x) => x[2]);
    this.lawnNear = Array.from({ length: this.P }, (_, p) => Int32Array.from(graph.spots.map((_s, i) => i).filter((i) => i !== p && graph.lawn[p * this.N + i]! < Infinity)));
    this.dist = new Float64Array(this.P * this.N);
    this.hold = new Float64Array(this.N);
    const starts = new Map<string, number[]>();
    for (let u = 0; u < this.N; u += 1) for (let k = this.first[u]!; k < this.first[u + 1]!; k += 1) { const key = `${u},${this.arcTo[k]},${this.arcEdge[k]},${this.arcLong[k]}`; starts.set(key, [...(starts.get(key) ?? []), k]); }
    this.twin = new Int32Array(flat.length);
    for (let u = 0; u < this.N; u += 1) for (let k = this.first[u]!; k < this.first[u + 1]!; k += 1) this.twin[k] = starts.get(`${this.arcTo[k]},${u},${this.arcEdge[k]},${this.arcLong[k]}`)![0]!;
    this.back = new Int32Array(this.P * this.N);
    this.sum = new Float64Array(this.P);
    this.heapN = new Int32Array(this.N);
    this.heapAt = new Int32Array(this.N);
    this.all();
  }
  private readonly lost: number[] = [];
  private readonly hold: Float64Array;
  /** The same way the other way. */
  private readonly twin: Int32Array;
  private arcOf(p: number, e: number): number { for (let k = this.first[p]!; k < this.first[p + 1]!; k += 1) if (this.arcEdge[k] === e) return k; return -1; }
  /** Her ways from place `s`: all of them, or only what turning these stretches over changes. */
  private search(s: number, change: readonly number[] | null = null): void {
    const { N, P, heapN, heapAt, first, arcTo, arcEdge, arcLong, paved } = this;
    const { lawn } = this.graph;
    const d = this.dist.subarray(s * N, (s + 1) * N);
    const back = this.back.subarray(s * N, (s + 1) * N);
    heapAt.fill(-1);
    let size = 0;
    const up = (i0: number, node: number): void => {
      let i = i0;
      const c = d[node]!;
      while (i > 0) { const u = (i - 1) >> 1; const m = heapN[u]!; if (d[m]! <= c) break; heapN[i] = m; heapAt[m] = i; i = u; }
      heapN[i] = node; heapAt[node] = i;
    };
    const put = (node: number): void => { if (heapAt[node]! < 0) { up(size, node); size += 1; } else up(heapAt[node]!, node); };
    if (change === null) {
      d.fill(Infinity);
      back.fill(-1);
      d[s] = 0;
      put(s);
      for (const i of this.lawnNear[s]!) { d[i] = lawn[s * N + i]!; put(i); }
    } else {
      // What she reached by way of a stretch now unpaved is reached afresh, from what has not changed round it.
      const lost = this.lost;
      lost.length = 0;
      for (const e of change) if (!paved[e]) for (const k of [this.graph.a[e]!, this.graph.b[e]!]) { const q = back[k]!; if (q >= 0 && arcEdge[q] === e && d[k]! < Infinity) { d[k] = Infinity; lost.push(k); } }
      for (let n = 0; n < lost.length; n += 1) { const u = lost[n]!; for (let k = first[u]!; k < first[u + 1]!; k += 1) { const m = arcTo[k]!; if (back[m] === k && d[m]! < Infinity) { d[m] = Infinity; lost.push(m); } } }
      for (const u of lost) back[u] = -1;
      for (const u of lost) {
        let best = u === s ? 0 : lawn[s * N + u]!;
        let by = -1;
        for (let k = first[u]!; k < first[u + 1]!; k += 1) { const m = arcTo[k]!; if (d[m] === Infinity) continue; const e = arcEdge[k]!; const c = d[m]! + (e < 0 || paved[e] ? arcLong[k]! : arcLong[k]! * GRASS); if (c < best) { best = c; by = this.twin[k]!; } }
        this.hold[u] = best; back[u] = by;
      }
      for (const u of lost) if (this.hold[u]! < Infinity) { d[u] = this.hold[u]!; }
      for (const u of lost) if (d[u]! < Infinity) put(u);
      for (const e of change) if (paved[e]) for (const [p, q] of [[this.graph.a[e]!, this.graph.b[e]!], [this.graph.b[e]!, this.graph.a[e]!]] as const) {
        const c = d[p]! + this.graph.long[e]!;
        if (c < d[q]! - 1e-9) { d[q] = c; back[q] = this.arcOf(p, e); put(q); }
      }
    }
    while (size > 0) {
      const node = heapN[0]!;
      size -= 1;
      heapAt[node] = -2;
      if (size > 0) {
        const m = heapN[size]!;
        const c = d[m]!;
        let i = 0;
        for (;;) { let k = 2 * i + 1; if (k >= size) break; if (k + 1 < size && d[heapN[k + 1]!]! < d[heapN[k]!]!) k += 1; if (d[heapN[k]!]! >= c) break; heapN[i] = heapN[k]!; heapAt[heapN[i]!] = i; i = k; }
        heapN[i] = m; heapAt[m] = i;
      }
      const at = d[node]!;
      for (let k = first[node]!; k < first[node + 1]!; k += 1) {
        const e = arcEdge[k]!;
        const c = at + (e < 0 || paved[e] ? arcLong[k]! : arcLong[k]! * GRASS);
        const m = arcTo[k]!;
        if (c < d[m]! - 1e-9) { d[m] = c; back[m] = k; put(m); }
      }
    }
    let sum = 0;
    for (let t = s + 1; t < P; t += 1) {
      let best = d[t]!;
      const near = this.lawnNear[t]!;
      for (let n = 0; n < near.length; n += 1) { const i = near[n]!; const c = d[i]! + lawn[t * N + i]!; if (c < best) best = c; }
      sum += best;
    }
    this.sum[s] = sum;
  }
  private all(): void { for (let s = 0; s < this.P; s += 1) this.search(s); }
  /** Seconds in all: laying and walking. */
  get total(): number { let w = 0; for (let s = 0; s < this.P; s += 1) w += this.sum[s]!; return this.pathCost * this.lay + w / SPEED; }
  get rank(): number { return this.total + this.wedges * WEDGE_COSTS; }
  get metres(): number { let n = 0; for (let e = 0; e < this.E; e += 1) if (this.paved[e]) n += this.graph.long[e]!; return n; }
  set(paved: ArrayLike<number>): void {
    this.lay = 0;
    this.wedges = 0;
    for (let e = 0; e < this.E; e += 1) { this.paved[e] = paved[e]! ? 1 : 0; if (paved[e]) this.lay += this.graph.lay[e]!; }
    for (let e = 0; e < this.E; e += 1) if (this.paved[e]) for (const f of this.graph.wedges[e]!) if (f < e && this.paved[f]) this.wedges += 1;
    this.all();
  }
  private readonly saved: { s: number; d: Float64Array; back: Int32Array; sum: number }[] = [];
  private savedLay = 0;
  private savedWedges = 0;
  private flipped: number[] = [];
  /** Turns these stretches over, paved or not; `undo` puts them back. */
  flip(edges: readonly number[]): void {
    const { N, graph, paved, dist } = this;
    this.scores += 1;
    this.saved.length = 0;
    this.savedLay = this.lay;
    this.savedWedges = this.wedges;
    this.flipped = [...edges];
    const hit: number[] = [];
    for (let s = 0; s < this.P; s += 1) {
      for (const e of edges) {
        const [da, db] = [dist[s * N + graph.a[e]!]!, dist[s * N + graph.b[e]!]!];
        // A stretch matters to her walks only if it makes one end nearer, paved, than it is now; or is on one.
        const gap = Math.abs(da - db);
        const [ka, kb] = [this.back[s * N + graph.a[e]!]!, this.back[s * N + graph.b[e]!]!];
        if (paved[e] ? (ka >= 0 && this.arcEdge[ka] === e) || (kb >= 0 && this.arcEdge[kb] === e) : gap > graph.long[e]! + 1e-6) { hit.push(s); break; }
      }
    }
    for (const e of edges) {
      const on = paved[e] ? 0 : 1;
      this.lay += on ? graph.lay[e]! : -graph.lay[e]!;
      for (const f of graph.wedges[e]!) if (paved[f]) this.wedges += on ? 1 : -1;
      paved[e] = on;
    }
    for (const s of hit) {
      this.saved.push({ s, d: dist.slice(s * N, (s + 1) * N), back: this.back.slice(s * N, (s + 1) * N), sum: this.sum[s]! });
      this.search(s, edges);
    }
  }
  undo(): void {
    for (const { s, d, back, sum } of this.saved) { this.dist.set(d, s * this.N); this.back.set(back, s * this.N); this.sum[s] = sum; }
    for (const e of this.flipped) this.paved[e] = this.paved[e] ? 0 : 1;
    this.lay = this.savedLay;
    this.wedges = this.savedWedges;
  }
  /** The stretches of her way from one place to a spot. */
  way(s: number, to: number): number[] {
    const out: number[] = [];
    for (let i = to; i !== s; ) { const k = this.back[s * this.N + i]!; if (k < 0) break; if (this.arcEdge[k]! >= 0) out.push(this.arcEdge[k]!); const e = this.arcEdge[k]!; i = e >= 0 ? (this.graph.a[e] === i ? this.graph.b[e]! : this.graph.a[e]!) : this.from(k, i); }
    return out;
  }
  private from(k: number, i: number): number { let lo = 0; for (lo = 0; lo < this.N; lo += 1) if (this.first[lo]! <= k && k < this.first[lo + 1]!) break; return lo === i ? i : lo; }
  /** The stretches at each junction. */
  at(): number[][] { const out: number[][] = this.graph.spots.map(() => []); for (let e = 0; e < this.E; e += 1) { out[this.graph.a[e]!]!.push(e); out[this.graph.b[e]!]!.push(e); } return out; }
}

export interface Found { readonly name: string; readonly paved: Uint8Array; readonly total: number; readonly rank: number }

/** Annealing from one start, then plain descent. */
export function anneal(scorer: Scorer, name: string, start: ArrayLike<number>, seed: number, tries: number, say: (s: string) => void): Found {
  const { graph, E } = scorer;
  const roll = dice(seed);
  const pick = (n: number): number => Math.floor(roll() * n);
  const at = scorer.at();
  scorer.set(start);
  let now = scorer.rank;
  const first = scorer.total;
  let best = { rank: now, total: scorer.total, paved: scorer.paved.slice() };
  /** A whole unbranched way: on from a stretch until paths meet. */
  const branch = (e0: number): number[] => {
    const out = new Set([e0]);
    for (const from of [graph.a[e0]!, graph.b[e0]!]) {
      let k = from;
      for (;;) {
        if (k < graph.places) break;
        const on = at[k]!.filter((e) => scorer.paved[e] && !out.has(e));
        if (on.length !== 1) break;
        out.add(on[0]!);
        k = graph.a[on[0]!] === k ? graph.b[on[0]!]! : graph.a[on[0]!]!;
      }
    }
    return [...out];
  };
  const pavedOnes = (): number[] => { const out: number[] = []; for (let e = 0; e < E; e += 1) if (scorer.paved[e]) out.push(e); return out; };
  /** The unpaved stretches of the cheapest way to lay and walk between two spots. */
  const wayOver = (s: number, t: number, worth: number): number[] => {
    const N = graph.spots.length;
    const d = new Float64Array(N).fill(Infinity);
    const by = new Int32Array(N).fill(-1);
    const shut = new Uint8Array(N);
    d[s] = 0;
    const heap: number[] = [s];
    const cost: number[] = [0];
    const put = (node: number): void => { const c = d[node]!; let i = heap.length; while (i > 0) { const q = (i - 1) >> 1; if (cost[q]! <= c) break; heap[i] = heap[q]!; cost[i] = cost[q]!; i = q; } heap[i] = node; cost[i] = c; };
    while (heap.length > 0) {
      const u = heap[0]!;
      const [ln, lc] = [heap.pop()!, cost.pop()!];
      if (heap.length > 0) { let i = 0; for (;;) { let q = 2 * i + 1; if (q >= heap.length) break; if (q + 1 < heap.length && cost[q + 1]! < cost[q]!) q += 1; if (cost[q]! >= lc) break; heap[i] = heap[q]!; cost[i] = cost[q]!; i = q; } heap[i] = ln; cost[i] = lc; }
      if (shut[u]) continue;
      if (u === t) break;
      shut[u] = 1;
      const c = d[u]!;
      for (const e of at[u]!) { const v = graph.a[e] === u ? graph.b[e]! : graph.a[e]!; const n = c + graph.long[e]! + (scorer.paved[e] ? 0 : graph.lay[e]! * worth); if (n < d[v]!) { d[v] = n; by[v] = e; put(v); } }
      for (const r of rim.get(u) ?? []) if (c + r.cost < d[r.to]!) { d[r.to] = c + r.cost; by[r.to] = -2 - u; put(r.to); }
    }
    const out: number[] = [];
    for (let i = t; i !== s && by[i] !== -1; ) { const e = by[i]!; if (e <= -2) { i = -2 - e; continue; } if (!scorer.paved[e]) out.push(e); i = graph.a[e] === i ? graph.b[e]! : graph.a[e]!; }
    return out;
  };
  const rim = new Map<number, { to: number; cost: number }[]>();
  for (const { a, b, cost } of graph.always) if (cost < far(graph.spots[a]!, graph.spots[b]!) * 2) { rim.set(a, [...(rim.get(a) ?? []), { to: b, cost }]); rim.set(b, [...(rim.get(b) ?? []), { to: a, cost }]); }
  // A change for the worse by a hundredth is taken now and then to begin with; by a ten-thousandth, at the end.
  const HOT = scorer.total * 0.01;
  const COLD = scorer.total * 0.0001;
  for (let n = 0; n < tries; n += 1) {
    const heat = HOT * (COLD / HOT) ** (n / tries);
    const r = roll();
    let change: number[];
    if (r < 0.3) {
      // One more, mostly where paths are.
      let e = pick(E);
      if (roll() < 0.85) { const on = pavedOnes(); if (on.length) { const o = on[pick(on.length)]!; const k = roll() < 0.5 ? graph.a[o]! : graph.b[o]!; e = at[k]![pick(at[k]!.length)]!; } }
      change = [e];
    } else if (r < 0.48) { const on = pavedOnes(); if (!on.length) continue; change = [on[pick(on.length)]!]; } else if (r < 0.7) {
      // One for another beside it.
      const on = pavedOnes();
      if (!on.length) continue;
      const o = on[pick(on.length)]!;
      const gone = roll() < 0.5 ? branch(o) : [o];
      const ends = [graph.a[o]!, graph.b[o]!];
      const k = ends[pick(2)]!;
      for (const e of gone) scorer.paved[e] = 0;
      const to = roll() < 0.5 ? (graph.a[gone[gone.length - 1]!] ?? k) : pick(graph.places);
      const more = wayOver(k, to, 0.5 + roll() * 3);
      for (const e of gone) scorer.paved[e] = 1;
      const g = new Set(gone);
      change = [...gone.filter((e) => !more.includes(e)), ...more.filter((e) => !g.has(e))];
    } else if (r < 0.85) {
      const s = pick(graph.places);
      const t = roll() < 0.7 ? pick(graph.places) : pick(graph.spots.length);
      if (s === t) continue;
      change = wayOver(s, t, 0.3 + roll() * 4);
    } else { const on = pavedOnes(); if (!on.length) continue; change = branch(on[pick(on.length)]!); }
    if (change.length === 0) continue;
    scorer.flip(change);
    const next = scorer.rank;
    if (next <= now || roll() < Math.exp((now - next) / heat)) {
      now = next;
      if (now < best.rank - 1e-6) best = { rank: now, total: scorer.total, paved: scorer.paved.slice() };
    } else scorer.undo();
  }
  // Plain descent: every stretch over, every branch off, every way in, until nothing helps.
  scorer.set(best.paved);
  now = scorer.rank;
  if (Math.abs(now - best.rank) > 0.01) throw new Error(`the quick score is wrong: ${best.rank} for ${now}`);
  const annealed = scorer.total;
  const scored = scorer.scores;
  const better = (change: readonly number[]): boolean => {
    if (change.length === 0) return false;
    scorer.flip(change);
    if (scorer.rank < now - 1e-6) { now = scorer.rank; return true; }
    scorer.undo();
    return false;
  };
  for (let again = true; again; ) {
    again = false;
    for (let e = 0; e < E; e += 1) if (better([e])) again = true;
    for (const e of pavedOnes()) if (scorer.paved[e] && better(branch(e))) again = true;
    for (const o of pavedOnes()) {
      if (!scorer.paved[o]) continue;
      // Off one stretch or branch and on to the best way round without it.
      for (const gone of [[o], branch(o)]) {
        const g = new Set(gone);
        const ends = new Map<number, number>();
        for (const e of gone) for (const k of [graph.a[e]!, graph.b[e]!]) ends.set(k, (ends.get(k) ?? 0) + 1);
        const [s, t] = [...ends].filter(([, n]) => n === 1).map(([k]) => k);
        if (s === undefined || t === undefined) continue;
        let done = false;
        for (const worth of [0.5, 1.5, 4]) {
          for (const e of gone) scorer.paved[e] = 0;
          const more = wayOver(s, t, worth);
          for (const e of gone) scorer.paved[e] = 1;
          if (better([...gone.filter((e) => !more.includes(e)), ...more.filter((e) => !g.has(e))])) { again = done = true; break; }
        }
        if (done) break;
      }
    }
    for (let s = 0; s < graph.places; s += 1) for (let t = s + 1; t < graph.places; t += 1) for (const worth of [0.5, 2]) if (better(wayOver(s, t, worth))) again = true;
  }
  best = { rank: now, total: scorer.total, paved: scorer.paved.slice() };
  say(`  ${name}: ${first.toFixed(0)} to ${annealed.toFixed(0)}, then ${best.total.toFixed(0)} by descent (${scorer.scores - scored} scores), ${scorer.metres.toFixed(0)} m, ${scorer.wedges} wedges`);
  return { name, paved: best.paved, total: best.total, rank: best.rank };
}

/**
 * **A total no choice of these stretches can beat.** Each pair of places is given
 * a share of every stretch's laying cost to pay in walking, no more in all than
 * laying it costs; each pair's cheapest way at those prices, added up, is then
 * less than any set of paths can cost. The shares are improved step by step.
 */
export function lowerBound(graph: Graph, pathCost: number, paved: Uint8Array, upper: number, steps: number, say: (s: string) => void): number {
  const { a, b, long, lay, always, lawn, places: P } = graph;
  const N = graph.spots.length;
  const E = a.length;
  const K = (P * (P - 1)) / 2;
  // In metres of paving walked, as the walks are.
  const F = Float64Array.from(lay, (l) => l * pathCost * SPEED);
  const top = upper * SPEED;
  const arcs: [number, number, number][][] = graph.spots.map(() => []);
  for (let e = 0; e < E; e += 1) { arcs[a[e]!]!.push([b[e]!, e, long[e]!]); arcs[b[e]!]!.push([a[e]!, e, long[e]!]); }
  for (const g of always) { arcs[g.a]!.push([g.b, -1, g.cost]); arcs[g.b]!.push([g.a, -1, g.cost]); }
  const first = new Int32Array(N + 1);
  arcs.forEach((l, i) => { first[i + 1] = first[i]! + l.length; });
  const flat = arcs.flat();
  const arcTo = Int32Array.from(flat, (x) => x[0]);
  const arcEdge = Int32Array.from(flat, (x) => x[1]);
  const arcLong = Float64Array.from(flat, (x) => x[2]);
  const from = new Int32Array(flat.length);
  for (let i = 0; i < N; i += 1) from.fill(i, first[i], first[i + 1]);
  const nears = Array.from({ length: P }, (_, p) => Int32Array.from(graph.spots.map((_s, i) => i).filter((i) => i !== p && lawn[p * N + i]! < Infinity)));
  const w = new Float32Array(K * E);
  const use = new Uint8Array(K * E);
  const d = new Float64Array(N);
  const back = new Int32Array(N);
  const heapN = new Int32Array(N);
  const heapAt = new Int32Array(N);
  const walk = (k: number, s: number, t: number, on: Uint8Array | null): number => {
    d.fill(Infinity); back.fill(-1); heapAt.fill(-1);
    let size = 0;
    const up = (i0: number, node: number): void => { let i = i0; const c = d[node]!; while (i > 0) { const u = (i - 1) >> 1; const m = heapN[u]!; if (d[m]! <= c) break; heapN[i] = m; heapAt[m] = i; i = u; } heapN[i] = node; heapAt[node] = i; };
    d[s] = 0; up(0, s); size = 1;
    let most = lawn[s * N + t]!;
    let last = -1;
    for (const i of nears[s]!) { const c = lawn[s * N + i]!; if (c < most) { d[i] = c; up(size, i); size += 1; } }
    while (size > 0) {
      const node = heapN[0]!;
      if (d[node]! >= most) break;
      size -= 1; heapAt[node] = -2;
      if (size > 0) { const m = heapN[size]!; const c = d[m]!; let i = 0; for (;;) { let q = 2 * i + 1; if (q >= size) break; if (q + 1 < size && d[heapN[q + 1]!]! < d[heapN[q]!]!) q += 1; if (d[heapN[q]!]! >= c) break; heapN[i] = heapN[q]!; heapAt[heapN[i]!] = i; i = q; } heapN[i] = m; heapAt[m] = i; }
      const at = d[node]!;
      const end = node === t ? 0 : lawn[t * N + node]!;
      if (at + end < most) { most = at + end; last = node; }
      if (node === t) break;
      for (let q = first[node]!; q < first[node + 1]!; q += 1) {
        const e = arcEdge[q]!;
        const l = arcLong[q]!;
        const c = at + (e < 0 ? l : on ? (on[e] ? l : l * GRASS) : Math.min(l * GRASS, l + w[k * E + e]!));
        const m = arcTo[q]!;
        if (c < d[m]! - 1e-9 && c < most) { d[m] = c; back[m] = q; if (heapAt[m] === -1) { up(size, m); size += 1; } else up(heapAt[m]!, m); }
      }
    }
    for (let i = last; i >= 0 && i !== s; ) { const q = back[i]!; if (q < 0) break; const e = arcEdge[q]!; if (e >= 0 && (on ? on[e] : w[k * E + e]! < (GRASS - 1) * long[e]!)) use[k * E + e] = 1; i = from[q]!; }
    return most;
  };
  const pairs: [number, number][] = [];
  for (let s = 0; s < P; s += 1) for (let t = s + 1; t < P; t += 1) pairs.push([s, t]);
  // To begin: who walks a path in the best set found shares its cost.
  pairs.forEach(([s, t], k) => walk(k, s, t, paved));
  const column = new Float64Array(K);
  for (let e = 0; e < E; e += 1) { let n = 0; for (let k = 0; k < K; k += 1) n += use[k * E + e]!; for (let k = 0; k < K; k += 1) w[k * E + e] = n ? (use[k * E + e] ? F[e]! / n : 0) : F[e]! / K; }
  /** Shares no more than the cost in all, none below nothing: the nearest such to these. */
  const share = (e: number): void => {
    const cap = (GRASS - 1) * long[e]!;
    let sum = 0;
    for (let k = 0; k < K; k += 1) { const v = Math.min(cap, Math.max(0, w[k * E + e]!)); column[k] = v; sum += v; }
    if (sum > F[e]!) {
      let [lo, hi] = [0, cap];
      for (let i = 0; i < 30; i += 1) { const mid = (lo + hi) / 2; let n = 0; for (let k = 0; k < K; k += 1) if (column[k]! > mid) n += column[k]! - mid; if (n > F[e]!) lo = mid; else hi = mid; }
      for (let k = 0; k < K; k += 1) column[k] = Math.max(0, column[k]! - hi);
    }
    for (let k = 0; k < K; k += 1) w[k * E + e] = column[k]!;
  };
  for (let e = 0; e < E; e += 1) share(e);
  let best = 0;
  let pace = 1;
  let since = 0;
  const ahead = new Float32Array(K * E);
  let bestW = w.slice();
  for (let n = 0; n < steps; n += 1) {
    use.fill(0);
    let total = 0;
    pairs.forEach(([s, t], k) => { total += walk(k, s, t, null); });
    if (total > best) { if (total > best * 1.0002) since = 0; best = total; bestW.set(w); } else since += 1;
    if (since > 12) { pace /= 2; since = 0; w.set(bestW); ahead.fill(0); if (pace < 0.004) break; continue; }
    // A step along who used what, leaning on the steps before.
    let size = 0;
    for (let i = 0; i < ahead.length; i += 1) { const g = use[i]! + 0.7 * ahead[i]!; ahead[i] = g; size += g * g; }
    const step = (pace * (top - total)) / (size || 1);
    for (let i = 0; i < w.length; i += 1) if (ahead[i]! > 0.001) w[i] = w[i]! + step * ahead[i]!;
    for (let e = 0; e < E; e += 1) share(e);
    if (n % 100 === 0) say(`  bound after ${n}: ${(best / SPEED).toFixed(0)}`);
  }
  return best / SPEED;
}

/** The chosen stretches as a net of knots, for tidying. */
export function netFrom(costing: Costing, graph: Graph, paved: Uint8Array): Net {
  const knots = [...costing.fixed];
  const links: { a: number; b: number; old: boolean }[] = [];
  const P = costing.places.length;
  const by = new Map<string, number>();
  costing.fixed.forEach((k, i) => { if (i < P || i >= P + RIM) by.set(k.at.map((v) => v.toFixed(2)).join(), i); });
  const knot = (p: Spot): number => {
    const key = p.map((v) => v.toFixed(2)).join();
    let i = by.get(key);
    if (i === undefined) by.set(key, (i = knots.push({ at: p, stays: false }) - 1));
    return i;
  };
  graph.lines.forEach((line, e) => { if (paved[e]) for (let i = 1; i < line.length; i += 1) links.push({ a: knot(line[i - 1]!), b: knot(line[i]!), old: false }); });
  // A bend that is no bend goes.
  for (let again = true; again; ) {
    again = false;
    for (let k = costing.fixed.length; k < knots.length; k += 1) {
      const mine = links.filter((l) => l.a === k || l.b === k);
      if (mine.length !== 2 || onRing(knots[k]!.at)) continue;
      const [p, q] = mine.map((l) => (l.a === k ? l.b : l.a)) as [number, number];
      const [u, v, m] = [knots[p]!.at, knots[q]!.at, knots[k]!.at];
      if (p === q || far(u, m) + far(m, v) - far(u, v) > 0.002) continue;
      for (const l of mine) links.splice(links.indexOf(l), 1);
      links.push({ a: p, b: q, old: false });
      again = true;
    }
  }
  return { knots, links };
}

/** The stretches a set of lines runs along, for a start. */
export function along2(graph: Graph, lines: readonly (readonly Spot[])[], within: number): Uint8Array {
  const out = new Uint8Array(graph.a.length);
  const on = (p: Spot): boolean => lines.some((l) => l.some((q, i) => { if (!i) return false; const o = l[i - 1]!; const d = far(o, q) || 1; const t = Math.max(0, Math.min(1, ((p[0] - o[0]) * (q[0] - o[0]) + (p[1] - o[1]) * (q[1] - o[1])) / (d * d))); return Math.hypot(p[0] - o[0] - (q[0] - o[0]) * t, p[1] - o[1] - (q[1] - o[1]) * t) < within; }));
  graph.lines.forEach((line, e) => {
    const pts: Spot[] = [];
    for (let i = 1; i < line.length; i += 1) for (const t of [0.1, 0.5, 0.9]) pts.push([line[i - 1]![0] + (line[i]![0] - line[i - 1]![0]) * t, line[i - 1]![1] + (line[i]![1] - line[i - 1]![1]) * t]);
    if (pts.every(on)) out[e] = 1;
  });
  return out;
}

/** Every choice of a small graph, against the search: a check of both. */
export function smallCase(graph: Graph, pathCost: number, say: (s: string) => void): void {
  // Six places, and the stretches the cheapest ways between them use, at most fifteen.
  const whole = new Scorer(graph, pathCost);
  const count = new Map<number, number>();
  const near = [...Array(graph.places).keys()].sort((i, j) => far(graph.spots[i]!, [0, 0]) - far(graph.spots[j]!, [0, 0])).slice(0, 6);
  for (const s of near) for (const t of near) if (s < t) for (const e of whole.way(s, t)) count.set(e, (count.get(e) ?? 0) + 1);
  whole.set(new Uint8Array(graph.a.length).fill(1));
  for (const s of near) for (const t of near) if (s < t) for (const e of whole.way(s, t)) count.set(e, (count.get(e) ?? 0) + 1);
  const edges = [...count].sort((x, y) => y[1] - x[1] || x[0] - y[0]).slice(0, 15).map(([e]) => e);
  const ids = [...near];
  for (const e of edges) for (const k of [graph.a[e]!, graph.b[e]!]) if (!ids.includes(k)) ids.push(k);
  const N = graph.spots.length;
  const M = ids.length;
  const lawn = new Float64Array(6 * M);
  for (let p = 0; p < 6; p += 1) for (let i = 0; i < M; i += 1) lawn[p * M + i] = near[p]! === ids[i]! ? 0 : graph.lawn[near[p]! * N + ids[i]!]!;
  const small: Graph = {
    spots: ids.map((i) => graph.spots[i]!), places: 6, a: Int32Array.from(edges, (e) => ids.indexOf(graph.a[e]!)), b: Int32Array.from(edges, (e) => ids.indexOf(graph.b[e]!)),
    long: Float64Array.from(edges, (e) => graph.long[e]!), lay: Float64Array.from(edges, (e) => graph.lay[e]!), lines: edges.map((e) => graph.lines[e]!),
    always: graph.always.filter((g) => ids.includes(g.a) && ids.includes(g.b)).map((g) => ({ a: ids.indexOf(g.a), b: ids.indexOf(g.b), cost: g.cost })), lawn, wedges: edges.map(() => []), alone: [],
  };
  for (const cost of [pathCost, pathCost / 8, pathCost / 30]) {
    const S = new Scorer(small, cost);
    let best = Infinity;
    let worst = 0;
    const set = new Uint8Array(edges.length);
    const fresh = new Scorer(small, cost);
    for (let n = 0; n < 1 << edges.length; n += 1) {
      for (let i = 0; i < edges.length; i += 1) set[i] = (n >> i) & 1;
      fresh.set(set);
      best = Math.min(best, fresh.total);
      // And the quick way of changing one at a time must say the same.
      if (n % 37 === 0) { S.flip([...set].flatMap((v, i) => (v !== S.paved[i] ? [i] : []))); worst = Math.max(worst, Math.abs(S.total - fresh.total)); }
    }
    const found = anneal(new Scorer(small, cost), 'small', new Uint8Array(edges.length), 1, 3000, () => {});
    const bound = lowerBound(small, cost, found.paved, found.total, 800, () => {});
    say(`small case, 6 places, ${edges.length} stretches, path ${cost.toFixed(2)} a metre: best of all ${1 << edges.length} is ${best.toFixed(2)}, the search finds ${found.total.toFixed(2)} (${[...found.paved].filter(Boolean).length} paved), the bound is ${bound.toFixed(2)}, and the quick score is off by ${worst.toExponential(1)} at most`);
  }
}
