/**
 * **Writes the maps of the paths the heat makes, as json**, for the page that
 * shows them (`lib/pathHeat.mts`). Writes nothing in the park.
 *
 *   node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/path-maps.mts <out folder> base before A=5:2.5:40 B-5=5:2.5:40 …
 *
 * `name=pathCost:diagonalCost:pull[:seconds]`: a name that starts with A starts from today's paths, any other from bare grass.
 */
import './headless-canvas.mjs';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import type { Collider } from '@dimforge/rapier3d-compat';
import { buildHeadlessPark } from './park-harness.mts';
import { floorViewOf } from './lib/floorUnderfoot.mts';
import { baseOf, lengthOf, lineOf, nearestOn, placesOf, type Spot } from './lib/pathRefine.mts';
import { NAMES, parkMap } from './lib/pathMap.mts';
import { along, clearAway, countOn, fitted, solidsOf, type Result } from './lib/pathRule.mts';
import { coarse, crossingsOf, groundOf, hotLines, settle } from './lib/pathHeat.mts';
import { Costing, GRASS, SPEED, improve, netOf, slant, netOfPaths, pathsOf, paysAt, type Scored } from './lib/pathCost.mts';
import { Scorer, along2, anneal, candidates, lowerBound, netFrom, smallCase, tidyLine } from './lib/pathNetwork.mts';
import { layOnly } from './lib/pathRule.mts';
import { asItStands, dress, offPaving, savedDressing } from './lib/pathDressing.mts';
import { parkFilePath } from './lib/checked-in-parks.mjs';
import { PATH_GRAPH } from '../src/world/pathGraph.ts';
import { PARK_LAYOUT } from '../src/world/parkLayout.ts';
import { PLAZA, type PathEdge } from '../src/world/paths.ts';
import { GARDEN_PLAY_BOUNDARY } from '../src/world/boundary.ts';

const [out = '.', ...wanted] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const write = (name: string, what: unknown): void => writeFileSync(join(out, `${name}.json`), JSON.stringify(what, (_, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)));
const { world } = buildHeadlessPark();
// The Penguin House room's wall that is not drawn stands by mistake round the middle of the park: not walked round here.
const astray = new Map<number, Collider>();
for (let a = 0; a < 2 * Math.PI; a += 0.05) for (const r of [14.2, 14.5, 14.8]) for (const c of world.physics.groundBlockers(Math.cos(a) * r, Math.sin(a) * r, 0.4, 1.3) ?? []) if (world.physics.infoOf(c)?.what === 'penguin house wall (not drawn)') astray.set(c.handle, c);
for (const c of astray.values()) world.physics.remove(c);

const view = { ...floorViewOf(world), routeConnectors: () => world.building.connectors.all };
const base = baseOf();
const today = [...base.graph.edges, ...base.approaches];
const lawn = world.interactZones().flatMap((z) => (z.id === 'hotAirBalloon-booth' || z.id === 'fireworks-picnic' ? [{ id: z.id, x: z.standX, z: z.standZ }] : []));
const places = placesOf(PATH_GRAPH, lawn);
const planted = JSON.parse(readFileSync(parkFilePath(process.cwd(), 5), 'utf8')).features.world.trees as (readonly [number, number] | string | null)[];
const saved = savedDressing(JSON.parse(readFileSync(parkFilePath(process.cwd(), 5), 'utf8')).features);
const trees = planted.flatMap((t): Spot[] => (Array.isArray(t) ? [[t[0], t[1]]] : []));
const todays = today.filter((e) => e.paved).map((e) => ({ line: lineOf(e.route), width: e.route.width }));

if (wanted.includes('base')) {
  const map = parkMap(world, trees);
  write('base', {
    outline: map.outline, solids: map.solids.map((s) => ({ x: s.x - 0.25, z: s.z - 0.25, w: s.long, h: 0.5, kind: s.kind })), trees,
    places: places.map((p) => { const at = PARK_LAYOUT.entries.get(p.id); return { id: p.id, name: NAMES[p.id] ?? p.id, x: p.x, z: p.z, labelX: at?.x ?? p.x, labelZ: at?.z ?? p.z - 2 }; }),
    plaza: { x: PLAZA.x, z: PLAZA.z, radius: PLAZA.radius }, paths: todays,
  });
  console.log(`base: ${places.length} places`);
}

