/**
 * **The set of paths that costs least** (Jim, 1 Jan 2027: "maximum efficiency,
 * i.e. compromise between number of paths and walk time").
 *
 *   total = material + congestion + walking, where
 *   material   = pathCost x metres of path x its direction x its width / 2.6, a narrow one for less (`narrow`)
 *   congestion = walks along it x metres / its width, by `busy`
 *   junctions  = `junction` for every spot where paths meet
 *   walking    = over every pair of places, seconds ^ longWalks, a minute counting as a minute
 *
 * A long walk costs more than its share, so nowhere is left far from everywhere
 * (Jim, 1 Jan 2027). A path is as wide as makes material and congestion least
 * together: by the square root of who walks it, so main ways come out wide and
 * branches narrow, and one wide path is cheaper than two narrow ones beside it.
 *
 * Its direction: 1 along x or z, `diagonalCost` at 45 degrees, rising smoothly between.
 * Paths are lines between knots. Small changes are tried (take one up, lay one,
 * move a knot, join two that leave one place side by side) and each is kept only
 * if the total drops, until none does.
 */
import { NPC_WALK_SPEED } from '../../../src/entities/npc/NpcCharacter';
import { MAX_LEVEL_GAP, NAV_CELL, WALKER_PRICES } from '../../../src/world/NavGrid';
import { PLAZA, type PathEdge } from '../../../src/world/paths';
import { steepestAlong } from '../../../src/world/gentleGround';
import { RING_RADIUS } from '../../../src/world/parkLayout';
import { far, journeys, lengthOf, lineOf, pathOf, wantsPath, type Place, type Spot } from './lines';
import { searchFrom, type Ground } from './walks';

/** Nobody is slower on grass: they dislike it, and a metre of it counts as this many of paving, as it does when they choose their way. */
export const GRASS = WALKER_PRICES.grass;
export const SPEED = NPC_WALK_SPEED;
/** Walks at which a path across grass pays: what the heat is cut at to start with. */
export const paysAt = (pathCost: number): number => (pathCost * SPEED) / (GRASS - 1);

/** What a metre of path costs for the way it runs, to one along x or z. It climbs steeply off the axis, so a line nearly true is put true. */
export const slant = (a: Spot, b: Spot, diagonalCost: number): number => {
  const d2 = (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
  return d2 < 1e-6 ? 1 : 1 + ((diagonalCost - 1) * 2 * Math.abs((a[0] - b[0]) * (a[1] - b[1]))) / d2;
};
/** Two paths leaving a junction at less than this are a thin wedge: what each counts against a set while they are chosen (not in its total). */
const WEDGE = Math.cos((29 * Math.PI) / 180);
const WEDGE_COSTS = 250;

/** A piece shorter than this between two bends or junctions looks like a mistake: what each counts against a set while it is chosen (not in its total). */
const SCRAP = 4;
const SCRAP_COSTS = 40;
/**
 * Lawn there must be between two paths' edges, metres. Any nearer, or overlapping, and they are a junction, whether or not
 * they are joined there (Jim, 2 January 2027: "any two paths that overlap or even pass very close should be considered a junction").
 */
const TOUCHING = 0.5;
const crosses = (a: Spot, b: Spot, c: Spot, d: Spot): boolean => {
  const side = (p: Spot, q: Spot, o: Spot): number => (q[0] - p[0]) * (o[1] - p[1]) - (q[1] - p[1]) * (o[0] - p[0]);
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
};
const offLine = (p: Spot, a: Spot, b: Spot): number => {
  const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz); // flat-ok: a map of the park
};

/** What a layout is judged by. */
export interface Costs {
  /** A metre of path of the usual width, in seconds of walking. */
  readonly pathCost: number;
  /** How much dearer a metre is at 45 degrees. */
  readonly diagonalCost: number;
  /** The power of a walk's time: 1 counts every second alike, 2 makes a walk twice as long cost four times as much. */
  readonly longWalks: number;
  /** Walks along a path, of all there are, for which the usual width is best. Fewer: wider paths. */
  readonly busy: number;
  /** What a metre of the narrowest path's material costs, to one of the usual width: by its width alone it is `LEAST / USUAL`. */
  readonly narrow: number;
  /** What each junction costs, in seconds: short paths side by side make two apiece, a long one round the edge no more than that. */
  readonly junction: number;
}
/** The usual width, and the least and the most a path may have: two children pass on the least. */
export const USUAL = 2.6;
export const LEAST = 2;
export const MOST = 5;
/** The walk that costs just its own seconds, whatever the power. */
const MINUTE = 60;
/** What a walk of so many metres costs, as metres. */
export const walkCosts = (metres: number, { longWalks }: Costs): number => (longWalks === 1 ? metres : metres * (metres / SPEED / MINUTE) ** (longWalks - 1));
/** How fast material gets cheaper below the usual width: 1 is by the width alone. */
const thinning = ({ narrow }: Costs): number => Math.log(narrow) / Math.log(LEAST / USUAL);
/** What a metre's material costs, to the usual width's: by its width from there up, and down to `narrow` for the narrowest. */
const material = (width: number, costs: Costs): number => (width >= USUAL ? width / USUAL : (width / USUAL) ** thinning(costs));
/** What a metre of a path so wide costs, along x or z: its material, and its walkers in each other's way. */
const atWidth = (width: number, walks: number, direction: number, costs: Costs): number => direction * material(width, costs) + (walks / costs.busy) * (USUAL / width);
/**
 * The width that costs least for so many walks: the better of the best from the usual width up and the best below it,
 * so a path is thinned for as long as that saves more than it costs, before anyone asks whether to take it up.
 */
export const widthFor = (walks: number, costs: Costs): number => {
  const wide = Math.min(MOST, Math.max(USUAL, USUAL * Math.sqrt(walks / costs.busy)));
  const power = thinning(costs);
  const thin = Math.min(USUAL, Math.max(LEAST, USUAL * (walks / costs.busy / power) ** (1 / (power + 1))));
  return atWidth(thin, walks, 1, costs) <= atWidth(wide, walks, 1, costs) ? thin : wide;
};
/** What a metre more of path is taken to cost while who walks it is not known: most of them are narrow. */
export const layingCosts = ({ pathCost, narrow }: Costs): number => pathCost * (1 - LEAST / USUAL + narrow);
/** What a metre of path costs, along x or z, with so many walks along it. */
const metreCosts = (walks: number, direction: number, costs: Costs): number => {
  return costs.pathCost * atWidth(widthFor(walks, costs), walks, direction, costs);
};

/**
 * What a bridge with no path on to one of its ends costs, and three times that for one not walked at all: more than
 * any walk saves, so every bridge is kept (Jim, 1 January 2027: *"we want to keep the bridges"*).
 */
export const LOOSE_COSTS = 5_000;
export const NO_BRIDGE = 3;

const SAMPLE = 5;
/** How far over grass a walker looks for the next paving; to and from a place, as far as she likes. */
const LOOK = 32;
/** The steepest ground a path is laid over before it is levelled for one. */
const STEEPEST = 0.3;
/** What a square beside one with no room counts as, to one with room all round. */
const BY_AN_EDGE = 5;

interface Knot { readonly at: Spot; readonly stays: boolean }
interface Link { readonly a: number; readonly b: number; readonly old: boolean }
/** A set of paths. The places come first, then the plaza's rim, then the ends of the railway crossings; they are always there. */
export interface Net { readonly knots: readonly Knot[]; readonly links: readonly Link[] }
export interface Scored { /** Ends of bridges, and places, no path comes to. */ readonly loose: number; readonly total: number; readonly rank: number; /** Pairs of paths that overlap or nearly do, not joined; and the spots where paths meet. */ readonly touching: number; readonly junctions: number; readonly wedges: number; readonly metres: number; readonly seconds: number; readonly net: Net; readonly flow: readonly number[]; /** Walks over grass: between which two points, and how many. */ readonly lawn: readonly { readonly a: number; readonly b: number; readonly walks: number }[]; readonly points: readonly Spot[]; readonly owner: readonly number[]; readonly dist: Float32Array }

