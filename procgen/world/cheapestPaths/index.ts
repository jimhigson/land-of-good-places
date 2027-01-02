/**
 * **How every park's paths are made: whatever costs least in all.**
 *
 * Jim, 1 January 2027: "The aim is for maximum efficiency - ie compromise
 * between number of paths and walk time. Both having a tunable cost", and of the
 * seven layouts he was shown, "I prefer '2, mild' - let's make that the rule and
 * add it to procgen so all future parks are built that way".
 *
 *   {@link PATH_COST} x metres of path (up to {@link DIAGONAL_COST} times that, on
 *   the diagonal) + the seconds everybody takes from every place to every other
 *
 * with grass counted at what a walker counts it (`WALKER_PRICES.grass`). It is a
 * fixed-charge network design problem. The steps: everybody walks over bare
 * ground, easier where others walk, until the worn lines settle (`walks.ts`);
 * those, a grid of the doors and the diagonals across it are every stretch worth
 * thinking about, and annealing from three starts chooses which to lay
 * (`network.ts`); the best is tidied by small changes, each kept only if the
 * total drops (`cost.ts`).
 *
 * The two circles round the fountain are always there ("reserve the two circles
 * around the fountain as non-removable fixtures"), and so are the last steps to
 * each door, counter and platform (`arrivals.ts`). The railway is crossed by its
 * bridges alone, and every one of them is kept, with a path on from both its ends
 * ("we want to keep the bridges"). No clock decides anything: the same seed is the same park.
 */
import { MAIN_LOOP_WIDTH } from '../../../src/core/constants';
import { RING_RADIUS } from '../../../src/world/parkLayout';
import { PLAZA, type PathEdge, type PathGraph, type RouteDefinition } from '../../../src/world/paths';
import { arrivals } from './arrivals';
import { Costing, LEAST, LOOSE_COSTS, USUAL, improve, layingCosts, netOf, pathsOf, paysAt, widthFor, type Costs, type Net } from './cost';
import { bridges, groundFor, type Refused } from './ground';
import { along, far, lengthOf, lineOf, straightened, type Spot } from './lines';
import { chooseLawns } from './lawns';
import { Scorer, along2, anneal, candidates, netFrom, withBridges } from './network';
import { hotLines, settle } from './walks';

/** What a metre of path costs, in seconds of somebody's walking. */
export const PATH_COST = 2;
/** What a path at 45 degrees costs, to one along x or z: a mild preference, "not banning diagonal, but discouraging them". */
export const DIAGONAL_COST = 1.6;
/** What a park's paths are judged by. */
export const COSTS: Costs = { pathCost: PATH_COST, diagonalCost: DIAGONAL_COST, longWalks: 2, busy: 20, narrow: 0.35, junction: 60 };
/** The heat, in walks, at which grass is half way to being as easy to walk on as paving. */
const PULL = 40;
/** Changes tried from each start, and in tidying. */
const TRIES = 10_000;
const TIDY_TRIES = 20_000;
/** …and where only a spot has been shut since the last time. */
const AGAIN_TRIES = 2_500;

const RING_POINTS = 32;
function ringRoad(): RouteDefinition {
  const points = Array.from({ length: RING_POINTS }, (_, i): Spot => {
    const a = (i * 2 * Math.PI) / RING_POINTS;
    return [PLAZA.x + Math.cos(a) * RING_RADIUS, PLAZA.z + Math.sin(a) * RING_RADIUS];
  });
  return { name: 'main-loop', width: MAIN_LOOP_WIDTH, closed: true, points };
}

export interface CheapestPaths { readonly net: Net; readonly graph: PathGraph; readonly total: number; readonly metres: number; readonly seconds: number }

let chosen: Net | null = null;
/** The paths somebody has chosen for this park off a map: the search begins at them, and only betters them. */
export function beginAt(net: Net): void { chosen = net; }
export const begunAt = (): Net | null => chosen;

/**
 * The park's paths, or the place no path reaches. Yields between its steps.
 * `before`: what was chosen last time, where only a spot has been shut since:
 * what of it still has room is where the small changes start.
 */