/** The parts of today's paths that none of these runs along. */
const takenUp = (now: readonly (readonly Spot[])[]): { line: Spot[]; width: number }[] => {
  const removed: { line: Spot[]; width: number }[] = [];
  for (const { line, width } of todays) {
    let piece: Spot[] = [];
    for (const p of [...line, null]) {
      if (p && nearestOn(now, p).off >= 0.9) piece.push(p);
      else { if (piece.length > 3) removed.push({ line: piece, width }); piece = []; }
    }
  }
  return removed;
};
/** What the paths cost in all at each of the five prices, by the park's own walkers. */
const PRICES = (process.env.PRICES ?? '0.5,2,5,12,30').split(',').map(Number);
/** Today's ways over the railway: kept as they run, and not charged for it. */
const ring = today.find((e) => e.route.closed)!;
const over = [...crossingsOf(world, today, places).map((c) => lineOf(c.route)), lineOf(ring.route)];
/** A path's metres, as they are paid for; and those more than 10 degrees off x and z. */
const charge = (made: Result, diagonalCost: number): { paid: number; diagonal: number } => {
  let paid = 0;
  let diagonal = 0;
  for (const s of made.stretches) {
    const long = lengthOf(s.line) || 1;
    for (let i = 1; i < s.line.length; i += 1) {
      const [a, b] = [s.line[i - 1]!, s.line[i]!];
      const d = (Math.hypot(a[0] - b[0], a[1] - b[1]) * s.own) / long; // flat-ok: a map
      const free = nearestOn(over, a).off < 1.2;
      const off = (Math.min(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) / (Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) || 1));
      paid += d * (free ? 1 : slant(a, b, diagonalCost));
      if (!free && off > Math.tan(Math.PI / 18)) diagonal += d;
    }
  }
  return { paid, diagonal };
};
const costAt = (made: Result, pathCost: number, diagonalCost: number): number => pathCost * charge(made, diagonalCost).paid + (made.walked + (GRASS - 1) * made.off) / SPEED;
type Priced = Result & { gap?: number; pathCost?: number; diagonalCost?: number };
const DIAGONALS = (process.env.DIAGONALS ?? '1,2.5,5').split(',').map(Number);
const costs = (made: Priced): object => {
  const own = made.pathCost;
  return { ...(made.gap === undefined ? {} : { gap: made.gap }), ...(own === undefined ? {} : { pathCost: own, cost: costAt(made, own, made.diagonalCost!) }), diagonalMetres: charge(made, 1).diagonal, costAt: Object.fromEntries(DIAGONALS.flatMap((d) => PRICES.map((p) => [`${p}:${d}`, Math.round(costAt(made, p, d))]))) };
};
const report = (name: string, params: unknown, made: Priced, more: object = {}): void => {
  const old = todays.map((t) => t.line);
  const paths = made.stretches.filter((s) => s.own > 0.3).map((s) => {
    const kept = s.line.filter((p) => nearestOn(old, p).off < 0.9).length > s.line.length / 2;
    return { line: s.line, width: s.edge.route.width, walks: s.walks, own: s.own, state: kept ? 'kept' : 'added' };
  });
  const removed = takenUp(made.stretches.map((s) => s.line));
  const metres = (line: readonly Spot[]): number => line.reduce((n, p, i) => n + (i ? Math.hypot(p[0] - line[i - 1]![0], p[1] - line[i - 1]![1]) : 0), 0); // flat-ok: a map
  // Paths of today's that ran one over another are one path taken up.
  const seen: Spot[][] = [];
  let removedMetres = 0;
  for (const r of removed) { removedMetres += metres(r.line.filter((p) => nearestOn(seen, p).off >= 0.9)); seen.push(r.line); }
  const totals = { path: made.metres, added: paths.filter((p) => p.state === 'added').reduce((n, p) => n + p.own, 0), removed: removedMetres, unused: made.stretches.reduce((n, s) => n + (s.walks ? 0 : s.own), 0), grass: made.grassMetres, walkOverStraight: made.round, rounds: made.rounds, settled: made.settled, lost: made.lost, walkMetres: made.walked / made.walks, walkSeconds: made.walked / made.walks / SPEED, grassMetres: made.off / made.walks, ...costs(made) };
  write(name, { params, paths, removed, grass: made.grass.map(({ line, walks, why, metres: m }) => ({ line, walks, metres: m, why: why ?? '' })), totals, ...more });
  console.log(`${name}: ${JSON.stringify({ ...totals, lost: made.lost.length })}`);
  for (const g of made.grass) console.log(`  ${g.walks} x ${g.metres.toFixed(0)} m (${g.line[0]!.map(Math.round).join(', ')}) to (${g.line[g.line.length - 1]!.map(Math.round).join(', ')}): ${g.why ?? ''}`);
};