/** Points round the plaza, then round the ring road outside it. Jim, 1 Jan 2027: "reserve the two circles around the fountain as non-removable fixtures". */
const ROUND = 24;
const RING = 32;
export const RIM = ROUND + RING;
export const onRing = (p: Spot): boolean => Math.abs(far(p, [PLAZA.x, PLAZA.z]) - RING_RADIUS) < 0.15;
/** On either circle round the fountain. */
const byFountain = (p: Spot): boolean => onRing(p) || Math.abs(far(p, [PLAZA.x, PLAZA.z]) - PLAZA.radius) < 0.15;
/** Whether this is a junction, with so many of the chosen paths at it: on either circle round the fountain one is enough, as the circle goes on both ways. */
export const meets = (p: Spot, arms: number): boolean => arms >= 3 || (arms >= 1 && byFountain(p));
export const ringPoints = (): Spot[] => Array.from({ length: RING }, (_, i): Spot => [PLAZA.x + Math.cos((i * 2 * Math.PI) / RING) * RING_RADIUS, PLAZA.z + Math.sin((i * 2 * Math.PI) / RING) * RING_RADIUS]);
/** Metres round the ring from one point of it to another. */
export const roundRing = (p: Spot, q: Spot): number => 2 * RING_RADIUS * Math.asin(Math.min(1, far(p, q) / 2 / RING_RADIUS));
export class Costing {
  private readonly open: Float32Array;
  private readonly fields: Float32Array[];
  private readonly slopes = new Map<string, boolean>();
  private readonly ways = new Map<string, Spot[] | null>();
  private roomy: Float32Array | null = null;
  readonly fixed: Knot[];
  readonly crossing = new Set<string>();
  /**
   * The two platforms of each station, across the rails from each other: always joined, as if by a path, and the only
   * way over the rails but the bridges (Jim, 2 January 2027: *"consider the two platforms of a station to be joined by
   * a path already"*).
   */
  readonly platforms: readonly (readonly [number, number])[];
  readonly ground: Ground;
  readonly places: readonly Place[];
  readonly costs: Costs;
  readonly pathCost: number;
  readonly diagonalCost: number;
  readonly pairs: number;
  /** A path may end at the first so many knots, the places and the fountain's round: at any other it is a dead end. */
  readonly mayEnd: number;
  /** Places that stand where a path has no room. */
  private readonly hemmedIn: readonly Spot[];
  constructor(ground: Ground, places: readonly Place[], crossings: readonly PathEdge[], costs: Costs) {
    this.ground = ground;
    this.hemmedIn = places.filter(({ x, z }) => ground.tight[ground.cellOf(x, z)]).map(({ x, z }): Spot => [x, z]);
    this.places = places;
    this.platforms = places.flatMap(({ id }, i) => { const far = places.findIndex((q) => q.id === `${id}-far`); return far >= 0 ? [[i, far] as const] : []; });
    this.costs = costs;
    this.pathCost = costs.pathCost;
    this.diagonalCost = costs.diagonalCost;
    this.pairs = (places.length * (places.length - 1)) / 2;
    const cells = ground.side ** 2;
    // The lowest floor of each square; Infinity where nobody stands.
    this.open = new Float32Array(cells).fill(Infinity);
    for (let n = ground.cell.length - 1; n >= 0; n -= 1) this.open[ground.cell[n]!] = Math.min(this.open[ground.cell[n]!]!, ground.height[n]!);
    const price = new Float32Array(cells).fill(1);
    this.fields = ground.starts.map((from) => {
      const { cost } = searchFrom(ground, price, from, null, 16);
      const out = new Float32Array(cells).fill(Infinity);
      for (let n = 0; n < cost.length; n += 1) out[ground.cell[n]!] = Math.min(out[ground.cell[n]!]!, cost[n]!);
      return out;
    });
    const rim = Array.from({ length: ROUND }, (_, i): Knot => ({ at: [PLAZA.x + Math.cos((i * 2 * Math.PI) / ROUND) * (PLAZA.radius - 1), PLAZA.z + Math.sin((i * 2 * Math.PI) / ROUND) * (PLAZA.radius - 1)], stays: true }));
    rim.push(...ringPoints().map((at): Knot => ({ at, stays: true })));
    this.fixed = [...places.map((p): Knot => ({ at: [p.x, p.z], stays: true })), ...rim];
    this.mayEnd = this.fixed.length;
    for (const edge of crossings) {
      const line = lineOf(edge.route);
      const ends = [line[0]!, line[line.length - 1]!].map((p) => {
        const at = this.fixed.findIndex((k) => far(k.at, p) < 1);
        return at >= 0 ? at : this.fixed.push({ at: p, stays: true }) - 1;
      });
      this.crossing.add(`${Math.min(...ends)},${Math.max(...ends)}`);
    }
  }
  /** Whether she can walk straight from one to the other over whatever is there. */
  grass(a: Spot, b: Spot): boolean {
    const n = Math.ceil(far(a, b) / 0.45);
    let was = Infinity;
    for (let i = 0; i <= n; i += 1) {
      const y = this.open[this.ground.cellOf(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n)]!;
      // A path may end against a counter: her own square there may be shut.
      if (y === Infinity) { if (i < 2 || i > n - 2) continue; return false; }
      if (was !== Infinity && Math.abs(y - was) > MAX_LEVEL_GAP) return false;
      was = y;
    }
    return true;
  }
  private field(i: number, p: Spot): number {
    const c = this.ground.cellOf(p[0], p[1]);
    let best = Infinity;
    for (const d of [0, 1, -1, this.ground.side, -this.ground.side]) best = Math.min(best, this.fields[i]![c + d]! + (d ? NAV_CELL : 0));
    return best;
  }
  /** Whether a path fits from one knot to another. */
  fits(net: Net, a: number, b: number): boolean {
    if (this.crossing.has(`${Math.min(a, b)},${Math.max(a, b)}`)) return true;
    return this.room(net.knots[a]!.at, net.knots[b]!.at);
  }
  room(p: Spot, q: Spot): boolean {
    const long = far(p, q);
    if (long < 0.5) return false;
    // A line a few degrees off x or z is a fault.
    const [least, most] = [Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1])].sort((a, b) => a - b) as [number, number];
    if (this.diagonalCost > 1 && long > 4 && least > 0.03 && least < most * 0.2) return false;
    const n = Math.ceil(long / 0.5);
    let beside = 0;
    for (let i = 0; i <= n; i += 1) {
      const at: Spot = [p[0] + ((q[0] - p[0]) * i) / n, p[1] + ((q[1] - p[1]) * i) / n];
      const c = this.ground.cellOf(at[0], at[1]);
      // Over the ring or on to it, not along beside it.
      if (Math.abs(far(at, [PLAZA.x, PLAZA.z]) - RING_RADIUS) < 2.6 && (beside += 1) > 14) return false;
      if (far(at, [PLAZA.x, PLAZA.z]) < PLAZA.radius) { if (this.open[c] === Infinity) return false; continue; }
      // Where a place itself has no room round it paving still goes up to it; at a crossing it joins the crossing's own.
      if (this.hemmedIn.some((k) => far(k, at) < 2.5)) continue;
      if (this.open[c] !== Infinity && this.fixed.some((k, j) => j >= this.places.length + RIM && far(k.at, at) < 2.5)) continue;
      if (this.open[c] === Infinity || this.ground.tight[c]) return false;
    }
    const key = [...p, ...q].map((v) => v.toFixed(1)).join();
    let ok = this.slopes.get(key);
    if (ok === undefined) this.slopes.set(key, (ok = steepestAlong([p, q]).grade <= STEEPEST));
    return ok;
  }
  /** Straight there, round one corner, and round two. */
  waysBetween(u: Spot, v: Spot): Spot[][] {
    const [dx, dz] = [Math.abs(u[0] - v[0]), Math.abs(u[1] - v[1])];
    const out: Spot[][] = [[u, v]];
    if (Math.min(dx, dz) < 0.3 || this.diagonalCost === 1) return out;
    out.push([u, [v[0], u[1]], v], [u, [u[0], v[1]], v]);
    if (Math.min(dx, dz) > 4) for (const t of [0.5, 0.25, 0.75]) {
      const [x, z] = [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t];
      out.push([u, [x, u[1]], [x, v[1]], v], [u, [u[0], z], [v[0], z], v]);
    }
    return out;
  }
  fitsAlong(way: readonly Spot[]): boolean {
    if (way.length === 2) {
      const [a, b] = way.map((p) => this.fixed.findIndex((k) => far(k.at, p) < 0.01)) as [number, number];
      if (a >= 0 && b >= 0 && this.isCrossing(a, b)) return true;
    }
    return way.every((p, i) => i === 0 || far(way[i - 1]!, p) < 0.5 || this.room(way[i - 1]!, p));
  }
  /** The shortest way with room for a path, pulled straight between its bends; null if there is none, or it goes too far round. */
  bent(p: Spot, q: Spot): Spot[] | null {
    const id = [...p, ...q].map((v) => v.toFixed(0)).join();
    let way = this.ways.get(id);
    if (way !== undefined) return way;
    way = null;
    const { ground } = this;
    if (!this.roomy) {
      this.roomy = new Float32Array(ground.side ** 2).fill(1);
      for (let c = 0; c < this.roomy.length; c += 1) {
        const at = ground.at(c);
        const near = this.fixed.some((k, j) => (j < this.places.length || j >= this.places.length + RIM) && far(k.at, at) < 2.5);
        if (ground.tight[c] && !near) this.roomy[c] = 1e6;
      }
      // Hugging an edge, a line cuts its corners: a square beside one is gone over only where there is no other way.
      const shut = this.roomy.map((price) => (price > 1 ? 1 : 0));
      const { side } = ground;
      for (let c = side + 1; c < shut.length - side - 1; c += 1) {
        if (!shut[c] && [1, -1, side, -side, side + 1, side - 1, 1 - side, -side - 1].some((d) => shut[c + d])) this.roomy[c] = BY_AN_EDGE;
      }
    }
    const nodeAt = (at: Spot): number => {
      let best = -1;
      let off = 2;
      const c = ground.cellOf(at[0], at[1]);
      for (let dz = -3; dz <= 3; dz += 1) for (let dx = -3; dx <= 3; dx += 1) { const k = c + dz * ground.side + dx; const d = far(ground.at(k), at); if (ground.first[k]! < ground.first[k + 1]! && d < off) { off = d; best = ground.first[k + 1]! - 1; } }
      return best;
    };
    const [a, b] = [nodeAt(p), nodeAt(q)];
    if (a >= 0 && b >= 0) {
      const { cost, back } = searchFrom(ground, this.roomy, a, [b], 16);
      if (cost[b]! < far(p, q) * 1.8 + 6) {
        const line: Spot[] = [q];
        for (let k = back[b]!; k >= 0 && k !== a; k = back[k]!) line.unshift(ground.at(ground.cell[k]!));
        line.unshift(p);
        const out: Spot[] = [p];
        for (let i = 0; i < line.length - 1; ) {
          let j = line.length - 1;
          while (j > i + 1 && !this.room(line[i]!, line[j]!)) j -= 1;
          out.push(line[j]!);
          i = j;
        }
        // A step of the search may still be too tight for a path: then there is no way.
        if (this.fitsAlong(out)) way = out;
      }
    }
    this.ways.set(id, way);
    return way;
  }
  bare(): Net { return { knots: this.fixed, links: [] }; }

  isCrossing(a: number, b: number): boolean { return this.crossing.has(`${Math.min(a, b)},${Math.max(a, b)}`); }
  /** The ends of this bridge that no paving joins to a place or the fountain's round, but over the bridge itself. */
  looseEnds(net: Net, bridge: string): number[] {
    const beside = net.knots.map(() => [] as number[]);
    for (const { a, b } of net.links) if (`${Math.min(a, b)},${Math.max(a, b)}` !== bridge) { beside[a]!.push(b); beside[b]!.push(a); }
    return bridge.split(',').map(Number).filter((end) => {
      const seen = new Set([end]);
      for (const k of seen) { if (k < this.mayEnd || onRing(net.knots[k]!.at)) return false; for (const m of beside[k]!) seen.add(m); }
      return true;
    });
  }
  private looseOf(net: Net): number {
    const there = new Set(net.links.map(({ a, b }) => `${Math.min(a, b)},${Math.max(a, b)}`));
    let n = 0;
    for (const bridge of this.crossing) n += there.has(bridge) ? this.looseEnds(net, bridge).length : NO_BRIDGE;
    return n + this.cutOff(net).length;
  }
  /** The places no paving joins to the fountain's: a path to one from nowhere is none. */
  cutOff(net: Net): Place[] {
    const beside = net.knots.map(() => [] as number[]);
    for (const { a, b } of net.links) { beside[a]!.push(b); beside[b]!.push(a); }
    const joined = new Set(net.knots.flatMap(({ at }, k) => (beside[k]!.length > 0 && byFountain(at) ? [k] : [])));
    const across = new Map(this.platforms.flatMap(([i, j]) => [[i, j], [j, i]] as const));
    for (const k of joined) { for (const m of beside[k]!) joined.add(m); if (across.has(k)) joined.add(across.get(k)!); }
    // A platform has a path of its own to somewhere all the same.
    const leads = (k: number): boolean => {
      const seen = new Set([k]);
      for (const m of seen) { if (m !== k && (m < this.mayEnd || onRing(net.knots[m]!.at))) return true; for (const n of beside[m]!) seen.add(n); }
      return false;
    };
    return this.places.filter((place, k) => wantsPath(place) && (!joined.has(k) || (across.has(k) && !leads(k))));
  }
  /** Pairs of links that overlap or pass very close, at their widths, where they are not joined. */
  private touchingOf(net: Net, flow: readonly number[]): number {
    const lines = net.links.flatMap(({ a, b }, i) => {
      if (this.isCrossing(a, b)) return [];
      const [p, q] = [net.knots[a]!.at, net.knots[b]!.at];
      const half = (widthFor(flow[i]!, this.costs) + TOUCHING) / 2;
      return [{ a, b, p, q, half, x0: Math.min(p[0], q[0]) - half, x1: Math.max(p[0], q[0]) + half, z0: Math.min(p[1], q[1]) - half, z1: Math.max(p[1], q[1]) + half }];
    });
    // Two that leave either end of a stretch this short are at one junction already.
    const close = new Set(net.links.filter(({ a, b }) => far(net.knots[a]!.at, net.knots[b]!.at) < MOST).flatMap(({ a, b }) => [`${a},${b}`, `${b},${a}`]));
    let n = 0;
    for (let i = 0; i < lines.length; i += 1) for (let j = i + 1; j < lines.length; j += 1) {
      const [u, v] = [lines[i]!, lines[j]!];
      if (u.x0 > v.x1 || v.x0 > u.x1 || u.z0 > v.z1 || v.z0 > u.z1 || u.a === v.a || u.a === v.b || u.b === v.a || u.b === v.b) continue;
      const reach = u.half + v.half;
      if (!crosses(u.p, u.q, v.p, v.q)) {
        if (Math.min(offLine(u.p, v.p, v.q), offLine(u.q, v.p, v.q), offLine(v.p, u.p, u.q), offLine(v.q, u.p, u.q)) >= reach) continue;
        if (close.has(`${u.a},${v.a}`) || close.has(`${u.a},${v.b}`) || close.has(`${u.b},${v.a}`) || close.has(`${u.b},${v.b}`)) continue;
      }
      n += 1;
    }
    return n;
  }
  /** How many spots paths meet at: two a few steps apart along a path are one. */
  private junctionsOf(net: Net, arms: readonly number[]): number {
    const one = net.knots.map((_, k) => k);
    const head = (k: number): number => { while (one[k] !== k) k = one[k]!; return k; };
    const at = net.knots.map((knot, k) => meets(knot.at, arms[k]!));
    for (const { a, b } of net.links) if (at[a] && at[b] && far(net.knots[a]!.at, net.knots[b]!.at) < SCRAP) one[head(a)] = head(b);
    return at.filter((meet, k) => meet && one[k] === k).length;
  }
  private wedgesOf(net: Net): number {
    const ways = net.knots.map(() => [] as Spot[]);
    for (const { a, b } of net.links) {
      const [p, q] = [net.knots[a]!.at, net.knots[b]!.at];
      const d = far(p, q) || 1;
      ways[a]!.push([(q[0] - p[0]) / d, (q[1] - p[1]) / d]);
      ways[b]!.push([(p[0] - q[0]) / d, (p[1] - q[1]) / d]);
    }
    let n = 0;
    for (const w of ways) for (let i = 0; i < w.length; i += 1) for (let j = i + 1; j < w.length; j += 1) if (w[i]![0] * w[j]![0] + w[i]![1] * w[j]![1] > WEDGE) n += 1;
    return n;
  }

  /** What these paths cost, with everybody walking the way that is cheapest to her. */
  score(net: Net): Scored {
    const points: Spot[] = net.knots.map((k) => k.at);
    // -1: a knot; otherwise the link a point is along.
    const owner: number[] = net.knots.map(() => -1);
    // Every way from a point to a point, each once: who, to whom, how far.
    const [from, to, metresTo]: [number[], number[], number[]] = [[], [], []];
    const join = (a: number, b: number, c: number): void => { from.push(a); to.push(b); metresTo.push(c); };
    let metres = 0;
    net.links.forEach(({ a, b }, l) => {
      const [p, q] = [points[a]!, points[b]!];
      const long = far(p, q);
      metres += long;
      const n = Math.max(1, Math.round(long / SAMPLE));
      let was = a;
      for (let i = 1; i < n; i += 1) {
        const id = points.push([p[0] + ((q[0] - p[0]) * i) / n, p[1] + ((q[1] - p[1]) * i) / n]) - 1;
        owner.push(l);
        join(was, id, long / n);
        was = id;
      }
      join(was, b, long / n);
    });
    for (const [i, j] of this.platforms) join(i, j, far(points[i]!, points[j]!));
    const P = this.places.length;
    const round = net.knots.map((_, i) => i).filter((i) => i >= P && onRing(points[i]!)).sort((i, j) => Math.atan2(points[i]![1] - PLAZA.z, points[i]![0] - PLAZA.x) - Math.atan2(points[j]![1] - PLAZA.z, points[j]![0] - PLAZA.x));
    round.forEach((i, n) => { const j = round[(n + 1) % round.length]!; join(i, j, roundRing(points[i]!, points[j]!)); });
    for (let i = 0; i < ROUND; i += 1) for (const d of [1, 2, 4, 8]) { const [a, b] = [P + i, P + ((i + d) % ROUND)]; if (this.grass(points[a]!, points[b]!)) join(a, b, far(points[a]!, points[b]!)); }
    const N = points.length;
    // Grass between anything in sight, by squares so that only what is near is asked.
    const box = new Map<number, number[]>();
    const boxOf = (p: Spot): number => Math.floor(p[0] / LOOK) * 1000 + Math.floor(p[1] / LOOK);
    for (let i = P; i < N; i += 1) { const k = boxOf(points[i]!); const b = box.get(k); if (b) b.push(i); else box.set(k, [i]); }
    for (let i = P; i < N; i += 1) {
      const k = boxOf(points[i]!);
      for (const dk of [0, 1, -1, 1000, -1000, 1001, 999, -999, -1001]) for (const j of box.get(k + dk) ?? []) {
        if (j <= i || (owner[i]! >= 0 && owner[i] === owner[j])) continue;
        const d = far(points[i]!, points[j]!);
        if (d < LOOK && d > 0.01 && this.grass(points[i]!, points[j]!)) join(i, j, d * GRASS);
      }
    }
    const lawn = new Float32Array(P * N);
    for (let t = 0; t < P; t += 1) for (let j = 0; j < N; j += 1) lawn[t * N + j] = this.toPlace(t, points[j]!) * GRASS;
    // The ways out of each point, side by side.
    const first = new Int32Array(N + 1);
    for (let e = 0; e < from.length; e += 1) { first[from[e]! + 1]! += 1; first[to[e]! + 1]! += 1; }
    for (let i = 0; i < N; i += 1) first[i + 1]! += first[i]!;
    const fill = first.slice(0, N);
    const nextTo = new Int32Array(from.length * 2);
    const nextFar = new Float64Array(from.length * 2);
    for (let e = 0; e < from.length; e += 1) {
      const [a, b, c] = [from[e]!, to[e]!, metresTo[e]!];
      nextTo[fill[a]!] = b; nextFar[fill[a]!] = c; fill[a]! += 1;
      nextTo[fill[b]!] = a; nextFar[fill[b]!] = c; fill[b]! += 1;
    }
    const dist = new Float32Array(P * N).fill(Infinity);
    const use = new Map<number, number>();
    const overLawn = new Map<number, number>();
    const flow = net.links.map(() => 0);
    let cost = 0;
    let walked = 0;
    const back = new Int32Array(N);
    const shut = new Uint8Array(N);
    // The nearest point not yet done is on top; `where` is each point's place in the heap.
    const heap = new Int32Array(N);
    const where = new Int32Array(N);
    for (let s = 0; s < P; s += 1) {
      const d = dist.subarray(s * N, (s + 1) * N);
      shut.fill(0);
      back.fill(-1);
      for (let j = 0; j < N; j += 1) {
        d[j] = lawn[s * N + j]!;
        back[j] = s;
      }
      d[s] = 0;
      let size = N;
      const down = (at: number): void => {
        const node = heap[at]!;
        const c = d[node]!;
        let i = at;
        for (;;) {
          let k = 2 * i + 1;
          if (k >= size) break;
          if (k + 1 < size && d[heap[k + 1]!]! < d[heap[k]!]!) k += 1;
          if (d[heap[k]!]! >= c) break;
          heap[i] = heap[k]!; where[heap[i]!] = i;
          i = k;
        }
        heap[i] = node; where[node] = i;
      };
      const nearer = (node: number, c: number, by: number): void => {
        d[node] = c;
        back[node] = by;
        let i = where[node]!;
        while (i > 0) {
          const up = (i - 1) >> 1;
          if (d[heap[up]!]! <= c) break;
          heap[i] = heap[up]!; where[heap[i]!] = i;
          i = up;
        }
        heap[i] = node; where[node] = i;
      };
      for (let j = 0; j < N; j += 1) { heap[j] = j; where[j] = j; }
      for (let i = (N >> 1) - 1; i >= 0; i -= 1) down(i);
      // Only the places are asked after, but what every point costs is what the next line is chosen by.
      while (size > 0) {
        const u = heap[0]!;
        const best = d[u]!;
        if (best === Infinity) break;
        shut[u] = 1;
        size -= 1;
        if (size > 0) { heap[0] = heap[size]!; where[heap[0]!] = 0; down(0); }
        for (let e = first[u]!; e < first[u + 1]!; e += 1) { const v = nextTo[e]!; const c = best + nextFar[e]!; if (!shut[v] && c < d[v]! - 1e-4) nearer(v, c, u); }
        // Off the paving to any other place, over grass, and from a place she passes to anywhere.
        if (u < P && u !== s) for (let j = 0; j < N; j += 1) { const c = best + lawn[u * N + j]!; if (!shut[j] && c < d[j]! - 1e-4) nearer(j, c, u); }
        if (u >= P) for (let t = 0; t < P; t += 1) if (!shut[t]) { const c = best + lawn[t * N + u]!; if (c < d[t]! - 1e-4) nearer(t, c, u); }
      }
      for (let t = s + 1; t < P; t += 1) {
        const share = journeys(this.places[s]!, this.places[t]!);
        if (share === 0) continue;
        walked += share * d[t]!;
        cost += share * walkCosts(d[t]!, this.costs);
        for (let k = t; k !== s && k >= 0; k = back[k]!) {
          const b = back[k]!;
          const long = b >= 0 ? far(points[k]!, points[b]!) : 0;
          if (long > 0.7 && d[k]! - d[b]! > long * 1.02 + 0.01 && !(onRing(points[k]!) && onRing(points[b]!))) { const way = Math.min(k, b) * N + Math.max(k, b); overLawn.set(way, (overLawn.get(way) ?? 0) + share); }
          const l = owner[k]! >= 0 ? owner[k]! : owner[b]! >= 0 ? owner[b]! : -1; if (l >= 0 && (b >= 0)) use.set(l, (use.get(l) ?? 0) + share); else if (b >= 0) { const e = net.links.findIndex((x) => (x.a === k && x.b === b) || (x.a === b && x.b === k)); if (e >= 0) flow[e] = flow[e]! + share; } }
      }
    }
    // Used points of a link, over how many there are, is walks along it.
    net.links.forEach((l, i) => { const n = Math.max(1, Math.round(far(points[l.a]!, points[l.b]!) / SAMPLE)); flow[i] = Math.max(flow[i]!, (use.get(i) ?? 0) / n); });
    const seconds = walked / SPEED;
    let laid = 0;
    let scraps = 0;
    net.links.forEach(({ a, b }, i) => {
      const [p, q] = [points[a]!, points[b]!];
      const long = far(p, q);
      const crossing = this.isCrossing(a, b);
      laid += long * metreCosts(flow[i]!, crossing ? 1 : slant(p, q, this.diagonalCost), this.costs);
      // One end at least is where the search put it: the last steps to a place are as short as they are.
      if (!crossing && long < SCRAP && Math.max(a, b) >= this.fixed.length && Math.min(a, b) >= P) scraps += 1;
    });
    const arms = net.knots.map(() => 0);
    for (const { a, b } of net.links) { arms[a]! += 1; arms[b]! += 1; }
    const junctions = this.junctionsOf(net, arms);
    const touching = this.touchingOf(net, flow);
    const total = laid + cost / SPEED + (junctions + touching) * this.costs.junction;
    const wedges = this.wedgesOf(net);
    const loose = this.looseOf(net);
    return { total, loose, rank: total + wedges * WEDGE_COSTS + scraps * SCRAP_COSTS + touching * SCRAP_COSTS + loose * LOOSE_COSTS, touching, junctions, wedges, metres, seconds, net, flow, lawn: [...overLawn].map(([way, walks]) => ({ a: Math.floor(way / N), b: way % N, walks })), points, owner, dist };
  }
  /** Metres over open ground from a place. */
  toPlace(t: number, p: Spot): number {
    const g = this.field(t, p);
    const straight = far(p, this.fixed[t]!.at);
    return g < straight * 1.08 ? straight : g;
  }
}