export function* cheapestPaths(refused: readonly Refused[], before: Net | null = null, say: (s: string) => void = () => {}, costs: Costs = COSTS): Generator<number, CheapestPaths | { readonly unreached: string; readonly x: number; readonly z: number }, void> {
  let step = 0;
  const ring = ringRoad();
  const lawns = chooseLawns();
  say(`lawns: ${lawns.map((l) => `${l.id} (${l.x}, ${l.z}) ${l.radius.toFixed(1)} m`).join(', ') || 'none'}`);
  const { nodes, places, fixed } = arrivals(lawns);
  const crossings = bridges();
  const ground = groundFor(places, lawns, refused);
  yield (step += 1);
  const costing = new Costing(ground, places, crossings, costs);
  let start: Net;
  if (before) start = { ...before, links: before.links.filter((l) => far(before.knots[l.a]!.at, before.knots[l.b]!.at) < 0.5 || costing.fits(before, l.a, l.b)) };
  else {
    const heat = settle(ground, PULL, costs.diagonalCost, say);
    yield (step += 1);
    const hot = ([[heat.last, 6], [heat.last, 20], [heat.first, 25]] as const)
      .flatMap(([of, cut]) => hotLines(ground, of, cut, places))
      .filter((line) => lengthOf(line) > 8)
      .map((line) => straightened(line, 0.3));
    const graph = candidates(costing, hot, say);
    const alone = graph.alone[0];
    if (alone) return { unreached: alone.id, x: alone.x, z: alone.z };
    yield (step += 1);
    const scorer = new Scorer(graph, costs);
    const E = graph.a.length;
    const starts: [string, Uint8Array][] = [
      ['nothing', new Uint8Array(E)],
      ['everything', new Uint8Array(E).fill(1)],
      ['the heat', along2(graph, hotLines(ground, heat.last, paysAt(layingCosts(costs)), places), 2)],
    ];
    let chosen: ReturnType<typeof anneal> | null = null;
    for (const [i, [name, set]] of starts.entries()) {
      const found = anneal(scorer, name, withBridges(graph, set), 101 + i, TRIES, say);
      if (!chosen || found.rank < chosen.rank) chosen = found;
      yield (step += 1);
    }
    start = netFrom(costing, graph, chosen!.paved);
  }
  const { best } = improve(costing, start, before ? AGAIN_TRIES : TIDY_TRIES, say);
  if (best.loose > 0) {
    const [lost] = costing.cutOff(best.net);
    if (lost) return { unreached: lost.id, x: lost.x, z: lost.z };
    const i = [...costing.crossing].findIndex((bridge) => !best.net.links.some(({ a, b }) => `${Math.min(a, b)},${Math.max(a, b)}` === bridge) || costing.looseEnds(best.net, bridge).length > 0);
    const [x, z] = crossings[i]!.route.points[1]!;
    return { unreached: `bridge-${i}`, x, z };
  }
  const laid = pathsOf(costing, best, (line, walks) => {
    // As wide as is best for who walks it, in steps of 20 cm, or as there is room for.
    for (let width = Math.round(widthFor(walks, costs) * 5) / 5; width > LEAST; width -= 0.2) {
      const more = Math.max(0, width - USUAL) / 2;
      const fits = line.every((p, i) => {
        if (i === 0) return true;
        const o = line[i - 1]!;
        const long = far(o, p) || 1;
        const [nx, nz] = [(-(p[1] - o[1]) / long) * more, ((p[0] - o[0]) / long) * more];
        return along([o, p], 0.5).every(([x, z]) => ground.wide(x, z) && (more === 0 || (ground.wide(x + nx, z + nz) && ground.wide(x - nx, z - nz))));
      });
      if (fits) return Math.round(width * 10) / 10;
    }
    return LEAST;
  });
  // One that ends on the plaza is how the plaza is reached.
  const named = laid.map((edge): PathEdge => {
    const line = lineOf(edge.route);
    const inside = (p: Spot): boolean => far(p, [PLAZA.x, PLAZA.z]) < PLAZA.radius;
    if (inside(line[line.length - 1]!)) return { ...edge, to: 'plaza' };
    // Laid outwards from the plaza, it is turned round: a path's last point is where it leads.
    if (inside(line[0]!)) return { ...edge, to: 'plaza', route: { ...edge.route, points: [...edge.route.points].reverse() } };
    // One that ends where a ride puts her down, or at a lawn, is that place's own.
    const [a, b] = [line[0]!, line[line.length - 1]!].map((p) => nodes.find((n) => (n.kind === 'exit' || n.kind === 'lawn') && far(p, [n.x, n.z]) < 0.3)?.id);
    if (a && !b) return { ...edge, to: a, route: { ...edge.route, points: [...edge.route.points].reverse() } };
    return { ...edge, from: a ?? 'ring', to: b ?? 'ring' };
  });
  const edges: PathEdge[] = [{ from: 'ring', to: 'ring', paved: true, route: ring }, ...fixed, ...named];
  return { net: best.net, graph: { nodes, edges, ring }, total: best.total, metres: best.metres, seconds: best.seconds };
}

/**
 * What the walks between every place would take more, in seconds, with each of a
 * park's chosen paths taken up, less what laying it costs: below nothing, and it
 * is not worth having. `useless` is the same of a path laid for the asking where
 * nobody needs one, for a control; null if there was nowhere to lay it.
 */
export function worthOfPaths(graph: PathGraph): { readonly paths: readonly { readonly name: string; readonly worth: number; readonly metres: number }[]; readonly useless: number | null } {
  const places = [...arrivals([]).places, ...graph.nodes.filter(({ kind }) => kind === 'lawn').map(({ id, x, z }) => ({ id, x, z }))];
  const costing = new Costing(groundFor(places, [], []), places, bridges(), COSTS);
  const chosen = graph.edges.filter(({ paved, route }) => paved && /^path-\d+$/.test(route.name)).map(({ route }) => ({ name: route.name, line: route.points.map(([x, z]): Spot => [x, z]) }));
  // A bridge's own way on is worth the bridge.
  const total = (lines: readonly (readonly Spot[])[]): number => { const s = costing.score(netOf(costing, lines, true, 0.6, () => {})); return s.total + s.loose * LOOSE_COSTS; };
  const all = chosen.map(({ line }) => line);
  const now = total(all);
  const paths = chosen.map(({ name, line }, i) => ({ name, worth: total(all.filter((_, k) => k !== i)) - now, metres: lengthOf(line) }));
  // Ten metres off the side of the longest path, to nowhere.
  const longest = [...all].sort((a, b) => lengthOf(b) - lengthOf(a))[0];
  if (!longest) return { paths, useless: null };
  const [[ax, az], [bx, bz]] = [longest[0]!, longest[1]!];
  const long = far([ax, az], [bx, bz]);
  const off: Spot = [ax - ((bz - az) / long) * 10, az + ((bx - ax) / long) * 10];
  return { paths, useless: now - total([...all, [[ax, az], off]]) };
}