const solids = solidsOf(world);
const bare = (): void => {
  const reach = GARDEN_PLAY_BOUNDARY.maxRadius;
  const all: Spot[] = [];
  for (let z = -reach; z <= reach; z += 1) for (let x = -reach; x <= reach; x += 1) all.push([x, z]);
  clearAway(world, all, 0.8);
};
if (wanted.includes('before')) report('before', {}, countOn(view, base, today, places, solids, 0), { dressing: asItStands(saved) });
// Today's paths with the trees, lamps and garden walls gone: what they cost in walking.
if (wanted.includes('before-bare')) { bare(); report('before-bare', {}, countOn(view, base, today, places, solids, 0), { dressing: [] }); }
for (const want of wanted) {
  const [name = '', how] = want.split('=');
  if (how) {
    const [pathCost, diagonalCost, pull, time] = how.split(':').map(Number) as [number, number, number, number?];
    const fromToday = name.startsWith('A');
    bare();
    const crossings = crossingsOf(world, today, places);
    layOnly(base, fromToday ? today : [ring]);
    const ground = groundOf(view, places, solids, todays.map((t) => t.line));
    console.log(`${ground.cell.length} squares to stand on, ${crossings.length} railway crossings, a path pays from ${paysAt(pathCost).toFixed(1)} walks`);
    const heat = settle(ground, pull, diagonalCost, console.log);
    const costing = new Costing(ground, places, crossings, pathCost, diagonalCost);
    const todayNet = netOfPaths(costing, today, console.log);
    console.log(`today's paths by this reckoning: ${costing.score(todayNet).total.toFixed(0)}, ${costing.score(todayNet).wedges} wedges`);
    const hot = netOf(costing, [...hotLines(ground, heat.last, paysAt(pathCost), fromToday ? today : [], places), ...crossings.map((c) => lineOf(c.route)).map((l) => [l[0]!, l[l.length - 1]!])], false, 2.5, console.log);
    console.log(`the heat alone: ${costing.score(hot).total.toFixed(0)}, ${costing.score(hot).metres.toFixed(0)} m`);
    // Lines worth thinking about, the same for every set: the heat's at several cuts, today's paths, and what the older search found.
    const found = readdirSync(out).filter((f) => /^\.seed-.*\.worn$/.test(f)).sort().flatMap((f) => (JSON.parse(readFileSync(join(out, f), 'utf8')) as { edges: PathEdge[] }).edges.map((e) => e.route.points.map(([x, z]): Spot => [x, z])));
    const heats = [...hotLines(ground, heat.last, 6, [], places), ...hotLines(ground, heat.last, 20, [], places), ...hotLines(ground, heat.first, 25, [], places)].filter((l) => lengthOf(l) > 8).map((l) => tidyLine(l));
    const graph = candidates(costing, [...heats, ...todays.map((t) => tidyLine(t.line)), ...found], console.log);
    if (process.env.SMALL) smallCase(graph, pathCost, console.log);
    const scorer = new Scorer(graph, pathCost);
    const tries = (time ?? 60) * 1000;
    const E = graph.a.length;
    const starts: [string, Uint8Array][] = [['nothing', new Uint8Array(E)], ['everything', new Uint8Array(E).fill(1)], ['the heat', along2(graph, hotLines(ground, heat.last, paysAt(pathCost), [], places), 2)], ["today's paths", along2(graph, todays.map((t) => t.line), 0.8)]];
    const began = performance.now();
    const ends = starts.map(([from, set], i) => anneal(scorer, from, set, 101 + i, tries, console.log));
    const perSecond = (scorer.scores / (performance.now() - began)) * 1000;
    const chosen = ends.reduce((p, q) => (q.rank < p.rank ? q : p));
    const spread = (Math.max(...ends.map((e) => e.total)) / chosen.total - 1) * 100;
    console.log(`${scorer.scores} scores, ${perSecond.toFixed(0)} a second; the starts end within ${spread.toFixed(2)}% of each other`);
    const t0 = performance.now();
    const bound = lowerBound(graph, pathCost, chosen.paved, chosen.total, Number(process.env.BOUND ?? 600), console.log);
    const gap = (chosen.total / bound - 1) * 100;
    console.log(`no choice of these can be under ${bound.toFixed(0)}: ${chosen.total.toFixed(0)} is within ${gap.toFixed(1)}% of the best (${((performance.now() - t0) / 1000).toFixed(0)} s)`);
    // Tidied: knots moved and lined up, each change kept only if the total drops.
    const made = improve(costing, netFrom(costing, graph, chosen.paved), Number(process.env.TIDY ?? 240), console.log);
    const width = (line: readonly Spot[]): number => { const e = fitted(line, solids); return typeof e === 'string' ? 2 : e.route.width; };
    const edges = [ring, ...pathsOf(costing, made.best.net, width)];
    const scored: Scored = made.best;
    writeFileSync(join(out, `.${name}.worn`), JSON.stringify({ edges, pathCost, diagonalCost, pull, candidates: E, perSecond: Math.round(perSecond), ends: ends.map((e) => ({ from: e.name, total: e.total })), spread, bound, gap, graphTotal: chosen.total, done: made.done, tried: made.tried, reckoned: scored.total, pairs: Object.fromEntries(places.flatMap((p, i) => places.slice(i + 1).map((q, j) => [`${p.id}|${q.id}`, scored.dist[i * scored.points.length + i + 1 + j]]))), heatSettled: heat.settled, heatRounds: heat.times, secondsARound: heat.seconds, first: coarse(heat.first), last: coarse(heat.last) }));
    // Counted in the park with its dressing back.
    execFileSync(process.execPath, [...process.execArgv, process.argv[1]!, out, `count:${name}`], { stdio: 'inherit' });
  }
  if (name.startsWith('count:')) {
    const of = name.slice(6);
    const worn = JSON.parse(readFileSync(join(out, `.${of}.worn`), 'utf8')) as { edges: PathEdge[]; pathCost: number; diagonalCost: number; pull: number; candidates: number; perSecond: number; ends: object[]; spread: number; bound: number; gap: number; graphTotal: number; done: boolean; tried: number; reckoned: number; first: object; last: object; heatRounds: number; heatSettled: boolean };
    const off = offPaving(saved);
    layOnly(base, worn.edges);
    const dressing = dress(world, saved, off, worn.edges, takenUp(worn.edges.map((e) => lineOf(e.route))).map((r) => r.line), places);
    const sum = new Map<string, number>();
    for (const d of dressing) sum.set(`${d.kind} ${d.state}`, (sum.get(`${d.kind} ${d.state}`) ?? 0) + 1);
    console.log([...sum].map(([k, n]) => `${n} ${k}`).join(', '));
    const made = countOn(view, base, worn.edges, places, solids, paysAt(worn.pathCost));
    if (process.env.PAIRS) {
      const of2 = (worn as unknown as { pairs: Record<string, number> }).pairs;
      const off2 = made.pairs.map((p) => ({ ...p, graph: of2[`${p.a}|${p.b}`]! })).sort((p, q) => q.graph - q.cost - (p.graph - p.cost));
      const all = off2.reduce((n, p) => n + p.graph - p.cost, 0);
      console.log(`the graph says ${(all / off2.length).toFixed(1)} m more a walk`);
      for (const p of places) { const mine = off2.filter((q) => q.a === p.id || q.b === p.id); console.log(`  ${p.id}: ${(mine.reduce((n, q) => n + q.graph - q.cost, 0) / mine.length).toFixed(1)}`); }
      for (const p of [...off2.slice(0, 12), ...off2.slice(-4)]) console.log(`  ${p.a} to ${p.b}: graph ${p.graph.toFixed(0)}, walked ${p.cost.toFixed(0)}`);
    }
    report(of, { start: of.startsWith('A') ? "today's paths" : 'nothing', pathCost: worn.pathCost, diagonalCost: worn.diagonalCost, timeCost: 1, grassCountsAs: GRASS, pull: worn.pull, heatRounds: worn.heatRounds, heatSettled: worn.heatSettled, candidates: worn.candidates, starts: worn.ends, spread: worn.spread, bound: worn.bound, graphTotal: worn.graphTotal, reckoned: worn.reckoned }, { ...made, pathCost: worn.pathCost, diagonalCost: worn.diagonalCost, gap: worn.gap, rounds: worn.tried, settled: worn.done }, { dressing, heat: { first: worn.first, last: worn.last } });
  }
}
process.exit(0);