/** Without the knots nothing leads to, and no line twice. */
function neat(net: Net, fixed: number): Net {
  const used = new Set(net.links.flatMap(({ a, b }) => [a, b]));
  const to = new Map<number, number>();
  const knots: Knot[] = [];
  net.knots.forEach((k, i) => { if (i < fixed || used.has(i)) { to.set(i, knots.length); knots.push(k); } });
  const seen = new Set<string>();
  const links: Link[] = [];
  for (const { a, b, old } of net.links) {
    const [p, q] = [to.get(a)!, to.get(b)!];
    const key = `${Math.min(p, q)},${Math.max(p, q)}`;
    if (p === q || seen.has(key)) continue;
    seen.add(key);
    links.push({ a: p, b: q, old });
  }
  return { knots, links };
}

/** A set of lines as a net: knots within `snap` are one. */
export function netOf(costing: Costing, lines: readonly (readonly Spot[])[], old: boolean, snap: number, say: (s: string) => void): Net {
  const knots: Knot[] = [...costing.fixed];
  const links: Link[] = [];
  const knot = (p: Spot): number => {
    let best = -1;
    let off = snap;
    knots.forEach((k, i) => { const d = far(k.at, p); if (d < off) { off = d; best = i; } });
    return best >= 0 ? best : knots.push({ at: p, stays: false }) - 1;
  };
  let no = 0;
  for (const line of lines) {
    const ids = line.map(knot);
    for (let i = 1; i < ids.length; i += 1) {
      if (ids[i] === ids[i - 1]) continue;
      if (old || costing.fits({ knots, links }, ids[i - 1]!, ids[i]!)) links.push({ a: ids[i - 1]!, b: ids[i]!, old });
      else no += 1;
    }
  }
  if (no) say(`  ${no} hot stretches have no room for a path`);
  return neat({ knots, links }, costing.fixed.length);
}

const key = (net: Net): string => net.links.map(({ a, b }) => `${Math.min(a, b)}-${Math.max(a, b)}`).sort().join() + net.knots.map((k) => k.at.map((v) => v.toFixed(1)).join()).join();

interface Candidate { readonly a: number; readonly b: number; readonly gain: number; readonly bends?: readonly Spot[] }

/** How far a dead end may be from a path it is joined on to, metres. */
const DEAD_END_JOINS = 8;

/** Small changes, each kept only if the total drops, until none does, or `most` have been tried. */
export function improve(costing: Costing, start: Net, most: number, say: (s: string) => void): { best: Scored; done: boolean; tried: number } {
  const F = costing.fixed.length;
  let now = costing.score(neat(start, F));
  const from = now.total;
  let tried = 0;
  const late = (): boolean => tried > most;
  /** How much dearer a change may be and still be kept: nothing, but when lines are put true at the end. */
  let give = 0;
  const attempt = (net: Net): boolean => {
    tried += 1;
    const s = costing.score(neat(net, F));
    if (s.rank < now.rank - (1 - give)) { now = s; return true; }
    return false;
  };
  /** A way from the nearest paving to every place that has none. */
  const joinPlaces = (): void => {
    for (const place of costing.cutOff(now.net)) {
      const k = costing.places.indexOf(place);
      const { knots, links } = now.net;
      const used = new Set(links.flatMap((l) => [l.a, l.b]));
      const at = knots[k]!.at;
      for (const to of knots.map((_, i) => i).filter((i) => i !== k && used.has(i)).sort((i, j) => far(knots[i]!.at, at) - far(knots[j]!.at, at)).slice(0, 40)) {
        const way = costing.bent(at, knots[to]!.at);
        if (!way) continue;
        const more = [...knots];
        const ids = [k, ...way.slice(1, -1).map((p) => more.push({ at: p, stays: false }) - 1), to];
        if (attempt({ knots: more, links: [...links, ...ids.slice(1).map((m, i) => ({ a: ids[i]!, b: m, old: false }))] })) break;
      }
    }
  };
  /** Every bridge in, and a way on from each end of it to the nearest paving there is room to reach. */
  const joinBridges = (): void => {
    for (const bridge of costing.crossing) {
      const [a, b] = bridge.split(',').map(Number) as [number, number];
      if (!now.net.links.some((l) => Math.min(l.a, l.b) === a && Math.max(l.a, l.b) === b)) now = costing.score({ ...now.net, links: [...now.net.links, { a, b, old: false }] });
      for (const end of costing.looseEnds(now.net, bridge)) {
        const { knots, links } = now.net;
        const at = knots[end]!.at;
        const used = new Set(links.flatMap((l) => [l.a, l.b]));
        const near = knots.map((_, i) => i).filter((i) => i !== a && i !== b && (used.has(i) || i < costing.mayEnd)).sort((i, j) => far(knots[i]!.at, at) - far(knots[j]!.at, at)).slice(0, 24);
        for (const to of near) {
          const way = costing.bent(at, knots[to]!.at);
          if (!way) continue;
          const more = [...knots];
          const ids = [end, ...way.slice(1, -1).map((p) => more.push({ at: p, stays: false }) - 1), to];
          if (attempt({ knots: more, links: [...links, ...ids.slice(1).map((k, i) => ({ a: ids[i]!, b: k, old: false }))] })) break;
        }
      }
    }
  };
  /** The links a net would have with this line laid, cutting whatever links it starts or ends along. */
  const withLine = (of: Scored, a: number, b: number, bends: readonly Spot[] = []): Net => {
    const knots = [...of.net.knots];
    let links = [...of.net.links];
    const put = (i: number): number => {
      if (of.owner[i] === -1) return i;
      const at = of.points[i]!;
      const id = knots.push({ at, stays: false }) - 1;
      // The link it is along may have been cut already by the other end.
      const k = links.findIndex((l) => { const [p, q] = [knots[l.a]!.at, knots[l.b]!.at]; return Math.abs(far(p, at) + far(at, q) - far(p, q)) < 0.01; });
      if (k >= 0) { const l = links[k]!; links = [...links.slice(0, k), ...links.slice(k + 1), { a: l.a, b: id, old: l.old }, { a: id, b: l.b, old: l.old }]; }
      return id;
    };
    const [p, q] = [put(a), put(b)];
    const ids = [p, ...bends.map((at) => knots.push({ at, stays: false }) - 1), q];
    return { knots, links: [...links, ...ids.slice(1).map((b2, i) => ({ a: ids[i]!, b: b2, old: false }))] };
  };
  /** The lines that look best worth laying, by what every pair would save going along them. */
  const candidates = (of: Scored, most: number): Candidate[] => {
    const P = costing.places.length;
    const N = of.points.length;
    const out: Candidate[] = [];
    for (let a = 0; a < N; a += 1) for (let b = a + 1; b < N; b += 1) {
      const long = far(of.points[a]!, of.points[b]!);
      if (long < 2 || long > 90 || (of.owner[a]! >= 0 && of.owner[a] === of.owner[b])) continue;
      const [u, v] = [of.points[a]!, of.points[b]!];
      // Straight there, or by square legs: longer to walk, cheaper to lay.
      const legs = Math.abs(u[0] - v[0]) + Math.abs(u[1] - v[1]);
      const aslant = long * slant(u, v, costing.diagonalCost);
      let gain = -layingCosts(costing.costs) * Math.min(aslant, legs) * SPEED;
      // Only who is at all nearer one end than the other has anything to gain.
      for (let s = 0; s < P; s += 1) {
        const [sa, sb] = [of.dist[s * N + a]!, of.dist[s * N + b]!];
        const [near, other] = sa < sb ? [sa, b] : [sb, a];
        if (Math.abs(sa - sb) <= long) continue;
        for (let t = s + 1; t < P; t += 1) {
          const was = of.dist[s * N + t]!;
          const now = near + long + of.dist[t * N + other]!;
          if (now < was) gain += journeys(costing.places[s]!, costing.places[t]!) * (walkCosts(was, costing.costs) - walkCosts(now, costing.costs));
        }
      }
      if (gain > 0) out.push({ a, b, gain });
    }
    out.sort((p, q) => q.gain - p.gain);
    const good: Candidate[] = [];
    const none: Candidate[] = [];
    let spots = 0;
    for (const c of out) {
      if (spots >= most || none.length > 40) break;
      const like = (g: Candidate): boolean => far(of.points[g.a]!, of.points[c.a]!) < 4 && far(of.points[g.b]!, of.points[c.b]!) < 4;
      if (good.some(like) || none.some(like)) continue;
      const [u, v] = [of.points[c.a]!, of.points[c.b]!];
      const ways = costing.waysBetween(u, v).filter((way) => costing.fitsAlong(way));
      // No room for any: a way round, for the few most wanted.
      if (ways.length === 0 && none.length < 10) { const way = costing.bent(u, v); if (way) ways.push(way); }
      if (ways.length === 0) { none.push(c); continue; }
      spots += 1;
      for (const way of ways) good.push({ ...c, bends: way.slice(1, -1) });
    }
    return good;
  };
  const addSome = (): boolean => {
    let any = false;
    for (let more = true; more && !late(); ) {
      more = false;
      const all = candidates(now, 8);
      for (let i = 0; i < all.length && !more; ) {
        // Every way between the same two spots, and the best of them.
        const c = all[i]!;
        const of = now;
        for (; i < all.length && all[i]!.a === c.a && all[i]!.b === c.b; i += 1) { tried += 1; const s = costing.score(neat(withLine(of, c.a, c.b, all[i]!.bends), F)); if (s.rank < now.rank - 1) now = s; }
        more = now !== of;
        any ||= more;
      }
    }
    return any;
  };
  const removeSome = (): boolean => {
    let any = false;
    for (let more = true; more && !late(); ) {
      more = false;
      const order = now.net.links.map((l, i) => ({ i, worth: now.flow[i]!, l })).sort((a, b) => a.worth - b.worth);
      for (const { i } of order) {
        if (attempt({ knots: now.net.knots, links: now.net.links.filter((_, k) => k !== i) })) { more = any = true; break; }
      }
    }
    return any;
  };
  const moved = (net: Net, k: number, at: Spot): Net | null => {
    const knots = net.knots.map((old, i) => (i === k ? { at, stays: false } : old));
    const links = net.links.map((l) => (l.a === k || l.b === k ? { ...l, old: false } : l));
    const next = { knots, links };
    return links.every((l) => (l.a !== k && l.b !== k) || costing.fits(next, l.a, l.b)) ? next : null;
  };
  const moveSome = (): boolean => {
    let any = false;
    for (const step of [6, 2.5, 1]) for (let k = F; k < now.net.knots.length && !late(); k += 1) {
      for (let again = true; again && !late(); ) {
        again = false;
        for (let d = 0; d < 8; d += 1) {
          const at = now.net.knots[k]?.at;
          if (!at) break;
          const next = moved(now.net, k, [at[0] + Math.cos((d * Math.PI) / 4) * step, at[1] + Math.sin((d * Math.PI) / 4) * step]);
          const size = now.net.knots.length;
          if (next && attempt(next)) { any = true; again = now.net.knots.length === size; break; }
        }
      }
    }
    return any;
  };
  /** A knot taken out, its neighbours joined; or made one with a neighbour. */
  const mergeSome = (): boolean => {
    let any = false;
    for (let k = F; k < now.net.knots.length && !late(); k += 1) {
      const near = now.net.links.filter((l) => l.a === k || l.b === k).map((l) => (l.a === k ? l.b : l.a));
      const others = now.net.knots.map((o, i) => ({ i, off: far(o.at, now.net.knots[k]!.at) })).filter((o) => o.i !== k && o.off < 12).sort((a, b) => a.off - b.off).slice(0, 5).map((o) => o.i);
      for (const to of new Set([...near, ...others])) {
        const links = now.net.links.map((l) => (l.a === k ? { a: to, b: l.b, old: false } : l.b === k ? { a: l.a, b: to, old: false } : l)).filter((l) => l.a !== l.b);
        const next = { knots: now.net.knots, links };
        if (links.every((l, i) => l === now.net.links[i] || (l.a !== to && l.b !== to) || l.old || costing.fits(next, l.a, l.b)) && attempt(next)) { any = true; break; }
      }
    }
    return any;
  };
  /** Two paths leaving a knot side by side made one for a way. */
  const zipSome = (): boolean => {
    let any = false;
    for (let k = 0; k < now.net.knots.length && !late(); k += 1) {
      let again = true;
      while (again && !late()) {
        again = false;
        const at = now.net.knots[k]?.at;
        if (!at) break;
        const mine = now.net.links.map((l, i) => ({ i, to: l.a === k ? l.b : l.b === k ? l.a : -1 })).filter((l) => l.to >= 0);
        zip: for (let p = 0; p < mine.length; p += 1) for (let q = p + 1; q < mine.length; q += 1) {
          const [u, v] = [now.net.knots[mine[p]!.to]!.at, now.net.knots[mine[q]!.to]!.at];
          const [lu, lv] = [far(at, u), far(at, v)];
          const [du, dv]: [Spot, Spot] = [[(u[0] - at[0]) / lu, (u[1] - at[1]) / lu], [(v[0] - at[0]) / lv, (v[1] - at[1]) / lv]];
          if (du[0] * dv[0] + du[1] * dv[1] < -0.4) continue;
          const mid: Spot = [du[0] + dv[0], du[1] + dv[1]];
          const m = Math.hypot(...mid) || 1;
          for (const t of [0.75, 0.5, 0.25]) {
            const s: Spot = [at[0] + (mid[0] / m) * Math.min(lu, lv) * t, at[1] + (mid[1] / m) * Math.min(lu, lv) * t];
            const knots = [...now.net.knots, { at: s, stays: false }];
            const id = knots.length - 1;
            const links = [...now.net.links.filter((_, i) => i !== mine[p]!.i && i !== mine[q]!.i), { a: k, b: id, old: false }, { a: id, b: mine[p]!.to, old: false }, { a: id, b: mine[q]!.to, old: false }];
            if ([k, mine[p]!.to, mine[q]!.to].every((o) => costing.fits({ knots, links }, id, o)) && attempt({ knots, links })) { any = again = true; break zip; }
          }
        }
      }
    }
    return any;
  };
  /** A slanting link made of square legs, or a knot brought level with what it joins. */
  const squareSome = (): boolean => {
    if (costing.diagonalCost === 1) return false;
    let any = false;
    for (let i = 0; i < now.net.links.length && !late(); i += 1) {
      const l = now.net.links[i]!;
      if (costing.isCrossing(l.a, l.b)) continue;
      const [u, v] = [now.net.knots[l.a]!.at, now.net.knots[l.b]!.at];
      if (slant(u, v, 2) < 1.02) continue;
      const of = now;
      for (const way of costing.waysBetween(u, v).slice(1)) {
        if (!costing.fitsAlong(way)) continue;
        tried += 1;
        const knots = [...of.net.knots];
        const ids = [l.a, ...way.slice(1, -1).map((at) => knots.push({ at, stays: false }) - 1), l.b];
        const s = costing.score(neat({ knots, links: [...of.net.links.filter((_, k) => k !== i), ...ids.slice(1).map((b, k) => ({ a: ids[k]!, b, old: false }))] }, F));
        if (s.rank < now.rank - 1) now = s;
      }
      any ||= now !== of;
    }
    for (let k = F; k < now.net.knots.length && !late(); k += 1) {
      const at = now.net.knots[k]!.at;
      const near = now.net.links.filter((l) => l.a === k || l.b === k).map((l) => now.net.knots[l.a === k ? l.b : l.a]!.at);
      const spots: Spot[] = near.flatMap((p): Spot[] => [[p[0], at[1]], [at[0], p[1]], ...near.filter((q) => q !== p).map((q): Spot => [p[0], q[1]])]).filter((p) => far(p, at) > 0.05 && far(p, at) < 14);
      for (const spot of spots) { const next = moved(now.net, k, spot); if (next && attempt(next)) { any = true; break; } }
    }
    return any;
  };
  /** From every knot, and every place, square on to the paths beside it. */
  const footSome = (): boolean => {
    let any = false;
    for (let k = 0; k < now.net.knots.length && !late(); k += 1) {
      const at = now.net.knots[k]!.at;
      const feet = now.net.links.flatMap((l, i) => {
        if (l.a === k || l.b === k || costing.isCrossing(l.a, l.b)) return [];
        const [p, q] = [now.net.knots[l.a]!.at, now.net.knots[l.b]!.at];
        const long = far(p, q);
        const t = ((at[0] - p[0]) * (q[0] - p[0]) + (at[1] - p[1]) * (q[1] - p[1])) / (long * long);
        const foot: Spot = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
        return t * long > 0.5 && (1 - t) * long > 0.5 && far(foot, at) < 25 && far(foot, at) > 0.6 ? [{ i, l, foot, off: far(foot, at) }] : [];
      }).sort((a, b) => a.off - b.off).slice(0, 3);
      for (const { i, l, foot } of feet) {
        const knots = [...now.net.knots, { at: foot, stays: false }];
        const id = knots.length - 1;
        if (!costing.room(at, foot)) continue;
        if (attempt({ knots, links: [...now.net.links.filter((_, n) => n !== i), { a: l.a, b: id, old: l.old }, { a: id, b: l.b, old: l.old }, { a: k, b: id, old: false }] })) { any = true; break; }
      }
    }
    return any;
  };
  /** A whole straight run along x or z slid sideways, to where it lines up or saves. */
  const slideSome = (): boolean => {
    if (costing.diagonalCost === 1) return false;
    let any = false;
    for (let i = 0; i < now.net.links.length && !late(); i += 1) for (const axis of [0, 1] as const) {
      const l = now.net.links[i];
      if (!l) break;
      const level = (a: number, b: number): boolean => Math.abs(now.net.knots[a]!.at[axis] - now.net.knots[b]!.at[axis]) < 0.05;
      if (!level(l.a, l.b)) continue;
      const run = new Set([l.a, l.b]);
      for (let grew = true; grew; ) { grew = false; for (const m of now.net.links) if (run.has(m.a) !== run.has(m.b) && level(m.a, m.b)) { run.add(m.a); run.add(m.b); grew = true; } }
      const movable = [...run].filter((k) => k >= F);
      if (movable.length === 0) continue;
      const was = now.net.knots[l.a]!.at[axis];
      const beside = now.net.links.filter((m) => run.has(m.a) !== run.has(m.b)).map((m) => now.net.knots[run.has(m.a) ? m.b : m.a]!.at[axis]);
      const held = [...run].filter((k) => k < F).length > 0;
      for (const to of [...new Set([...beside.filter((v) => Math.abs(v - was) < 10), was + 6, was - 6, was + 2.5, was - 2.5, was + 1, was - 1])]) {
        if (Math.abs(to - was) < 0.05 || held) continue;
        const shift = new Set(movable);
        const knots = now.net.knots.map((k, n) => (shift.has(n) ? { at: (axis === 0 ? [to, k.at[1]] : [k.at[0], to]) as Spot, stays: false } : k));
        const links = now.net.links.map((m) => (shift.has(m.a) || shift.has(m.b) ? { ...m, old: false } : m));
        if (links.every((m) => (!shift.has(m.a) && !shift.has(m.b)) || costing.fits({ knots, links }, m.a, m.b)) && attempt({ knots, links })) { any = true; break; }
      }
    }
    return any;
  };
  /** Stuck: take one up, lay the best other, and see. */
  const swapSome = (): boolean => {
    for (let i = 0; i < now.net.links.length && !late(); i += 1) {
      const without = costing.score(neat({ knots: now.net.knots, links: now.net.links.filter((_, k) => k !== i) }, F));
      const gone = now.net.links[i]!;
      const [p, q] = [now.net.knots[gone.a]!.at, now.net.knots[gone.b]!.at];
      for (const c of candidates(without, 2)) {
        const [u, v] = [without.points[c.a]!, without.points[c.b]!];
        if (Math.min(far(u, p) + far(v, q), far(u, q) + far(v, p)) < 1) continue;
        tried += 1;
        const s = costing.score(neat(withLine(without, c.a, c.b, c.bends), F));
        if (s.rank < now.rank - 1) { now = s; return true; }
      }
    }
    return false;
  };
  if (now.loose > 0) { joinBridges(); joinPlaces(); }
  let done = false;
  let pass = 0;
  while (!done && !late()) {
    pass += 1;
    const was = key(now.net);
    const began = now.total;
    addSome();
    footSome();
    removeSome();
    mergeSome();
    zipSome();
    squareSome();
    slideSome();
    moveSome();
    squareSome();
    if (key(now.net) === was && !swapSome()) done = !late();
    // A whole pass for next to nothing: the rest would be the same.
    if (pass > 1 && began - now.total < began * 0.005) done = true;
    say(`  pass ${pass}: total ${now.total.toFixed(0)} s, ${now.metres.toFixed(0)} m of path, ${now.net.links.length} stretches, ${tried} tried`);
  }
  if (costing.diagonalCost > 1) {
    // Anything still a little off x or z is put true, if there is room, even where that costs a few seconds.
    give = now.total * 0.002;
    for (let k = F; k < now.net.knots.length; k += 1) {
      const at = now.net.knots[k]!.at;
      for (const l of now.net.links.filter((m) => m.a === k || m.b === k)) {
        const p = now.net.knots[l.a === k ? l.b : l.a]!.at;
        const [dx, dz] = [Math.abs(p[0] - at[0]), Math.abs(p[1] - at[1])];
        if (Math.min(dx, dz) < 0.02 || Math.min(dx, dz) > Math.max(dx, dz) * 0.18) continue;
        const next = moved(now.net, k, dx < dz ? [p[0], at[1]] : [at[0], p[1]]);
        if (next && attempt(next)) break;
      }
    }
    give = 0;
  }
  // A path that stops short of the next is joined on to it or taken up, whichever is the less.
  for (;;) {
    const { knots, links } = now.net;
    const ways = knots.map(() => 0);
    for (const l of links) { ways[l.a]! += 1; ways[l.b]! += 1; }
    const k = ways.findIndex((n, i) => n === 1 && i >= costing.mayEnd);
    if (k < 0) break;
    const at = knots[k]!.at;
    const mine = links.find((l) => l.a === k || l.b === k)!;
    const next = mine.a === k ? mine.b : mine.a;
    const without = links.filter((l) => l !== mine);
    const nets: Net[] = [{ knots, links: without }];
    for (const l of without) {
      if (costing.isCrossing(l.a, l.b)) continue;
      const [p, q] = [knots[l.a]!.at, knots[l.b]!.at];
      const long = far(p, q);
      if (long < 0.01) continue;
      const t = Math.max(0, Math.min(1, ((at[0] - p[0]) * (q[0] - p[0]) + (at[1] - p[1]) * (q[1] - p[1])) / (long * long)));
      const foot: Spot = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      if (far(foot, at) > DEAD_END_JOINS || !costing.room(at, foot)) continue;
      const end = t * long < 0.5 ? l.a : (1 - t) * long < 0.5 ? l.b : -1;
      // Back to where it came from is no way on.
      if (end === next) continue;
      if (end >= 0) nets.push({ knots, links: [...links, { a: k, b: end, old: false }] });
      else nets.push({ knots: [...knots, { at: foot, stays: false }], links: [...links.filter((m) => m !== l), { a: l.a, b: knots.length, old: l.old }, { a: knots.length, b: l.b, old: l.old }, { a: k, b: knots.length, old: false }] });
    }
    now = nets.map((net) => costing.score(neat(net, F))).reduce((a, b) => (b.rank < a.rank ? b : a));
  }
  if (now.loose > 0) { joinBridges(); joinPlaces(); }
  /**
   * A path along every walk over the grass, where it costs less than it saves (Jim, 2 January 2027, of three short ones
   * it had never been asked about). The best of the ways there is room for, then again with that one laid.
   */
  const paveTheLawn = (): boolean => {
    let any = false;
    for (let more = true; more; ) {
      more = false;
      const of = now;
      for (const { a, b } of [...of.lawn].sort((p, q) => q.walks * far(of.points[q.a]!, of.points[q.b]!) - p.walks * far(of.points[p.a]!, of.points[p.b]!))) {
        const [u, v] = [of.points[a]!, of.points[b]!];
        const ways = costing.waysBetween(u, v).filter((way) => costing.fitsAlong(way));
        const round = ways.length === 0 ? costing.bent(u, v) : null;
        if (round) ways.push(round);
        const best = ways.map((way) => costing.score(neat(withLine(of, a, b, way.slice(1, -1)), F))).reduce((p, q) => (q.rank < p.rank ? q : p), of);
        if (best.rank > of.rank - 1) continue;
        say(`  a path laid along a walk over the grass: ${far(u, v).toFixed(0)} m, ${(of.total - best.total).toFixed(0)} s less in all`);
        now = best;
        more = any = true;
        break;
      }
    }
    return any;
  };
  // Last, every whole path, from junction to junction, must be worth having: the other ways may be nearly as good.
  // (Jim, 2 January 2027: "check that removing each path doesn't save more in materials than it costs in time".)
  const costs = (of: Scored): number => of.total + of.loose * LOOSE_COSTS;
  for (let again = true; again; ) {
    paveTheLawn();
    const without = wholePaths(now.net, F).filter((path) => !path.some((i) => costing.isCrossing(now.net.links[i]!.a, now.net.links[i]!.b)))
      .map((path) => costing.score(neat({ knots: now.net.knots, links: now.net.links.filter((_, i) => !path.includes(i)) }, F)));
    const least = without.reduce((a, b) => (costs(b) < costs(a) ? b : a), now);
    again = costs(least) <= costs(now) - 1 && least.rank < now.rank;
    if (!again) break;
    say(`  a path not worth having is taken up: ${(now.metres - least.metres).toFixed(0)} m, ${(costs(now) - costs(least)).toFixed(0)} s less in all`);
    now = least;
  }
  say(`  ${now.wedges} thin wedges; ${from.toFixed(0)} to ${now.total.toFixed(0)}${done ? ', and nothing tried makes it less' : ', as many as it may try'}`);
  return { best: now, done, tried };
}

/** The links of each path, from one junction, place or fixed point to the next. */
function wholePaths(net: Net, fixed: number): number[][] {
  const at = net.knots.map(() => [] as number[]);
  net.links.forEach((l, i) => { at[l.a]!.push(i); at[l.b]!.push(i); });
  const done = new Set<number>();
  const out: number[][] = [];
  net.links.forEach((_, first) => {
    if (done.has(first)) return;
    const path: number[] = [];
    for (const todo = [first]; todo.length > 0; ) {
      const i = todo.pop()!;
      if (done.has(i)) continue;
      done.add(i);
      path.push(i);
      for (const k of [net.links[i]!.a, net.links[i]!.b]) if (k >= fixed && at[k]!.length === 2) todo.push(...at[k]!);
    }
    out.push(path);
  });
  return out;
}

/** The net as the park's own paths: lines between the knots where more than two meet, each as wide as fits. */
export function pathsOf(costing: Costing, { net, flow }: Scored, width: (line: readonly Spot[], walks: number) => number): PathEdge[] {
  const at = net.knots.map(() => [] as number[]);
  net.links.forEach((l, i) => { at[l.a]!.push(i); at[l.b]!.push(i); });
  const ends = (k: number): boolean => at[k]!.length !== 2 || k < costing.fixed.length;
  const done = new Set<number>();
  const out: PathEdge[] = [];
  const walk = (k0: number, l0: number): void => {
    const line: Spot[] = [net.knots[k0]!.at];
    let [k, l] = [k0, l0];
    let walks = 0;
    for (;;) {
      done.add(l);
      walks = Math.max(walks, flow[l]!);
      const link = net.links[l]!;
      k = link.a === k ? link.b : link.a;
      line.push(net.knots[k]!.at);
      if (ends(k) || k === k0) break;
      l = at[k]!.find((x) => x !== l)!;
      if (done.has(l)) break;
    }
    out.push(pathOf(`path-${out.length}`, line, width(line, walks)));
  };
  net.knots.forEach((_, k) => { if (ends(k)) for (const l of at[k]!) if (!done.has(l)) walk(k, l); });
  net.links.forEach((l, i) => { if (!done.has(i)) walk(l.a, i); });
  return out.filter((e) => lengthOf(lineOf(e.route)) > 0.5);
}
